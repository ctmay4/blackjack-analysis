import AxeBuilder from "@axe-core/playwright";
import { test, expect, readSaved, startPractice } from "./helpers";
import type { Page } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function accessible(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

test("the expanded practice setup exposes the settings and table rules", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Customize practice", exact: true })
    .click();
  await expect(page.getByLabel("Practice focus")).toBeVisible();
  await page.getByText("Table rules", { exact: true }).click();
  await expect(page.getByLabel("Dealer behavior")).toBeVisible();
  // Firefox can crash while axe scans this expanded form. Keep the existing
  // Firefox scans of quick start and the in-session settings dialog enabled.
  if (browserName !== "firefox") await accessible(page);
});

test("WCAG checks cover setup, gameplay, and every overlay", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Start practice" }),
  ).toBeEnabled();
  await accessible(page);
  await startPractice(page);
  await expect(page.locator(".player-hand")).toBeVisible();
  await accessible(page);
  for (const name of [
    "Open strategy chart",
    "Open session settings",
    "Open saved history",
    "Keyboard shortcuts ↗",
    "Explore your progress ↗",
    "View session summary ↗",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    if (name === "Open strategy chart") {
      await expect(page.getByRole("table")).toHaveCount(1);
      for (const section of ["Hard", "Soft", "Pairs"]) {
        await page.getByRole("tab", { name: section }).click();
        const region = page.getByRole("region", {
          name: `${section} strategy chart`,
          exact: true,
        });
        await expect(region).toHaveAttribute("tabindex", "0");
        await region.focus();
        await expect(region).toBeFocused();
      }
    }
    await accessible(page);
    await page.getByRole("button", { name: "Close overlay" }).click();
  }
});

test("chart drill confirmation and active target are accessible on narrow screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await startPractice(page);
  await page.getByRole("button", { name: "Open strategy chart" }).click();
  await page
    .getByRole("button", {
      name: "Practice Hard 16 (10, 6) vs 10: hit",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Confirm chart drill" }),
  ).toBeFocused();
  await accessible(page);
  await page.screenshot({
    path: test.info().outputPath("chart-drill-confirmation.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Confirm chart drill" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".drill-target")).toContainText(
    "Hard 16 (10, 6) vs 10",
  );
  await accessible(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath("chart-drill-active.png"),
    fullPage: true,
  });
});

test("modal traps keyboard focus, ignores game shortcuts, and restores focus", async ({
  page,
}) => {
  await page.goto("/");
  await startPractice(page);
  const opener = page.getByRole("button", { name: "Open session settings" });
  await opener.click();
  const before = await readSaved(page);
  await page.getByLabel("Practice focus").focus();
  await page.keyboard.press("s");
  expect(await readSaved(page)).toEqual(before);
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press(key);
      expect(
        await page.evaluate(() => !!document.activeElement?.closest("dialog")),
      ).toBe(true);
    }
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("320px reflow and enlarged text keep setup, play, and history usable", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  // Audit narrow-screen styles too: desktop overrides can hide mobile contrast
  // failures, including the action-footer text.
  await startPractice(page);
  await accessible(page);
  // Text-only enlargement complements narrow viewport coverage (not browser zoom).
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await expect(page.locator(".player-hand")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Stand S", exact: true }).click();
  await expect(page.getByRole("button", { name: "Next hand" })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("narrow-large-text.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open saved history" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("populated history, charts, and review are accessible with release screenshots", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await startPractice(page);
  await expect(page.locator(".player-hand")).toBeVisible();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const path = testInfo.outputPath(`practice-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`practice-${width}`, {
      path,
      contentType: "image/png",
    });
  }
  await page.getByRole("button", { name: "Stand S", exact: true }).click();
  await expect(page.getByRole("button", { name: "Next hand" })).toBeVisible();
  await page.getByRole("button", { name: "View session summary ↗" }).click();
  await page.getByRole("button", { name: "End session", exact: false }).click();
  await expect(
    page.getByRole("heading", { name: "Set up your practice" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open saved history" }).click();
  await expect(page.getByLabel("Cumulative statistics")).toContainText(
    "1 ended sessions",
  );
  await accessible(page);
  await expect(
    page.getByRole("img", { name: "Cumulative accuracy", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Cumulative settled profit", exact: true }),
  ).toBeVisible();
  await page.getByText("View progress data", { exact: true }).click();
  await accessible(page);
  await page.getByRole("button", { name: /Review session 1/ }).click();
  await expect(
    page.getByRole("heading", { name: "Session review", exact: true }),
  ).toBeVisible();
  await accessible(page);
});

test("forced colors retain keyboard focus and usable practice controls", async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(browserName === "webkit", "WebKit does not emulate forced-colors.");
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.goto("/");
  await startPractice(page);
  expect(
    await page.evaluate(() => matchMedia("(forced-colors: active)").matches),
  ).toBe(true);
  await expect(page.locator(".table-watermark")).toBeHidden();
  await expect(page.locator(".card").first()).toHaveCSS(
    "border-top-style",
    "solid",
  );
  const stand = page.getByRole("button", { name: "Stand S", exact: true });
  await page.keyboard.press("Tab");
  await stand.focus();
  await expect(stand).toBeFocused();
  expect(
    await stand.evaluate((element) => getComputedStyle(element).outlineStyle),
  ).not.toBe("none");
  await page.screenshot({
    path: testInfo.outputPath("forced-colors.png"),
    fullPage: true,
  });
  await page.keyboard.press("s");
  await expect(page.getByRole("button", { name: "Next hand" })).toBeVisible();
  await page.keyboard.press("t");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("double activation cannot score or advance twice", async ({ page }) => {
  await page.goto("/");
  await startPractice(page);
  const before = await readSaved(page);
  await page
    .getByRole("button", { name: "Stand S", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(page.getByRole("button", { name: "Next hand" })).toBeVisible();
  const after = await readSaved(page);
  expect(after!.revision).toBe(before!.revision + 1);
  await page.reload();
  await expect(page.getByRole("button", { name: "Next hand" })).toBeVisible();
  expect(await readSaved(page)).toEqual(after);
});
