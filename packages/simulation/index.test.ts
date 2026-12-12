import { expect, it } from "vitest";
import {
  createCampaign,
  step,
  advance,
  predict,
  preview,
  verifyReplay,
  record,
  type Replay,
  Keys,
  reset,
  type State,
} from "./index.ts";
import { winningReplay } from "./winning-fixture.ts";

it("holds the starting orbit while the mission clock and sunlight advance", () => {
  for (let level = 1; level <= 4; level++) {
    const s = createCampaign(level);
    const fresh = createCampaign(level);
    for (let i = 0; i < 60; i++) step(s, Keys.Wait);
    expect(s.secondsLeft).toBe(fresh.secondsLeft - 250);
    expect(s.sun).not.toEqual(fresh.sun);
    expect(s.pos).toEqual(fresh.pos);
    expect(s.vel).toEqual(fresh.vel);
    expect(s.fuel).toBe(fresh.fuel);
    step(s, Keys.Right);
    step(fresh, Keys.Right);
    expect(s.pos).toEqual(fresh.pos);
    expect(s.vel).toEqual(fresh.vel);
    expect(s.sun).not.toEqual(fresh.sun);
  }
});

it("verifies initial wait time, including timeouts, and rejects mid-flight holds", () => {
  const events: Replay = [];
  for (let i = 0; i < 10368; i++) record(events, Keys.Wait);
  expect(events).toEqual([[Keys.Wait, 10368]]);
  const replay = [...events, [Keys.Advance, 1], ...winningReplay()];
  expect(verifyReplay(replay).results[0].attempt).toBe(2);
  expect(() =>
    verifyReplay([[0, 1], [Keys.Wait, 10367], ...replay.slice(1)]),
  ).toThrow("Invalid replay command");
});

it("fires six independent thrusters, consumes fuel, and locks Q/E during 2D flight", () => {
  const coast = createCampaign(3);
  step(coast, 0);
  for (const [key, axis, sign] of [
    [1, 0, 1],
    [2, 0, -1],
    [4, 1, 1],
    [8, 1, -1],
    [16, 2, 1],
    [32, 2, -1],
  ]) {
    const s = createCampaign(3);
    step(s, key);
    expect(Math.sign(s.vel[axis] - coast.vel[axis])).toBe(sign);
    expect(s.fuel).toBe(299.85);
  }
  const s = createCampaign();
  step(s, Keys.Q);
  expect(s.fuel).toBe(300);
  expect(s.pos[2]).toBe(0);
  step(s, Keys.Right | Keys.Left);
  expect(s.fuel).toBe(299.7);
});

it("widens and tightens the predicted loop on opposite sides of the target", () => {
  for (const side of [-1, 1]) {
    const radius = (key: number) => {
      const s = createCampaign();
      s.pos = [32 * side, 0, 0];
      s.vel = [0, (side * 16 * 2 * Math.PI) / 7200, 0];
      for (let tick = 0; tick < 5; tick++) step(s, key);
      return Math.hypot(...predict(s)[64]);
    };
    expect(radius(Keys.Up)).toBeGreaterThan(32);
    expect(radius(Keys.Down)).toBeLessThan(32);
  }
});

it("changes speed along the full 3D velocity and never brakes through zero", () => {
  for (const key of [Keys.Up, Keys.Down]) {
    const s = createCampaign(3);
    s.vel = [-0.003, 0.004, 0.012];
    const expected = structuredClone(s);
    expected.vel = s.vel.map(
      (v) => v * (1 + ((key === Keys.Up ? 1 : -1) * 0.3) / 13),
    ) as State["vel"];
    step(expected, 0);
    step(s, key);
    s.pos.forEach((v, i) => expect(v).toBeCloseTo(expected.pos[i], 10));
  }
  const slow = createCampaign();
  slow.vel = [0.0001, 0, 0];
  const stopped = structuredClone(slow);
  stopped.vel = [0, 0, 0];
  step(slow, Keys.Down);
  step(stopped, 0);
  expect(slow.vel).toEqual(stopped.vel);
});

it("delivers 18 m/s of cross-track thrust per second at a fuel rate of 9", () => {
  const full = createCampaign(3);
  const limited = createCampaign(3);
  limited.fuel = 0.075;
  step(full, Keys.Q);
  step(limited, Keys.Q);
  // The cross-track coast propagates displacement and speed as a harmonic oscillator.
  const impulse = (s: State) =>
    1000 * Math.hypot(s.vel[2], ((2 * Math.PI) / 7200) * s.pos[2]);
  expect(impulse(full)).toBeCloseTo(18 / 60, 8);
  expect(impulse(limited)).toBeCloseTo(9 / 60, 8);
  expect(limited.fuel).toBe(0);
  expect(limited.reason).toBe("Fuel exhausted");
});

it("shows a forecast only after net thrust and clears it for a new attempt", () => {
  const s = createCampaign();
  expect(predict(s)).toEqual([]);
  for (const command of [
    Keys.Wait,
    0,
    Keys.Shot,
    Keys.Q,
    Keys.Left | Keys.Right,
  ]) {
    step(s, command);
    expect(predict(s)).toEqual([]);
  }
  const opposite = structuredClone(s);
  step(s, Keys.Left);
  step(opposite, Keys.Right);
  expect(predict(s).length).toBeGreaterThan(1);
  expect(predict(s)[1]).not.toEqual(predict(opposite)[1]);
  const coast = structuredClone(s);
  step(s, Keys.Left);
  step(coast, 0);
  expect(predict(s)[1]).not.toEqual(predict(coast)[1]);
  reset(s);
  advance(s);
  expect(predict(s)).toEqual([]);
});

it("follows the last displayed path when thrust ceases", () => {
  const s = createCampaign(3);
  for (let i = 0; i < 22; i++) step(s, Keys.Up | Keys.Q);
  const p = predict(s);
  for (let i = 0; i < 270; i++) step(s, 0);
  s.pos.forEach((v, i) => expect(v).toBeCloseTo(p[20][i], 8));
  expect(s.fuel).toBe(293.4);
});

it("changes target velocity once and only on the correct missions", () => {
  for (let level = 1; level <= 4; level++) {
    const s = createCampaign(level);
    for (let i = 0; i < 820; i++) step(s, 0);
    expect(s.evaded).toBe(level % 2 === 0);
    if (s.evaded) {
      const control = { ...s, level: level - 1 };
      step(s, 0);
      step(control, 0);
      expect(s.vel).toEqual(control.vel);
    }
  }
});

function capture(s: State) {
  const image = preview(s);
  const before = s.score;
  step(s, Keys.Shot);
  expect(s.score - before).toBe(image.gain);
  return image;
}

it("matches green/yellow/red face previews to actual points and consumes invalid shots", () => {
  const s = createCampaign();
  expect(capture(s).quality).toBe("red");
  s.sun = [Math.SQRT1_2, Math.SQRT1_2, 0];
  s.pos = [31, 31, 0];
  expect(capture(s).quality).toBe("yellow");
  const first = s.score;
  s.sun = [Math.SQRT1_2, Math.SQRT1_2, 0];
  s.pos = [10, 10, 0];
  expect(capture(s).quality).toBe("green");
  expect(s.score).toBeGreaterThan(first);
  expect(s.scores.filter(Boolean)).toHaveLength(2);
  s.pos = [31, 31, 0];
  expect(capture(s).gain).toBe(0);
  expect(s.shots).toBe(4);
});

it("continues after full coverage and scores the final exposure before ending", () => {
  const s = createCampaign();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 2;
    s.sun = [Math.cos(a), Math.sin(a), 0];
    s.pos = s.sun.map((v) => v * (i === 9 ? 11 : 40)) as State["pos"];
    expect(s.status).toBe("flying");
    const p = capture(s);
    if (i === 9) expect(p.gain).toBeGreaterThan(0);
  }
  expect(s.status).toBe("cleared");
  const points = s.score;
  advance(s);
  expect(s.level).toBe(2);
  reset(s);
  advance(s);
  expect(s.total).toBe(points);
  expect(s.attempt).toBe(2);
});

it("ends on hard deck, fuel, or time and records a third failed attempt only once", () => {
  const s = createCampaign();
  s.pos = [9, 0, 0];
  step(s, 0);
  expect(s.reason).toBe("Hard deck breached");
  advance(s);
  s.fuel = 0.1;
  step(s, Keys.Down);
  expect(s.reason).toBe("Fuel exhausted");
  advance(s);
  s.tick = 10367;
  step(s, 0);
  expect(s.reason).toBe("Time expired");
  expect(s.status).toBe("over");
  expect(s.results).toHaveLength(1);
});

it("can win all four levels with only legal control inputs and without retry penalties", () => {
  const events = winningReplay();
  const won = verifyReplay(events);
  expect(won.status).toBe("won");
  expect(won.results.map((x) => x.score)).toEqual([496, 494, 512, 525]);
  expect(won.bonus).toBe(93);
  expect(won.total).toBe(2120);
  expect(
    verifyReplay([
      [Keys.Up, 140],
      [Keys.Reset, 1],
      [Keys.Advance, 1],
      ...events,
    ]).total,
  ).toBe(won.total);
});

it("rejects malformed, impossible, truncated and extended ranked replays", () => {
  for (const ev of [
    null,
    [],
    [["A", 6]],
    [[1, 1.25]],
    [[255, 1]],
    [[128, 1]],
    [[2, -1]],
    [[0, 1e8]],
    [[256, 2]],
    [...winningReplay(), [0, 1]],
  ])
    expect(() => verifyReplay(ev)).toThrow();
});
