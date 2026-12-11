import { expect, test, type Locator, type Page } from "@playwright/test";

const run = Date.now().toString(36);
const owner = { name: "Rosa Rivera", email: `rosa-${run}@example.test`, password: "correct-horse-battery" };
const neighbor = { name: "Dev Patel", email: `dev-${run}@example.test`, password: "correct-horse-battery" };
const projectTitle = `Maple Street Pocket Park ${run}`;

async function signUp(page: Page, person: typeof owner) {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(person.name);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
}

async function signIn(page: Page, person: typeof owner) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
}

/** A click before React attaches its handlers does nothing, so wait until it has. */
async function hydrated(locator: Locator): Promise<Locator> {
  await expect.poll(() => locator.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactFiber")))).toBe(true);
  return locator;
}

async function replaceSectionText(page: Page, sectionTitle: string, text: string) {
  const editor = page.getByRole("textbox", { name: `${sectionTitle} content` });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(text);
}

test("start a project, edit the plan, propose, review, and support", async ({ page, browser }) => {
  // 1. The owner starts a project.
  await signUp(page, owner);
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(projectTitle);
  await page.getByLabel("One-paragraph summary").fill("Turn the vacant lot at Maple and 5th into a shaded pocket park.");
  // Riverside isn't on the shared list yet, so it's added (and waits for an admin's approval).
  await (await hydrated(page.getByLabel("Neighborhood"))).selectOption({ label: "Add a new neighborhood…" });
  await page.getByLabel("New neighborhood").fill("Riverside");
  await page.getByLabel("Funding goal in dollars (optional)").fill("40000");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: projectTitle })).toBeVisible();
  await expect(page.getByText("Your project is live.")).toBeVisible();
  const projectUrl = new URL(page.url()).pathname;

  // 2. The owner edits a section in the rich-text editor and saves a version.
  await page.getByRole("link", { name: "Edit plan" }).first().click();
  await replaceSectionText(page, "Budget and funding", "About $40,000 for shade trees, benches, and lighting.");
  await page.getByLabel("What changed?").fill("First budget estimate");
  await page.getByRole("button", { name: "Save new version" }).click();
  await expect(page.getByText("Saved a new version of the plan.")).toBeVisible();
  await expect(page.getByText("About $40,000 for shade trees, benches, and lighting.")).toBeVisible();

  // 3. The owner adds a milestone and a task.
  await page.goto(`${projectUrl}/roadmap`);
  await page.getByLabel("Milestone name").fill("Secure the lot");
  await page.getByRole("button", { name: "Add milestone" }).click();
  await expect(page.getByRole("heading", { name: "Secure the lot" })).toBeVisible();
  await page.getByLabel("Task name").fill("Call the land bank");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByText("Call the land bank")).toBeVisible();
  await signOut(page);

  // 4. A neighbor proposes a change.
  await signUp(page, neighbor);
  await page.goto(`${projectUrl}/propose`);
  await page.getByLabel("Proposal title").fill("Add a little free library");
  await page.getByLabel("Why this change?").fill("Kids on our block asked for one.");
  await replaceSectionText(page, "Proposed solution", "Shade trees, two benches, and a little free library.");
  await page.getByRole("button", { name: "Submit proposal" }).click();
  await expect(page.getByRole("heading", { name: /Add a little free library/ })).toBeVisible();
  await expect(page.getByText("Proposed changes")).toBeVisible();
  await expect(page.locator("ins.diff-added").first()).toBeVisible();
  const proposalUrl = new URL(page.url()).pathname;
  await signOut(page);

  // 5. The owner merges it.
  await signIn(page, owner);
  await page.goto(proposalUrl);
  await page.getByRole("button", { name: "Merge into the plan" }).click();
  await expect(page.getByText(/Merged by Rosa Rivera/)).toBeVisible();
  await page.goto(projectUrl);
  await expect(page.getByText("Shade trees, two benches, and a little free library.")).toBeVisible();
  await page.goto(`${projectUrl}/history`);
  await expect(page.getByText(/Merged proposal #1/)).toBeVisible();

  // 6. A guest with no account upvotes and comments.
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(projectUrl);
  await (await hydrated(guest.getByRole("button", { name: /Support this project/ }))).click();
  await expect(guest.getByRole("button", { name: /Supported/ })).toBeVisible();
  await guest.getByLabel("Comment").fill("I'd walk my dog here every day.");
  await guest.getByRole("button", { name: "Post comment" }).click();
  await expect(guest.getByText("I'd walk my dog here every day.")).toBeVisible();
  await expect(guest.getByText("Guest", { exact: true })).toBeVisible();
  await guestContext.close();
});
