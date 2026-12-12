import { Keys, record, type Replay } from "./index.ts";

/** Recorded inputs only. No fabricated positions, scores or other game state. */
const missions = [
  {
    captures: [960, 1576],
    burns: [
      [145, 40, 1],
      [185, 40, 2],
      [225, 40, 10],
      [265, 40, 1],
      [305, 80, 2],
      [505, 40, 2],
      [625, 80, 2],
      [905, 40, 2],
      [985, 440, 1],
    ],
  },
  {
    captures: [1448, 2056, 2168, 2184],
    burns: [
      [117, 40, 5],
      [157, 80, 2],
      [277, 40, 5],
      [317, 40, 2],
      [357, 80, 1],
      [477, 40, 2],
      [517, 40, 6],
      [557, 160, 2],
      [717, 40, 10],
      [757, 40, 1],
      [797, 200, 2],
      [1037, 80, 1],
      [1197, 240, 1],
      [1517, 360, 1],
      [1877, 40, 9],
      [1917, 40, 2],
      [1997, 200, 2],
    ],
  },
  {
    captures: [872, 896, 1488, 1496, 1536, 2048, 2064],
    burns: [
      [17, 40, 34],
      [57, 40, 2],
      [97, 40, 32],
      [137, 40, 1],
      [177, 40, 8],
      [217, 40, 1],
      [257, 40, 34],
      [297, 40, 2],
      [417, 40, 32],
      [497, 80, 2],
      [577, 40, 16],
      [737, 40, 2],
      [817, 40, 1],
      [857, 40, 25],
      [897, 40, 2],
      [1017, 240, 1],
      [1297, 80, 2],
      [1457, 40, 1],
      [1497, 40, 4],
      [1537, 40, 2],
      [1577, 40, 18],
      [1657, 40, 1],
      [1737, 40, 2],
      [1777, 40, 10],
      [1857, 40, 2],
      [1897, 40, 18],
      [1937, 40, 2],
      [2017, 80, 1],
    ],
  },
  {
    captures: [1096, 1224, 1232, 1264, 1360, 1888, 1928, 1936],
    burns: [
      [19, 40, 2],
      [59, 40, 6],
      [99, 40, 2],
      [139, 160, 1],
      [379, 40, 2],
      [459, 40, 32],
      [499, 40, 2],
      [539, 40, 34],
      [579, 40, 2],
      [659, 40, 2],
      [699, 40, 10],
      [739, 40, 5],
      [779, 40, 2],
      [819, 40, 34],
      [859, 40, 2],
      [899, 120, 1],
      [1059, 40, 16],
      [1099, 40, 1],
      [1139, 40, 16],
      [1179, 40, 1],
      [1219, 40, 17],
      [1259, 560, 1],
      [1819, 120, 2],
    ],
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
