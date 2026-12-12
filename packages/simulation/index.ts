/**
 * Shared deterministic game rules. Distances in km, velocities in km/s,
 * fuel in m/s. X is along track (right), Y radial (up), Z cross-track (away).
 * The server and renderer never have separate definitions of a valid exposure.
 */
export type Vec = [number, number, number];
export const RULES_VERSION = "orbit-3";
export const HZ = 60;
export const TIME_SCALE = 250;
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
  period: 7200,
  thrustPerSecond: 18,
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
  max: number;
  /** Value of this exposure, independent of saved best. */
  points: number;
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
export interface State {
  level: number;
  attempt: number;
  tick: number;
  status: "flying" | "retry" | "cleared" | "over" | "won";
  reason: string;
  pos: Vec;
  vel: Vec;
  hasManeuvered: boolean;
  sun: Vec;
  fuel: number;
  secondsLeft: number;
  shots: number;
  evaded: boolean;
  scores: number[];
  score: number;
  difficultyBonus: number;
  total: number;
  bonus: number;
  results: Result[];
}
export type Replay = [mask: number, ticks: number][];

const dt = TIME_SCALE / HZ;
const omega = (2 * Math.PI) / RULES.period;
const missionTicks = (RULES.timeLimit * HZ) / TIME_SCALE;
const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec) => Math.sqrt(dot(a, a));
const add = (a: number, b: number) => a + b;
const sunPhases = [0.22, -0.75, -0.1, 0.51];
function sunlight(level: number, tick: number): Vec {
  const phase = sunPhases[level - 1] + tick * dt * omega;
  const z = level > 2 ? 0.2 : 0;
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
    pos: [106, 6, 0],
    vel: [-0.0078, 0.0115, 0],
    hasManeuvered: false,
    sun: sunlight(level, 0),
    fuel: RULES.fuel,
    secondsLeft: RULES.timeLimit,
    shots: 0,
    evaded: false,
    scores: Array(mission.faces).fill(0),
    score: 0,
    difficultyBonus: 0,
    total: 0,
    bonus: 0,
    results: [],
  };
}

/** Exact HCW coast propagator. Build the change-of-state coefficients only once per time interval. */
function propagator(seconds: number) {
  const a = omega * seconds,
    c = Math.cos(a),
    s = Math.sin(a),
    d = 1 - c;
  return (p: Vec, v: Vec): [Vec, Vec] => {
    const [x, y, z] = p,
      [vx, vy, vz] = v;
    return [
      [
        x + 6 * (s - a) * y + ((4 * s - 3 * a) * vx - 2 * d * vy) / omega,
        (1 + 3 * d) * y + (s * vy + 2 * d * vx) / omega,
        c * z + (s * vz) / omega,
      ],
      [
        -6 * omega * d * y - 2 * s * vy + (4 * c - 3) * vx,
        3 * omega * s * y + c * vy + 2 * s * vx,
        -omega * s * z + c * vz,
      ],
    ];
  };
}
const coast = propagator(dt);
const future = propagator(RULES.period / 128);
/** Zero-thrust forecast, deliberately excluding an unannounced target maneuver. */
export function predict(state: State): Vec[] {
  if (!state.hasManeuvered) return [];
  let p = state.pos,
    v = state.vel;
  const path = [p];
  for (let i = 0; i < 256; i++) {
    const next = future(p, v);
    p = next[0];
    v = next[1];
    path.push(p);
  }
  return path;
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
const allocations = [
  [100, 100, 100, 200],
  [70, 70, 70, 70, 55, 55, 55, 55],
];

export function preview(state: State): Preview {
  const range = length(state.pos);
  const dir: Vec = range
    ? [state.pos[0] / range, state.pos[1] / range, state.pos[2] / range]
    : [0, 0, 0];
  const alignment = clamp(dot(dir, state.sun), -1, 1);
  const cats = (180 * Math.acos(alignment)) / Math.PI;
  const proximity = clamp(
    (RULES.maxRange - range) / (RULES.maxRange - RULES.hardDeck),
  );
  const value = (Math.sqrt(proximity) + Math.sqrt(clamp(alignment))) * 0.5;
  const canShoot =
    range <= RULES.maxRange &&
    range > RULES.hardDeck &&
    state.shots < RULES.shots;
  const allocation = allocations[state.level > 2 ? 1 : 0];
  const faces = allocation.map((base, i): Face => {
    const { name, normal } = areas[i];
    const visible = dot(dir, normal);
    const light = dot(state.sun, normal);
    // Require an actual excursion out of plane to photograph each cross-track panel.
    const sideVisible = i < 4 || dir[2] * Math.sign(normal[2]) >= 0.15;
    const eligible = canShoot && sideVisible && visible > 0.12 && light > 0.02;
    const q = eligible
      ? value * clamp(visible / 0.65) * clamp(light / 0.55)
      : 0;
    // A glint on each of the two distant panels is visible only briefly per orbit.
    const hard = i >= 6;
    const glint = hard && light > 0.79 && visible > 0.78 && q > 0.65;
    const points = Math.round(q * base) + (glint ? 25 : 0);
    const quality: Quality = !points
      ? "red"
      : q >= RULES.optimalQuality && cats <= RULES.optimalAngle
        ? "green"
        : "yellow";
    return {
      name,
      normal,
      max: base + (hard ? 25 : 0),
      points,
      gain: Math.max(0, points - state.scores[i]),
      quality,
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
    s.total += s.bonus;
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
    s.difficultyBonus = s.scores
      .slice(6)
      .reduce((sum, v) => sum + (v > 55 ? 25 : 0), 0);
    if (s.shots >= RULES.shots) {
      finish(s, "Exposures used", true);
      return;
    }
  }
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
    const previous = s.vel;
    // Apply prograde/retrograde thrust along the current velocity, including
    // cross-track motion. A braking pulse cannot reverse the craft.
    const impulse = delta / 1000;
    const speed = length(previous);
    const change = impulse * (firing(Keys.Up) - firing(Keys.Down));
    const scale = speed > 0 ? Math.max(0, 1 + change / speed) : 1;
    s.vel = [
      previous[0] * scale + impulse * (firing(Keys.Left) - firing(Keys.Right)),
      previous[1] * scale,
      previous[2] * scale + impulse * (firing(Keys.Q) - firing(Keys.E)),
    ];
    // Opposing thrusters can burn fuel without changing the orbit.
    s.hasManeuvered ||= s.vel.some((v, axis) => v !== previous[axis]);
  }
  const [p, v] = coast(s.pos, s.vel);
  s.pos = p;
  s.vel = v;
  advanceClock(s);
  const range = length(p);
  if (!s.evaded && LEVELS[s.level - 1].evasion && range <= RULES.evasionRange) {
    s.evaded = true;
    v[0] += 0.005;
    v[1] += 0.012;
    if (s.level === 4) v[2] -= 0.01;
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
