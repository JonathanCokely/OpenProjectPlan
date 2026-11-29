import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbConnection } from "@/server/db";
import {
  addComment,
  addMilestone,
  addPolicyItem,
  addTask,
  createPledge,
  createProject,
  createProposal,
  getPlan,
  getProjectOverview,
  getProposal,
  listProjects,
  listProposalsForActor,
  listRevisions,
  loadProject,
  mergeProposal,
  rejectProposal,
  saveRevision,
  setTaskStatus,
  toggleVote,
  transferGuestActivity,
  withdrawProposal,
  type Actor,
} from "@/server/domain";
import { actor, createTestDb, createUser, ctxFor } from "./helpers";

let connection: DbConnection;
let owner: Actor;
let neighbor: Actor;
let stranger: Actor;
let guest: Actor;
let ownerAgent: Actor;
let slug: string;

beforeAll(async () => {
  connection = await createTestDb();
  const db = connection.db;
  owner = actor(await createUser(db, "Rosa Owner"), "Rosa Owner");
  neighbor = actor(await createUser(db, "Dev Neighbor"), "Dev Neighbor");
  stranger = actor(await createUser(db, "Sam Stranger"), "Sam Stranger");
  guest = actor(await createUser(db, "Anonymous", { guest: true }), "Anonymous", { isGuest: true });
  ownerAgent = { ...owner, via: "mcp", clientId: "client-123", clientName: "Claude" };

  const project = await createProject(ctxFor(db, owner), {
    title: "Maple Street Pocket Park",
    summary: "Turn the vacant lot at Maple and 5th into a shaded pocket park.",
    category: "public_space",
    neighborhood: "Riverside",
    fundingGoal: 40000,
  });
  slug = project.slug;
});

afterAll(async () => {
  await connection?.close();
});

describe("projects", () => {
  it("creates a project with a guided plan template and the owner as a member", async () => {
    const db = connection.db;
    expect(slug).toBe("maple-street-pocket-park");
    const plan = await getPlan(ctxFor(db, null), slug);
    expect(plan.revision.number).toBe(1);
    expect(plan.revision.sections[0]).toMatchObject({
      title: "Summary",
      body: "Turn the vacant lot at Maple and 5th into a shaded pocket park.",
    });
    expect(plan.revision.sections.length).toBeGreaterThan(5);
    const loaded = await loadProject(ctxFor(db, owner), slug);
    expect(loaded.role).toBe("owner");
  });

  it("gives duplicate titles distinct slugs", async () => {
    const db = connection.db;
    const second = await createProject(ctxFor(db, neighbor), { title: "Maple Street Pocket Park" });
    expect(second.slug).toBe("maple-street-pocket-park-2");
  });

  it("hides private projects from non-members and from listings", async () => {
    const db = connection.db;
    const secret = await createProject(ctxFor(db, owner), { title: "Draft corner store plan", visibility: "private" });
    await expect(loadProject(ctxFor(db, stranger), secret.slug)).rejects.toMatchObject({ code: "not_found" });
    await expect(loadProject(ctxFor(db, null), secret.slug)).rejects.toMatchObject({ code: "not_found" });
    const listed = await listProjects(ctxFor(db, null));
    expect(listed.map((p) => p.slug)).not.toContain(secret.slug);
    expect(listed.map((p) => p.slug)).toContain(slug);
  });

  it("does not let guests or agents start projects", async () => {
    const db = connection.db;
    await expect(createProject(ctxFor(db, guest), { title: "Guest project" })).rejects.toMatchObject({
      code: "unauthenticated",
    });
    await expect(createProject(ctxFor(db, ownerAgent), { title: "Agent project" })).rejects.toMatchObject({
      code: "forbidden",
    });
  });
});

describe("editing the plan", () => {
  it("lets the owner save a new revision", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, owner), slug);
    const sections = plan.revision.sections.map((section) =>
      section.title === "Budget and funding" ? { ...section, body: "Estimated $40,000 for trees, benches, and lighting." } : section,
    );
    const revision = await saveRevision(ctxFor(db, owner), slug, {
      sections,
      message: "First budget estimate",
      baseRevisionId: plan.revision.id,
    });
    expect(revision.number).toBe(2);
    expect(revision.parentId).toBe(plan.revision.id);
  });

  it("refuses direct edits from neighbors, guests, and agents", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, owner), slug);
    const input = { sections: plan.revision.sections, baseRevisionId: plan.revision.id };
    await expect(saveRevision(ctxFor(db, neighbor), slug, input)).rejects.toMatchObject({ code: "forbidden" });
    await expect(saveRevision(ctxFor(db, guest), slug, input)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(saveRevision(ctxFor(db, ownerAgent), slug, input)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("rejects saves that change nothing", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, owner), slug);
    await expect(
      saveRevision(ctxFor(db, owner), slug, { sections: plan.revision.sections, baseRevisionId: plan.revision.id }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("proposals", () => {
  it("lets a neighbor propose an amendment that the owner merges as written", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, neighbor), slug);
    const sections = plan.revision.sections.map((section) =>
      section.title === "Proposed solution"
        ? { ...section, body: "Shade trees, two benches, and a little free library." }
        : section,
    );
    const proposal = await createProposal(ctxFor(db, neighbor), slug, {
      title: "Add a little free library",
      description: "Kids on our block asked for one.",
      sections,
    });
    expect(proposal.number).toBe(1);
    expect(proposal.origin).toBe("human");

    const detail = await getProposal(ctxFor(db, owner), slug, 1);
    expect(detail.changes.filter((c) => c.kind === "modified")).toHaveLength(1);
    expect(detail.merge.conflicts).toEqual([]);
    expect(detail.permissions.canReview).toBe(true);

    const { revision } = await mergeProposal(ctxFor(db, owner), slug, 1, { note: "Love it." });
    const after = await getPlan(ctxFor(db, null), slug);
    expect(after.revision.id).toBe(revision.id);
    expect(after.revision.sections.find((s) => s.title === "Proposed solution")?.body).toContain("little free library");
    expect(revision.authorId).toBe(neighbor.userId);

    const history = await listRevisions(ctxFor(db, null), slug);
    expect(history.revisions[0]).toMatchObject({ proposalNumber: 1, authorName: "Dev Neighbor" });
  });

  it("merges a stale proposal cleanly when it touches different sections", async () => {
    const db = connection.db;
    const start = await getPlan(ctxFor(db, neighbor), slug);
    await createProposal(ctxFor(db, neighbor), slug, {
      title: "Add partners",
      sections: start.revision.sections.map((section) =>
        section.title === "Team and partners" ? { ...section, body: "Riverside Neighborhood Association." } : section,
      ),
    });
    // The owner edits a different section in the meantime.
    await saveRevision(ctxFor(db, owner), slug, {
      baseRevisionId: start.revision.id,
      sections: start.revision.sections.map((section) =>
        section.title === "Timeline" ? { ...section, body: "Design this winter, build in spring." } : section,
      ),
    });
    const detail = await getProposal(ctxFor(db, owner), slug, 2);
    expect(detail.planMovedOn).toBe(true);
    expect(detail.merge.conflicts).toEqual([]);
    await mergeProposal(ctxFor(db, owner), slug, 2);
    const after = await getPlan(ctxFor(db, null), slug);
    const bodies = Object.fromEntries(after.revision.sections.map((section) => [section.title, section.body]));
    expect(bodies["Team and partners"]).toBe("Riverside Neighborhood Association.");
    expect(bodies["Timeline"]).toBe("Design this winter, build in spring.");
  });

  it("blocks a conflicting merge, then accepts the reviewer's resolved version", async () => {
    const db = connection.db;
    const start = await getPlan(ctxFor(db, neighbor), slug);
    const editBudget = (body: string) =>
      start.revision.sections.map((section) => (section.title === "Budget and funding" ? { ...section, body } : section));
    await createProposal(ctxFor(db, neighbor), slug, { title: "Lower the budget", sections: editBudget("About $30,000.") });
    await saveRevision(ctxFor(db, owner), slug, { baseRevisionId: start.revision.id, sections: editBudget("About $55,000.") });

    const detail = await getProposal(ctxFor(db, owner), slug, 3);
    expect(detail.merge.conflicts).toHaveLength(1);
    await expect(mergeProposal(ctxFor(db, owner), slug, 3)).rejects.toMatchObject({ code: "conflict" });

    const resolved = detail.merge.sections.map((section) =>
      section.title === "Budget and funding" ? { ...section, body: "About $45,000, phased over two years." } : section,
    );
    const { proposal } = await mergeProposal(ctxFor(db, owner), slug, 3, { sections: resolved });
    expect(proposal.status).toBe("merged");
    expect(proposal.modifiedOnMerge).toBe(true);
  });

  it("files agent edits as proposals marked as AI-made, never as direct edits", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, ownerAgent), slug);
    const howToHelp = plan.revision.sections.find((section) => section.title === "How to help")!;
    const proposal = await createProposal(ctxFor(db, ownerAgent), slug, {
      title: "Draft a volunteer call",
      patches: [{ action: "update", sectionId: howToHelp.id, body: "Join the cleanup day on the first Saturday." }],
    });
    expect(proposal).toMatchObject({ origin: "agent", agentClient: "Claude", authorId: owner.userId });
    await expect(mergeProposal(ctxFor(db, ownerAgent), slug, proposal.number)).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("supports declining and withdrawing", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, neighbor), slug);
    const change = (body: string) =>
      plan.revision.sections.map((section, index) => (index === 0 ? { ...section, body } : section));
    const declined = await createProposal(ctxFor(db, neighbor), slug, { title: "Rename it", sections: change("A dog park.") });
    const withdrawn = await createProposal(ctxFor(db, neighbor), slug, { title: "Another idea", sections: change("A plaza.") });

    await expect(rejectProposal(ctxFor(db, neighbor), slug, declined.number)).rejects.toMatchObject({ code: "forbidden" });
    const rejected = await rejectProposal(ctxFor(db, owner), slug, declined.number, { note: "Not this time." });
    expect(rejected.status).toBe("rejected");

    await expect(withdrawProposal(ctxFor(db, stranger), slug, withdrawn.number)).rejects.toMatchObject({ code: "forbidden" });
    expect((await withdrawProposal(ctxFor(db, neighbor), slug, withdrawn.number)).status).toBe("withdrawn");
  });

  it("does not let guests propose, and rejects no-op proposals", async () => {
    const db = connection.db;
    const plan = await getPlan(ctxFor(db, neighbor), slug);
    await expect(
      createProposal(ctxFor(db, guest), slug, { title: "Guest idea", sections: plan.revision.sections }),
    ).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(
      createProposal(ctxFor(db, neighbor), slug, { title: "Nothing", sections: plan.revision.sections }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("builds the review queue and authored list", async () => {
    const db = connection.db;
    const ownerView = await listProposalsForActor(ctxFor(db, owner));
    expect(ownerView.toReview.map((p) => p.title)).toContain("Draft a volunteer call");
    const neighborView = await listProposalsForActor(ctxFor(db, neighbor));
    expect(neighborView.authored.length).toBeGreaterThanOrEqual(4);
  });
});

describe("support and roadmap", () => {
  it("lets guests upvote, comment, and pledge, and moves that activity when they sign up", async () => {
    const db = connection.db;
    expect(await toggleVote(ctxFor(db, guest), slug)).toMatchObject({ voted: true, votes: 1 });
    expect(await toggleVote(ctxFor(db, neighbor), slug)).toMatchObject({ voted: true, votes: 2 });
    expect(await toggleVote(ctxFor(db, neighbor), slug)).toMatchObject({ voted: false, votes: 1 });
    await addComment(ctxFor(db, guest), slug, { body: "I'd use this every day." });
    await createPledge(ctxFor(db, guest), slug, { kind: "money", amount: 25 });
    await createPledge(ctxFor(db, neighbor), slug, { kind: "volunteer_hours", hours: 6 });
    await expect(createPledge(ctxFor(db, neighbor), slug, { kind: "money" })).rejects.toMatchObject({ code: "invalid" });

    const newAccount = await createUser(db, "Former Guest");
    await transferGuestActivity(db, guest.userId, newAccount);
    const overview = await getProjectOverview(ctxFor(db, actor(newAccount, "Former Guest")), slug);
    expect(overview.support).toMatchObject({ votes: 1, hasVoted: true, pledgedCents: 2500, volunteerHours: 6 });
    expect(overview.discussion[0]).toMatchObject({ authorName: "Former Guest" });
  });

  it("tracks milestones, tasks, and policy items", async () => {
    const db = connection.db;
    const milestone = await addMilestone(ctxFor(db, owner), slug, { title: "Secure the lot", targetDate: "2027-03-01" });
    const task = await addTask(ctxFor(db, owner), slug, { title: "Call the land bank", milestoneId: milestone.id });
    await addTask(ctxFor(db, owner), slug, { title: "Soil test" });
    await setTaskStatus(ctxFor(db, owner), slug, task.id, "done");
    await addPolicyItem(ctxFor(db, owner), slug, {
      title: "Temporary use permit",
      jurisdiction: "City planning department",
      url: "https://example.org/permits",
    });
    await expect(addTask(ctxFor(db, neighbor), slug, { title: "Sneaky task" })).rejects.toMatchObject({ code: "forbidden" });

    const overview = await getProjectOverview(ctxFor(db, null), slug);
    expect(overview.roadmap).toMatchObject({ tasksDone: 1, tasksTotal: 2 });
    expect(overview.roadmap.milestones[0].tasks[0]).toMatchObject({ title: "Call the land bank", status: "done" });
    expect(overview.policy[0]).toMatchObject({ title: "Temporary use permit", status: "under_review" });
    expect(overview.proposals.merged).toBe(3);
    expect(overview.permissions.canEditPlan).toBe(false);
  });
});
