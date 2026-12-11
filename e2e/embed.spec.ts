import { expect, test, type Page } from "@playwright/test";

// Sharing a project and showing it on other websites: the share page, the loader
// script and card on a third-party page, oEmbed, the public JSON, and owner controls.

const run = Date.now().toString(36);
const owner = { name: "Elena Owner", email: `elena-${run}@example.test`, password: "correct-horse-battery" };
const title = `Indian Mound Overlook ${run}`;

async function signUp(page: Page) {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill(owner.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
}

test("share a project and show it on another website", async ({ page, browser, request, baseURL }) => {
  await signUp(page);
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(title);
  await page.getByLabel("One-paragraph summary").fill("Benches and native plants at the overlook.");
  await page.getByLabel("Funding goal in dollars (optional)").fill("8000");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const projectPath = new URL(page.url()).pathname;
  const slug = projectPath.split("/").pop()!;

  // The share page has the link, the code, and a live preview.
  await page.getByRole("link", { name: "Share", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Show it on your website" })).toBeVisible();
  await expect(page.getByLabel("Embed code")).toHaveValue(new RegExp(`<openprojectplan-project project="${slug}"`));
  await expect(page.frameLocator('iframe[title="Preview of the embedded card"]').getByRole("heading", { name: title })).toBeVisible();

  // A page on another site pastes the snippet.
  // Chrome asks before a public site may reach this computer (where the test server runs).
  const visitor = await browser.newContext({ permissions: ["local-network-access"] });
  const elsewhere = await visitor.newPage();
  // A made-up news site, served by the test itself.
  await elsewhere.route("https://northeast-news.test/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body><h1>Northeast News</h1>
        <openprojectplan-project project="${slug}" lang="es"><a href="${baseURL}${projectPath}">${title}</a></openprojectplan-project>
        <script src="${baseURL}/embed.js" async></script></body></html>`,
    }),
  );
  await elsewhere.goto("https://northeast-news.test/");
  const card = elsewhere.frameLocator("openprojectplan-project iframe");
  await expect(card.getByRole("heading", { name: title })).toBeVisible();
  await expect(card.getByRole("link", { name: "Apoyar este proyecto" })).toBeVisible();
  // The card reports its height and the iframe grows or shrinks to fit.
  await expect.poll(() => elsewhere.locator("openprojectplan-project iframe").evaluate((frame) => (frame as HTMLIFrameElement).style.height)).not.toBe("600px");
  await visitor.close();

  // oEmbed and the public JSON.
  const oembed = await request.get(`/api/oembed?url=${encodeURIComponent(`${baseURL}${projectPath}`)}`);
  expect(oembed.ok()).toBe(true);
  expect(await oembed.json()).toMatchObject({ type: "rich", version: "1.0", title });
  const json = await request.get(`/api/public/projects/${slug}?lang=en`);
  expect(json.headers()["access-control-allow-origin"]).toBe("*");
  expect(await json.json()).toMatchObject({ title, support: { fundingGoalUsd: 8000 } });

  // The owner limits embedding to one site, then turns it off.
  await page.goto(`${projectPath}/settings/sharing`);
  await page.getByLabel("Only on these websites (optional)").fill("northeastnews.example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  const limited = await request.get(`/embed/p/${slug}`);
  expect(limited.headers()["content-security-policy"]).toContain("frame-ancestors 'self' https://northeastnews.example");
  const fromElsewhere = await request.get(`/api/public/projects/${slug}`, { headers: { origin: "https://other.example" } });
  expect(fromElsewhere.headers()["access-control-allow-origin"]).toBeUndefined();

  await page.getByLabel("Let other websites show this project").uncheck();
  await page.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await request.get(`/embed/p/${slug}`)).status()).toBe(403);
});
