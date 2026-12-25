import { expect, test } from "../support/fixtures.mjs";

const card = (page, slug) => page.locator(`[data-item-link="${slug}"]`);

test("lists the library, searches and filters", async ({ page }) => {
  await page.goto("/");
  await expect(card(page, "how-git-stores-your-code")).toBeVisible();
  await page.getByLabel("Search the library").fill("rainbow");
  await expect(card(page, "how-a-rainbow-forms")).toBeVisible();
  await expect(card(page, "how-git-stores-your-code")).toHaveCount(0);

  await page.goto("/#/?type=pdf");
  await expect(page.locator(".item-card").first()).toBeVisible();
  for (const type of await page.locator(".item-card").evaluateAll((cards) => cards.map((c) => c.dataset.type))) expect(type).toBe("pdf");
});

test("opens an article and closes it with Escape", async ({ page }) => {
  await page.goto("/");
  await card(page, "how-git-stores-your-code").click();
  await expect(page.getByRole("dialog").locator(".rich-text pre").first()).toBeVisible();
  await expect(page).toHaveURL(/item=how-git-stores-your-code/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("draws a PDF", async ({ page }) => {
  await page.goto("/#/?item=writing-technical-specifications");
  const canvas = page.locator(".pdf-page canvas").first();
  await expect(canvas).toBeVisible();
  // Drawn = the page's own size and at least one pixel that is neither empty nor white.
  await expect
    .poll(() =>
      canvas.evaluate((element) => {
        if (element.width < 100) return false;
        const { data } = element.getContext("2d").getImageData(0, 0, element.width, element.height);
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 0 && data[i] < 128) return true;
        return false;
      }),
    )
    .toBe(true);
});

test("plays a video through YouTube's no-cookie player only", async ({ page }) => {
  await page.goto("/#/?item=steve-jobs-stanford-commencement");
  await expect(page.locator(".video-frame iframe")).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?/);
  await expect(page.frameLocator(".video-frame iframe").getByText("Test player")).toBeVisible();
});

test("links to other sites never pass on where the visitor came from", async ({ page }) => {
  await page.goto("/#/?item=how-git-stores-your-code");
  await expect(page.locator(".rich-text")).toBeVisible();
  const unsafe = await page.locator('a[target="_blank"]').evaluateAll((links) => links.filter((link) => !/\bno(referrer|opener)\b/.test(link.rel)).map((link) => link.href));
  expect(unsafe).toEqual([]);
});
