/**
 * Shared deterministic game rules. Distances in km, velocities in km/s,
 * fuel in m/s. X is along track (right), Y radial (up), Z cross-track (away).
 * The server and renderer never have separate definitions of a valid exposure.
 */
export type Vec = [number, number, number];
export const RULES_VERSION = "orbit-9";
export const HZ = 60;
export const TIME_SCALE = 256;
export const Keys = {
  Left: 1,
  Right: 2,
  Up: 4,
  Down: 8,
  Q: 16,
  E: 32,
  Shot: 64,
  Advance: 128,
  Reset: 256,
  Wait: 512,
} as const;
export type Keys = (typeof Keys)[keyof typeof Keys];
export const RULES = {
  hardDeck: 10,
  maxRange: 50,
  fuel: 300,
  shots: 10,
  attempts: 3,
  timeLimit: 43200,
  carryFuel: false,
  evasionRange: 40,
  period: 5734.4, // 22.4 real seconds per cycle, fitted to the coast and shadow.
  thrustPerSecond: 18,
  lateralAcceleration: 3, // km per real second squared
  resizeRate: 0.48,
  fuelPerSecond: 9,
  optimalAngle: 60,
  optimalQuality: 0.72,
  maxEfficiency: 100,
} as const;
export const LEVELS = [
  { name: "Initial Approach", dimensions: 2, faces: 4, evasion: false },
  { name: "Evasive Target", dimensions: 2, faces: 4, evasion: true },
  { name: "Cross-Track Pursuit", dimensions: 3, faces: 8, evasion: false },
  { name: "Advanced Pursuit", dimensions: 3, faces: 8, evasion: true },
];
export type Quality = "green" | "yellow" | "red";
export interface Face {
  name: string;
  normal: Vec;
  baseMax: number;
  max: number;
  /** Value of this exposure, independent of saved best. */
  points: number;
  baseGain: number;
  bonusGain: number;
  gain: number;
  quality: Quality;
}
export interface Preview {
  range: number;
  cats: number;
  quality: Quality;
  gain: number;
  faces: Face[];
}
export interface Result {
  level: number;
  attempt: number;
  fuel: number;
  score: number;
  shots: number;
  secondsLeft: number;
  success: boolean;
  scores: number[];
  reason: string;
  difficultyBonus: number;
}
interface OrbitFrame {
  x: number;
  y: number;
  drift: number;
}
export interface State {
  frame: OrbitFrame;
  level: number;
  attempt: number;
  tick: number;
  status: "flying" | "retry" | "cleared" | "over" | "won";
  reason: string;
  pos: Vec;
  vel: Vec;
  lastBurnTick: number;
  sun: Vec;
  fuel: number;
  secondsLeft: number;
  shots: number;
  evasionTick: number;
  scores: number[];
  faceBonuses: number[];
  score: number;
  difficultyBonus: number;
  total: number;
  bonus: number;
  results: Result[];
}
export type Replay = [mask: number, ticks: number][];

const dt = TIME_SCALE / HZ;
// Clockwise on the radial map. The signed rate also sets the HCW coupling
// between radial displacement and along-track speed.
const omega = (-2 * Math.PI) / RULES.period;
// Scale the designed approach and evasion velocities with orbital frequency
// so the same distances are covered per cycle. Fuel use stays on real time.
const velocityScale = 7200 / RULES.period;
export const missionTicks = (RULES.timeLimit * HZ) / TIME_SCALE;
const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec) => Math.sqrt(dot(a, a));
const add = (a: number, b: number) => a + b;
const sunPhases = [-0.22, 0.75, 0.1, -0.51];
function sunlight(level: number, tick: number): Vec {
  const phase = sunPhases[level - 1] + tick * dt * omega;
  const z = level > 2 ? sunDepth : 0;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phase), r * Math.sin(phase), z];
}

export function createCampaign(level = 1): State {
  const mission = LEVELS[level - 1];
  if (!mission) throw new RangeError("Invalid mission");
  return {
    level,
    attempt: 1,
    tick: 0,
    status: "flying",
    reason: "",
    // Circular inspection loop centered 88 km to the right of the target.
    frame: { x: 18, y: -6, drift: 0 },
    pos: [106, -6, 0],
    vel: [6 * omega, 18 * omega, 0],
    lastBurnTick: 0,
    sun: sunlight(level, 0),
    fuel: RULES.fuel,
    secondsLeft: RULES.timeLimit,
    shots: 0,
    evasionTick: 0,
    scores: Array(mission.faces).fill(0),
    faceBonuses: Array(mission.faces).fill(0),
    score: 0,
    difficultyBonus: 0,
    total: 0,
    bonus: 0,
    results: [],
  };
}

/** Carry a circular reference loop along track. Propagate departures from
 * that loop (including evasion and depth) with the exact HCW solution.
 * Live motion, collision refinement and the dotted forecast share this step. */
function propagator(seconds: number) {
  const a = omega * seconds,
    c = Math.cos(a),
    s = Math.sin(a),
    d = 1 - c;
  return (p: Vec, v: Vec, frame: OrbitFrame): [Vec, Vec, OrbitFrame] => {
    const { x: rx, y: ry, drift } = frame;
    const next = { x: c * rx - s * ry, y: s * rx + c * ry, drift };
    const x = p[0] - rx,
      y = p[1] - ry,
      z = p[2];
    const vx = v[0] - drift + omega * ry,
      vy = v[1] - omega * rx,
      vz = v[2];
    return [
      [
        next.x +
          drift * seconds +
          x +
          6 * (s - a) * y +
          ((4 * s - 3 * a) * vx - 2 * d * vy) / omega,
        next.y + (1 + 3 * d) * y + (s * vy + 2 * d * vx) / omega,
        c * z + (s * vz) / omega,
      ],
      [
        drift -
          omega * next.y -
          6 * omega * d * y -
          2 * s * vy +
          (4 * c - 3) * vx,
        omega * next.x + 3 * omega * s * y + c * vy + 2 * s * vx,
        -omega * s * z + c * vz,
      ],
      next,
    ];
  };
}
const coast = propagator(dt);
// A grazing pass can enter and exit a sphere in a single tick. Only
// refine a minimum if range rate changes from closing to opening.
function closestRange(
  p: Vec,
  v: Vec,
  end: Vec,
  endVelocity: Vec,
  frame: OrbitFrame,
) {
  const endpoints = Math.min(length(p), length(end));
  if (dot(p, v) >= 0 || dot(end, endVelocity) <= 0) return endpoints;
  let lo = 0,
    hi = dt;
  for (let n = 0; n < 20; n++) {
    const mid = (lo + hi) / 2;
    const [position, velocity] = propagator(mid)(p, v, frame);
    if (dot(position, velocity) < 0) lo = mid;
    else hi = mid;
  }
  return Math.min(endpoints, length(propagator((lo + hi) / 2)(p, v, frame)[0]));
}
export const samplesPerOrbit = 128;
const future = propagator(RULES.period / samplesPerOrbit);

function traceOrbit(p: Vec, v: Vec, frame: OrbitFrame, steps: number) {
  const path = [p];
  for (let i = 0; i < steps; i++) {
    const next = future(p, v, frame);
    frame = next[2];
    p = next[0];
    v = next[1];
    path.push(p);
  }
  return path;
}

// Gameplay uses relative coordinates. Reconstruct motion in the original
// map frame by adding back the target's independent HCW solution.
const stationary: OrbitFrame = { x: 0, y: 0, drift: 0 };
const origin: Vec = [0, 0, 0];
function targetImpulse(level: number): Vec {
  return [
    -0.005 * velocityScale,
    0.012 * velocityScale,
    level === 4 ? 0.01 * velocityScale : 0,
  ];
}
const sumVec = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export function mapMotion(s: State) {
  const [target, velocity] = s.evasionTick
    ? propagator((s.tick - s.evasionTick) * dt)(
        origin,
        targetImpulse(s.level),
        stationary,
      )
    : [origin, origin];
  return {
    target,
    player: sumVec(s.pos, target),
    velocity: sumVec(s.vel, velocity),
  };
}

function remainingSamples(tick: number) {
  return Math.ceil(
    ((missionTicks - tick) * dt * samplesPerOrbit) / RULES.period,
  );
}
export function targetTrack(s: State) {
  return s.evasionTick
    ? traceOrbit(
        origin,
        targetImpulse(s.level),
        stationary,
        remainingSamples(s.evasionTick),
      )
    : [];
}
/** Fixed world forecast starting at the last effective input. */
export function predict(s: State) {
  if (!s.lastBurnTick) return [];
  const { player, velocity } = mapMotion(s);
  // A frame can cover multiple ticks. Anchor at the last actual burn,
  // including taps that ended between rendered frames.
  const [p, v, frame] = propagator((s.lastBurnTick - s.tick) * dt)(
    player,
    velocity,
    s.frame,
  );
  return traceOrbit(p, v, frame, remainingSamples(s.lastBurnTick));
}

const d = Math.SQRT1_2;
const areas: { name: string; normal: Vec }[] = [
  { name: "In-track left", normal: [-1, 0, 0] },
  { name: "In-track right", normal: [1, 0, 0] },
  { name: "Radial top", normal: [0, 1, 0] },
  { name: "Radial bottom", normal: [0, -1, 0] },
  { name: "Near left", normal: [-d, 0, -d] },
  { name: "Near right", normal: [d, 0, -d] },
  { name: "Far left", normal: [-d, 0, d] },
  { name: "Far right", normal: [d, 0, d] },
];
const bonusPoints = 25;
const nearPanel = (index: number) => index === 4 || index === 5;
const minCrossTrack = 0.15;
const sunDepth = 0.2;
// A near-side camera must look back across the plane toward the sun.
// Normalize its best physically possible alignment to the same base ceiling.
const nearAlignment =
  Math.sqrt((1 - minCrossTrack ** 2) * (1 - sunDepth ** 2)) -
  minCrossTrack * sunDepth;
const nearQualityCeiling = (1 + Math.sqrt(nearAlignment)) / 2;

// Fitted to the saved photos and live camera readout in IMG_4163.
// The right face was never saved. Its cap is the balance of the 500 points.
const planarCaps = [100, 100, 100, 200] as const;
const fullValueRange = 15;
const edgeOnLimit = 0.02;
function planarExposure(range: number, dir: Vec, sun: Vec) {
  // Partial light can earn reduced credit, but a fully backlit shot is a miss.
  const hasSunlitFace = dir.some(
    (component, axis) =>
      Math.abs(component) > edgeOnLimit && component * sun[axis] > 0,
  );
  if (!hasSunlitFace) return { optimal: false, value: 0 };
  // A 30–60 degree view within any quadrant shows two faces well.
  // This bearing is independent of the chaser–target–sun angle.
  const diagonal = Math.min(Math.abs(dir[0]), Math.abs(dir[1])) >= 0.5 - 1e-12;
  const optimal = range <= 30 && diagonal;
  const proximity = clamp(
    (RULES.maxRange - range) / (RULES.maxRange - fullValueRange),
  );
  return { optimal, value: proximity * (optimal ? 100 : 60) };
}

export function preview(state: State): Preview {
  const range = length(state.pos);
  const dir: Vec = range
    ? [state.pos[0] / range, state.pos[1] / range, state.pos[2] / range]
    : [0, 0, 0];
  const alignment = clamp(dot(dir, state.sun), -1, 1);
  const cats = (180 * Math.acos(alignment)) / Math.PI;
  const planar =
    LEVELS[state.level - 1].dimensions === 2
      ? planarExposure(range, dir, state.sun)
      : null;
  const proximity = clamp(
    (RULES.maxRange - range) / (RULES.maxRange - RULES.hardDeck),
  );
  const spatialValue = planar
    ? 0
    : (Math.sqrt(proximity) + Math.sqrt(clamp(alignment))) * 0.5;
  const canShoot =
    range <= RULES.maxRange &&
    range > RULES.hardDeck &&
    state.shots < RULES.shots;
  const faces = state.scores.map((saved, i): Face => {
    const { name, normal } = areas[i];
    const visible = dot(dir, normal);
    const light = dot(state.sun, normal);
    const baseMax = planar ? planarCaps[i] : 500 / state.scores.length;
    const hard = nearPanel(i);
    let basePoints = 0,
      bonus = 0,
      optimal = false;
    if (planar) {
      if (canShoot && visible > edgeOnLimit) {
        // The preview still shows about a third of the value in poor light.
        const lit = light > 0 && cats <= RULES.optimalAngle;
        const percent = Math.floor(lit ? planar.value : planar.value / 3);
        // The bottom face doubles the whole-number rating, even on retakes.
        basePoints = (percent * baseMax) / 100;
        optimal = planar.optimal && lit;
      }
    } else {
      // Require an actual excursion out of plane to photograph each cross-track panel.
      const sideVisible =
        i < 4 || dir[2] * Math.sign(normal[2]) >= minCrossTrack;
      const eligible =
        canShoot && sideVisible && visible > 0.12 && light > 0.02;
      const q = eligible
        ? spatialValue * clamp(visible / 0.65) * clamp(light / 0.55)
        : 0;
      const normalized = hard ? clamp(q / nearQualityCeiling) : q;
      basePoints = Math.round(normalized * baseMax * 2) / 2;
      if (hard && light >= 0.55 && visible > 0.78 && q > 0.65)
        bonus = bonusPoints;
      optimal = q >= RULES.optimalQuality && cats <= RULES.optimalAngle;
    }
    const points = basePoints + bonus;
    const baseGain = Math.max(0, basePoints - (saved - state.faceBonuses[i]));
    const bonusGain = Math.max(0, bonus - state.faceBonuses[i]);
    return {
      name,
      normal,
      baseMax,
      max: baseMax + (hard ? bonusPoints : 0),
      points,
      baseGain,
      bonusGain,
      gain: baseGain + bonusGain,
      quality: !points ? "red" : optimal ? "green" : "yellow",
    };
  });
  const quality = faces.some((f) => f.quality === "green")
    ? "green"
    : faces.some((f) => f.quality === "yellow")
      ? "yellow"
      : "red";
  return {
    range,
    cats,
    quality,
    gain: faces.reduce((sum, f) => sum + f.gain, 0),
    faces,
  };
}

function finish(s: State, reason: string, allowSuccess: boolean) {
  const success = allowSuccess && s.scores.every((x) => x > 0);
  s.reason = reason;
  s.status = success
    ? s.level === LEVELS.length
      ? "won"
      : "cleared"
    : s.attempt < RULES.attempts
      ? "retry"
      : "over";
  if (s.status === "retry") return;
  const { level, attempt, fuel, score, shots, secondsLeft, difficultyBonus } =
    s;
  s.results.push({
    level,
    attempt,
    fuel,
    score,
    shots,
    secondsLeft,
    success,
    scores: [...s.scores],
    reason,
    difficultyBonus,
  });
  if (s.status === "won" || s.status === "over") {
    const savedFuel = s.results.reduce(
      (sum, r) => sum + (r.success ? r.fuel : 0),
      0,
    );
    s.bonus = Math.round(
      (RULES.maxEfficiency * savedFuel) / (RULES.fuel * LEVELS.length),
    );
    // Preserve half points through the campaign, then publish an integer rank score.
    s.total = Math.round(s.total + s.bonus);
  }
}
export function reset(s: State) {
  if (s.status === "flying") finish(s, "Level reset", false);
}
export function advance(s: State) {
  if (s.status !== "cleared" && s.status !== "retry") return;
  const retry = s.status === "retry";
  const next = createCampaign(s.level + (retry ? 0 : 1));
  next.results = s.results;
  next.total = s.results.reduce((sum, r) => sum + r.score, 0);
  if (retry) next.attempt = s.attempt + 1;
  if (RULES.carryFuel) next.fuel = s.results.at(-1)?.fuel ?? RULES.fuel;
  Object.assign(s, next);
}
function advanceClock(s: State) {
  s.tick++;
  s.secondsLeft = Math.max(0, RULES.timeLimit - s.tick * dt);
  s.sun = sunlight(s.level, s.tick);
}

export function step(s: State, mask: number) {
  if (s.status !== "flying") return;
  // Before launch only the environment evolves. A zero mask means coasting.
  if (mask === Keys.Wait) {
    advanceClock(s);
    if (s.tick >= missionTicks) finish(s, "Time expired", true);
    return;
  }
  // The shutter uses the state the player just saw. Never score the next frame instead.
  if (mask & Keys.Shot) {
    const image = preview(s);
    s.shots++;
    s.scores = image.faces.map((f, i) => s.scores[i] + f.gain);
    s.score = s.scores.reduce(add, 0);
    s.total += image.gain;
    s.faceBonuses = image.faces.map((f, i) => s.faceBonuses[i] + f.bonusGain);
    s.difficultyBonus = s.faceBonuses.reduce(add, 0);
    if (s.shots >= RULES.shots) {
      finish(s, "Exposures used", true);
      return;
    }
  }
  const beforeBurn = s.pos;
  const burns = mask & (s.level > 2 ? 63 : 15);
  if (burns) {
    const firing = (key: number) => Number((burns & key) !== 0);
    let count = 0;
    for (let i = burns; i; i &= i - 1) count++;
    // Prorate the impulse if the remaining fuel only covers part of this tick.
    const duration = Math.min(1 / HZ, s.fuel / (count * RULES.fuelPerSecond));
    const delta = RULES.thrustPerSecond * duration;
    s.fuel = Math.max(
      0,
      Math.round((s.fuel - count * RULES.fuelPerSecond * duration) * 1e6) / 1e6,
    );
    // Integrate signed drift, not a horizontal position offset. Opposite
    // thrust unwinds the existing drift before opening the other way.
    const lateral =
      (RULES.lateralAcceleration / TIME_SCALE) *
      duration *
      (firing(Keys.Left) - firing(Keys.Right));
    const resize = firing(Keys.Up) - firing(Keys.Down);
    const depth = (delta / 1000) * (firing(Keys.Q) - firing(Keys.E));
    // Limit outward travel far from the map so a long hold stays recoverable.
    const rate =
      RULES.resizeRate * (resize > 0 ? 120 / Math.max(120, length(s.pos)) : 1);
    const factor = Math.exp(resize * duration * rate);
    if (lateral || resize || depth) {
      s.lastBurnTick = s.tick + 1;
      if (resize)
        s.pos = [s.pos[0] * factor, s.pos[1] * factor, s.pos[2] * factor];
      s.frame = {
        x: s.frame.x * factor,
        y: s.frame.y * factor,
        drift: s.frame.drift * factor + lateral,
      };
      s.vel = [
        s.vel[0] * factor + lateral,
        s.vel[1] * factor,
        s.vel[2] * factor + depth,
      ];
    }
  }
  const [p, v, frame] = coast(s.pos, s.vel, s.frame);
  let range = closestRange(s.pos, s.vel, p, v, s.frame);
  s.frame = frame;
  // Sweep the control adjustment as well as the subsequent coast.
  if (beforeBurn !== s.pos) {
    const delta: Vec = [
      s.pos[0] - beforeBurn[0],
      s.pos[1] - beforeBurn[1],
      s.pos[2] - beforeBurn[2],
    ];
    const squared = dot(delta, delta);
    if (squared > 0) {
      const t = clamp(-dot(beforeBurn, delta) / squared);
      range = Math.min(
        range,
        Math.hypot(
          beforeBurn[0] + t * delta[0],
          beforeBurn[1] + t * delta[1],
          beforeBurn[2] + t * delta[2],
        ),
      );
    }
  }
  s.pos = p;
  s.vel = v;
  advanceClock(s);
  if (
    !s.evasionTick &&
    LEVELS[s.level - 1].evasion &&
    range <= RULES.evasionRange
  ) {
    s.evasionTick = s.tick;
    const impulse = targetImpulse(s.level);
    for (let axis = 0; axis < 3; axis++) v[axis] -= impulse[axis];
  }
  if (range <= RULES.hardDeck) finish(s, "Hard deck breached", false);
  else if (s.fuel <= 0) finish(s, "Fuel exhausted", true);
  else if (s.tick >= missionTicks) finish(s, "Time expired", true);
}

/** Record commands by tick, with run-length encoding for identical flight inputs. */
export function record(events: Replay, mask: number) {
  const last = events.at(-1);
  if (last && (mask < Keys.Advance || mask === Keys.Wait) && last[0] === mask)
    last[1]++;
  else events.push([mask, 1]);
}

/** Recompute the complete run from inputs alone. Paused time is never a flight tick. */
export function verifyReplay(events: unknown): State {
  const maxTicks = missionTicks * LEVELS.length * RULES.attempts;
  if (!Array.isArray(events) || events.length > maxTicks + 24)
    throw new Error("Invalid replay length");
  const s = createCampaign();
  let ticks = 0;
  for (const item of events) {
    if (!Array.isArray(item) || item.length !== 2)
      throw new Error("Invalid replay event");
    const [mask, n] = item;
    if (
      !Number.isSafeInteger(mask) ||
      !Number.isSafeInteger(n) ||
      mask < 0 ||
      n < 1
    )
      throw new Error("Invalid input");
    if (
      mask === Keys.Advance &&
      n === 1 &&
      (s.status === "cleared" || s.status === "retry")
    ) {
      advance(s);
    } else if (mask === Keys.Reset && n === 1 && s.status === "flying") {
      reset(s);
    } else {
      ticks += n;
      // A single compressed wait is legal only at the beginning of an attempt.
      const initialWait = mask === Keys.Wait && s.tick === 0;
      if ((!initialWait && mask >= Keys.Advance) || ticks > maxTicks)
        throw new Error("Invalid replay command");
      for (let i = 0; i < n; i++) {
        if (s.status !== "flying") throw new Error("Unexpected flight input");
        step(s, mask);
      }
    }
  }
  if (s.status !== "over" && s.status !== "won")
    throw new Error("Incomplete replay");
  return s;
}
