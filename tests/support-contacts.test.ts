import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbConnection } from "@/server/db";
import { pledges, projectContacts, projects, taxonomyTerms } from "@/server/db/schema";
import {
  createPledge,
  createProject,
  exportContactsCsv,
  getProjectActivity,
  listContacts,
  shareContactDetails,
  toggleVote,
  transferGuestActivity,
  updateContact,
  updateProject,
  type Actor,
  type Ctx,
} from "@/server/domain";
import { actor, createTestDb, createUser } from "./helpers";

// Visitors without an account can leave a name, email, or phone number with a pledge
// or after supporting a project; organizers see it in Contacts with what the person did.

let connection: DbConnection;
let owner: Actor;
let neighbor: Actor;

const ctx = (who: Actor | null, extra: Partial<Ctx> = {}): Ctx => ({ db: connection.db, actor: who, translator: null, ...extra });
const viaAgent = (who: Actor): Actor => ({ ...who, via: "mcp", clientId: "client-1", clientName: "Claude" });

async function newGuest(): Promise<Actor> {
  return actor(await createUser(connection.db, "Anonymous", { guest: true }), "Anonymous", { isGuest: true });
}

async function contactsFor(slug: string) {
  return (await listContacts(ctx(owner), slug, { status: "all" })).contacts;
}

beforeAll(async () => {
  connection = await createTestDb();
  owner = actor(await createUser(connection.db, "Rosa Owner"), "Rosa Owner");
  neighbor = actor(await createUser(connection.db, "Dev Neighbor"), "Dev Neighbor");
});

afterAll(async () => {
  await connection?.close();
});

describe("contact details with pledges and support", () => {
  let slug: string;

  beforeAll(async () => {
    slug = (await createProject(ctx(owner), { title: "Lykins Tool Library" })).slug;
  });

  it("puts a guest's pledge and contact details in the organizers' inbox, not on the pledge", async () => {
    const guest = await newGuest();
    await createPledge(ctx(guest, { request: { sourceHash: "guest-a" } }), slug, {
      kind: "money",
      amount: 40,
      contactName: "  Marisol Vega ",
      contactEmail: "Marisol@Example.TEST",
      contactPhone: "816-555-0142",
      preferredLanguage: "es",
    });

    const [pledge] = await connection.db.select().from(pledges).where(eq(pledges.userId, guest.userId));
    expect(pledge).toMatchObject({ kind: "money", amountCents: 4000, displayName: null });

    const [card] = (await contactsFor(slug)).filter((c) => c.userId === guest.userId);
    expect(card).toMatchObject({
      name: "Marisol Vega",
      email: "marisol@example.test",
      phone: "816-555-0142",
      interests: ["donate"],
      preferredLanguage: "es",
      status: "new",
    });
    expect(card.activity.supports).toBe(false);
    expect(card.activity.pledges).toEqual([expect.objectContaining({ kind: "money", amountCents: 4000 })]);

    await toggleVote(ctx(guest), slug);
    const [after] = (await contactsFor(slug)).filter((c) => c.userId === guest.userId);
    expect(after.activity.supports).toBe(true);
  });

  it("keeps one card per person, and brings it back to New when they share again", async () => {
    const guest = await newGuest();
    await createPledge(ctx(guest), slug, { kind: "in_kind", note: "Two folding tables", contactEmail: "lee@example.test" });
    const [first] = (await contactsFor(slug)).filter((c) => c.userId === guest.userId);
    expect(first.name).toBe("");
    await updateContact(ctx(owner), slug, first.id, { status: "contacted" });

    await createPledge(ctx(guest), slug, { kind: "volunteer_hours", hours: 3, contactName: "Lee", contactPhone: "(816) 555-0199" });
    const cards = (await contactsFor(slug)).filter((c) => c.userId === guest.userId);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: first.id,
      name: "Lee",
      email: "lee@example.test",
      phone: "(816) 555-0199",
      interests: ["donate", "volunteer"],
      status: "new",
    });
    expect(cards[0].activity.pledges.map((p) => p.kind).sort()).toEqual(["in_kind", "volunteer_hours"]);
  });

  it("records pledges without details as before, and refuses bad details without recording anything", async () => {
    const guest = await newGuest();
    await createPledge(ctx(guest), slug, { kind: "money", amount: 10 });
    expect((await contactsFor(slug)).some((c) => c.userId === guest.userId)).toBe(false);

    const careful = await newGuest();
    await expect(createPledge(ctx(careful), slug, { kind: "money", amount: 10, contactEmail: "not-an-email" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(createPledge(ctx(careful), slug, { kind: "money", amount: 10, contactPhone: "call me maybe" })).rejects.toMatchObject({
      code: "invalid",
    });
    expect(await connection.db.select().from(pledges).where(eq(pledges.userId, careful.userId))).toHaveLength(0);
  });

  it("lets a visitor share details after supporting, and asks for at least one", async () => {
    const guest = await newGuest();
    await toggleVote(ctx(guest), slug);
    await expect(shareContactDetails(ctx(guest), slug, { contactName: "  " })).rejects.toMatchObject({ code: "invalid" });
    await shareContactDetails(ctx(guest), slug, { contactPhone: "+1 816 555 0123" });
    const [card] = (await contactsFor(slug)).filter((c) => c.userId === guest.userId);
    expect(card).toMatchObject({ phone: "+1 816 555 0123", interests: [] });
    expect(card.activity).toEqual({ supports: true, pledges: [] });
  });

  it("never takes contact details from AI agents, or when the project turned contact sharing off", async () => {
    await expect(shareContactDetails(ctx(viaAgent(neighbor)), slug, { contactEmail: "bot@example.test" })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(shareContactDetails(ctx(null, { request: { aiAgent: "GPTBot" } }), slug, { contactEmail: "bot@example.test" })).rejects.toMatchObject({
      code: "forbidden",
    });
    // Without a session yet: the website starts a guest session and tries again.
    await expect(shareContactDetails(ctx(null), slug, { contactEmail: "new@example.test" })).rejects.toMatchObject({ code: "unauthenticated" });

    const quiet = (await createProject(ctx(owner), { title: "Quiet Corner Garden", contactEnabled: false })).slug;
    const guest = await newGuest();
    await expect(createPledge(ctx(guest), quiet, { kind: "money", amount: 5, contactEmail: "g@example.test" })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(createPledge(ctx(guest), quiet, { kind: "money", amount: 5 })).resolves.toBeTruthy();
    expect(await contactsFor(quiet)).toHaveLength(0);
  });

  it("limits how many new cards one visitor starts in an hour, but not a whole network", async () => {
    // A dozen people at a meeting on the library's Wi-Fi can all leave their details.
    const meeting = (await createProject(ctx(owner), { title: "Library Meeting Project" })).slug;
    for (let i = 0; i < 12; i++) {
      await createPledge(ctx(await newGuest(), { request: { sourceHash: "library-wifi" } }), meeting, {
        kind: "money",
        amount: 1,
        contactEmail: `p${i}@example.test`,
      });
    }
    expect(await contactsFor(meeting)).toHaveLength(12);
    // One visitor, though, can't start cards on more than ten projects an hour.
    const busy = await newGuest();
    const projectsForBusy: string[] = [];
    for (let i = 0; i < 11; i++) projectsForBusy.push((await createProject(ctx(owner), { title: `Busy Block ${i}` })).slug);
    for (const busySlug of projectsForBusy.slice(0, 10)) await shareContactDetails(ctx(busy), busySlug, { contactEmail: "busy@example.test" });
    await expect(createPledge(ctx(busy), projectsForBusy[10], { kind: "money", amount: 1, contactEmail: "busy@example.test" })).rejects.toMatchObject({
      code: "rate_limited",
    });
    expect(await connection.db.select().from(pledges).where(eq(pledges.userId, busy.userId))).toHaveLength(0);
    // Sharing again on a project where they already have a card still works.
    await expect(shareContactDetails(ctx(busy), projectsForBusy[0], { contactPhone: "816-555-0100" })).resolves.toBeTruthy();
  });

  it("adds pledges and support to the CSV download", async () => {
    const { csv } = await exportContactsCsv(ctx(owner), slug);
    const [header, ...rows] = csv.replace(/^﻿/, "").trim().split(/\r?\n/);
    expect(header).toContain("pledges,supports_project");
    expect(rows.some((row) => row.includes("Marisol Vega") && row.includes("$40") && row.includes(",yes,"))).toBe(true);
    expect(rows.some((row) => row.includes("in-kind: Two folding tables; 3 hours") || row.includes("3 hours; in-kind: Two folding tables"))).toBe(true);
  });

  it("keeps a guest's card and pledges together when they create an account", async () => {
    const guest = await newGuest();
    await createPledge(ctx(guest), slug, { kind: "money", amount: 15, contactEmail: "later@example.test" });
    const member = await createUser(connection.db, "Later Member");
    await transferGuestActivity(connection.db, guest.userId, member);
    const [card] = (await contactsFor(slug)).filter((c) => c.email === "later@example.test");
    expect(card.userId).toBe(member);
    expect(card.activity.pledges).toEqual([expect.objectContaining({ amountCents: 1500 })]);
  });
});

describe("changing a project's neighborhood", () => {
  let slug: string;

  beforeAll(async () => {
    slug = (await createProject(ctx(owner), { title: "Sheffield Bus Benches", neighborhood: "Sheffield" })).slug;
  });

  const neighborhoodOf = async () => (await connection.db.select().from(projects).where(eq(projects.slug, slug)))[0].neighborhood;

  it("moves the project to another listed neighborhood and records it", async () => {
    await updateProject(ctx(owner), slug, { neighborhood: "indian mound" });
    expect(await neighborhoodOf()).toBe("Indian Mound");
    const updated = (await getProjectActivity(ctx(owner), slug)).events.find((e) => e.action === "project.updated");
    expect(updated?.metadata).toMatchObject({ fields: ["neighborhood"] });
  });

  it("adds a new neighborhood for approval, and clears it", async () => {
    await updateProject(ctx(owner), slug, { neighborhood: "Pendleton West" });
    expect(await neighborhoodOf()).toBe("Pendleton West");
    const [term] = await connection.db.select().from(taxonomyTerms).where(eq(taxonomyTerms.label, "Pendleton West"));
    expect(term).toMatchObject({ kind: "neighborhood", status: "pending" });

    await updateProject(ctx(owner), slug, { neighborhood: "" });
    expect(await neighborhoodOf()).toBeNull();
  });

  it("only lets people who manage the project change it", async () => {
    await expect(updateProject(ctx(neighbor), slug, { neighborhood: "Lykins" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(updateProject(ctx(viaAgent(owner)), slug, { neighborhood: "Lykins" })).rejects.toMatchObject({ code: "forbidden" });
    expect(await neighborhoodOf()).toBeNull();
  });
});

describe("contact cards", () => {
  it("are stored without a name when someone leaves only an email", async () => {
    const slug = (await createProject(ctx(owner), { title: "Indian Mound Mural" })).slug;
    const guest = await newGuest();
    await shareContactDetails(ctx(guest), slug, { contactEmail: "only@example.test" });
    const [row] = await connection.db.select().from(projectContacts).where(eq(projectContacts.userId, guest.userId));
    expect(row).toMatchObject({ name: "", email: "only@example.test", phone: null });
  });
});
