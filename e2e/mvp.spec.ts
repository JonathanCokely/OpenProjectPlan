import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

// Languages, contact sharing, organizations and invitations, and AI-agent access.

const run = Date.now().toString(36);
const organizer = { name: "Ana Organizer", email: `ana-${run}@example.test`, password: "correct-horse-battery" };
const helper = { name: "Ben Helper", email: `ben-${run}@example.test`, password: "correct-horse-battery" };
const projectTitle = `Lykins Tool Library ${run}`;
const orgName = `Lykins Neighbors ${run}`;

async function hydrated(locator: Locator): Promise<Locator> {
  await expect.poll(() => locator.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactFiber")))).toBe(true);
  return locator;
}

async function signUp(page: Page, person: typeof organizer) {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(person.name);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
}

async function newVisitor(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test("switch the site to Spanish and back, keeping clean addresses", async ({ browser }) => {
  const { context, page } = await newVisitor(browser);
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("banner").getByRole("link", { name: "Español" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("link", { name: "Ver proyectos" }).first()).toBeVisible();
  expect(new URL(page.url()).search).toBe("");

  // The choice is remembered as people move around.
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Qué bueno verlo de nuevo" })).toBeVisible();
  // A /es/ link always opens in Spanish, and ?lang=en switches back.
  await page.goto("/sign-in?lang=en");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/sign-in");
  await page.goto("/es/sign-in");
  await expect(page.getByRole("heading", { name: "Qué bueno verlo de nuevo" })).toBeVisible();
  await context.close();
});

test("a visitor shares contact info, and the organizer sees it in Contacts", async ({ page, browser }) => {
  await signUp(page, organizer);
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(projectTitle);
  await page.getByLabel("One-paragraph summary").fill("Lend tools from the old firehouse.");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: projectTitle })).toBeVisible();
  const projectUrl = new URL(page.url()).pathname;

  const visitor = await newVisitor(browser);
  await visitor.page.goto(projectUrl);
  const aside = visitor.page.getByRole("complementary", { name: "Support and project facts" });
  await (await hydrated(aside.locator("summary", { hasText: "Share my contact info" }))).click();
  // The pledge form in the sidebar has name and email fields too.
  const form = aside.locator("form").filter({ has: visitor.page.getByRole("button", { name: "Share my contact info" }) });
  await form.getByLabel("Your name").fill("Lucía Vecina");
  await form.getByLabel("Email").fill(`lucia-${run}@example.test`);
  await form.getByRole("checkbox", { name: "Volunteer" }).check();
  await form.getByRole("checkbox", { name: /Share my contact information/ }).check();
  await form.getByRole("button", { name: "Share my contact info" }).click();
  await expect(aside.getByText("Thanks! The organizers will get in touch.")).toBeVisible();
  await visitor.context.close();

  await page.goto(`${projectUrl}/contacts`);
  await expect(page.getByText("Lucía Vecina")).toBeVisible();
  await expect(page.getByText(`lucia-${run}@example.test`)).toBeVisible();
});

test("invite someone to an organization with a link", async ({ page, browser }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(organizer.email);
  await page.getByLabel("Password").fill(organizer.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");

  await page.goto("/orgs/new");
  await page.getByLabel("Name", { exact: true }).fill(orgName);
  await page.getByRole("button", { name: "Create the organization" }).click();
  await expect(page.getByRole("heading", { level: 1, name: orgName })).toBeVisible();
  const orgUrl = new URL(page.url()).pathname;

  await page.goto(`${orgUrl}/settings/members`);
  await page.getByRole("button", { name: "Make an invitation link" }).click();
  const link = await page.getByLabel("Invitation link").inputValue();
  expect(link).toContain("/invite/");

  const { context, page: invitee } = await newVisitor(browser);
  await signUp(invitee, helper);
  await invitee.goto(new URL(link).pathname);
  await expect(invitee.getByRole("heading", { name: `Join ${orgName}` })).toBeVisible();
  await (await hydrated(invitee.getByRole("button", { name: "Accept and join" }))).click();
  await expect(invitee.getByText("Welcome! You're a member now.")).toBeVisible();
  await context.close();

  await page.goto(`${orgUrl}/settings/members`);
  await expect(page.getByText(helper.name)).toBeVisible();
});

test("owners can turn AI agents away from a project", async ({ page, request }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(organizer.email);
  await page.getByLabel("Password").fill(organizer.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
  await page.goto("/projects/new");
  const title = `Quiet Corner Plan ${run}`;
  await page.getByLabel("Project name").fill(title);
  await page.getByText("No AI agents", { exact: true }).click();
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const projectUrl = new URL(page.url()).pathname;

  // Pages stream, so a refused crawler still gets a 200 response, but without the project in it.
  const asPerson = await request.get(projectUrl);
  expect(await asPerson.text()).toContain(title);
  const asCrawler = await request.get(projectUrl, { headers: { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)" } });
  expect(await asCrawler.text()).not.toContain(title);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain(`Disallow: ${projectUrl}`);
});
