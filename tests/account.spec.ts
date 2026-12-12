import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { winningReplay } from "../packages/simulation/winning-fixture";

async function authenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}
const action = (page: Page, id: string) =>
  page.locator('button[data-a="' + id + '"]').first();

async function checkRecoveryDownload(
  page: Page,
  code: string,
  callsign: string,
) {
  const pending = page.waitForEvent("download");
  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(save.locator('svg[data-lucide="download"]')).toBeVisible();
  await save.click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe(
    `Orbital Pursuit - ${callsign} - Account Recovery Code.txt`,
  );
  expect(await readFile(await download.path(), "utf8")).toBe(code);
  await download.delete();
  await expect(page.locator("#dialog pre")).toHaveText(code);
}

async function register(page: Page, callsign: string) {
  await authenticator(page);
  await page.goto("/");
  await action(page, "profile").click();
  const input = page.locator("form#register input[name=callsign]");
  await input.fill(callsign);
  const done = page.waitForResponse("**/api/auth/finish");
  await input.press("Enter");
  const response = await done;
  expect(response.status()).toBe(200);
  const registration = await response.json();
  expect(registration.profile.callsign).toBe(callsign);
  expect(registration.recoveryCode).toBeTruthy();
  await checkRecoveryDownload(page, registration.recoveryCode, callsign);
  await page.goto("/");
  return registration.recoveryCode as string;
}

test("replacing a lost device rotates the recovery code and revokes the previous session", async ({
  page,
  browser,
  baseURL,
}) => {
  const replacement = await browser.newPage({ baseURL });
  const user = "Drift" + randomUUID().slice(0, 8);
  try {
    const oldCode = await register(page, user);
    await authenticator(replacement);
    await replacement.goto("/profile");
    await replacement
      .locator("summary")
      .filter({ hasText: "Recover an account" })
      .click();
    await replacement.locator("#recover input[name=callsign]").fill(user);
    const field = replacement.locator("#recover input[name=code]");
    await field.fill(oldCode);
    const finish = replacement.waitForResponse("**/api/auth/finish");
    await field.press("Enter");
    const account = await (await finish).json();
    expect(account.profile.callsign).toBe(user);
    expect(account.recoveryCode).not.toBe(oldCode);
    await checkRecoveryDownload(replacement, account.recoveryCode, user);
    expect(await (await page.request.get("/api/me")).json()).toBeNull();
    const reuse = await page.request.post("/api/auth/start", {
      data: { action: "recover", callsign: user, code: oldCode },
      headers: { Origin: baseURL! },
    });
    expect(reuse.status()).toBe(401);
  } finally {
    for (const p of [replacement, page]) {
      await p.request.post("/api/delete", {
        data: {},
        headers: { Origin: baseURL! },
      });
    }
    await replacement.close();
  }
});

test("ranked players can sign in with a passkey and share a private leaderboard", async ({
  page,
  browser,
  baseURL,
}) => {
  const visitor = await browser.newPage({ baseURL });
  const owner = "Nova" + randomUUID().slice(0, 8);
  const friend = "Sol" + randomUUID().slice(0, 8);
  const room = "Orbit " + randomUUID().slice(0, 8);
  try {
    await register(page, owner);
    await action(page, "rooms").click();
    const name = page.locator("#createRoom input[name=name]");
    await name.fill(room);
    await name.press("Enter");
    const invite = page.locator("[data-code]").first();
    await expect(invite).toBeVisible();
    const code = await invite.getAttribute("data-code");
    expect(code).toHaveLength(10);

    await register(visitor, friend);
    await action(visitor, "rooms").click();
    const join = visitor.locator("#joinRoom input[name=code]");
    await join.fill(code!);
    await join.press("Enter");
    await expect(
      visitor.getByText(room, { exact: true }).first(),
    ).toBeVisible();

    const headers = { Origin: baseURL! };
    const api = visitor.request;
    const ticket = await (
      await api.post("/api/runs/start", { data: {}, headers })
    ).json();
    const response = await api.post("/api/runs/submit", {
      data: { id: ticket.id, events: winningReplay() },
      headers,
    });
    expect(response.status()).toBe(200);
    const result = await response.json();
    expect(result.score).toBeGreaterThan(0);

    // A fresh browser session with the same device authenticator must retain the room and results.
    await visitor.context().clearCookies();
    await visitor.goto("/");
    await action(visitor, "profile").click();
    const loggedIn = visitor.waitForResponse("**/api/auth/finish");
    await action(visitor, "login").click();
    const { profile } = await (await loggedIn).json();
    expect(profile.callsign).toBe(friend);
    expect(profile.best).toBe(result.score);
    expect(profile.rooms[0].members).toContain(owner);
    expect(profile.rooms[0].code).toBeNull();
    const scores = await page.request.get(
      "/api/leaderboard?room=" + profile.rooms[0].id,
    );
    expect(await scores.json()).toMatchObject([
      { callsign: friend, score: result.score },
    ]);
  } finally {
    for (const p of [visitor, page]) {
      await p.request.post("/api/delete", {
        data: {},
        headers: { Origin: baseURL! },
      });
    }
    await visitor.close();
  }
});
