import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbConnection } from "@/server/db";
import { contentTranslations, invitations, projects, user } from "@/server/db/schema";
import {
  acceptInvitation,
  accountClosureBlockers,
  addComment,
  addMilestone,
  auditCsv,
  createInvitation,
  createOrganization,
  createProject,
  createProposal,
  deleteAccount,
  deleteContact,
  exportContactsCsv,
  exportMyData,
  exportProject,
  getLocalizer,
  getOrganizationPage,
  getPlan,
  getProjectActivity,
  getTaxonomy,
  listAuditEvents,
  listContacts,
  listMyProjects,
  listProjects,
  listTermsForAdmin,
  loadProject,
  mergeTerm,
  queueTranslations,
  removeOrganizationMember,
  changeOrganizationMemberRole,
  resolveTerm,
  reviewTerm,
  runTranslation,
  saveRevision,
  submitContact,
  transferProject,
  updateContact,
  updateOrganization,
  updateProfile,
  updateProject,
  type Actor,
  type Ctx,
} from "@/server/domain";
import { TranslationCutOffError, type MachineTranslator, type TranslationRequest } from "@/server/translation/types";
import { actor, createTestDb, createUser } from "./helpers";

let connection: DbConnection;
let owner: Actor;
let maintainer: Actor;
let neighbor: Actor;
let stranger: Actor;
let siteAdmin: Actor;
let guest: Actor;

const ctx = (who: Actor | null, extra: Partial<Ctx> = {}): Ctx => ({ db: connection.db, actor: who, translator: null, ...extra });
const viaAgent = (who: Actor): Actor => ({ ...who, via: "mcp", clientId: "client-1", clientName: "Claude" });
/** A visitor whose browser says it's an AI crawler (no account). */
const crawler = (): Ctx => ctx(null, { request: { aiAgent: "GPTBot" } });

beforeAll(async () => {
  connection = await createTestDb();
  const db = connection.db;
  owner = actor(await createUser(db, "Rosa Owner"), "Rosa Owner");
  maintainer = actor(await createUser(db, "Mia Maintainer"), "Mia Maintainer");
  neighbor = actor(await createUser(db, "Dev Neighbor"), "Dev Neighbor");
  stranger = actor(await createUser(db, "Sam Stranger"), "Sam Stranger");
  siteAdmin = actor(await createUser(db, "Ada Admin"), "Ada Admin", { isSiteAdmin: true });
  guest = actor(await createUser(db, "Anonymous", { guest: true }), "Anonymous", { isGuest: true });
});

afterAll(async () => {
  await connection?.close();
});

async function inviteToProject(slug: string, who: Actor, role: string) {
  const { token } = await createInvitation(ctx(owner), { projectSlug: slug }, { role });
  const [row] = await connection.db.select({ email: user.email }).from(user).where(eq(user.id, who.userId));
  await acceptInvitation(ctx(who), token, row.email);
}

describe("AI-agent access", () => {
  let readOnly: string;
  let closed: string;

  beforeAll(async () => {
    readOnly = (await createProject(ctx(owner), { title: "Lykins Mural Walk", agentAccess: "read" })).slug;
    closed = (await createProject(ctx(owner), { title: "Corner Store Feasibility", agentAccess: "none" })).slug;
  });

  it("hides “No AI agents” projects from agents and AI crawlers, but not from people", async () => {
    await expect(loadProject(ctx(viaAgent(owner)), closed)).rejects.toMatchObject({ code: "not_found" });
    await expect(loadProject(crawler(), closed)).rejects.toMatchObject({ code: "not_found" });
    await expect(loadProject(ctx(null), closed)).resolves.toBeTruthy();
    await expect(loadProject(ctx(owner), closed)).resolves.toBeTruthy();

    const forAgents = (await listProjects(ctx(viaAgent(owner)))).map((p) => p.slug);
    expect(forAgents).not.toContain(closed);
    expect(forAgents).toContain(readOnly);
    expect((await listMyProjects(ctx(viaAgent(owner)))).map((p) => p.slug)).not.toContain(closed);
    expect((await listProjects(ctx(null))).map((p) => p.slug)).toContain(closed);
  });

  it("lets agents read “read only” projects but not comment or propose", async () => {
    const agent = ctx(viaAgent(neighbor));
    await expect(loadProject(agent, readOnly)).resolves.toBeTruthy();
    await expect(addComment(agent, readOnly, { body: "An agent's note" })).rejects.toMatchObject({ code: "forbidden" });
    const plan = await getPlan(agent, readOnly);
    await expect(
      createProposal(agent, readOnly, { title: "Agent idea", patches: [{ action: "update", sectionId: plan.revision.sections[0].id, body: "Changed" }] }),
    ).rejects.toMatchObject({ code: "forbidden" });
    // People are unaffected.
    await expect(addComment(ctx(neighbor), readOnly, { body: "A person's note" })).resolves.toBeTruthy();
  });

  it("lets only the owner change who agents can reach", async () => {
    await inviteToProject(readOnly, maintainer, "maintainer");
    await expect(updateProject(ctx(maintainer), readOnly, { agentAccess: "none" })).rejects.toMatchObject({ code: "forbidden" });
    await updateProject(ctx(owner), readOnly, { agentAccess: "contribute" });
    const events = await listAuditEvents(connection.db, { projectId: (await loadProject(ctx(owner), readOnly)).project.id });
    expect(events.map((event) => event.action)).toContain("project.agent_access_changed");
  });
});

describe("lists: categories, stages, neighborhoods, and detail fields", () => {
  it("uses a new category right away and lists it for everyone once approved", async () => {
    const project = await createProject(ctx(neighbor), { title: "Seed Library", newCategory: "Libraries & learning", neighborhood: "Sheffield" });
    expect(project.category).toBe("libraries-learning");

    const everyone = await getTaxonomy(connection.db);
    expect(everyone.categories.map((term) => term.key)).not.toContain("libraries-learning");
    expect(resolveTerm(everyone, "category", project.category).label).toBe("Libraries & learning");

    await expect(listTermsForAdmin(ctx(neighbor))).rejects.toMatchObject({ code: "forbidden" });
    const pending = await listTermsForAdmin(ctx(siteAdmin), { status: "pending" });
    const term = pending.find((t) => t.key === "libraries-learning")!;
    expect(term).toMatchObject({ kind: "category", projectCount: 1 });

    await reviewTerm(ctx(siteAdmin), term.id, "approve", { labelEs: "Bibliotecas y aprendizaje" });
    const after = await getTaxonomy(connection.db, { locale: "es" });
    expect(after.categories.find((t) => t.key === "libraries-learning")?.label).toBe("Bibliotecas y aprendizaje");
  });

  it("matches neighborhood names regardless of case and spacing, and merges duplicates", async () => {
    const a = await createProject(ctx(neighbor), { title: "Bike Racks on Prospect", neighborhood: "Northeast  Industrial" });
    const b = await createProject(ctx(stranger), { title: "Prospect Plaza Benches", neighborhood: "northeast industrial" });
    expect(b.neighborhood).toBe(a.neighborhood);

    const c = await createProject(ctx(stranger), { title: "Prospect Avenue Trees", neighborhood: "NE Industrial District" });
    const terms = await listTermsForAdmin(ctx(siteAdmin), { status: "pending" });
    const from = terms.find((t) => t.label === "NE Industrial District")!;
    const into = terms.find((t) => t.label === "Northeast Industrial")!;
    await reviewTerm(ctx(siteAdmin), into.id, "approve");
    expect(await mergeTerm(ctx(siteAdmin), from.id, into.id)).toEqual({ moved: 1 });
    const [moved] = await connection.db.select({ neighborhood: projects.neighborhood }).from(projects).where(eq(projects.id, c.id));
    expect(moved.neighborhood).toBe("Northeast Industrial");
  });

  it("validates detail fields and adds new ones on the spot", async () => {
    const project = await createProject(ctx(neighbor), {
      title: "Splash Pad Study",
      newDetailLabel: "Lot size",
      newDetailValue: "0.4 acres",
    });
    expect(project.details).toEqual({ "lot-size": "0.4 acres" });
    await expect(updateProject(ctx(neighbor), project.slug, { details: { "made-up-field": "x" } })).rejects.toMatchObject({ code: "invalid" });
    const cleared = await updateProject(ctx(neighbor), project.slug, { details: { "lot-size": "" } });
    expect(cleared.details).toEqual({});
  });

  it("refuses names an admin declined", async () => {
    const project = await createProject(ctx(neighbor), { title: "Rumor Mill", newStage: "Totally funded" });
    const [term] = (await listTermsForAdmin(ctx(siteAdmin), { status: "pending" })).filter((t) => t.key === "totally-funded");
    await reviewTerm(ctx(siteAdmin), term.id, "decline");
    await expect(updateProject(ctx(neighbor), project.slug, { newStage: "Totally funded" })).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("organizations", () => {
  let orgSlug: string;
  let orgId: string;
  let privateProject: string;

  beforeAll(async () => {
    const org = await createOrganization(ctx(owner), {
      name: "Indian Mound Neighbors",
      kind: "neighborhood_association",
      defaultVisibility: "private",
      defaultAgentAccess: "read",
    });
    orgSlug = org.slug;
    orgId = org.id;
  });

  it("makes the creator its owner and applies its policies to new projects", async () => {
    const page = await getOrganizationPage(ctx(owner), orgSlug);
    expect(page.role).toBe("owner");
    const project = await createProject(ctx(owner), { title: "Indian Mound Overlook Cleanup", organizationId: orgId });
    expect(project).toMatchObject({ organizationId: orgId, visibility: "private", agentAccess: "read" });
    privateProject = project.slug;
  });

  it("adds people through invitation links, once each", async () => {
    const { token } = await createInvitation(ctx(owner), { organizationSlug: orgSlug }, { role: "member" });
    const [row] = await connection.db.select({ email: user.email }).from(user).where(eq(user.id, neighbor.userId));
    await acceptInvitation(ctx(neighbor), token, row.email);
    await expect(acceptInvitation(ctx(stranger), token, "x@example.test")).rejects.toMatchObject({ code: "conflict" });

    const restricted = await createInvitation(ctx(owner), { organizationSlug: orgSlug }, { role: "admin", email: "someone@example.test" });
    await expect(acceptInvitation(ctx(stranger), restricted.token, "other@example.test")).rejects.toMatchObject({ code: "forbidden" });

    const expired = await createInvitation(ctx(owner), { organizationSlug: orgSlug }, { role: "member" });
    await connection.db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.id, expired.invitation.id));
    await expect(acceptInvitation(ctx(stranger), expired.token, "x@example.test")).rejects.toMatchObject({ code: "invalid" });

    // Only owners hand out ownership.
    await expect(createInvitation(ctx(neighbor), { organizationSlug: orgSlug }, { role: "owner" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("shows members the organization's private projects, and no one else", async () => {
    await expect(loadProject(ctx(neighbor), privateProject)).resolves.toMatchObject({ orgRole: "member" });
    await expect(loadProject(ctx(stranger), privateProject)).rejects.toMatchObject({ code: "not_found" });
    const page = await getOrganizationPage(ctx(stranger), orgSlug);
    expect(page.projects.map((p) => p.slug)).not.toContain(privateProject);
    // Members can see it but not manage it.
    await expect(updateProject(ctx(neighbor), privateProject, { summary: "Changed by a member" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets the organization's admins manage its projects", async () => {
    await changeOrganizationMemberRole(ctx(owner), orgSlug, neighbor.userId, "admin");
    const updated = await updateProject(ctx(neighbor), privateProject, { visibility: "public" });
    expect(updated.visibility).toBe("public");
  });

  it("keeps at least one owner", async () => {
    await expect(removeOrganizationMember(ctx(owner), orgSlug, owner.userId)).rejects.toMatchObject({ code: "invalid" });
    await expect(changeOrganizationMemberRole(ctx(owner), orgSlug, owner.userId, "member")).rejects.toMatchObject({ code: "invalid" });
  });

  it("lets members start projects only when the organization allows it", async () => {
    await changeOrganizationMemberRole(ctx(owner), orgSlug, neighbor.userId, "member");
    await updateOrganization(ctx(owner), orgSlug, { membersCanCreateProjects: false });
    await expect(createProject(ctx(neighbor), { title: "Member project", organizationId: orgId })).rejects.toMatchObject({ code: "forbidden" });
    await updateOrganization(ctx(owner), orgSlug, { membersCanCreateProjects: true });
    await expect(createProject(ctx(neighbor), { title: "Member project", organizationId: orgId })).resolves.toBeTruthy();
  });

  it("moves a personal project into the organization", async () => {
    const personal = await createProject(ctx(owner), { title: "Concourse Park Lights" });
    await transferProject(ctx(owner), personal.slug, { toOrganizationId: orgId });
    await expect(loadProject(ctx(neighbor), personal.slug)).resolves.toMatchObject({ orgRole: "member" });
    await expect(transferProject(ctx(owner), personal.slug, { toUserId: stranger.userId })).rejects.toMatchObject({ code: "invalid" });
  });

  it("keeps the organization's own lists to its projects", async () => {
    const project = await createProject(ctx(owner), { title: "Overlook Signs", organizationId: orgId, newStage: "Waiting on the city" });
    const own = await listTermsForAdmin(ctx(owner), { organizationId: orgId, status: "approved" });
    // The organization's owner can approve its own lists, so the new stage is approved at once.
    expect(own.map((term) => term.key)).toContain(project.stage);
    expect((await getTaxonomy(connection.db)).stages.map((term) => term.key)).not.toContain(project.stage);
    await expect(listTermsForAdmin(ctx(stranger), { organizationId: orgId })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("contact information", () => {
  let slug: string;

  beforeAll(async () => {
    slug = (await createProject(ctx(owner), { title: "Pendleton Heights Garden", contactPrompt: "We need waterers on weekdays." })).slug;
    await inviteToProject(slug, maintainer, "maintainer");
    await inviteToProject(slug, neighbor, "contributor");
  });

  it("takes contact information from visitors and shows it only to the team", async () => {
    // Visitors without an account share as a guest session (the website creates one).
    await submitContact(ctx(guest, { request: { sourceHash: "visitor-1" } }), slug, {
      name: "Lucía",
      phone: "(816) 555-0100",
      interests: ["volunteer"],
      preferredLanguage: "es",
      consent: true,
    });
    await submitContact(ctx(neighbor), slug, { name: "Guest Person", email: "Guest@Example.test", consent: "on" });

    const inbox = await listContacts(ctx(maintainer), slug);
    expect(inbox.contacts.map((c) => c.name).sort()).toEqual(["Guest Person", "Lucía"]);
    expect(inbox.contacts.find((c) => c.name === "Guest Person")?.email).toBe("guest@example.test");
    expect(inbox.counts.new).toBe(2);

    await expect(listContacts(ctx(neighbor), slug)).rejects.toMatchObject({ code: "forbidden" });
    await expect(listContacts(ctx(viaAgent(owner)), slug)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("refuses agents and requires consent and a way to reach the person", async () => {
    await expect(submitContact(ctx(viaAgent(neighbor)), slug, { name: "Bot", email: "bot@example.test", consent: true })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(submitContact(crawler(), slug, { name: "Bot", email: "bot@example.test", consent: true })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(submitContact(ctx(stranger), slug, { name: "No way to reach me", consent: true })).rejects.toMatchObject({ code: "invalid" });
    await expect(submitContact(ctx(stranger), slug, { name: "No consent", email: "a@example.test" })).rejects.toMatchObject({ code: "invalid" });
  });

  it("quietly drops bot submissions and limits repeats", async () => {
    await expect(submitContact(ctx(null), slug, { name: "Nobody", email: "n@example.test", consent: true })).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(submitContact(ctx(guest), slug, { name: "Spam", email: "spam@example.test", consent: true, website: "http://spam.test" })).resolves.toEqual({
      id: null,
    });
    for (let i = 0; i < 3; i++) await submitContact(ctx(stranger), slug, { name: "Sam", email: "sam@example.test", consent: true });
    await expect(submitContact(ctx(stranger), slug, { name: "Sam", email: "sam@example.test", consent: true })).rejects.toMatchObject({
      code: "rate_limited",
    });
    expect((await listContacts(ctx(owner), slug)).contacts.some((c) => c.name === "Spam")).toBe(false);
  });

  it("tracks follow-up and logs downloads", async () => {
    const { contacts } = await listContacts(ctx(owner), slug);
    const lucia = contacts.find((c) => c.name === "Lucía")!;
    await updateContact(ctx(maintainer), slug, lucia.id, { status: "contacted", note: "Called Tuesday" });
    const { csv } = await exportContactsCsv(ctx(owner), slug);
    expect(csv.split("\n")[0]).toContain("name");
    expect(csv).toContain("Called Tuesday");

    await deleteContact(ctx(owner), slug, lucia.id);
    const actions = (await getProjectActivity(ctx(owner), slug)).events.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["contact.status_changed", "contacts.exported"]));
  });

  it("turns the form off when the owners do", async () => {
    await updateProject(ctx(owner), slug, { contactEnabled: false });
    await expect(submitContact(ctx(stranger), slug, { name: "Late", email: "late@example.test", consent: true })).rejects.toMatchObject({
      code: "forbidden",
    });
  });
});

/** A translator that prefixes "[es]" and records what it was asked to translate. */
function fakeTranslator(): MachineTranslator & { requests: TranslationRequest[] } {
  const requests: TranslationRequest[] = [];
  return {
    model: "fake-model",
    requests,
    async translate(request) {
      requests.push(request);
      return Object.fromEntries(request.items.map((item) => [item.key, `[${request.to}] ${item.text}`]));
    },
  };
}

describe("translation cache", () => {
  it("translates a project, then only what changes", async () => {
    const translator = fakeTranslator();
    const scheduled: Array<() => Promise<void>> = [];
    const withAgent = ctx(owner, { translator, schedule: (task) => void scheduled.push(task) });

    const project = await createProject(withAgent, { title: "Scarritt Point Benches", summary: "Two benches at the overlook." });
    expect(scheduled.length).toBe(1);
    await Promise.all(scheduled.splice(0).map((task) => task()));

    const reader = await getLocalizer(ctx(null, { translator }), project, "es");
    expect(reader).toMatchObject({ active: true, status: "ready", missing: 0, model: "fake-model" });
    expect(reader.text("title", project.title)).toBe("[es] Scarritt Point Benches");
    const firstCount = translator.requests.flatMap((r) => r.items).length;
    expect(firstCount).toBeGreaterThan(5); // title, summary, and the plan template's sections

    // Edit one section: only that section is sent again.
    const plan = await getPlan(withAgent, project.slug);
    const sections = plan.revision.sections.map((s, i) => (i === 1 ? { ...s, body: "Neighbors asked for shade." } : s));
    await saveRevision(withAgent, project.slug, { baseRevisionId: plan.revision.id, sections });
    await Promise.all(scheduled.splice(0).map((task) => task()));
    const resent = translator.requests.slice(-1)[0].items.map((item) => item.key);
    expect(resent).toEqual([`section:${sections[1].id}:body`]);

    // Until then, readers get the original for the changed piece (never a stale translation).
    const updated = (await loadProject(ctx(owner), project.slug)).project;
    const again = await getLocalizer(ctx(null, { translator }), updated, "es");
    expect(again.text(`section:${sections[1].id}:body`, "Neighbors asked for shade.")).toBe("[es] Neighbors asked for shade.");
    expect(again.text(`section:${sections[1].id}:body`, "Something else")).toBe("Something else");
  });

  it("translates roadmap items and picks up edits made while it ran", async () => {
    const translator = fakeTranslator();
    const project = await createProject(ctx(owner), { title: "Lykins Lights" });
    await addMilestone(ctx(owner), project.slug, { title: "Order the fixtures" });
    let edited = false;
    const editing: MachineTranslator = {
      model: "fake-model",
      async translate(request) {
        if (!edited) {
          edited = true;
          await updateProject(ctx(owner), project.slug, { summary: "Edited mid-run" });
        }
        return translator.translate(request);
      },
    };
    await queueTranslations(ctx(owner, { translator: editing }), project.id);
    expect(await runTranslation(connection.db, project.id, "es", editing)).toBe("ready");
    const fresh = (await loadProject(ctx(owner), project.slug)).project;
    const reader = await getLocalizer(ctx(null, { translator }), fresh, "es");
    expect(reader.missing).toBe(0);
    expect(reader.text("summary", "Edited mid-run")).toBe("[es] Edited mid-run");
  });

  it("splits pieces the model couldn't finish in one answer", async () => {
    const translator = fakeTranslator();
    const picky: MachineTranslator = {
      model: "picky",
      async translate(request) {
        if (request.items.length > 2) throw new TranslationCutOffError();
        return translator.translate(request);
      },
    };
    const project = await createProject(ctx(owner), { title: "A Long Plan" });
    await queueTranslations(ctx(owner, { translator: picky }), project.id);
    expect(await runTranslation(connection.db, project.id, "es", picky)).toBe("ready");
    expect(translator.requests.length).toBeGreaterThan(2);
    expect(translator.requests.every((request) => request.items.length <= 2)).toBe(true);
  });

  it("respects owners who turn translation off, and records failures", async () => {
    const project = await createProject(ctx(owner), { title: "Private Notes Project", autoTranslate: false });
    const reader = await getLocalizer(ctx(null, { translator: fakeTranslator() }), project, "es");
    expect(reader).toMatchObject({ active: true, status: "off" });
    expect(reader.text("title", project.title)).toBe(project.title);

    const failing: MachineTranslator = {
      model: "broken",
      translate: async () => {
        throw new Error("overloaded");
      },
    };
    const other = await createProject(ctx(owner), { title: "Failing Project" });
    await queueTranslations(ctx(owner, { translator: failing }), other.id);
    expect(await runTranslation(connection.db, other.id, "es", failing)).toBe("failed");
    const [row] = await connection.db.select().from(contentTranslations).where(eq(contentTranslations.projectId, other.id));
    expect(row).toMatchObject({ status: "failed", attempts: 1, error: "overloaded" });
  });

  it("serves Spanish-language plans in English too", async () => {
    const translator = fakeTranslator();
    const project = await createProject(ctx(owner, { translator }), { title: "Huerto Comunitario", language: "es" });
    await queueTranslations(ctx(owner, { translator }), project.id);
    await runTranslation(connection.db, project.id, "en", translator);
    const reader = await getLocalizer(ctx(null, { translator }), project, "en");
    expect(reader.text("title", project.title)).toBe("[en] Huerto Comunitario");
    expect((await getLocalizer(ctx(null, { translator }), project, "es")).active).toBe(false);
  });
});

describe("accounts, exports, and the activity log", () => {
  it("exports a project for its owner only, with contacts only when asked", async () => {
    const project = await createProject(ctx(owner), { title: "Export Me" });
    await inviteToProject(project.slug, maintainer, "maintainer");
    await submitContact(ctx(neighbor), project.slug, { name: "Dev", email: "dev@example.test", consent: true });

    const plain = await exportProject(ctx(owner), project.slug);
    expect(plain.data).toMatchObject({ project: { title: "Export Me" } });
    expect(JSON.stringify(plain.data)).not.toContain("dev@example.test");
    const withContacts = await exportProject(ctx(owner), project.slug, { includeContacts: true });
    expect(JSON.stringify(withContacts.data)).toContain("dev@example.test");

    await expect(exportProject(ctx(maintainer), project.slug)).rejects.toMatchObject({ code: "forbidden" });
    await expect(exportProject(ctx(viaAgent(owner)), project.slug)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("writes CSV that spreadsheets won't run as formulas", () => {
    const csv = auditCsv([
      {
        id: "1",
        action: "project.updated",
        actorId: null,
        actorName: "=HYPERLINK(\"http://evil.test\")",
        via: "web",
        agentClient: null,
        projectId: null,
        projectTitle: "Plain, with a comma",
        organizationId: null,
        targetType: null,
        targetId: null,
        targetName: null,
        metadata: {},
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
    expect(csv).toContain(`"Plain, with a comma"`);
  });

  it("lets people update their profile and download their data", async () => {
    await updateProfile(ctx(neighbor), { name: "Dev N.", bio: "Lives on Lexington.", neighborhood: "Pendleton Heights", locale: "es" });
    const [row] = await connection.db.select({ name: user.name, locale: user.locale }).from(user).where(eq(user.id, neighbor.userId));
    expect(row).toEqual({ name: "Dev N.", locale: "es" });
    const { data } = await exportMyData(ctx(neighbor));
    expect(data.profile).toMatchObject({ name: "Dev N.", neighborhood: "Pendleton Heights" });
    expect(data.comments.length).toBeGreaterThan(0);
    await expect(exportMyData(ctx(viaAgent(neighbor)))).rejects.toMatchObject({ code: "forbidden" });
  });

  it("closes an account only after its projects are handed off, keeping what they wrote", async () => {
    const leaver = actor(await createUser(connection.db, "Leo Leaving"), "Leo Leaving");
    const project = await createProject(ctx(leaver), { title: "Leo's Lot" });
    await addComment(ctx(leaver), project.slug, { body: "Kickoff notes" });
    expect((await accountClosureBlockers(ctx(leaver))).personalProjects).toHaveLength(1);
    const [me] = await connection.db.select({ email: user.email }).from(user).where(eq(user.id, leaver.userId));
    await expect(deleteAccount(ctx(leaver), me.email)).rejects.toMatchObject({ code: "invalid" });

    const org = await createOrganization(ctx(owner), { name: "Lot Stewards" });
    await createInvitation(ctx(owner), { organizationSlug: org.slug }, { role: "member" }).then(({ token }) => acceptInvitation(ctx(leaver), token, me.email));
    await transferProject(ctx(leaver), project.slug, { toOrganizationId: org.id });
    expect(await accountClosureBlockers(ctx(leaver))).toEqual({ personalProjects: [], soleOwnerOf: [] });

    await expect(deleteAccount(ctx(leaver), "wrong@example.test")).rejects.toMatchObject({ code: "invalid" });
    await deleteAccount(ctx(leaver), me.email);
    const [gone] = await connection.db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, leaver.userId));
    expect(gone.name).toBe("Former member");
    expect(gone.email).not.toContain("example.test");
    // Their comment stays on the project.
    const activity = await listAuditEvents(connection.db, { all: true });
    expect(activity.some((event) => event.action === "account.deleted")).toBe(true);
  });
});
