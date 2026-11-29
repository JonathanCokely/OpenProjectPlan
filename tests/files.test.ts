import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbConnection } from "@/server/db";
import { projectFiles } from "@/server/db/schema";
import {
  addComment,
  addTask,
  cleanupAbandonedUploads,
  completeFileUpload,
  createPledge,
  createProject,
  deleteFile,
  getCommunityMetrics,
  getFileDownloadUrl,
  getPortfolioMetrics,
  getProjectFile,
  getProjectMetrics,
  getProjectOverview,
  listFilesToReview,
  listProjectFiles,
  readFileContent,
  reviewFile,
  setTaskStatus,
  startFileUpload,
  toggleVote,
  updateFileDetails,
  uploadFileContent,
  weekStarts,
  type Actor,
  type Ctx,
} from "@/server/domain";
import { createMemoryStorage, type MemoryStorage } from "@/server/storage/memory";
import { eq } from "drizzle-orm";
import { jpegWithLocation, pdfWithText } from "./fixtures";
import { actor, createTestDb, createUser } from "./helpers";

let connection: DbConnection;
let storage: MemoryStorage;
let owner: Actor;
let neighbor: Actor;
let stranger: Actor;
let guest: Actor;
let ownerAgent: Actor;
let slug: string;
let privateSlug: string;

const as = (who: Actor | null): Ctx => ({ db: connection.db, actor: who, storage });

/** The browser's part of an upload: ask for a link, PUT the bytes, then confirm. */
async function upload(who: Actor, projectSlug: string, filename: string, bytes: Uint8Array, extra: Record<string, unknown> = {}) {
  const started = await startFileUpload(as(who), projectSlug, { filename, sizeBytes: bytes.byteLength, ...extra });
  await storage.simulateUpload(started.upload, bytes);
  return completeFileUpload(as(who), projectSlug, started.file.id);
}

beforeAll(async () => {
  connection = await createTestDb();
  storage = createMemoryStorage();
  const db = connection.db;
  owner = actor(await createUser(db, "Rosa Owner"), "Rosa Owner");
  neighbor = actor(await createUser(db, "Dev Neighbor"), "Dev Neighbor");
  stranger = actor(await createUser(db, "Sam Stranger"), "Sam Stranger");
  guest = actor(await createUser(db, "Anonymous", { guest: true }), "Anonymous", { isGuest: true });
  ownerAgent = { ...owner, via: "mcp", clientId: "client-123", clientName: "Claude" };
  slug = (await createProject(as(owner), { title: "Indian Mound Pocket Park", neighborhood: "Indian Mound", fundingGoal: 20000 })).slug;
  privateSlug = (await createProject(as(owner), { title: "Corner store draft", visibility: "private", neighborhood: "Lykins" })).slug;
});

afterAll(async () => {
  await connection?.close();
});

describe("adding files", () => {
  it("shares a maintainer's photo at once, without its location metadata", async () => {
    const file = await upload(owner, slug, "Site walk.jpg", await jpegWithLocation(), { category: "photo" });
    expect(file).toMatchObject({ status: "active", kind: "image", category: "photo", title: "Site walk", origin: "human" });
    expect(file.hasThumbnail).toBe(true);

    const [row] = await connection.db.select().from(projectFiles).where(eq(projectFiles.id, file.id));
    const stored = storage.objects.get(row.storageKey)!;
    expect((await sharp(Buffer.from(stored.body)).metadata()).exif).toBeUndefined();
    expect(stored.headers.contentDisposition).toContain('filename="Site walk.jpg"');
    expect(storage.objects.has(row.thumbnailKey!)).toBe(true);
  });

  it("holds a neighbor's file for review, visible only to them and maintainers", async () => {
    const file = await upload(neighbor, slug, "budget-draft.pdf", pdfWithText("Benches $6,500"));
    expect(file.status).toBe("pending");

    expect((await listProjectFiles(as(null), slug)).pending).toHaveLength(0);
    expect((await listProjectFiles(as(stranger), slug)).pending).toHaveLength(0);
    expect((await listProjectFiles(as(neighbor), slug)).pending.map((f) => f.id)).toContain(file.id);
    expect((await listProjectFiles(as(owner), slug)).pending.map((f) => f.id)).toContain(file.id);
    await expect(getProjectFile(as(stranger), slug, file.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(getFileDownloadUrl(as(null), file.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await listFilesToReview(as(owner))).map((f) => f.id)).toContain(file.id);

    const reviewed = await reviewFile(as(owner), slug, file.id, "approve");
    expect(reviewed.declined).toBe(false);
    const visible = await listProjectFiles(as(null), slug);
    expect(visible.files.map((f) => f.id)).toContain(file.id);
    const page = await getProjectFile(as(null), slug, file.id);
    expect(page.text).toContain("Benches");
    expect(page.reviewerName).toBe("Rosa Owner");
  });

  it("labels files from AI agents and always holds them for review, even for the owner", async () => {
    const report = await uploadFileContent(as(ownerAgent), slug, {
      filename: "status-report.md",
      title: "November status report",
      category: "study",
      data: new TextEncoder().encode("# November\n\nWe met with the land bank."),
    });
    expect(report).toMatchObject({ status: "pending", origin: "agent", agentClient: "Claude", kind: "text" });

    await expect(reviewFile(as(ownerAgent), slug, report.id, "approve")).rejects.toMatchObject({ code: "forbidden" });
    await expect(updateFileDetails(as(ownerAgent), slug, report.id, { title: "x" })).rejects.toMatchObject({ code: "forbidden" });

    const started = await startFileUpload(as(ownerAgent), slug, { filename: "render.png", sizeBytes: 10 });
    expect(started.reviewRequired).toBe(true);
    expect(started.file.origin).toBe("agent");
  });

  it("doesn't let guests or outsiders to private projects add files", async () => {
    await expect(startFileUpload(as(guest), slug, { filename: "a.pdf", sizeBytes: 10 })).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(startFileUpload(as(null), slug, { filename: "a.pdf", sizeBytes: 10 })).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(startFileUpload(as(stranger), privateSlug, { filename: "a.pdf", sizeBytes: 10 })).rejects.toMatchObject({ code: "not_found" });
  });

  it("refuses unsupported types, oversized files, and files that aren't what they claim", async () => {
    await expect(startFileUpload(as(owner), slug, { filename: "page.html", sizeBytes: 10 })).rejects.toMatchObject({ code: "invalid" });
    await expect(startFileUpload(as(owner), slug, { filename: "huge.pdf", sizeBytes: 26 * 1024 * 1024 })).rejects.toMatchObject({ code: "invalid" });

    const disguised = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    const started = await startFileUpload(as(owner), slug, { filename: "plan.pdf", sizeBytes: disguised.byteLength });
    await storage.simulateUpload(started.upload, disguised);
    await expect(completeFileUpload(as(owner), slug, started.file.id)).rejects.toThrow(/doesn't look like a PDF/);
    const [row] = await connection.db.select().from(projectFiles).where(eq(projectFiles.id, started.file.id));
    expect(row).toBeUndefined();
  });

  it("refuses an upload whose size doesn't match what was declared", async () => {
    const bytes = pdfWithText("Short");
    const started = await startFileUpload(as(owner), slug, { filename: "short.pdf", sizeBytes: bytes.byteLength + 50 });
    await storage.simulateUpload(started.upload, bytes);
    await expect(completeFileUpload(as(owner), slug, started.file.id)).rejects.toThrow(/size changed/);
  });

  it("doesn't let a still-valid upload link swap a file after it was checked", async () => {
    const original = pdfWithText("The real budget");
    const started = await startFileUpload(as(neighbor), slug, { filename: "real-budget.pdf", sizeBytes: original.byteLength });
    await storage.simulateUpload(started.upload, original);
    const file = await completeFileUpload(as(neighbor), slug, started.file.id);
    const [row] = await connection.db.select().from(projectFiles).where(eq(projectFiles.id, file.id));
    expect(row.storageKey).toMatch(/\/real-budget\.pdf$/);
    const stagingKey = new URL(started.upload.url).pathname.slice(1);
    expect(stagingKey).not.toBe(row.storageKey);
    expect(storage.objects.has(stagingKey)).toBe(false);

    // Reusing the link only reaches the landing spot, never the checked file...
    const swapped = pdfWithText("A different file!");
    await storage.simulateUpload(started.upload, swapped);
    expect(new TextDecoder().decode(storage.objects.get(row.storageKey)!.body)).toContain("The real budget");
    // ...and the daily cleanup clears the landing spot.
    await cleanupAbandonedUploads(connection.db, storage, { sweepUploadLinks: true });
    expect(storage.objects.has(stagingKey)).toBe(false);
    await deleteFile(as(neighbor), slug, file.id);
  });

  it("caps files waiting for review without letting them block maintainers", async () => {
    const project = await createProject(as(owner), { title: "Quota check" });
    const big = 25 * 1024 * 1024;
    const started: string[] = [];
    for (let index = 0; index < 10; index++) {
      started.push((await startFileUpload(as(neighbor), project.slug, { filename: `scan-${index}.pdf`, sizeBytes: big })).file.id);
    }
    await expect(startFileUpload(as(neighbor), project.slug, { filename: "one-more.pdf", sizeBytes: big })).rejects.toThrow(/waiting for review/);
    // Someone else's unfinished uploads don't use up the maintainer's space.
    const mine = await startFileUpload(as(owner), project.slug, { filename: "plan.pdf", sizeBytes: big });
    for (const id of [...started, mine.file.id]) await connection.db.delete(projectFiles).where(eq(projectFiles.id, id));
  });

  it("survives an upload being finished twice at once", async () => {
    const bytes = pdfWithText("Double click");
    const started = await startFileUpload(as(owner), slug, { filename: "double.pdf", sizeBytes: bytes.byteLength });
    await storage.simulateUpload(started.upload, bytes);
    const [first, second] = await Promise.all([
      completeFileUpload(as(owner), slug, started.file.id),
      completeFileUpload(as(owner), slug, started.file.id),
    ]);
    expect(first.id).toBe(second.id);
    expect((await getProjectFile(as(owner), slug, first.id)).file.status).toBe("active");
    await deleteFile(as(owner), slug, first.id);
  });

  it("only lets the uploader finish their own upload", async () => {
    const bytes = pdfWithText("Mine");
    const started = await startFileUpload(as(neighbor), slug, { filename: "mine.pdf", sizeBytes: bytes.byteLength });
    await storage.simulateUpload(started.upload, bytes);
    await expect(completeFileUpload(as(stranger), slug, started.file.id)).rejects.toMatchObject({ code: "not_found" });
    await deleteFile(as(neighbor), slug, started.file.id);
  });
});

describe("who can see what", () => {
  it("keeps members-only files from the public", async () => {
    const file = await upload(owner, slug, "lease-terms.pdf", pdfWithText("Lease"), { access: "members" });
    expect(file.access).toBe("members");
    expect((await listProjectFiles(as(null), slug)).files.map((f) => f.id)).not.toContain(file.id);
    expect((await listProjectFiles(as(neighbor), slug)).files.map((f) => f.id)).not.toContain(file.id);
    expect((await listProjectFiles(as(owner), slug)).files.map((f) => f.id)).toContain(file.id);
    await expect(getFileDownloadUrl(as(neighbor), file.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await getFileDownloadUrl(as(owner), file.id)).url).toMatch(/^memory:\/\/download\//);
  });

  it("hides files in private projects from outsiders", async () => {
    const file = await upload(owner, privateSlug, "draft.pdf", pdfWithText("Draft"));
    await expect(getFileDownloadUrl(as(stranger), file.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(getFileDownloadUrl(as(null), file.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await getFileDownloadUrl(as(owner), file.id)).url).toBeTruthy();
  });

  it("puts images in the overview gallery and documents in the documents list", async () => {
    const overview = await getProjectOverview(as(null), slug);
    expect(overview.files.images.map((f) => f.title)).toContain("Site walk");
    expect(overview.files.documents.map((f) => f.title)).toContain("Budget draft");
    expect(overview.files.pendingCount).toBe(0);
    expect((await getProjectOverview(as(owner), slug)).files.pendingCount).toBeGreaterThan(0);
  });
});

describe("reviewing and removing files", () => {
  it("deletes a declined file and its bytes", async () => {
    const file = await upload(neighbor, slug, "spam.png", await jpegWithLocation(200, 200));
    const [row] = await connection.db.select().from(projectFiles).where(eq(projectFiles.id, file.id));
    await reviewFile(as(owner), slug, file.id, "decline");
    expect(storage.objects.has(row.storageKey)).toBe(false);
    expect(storage.objects.has(row.thumbnailKey!)).toBe(false);
    await expect(getProjectFile(as(owner), slug, file.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("lets people withdraw their own suggestions but not delete shared files", async () => {
    const mine = await upload(neighbor, slug, "idea.md", new TextEncoder().encode("An idea"));
    await deleteFile(as(neighbor), slug, mine.id);
    const shared = (await listProjectFiles(as(owner), slug)).files[0];
    await expect(deleteFile(as(neighbor), slug, shared.id)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets maintainers edit details", async () => {
    const shared = (await listProjectFiles(as(owner), slug)).files.find((f) => f.title === "Site walk")!;
    const updated = await updateFileDetails(as(owner), slug, shared.id, { title: "Site walk, October", category: "photo", description: "Looking north" });
    expect(updated).toMatchObject({ title: "Site walk, October", description: "Looking north" });
    await expect(updateFileDetails(as(neighbor), slug, shared.id, { title: "Mine now" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("cleans up uploads that were never finished", async () => {
    const started = await startFileUpload(as(owner), slug, { filename: "never.pdf", sizeBytes: 100 });
    await connection.db.update(projectFiles).set({ createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) }).where(eq(projectFiles.id, started.file.id));
    expect(await cleanupAbandonedUploads(connection.db, storage)).toBeGreaterThanOrEqual(1);
    const [row] = await connection.db.select().from(projectFiles).where(eq(projectFiles.id, started.file.id));
    expect(row).toBeUndefined();
  });
});

describe("reading files for AI agents", () => {
  it("returns text in pages, and a preview image for photos", async () => {
    const long = "word ".repeat(5_000);
    const doc = await upload(owner, slug, "long-notes.txt", new TextEncoder().encode(long));
    const first = await readFileContent(as(ownerAgent), slug, doc.id, { maxChars: 10_000 });
    expect(first.kind).toBe("text");
    if (first.kind !== "text") return;
    expect(first.text.length).toBe(10_000);
    expect(first.nextOffset).toBe(10_000);
    const second = await readFileContent(as(ownerAgent), slug, doc.id, { offset: first.nextOffset!, maxChars: 50_000 });
    expect(second.kind === "text" && second.nextOffset).toBe(null);

    const photo = (await listProjectFiles(as(owner), slug)).files.find((f) => f.kind === "image")!;
    const image = await readFileContent(as(ownerAgent), slug, photo.id);
    expect(image.kind).toBe("image");
    if (image.kind === "image") expect(image.mimeType).toBe("image/webp");
  });
});

describe("metrics for reports and dashboards", () => {
  it("summarizes one project, with weekly activity", async () => {
    await toggleVote(as(neighbor), slug);
    await toggleVote(as(stranger), slug);
    await createPledge(as(neighbor), slug, { kind: "money", amount: 250 });
    await createPledge(as(stranger), slug, { kind: "volunteer_hours", hours: 6 });
    await addComment(as(neighbor), slug, { body: "Love it" });
    await addComment(as(ownerAgent), slug, { body: "Summary of the walk" });
    const task = await addTask(as(owner), slug, { title: "Call the land bank" });
    await setTaskStatus(as(owner), slug, task.id, "done");
    await addTask(as(owner), slug, { title: "Soil test" });

    const metrics = await getProjectMetrics(as(null), slug, { weeks: 8 });
    expect(metrics.totals).toMatchObject({
      supporters: 2,
      pledgedUsd: 250,
      fundingGoalUsd: 20000,
      fundingPercent: 1,
      volunteerHours: 6,
      comments: 2,
      commentsFromAi: 1,
      tasks: { done: 1, total: 2, percentDone: 50 },
    });
    expect(metrics.weekly).toHaveLength(8);
    const thisWeek = metrics.weekly.at(-1)!;
    expect(thisWeek).toMatchObject({ newSupporters: 2, pledgedUsd: 250, volunteerHoursPledged: 6, tasksCompleted: 1 });
    expect(metrics.totals.files.total).toBeGreaterThan(0);
    // The public doesn't count members-only files.
    expect((await getProjectMetrics(as(owner), slug)).totals.files.total).toBeGreaterThan(metrics.totals.files.total);
  });

  it("compares a person's projects and summarizes the community", async () => {
    const portfolio = await getPortfolioMetrics(as(owner));
    expect(portfolio.totals.projects).toBe(portfolio.projects.length);
    expect(portfolio.projects.map((p) => p.slug)).toEqual(expect.arrayContaining([slug, privateSlug]));
    await expect(getPortfolioMetrics(as(null))).rejects.toMatchObject({ code: "unauthenticated" });

    const community = await getCommunityMetrics(as(null), { neighborhood: "indian mound" });
    expect(community.totals.projects).toBe(1);
    expect(community.mostSupported[0].slug).toBe(slug);
    const everywhere = await getCommunityMetrics(as(null));
    // Private projects never count toward community numbers.
    expect(everywhere.byNeighborhood.map((n) => n.neighborhood)).not.toContain("Lykins");
  });

  it("starts weeks on Monday", () => {
    expect(weekStarts(2, new Date("2026-11-28T12:00:00Z"))).toEqual(["2026-11-16", "2026-11-23"]);
  });
});
