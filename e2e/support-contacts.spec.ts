import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

// Visitors without an account can leave a name, email, or phone number when they support
// or pledge, and owners can move a project to another neighborhood after creating it.

const run = Date.now().toString(36);
const password = "correct-horse-battery";

async function hydrated(locator: Locator): Promise<Locator> {
  await expect.poll(() => locator.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactFiber")))).toBe(true);
  return locator;
}

async function signUp(page: Page, name: string) {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(`${name.split(" ")[0].toLowerCase()}-${run}@example.test`);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
}

/** Starts a project in Indian Mound and returns its address. */
async function startProject(page: Page, title: string): Promise<string> {
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(title);
  await page.getByLabel("One-paragraph summary").fill("Benches and shade along the bus stops on Independence Avenue.");
  await (await hydrated(page.getByLabel("Neighborhood"))).selectOption("Indian Mound");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function newVisitor(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  return { context, page };
}

test("guests leave contact details with their support or pledge, and organizers see them in Contacts", async ({ page, browser }) => {
  await signUp(page, "Teresa Organizer");
  const projectUrl = await startProject(page, `Indian Mound Benches ${run}`);

  // A guest supports the project and leaves a name and phone number.
  const supporter = await newVisitor(browser);
  await supporter.page.goto(projectUrl);
  const aside = supporter.page.getByRole("complementary", { name: "Support and project facts" });
  await (await hydrated(aside.getByRole("button", { name: /Support this project/ }))).click();
  await expect(aside.getByText("Thanks for your support!")).toBeVisible();
  // The pledge and “Get involved” forms in the sidebar have name fields too.
  const shareForm = aside.locator("form").filter({ has: supporter.page.getByRole("button", { name: "Share with the organizers" }) });
  await shareForm.getByLabel("Your name").fill("Rosa Vecina");
  await shareForm.getByLabel("Phone").fill("816-555-0101");
  await shareForm.getByRole("button", { name: "Share with the organizers" }).click();
  await expect(aside.getByText("Thanks! The organizers can reach you now.")).toBeVisible();
  await supporter.context.close();

  // Another guest pledges and adds a name and email. Guests' pledges stay anonymous in public.
  const pledger = await newVisitor(browser);
  await pledger.page.goto(projectUrl);
  const side = pledger.page.getByRole("complementary", { name: "Support and project facts" });
  await (await hydrated(side.locator("summary", { hasText: "Pledge money, time, or help" }))).click();
  const pledgeForm = side.locator("form").filter({ has: pledger.page.getByRole("button", { name: "Pledge support" }) });
  await expect(pledgeForm.getByRole("checkbox", { name: "Don't show my name publicly" })).toHaveCount(0);
  await pledgeForm.getByLabel("Amount (USD)").fill("25");
  await pledgeForm.getByLabel("Your name").fill("Tomás Fix");
  await pledgeForm.getByLabel("Email").fill(`tomas-${run}@example.test`);
  await pledgeForm.getByRole("button", { name: "Pledge support" }).click();
  await expect(pledgeForm.getByText("Thank you! Your pledge is recorded, and the organizers can reach you.")).toBeVisible();
  await expect(side.getByText("A neighbor")).toBeVisible();
  await expect(pledger.page.getByText("Tomás Fix")).toHaveCount(0);
  await pledger.context.close();

  await page.goto(`${projectUrl}/contacts`);
  const rosa = page.getByRole("listitem").filter({ hasText: "Rosa Vecina" });
  await expect(rosa.getByText("816-555-0101")).toBeVisible();
  await expect(rosa.getByText("Supports this project")).toBeVisible();
  const tomas = page.getByRole("listitem").filter({ hasText: "Tomás Fix" });
  await expect(tomas.getByText(`tomas-${run}@example.test`)).toBeVisible();
  await expect(tomas.getByText("Pledged $25")).toBeVisible();
});

test("owners change a project's neighborhood from the project page", async ({ page }) => {
  await signUp(page, "Omar Owner");
  const title = `Indian Mound Shade Trees ${run}`;
  await startProject(page, title);
  const header = page.locator("h1", { hasText: title }).locator("..");
  await expect(header.getByText("Indian Mound", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Change neighborhood" }).click();
  await page.waitForURL(/\/settings#project-neighborhood$/);
  // The new-project form stays in the page, hidden, for the browser's Back button.
  const neighborhood = await hydrated(page.getByLabel("Neighborhood", { exact: true }).filter({ visible: true }));
  const stage = page.getByLabel("Stage", { exact: true }).filter({ visible: true });
  await expect(neighborhood).toHaveValue("Indian Mound");
  await neighborhood.selectOption("Sheffield");
  await stage.selectOption("planning");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Project details saved.")).toBeVisible();
  await expect(header.getByText("Sheffield", { exact: true })).toBeVisible();
  // The form shows what was saved, so saving again doesn't undo it.
  await expect(neighborhood).toHaveValue("Sheffield");
  await expect(stage).toHaveValue("planning");

  // A neighborhood that isn't listed yet works on this project right away.
  await neighborhood.selectOption({ label: "Add a new neighborhood…" });
  await page.getByLabel("New neighborhood").filter({ visible: true }).fill(`Northeast Riverfront ${run}`);
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(header.getByText(`Northeast Riverfront ${run}`, { exact: true })).toBeVisible();
  await expect(neighborhood).toHaveValue(`Northeast Riverfront ${run}`);
  await expect(page.getByLabel("New neighborhood").filter({ visible: true })).toHaveCount(0);
  await expect(stage).toHaveValue("planning");
  await expect(header.getByText("Planning", { exact: true })).toBeVisible();
});
