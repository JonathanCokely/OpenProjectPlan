import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbConnection } from "@/server/db";
import {
  completeFileUpload,
  createProject,
  listProjectFiles,
  queueTranslations,
  runTranslation,
  startFileUpload,
  submitContact,
  toggleVote,
  type Actor,
  type Ctx,
} from "@/server/domain";
import { buildMcpServer } from "@/server/mcp/server";
import { communityMetricsOutput, portfolioMetricsOutput, projectMetricsOutput } from "@/server/mcp/tools/metrics";
import { createMemoryStorage, type MemoryStorage } from "@/server/storage/memory";
import { pdfWithText, png } from "./fixtures";
import { actor, createTestDb, createUser } from "./helpers";

// Exercises the MCP server the way an AI app does, over an in-memory transport.
// (e2e/mcp-oauth.spec.ts covers the real HTTP endpoint and OAuth sign-in.)

let connection: DbConnection;
let storage: MemoryStorage;
let owner: Actor;
let neighbor: Actor;
let slug: string;
let membersOnlyId: string;
const clients: Client[] = [];

type TextBlock = { type: "text"; text: string };
const firstText = (result: Awaited<ReturnType<Client["callTool"]>>) => (result.content as TextBlock[]).find((block) => block.type === "text")!.text;

async function connectAs(who: Actor): Promise<Client> {
  const server = buildMcpServer({ db: connection.db, actor: who, storage });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-agent", version: "1.0.0" });
  await client.connect(clientTransport);
  clients.push(client);
  return client;
}

const ctxFor = (who: Actor): Ctx => ({ db: connection.db, actor: who, storage });

beforeAll(async () => {
  connection = await createTestDb();
  storage = createMemoryStorage();
  owner = actor(await createUser(connection.db, "Rosa Owner"), "Rosa Owner");
  neighbor = actor(await createUser(connection.db, "Dev Neighbor"), "Dev Neighbor");
  const project = await createProject(ctxFor(owner), {
    title: "Pendleton Heights Tool Library",
    summary: "A lending library for tools in the old firehouse.",
    neighborhood: "Pendleton Heights",
    category: "small_business",
    fundingGoal: 12000,
  });
  slug = project.slug;
  await toggleVote(ctxFor(neighbor), slug);

  const bytes = pdfWithText("Lease terms: $1 a year");
  const started = await startFileUpload(ctxFor(owner), slug, { filename: "lease.pdf", sizeBytes: bytes.byteLength, access: "members", category: "budget" });
  await storage.simulateUpload(started.upload, bytes);
  membersOnlyId = (await completeFileUpload(ctxFor(owner), slug, started.file.id)).id;
});

afterAll(async () => {
  await Promise.all(clients.map((client) => client.close().catch(() => {})));
  await connection?.close();
});

describe("what the server offers", () => {
  it("lists tools, prompts, and resource templates", async () => {
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "search_projects",
        "get_project",
        "get_plan",
        "get_plan_history",
        "get_roadmap",
        "get_discussion",
        "list_files",
        "read_file",
        "save_document",
        "upload_file",
        "create_upload_link",
        "finish_upload",
        "get_project_metrics",
        "get_portfolio_metrics",
        "get_community_metrics",
        "propose_amendment",
        "add_comment",
      ]),
    );
    const metricsTool = tools.find((tool) => tool.name === "get_project_metrics")!;
    expect(metricsTool.outputSchema).toBeDefined();
    expect(tools.find((tool) => tool.name === "read_file")!.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((tool) => tool.name === "save_document")!.annotations?.readOnlyHint).toBe(false);

    const { prompts } = await client.listPrompts();
    expect(prompts.map((prompt) => prompt.name)).toEqual(
      expect.arrayContaining(["funding_request", "status_report", "project_dashboard", "review_plan", "neighborhood_brief"]),
    );
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates.map((template) => template.uriTemplate)).toEqual(
      expect.arrayContaining(["opp://projects/{slug}/plan", "opp://projects/{slug}/files/{fileId}"]),
    );
  });
});

describe("numbers for dashboards", () => {
  it("returns structured metrics that match the published schemas", async () => {
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const project = await client.callTool({ name: "get_project_metrics", arguments: { slug, weeks: 4 } });
    expect(project.isError).toBeFalsy();
    const parsed = projectMetricsOutput.parse(project.structuredContent);
    expect(parsed.totals.supporters).toBe(1);
    expect(parsed.totals.fundingGoalUsd).toBe(12000);
    expect(parsed.weekly).toHaveLength(4);
    // The owner's agent sees the members-only file in the counts.
    expect(parsed.totals.files.total).toBe(1);

    const portfolio = await client.callTool({ name: "get_portfolio_metrics", arguments: {} });
    expect(portfolioMetricsOutput.parse(portfolio.structuredContent).projects[0].slug).toBe(slug);

    const community = await client.callTool({ name: "get_community_metrics", arguments: { neighborhood: "Pendleton Heights" } });
    const communityData = communityMetricsOutput.parse(community.structuredContent);
    expect(communityData.totals.projects).toBe(1);
    expect(communityData.mostSupported[0].url).toContain(`/p/${slug}`);
  });
});

describe("files through MCP", () => {
  it("saves a document the agent wrote, labeled as AI-made and waiting for review", async () => {
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const saved = await client.callTool({
      name: "save_document",
      arguments: { slug, title: "Funding request draft: Hall Family Foundation", content: "# Request\n\nWe ask for $12,000.", category: "funding_application" },
    });
    expect(saved.isError).toBeFalsy();
    expect(firstText(saved)).toContain("waits for a maintainer");

    const { pending } = await listProjectFiles(ctxFor(owner), slug);
    const draft = pending.find((file) => file.title.startsWith("Funding request draft"))!;
    expect(draft).toMatchObject({ origin: "agent", agentClient: "Claude", category: "funding_application", filename: "funding-request-draft-hall-family-foundation.md" });

    const read = await client.callTool({ name: "read_file", arguments: { slug, fileId: draft.id } });
    expect(firstText(read)).toContain("<community-content");
    expect(firstText(read)).toContain("We ask for $12,000.");
  });

  it("uploads a small image as base64 and returns a preview a model can see", async () => {
    const client = await connectAs({ ...neighbor, via: "mcp", clientName: "Claude" });
    const image = await png(640, 480);
    const uploaded = await client.callTool({
      name: "upload_file",
      arguments: { slug, filename: "concept.png", base64: Buffer.from(image).toString("base64"), category: "rendering", title: "Concept sketch" },
    });
    expect(uploaded.isError).toBeFalsy();
    const fileId = /file id ([0-9a-f-]{36})/.exec(firstText(uploaded))![1];

    const read = await client.callTool({ name: "read_file", arguments: { slug, fileId } });
    const imageBlock = (read.content as Array<{ type: string; mimeType?: string }>).find((block) => block.type === "image");
    expect(imageBlock?.mimeType).toBe("image/webp");

    const bad = await client.callTool({ name: "upload_file", arguments: { slug, filename: "x.png", base64: "not base64!!" } });
    expect(bad.isError).toBe(true);
  });

  it("hands out an upload link for large files, then finishes the upload", async () => {
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude Code" });
    const bytes = pdfWithText("Traffic study for the firehouse block");
    const link = await client.callTool({ name: "create_upload_link", arguments: { slug, filename: "traffic-study.pdf", sizeBytes: bytes.byteLength, category: "study" } });
    expect(link.isError).toBeFalsy();
    const details = JSON.parse(firstText(link)) as { fileId: string; uploadUrl: string; headers: Record<string, string>; curl: string };
    expect(details.curl).toContain("curl --fail -X PUT");
    await storage.simulateUpload({ url: details.uploadUrl, method: "PUT", headers: details.headers, expiresAt: new Date() }, bytes);

    const finished = await client.callTool({ name: "finish_upload", arguments: { slug, fileId: details.fileId } });
    expect(firstText(finished)).toContain("waits for a maintainer");
  });

  it("keeps members-only files from agents of people who aren't members", async () => {
    const client = await connectAs({ ...neighbor, via: "mcp", clientName: "Claude" });
    const listed = JSON.parse(firstText(await client.callTool({ name: "list_files", arguments: { slug } }))) as { files: Array<{ id: string }> };
    expect(listed.files.map((file) => file.id)).not.toContain(membersOnlyId);
    const read = await client.callTool({ name: "read_file", arguments: { slug, fileId: membersOnlyId } });
    expect(read.isError).toBe(true);

    const ownerClient = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    expect(firstText(await ownerClient.callTool({ name: "read_file", arguments: { slug, fileId: membersOnlyId } }))).toContain("Lease terms");
  });
});

describe("prompts and resources", () => {
  it("fills prompts with the project's real data and completes project slugs", async () => {
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const prompt = await client.getPrompt({ name: "funding_request", arguments: { slug, funder: "Hall Family Foundation", amount: "$12,000" } });
    const message = (prompt.messages[0].content as TextBlock).text;
    expect(message).toContain("Pendleton Heights Tool Library");
    expect(message).toContain("Hall Family Foundation");
    expect(message).toContain("promises, not collected money");
    expect(message).toContain("save_document");

    const dashboard = await client.getPrompt({ name: "project_dashboard", arguments: {} });
    expect((dashboard.messages[0].content as TextBlock).text).toContain('"projects"');

    const completion = await client.complete({ ref: { type: "ref/prompt", name: "funding_request" }, argument: { name: "slug", value: "pendleton" } });
    expect(completion.completion.values).toContain(slug);
  });

  it("serves a plan as a resource", async () => {
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const listed = await client.listResources();
    expect(listed.resources.map((resource) => resource.uri)).toContain(`opp://projects/${slug}/plan`);
    const plan = await client.readResource({ uri: `opp://projects/${slug}/plan` });
    expect((plan.contents[0] as { text: string }).text).toContain("<!-- section id:");
  });
});

describe("what agents may reach", () => {
  it("leaves out projects whose owners turned AI agents away", async () => {
    const hidden = await createProject(ctxFor(owner), { title: "Quiet Planning Project", agentAccess: "none" });
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const search = await client.callTool({ name: "search_projects", arguments: { query: "Quiet Planning" } });
    expect(JSON.parse(firstText(search))).toEqual([]);
    const mine = await client.callTool({ name: "list_my_projects", arguments: {} });
    expect(firstText(mine)).not.toContain(hidden.slug);
    const direct = await client.callTool({ name: "get_project", arguments: { slug: hidden.slug } });
    expect(direct.isError).toBe(true);
  });

  it("refuses comments on read-only projects and never offers contact information", async () => {
    const readOnly = await createProject(ctxFor(owner), { title: "Read Only Project", agentAccess: "read" });
    await submitContact(ctxFor(neighbor), readOnly.slug, { name: "Dev", email: "dev@example.test", consent: true });
    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const read = await client.callTool({ name: "get_project", arguments: { slug: readOnly.slug } });
    expect(read.isError).toBeFalsy();
    expect(firstText(read)).not.toContain("dev@example.test");
    const comment = await client.callTool({ name: "add_comment", arguments: { slug: readOnly.slug, body: "Hello" } });
    expect(comment.isError).toBe(true);
    expect(firstText(comment)).toContain("read it, but not to comment");
    const { tools } = await client.listTools();
    expect(tools.some((tool) => /contact/i.test(tool.name))).toBe(false);
  });

  it("lists the codified lists and reads plans in Spanish", async () => {
    const translator = {
      model: "fake-model",
      translate: async (request: { to: string; items: Array<{ key: string; text: string }> }) =>
        Object.fromEntries(request.items.map((item) => [item.key, `[${request.to}] ${item.text}`])),
    };
    const project = await createProject(ctxFor(owner), { title: "Bilingual Bus Shelter" });
    await queueTranslations({ ...ctxFor(owner), translator }, project.id);
    await runTranslation(connection.db, project.id, "es", translator);

    const client = await connectAs({ ...owner, via: "mcp", clientName: "Claude" });
    const taxonomy = JSON.parse(firstText(await client.callTool({ name: "list_taxonomy", arguments: { language: "es" } })));
    expect(taxonomy.categories.find((c: { key: string }) => c.key === "public_space").label).toBe("Espacio público");

    const spanish = await client.callTool({ name: "get_plan", arguments: { slug: project.slug, language: "es" } });
    expect(firstText(spanish)).toContain("[es] Bilingual Bus Shelter");
  });
});
