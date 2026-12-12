import { Keys, record, type Replay } from "./index.ts";

/** Recorded inputs only. No fabricated positions, scores or other game state. */
const missions = [
  {
    burns: [
      [962, 23, 8],
      [2018, 8, 4],
      [2575, 21, 1],
      [2580, 5, 8],
      [2618, 13, 1],
      [2641, 9, 8],
      [2688, 1, 4],
      [2714, 23, 8],
    ],
    captures: [1920, 1998, 2724, 2736],
  },
  {
    burns: [
      [745, 22, 2],
      [1539, 1, 1],
      [2173, 13, 2],
      [2206, 1, 2],
      [2264, 41, 4],
      [2374, 6, 8],
      [2397, 30, 1],
    ],
    captures: [1632, 1716, 2478, 2532],
  },
  {
    burns: [
      [1677, 33, 32],
      [1768, 26, 32],
      [1789, 11, 4],
      [2475, 16, 32],
      [3526, 46, 16],
    ],
    captures: [2574, 2706, 2712, 3390, 3684, 4830, 4944, 5172],
  },
  {
    burns: [
      [438, 14, 4],
      [628, 2, 2],
      [862, 3, 32],
      [954, 1, 6],
      [1558, 23, 16],
      [1616, 9, 8],
      [2171, 50, 2],
      [2265, 43, 8],
      [2548, 55, 16],
      [2565, 17, 1],
    ],
    captures: [1470, 1524, 1584, 2286, 2346, 2358, 2508, 2682],
  },
];
export function winningReplay(): Replay {
  const events: Replay = [];
  for (const { burns, captures } of missions) {
    if (events.length) record(events, Keys.Advance);
    const shots = captures.slice();
    for (let tick = shots.at(-1)! - 12; shots.length < 10; tick -= 12)
      if (!shots.includes(tick)) shots.splice(-1, 0, tick);
    for (let tick = 0; tick <= shots.at(-1)!; tick++) {
      let mask = shots.includes(tick) ? Keys.Shot : 0;
      for (const [start, n, action] of burns)
        if (tick >= start && tick < start + n) mask |= action;
      record(events, mask);
    }
  }
  return events;
}
