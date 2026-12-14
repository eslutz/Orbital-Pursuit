import { Keys, record, type Replay } from "./index.ts";

/** Recorded inputs only. No fabricated positions, scores or other game state. */
const missions = [
  {
    captures: [1352, 2464, 3376],
    burns: [
      [7, 88, 2],
      [506, 1, 8],
      [1081, 2, 1],
      [1437, 100, 1],
      [1661, 4, 8],
    ],
  },
  {
    captures: [1840, 1904, 2000],
    burns: [
      [332, 61, 4],
      [376, 35, 4],
      [1110, 78, 2],
      [1268, 81, 4],
      [1675, 101, 4],
    ],
  },
  {
    captures: [2704, 2832, 2936, 3384, 3480, 3552],
    burns: [
      [232, 99, 2],
      [318, 40, 16],
      [398, 39, 32],
      [491, 22, 1],
      [697, 162, 8],
      [728, 51, 1],
      [1077, 1, 16],
      [1186, 114, 8],
      [1408, 34, 16],
    ],
  },
  {
    captures: [2488, 2568, 2608, 2632, 3192, 3216, 3224, 3264],
    burns: [
      [1, 22, 16],
      [7, 138, 16],
      [419, 37, 32],
      [721, 36, 8],
      [763, 116, 8],
      [883, 94, 8],
      [992, 33, 2],
      [1360, 11, 2],
      [1770, 66, 32],
    ],
  },
];
export function winningReplay(finishEarly = false): Replay {
  const events: Replay = [];
  for (const { burns, captures } of missions) {
    if (events.length) record(events, Keys.Advance);
    const shots = captures.slice();
    for (
      let tick = shots.at(-1)! - 12;
      !finishEarly && shots.length < 10;
      tick -= 12
    )
      if (!shots.includes(tick)) shots.splice(-1, 0, tick);
    for (let tick = 0; tick <= shots.at(-1)!; tick++) {
      let mask = shots.includes(tick) ? Keys.Shot : 0;
      for (const [start, n, action] of burns)
        if (tick >= start && tick < start + n) mask |= action;
      record(events, mask);
    }
    if (finishEarly) record(events, Keys.Finish);
  }
  return events;
}
