import { test, expect } from "@playwright/test";
test("settings pages and saved bindings fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.click("[data-a=settings]");
  for (const section of [
    "sound",
    "display",
    "accessibility",
    "controller",
    "touch",
    "bindings",
  ]) {
    await expect(page.locator("article [data-pref]")).toHaveCount(0);
    await page.click("[data-a=settings-" + section + "]");
    await expect(page).toHaveURL(new RegExp("/settings/" + section + "$"));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    if (section === "bindings") {
      const key = page.locator('[data-a="bind:keys:0"]');
      await key.click();
      await page.keyboard.press("k");
      await expect(key).toContainText(/k/i);
      await page.reload();
      await expect(key).toContainText(/k/i);
    }
    await page.click("article [data-a=settings]");
  }
});
test("paused settings return to the same flight", async ({ page }) => {
  await page.goto("/");
  await page.click("[data-a=start]");
  await expect(page.locator("#launch")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator("#shots")).toContainText("1/10");
  await page.keyboard.press("Escape");
  await page.click("dialog [data-a=settings]");
  await page.click("dialog [data-a=settings-bindings]");
  await expect(page.locator("dialog .keyBindings")).toBeVisible();
  await page.click("dialog .quiet[data-a=settings]");
  await page.getByRole("button", { name: "Done" }).click();
  await page.click("dialog [data-a=resume]");
  await expect(page.locator("#shots")).toContainText("1/10");
});
test("touch diagram follows all five preferences", async ({ page }) => {
  await page.goto("/settings/touch");
  const preview = page.locator("#touchPreview");
  const pad = preview.locator(".dpad");
  const key = pad.locator("button").first();
  const before = (await key.boundingBox())!;
  await page.locator("[data-pref=size]").press("End");
  expect((await key.boundingBox())!.width).toBeGreaterThan(before.width);
  await page.locator("[data-pref=opacity]").press("Home");
  await expect(pad).toHaveCSS("opacity", "0.35");
  await page.locator("[data-pref=position]").selectOption("inset");
  expect((await key.boundingBox())!.x).toBeGreaterThan(before.x);
  await page.locator("[data-pref=lefty]").check();
  expect((await key.boundingBox())!.x).toBeGreaterThan(
    (await preview.locator(".shoot").boundingBox())!.x,
  );
  await page.locator("[data-pref=touch]").selectOption("never");
  await expect(pad).toBeHidden();
  await page.locator("[data-pref=touch]").selectOption("always");
  await expect(pad).toBeVisible();
  await expect(preview).toContainText("Always visible");
});

test("invalid saved settings cannot break or inject the settings page", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "op:prefs",
      JSON.stringify({
        size: '56\"><img src=x onerror="window.prefInjected=true">',
        keys: "broken",
        pad: [999],
        touch: "always",
        lefty: true,
        quality: { toString: null },
      }),
    );
  });
  await page.goto("/settings/touch");
  await expect(page.locator(".touchDiagram")).toBeVisible();
  await expect(page.locator("[data-pref=size]")).toHaveValue("56");
  await expect(page.locator("[data-pref=touch]")).toHaveValue("always");
  await expect(page.locator("[data-pref=lefty]")).toBeChecked();
  await expect(page.locator("img[src=x]")).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as any).prefInjected),
  ).toBeUndefined();
  await page.click("article [data-a=settings]");
  await page.click("[data-a=settings-bindings]");
  await expect(page.locator('[data-a="bind:keys:0"]')).toContainText("←");
});
