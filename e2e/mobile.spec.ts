import { devices, expect, test, type Locator, type Page } from "@playwright/test";

// Phone-sized checks for the parts of the UI that only exist on small screens:
// the app-bar menu, the support bar with its pledge sheet, and pages that must
// never scroll sideways.
const pixel = devices["Pixel 7"];
test.use(pixel);

const run = Date.now().toString(36);
const owner = { name: "Amina Hassan", email: `amina-${run}@example.test`, password: "correct-horse-battery" };
const projectTitle = `Lykins Corner Garden ${run}`;

/** Waits until React has hydrated the element, so its handlers are attached. */
async function hydrated(locator: Locator): Promise<Locator> {
  await expect.poll(() => locator.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactFiber")))).toBe(true);
  return locator;
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `page is ${overflow}px wider than the screen`).toBeLessThanOrEqual(0);
}

test("phone layout: menu, neighborhood signs, support bar, and pledge sheet", async ({ page, browser }) => {
  // An organizer signs up and starts a project in Lykins, all on a phone.
  await page.goto("/sign-up");
  await expectNoSidewaysScroll(page);
  await page.getByLabel("Your name").fill(owner.name);
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill(owner.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
  await expectNoSidewaysScroll(page);

  // The app bar collapses into a menu that knows who is signed in.
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Your dashboard" })).toBeVisible();
  await expect(page.getByText(`Signed in as ${owner.name}`)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");

  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(projectTitle);
  await page.getByLabel("One-paragraph summary").fill("Raised beds and a shade tree on the empty corner lot.");
  await (await hydrated(page.getByLabel("Neighborhood"))).selectOption("Lykins");
  await page.getByLabel("Funding goal in dollars (optional)").fill("5000");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: projectTitle })).toBeVisible();
  const projectUrl = new URL(page.url()).pathname;
  await expectNoSidewaysScroll(page);

  // The Files tab, with its upload panel, fits the screen too.
  await page.goto(`${projectUrl}/files`);
  await expect(page.getByRole("heading", { name: "Add files" })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The neighborhood quick filter finds it.
  await page.goto("/");
  await expectNoSidewaysScroll(page);
  await page.getByRole("link", { name: "Lykins", exact: true }).click();
  await page.waitForURL(/q=Lykins/);
  await expect(page.getByRole("link", { name: new RegExp(projectTitle) })).toBeVisible();

  // A guest supports it from the bar at the bottom of the screen, leaves a phone number
  // for the organizers in the sheet that opens, then pledges from the pledge sheet.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = pixel;
  const guestContext = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });
  const guest = await guestContext.newPage();
  await guest.goto(projectUrl);
  await expectNoSidewaysScroll(guest);
  await (await hydrated(guest.getByRole("button", { name: /^Support/ }))).click();
  await expect(guest.getByRole("button", { name: /^Supported/ })).toBeVisible();
  const thanks = guest.getByRole("dialog", { name: "Thanks for your support!" });
  await expect(thanks).toBeVisible();
  await expectNoSidewaysScroll(guest);
  await thanks.getByLabel("Phone").fill("816-555-0177");
  await thanks.getByRole("button", { name: "Share with the organizers" }).click();
  await expect(thanks.getByText("Thanks! The organizers can reach you now.")).toBeVisible();
  await thanks.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(thanks).toBeHidden();

  await guest.getByRole("button", { name: "Pledge", exact: true }).click();
  const sheet = guest.getByRole("dialog", { name: "Pledge money, time, or help" });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Amount (USD)").fill("40");
  await sheet.getByRole("button", { name: "Pledge support" }).click();
  await expect(sheet.getByText("Thank you! Your pledge is recorded.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  await expect(guest.getByText("$40", { exact: true }).first()).toBeVisible();
  await guestContext.close();
});
