import {
  HZ,
  RULES,
  Keys,
  type State,
  type Preview,
  type Vec,
} from "../../../../packages/simulation/index";
import type { Plot } from "./plot";
import { density, type Quality } from "./survey";
import { prefs } from "../base";

export interface Viewport {
  canvas: HTMLCanvasElement;
  view: "radial" | "cross" | "perspective";
}

export interface Capture {
  tick: number;
  gain: number;
}

type Pen = CanvasRenderingContext2D;
type XY = [number, number];
const tau = Math.PI * 2;
const colors = { green: "#55f997", yellow: "#ffdb49", red: "#ff5e76" };
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(v, max));
const cyan = "#53eaff";

function disc(
  c: Pen,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient,
) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = fill;
  c.fill();
}

function ring(
  c: Pen,
  x: number,
  y: number,
  r: number,
  stroke: string | CanvasGradient,
  width: number,
  a = 0,
  b = tau,
) {
  c.beginPath();
  c.arc(x, y, r, a, b);
  c.lineWidth = width;
  c.strokeStyle = stroke;
  c.stroke();
}

function line(
  c: Pen,
  x: number,
  y: number,
  u: number,
  v: number,
  color: string | CanvasGradient,
  width = 1,
) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function mapFont(size: number) {
  return "600 " + size + 'px "IBM Plex Mono",Consolas,monospace';
}

function centerText(
  c: Pen,
  label: string,
  x: number,
  y: number,
  color: string,
  size: number,
  outline = false,
) {
  c.font = mapFont(size);
  c.textAlign = "center";
  c.textBaseline = "middle";
  if (outline) {
    c.strokeStyle = "#081a2ef2";
    c.lineWidth = Math.min(3.4, size * 0.24);
    c.lineJoin = "round";
    c.strokeText(label, x, y);
  }
  c.fillStyle = color;
  c.fillText(label, x, y);
}

function arcLabel(c: Pen, r: number, size: number) {
  const label = "PHOTOGRAPHY MAXIMUM RANGE · " + RULES.maxRange + " KM";
  c.font = mapFont(size);
  c.textAlign = "center";
  c.textBaseline = "bottom";
  const step = (c.measureText("M").width + 0.4) / r;
  c.save();
  c.rotate((step * (label.length - 1)) / 2);
  c.fillStyle = "#7be6ffbe";
  for (const letter of label) {
    c.fillText(letter, 0, r - 3);
    c.rotate(-step);
  }
  c.restore();
}

let earth: HTMLImageElement | undefined;
function horizon(c: Pen, w: number, h: number, random: () => number) {
  if (earth?.naturalWidth) {
    // Crop inside the bright limb so the solar marker remains unambiguous.
    const x = earth.naturalWidth * 0.21,
      y = earth.naturalHeight * 0.35;
    c.save();
    c.globalAlpha = 0.78;
    c.globalCompositeOperation = "screen";
    c.drawImage(
      earth,
      x,
      y,
      earth.naturalWidth * 0.61,
      earth.naturalHeight - y,
      0,
      h * 0.54,
      w,
      h * 0.46,
    );
    c.restore();
    return;
  }
  // A shallow apparent Earth limb, seen from outside the target frame.
  const r = Math.max(h * 1.5, w * 1.3),
    y = h * 0.755 + r;
  const glow = c.createRadialGradient(
    w * 0.46,
    y,
    r * 0.81,
    w * 0.46,
    y,
    r * 1.12,
  );
  for (const [pos, col] of [
    [0, "#061128"],
    [0.48, "#0c2751"],
    [0.59, "#204471"],
    [0.602, "#b0ecff"],
    [0.614, "#4489d296"],
    [0.67, "#398ce745"],
    [1, "#377fea00"],
  ] as const)
    glow.addColorStop(pos, col);
  disc(c, w * 0.46, y, r * 1.12, glow);
  c.save();
  c.beginPath();
  c.arc(w * 0.46, y, r * 0.993, 0, tau);
  c.clip();
  for (let i = 0; i < 430; i++) {
    const x = random() * w,
      z = h * 0.748 + random() * h * 0.25,
      s = w * (0.003 + random() * 0.032);
    c.fillStyle = i % 3 === 0 ? "#a4c7ff0f" : "#031a321c";
    c.beginPath();
    c.ellipse(x, z, s, 0.25 * s, Math.atan2(x - w * 0.46, y - z), 0, tau);
    c.fill();
  }
  c.restore();
}

interface Field {
  layer: HTMLCanvasElement;
  view: Viewport["view"];
  fx: boolean;
  earthReady: boolean;
}
const fields = new WeakMap<HTMLCanvasElement, Field>();

function background(
  c: Pen,
  view: Viewport["view"],
  d: number,
  w: number,
  h: number,
) {
  let field = fields.get(c.canvas);
  if (view === "perspective" && !earth) {
    earth = new Image();
    earth.src = "/earth.webp";
  }
  const earthReady = !!earth?.naturalWidth;
  const width = c.canvas.width,
    height = c.canvas.height;
  if (
    !field ||
    field.fx !== prefs.fx ||
    field.earthReady !== earthReady ||
    field.view !== view ||
    field.layer.width !== width ||
    field.layer.height !== height
  ) {
    const layer = document.createElement("canvas");
    layer.width = width;
    layer.height = height;
    const g = layer.getContext("2d")!;
    g.scale(d, d);
    const space = view === "perspective";
    const fill = g.createRadialGradient(
      w / 2,
      h / 2,
      0,
      w / 2,
      h / 2,
      Math.hypot(w, h) / 1.8,
    );
    fill.addColorStop(0, space ? "#102f55" : "#103960");
    fill.addColorStop(1, space ? "#020817" : "#051531");
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
    let seed = 137;
    const random = () => {
      seed = (16807 * seed) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; prefs.fx && i < (w * h) / (space ? 215 : 510); i++) {
      const x = random() * w,
        y = random() * h;
      const l = random() ** 6;
      disc(
        g,
        x,
        y,
        0.34 + l * 0.65,
        "rgba(181,216,255," + (0.11 + l * 0.64) * (space ? 0.96 : 0.43) + ")",
      );
    }
    if (space) horizon(g, w, h, random);
    field = { layer, view, fx: prefs.fx, earthReady };
    fields.set(c.canvas, field);
  }
  c.drawImage(field.layer, 0, 0, w, h);
}

function satellite(
  c: Pen,
  x: number,
  y: number,
  player: boolean,
  size: number,
  mask = 0,
  heading = 0,
) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  const col = player ? cyan : "#ff7b9d";
  c.shadowColor = col;
  c.shadowBlur = prefs.fx ? 6 : 0;
  if (player) {
    for (const [bit, angle] of [
      [Keys.Left, Math.PI],
      [Keys.Right, 0],
      [Keys.Up, heading + Math.PI],
      [Keys.Down, heading],
    ]) {
      if ((mask & bit) === 0) continue;
      c.save();
      c.rotate(angle);
      c.beginPath();
      c.moveTo(4, -2.3);
      c.lineTo(4, 2.3);
      c.lineTo(20, 0);
      c.fillStyle = "#fff2ae";
      c.fill();
      c.restore();
    }
    if (mask & (Keys.Q | Keys.E)) ring(c, 0, 0, 11, "#fff1b8", 1.5);
  }
  c.strokeStyle = col;
  c.lineWidth = 1.3;
  for (const sign of [-1, 1]) {
    const px = sign === 1 ? 5 : -12;
    c.strokeRect(px, -2.7, 7, 5.4);
    c.fillStyle = col + "5b";
    c.fillRect(px, -2.7, 7, 5.4);
    c.beginPath();
    c.moveTo(px + 3.5, -2.7);
    c.lineTo(px + 3.5, 2.7);
    c.moveTo(0, 0);
    c.lineTo(sign * 12, 0);
    c.stroke();
  }
  c.fillStyle = col;
  c.fillRect(-3, -4, 6, 8);
  c.fillStyle = player ? "#064988" : "#852149";
  c.fillRect(-1.5, -2, 3, 3);
  c.restore();
}

// Keep the sun on-screen and reserve four times the former close-view gap
// (46.2% - 41.5% of the short dimension) outside the photography circle.
const solarRadius = 0.462;
const maxBand = solarRadius - 4 * (solarRadius - 0.415);

let shadowStrip: HTMLCanvasElement | undefined;
function penumbra() {
  if (shadowStrip) return shadowStrip;
  const layer = document.createElement("canvas");
  layer.width = 1024;
  layer.height = 128;
  const g = layer.getContext("2d")!;
  const edge = g.createLinearGradient(0, 0, 0, 128);
  for (const [stop, alpha] of [
    [0, 0],
    [0.05, 0.06],
    [0.12, 0.45],
    [0.2, 0.86],
    [0.5, 1],
  ]) {
    const color = "rgba(0,8,30," + alpha + ")";
    edge.addColorStop(stop, color);
    edge.addColorStop(1 - stop, color);
  }
  g.fillStyle = edge;
  g.fillRect(0, 0, 1024, 128);
  g.globalCompositeOperation = "destination-in";
  const fade = g.createLinearGradient(0, 0, 1024, 0);
  fade.addColorStop(0, "#0004");
  fade.addColorStop(0.9, "#000a");
  fade.addColorStop(1, "#000a");
  g.fillStyle = fade;
  g.fillRect(0, 0, 1024, 128);
  return (shadowStrip = layer);
}

function sunBeam(
  c: Pen,
  angle: number,
  r: number,
  inner: number,
  outer: number,
  small: boolean,
  clockwise = true,
) {
  const core = clamp(r * 0.027, small ? 3.6 : 5, 10);
  const flare = core * (prefs.fx ? 10 : 2.5);
  c.save();
  c.rotate(angle);
  // Give the shadow a circular end at the hard deck in every projection.
  // Paint the disk once so the feathered strip cannot darken one half of it.
  disc(c, 0, 0, inner, "rgba(0,8,30,0.667)");
  c.save();
  c.beginPath();
  c.rect(-outer, -outer, outer * 2, outer * 2);
  c.moveTo(inner, 0);
  c.arc(0, 0, inner, 0, tau);
  c.clip("evenodd");
  c.drawImage(penumbra(), -outer, -1.32 * inner, outer, 2.64 * inner);
  c.restore();
  line(c, 0, 0, r, 0, "#ffe69c99", 1);
  // The local positive X axis points at the sun. Fade along the chord
  // from the trailing end of the 80-degree arc to the solar disk.
  const tail = (clockwise ? -1 : 1) * tau * (80 / 360);
  const trail = c.createLinearGradient(
    r * Math.cos(tail),
    r * Math.sin(tail),
    r,
    0,
  );
  trail.addColorStop(0, "#fef3ac00");
  trail.addColorStop(0.25, "#fef3ac00");
  trail.addColorStop(0.65, "#fef3ac25");
  trail.addColorStop(1, "#fef3acb0");
  ring(c, 0, 0, r, trail, 1.5, Math.min(tail, 0), Math.max(tail, 0));
  const light = c.createRadialGradient(r, 0, 0, r, 0, flare);
  for (const [p, col] of [
    [0, "#ffffff"],
    [0.105, "#ffffdc"],
    [0.17, "#fff7a5ed"],
    [0.26, "#ffe769ac"],
    [0.48, "#ffdd6158"],
    [0.74, "#ffda5120"],
    [1, "#ffda5100"],
  ] as const)
    light.addColorStop(p, col);
  c.globalCompositeOperation = "lighter";
  disc(c, r, 0, flare, light);
  disc(c, r, 0, core, "#fffef2");
  c.restore();
}

type LabelBox = { x: number; y: number; width: number; height: number };

function touches(a: LabelBox, b: LabelBox) {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height
  );
}

function trackingLine(c: Pen, [x, y]: XY, age: number) {
  line(c, 0, 0, x, y, "#66eaffac", 1.2);
  const distance = Math.hypot(x, y);
  if (age >= 0.43 || !prefs.fx || prefs.reduced || distance < 2) return;

  // The flash opens from the chaser toward the target, then fades in place.
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(-y, -x));
  c.globalAlpha = Math.min(1, (0.43 - age) / 0.36);
  const light = c.createLinearGradient(0, 0, distance, 0);
  light.addColorStop(0, "#eeffff");
  light.addColorStop(0.28, "#8eefffca");
  light.addColorStop(0.8, "#84c8ff55");
  light.addColorStop(1, "#84c8ff00");
  const spread = Math.min(distance * 0.13, 24);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(distance, -spread);
  c.lineTo(distance, spread);
  c.closePath();
  c.fillStyle = light;
  c.fill();
  c.restore();
}

function floatingPoints(
  c: Pen,
  captures: Capture[],
  tick: number,
  [x, y]: XY,
  size: number,
  w: number,
  h: number,
  occupied: LabelBox[],
  tx: number,
  ty: number,
) {
  if (!captures.length || !prefs.fx || prefs.reduced) return;
  c.save();
  // Newest first. Leave enough room for a second shot during the same pass.
  let ceiling = Infinity;
  const top = -h / 2 - ty + size;
  for (const shot of captures) {
    const age = (tick - shot.tick) / HZ;
    const label = "+" + shot.gain;
    const width = (label.length * 0.64 + 0.5) * size;
    const py = Math.min(ceiling, y - (1.25 + 2.25 * age) * size);
    if (ceiling < top) break;
    // Keep the rising text clear of the target and its live side labels.
    const clearance =
      (width / 2 + 3.4 * size) * clamp(2.5 - Math.abs(py) / size, 0, 1);
    const px = (x < 0 ? -1 : 1) * Math.max(Math.abs(x), clearance);
    const box = {
      x: clamp(px, (width - w) / 2 - tx, (w - width) / 2 - tx),
      y: Math.max(py, top),
      width,
      height: size + 4,
    };
    c.globalAlpha = Math.min(1, (1 - age) / 0.55);
    centerText(
      c,
      label,
      box.x,
      box.y,
      shot.gain ? "#a6f9ff" : "#dbeaff",
      size,
      true,
    );
    occupied.push(box);
    ceiling = box.y - box.height;
  }
  c.restore();
}

function faceDisplay(
  c: Pen,
  scan: Preview,
  cross: boolean,
  r: number,
  font: number,
  accessible: boolean,
  occupied: LabelBox[],
  bounds: LabelBox,
) {
  const start = cross ? 4 : 0;
  const arcRadius = r * 0.48;
  const labelSize = Math.max(10, Math.min(font, r * 0.21));
  const thickness = Math.min(2.7, r * 0.12);
  c.font = mapFont(labelSize);
  // Reserve space for a full score so changes to the text never move it.
  const width = c.measureText(accessible ? "×+000" : "+000").width + 5;
  const height = labelSize + 5;
  for (const face of scan.faces.slice(start, start + 4)) {
    if (!face.points) continue;
    const angle = -Math.atan2(face.normal[cross ? 2 : 1], face.normal[0]);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const color = colors[face.quality];
    const symbol = accessible
      ? { green: "✓", yellow: "~", red: "x" }[face.quality]
      : "";
    const label = symbol + (face.gain ? "+" + face.gain : "0");
    ring(c, 0, 0, arcRadius, color, thickness, angle - 0.73, angle + 0.73);
    const maxX = (bounds.width - width) / 2;
    const maxY = (bounds.height - height) / 2;
    // Keep the live value just beyond its arc, clear of the satellite.
    const half = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
    const labelRadius = Math.max(r * 0.7, (r < 32 ? r : arcRadius) + half + 2);
    const x = clamp(dx * labelRadius, bounds.x - maxX, bounds.x + maxX);
    const y = clamp(dy * labelRadius, bounds.y - maxY, bounds.y + maxY);
    occupied.push({ x, y, width, height });
    centerText(c, label, x, y, color, labelSize, true);
  }
}

function orbitPath(
  c: Pen,
  path: Vec[],
  project: (p: Vec) => XY,
  small: boolean,
  target = false,
) {
  if (!path.length) return;
  c.save();
  c.beginPath();
  path.forEach((v, i) => {
    const [x, y] = project(v);
    if (!i) c.moveTo(x, y);
    else c.lineTo(x, y);
  });
  c.setLineDash(
    target ? (small ? [4, 3] : [8, 5]) : small ? [1.5, 3] : [2.5, 4],
  );
  c.lineCap = "round";
  c.lineWidth = small ? 1 : 1.3;
  c.strokeStyle = target ? "#ff93bcec" : "#85e6ffc4";
  c.stroke();
  c.restore();
}
function sphere(c: Pen, r: number) {
  const boundary = c.createRadialGradient(0, 0, 0, 0, 0, r);
  boundary.addColorStop(0, "#fa416014");
  boundary.addColorStop(0.71, "#ee3f6727");
  boundary.addColorStop(0.94, "#fc41626e");
  boundary.addColorStop(1, "#ff6f93b8");
  disc(c, 0, 0, r, boundary);
  ring(c, 0, 0, r, "#ff91a8", 1.2);
}

// Project both paths from a common chart origin in target-local pixels.
function projection(view: Viewport["view"], plot: Plot, w: number, h: number) {
  const perspective = view === "perspective";
  const shortSide = Math.min(w, h);
  const axis = view === "cross" ? 2 : 1;
  const verticalExtent = Math.max(
    Math.abs(plot.player[axis] - plot.center[axis]),
    Math.abs(plot.target[axis] - plot.center[axis]),
  );
  // Fit vertical motion in 25 km steps while leaving space for the marker.
  const verticalBand = Math.max(25, Math.ceil(verticalExtent / 25) * 25);
  const k = perspective
    ? shortSide * Math.min(maxBand / RULES.maxRange, 0.32 / plot.limit)
    : Math.min(
        (shortSide * 0.3) / RULES.maxRange,
        (shortSide * 0.9) / plot.limit,
        (w * 0.46) / plot.limit,
        (h * 0.43) / verticalBand,
      );
  function screen(point: Vec): XY {
    const x = point[0] - plot.center[0],
      y = point[1] - plot.center[1],
      z = point[2] - plot.center[2];
    if (!perspective) return [x * k, -k * (view === "cross" ? z : y)];
    const a = (x + z) * Math.SQRT1_2,
      b = (x - z) * Math.SQRT1_2;
    const zc = b * 0.866 + y * 0.5;
    const scale = k / Math.max(0.5, 1 - (zc * k) / (2 * Math.max(h, w)));
    return [a * scale, (b * 0.5 - y * 0.866) * scale];
  }
  const [tx, ty] = screen(plot.target);
  function project(point: Vec): XY {
    const [x, y] = screen(point);
    return [x - tx, y - ty];
  }
  // Intersect the illumination ray with the fixed solar ring.
  function sunDistance(angle: number) {
    const radius = Math.min(w, h) * solarRadius;
    const along = tx * Math.cos(angle) + ty * Math.sin(angle);
    return (
      Math.sqrt(radius * radius - tx * tx - ty * ty + along * along) - along
    );
  }
  return { k, tx, ty, project, sunDistance };
}

function perspectiveMap(
  c: Pen,
  s: State,
  k: number,
  sunDistance: (angle: number) => number,
  w: number,
  h: number,
) {
  const r = RULES.maxRange * k;
  const rr = RULES.hardDeck * k;
  const bound = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
  bound.addColorStop(0, "#32aeff00");
  bound.addColorStop(0.97, "#19c3f321");
  bound.addColorStop(1, "#3dcfff49");
  disc(c, 0, 0, r, bound);
  ring(c, 0, 0, r, "#8fefff59", 1);
  for (const a of [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ]) {
    const [ax, ay, az] = a;
    const x = (ax + az) * 0.707 * 40 * k,
      y = ((ax - az) * 0.354 - ay * 0.866) * 40 * k;
    line(c, x * 4, y * 4, -x * 4, -y * 4, "#a3dce840");
  }
  // Project the illumination axis into this view.
  const [x, y, z] = s.sun;
  const angle = Math.atan2((x - z) * 0.354 - y * 0.866, (x + z) * 0.707);
  sunBeam(c, angle, sunDistance(angle), rr, Math.hypot(w, h), true);
}

export function drawMap(
  map: Viewport,
  s: State,
  scan: Preview,
  plot: Plot,
  quality: Quality,
  mask: number,
  accessible: boolean,
  captures: Capture[],
) {
  const { canvas, view } = map;
  const c = canvas.getContext("2d");
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = density(quality);
  if (!c || w < 4 || h < 4) return;
  const width = Math.round(w * d),
    height = Math.round(h * d);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  c.setTransform(d, 0, 0, d, 0, 0);
  background(c, view, d, w, h);
  c.save();
  c.translate(w / 2, h / 2);
  const small = Math.min(w, h) < 258 || w < 400;
  const tiny = w < 230 || h < 163;
  const font = tiny ? 8 : small ? 9 : clamp(w / 74, 10, 14);
  const { k, tx, ty, project, sunDistance } = projection(view, plot, w, h);
  const player = project(plot.player);
  const deck = k * RULES.hardDeck;
  const occupied: LabelBox[] = [
    {
      x: player[0],
      y: player[1],
      width: small ? 19 : 28,
      height: small ? 10 : 15,
    },
  ];
  const flashAge = captures.length
    ? (s.tick - captures[0].tick) / HZ
    : Infinity;
  if (view === "perspective") {
    c.translate(tx, ty);
    perspectiveMap(c, s, k, sunDistance, w, h);
  } else {
    const cross = view === "cross";
    const axis = cross ? 2 : 1;
    const r = k * RULES.maxRange;
    const sunAngle = -Math.atan2(s.sun[axis], s.sun[0]);
    for (let axis = 0; axis < 2; axis++) {
      c.save();
      if (axis) c.rotate(-Math.PI / 2);
      const radius = (axis ? h : w) * 0.5;
      line(c, -radius, 0, radius, 0, "#7bbdea49");
      if (!small) {
        let step = k * 10;
        while (step < 20) step *= 2;
        for (let i = step; i < radius; i += step) {
          line(c, i, -2, i, 2, "#7bbdea5e");
          line(c, -i, -2, -i, 2, "#7bbdea5e");
        }
      }
      c.restore();
    }
    if (!tiny && h >= 235) {
      const label = small ? font : font * 0.95;
      centerText(
        c,
        cross ? "FAR" : "RADIAL +",
        0,
        -h / 2 + 13,
        "#acdcf7b9",
        label,
      );
      centerText(
        c,
        cross ? "NEAR" : "RADIAL −",
        0,
        h / 2 - 13,
        "#acdcf7b9",
        label,
      );
      if (!small) {
        const dy = player[1] > 0 ? -13 : 13;
        centerText(c, "− IN-TRACK", -w / 2 + 48, dy, "#acdcf7b9", label);
        centerText(c, "IN-TRACK +", w / 2 - 48, dy, "#acdcf7b9", label);
      }
    }
    c.translate(tx, ty);

    // In cross-track projection the sun reverses at each in-track extremum.
    sunBeam(
      c,
      sunAngle,
      sunDistance(sunAngle),
      deck,
      Math.hypot(w, h),
      small,
      !cross || s.sun[1] >= 0,
    );
    disc(c, 0, 0, r, "#158bd20e");
    ring(c, 0, 0, r, "#3ed6ffba", 1.2);
    if (r > 74 && !tiny) arcLabel(c, r, clamp(r * 0.068, 7, 12));
  }
  orbitPath(c, plot.playerPath, project, small);
  orbitPath(c, plot.targetPath, project, small, true);
  trackingLine(c, player, flashAge);
  if (view === "perspective") sphere(c, deck);
  else {
    disc(c, 0, 0, deck, "#fb537417");
    ring(c, 0, 0, deck, "#ff91a8", 1.2);
    if (deck >= 32 && view === "radial") {
      const label = "HARD DECK · " + RULES.hardDeck + " KM";
      c.save();
      c.font = mapFont(clamp(deck * 0.17, 7, 10));
      c.fillStyle = "#ffadc4";
      c.textAlign = "center";
      c.textBaseline = "middle";
      const step = c.measureText("M").width / deck;
      c.rotate((-step * (label.length - 1)) / 2);
      for (const letter of label) {
        c.strokeStyle = "#10213c";
        c.lineWidth = 2;
        c.strokeText(letter, 0, -deck);
        c.fillText(letter, 0, -deck);
        c.rotate(step);
      }
      c.restore();
    }
  }
  if (view !== "perspective")
    faceDisplay(
      c,
      scan,
      view === "cross",
      deck,
      font + 1,
      accessible,
      occupied,
      { x: -tx, y: -ty, width: w, height: h },
    );
  satellite(c, 0, 0, false, Math.min(1, deck / 42));
  const [x, y] = player;
  // Bracket the player when both satellites overlap in one of the 3D projections.
  const psize = tiny ? 0.57 : small ? 0.73 : 1;
  const overlap = Math.hypot(x, y) < 22 * psize;
  if (overlap) {
    ring(c, x, y, 13 * psize, cyan, 1.5);
  } else {
    const [aheadX, aheadY] = project(
      plot.player.map((p, i) => p + plot.velocity[i]) as Vec,
    );
    satellite(c, x, y, true, psize, mask, Math.atan2(aheadY - y, aheadX - x));
  }
  const sign = x >= 0 ? 1 : -1;
  const above = y >= 0 ? 1 : -1;
  floatingPoints(
    c,
    captures,
    s.tick,
    player,
    font * 1.2,
    w,
    h,
    occupied,
    tx,
    ty,
  );
  if (!tiny || !overlap) {
    for (const [dx, dy] of [
      [2, 2],
      [5, 2],
      [5, 0],
      [2, -2],
      [5, -2],
      [2, 4],
      [2, -4],
      [0, 5],
      [0, -5],
    ]) {
      const ox = clamp(
        x + sign * dx * font,
        -w / 2 - tx + font * 3.7,
        w / 2 - tx - font * 3.7,
      );
      const oy = clamp(
        y + above * dy * font,
        -h / 2 - ty + font,
        h / 2 - ty - font,
      );
      if (
        occupied.some((b) =>
          touches(b, { x: ox, y: oy, width: font * 6.1, height: font + 6 }),
        )
      )
        continue;
      centerText(
        c,
        scan.range.toFixed(1) + " km",
        ox,
        oy,
        cyan,
        font + 1,
        true,
      );
      break;
    }
  }
  c.restore();
}
