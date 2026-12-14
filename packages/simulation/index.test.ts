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
  HZ,
  RULES,
  TIME_SCALE,
  missionTicks,
  reset,
  type State,
} from "./index.ts";
import { winningReplay } from "./winning-fixture.ts";

it("keeps the best base photo and the glint independently, in either order", () => {
  for (const glintFirst of [false, true]) {
    const s = createCampaign(3);
    const shoot = (glint: boolean) => {
      const a = glint ? 0 : 0.1;
      const distance = glint ? 36 : 11;
      s.sun = [
        Math.sqrt(0.96) * Math.cos(a),
        Math.sqrt(0.96) * Math.sin(a),
        0.2,
      ];
      s.pos = [distance * Math.sqrt(0.96), 0, -distance * 0.2];
      return capture(s).faces[5];
    };
    const first = shoot(glintFirst);
    const second = shoot(!glintFirst);
    expect(first.bonusGain + second.bonusGain).toBe(25);
    expect(s.scores[5]).toBe(
      Math.max(
        first.points - first.bonusGain,
        second.points - second.bonusGain,
      ) + 25,
    );
    expect(second.gain).toBeGreaterThan(0);
    expect(shoot(true).gain).toBe(0);
    expect(shoot(false).gain).toBe(0);
  }
});

it("sweeps sideways burns across the hard deck in either direction", () => {
  for (const sign of [-1, 1])
    for (const offset of [9.9999, 10.0001]) {
      const s = createCampaign();
      s.frame = { x: 0, y: 0, drift: 0 };
      s.pos = [sign * 0.0004, -offset, 0];
      s.vel = [0, 0, 0];
      step(s, sign > 0 ? Keys.Right : Keys.Left);
      expect(s.reason).toBe(offset < 10 ? "Hard deck breached" : "");
    }
});

it("detects a grazing pass between ticks without flagging a near miss", () => {
  for (const y of [9.999, 10.001]) {
    const s = createCampaign();
    s.frame = { x: 0, y: 0, drift: 0 };
    s.pos = [-0.2, -y, 0];
    s.vel = [0.1, 0, 0];
    expect(preview(s).range).toBeGreaterThan(10);
    step(s, 0);
    expect(preview(s).range).toBeGreaterThan(10);
    expect(s.status).toBe(y < 10 ? "retry" : "flying");
  }
});

function referenceCoast() {
  // The clip starts mid-flight, after the player's last burn.
  const s = createCampaign();
  s.frame = { x: 0, y: 0, drift: 0 };
  s.pos = [25.7, -29.33, 0];
  s.vel = [-0.060914, 0.004934, 0];
  s.fuel = 230;
  return s;
}

it("matches the timed clockwise coast and clock in IMG_4163", () => {
  // Kilometres from the target, scaled by the 50 km ring at 2 s intervals.
  const samples = [
    [26.2, -29.1],
    [-3.1, -23.3],
    [-21.5, -11.9],
    [-26, 0.8],
    [-16.7, 11.7],
    [2.2, 17.3],
  ];
  const s = referenceCoast();
  const start = s.sun;
  let distance = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i) {
      for (let j = 0; j < 2 * HZ; j++) {
        const [x, y] = s.pos;
        step(s, 0);
        distance += Math.hypot(s.pos[0] - x, s.pos[1] - y);
      }
    }
    const [x, y] = samples[i];
    expect(Math.hypot(s.pos[0] - x, s.pos[1] - y)).toBeLessThan(0.8);
  }
  expect(distance).toBeCloseTo(100, 0);
  expect(s.fuel).toBe(230);
  expect(RULES.timeLimit - s.secondsLeft).toBe(2560);
  expect(
    Math.atan2(s.sun[1], s.sun[0]) - Math.atan2(start[1], start[0]),
  ).toBeCloseTo(-2.806, 2);
});

it("matches a closed 3D reference orbit at every eighth period and conserves the coast integrals", () => {
  const n = (2 * Math.PI) / RULES.period;
  const ticks = (RULES.period * HZ) / TIME_SCALE;
  const s = createCampaign(3);
  s.frame = { x: 0, y: 0, drift: 0 };
  s.pos = [36, 0, 0];
  s.vel = [0, -18 * n, 7 * n];
  for (let i = 1; i <= ticks * 2; i++) {
    step(s, 0);
    if (i % (ticks / 8)) continue;
    const angle = (2 * Math.PI * i) / ticks;
    const [x, y, z] = s.pos;
    const [vx, vy, vz] = s.vel;
    expect(x).toBeCloseTo(36 * Math.cos(angle), 8);
    expect(y).toBeCloseTo(-18 * Math.sin(angle), 8);
    expect(z).toBeCloseTo(7 * Math.sin(angle), 8);
    expect(vx - 2 * n * y).toBeCloseTo(0, 11);
    expect(
      vx ** 2 + vy ** 2 + vz ** 2 + n * n * (z * z - 3 * y * y),
    ).toBeCloseTo((18 ** 2 + 7 ** 2) * n * n, 11);
  }
});

it("holds the starting orbit while the mission clock and sunlight advance", () => {
  for (let level = 1; level <= 4; level++) {
    const s = createCampaign(level);
    const fresh = createCampaign(level);
    for (let i = 0; i < 60; i++) step(s, Keys.Wait);
    expect(s.secondsLeft).toBe(fresh.secondsLeft - TIME_SCALE);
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
  expect(missionTicks).toBe(10125);
  for (let i = 0; i < missionTicks; i++) record(events, Keys.Wait);
  expect(events).toEqual([[Keys.Wait, missionTicks]]);
  const replay = [...events, [Keys.Advance, 1], ...winningReplay()];
  expect(verifyReplay(replay).results[0].attempt).toBe(2);
  expect(() =>
    verifyReplay([[0, 1], [Keys.Wait, missionTicks - 1], ...replay.slice(1)]),
  ).toThrow("Invalid replay command");
});

it("fires six independent thrusters, consumes fuel, and locks Q/E during 2D flight", () => {
  const coast = createCampaign(3);
  step(coast, 0);
  for (const [key, axis, sign] of [
    [1, 0, 1],
    [2, 0, -1],
    [4, 1, -1],
    [8, 1, 1],
    [16, 2, 1],
    [32, 2, -1],
  ]) {
    const s = createCampaign(3);
    step(s, key);
    const field = axis === 0 ? "pos" : "vel";
    expect(Math.sign(s[field][axis] - coast[field][axis])).toBe(sign);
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
      s.frame = { x: 0, y: 0, drift: 0 };
      s.pos = [32 * side, 0, 0];
      s.vel = [0, (-side * 16 * 2 * Math.PI) / RULES.period, 0];
      for (let tick = 0; tick < 5; tick++) step(s, key);
      return Math.hypot(...predict(s)[64]);
    };
    expect(radius(Keys.Up)).toBeGreaterThan(32);
    expect(radius(Keys.Down)).toBeLessThan(32);
  }
});

it("opens the launch circle progressively, closes it and reverses under opposite thrust", () => {
  for (const side of [-1, 1]) {
    const s = createCampaign();
    const key = side === 1 ? Keys.Left : Keys.Right;
    const opposite = side === 1 ? Keys.Right : Keys.Left;
    function hold(mask: number, ticks: number) {
      for (let i = 0; i < ticks; i++) step(s, mask);
      const path = predict(s);
      const anchor = s.pos;
      path[0].forEach((v, i) => expect(v).toBeCloseTo(anchor[i], 8));
      const gap = path[128][0] - path[0][0];
      expect(path[256][0] - path[0][0]).toBeCloseTo(2 * gap, 7);
      return gap;
    }
    expect(hold(key, 15)).toBeCloseTo(side * 16.8);
    expect(hold(key, 45)).toBeCloseTo(side * 67.2);
    expect(hold(0, 60)).toBeCloseTo(side * 67.2);
    expect(hold(opposite, 30)).toBeCloseTo(side * 33.6);
    expect(hold(opposite, 30)).toBeCloseTo(0, 7);
    const circle = predict(s);
    const cx = (circle[0][0] + circle[64][0]) / 2;
    for (const [x, y] of circle)
      expect(Math.hypot(x - cx, y)).toBeCloseTo(Math.hypot(18, 6), 7);
    expect(hold(opposite, 30)).toBeCloseTo(-side * 33.6);
  }
});

it("stretches lateral forecasts and resizes speed forecasts at all four orbital phases", () => {
  for (const level of [1, 3])
    for (const phase of [0, 336, 672, 1008]) {
      const start = createCampaign(level);
      start.frame = { x: 0, y: 0, drift: 0 };
      start.pos = [36, 0, 0];
      start.vel = [
        0,
        (-18 * 2 * Math.PI) / RULES.period,
        level === 3 ? 0.008 : 0,
      ];
      for (let i = 0; i < phase; i++) step(start, 0);
      const fly = (key: number) => {
        const s = structuredClone(start);
        for (let i = 0; i < 30; i++) step(s, key);
        expect(s.status).toBe("flying");
        // Compare the unpowered reference from the same forecast epoch.
        if (!key) s.lastBurnTick = s.tick;
        return { path: predict(s), speed: Math.hypot(...s.vel) };
      };
      const ref = fly(0);
      for (const key of [Keys.Left, Keys.Right, Keys.Up, Keys.Down]) {
        const actual = fly(key);
        const direction = key === Keys.Left ? 1 : key === Keys.Right ? -1 : 0;
        if (!direction) {
          const sign = key === Keys.Up ? 1 : -1;
          expect(sign * (actual.speed - ref.speed)).toBeGreaterThan(0);
          // The forecast starts nearby and diverges over the next half orbit.
          const separation = (i: number) =>
            Math.hypot(...actual.path[i].map((v, j) => v - ref.path[i][j]));
          expect(separation(0)).toBeLessThan(0.2);
          expect(separation(64)).toBeGreaterThan(separation(0));
          continue;
        }
        expect(actual.path.length).toBeGreaterThan(1);
        let error = 0;
        actual.path.forEach((p, i) => {
          const shift =
            direction *
            ((3 * 30 * 31) / (2 * HZ * HZ) +
              (1.5 * (i / 128) * RULES.period) / TIME_SCALE);
          p.forEach((v, j) => {
            error = Math.max(
              error,
              Math.abs(v - ref.path[i][j] - (j === 0 ? shift : 0)),
            );
          });
        });
        expect(error).toBeLessThan(1e-8);
      }
    }
});

it.each([15, 30, 60, 120])(
  "keeps motion continuous when reversing speed every %i ticks",
  (hold) => {
    for (const first of [Keys.Up, Keys.Down]) {
      const s = createCampaign();
      let maxError = 0;
      for (let i = 0; i < 18 * HZ; i++) {
        const p = s.pos,
          v = s.vel;
        step(
          s,
          Math.floor(i / hold) % 2
            ? first === Keys.Up
              ? Keys.Down
              : Keys.Up
            : first,
        );
        // Compare with travel at the previous velocity. Allow for acceleration and curvature.
        const error = Math.hypot(
          ...s.pos.map((x, j) => x - p[j] - (v[j] * TIME_SCALE) / HZ),
        );
        maxError = Math.max(maxError, error);
      }
      expect(maxError).toBeLessThan(0.001);
      expect(s.status).toBe("flying");
    }
  },
);

it("delivers 18 m/s of cross-track thrust per second at a fuel rate of 9", () => {
  const full = createCampaign(3);
  const limited = createCampaign(3);
  limited.fuel = 0.075;
  step(full, Keys.Q);
  step(limited, Keys.Q);
  // The cross-track coast propagates displacement and speed as a harmonic oscillator.
  const impulse = (s: State) =>
    1000 * Math.hypot(s.vel[2], ((2 * Math.PI) / RULES.period) * s.pos[2]);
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
  for (let i = 0; i < 22; i++) step(s, Keys.Up | Keys.Q | Keys.Right);
  const p = predict(s);
  const ticks = (20 * RULES.period * HZ) / (128 * TIME_SCALE);
  for (let i = 0; i < ticks; i++) step(s, 0);
  s.pos.forEach((v, i) => expect(v).toBeCloseTo(p[20][i], 8));
  expect(s.fuel).toBe(290.1);
});

it("changes target velocity once and only on the correct missions", () => {
  for (let level = 1; level <= 4; level++) {
    const s = createCampaign(level);
    for (let i = 0; i < 820; i++) step(s, i < 80 ? Keys.Right : 0);
    expect(!!s.evasionTick).toBe(level % 2 === 0);
    if (s.evasionTick) {
      const control = { ...s, level: level - 1 };
      step(s, 0);
      step(control, 0);
      expect(s.vel).toEqual(control.vel);
    }
  }
});

it("allocates 500 base points and awards only the two near-side glints once each", () => {
  for (const level of [1, 2, 3, 4]) {
    const s = createCampaign(level);
    const faces = preview(s).faces;
    expect(faces.reduce((sum, f) => sum + f.baseMax, 0)).toBe(500);
    const limits = faces.map((f) => f.max);
    if (level <= 2) {
      expect(limits).toEqual([100, 100, 100, 200]);
      continue;
    }
    expect(limits).toEqual([62.5, 62.5, 62.5, 62.5, 87.5, 87.5, 62.5, 62.5]);
    for (const sign of [-1, 1]) {
      const face = sign < 0 ? 4 : 5;
      s.sun = [sign * Math.sqrt(0.96), 0, 0.2];
      s.pos = [sign * Math.sqrt(1 - 0.16 ** 2) * 10.01, 0, -0.16 * 10.01];
      expect(capture(s).faces[face].points).toBe(87.5);
      expect(capture(s).faces[face].gain).toBe(0);
      expect(s.difficultyBonus).toBe(sign < 0 ? 25 : 50);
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

it("replays all five IMG_4163 shutters and saves only per-face improvements", () => {
  const s = referenceCoast();
  // Match the initial shadow direction. The time counter starts mid-mission.
  s.tick = 413;
  const start = s.tick;
  // 30 fps frame, gain, running total, best photos (left, right, top, bottom)
  const shots = [
    [80, 141, 141, [47, 0, 0, 94]],
    [96, 90, 231, [77, 0, 0, 154]],
    [122, 0, 231, [77, 0, 0, 154]],
    [244, 93, 324, [85, 0, 85, 154]],
    [256, 8, 332, [89, 0, 89, 154]],
  ] as const;
  for (const [frame, gain, score, saved] of shots) {
    const tick = start + (frame * HZ) / 30;
    for (let i = s.tick; i < tick; i++) step(s, 0);
    expect(capture(s).gain).toBe(gain);
    expect(s.score).toBe(score);
    expect(s.scores).toEqual(saved);
  }
  expect(s.shots).toBe(5);
});

it("separates 2D viewing angle, distance and illumination", () => {
  const s = createCampaign(2);
  const look = (range: number, bearing: number, sun: number) => {
    const a = (bearing * Math.PI) / 180;
    const b = (sun * Math.PI) / 180;
    s.pos = [range * Math.cos(a), range * Math.sin(a), 0];
    s.sun = [Math.cos(b), Math.sin(b), 0];
    return preview(s);
  };
  expect(look(15, 45, 45).gain).toBe(200);
  expect(look(15, 25, 25).gain).toBe(120);
  expect(look(15, 45, -5).faces.map((f) => f.points)).toEqual([0, 100, 33, 0]);
  expect(look(15, 45, -30).quality).toBe("yellow");
  expect(look(15, 45, -135).gain).toBe(0);
  expect(look(31, 45, 45).quality).toBe("yellow");
  expect(look(51, 45, 45).gain).toBe(0);
  expect(look(9, 45, 45).gain).toBe(0);
});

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
  s.tick = missionTicks - 1;
  step(s, 0);
  expect(s.reason).toBe("Time expired");
  expect(s.status).toBe("over");
  expect(s.results).toHaveLength(1);
});

it("can win all four levels with only legal control inputs and without retry penalties", () => {
  const events = winningReplay();
  const won = verifyReplay(events);
  expect(won.status).toBe("won");
  expect(won.results.map((x) => x.score)).toEqual([500, 412, 491.5, 389.5]);
  expect(won.bonus).toBe(80);
  expect(won.total).toBe(1873);
  expect(
    verifyReplay([
      [Keys.Up, 140],
      [Keys.Reset, 1],
      [Keys.Advance, 1],
      ...events,
    ]).total,
  ).toBe(won.total);
});

it("accepts early completion only after full coverage and banks unused exposures", () => {
  const replay = winningReplay(true);
  const won = verifyReplay(replay);
  expect(won.status).toBe("won");
  expect(won.results.map((r) => r.shots)).toEqual([3, 3, 6, 8]);
  expect(won.results.every((r) => r.success && r.secondsLeft > 0)).toBe(true);
  expect(() => verifyReplay([[Keys.Finish, 1], ...replay])).toThrow(
    "Invalid replay command",
  );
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
