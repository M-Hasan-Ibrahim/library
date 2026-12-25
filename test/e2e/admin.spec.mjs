import { readFileSync } from "node:fs";
import { API, expect, test } from "../support/fixtures.mjs";

const PDF = "test/fixtures/documents/writing-technical-specifications.pdf";
const unique = (name, info) => `${name} ${info.project.name} ${Date.now().toString(36)}`;
const editor = (page) => page.locator(".doc-page");

async function signIn(page) {
  await page.goto("/");
  await page.getByRole("link", { name: "Admin login" }).click(); // through the Access stand-in and back
  await expect(page.getByRole("button", { name: "New item" })).toBeVisible();
}

async function newItem(page, type) {
  await page.getByRole("button", { name: "New item" }).click();
  await page.locator(".type-choice", { has: page.locator("strong", { hasText: new RegExp(`^${type}$`) }) }).click();
}

const publicItems = async (request) => (await request.get(`${API}/api/items`)).json();

test("writes, saves and publishes an article; the draft stays private until then", async ({ page, request }, info) => {
  const title = unique("Policy test", info);
  await signIn(page);
  await newItem(page, "Article");
  await page.getByLabel("Title").fill(title);
  await editor(page).click();
  await page.keyboard.insertText("Plain and ");
  await page.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.insertText("bold");

  // The editor's base styles come from a file, not from an inline <style>.
  await expect(editor(page)).toHaveCSS("white-space-collapse", "break-spaces");
  await expect(page.locator("style[data-tiptap-style]")).toHaveCount(0);

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Saved as a draft.")).toBeVisible();
  expect((await publicItems(request)).some((item) => item.title === title)).toBe(false);

  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).first().click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Publish/ });
  await expect.poll(async () => {
    if ((await publicItems(request)).some((item) => item.title === title)) return true;
    if (await confirm.count()) await confirm.last().click({ timeout: 1000 }).catch(() => {});
    return false;
  }).toBe(true);
});

test("pasted HTML cannot run scripts or keep unsafe links", async ({ page, browserName }) => {
  test.skip(browserName === "firefox", "Firefox gives a scripted paste no data");
  await signIn(page);
  await newItem(page, "Article");
  await editor(page).click();
  await editor(page).evaluate((element) => {
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<p>safe text <a href="javascript:window.injected=1">bad link</a> <a href="https://example.com/">good link</a></p>' +
        '<img src="x" onerror="window.injected=1"><script>window.injected=1</script><iframe src="https://attacker.example/"></iframe><svg onload="window.injected=1"></svg>',
    );
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(editor(page)).toContainText("safe text");
  await expect(editor(page).locator('a[href^="javascript:"], script, iframe, svg, img[src="x"]')).toHaveCount(0);
  await expect(editor(page).locator('a[href="https://example.com/"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
});

test("marks a block that cannot be saved", async ({ page }, info) => {
  await signIn(page);
  await newItem(page, "Article");
  await page.getByLabel("Title").fill(unique("Too long", info));
  await editor(page).click();
  await page.keyboard.insertText("a".repeat(20_001));
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.locator(".editor-summary")).toBeVisible();
  await expect(editor(page).locator("[data-block-id]").first()).toHaveCSS("outline-style", "solid");
});

test("uploads a PDF; only the admin can read it before it is published", async ({ page, request }, info) => {
  await signIn(page);
  await newItem(page, "PDF");
  await page.getByLabel("Choose a PDF file").setInputFiles({ name: "test upload.pdf", mimeType: "application/pdf", buffer: readFileSync(PDF) });
  await expect(page.getByRole("button", { name: "Replace PDF" })).toBeVisible();
  await page.getByLabel("Title").fill(unique("PDF test", info));

  const admin = await page.getByRole("link", { name: /^Open/ }).getAttribute("href");
  expect(admin).toContain("/api/admin/files/pdf/");
  const anonymous = await request.get(admin, { maxRedirects: 0 });
  expect(anonymous.status()).toBe(302); // to the sign-in page
  expect((await request.get(admin.replace("/api/admin/files/", "/files/"))).status()).toBe(404);

  await page.getByRole("button", { name: "Preview" }).click(); // drawn from the signed-in address
  await expect.poll(() => page.locator(".pdf-page canvas").first().evaluate((canvas) => canvas.width)).toBeGreaterThan(100);
});

test("shows a video's thumbnail from YouTube", async ({ page }) => {
  await signIn(page);
  await newItem(page, "Video");
  await page.getByLabel("YouTube video").fill("https://youtu.be/aircAruvnKk");
  const image = page.locator(".video-card__image");
  await expect(image).toHaveAttribute("src", "https://i.ytimg.com/vi/aircAruvnKk/hqdefault.jpg");
  await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0); // loaded, not blocked
});

test("signing out removes the admin interface", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You have been logged out.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Admin login" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New item" })).toHaveCount(0);
});
