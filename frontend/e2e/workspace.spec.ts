import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("review, inspect PDF, ask, compare, delete", async ({ page }) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await expect(button("Explore sample agreement")).toBeVisible();
  const capture = async (name: string) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: "../docs/screenshots/" + name + ".png" });
  };
  await capture("upload");
  await page.getByText("How citation matching works").click();
  await button("Run citation checks").click();
  await expect(page.getByText("8/8 edits rejected")).toBeVisible();
  await page.getByText("How citation matching works").click();

  await button("Explore sample agreement").click();
  await expect(page.locator("mark")).toContainText("infringement");
  await page.locator(".risk").nth(1).getByRole("button").click();
  await expect(page.locator("mark")).toContainText("renews");
  await capture("analysis");
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
  await button("Original PDF").click();
  await expect(page.locator("canvas")).toHaveAttribute("width", /^[1-9]/);
  await capture("original");
  await button("Text view").click();
  await button("Terms").click();
  await expect(page.getByText("$240,000", { exact: true })).toBeVisible();
  await button("Rules").click();
  await expect(page.locator(".panel .line").first()).toBeVisible();
  await button("Chat").click();
  await button("Can rates increase?").click();
  await page.locator(".bubble .cite").click();
  await expect(page.locator("mark")).toContainText("10%");
  await capture("chat");
  await page.getByLabel("Question").fill("Weather?");
  await button("Send").click();
  await expect(page.getByText(/The sample covers/)).toBeVisible();
  await capture("chat-guardrail");
  await page.reload();
  await button("Chat").click();
  await expect(page.locator(".assistant").first()).toContainText("Northwind");
  await page.getByRole("link", { name: "Library" }).click();
  await page
    .getByLabel("Select contract")
    .setInputFiles("../backend/examples/service_agreement.pdf");
  await button("Open document").click();
  await expect(
    page.getByText("Compare revisions", { exact: true }),
  ).toBeVisible();
  await page.getByRole("combobox").selectOption({ index: 1 });
  await expect(page.locator(".diff")).toContainText("MASTER SERVICES");
  await page.getByRole("link", { name: "Library" }).click();
  page.on("dialog", (d) => d.accept());
  await page.getByLabel("Delete service_agreement.pdf").click();
  await expect(page.getByText("service_agreement.pdf")).toHaveCount(0);
});

test("phone layout and dark theme", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Explore sample agreement").click();
  await page.getByLabel("Toggle theme").click();
  await expect(page.locator("mark")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("uploaded review advances from working to ready and prints matched passages", async ({
  page,
}) => {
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
