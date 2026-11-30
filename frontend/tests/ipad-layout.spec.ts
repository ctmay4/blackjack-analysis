import { expect, startPractice, test } from "./helpers";

test.use({ hasTouch: true, deviceScaleFactor: 2 });

for (const [width, height] of [
  [768, 1024],
  [820, 1180],
  [1180, 820],
  [1024, 1366],
  [1366, 1024],
]) {
  test(`the practice table and chart fit iPad ${width}×${height}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await startPractice(page);
    await expect(page.getByText("Advanced", { exact: true })).toBeInViewport();
    await expect(page.getByText("History", { exact: true })).toBeInViewport();
    const actions = page.locator(".actions");
    const dealer = (await page.locator(".dealer-zone").boundingBox())!;
    const player = (await page.locator(".player-zone").boundingBox())!;
    expect(player.x).toBeGreaterThanOrEqual(dealer.x + dealer.width);
    expect(Math.abs(player.y - dealer.y)).toBeLessThan(3);
    const buttons = (await actions.boundingBox())!;
    expect(buttons.y + buttons.height).toBeLessThan(height);
    expect(
      (await actions.getByRole("button", { name: /Hit/ }).boundingBox())!
        .height,
    ).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("practice.png") });

    await page.getByRole("button", { name: "Open strategy chart" }).tap();
    await expect(page.getByRole("tab", { name: "Hard" })).toBeVisible();
    const region = page.getByRole("region", { name: "Hard strategy chart" });
    await region.evaluate((element) => {
      element.scrollTop = 180;
    });
    const column = region.getByRole("columnheader", { name: "You" });
    const header = (await column.boundingBox())!;
    const viewport = (await region.boundingBox())!;
    expect(Math.abs(header.y - viewport.y)).toBeLessThan(6);
    const tab = page.getByRole("tab", { name: "Pairs" });
    await tab.tap();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("table")).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("chart.png") });
    await page.getByRole("button", { name: "Close overlay" }).tap();
    await page.getByRole("button", { name: "Simulation", exact: true }).tap();
    const simulation = page.getByRole("region", {
      name: "Simulation workspace",
    });
    await expect(simulation.getByLabel("Rounds per strategy")).toBeVisible();
    await expect(
      simulation.getByRole("button", { name: "Run simulation" }),
    ).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath("simulation.png") });
  });
}
