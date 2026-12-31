import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const audit = async (page: Page) => {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes[0].html.slice(0, 120)]),
  ).toEqual([]);
};
const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

test("pulls the folded word out of the sentence", async ({ page }) => {
  await page.goto("/");
  const pleat = page.locator(".hero .pleat");
  await expect(pleat).toHaveAttribute("aria-hidden", "true");
  await button(page, "Pull it open").click();
  await expect(pleat).toHaveAttribute("aria-hidden", "false");
  await expect(page.getByText("One word was folded away")).toBeVisible();
  await button(page, "Fold it back").click();
  await expect(pleat).toHaveAttribute("aria-hidden", "true");

  // The sheet itself can be dragged
  const box = (await page.locator(".big").boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 190, { steps: 6 });
  await page.mouse.up();
  await expect(button(page, "Fold it back")).toBeVisible();
});

test("shows what every false claim folded away", async ({ page }) => {
  await page.goto("/");
  const missing = page.locator(".foldit .missing");
  const expected = [
    "not",
    "for material breach not cured within 15 days of notice.",
    "by up to 10%",
    "until full payment is received.",
    "unless either party gives written notice at least 30 days before the end of the current term.",
    "caused by events beyond its control, including adverse market conditions.",
  ];
  const claims = page.locator(".claims button");
  await expect(claims).toHaveCount(expected.length);
  for (const [i, text] of expected.entries()) {
    await claims.nth(i).click();
    await expect(missing).toHaveText(text);
  }
  // Fold by hand: unfold everything, then hide one word
  await claims.nth(0).click();
  await button(page, "not, folded away").click();
  await expect(page.getByText("Nothing left out")).toBeVisible();
  await button(page, "infringement").click();
  await expect(missing).toHaveText("infringement");
  await button(page, "Unfold it all").click();
  await expect(missing).toHaveCount(0);
  await audit(page);
});

test("refuses every tampered quote", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("tbody tr")).toHaveCount(11);
  await expect(page.getByRole("cell", { name: "Refused" })).toHaveCount(11);
});

test("review, inspect PDF, ask, check, compare, delete", async ({ page }) => {
  await page.goto("/");
  await button(page, "Open the sample").click();
  await expect(page.locator("mark")).toContainText("infringement");
  await page.locator(".risk").nth(1).getByRole("button").click();
  await expect(page.locator("mark")).toContainText("renews");
  await page.locator(".risk").nth(3).getByRole("button").click();
  await expect(page.locator("mark b")).toHaveText("by up to 10% per year");
  await audit(page);

  await button(page, "Original PDF").click();
  await expect(page.locator("canvas")).toHaveAttribute("width", /^[1-9]/);
  await button(page, "Text view").click();
  await button(page, "Terms").click();
  await expect(page.getByText("$240,000", { exact: true })).toBeVisible();
  await button(page, "Days").click();
  await expect(page.locator(".panel .line").first()).toBeVisible();

  await button(page, "Ask").click();
  await button(page, "Can rates increase?").click();
  await page.locator(".bubble .cite").click();
  await expect(page.locator("mark")).toContainText("10%");
  await page.getByLabel("Question").fill("Weather?");
  await button(page, "Send").click();
  await expect(page.getByText(/The sample covers/)).toBeVisible();

  await button(page, "Check a quote").click();
  const quote = page.getByLabel("Quote to check");
  await quote.fill("The cap does … apply to Client’s liability");
  await expect(page.locator("mark b")).toHaveText("not");
  await expect(
    page.getByText("It’s on page 2. 5 words left out."),
  ).toBeVisible();
  await audit(page);
  await quote.fill("Client shall pay Vendor a total fee of $240");
  await expect(page.getByText("That isn’t in this contract.")).toBeVisible();

  await page.getByRole("link", { name: "Close" }).click();
  await page
    .getByLabel("Select contract")
    .setInputFiles("../backend/examples/service_agreement.pdf");
  await button(page, "Open document").click();
  await button(page, "Compare").click();
  await page.getByRole("combobox").selectOption({ index: 1 });
  await expect(page.locator(".diff")).toContainText("MASTER SERVICES");
  await page.getByRole("link", { name: "Close" }).click();
  page.on("dialog", (d) => d.accept());
  await page.getByLabel("Delete service_agreement.pdf").click();
  await expect(page.getByLabel("Delete service_agreement.pdf")).toHaveCount(0);
});

for (const width of [320, 390, 768])
  test(`fits a ${width}px screen, light and dark`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(page.locator("tbody tr")).toHaveCount(11);
    await noSidewaysScroll(page);
    await page.getByLabel("Toggle theme").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await audit(page);
    await button(page, "Open the sample").click();
    await expect(page.locator("mark")).toBeVisible();
    await noSidewaysScroll(page);
    await audit(page);
  });

test("uploaded review advances from working to ready and prints matched passages", async ({
  page,
}) => {
  test.skip(!!process.env.DEMO, "the public page has no model review");
  await page.route("**/ready", (route) =>
    route.fulfill({ json: { ai: true, ttl: 86400, max_mb: 20 } }),
  );
  await page.route("**/analysis/*", (route) =>
    route.fulfill({ json: { status: "working" } }),
  );
  await page.route("**/documents/*/status", (route) =>
    route.fulfill({ json: { status: "ready" } }),
  );
  const text = "Rent is due monthly.";
  const source = {
    page: null,
    end_page: null,
    text,
    start: 0,
    end: text.length,
  };
  let reads = 0;
  await page.route(/\/documents\/[a-f0-9-]+$/, (route) => {
    const working = reads++ === 0;
    return route.fulfill({
      json: {
        id: "example",
        filename: "Lease.docx",
        text,
        status: working ? "working" : "ready",
        started: Date.now() * 1e6,
        history: [],
        analysis: working
          ? null
          : {
              schema: {},
              tokens: 54,
              sections: 1,
              summary: "Rent terms",
              summary_sources: [],
              evidence: {},
              risks: [
                {
                  title: "Monthly rent",
                  description: "Check due dates",
                  score: 2,
                  source,
                },
              ],
            },
      },
    });
  });
  await page.goto("/");
  await page
    .getByLabel("Select contract")
    .setInputFiles("../backend/examples/service_agreement.pdf");
  await page.getByRole("button", { name: "Upload and analyze" }).click();
  await expect(page.locator(".banner")).toContainText("Analyzing");
  await expect(page.locator("mark")).toHaveText(text);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".print blockquote")).toContainText(text);
  await expect(page.locator(".workspace")).toBeHidden();
});
