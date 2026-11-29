import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";

// Walks the full path an AI app takes: OAuth discovery, client registration,
// sign-in and consent, token exchange, then MCP tool calls as that person.

const run = Date.now().toString(36);
const person = { name: "Mae Agent-User", email: `mae-${run}@example.test`, password: "correct-horse-battery" };
const redirectUri = "http://127.0.0.1:4567/callback";

const base64url = (buffer: Buffer) => buffer.toString("base64url");

test("an AI app connects over OAuth and files a proposal through MCP", async ({ page, baseURL }) => {
  const origin = baseURL!;

  // A person with a project.
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(person.name);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(`Corner Grocery Co-op ${run}`);
  await page.getByLabel("One-paragraph summary").fill("A member-owned grocery for a neighborhood without one.");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Corner Grocery Co-op");
  const slug = new URL(page.url()).pathname.split("/")[2];

  // 1. Unauthenticated MCP requests point the client at the protected-resource metadata.
  const challenge = await fetch(`${origin}/api/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  expect(challenge.status).toBe(401);
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge.headers.get("www-authenticate") ?? "")?.[1];
  expect(metadataUrl).toBeTruthy();
  const resourceMetadata = await (await fetch(metadataUrl!)).json();
  const authServer = resourceMetadata.authorization_servers[0] as string;
  const issuerPath = new URL(authServer).pathname;
  const asMetadata = await (await fetch(`${origin}/.well-known/oauth-authorization-server${issuerPath}`)).json();

  // 2. Dynamic client registration.
  const registration = await fetch(asMetadata.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "E2E Agent",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  expect(registration.status).toBeLessThan(300);
  const { client_id: clientId } = await registration.json();

  // 3. Authorization code + PKCE, with the person approving on the consent page.
  const verifier = base64url(randomBytes(32));
  const codeChallenge = base64url(createHash("sha256").update(verifier).digest());
  const authorizeUrl = new URL(asMetadata.authorization_endpoint);
  for (const [key, value] of Object.entries({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "openid profile email offline_access",
    state: "e2e-state",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    resource: resourceMetadata.resource,
  })) {
    authorizeUrl.searchParams.set(key, value);
  }
  await page.route("http://127.0.0.1:4567/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  await page.goto(authorizeUrl.toString());
  await expect(page.getByRole("heading", { name: /Allow E2E Agent to use/ })).toBeVisible();
  const callback = page.waitForRequest((request) => request.url().startsWith(redirectUri));
  await page.getByRole("button", { name: "Allow access" }).click();
  const callbackUrl = new URL((await callback).url());
  expect(callbackUrl.searchParams.get("state")).toBe("e2e-state");
  const code = callbackUrl.searchParams.get("code")!;

  // 4. Token exchange, audience-bound to the MCP resource.
  const tokenResponse = await fetch(asMetadata.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
      resource: resourceMetadata.resource,
    }),
  });
  expect(tokenResponse.status).toBe(200);
  const { access_token: accessToken } = await tokenResponse.json();

  // 5. MCP over the 2026-07-28 protocol, as the person.
  const client = new Client({ name: "e2e-agent", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resourceMetadata.resource), {
      requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
    }),
  );
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual(
    expect.arrayContaining([
      "search_projects",
      "get_project",
      "get_plan",
      "propose_amendment",
      "add_comment",
      "list_files",
      "read_file",
      "save_document",
      "get_project_metrics",
    ]),
  );

  const plan = await client.callTool({ name: "get_plan", arguments: { slug } });
  const planText = (plan.content as Array<{ type: string; text: string }>)[0].text;
  const sectionId = /<!-- section id: (\S+) -->\n## Location and site/.exec(planText)?.[1];
  expect(sectionId).toBeTruthy();

  const filed = await client.callTool({
    name: "propose_amendment",
    arguments: {
      slug,
      title: "Describe the site",
      description: "Drafted with my assistant from the neighborhood walk notes.",
      patches: [{ action: "update", sectionId, body: "The former pharmacy at the corner, about 6,000 square feet." }],
    },
  });
  expect(filed.isError).toBeFalsy();

  // Numbers for a dashboard arrive as structured content.
  const metrics = await client.callTool({ name: "get_project_metrics", arguments: { slug } });
  expect((metrics.structuredContent as { totals: { proposals: { open: number } } }).totals.proposals.open).toBe(1);

  // A document the agent writes is saved to the project's files, waiting for review.
  const saved = await client.callTool({
    name: "save_document",
    arguments: { slug, title: "Walk notes", content: "# Walk notes\n\nThe corner needs shade and a bike rack.", category: "meeting_notes" },
  });
  expect(saved.isError).toBeFalsy();

  // Clients still on the 2025 protocol are served too (stateless).
  const legacyClient = new Client({ name: "e2e-legacy-agent", version: "1.0.0" });
  await legacyClient.connect(
    new StreamableHTTPClientTransport(new URL(resourceMetadata.resource), {
      requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
    }),
  );
  const found = await legacyClient.callTool({ name: "search_projects", arguments: { query: "Corner Grocery" } });
  expect((found.content as Array<{ text: string }>)[0].text).toContain(slug);
  await legacyClient.close();

  // Agents can't merge, and what they filed is labeled as AI-made.
  await page.goto(`/p/${slug}/proposals/1`);
  await expect(page.getByText("AI agent · E2E Agent").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Describe the site/ })).toBeVisible();

  // The saved document waits for the owner, labeled as AI-made.
  await page.goto(`/p/${slug}/files`);
  const pending = page.locator("li").filter({ hasText: "Walk notes" }).first();
  await expect(pending.getByText("AI agent · E2E Agent")).toBeVisible();
  await expect(pending.getByRole("button", { name: "Share" })).toBeVisible();
  await client.close();
});
