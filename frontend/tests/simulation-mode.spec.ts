import AxeBuilder from "@axe-core/playwright";
import { test, expect, startPractice, readSaved } from "./helpers";

test("simulation replaces practice, supports custom rules, and preserves the active hand", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await startPractice(page);
  const saved = await readSaved(page);
  await expect(
    page.getByRole("button", { name: "Hand practice", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Simulation", exact: true }).click();
  const workspace = page.getByRole("region", { name: "Simulation workspace" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Hit", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("h");
  await page.keyboard.press("Enter");
  await expect(readSaved(page)).resolves.toEqual(saved);
  await expect(workspace.getByLabel("Random seed")).toBeHidden();
  await workspace.getByText("Advanced settings", { exact: true }).click();
  await workspace
    .getByRole("combobox", { name: "Decks", exact: true })
    .selectOption("2");
  await workspace.getByLabel("Dealer soft 17").selectOption("true");
  await workspace.getByLabel("Late surrender").check();
  await workspace.getByLabel("Double after split").uncheck();
  await workspace.getByLabel("Penetration (%)").fill("90");
  await workspace.getByRole("button", { name: "Run simulation" }).click();
  await expect(workspace.getByRole("status")).toContainText(
    "Simulation complete",
    { timeout: 60000 },
  );
  await expect(workspace.getByRole("table").getByRole("row")).toHaveCount(4);
  await expect(workspace.locator(".simulation-interval")).toHaveCount(3);
  const completed = await workspace.getByRole("table").innerText();
  const ramp = await workspace.locator(".simulation-ramp").boundingBox();
  const exercise = await workspace
    .getByRole("region", { name: "Expected value exercise" })
    .boundingBox();
  expect(exercise!.x).toBeGreaterThan(ramp!.x + ramp!.width);
  // The ramp shares the exercise section's row (fieldset margin aside);
  // it must not be pushed below the tall section.
  expect(Math.abs(ramp!.y - exercise!.y)).toBeLessThan(40);
  expect(exercise!.width).toBeGreaterThan(600);
  const options = workspace.getByRole("group", {
    name: "Optional table rules",
  });
  await expect(options.getByRole("checkbox")).toHaveCount(4);
  for (const checkbox of await options.getByRole("checkbox").all()) {
    const box = (await checkbox.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(20);
    const label = (await checkbox.locator("..").boundingBox())!;
    expect(label.height).toBeLessThanOrEqual(24);
  }
  await page.screenshot({
    path: test.info().outputPath("simulation-rules-desktop.png"),
    fullPage: true,
  });
  const scan = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const field of await workspace
      .locator(".simulation-form .field")
      .all()) {
      const lines = await field.evaluate((label) => {
        const range = document.createRange();
        range.selectNodeContents(label.firstChild!);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    }
    const prediction = (await workspace
      .getByRole("combobox", { name: "Your prediction" })
      .boundingBox())!;
    const blocks = (await workspace
      .getByLabel("Rounds per strategy")
      .boundingBox())!;
    expect(
      Math.abs(prediction.y + prediction.height - blocks.y - blocks.height),
    ).toBeLessThan(2);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Hand practice", exact: true })
    .click();
  await expect(workspace).toHaveCount(0);
  await expect(readSaved(page)).resolves.toEqual(saved);
  await page.getByRole("button", { name: "Simulation", exact: true }).click();
  await expect(workspace.getByRole("table")).toHaveText(completed, {
    useInnerText: true,
  });
  await expect(
    workspace.getByRole("combobox", { name: "Decks", exact: true }),
  ).toHaveValue("2");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Hand practice", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("simulation settings persist across reload but the last run does not", async ({
  page,
}) => {
  await page.goto("/");
  await startPractice(page);
  await page.getByRole("button", { name: "Simulation", exact: true }).click();
  const workspace = page.getByRole("region", { name: "Simulation workspace" });
  await workspace.getByLabel("TC ≥4", { exact: true }).fill("9");
  await workspace
    .getByRole("combobox", { name: "Your prediction" })
    .selectOption("basic");
  await workspace.getByLabel("Rounds per strategy").fill("2000");
  await workspace.getByText("Advanced settings", { exact: true }).click();
  await workspace.getByLabel("Random seed").fill("777");
  await workspace
    .getByRole("combobox", { name: "Decks", exact: true })
    .selectOption("2");
  await workspace.getByLabel("Dealer soft 17").selectOption("true");
  await workspace.getByLabel("Late surrender").check();
  await workspace.getByLabel("Penetration (%)").fill("90");
  await workspace.getByRole("button", { name: "Run simulation" }).click();
  await expect(workspace.getByRole("status")).toContainText(
    "Simulation complete",
    { timeout: 60000 },
  );
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Hand practice", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Simulation", exact: true }).click();
  await expect(workspace.getByLabel("TC ≥4", { exact: true })).toHaveValue("9");
  await expect(
    workspace.getByRole("combobox", { name: "Your prediction" }),
  ).toHaveValue("basic");
  await expect(workspace.getByLabel("Rounds per strategy")).toHaveValue("2000");
  await expect(
    workspace.getByRole("heading", { name: "Last completed run" }),
  ).toHaveCount(0);
  await workspace.getByText("Advanced settings", { exact: true }).click();
  await expect(workspace.getByLabel("Random seed")).toHaveValue("777");
  await expect(
    workspace.getByRole("combobox", { name: "Decks", exact: true }),
  ).toHaveValue("2");
  await expect(workspace.getByLabel("Dealer soft 17")).toHaveValue("true");
  await expect(workspace.getByLabel("Penetration (%)")).toHaveValue("90");
  await expect(workspace.getByLabel("Late surrender")).toBeChecked();
});
