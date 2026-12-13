import { HZ, type State, preview } from "../../../../packages/simulation/index";
import { Survey, type Quality, type Vector } from "./survey";
import { drawMap, type Viewport, type Capture } from "./viewport";
import { FlightPlot } from "./plot";
import { prefs } from "../base";

function framing(rangeKm: number, zoom: number) {
  // Model units are two metres. A 4.4-unit field spans the short camera axis.
  const d = Math.max(0.01, rangeKm);
  const fixed = 28 / d;
  const scale = fixed * zoom;
  const res = 8.8 / scale / 960;
  return {
    scale,
    zoom: scale / fixed,
    res,
    imageSize: Math.round(4 / res),
    fov: (360 / Math.PI) * Math.atan((res * 1280) / (2 * d * 1000)),
  };
}

export type { Viewport, Quality };
export class Renderer {
  private sensor: Survey;
  private plot = new FlightPlot();
  private captures: Capture[] = [];
  constructor(canvas: HTMLCanvasElement) {
    this.sensor = new Survey(canvas);
  }

  hero(timeSeconds: number) {
    if (prefs.reduced) timeSeconds = 0;
    const a = 0.68 + 0.19 * Math.sin(timeSeconds * 0.13);
    this.sensor.draw(
      [Math.sin(a), 0.635 + 0.072 * Math.sin(timeSeconds * 0.16), Math.cos(a)],
      [-0.21, 0.72, 0.78],
      0.94,
      0.43 + 0.085 * Math.sin(timeSeconds * 0.08),
      true,
      prefs.quality,
    );
  }

  telemetry(rangeKm: number, autoZoom: boolean) {
    return framing(rangeKm, autoZoom ? this.plot.bands.camera(rangeKm) : 1);
  }

  capture(tick: number, gain: number) {
    this.captures.unshift({ tick, gain });
  }

  frame(
    s: State,
    autoZoom: boolean,
    quality: Quality,
    maps: Viewport[],
    mask = 0,
    colorblind = false,
  ) {
    const score = preview(s);
    const plot = this.plot.sample(s, score.range);
    // Use active flight ticks so pausing freezes the beam and rising scores.
    while (this.captures.length && s.tick - this.captures.at(-1)!.tick >= HZ)
      this.captures.pop();
    for (const map of maps)
      drawMap(map, s, score, plot, quality, mask, colorblind, this.captures);
    const renderSpace = ([x, y, z]: Vector): Vector => [x, y, -z];
    const { scale } = this.telemetry(score.range, autoZoom);
    this.sensor.draw(
      renderSpace(s.pos),
      renderSpace(s.sun),
      scale,
      0.61,
      false,
      quality,
    );
    return score;
  }

  snapshot() {
    return this.sensor.snapshot();
  }
  dispose() {
    this.sensor.dispose();
  }
}
