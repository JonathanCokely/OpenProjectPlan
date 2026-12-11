import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DbConnection } from "@/server/db";
import {
  embedAllowedFor,
  embedDomainsInput,
  embedSnippets,
  frameAncestors,
  normalizeEmbedDomain,
  projectFromUrl,
} from "@/lib/embed";
import { createTranslator } from "@/lib/i18n/translator";
import {
  addMilestone,
  addTask,
  createInvitation,
  acceptInvitation,
  createProject,
  getEmbedData,
  getEmbedStats,
  listAuditEvents,
  recordEmbedEvent,
  toggleVote,
  updateProject,
  type Actor,
  type Ctx,
} from "@/server/domain";
import { hostFromReferrer } from "@/server/domain/embeds";
import { embedLoaderScript } from "@/server/embed/loader";
import { parseEmbedOptions, renderEmbedCard, renderEmbedMessage } from "@/server/embed/render";
import { actor, createTestDb, createUser } from "./helpers";

let connection: DbConnection;
let owner: Actor;
let maintainer: Actor;
let neighbor: Actor;
const ctx = (who: Actor | null, extra: Partial<Ctx> = {}): Ctx => ({ db: connection.db, actor: who, translator: null, ...extra });

beforeAll(async () => {
  connection = await createTestDb();
  owner = actor(await createUser(connection.db, "Rosa Owner"), "Rosa Owner");
  maintainer = actor(await createUser(connection.db, "Mia Maintainer"), "Mia Maintainer");
  neighbor = actor(await createUser(connection.db, "Dev Neighbor"), "Dev Neighbor");
});

afterAll(async () => {
  await connection?.close();
});

describe("which websites may embed a project", () => {
  it("reads website addresses the way people type them", () => {
    expect(normalizeEmbedDomain("https://www.NortheastNews.org/about")).toBe("www.northeastnews.org");
    expect(normalizeEmbedDomain("*.kcneighbors.org")).toBe("*.kcneighbors.org");
    expect(normalizeEmbedDomain("localhost:8080")).toBe("localhost:8080");
    expect(normalizeEmbedDomain("example.org.")).toBe("example.org");
    expect(normalizeEmbedDomain("not a site")).toBeNull();
    expect(normalizeEmbedDomain("intranet")).toBeNull();
    // A wildcard over a whole top-level domain would allow nearly any site.
    expect(normalizeEmbedDomain("*.org")).toBeNull();
    expect(normalizeEmbedDomain("javascript:alert(1)")).toBeNull();
  });

  it("accepts one per line, drops duplicates, and rejects junk", () => {
    expect(embedDomainsInput.parse("example.org\nhttps://example.org/news, *.kc.org")).toEqual(["example.org", "*.kc.org"]);
    expect(embedDomainsInput.parse("")).toEqual([]);
    expect(embedDomainsInput.safeParse("example.org\nthis is not").success).toBe(false);
    expect(embedDomainsInput.safeParse(Array.from({ length: 21 }, (_, i) => `site${i}.org`)).success).toBe(false);
  });

  it("turns the list into a frame-ancestors policy", () => {
    expect(frameAncestors([])).toBeNull();
    expect(frameAncestors(["example.org", "*.kc.org", "localhost:3000"])).toBe(
      "'self' https://example.org https://*.kc.org http://localhost:3000 https://localhost:3000",
    );
  });

  it("matches the pages allowed to read the public JSON", () => {
    expect(embedAllowedFor("https://evil.test", [])).toBe(true);
    expect(embedAllowedFor("https://www.kc.org", ["*.kc.org"])).toBe(true);
    expect(embedAllowedFor("https://kc.org.evil.test", ["*.kc.org"])).toBe(false);
    expect(embedAllowedFor("http://example.org", ["example.org"])).toBe(false);
    expect(embedAllowedFor("http://localhost:3000", ["localhost:3000"])).toBe(true);
    expect(embedAllowedFor(null, ["example.org"])).toBe(false);
  });
});

describe("links and code", () => {
  it("finds the project in a pasted link", () => {
    const app = "https://plans.example.org";
    expect(projectFromUrl("https://plans.example.org/p/maple-park", app)).toEqual({ slug: "maple-park", lang: null });
    expect(projectFromUrl("https://plans.example.org/es/p/maple-park/", app)).toEqual({ slug: "maple-park", lang: "es" });
    expect(projectFromUrl("https://plans.example.org/p/maple-park?lang=es", app)).toEqual({ slug: "maple-park", lang: "es" });
    expect(projectFromUrl("https://plans.example.org/p/maple-park/files", app)).toBeNull();
    expect(projectFromUrl("https://elsewhere.test/p/maple-park", app)).toBeNull();
    expect(projectFromUrl("not a url", app)).toBeNull();
  });

  it("writes snippets with safe attributes", () => {
    const { script, iframe, iframeUrl } = embedSnippets("https://plans.example.org", { slug: "maple", title: 'Parks & "Rec" <now>' }, { lang: "es", layout: "compact", hide: ["image"] });
    expect(script).toContain('<openprojectplan-project project="maple" lang="es" layout="compact" hide="image">');
    expect(script).toContain("Parks &amp; &quot;Rec&quot; &lt;now&gt;");
    expect(script).toContain('<script src="https://plans.example.org/embed.js" async></script>');
    expect(iframeUrl).toBe("https://plans.example.org/embed/p/maple?lang=es&layout=compact&hide=image");
    expect(iframe).toContain('sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"');
  });

  it("reads card options from the address", () => {
    expect(parseEmbedOptions(new URLSearchParams("layout=compact&hide=image,bogus,stats&id=opp-embed-1"))).toEqual({
      layout: "compact",
      hide: ["image", "stats"],
      id: "opp-embed-1",
    });
    expect(parseEmbedOptions(new URLSearchParams("layout=giant&id=<script>"))).toEqual({ layout: "card", hide: [], id: null });
  });

  it("builds a loader script that parses and trusts only this site's messages", () => {
    const source = embedLoaderScript("https://plans.example.org");
    expect(() => new Function(source)).not.toThrow();
    expect(source).toContain("customElements.define(NAME, ProjectEmbed)");
    expect(source).toContain('var ORIGIN = "https://plans.example.org";');
    expect(source).toContain("event.origin !== ORIGIN");
  });

  it("keeps only the embedding site's host from the Referer", () => {
    expect(hostFromReferrer("https://www.northeastnews.org/2026/12/parks?x=1", "plans.example.org")).toBe("www.northeastnews.org");
    expect(hostFromReferrer("https://plans.example.org/p/maple/share", "plans.example.org")).toBe("");
    expect(hostFromReferrer(null)).toBe("");
  });
});

describe("the embedded card", () => {
  let slug: string;

  beforeAll(async () => {
    const project = await createProject(ctx(owner), {
      title: "Maple & 5th <Pocket> Park",
      summary: "Shade, benches, and a little free library.",
      neighborhood: "Pendleton Heights",
      fundingGoal: 20000,
    });
    slug = project.slug;
    const milestone = await addMilestone(ctx(owner), slug, { title: "Secure the lot", targetDate: "2027-03-01" });
    await addTask(ctx(owner), slug, { title: "Call the land bank", milestoneId: milestone.id });
    await toggleVote(ctx(neighbor), slug);
    const { token } = await createInvitation(ctx(owner), { projectSlug: slug }, { role: "maintainer" });
    await acceptInvitation(ctx(maintainer), token, `${maintainer.userId}@example.test`);
  });

  it("shows what anyone can see of a public project", async () => {
    const data = await getEmbedData(ctx(owner), slug, "en");
    expect(data).toMatchObject({
      slug,
      title: "Maple & 5th <Pocket> Park",
      neighborhood: "Pendleton Heights",
      support: { supporters: 1, fundingGoalCents: 2_000_000 },
      roadmap: { tasksDone: 0, tasksTotal: 1, nextMilestone: { title: "Secure the lot", targetDate: "2027-03-01" } },
      image: null,
      contactEnabled: true,
    });
  });

  it("renders escaped, translated HTML with only its own script", async () => {
    const data = await getEmbedData(ctx(null), slug, "es");
    const html = renderEmbedCard(data, parseEmbedOptions(new URLSearchParams("id=opp-embed-2")), {
      translator: createTranslator("es"),
      nonce: "abc123",
      linkFor: (to) => `/embed/go/${slug}?to=${to}`,
    });
    expect(html).toContain('<html lang="es">');
    expect(html).toContain("Maple &amp; 5th &lt;Pocket&gt; Park");
    expect(html).not.toContain("<Pocket>");
    expect(html).toContain("Apoyar este proyecto");
    expect(html).toContain("1 mar 2027");
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('<script nonce="abc123">');
    expect(html).toContain('"opp-embed-2"');
    expect(html).toContain(`href="/embed/go/${slug}?to=support"`);

    const compact = renderEmbedCard(data, parseEmbedOptions(new URLSearchParams("layout=compact")), {
      translator: createTranslator("en"),
      nonce: "n",
      linkFor: () => "/x",
    });
    expect(compact).toContain('class="card compact"');
    expect(compact).not.toContain("little free library");
    expect(renderEmbedMessage("Not here.", createTranslator("en"), { nonce: "n", id: null })).toContain("Not here.");
  });

  it("isn't available for private projects, AI crawlers the owners refused, or when turned off", async () => {
    const secret = await createProject(ctx(owner), { title: "Private Draft", visibility: "private" });
    await expect(getEmbedData(ctx(owner), secret.slug, "en")).rejects.toMatchObject({ code: "not_found" });

    const quiet = await createProject(ctx(owner), { title: "No Agents Here", agentAccess: "none" });
    await expect(getEmbedData(ctx(null), quiet.slug, "en")).resolves.toBeTruthy();
    await expect(getEmbedData(ctx(null, { request: { aiAgent: "GPTBot" } }), quiet.slug, "en")).rejects.toMatchObject({ code: "not_found" });

    await updateProject(ctx(owner), quiet.slug, { embedEnabled: false });
    await expect(getEmbedData(ctx(null), quiet.slug, "en")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lets only owners change embedding, and logs it", async () => {
    await expect(updateProject(ctx(maintainer), slug, { embedDomains: "example.org" })).rejects.toMatchObject({ code: "forbidden" });
    const updated = await updateProject(ctx(owner), slug, { embedDomains: "https://www.example.org/\n*.kc.org" });
    expect(updated.embedDomains).toEqual(["www.example.org", "*.kc.org"]);
    expect((await getEmbedData(ctx(null), slug, "en")).embedDomains).toEqual(["www.example.org", "*.kc.org"]);
    await expect(updateProject(ctx(owner), slug, { embedDomains: "not a site at all" })).rejects.toMatchObject({ code: "invalid" });
    const events = await listAuditEvents(connection.db, { projectId: updated.id });
    expect(events.find((event) => event.action === "project.embed_changed")?.metadata).toMatchObject({ enabled: true, domains: ["www.example.org", "*.kc.org"] });
  });

  it("counts views and click-throughs by site, for the team only", async () => {
    const { id } = await getEmbedData(ctx(null), slug, "en");
    await recordEmbedEvent(connection.db, id, "www.example.org", "view");
    await recordEmbedEvent(connection.db, id, "www.example.org", "view");
    await recordEmbedEvent(connection.db, id, "www.example.org", "click");
    await recordEmbedEvent(connection.db, id, "", "view");
    const stats = await getEmbedStats(ctx(maintainer), slug);
    expect(stats.totals).toEqual({ views: 3, clicks: 1 });
    expect(stats.sites[0]).toMatchObject({ host: "www.example.org", views: 2, clicks: 1 });
    await expect(getEmbedStats(ctx(neighbor), slug)).rejects.toMatchObject({ code: "forbidden" });
  });
});
