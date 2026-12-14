import { test, expect, type Page } from "@playwright/test";
import { winningReplay } from "../packages/simulation/winning-fixture";
import { Keys, verifyReplay } from "../packages/simulation/index";

test("sun and clock advance before movement in tutorials, live missions and retries", async ({
  page,
}) => {
  await page.goto("/");
  await page.click("[data-a=start]");
  const stationary = async () => {
    await expect(page.locator("#launch")).toBeVisible();
    const angle = await page.locator("#catsnow").textContent();
    await expect(page.locator("#catsnow")).not.toHaveText(angle!);
    await expect(page.locator("#time")).not.toHaveText("12h 00m");
    await expect(page.locator("#rangenow")).toHaveText("106.2 km");
    await expect(page.locator("#fuel")).toHaveText("300 m/s");
    await expect(page.locator("#shots")).toContainText("0/10");
  };
  const exhaust = async () => {
    for (let i = 0; i < 10; i++) await page.keyboard.press("Space");
    await expect(page.locator("dialog")).toContainText("Exposures used");
    await expect(page.locator("dialog")).toContainText(
      "No campaign attempt used",
    );
    await expect(page.locator("#shots")).toContainText("10/10");
  };
  await stationary();
  await page.keyboard.press("x");
  await expect(page.locator("#rangenow")).not.toHaveText("106.2 km");
  await exhaust();
  await page.click("dialog [data-a=retryTraining]");
  await expect(page.locator("#lesson")).toContainText("Set your orbit");
  await stationary();
  await exhaust();
  await page.click("dialog [data-a=skip]");
  await page.getByRole("button", { name: "Start level" }).click();
  await expect(page.locator("#lesson")).toBeHidden();
  await expect(page.locator("#attempt")).toContainText("1/3");
  await stationary();
  await page.keyboard.press("Space");
  await expect(page.locator("#shots")).toContainText("1/10");
  await expect(page.locator("#rangenow")).not.toHaveText("106.2 km");
  await page.click("[data-a=reset]");
  await page.click("dialog [data-a=resetNow]");
  await page.click("dialog [data-a=advance]");
  await stationary();
  await page.click("#launch");
  await expect(page.locator("#rangenow")).not.toHaveText("106.2 km");
});

test("tutorial defaults, keyboard burns, single exposures, reset and retry", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#skip")).not.toBeChecked();
  await page.click("[data-a=start]");
  await expect(page.locator("#lesson")).toContainText("Set your orbit");
  await page.keyboard.down("ArrowRight");
  await expect(page.locator("#lesson")).toContainText("Coast");
  await page.keyboard.up("ArrowRight");
  await page.click("[data-a=skip]");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toContainText("Ready for level 1?");
  await page.getByRole("button", { name: "Start level" }).click();
  await expect(page.locator("#shots")).toContainText("0/10");
  await expect(page.locator("#fuel")).toHaveText("300 m/s");
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(page.locator("#shotsbar .filled")).toHaveCount(1);
  await expect(page.locator("#facesbar .filled")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toContainText("Flight paused");
  await page.click("dialog [data-a=reset]");
  await page.click("dialog [data-a=resetNow]");
  await page.click("[data-a=advance]");
  await expect(page.locator("#attempt")).toContainText("2/3");
  for (let i = 0; i < 10; i++) await page.keyboard.press("Space");
  await expect(page.locator("dialog")).toContainText("Exposures used");
  await page.click("[data-a=advance]");
  await expect(page.locator("#attempt")).toContainText("3/3");
  await page.click("[data-a=reset]");
  await page.click("dialog [data-a=resetNow]");
  await expect(page.locator("dialog")).toContainText("Campaign ended");
});
test("touch layout supports two held thrusters, capture, release and rotation", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await page.goto("/");
  await page.tap("#skip");
  await page.tap("[data-a=guest]");
  await expect(page.locator("#attempt")).toContainText("1/3");
  const cdp = await page.context().newCDPSession(page);
  const arrow = page.locator('.touch [data-input="1"]');
  const appearance = () =>
    arrow.evaluate((el) => {
      const css = getComputedStyle(el);
      return [css.backgroundColor, css.borderColor, css.color, css.boxShadow];
    });
  const idle = await appearance();
  await arrow.tap();
  await expect(arrow).not.toHaveClass(/lit/);
  // Reproduce mobile Safari retaining :hover after touchend.
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: '.touch [data-input="1"]',
  });
  await cdp.send("CSS.forcePseudoState", {
    nodeId,
    forcedPseudoClasses: ["hover"],
  });
  expect(await appearance()).toEqual(idle);
  await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
  const points = await page.evaluate(() =>
    ["0", "2", "6"].map((i, id) => {
      const r = document
        .querySelector('[data-input="' + i + '"]')!
        .getBoundingClientRect();
      return { id, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }),
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: points,
  });
  await expect(page.locator("#shotsbar .filled")).toHaveCount(1);
  await expect(page.locator(".touch .lit")).toHaveCount(2);
  await expect(page.locator("#fuel")).not.toHaveText("300 m/s");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.locator(".touch .lit")).toHaveCount(0);
  for (const [width, height] of [
    [844, 390],
    [360, 740],
    [768, 1024],
    [1024, 768],
    [1366, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(
      page.getByRole("button", { name: "Capture", exact: true }),
    ).toBeInViewport({ ratio: 0.98 });
    await expect(
      page.getByRole("button", { name: "Capture", exact: true }),
    ).toHaveText("Capture");
    await expect(page.locator("#camera")).toBeVisible();
    await expect(page.locator(".touch button").first()).toBeInViewport({
      ratio: 0.98,
    });
    await expect(page.locator("#shots")).toContainText("1/10");
  }
  await page.setViewportSize({ width: 667, height: 375 });
  await page.evaluate(() => document.body.classList.add("lefty", "inset"));
  const metrics = await page.locator("#shots").boundingBox();
  const pad = await page.locator(".dpad").boundingBox();
  expect(metrics!.x + metrics!.width).toBeLessThanOrEqual(pad!.x);
  await page.close();
});
test("gamepad polling, edge-triggered capture, stick release and disconnection", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      id: "Xbox",
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
  });
  await page.goto("/");
  await page.check("#skip");
  await page.click("[data-a=start]");
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const pad = navigator.getGamepads()[0]!;
    Object.assign(pad.axes, { 0: 0.7 });
    Object.assign(pad.buttons[0], { pressed: true });
  });
  await expect(page.locator("#shots")).toContainText("1/10");
  await expect(page.locator("#fuel")).not.toHaveText("300 m/s");
  await page.evaluate(() => {
    const pad = navigator.getGamepads()[0]!;
    Object.assign(pad.axes, { 0: 0 });
    Object.assign(pad.buttons[0], { pressed: false });
  });
  await expect(page.locator(".lit")).toHaveCount(0);
  await page.evaluate(() =>
    dispatchEvent(
      Object.assign(new Event("gamepaddisconnected"), {
        gamepad: { index: 0 },
      }),
    ),
  );
  await expect(page.locator("dialog")).toContainText("Flight paused");
});
async function controlledFlight(page: Page) {
  // Drive the actual input adapter and renderer using an accelerated frame clock.
  await page.addInitScript(() => {
    const frame: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (cb) => frame.push(cb);
    let time = 100;
    Object.assign(window, {
      advanceFrame: (ticks: number) => {
        time += (ticks * 1000) / 60;
        frame.splice(0).forEach((fn) => fn(time));
      },
    });
    // Also exercise the fallback for browsers without GPU support.
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: function (k: string, ...args: unknown[]) {
        return k === "webgl2"
          ? null
          : Reflect.apply(original, this, [k, ...args]);
      },
    });
  });
  await page.goto("/");
  await page.waitForSelector("#skip", { state: "attached" });
}

test("flight and exposure telemetry agree at 30, 60 and 120 fps", async ({
  page,
}) => {
  const runs = [];
  for (const fps of [30, 60, 120]) {
    await controlledFlight(page);
    runs.push(
      await page.evaluate((fps) => {
        const step = (
          window as unknown as { advanceFrame: (n: number) => void }
        ).advanceFrame;
        document.querySelector<HTMLElement>("#skip")!.click();
        document.querySelector<HTMLElement>("[data-a=start]")!.click();
        step(0);
        for (const code of [
          "ArrowUp",
          "ArrowLeft",
          "ArrowDown",
          "ArrowRight",
        ]) {
          dispatchEvent(new KeyboardEvent("keydown", { code }));
          for (let i = 0; i < fps / 2; i++) step(60 / fps);
          dispatchEvent(new KeyboardEvent("keyup", { code }));
        }
        dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
        step(1);
        return ["fuel", "time", "rangenow", "catsnow", "shots"].map(
          (id) => document.getElementById(id)?.textContent,
        );
      }, fps),
    );
  }
  expect(runs[0][0]).toBe("282 m/s");
  expect(runs[1]).toEqual(runs[0]);
  expect(runs[2]).toEqual(runs[0]);
});

test("alternating speed keys keeps the player and zoom continuous", async ({
  page,
}) => {
  await controlledFlight(page);
  const result = await page.evaluate(() => {
    const step = (window as unknown as { advanceFrame: (n: number) => void })
      .advanceFrame;
    document.querySelector<HTMLElement>("#skip")!.click();
    document.querySelector<HTMLElement>("[data-a=start]")!.click();
    step(0);
    document.querySelector<HTMLElement>("#launch")!.click();
    const c = document
      .querySelector<HTMLCanvasElement>("[data-view=radial] canvas")!
      .getContext("2d")!;
    const arc = c.arc.bind(c),
      stroke = c.stroke.bind(c);
    let r = 0;
    const radii = new Set<number>();
    c.arc = (x, y, radius, a, b, d) => {
      r = radius;
      arc(x, y, radius, a, b, d);
    };
    c.stroke = (path?: Path2D) => {
      if (c.strokeStyle === "#ff91a8") radii.add(r);
      if (path) stroke(path);
      else stroke();
    };
    const range = () =>
      parseFloat(document.querySelector("#rangenow")!.textContent!);
    let last = range(),
      maxJump = 0;
    for (let i = 0; i < 18; i++) {
      const code = i % 2 ? "ArrowDown" : "ArrowUp";
      dispatchEvent(new KeyboardEvent("keydown", { code }));
      for (let j = 0; j < 60; j += 3) {
        step(3);
        const next = range();
        maxJump = Math.max(maxJump, Math.abs(next - last));
        last = next;
      }
      dispatchEvent(new KeyboardEvent("keyup", { code }));
    }
    return {
      maxJump,
      zooms: radii.size,
      fuel: document.querySelector("#fuel")!.textContent,
    };
  });
  expect(result.zooms).toBe(1);
  expect(result.maxJump).toBeLessThan(0.5);
  expect(result.fuel).toContain("138 m/s");
});

test("only eligible faces show arcs and gains outside the inner scoring ring", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("op:prefs", JSON.stringify({ assist: true })),
  );
  await controlledFlight(page);
  const result = await page.evaluate(() => {
    const step = (window as unknown as { advanceFrame: (n: number) => void })
      .advanceFrame;
    document.querySelector<HTMLElement>("#skip")!.click();
    document.querySelector<HTMLElement>("[data-a=start]")!.click();
    const canvas = document.querySelector<HTMLCanvasElement>(
      "[data-view=radial] canvas",
    )!;
    canvas.style.setProperty("width", "300px", "important");
    canvas.style.setProperty("height", "300px", "important");
    const c = canvas.getContext("2d")!;
    const text = c.fillText.bind(c);
    const arc = c.arc.bind(c);
    const stroke = c.stroke.bind(c);
    const labels: { label: string; size: number; x: number; y: number }[] = [];
    let currentRadius = 0;
    let hardDeck = 0;
    const scoringRadii: number[] = [];
    c.arc = (x, y, r, begin, end, ccw) => {
      currentRadius = r;
      arc(x, y, r, begin, end, ccw);
    };
    c.stroke = (path?: Path2D) => {
      if (c.strokeStyle === "#ff91a8") hardDeck = currentRadius;
      if (["#55f997", "#ffdb49", "#ff5e76"].includes(String(c.strokeStyle)))
        scoringRadii.push(currentRadius);
      if (path) stroke(path);
      else stroke();
    };
    c.fillText = (label, x, y) => {
      if (["#55f997", "#ffdb49", "#ff5e76"].includes(String(c.fillStyle))) {
        labels.push({
          label,
          size: Number(c.font.match(/([\d.]+)px/)?.[1]),
          x,
          y,
        });
      }
      text(label, x, y);
    };
    step(0);

    const initialCount = labels.length + scoringRadii.length;
    document.querySelector<HTMLElement>("#launch")!.click();
    dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight" }));
    for (let t = 0; t < 80; t += 5) step(5);
    dispatchEvent(new KeyboardEvent("keyup", { code: "ArrowRight" }));
    for (let t = 80; t < 500; t += 5) step(5);
    labels.length = scoringRadii.length = 0;
    step(1);
    return {
      initialCount,
      labels,
      hardDeck,
      scoringRadii,
      width: canvas.clientWidth,
    };
  });
  expect(result.width).toBe(300);
  expect(result.hardDeck).toBeGreaterThan(0);
  expect(result.initialCount).toBe(0);
  expect(result.scoringRadii).toHaveLength(2);
  for (const radius of result.scoringRadii)
    expect(radius).toBeLessThan(result.hardDeck * 0.55);
  expect(result.labels).toHaveLength(2);
  for (const label of result.labels) {
    expect(label.size).toBeGreaterThanOrEqual(10);
    expect(Math.hypot(label.x, label.y)).toBeGreaterThan(
      result.scoringRadii[0],
    );
    expect(label.label).toMatch(/^[^\d+]/);
  }
});

test("capture beam fades before the moving score expires", async ({ page }) => {
  await controlledFlight(page);
  const result = await page.evaluate(() => {
    const step = (window as unknown as { advanceFrame: (n: number) => void })
      .advanceFrame;
    document.querySelector<HTMLElement>("#skip")!.click();
    document.querySelector<HTMLElement>("[data-a=guest]")!.click();
    step(0);
    document.querySelector<HTMLElement>("#launch")!.click();
    dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight" }));
    for (let t = 0; t < 80; t += 5) step(5);
    dispatchEvent(new KeyboardEvent("keyup", { code: "ArrowRight" }));
    for (let t = 80; t < 500; t += 5) step(5);

    // Observe the radial map only, leaving the real canvas drawing in place.
    const ctx = document
      .querySelector<HTMLCanvasElement>("[data-view=radial] canvas")!
      .getContext("2d")!;
    const text = ctx.fillText.bind(ctx);
    const gradient = ctx.createLinearGradient.bind(ctx);
    const labels = new Map<string, number>();
    let beam = false;
    ctx.fillText = (label, x, y) => {
      labels.set(label, ctx.globalAlpha);
      text(label, x, y);
    };
    ctx.createLinearGradient = (...args) => {
      // The capture beam starts at the local origin. The solar trail does not.
      if (args[0] === 0 && args[1] === 0 && args[3] === 0) beam = true;
      return gradient(...args);
    };
    dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    step(1);
    dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    const gain = parseFloat(document.getElementById("score")!.textContent!);
    const sample = () => ({ beam, opacity: labels.get("+" + gain) ?? 0 });
    const frames = [sample()];
    for (let t = 2; t <= 60; t++) {
      beam = false;
      labels.clear();
      step(1);
      if ([24, 27, 40, 60].includes(t)) frames.push(sample());
    }
    return { gain, frames };
  });
  expect(result.gain).toBeGreaterThan(0);
  expect(result.frames.map((f) => f.beam)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
  expect(result.frames[0].opacity).toBe(1);
  expect(result.frames[3].opacity).toBeGreaterThan(0);
  expect(result.frames[3].opacity).toBeLessThan(1);
  expect(result.frames[4].opacity).toBe(0);
});

test("a prior valid shot cannot pass a later photo exercise with a miss", async ({
  page,
}) => {
  await controlledFlight(page);
  const state = await page.evaluate(() => {
    const step = (window as unknown as { advanceFrame: (n: number) => void })
      .advanceFrame;
    const click = (id: string) =>
      document.querySelector<HTMLElement>("[data-a=" + id + "]")!.click();
    const fly = (n: number) => {
      for (let i = 0; i < n; i += 8) step(Math.min(8, n - i));
    };
    const shoot = () => {
      dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
      step(1);
      dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    };
    click("start");
    step(0);
    click("launch");
    dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight" }));
    fly(72);
    dispatchEvent(new KeyboardEvent("keyup", { code: "ArrowRight" }));
    fly(428);
    shoot();
    const first = document.getElementById("score")!.textContent;
    click("next");
    click("next");
    fly(99);
    shoot();
    return {
      first,
      lesson: document.getElementById("lesson")!.hidden,
      shots: document.getElementById("shots")!.textContent,
    };
  });
  expect(state.first).not.toBe("0 pts");
  expect(state.lesson).toBe(false);
  expect(state.shots).toContain("2/10");
});

for (const training of [false, true])
  test(`four missions through live keyboard controls · tutorials ${training ? "on" : "off"}`, async ({
    page,
  }) => {
    if (training)
      await page.addInitScript(() => {
        const playing = new Set<AudioBufferSourceNode>();
        const trace = {
          decoded: 0,
          active: () => playing.size,
        };
        Object.assign(window, { flightAudio: trace });
        AudioContext.prototype.decodeAudioData = function (this: AudioContext) {
          trace.decoded++;
          return Promise.resolve(this.createBuffer(1, 128, this.sampleRate));
        };
        const start = AudioBufferSourceNode.prototype.start;
        const stop = AudioBufferSourceNode.prototype.stop;
        AudioBufferSourceNode.prototype.start = function (...args) {
          start.apply(this, args);
          if (this.loop) playing.add(this);
        };
        AudioBufferSourceNode.prototype.stop = function (...args) {
          stop.apply(this, args);
          playing.delete(this);
        };
      });
    await controlledFlight(page);
    if (training) {
      await page.locator("[data-a=start]").click();
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { flightAudio: { decoded: number } })
                .flightAudio.decoded,
          ),
        )
        .toBe(9);
    }
    const events = winningReplay(!training);
    const result = await page.evaluate(
      async ({ events, training, finishKey }) => {
        const step = (
          window as unknown as { advanceFrame: (n: number) => void }
        ).advanceFrame;
        const click = (s: string) =>
          document.querySelector<HTMLElement>(s)!.click();
        if (!training) click("#skip");
        const missionStart = (level: number) => {
          step(0);
          if (training) {
            // Check that training input and exposures never enter a scored run.
            const lesson = document.querySelector<HTMLElement>("#lesson")!;
            if (lesson.hidden) throw Error("Missing lesson");
            for (const code of ["Space", level >= 3 ? "KeyQ" : "ArrowRight"]) {
              dispatchEvent(new KeyboardEvent("keydown", { code }));
              for (let i = 0; i < 5; i++) step(8);
              dispatchEvent(new KeyboardEvent("keyup", { code }));
            }
            if (level === 3) {
              // Complete the final training objective while a live thrust loop is active.
              for (
                let i = 0;
                i < 2 &&
                !lesson.querySelector("label")?.textContent?.includes("3 / 3");
                i++
              )
                click("[data-a=next]");
              if (
                !lesson.querySelector("label")?.textContent?.includes("3 / 3")
              )
                throw Error("Missing the in-plane burn objective");
              const { active } = (
                window as unknown as {
                  flightAudio: { active: () => number };
                }
              ).flightAudio;
              dispatchEvent(
                new KeyboardEvent("keydown", { code: "ArrowRight" }),
              );
              step(1);
              step(1);
              if (active() < 2) throw Error("Thrust audio did not start");
              for (
                let i = 0;
                i < 30 && !document.querySelector("dialog")!.open;
                i++
              )
                step(1);
              dispatchEvent(new KeyboardEvent("keyup", { code: "ArrowRight" }));
              if (!document.querySelector("dialog [data-a=startLevel]"))
                throw Error("The held burn did not finish the tutorial");
              step(8);
              if (active() !== 0)
                throw Error("Flight audio is still looping at Start level");
            }
            for (
              let i = 0;
              i < 3 && !document.querySelector<HTMLElement>("#lesson")!.hidden;
              i++
            )
              click("[data-a=next]");
            const time = document.querySelector("#time")!.textContent;
            const angle = document.querySelector("#catsnow")!.textContent;
            for (let i = 0; i < 10; i++) step(8);
            if (
              document.querySelector("#time")!.textContent !== time ||
              document.querySelector("#catsnow")!.textContent !== angle
            )
              throw Error("The level advanced before Start level");
            click("dialog [data-a=startLevel]");
            step(0);
          }
          if (!document.querySelector<HTMLElement>("#lesson")!.hidden)
            throw Error("Unexpected tutorial");
          if (
            document
              .querySelector("#score")
              ?.parentElement?.querySelector("label")?.textContent !==
            "Score · 500 pts possible"
          )
            throw Error("Incorrect displayed level cap");
          if (
            level <= 2 &&
            [...document.querySelectorAll("#gallery b")]
              .map((el) => el.textContent)
              .join() !== "0/100,0/100,0/100,0/200"
          )
            throw Error("Incorrect 2D face limits");
          if (
            level >= 3 &&
            document.querySelectorAll("#gallery b").length !== 8
          )
            throw Error("Missing faces");
          if (
            level >= 3 &&
            [...document.querySelectorAll("#gallery b")].some(
              (el) => el.textContent !== "0/62.5",
            )
          )
            throw Error("Bonus included in possible face points");
          if (
            !document.querySelector<HTMLButtonElement>(
              ".objectives [data-a=finishMission]",
            )?.disabled
          )
            throw Error("Finish must be disabled before coverage");
          // The reference run begins with a coast before the first burn.
          dispatchEvent(
            new KeyboardEvent("keydown", { code: "KeyX", key: "x" }),
          );
          dispatchEvent(new KeyboardEvent("keyup", { code: "KeyX", key: "x" }));
        };
        if (!training) click("[data-a=start]");
        missionStart(1);
        const buttons = [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "KeyQ",
          "KeyE",
          "Space",
        ];
        const results = [];
        for (const [mask, n] of events) {
          if (mask === finishKey) {
            const button = document.querySelector<HTMLButtonElement>(
              ".objectives [data-a=finishMission]",
            )!;
            if (button.disabled)
              throw Error("Cannot finish after full coverage");
            button.click();
            continue;
          }
          if (mask === 128) {
            results.push(document.querySelector("dialog h2")?.textContent);
            click("[data-a=advance]");
            missionStart(results.length + 1);
            continue;
          }
          const keys = buttons.filter((_, i) => mask & (1 << i));
          keys.forEach((code) =>
            dispatchEvent(new KeyboardEvent("keydown", { code })),
          );
          for (let i = 0; i < n; i += 8) step(Math.min(8, n - i));
          keys.forEach((code) =>
            dispatchEvent(new KeyboardEvent("keyup", { code })),
          );
        }
        return {
          results,
          final: document.querySelector("dialog")?.textContent,
          images: document.querySelectorAll("dialog .thumb img").length,
        };
      },
      { events, training, finishKey: Keys.Finish },
    );
    expect(result.results).toEqual(Array(3).fill("Mission complete"));
    expect(result.final).toContain("Campaign complete");
    expect(result.final).toContain(
      verifyReplay(events).total.toLocaleString("en-US"),
    );
    expect(result.images).toBe(8);
  });

test("guest launch and flight make no API requests", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  await page.goto("/");
  await page.click("[data-a=guest]");
  await expect(page.locator("#launch")).toBeVisible();
  await page.keyboard.press("x");
  await expect(page.locator("#rangenow")).not.toHaveText("106.2 km");
  expect(calls).toEqual([]);
});
