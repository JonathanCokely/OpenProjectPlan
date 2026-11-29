import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { jpegWithLocation, pdfWithText } from "../tests/fixtures";

// Uploads go from the browser straight to storage (the local-disk driver in
// development), then the app checks each file before it appears.

const run = Date.now().toString(36);
const owner = { name: "Ana Okafor", email: `ana-${run}@example.test`, password: "correct-horse-battery" };
const neighbor = { name: "Ben Tran", email: `ben-${run}@example.test`, password: "correct-horse-battery" };

async function signUp(page: Page, person: typeof owner) {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(person.name);
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Password").fill(person.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/dashboard");
}

test("an owner uploads photos and documents; a neighbor's file waits for review", async ({ page, browser }) => {
  await signUp(page, owner);
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill(`Lykins Corner Garden ${run}`);
  await page.getByLabel("One-paragraph summary").fill("A shared vegetable garden on the empty corner lot.");
  await page.getByRole("button", { name: "Create project and start the plan" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Lykins Corner Garden");
  const slug = new URL(page.url()).pathname.split("/")[2];

  // 1. The owner adds a phone photo (with GPS metadata) and a CSV.
  await page.goto(`/p/${slug}/files`);
  await page.locator('input[type="file"]').setInputFiles([
    { name: "IMG_2041.jpg", mimeType: "image/jpeg", buffer: Buffer.from(await jpegWithLocation(1600, 1200)) },
    { name: "seed-budget.csv", mimeType: "text/csv", buffer: Buffer.from("item,cost\nraised beds,1200\nsoil,400\n") },
  ]);
  await page.getByLabel("Title").first().fill("The corner today");
  await page.getByRole("button", { name: "Upload 2 files" }).click();
  await expect(page.getByText("2 files are now on the project.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^The corner today/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Seed budget/ })).toBeVisible();

  // 2. The photo leads the overview's gallery, and the stored copy has no location data.
  await page.goto(`/p/${slug}`);
  await expect(page.getByRole("heading", { name: "Renderings and photos" })).toBeVisible();
  const lead = page.locator('section[aria-labelledby="gallery-heading"] img').first();
  await expect.poll(() => lead.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const photoPage = await page.locator('section[aria-labelledby="gallery-heading"] a[href*="/files/"]').first().getAttribute("href");
  const fileId = photoPage!.split("/").pop()!;
  const original = await page.request.get(`/files/${fileId}`);
  expect(original.status()).toBe(200);
  const metadata = await sharp(await original.body()).metadata();
  expect(metadata.exif).toBeUndefined();
  expect(metadata.width).toBe(1600);

  // 3. A neighbor suggests a file. It's held for review and hidden from the public.
  const neighborContext = await browser.newContext();
  const neighborPage = await neighborContext.newPage();
  await signUp(neighborPage, neighbor);
  await neighborPage.goto(`/p/${slug}/files`);
  await expect(neighborPage.getByRole("heading", { name: "Suggest a file" })).toBeVisible();
  await neighborPage.locator('input[type="file"]').setInputFiles({
    name: "soil-test.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(pdfWithText("Soil test: lead below the city's action level")),
  });
  await neighborPage.getByRole("button", { name: "Upload file" }).click();
  await expect(neighborPage.getByText("1 file is waiting for a maintainer to review.")).toBeVisible();

  const publicPage = await (await browser.newContext()).newPage();
  await publicPage.goto(`/p/${slug}/files`);
  await expect(publicPage.getByText("Soil test")).toHaveCount(0);

  // 4. The owner reviews it, and it's shared. Text inside it is searchable.
  await page.goto(`/p/${slug}/files`);
  const pending = page.locator("li").filter({ hasText: "Soil test" }).first();
  await expect(pending.getByText("Waiting for review")).toBeVisible();
  await pending.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for review" })).toHaveCount(0);
  await publicPage.goto(`/p/${slug}/files?q=action%20level`);
  await expect(publicPage.getByRole("link", { name: /^Soil test/ })).toBeVisible();

  // 5. Files that aren't supported are refused before they upload.
  await page.locator('input[type="file"]').setInputFiles({ name: "page.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") });
  await expect(page.getByText("This type of file isn't supported.")).toBeVisible();
  await neighborContext.close();
});
