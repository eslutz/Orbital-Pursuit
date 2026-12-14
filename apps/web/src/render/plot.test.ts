import { expect, it } from "vitest";
import {
  advance,
  createCampaign,
  Keys,
  step,
  reset,
  predict,
  samplesPerOrbit,
  type State,
  type Vec,
} from "../../../../packages/simulation/index";
import { FlightPlot, RangeBands } from "./plot";

function close(a: Vec, b: Vec) {
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 7));
}
function sample(plot: FlightPlot, s: State) {
  return plot.sample(s, Math.hypot(...s.pos));
}

it.each([2, 4])(
  "keeps both tracks physically consistent through level %i evasion",
  (level) => {
    const plot = new FlightPlot();
    const s = createCampaign(level);
    const control = createCampaign(level - 1);
    const fly = (mask: number) => {
      step(s, mask);
      step(control, mask);
    };
    for (let i = 0; i < 80; i++) fly(Keys.Right);
    const initial = sample(plot, s);
    expect(initial.targetPath).toEqual([]);
    const forecastEnd = (samplesPerOrbit * 11) / 4;
    expect(initial.playerPath.length).toBe(forecastEnd + 1);
    for (let i = 0; i < 600 && !s.evasionTick; i++) fly(0);
    expect(s.evasionTick).toBe(s.tick);
    const maneuver = sample(plot, s);
    close(maneuver.playerPath[0], maneuver.player);
    close(maneuver.target, [0, 0, 0]);
    close(maneuver.targetPath[0], maneuver.target);
    // Two samples of a 128-point orbit take exactly 21 simulation ticks.
    for (let i = 1; i <= 6; i++) {
      for (let t = 0; t < 21; t++) fly(0);
      const frame = sample(plot, s);
      close(frame.playerPath[0], frame.player);
      close(frame.playerPath[12], maneuver.playerPath[12 + i * 2]);
      expect(frame.targetPath).toBe(maneuver.targetPath);
      close(frame.target, frame.targetPath[i * 2]);
      close(frame.player, control.pos);
      close(frame.velocity, control.vel);
      expect(Math.hypot(...frame.target)).toBeGreaterThan(0);
      expect(frame.target[2] !== 0).toBe(level === 4);
    }
    const rebuilt = predict(s);
    close(rebuilt[0], sample(plot, s).player);
    close(rebuilt[forecastEnd], sample(plot, s).playerPath.at(-1)!);
    step(s, Keys.Left);
    const correction = sample(plot, s);
    expect(correction.playerPath.at(-1)).not.toEqual(rebuilt[forecastEnd]);
    expect(correction.targetPath).toBe(maneuver.targetPath);
    for (let i = 0; i < 21; i++) step(s, 0);
    close(sample(plot, s).player, correction.playerPath[2]);
    reset(s);
    advance(s);
    expect(sample(plot, s)).toMatchObject({
      playerPath: [],
      targetPath: [],
      target: [0, 0, 0],
    });
  },
);

it("rolls the forecast forward through coast, shutter and opposing thrusters", () => {
  const plot = new FlightPlot(),
    s = createCampaign();
  expect(sample(plot, s).playerPath).toEqual([]);
  step(s, Keys.Up);
  const path = sample(plot, s).playerPath;
  expect(path.length).toBe(129);
  for (const key of [0, Keys.Shot, Keys.Left | Keys.Right, Keys.Q]) {
    step(s, key);
    const frame = sample(plot, s);
    close(frame.playerPath[0], frame.player);
    expect(frame.playerPath[0]).not.toEqual(path[0]);
    close(frame.playerPath.at(-1)!, frame.player);
  }
});

it("changes map and sensor magnification in steps without hunting at boundaries", () => {
  const bands = new RangeBands();
  expect([106, 85, 66, 63, 62, 65, 74, 76].map((x) => bands.map(x))).toEqual([
    125, 125, 125, 125, 75, 75, 75, 125,
  ]);
  expect(
    [106, 96, 94, 96, 102, 105, 45, 33, 36, 18, 20, 21].map((x) =>
      bands.camera(x),
    ),
  ).toEqual([3.2, 3.2, 1.9, 1.9, 1.9, 3.2, 1.1, 0.65, 0.65, 0.35, 0.35, 0.65]);
});
