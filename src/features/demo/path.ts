// The landing page demo: a scripted route in a 350 x 250 drawing. No location is ever read.
export type Point = { x: number; y: number };

export const ROUTE: Point[] = [
  { x: 28, y: 186 },
  { x: 78, y: 178 },
  { x: 92, y: 132 },
  { x: 130, y: 118 },
  { x: 176, y: 76 },
  { x: 244, y: 62 },
  { x: 296, y: 44 },
  { x: 326, y: 34 },
];

const lengths = ROUTE.slice(1).map((p, i) => Math.hypot(p.x - ROUTE[i]!.x, p.y - ROUTE[i]!.y));
const total = lengths.reduce((sum, l) => sum + l, 0);

/** Point at a fraction of the route; wraps, so any number is valid. */
export function pointAt(progress: number): Point {
  let remaining = (((progress % 1) + 1) % 1) * total;
  for (const [i, length] of lengths.entries()) {
    if (remaining <= length) {
      const a = ROUTE[i]!;
      const b = ROUTE[i + 1]!;
      const f = remaining / length;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    remaining -= length;
  }
  return ROUTE[ROUTE.length - 1]!;
}

const RIDERS = [
  { initial: 'R', offset: 0.86, weak: false },
  { initial: 'M', offset: 0.64, weak: false },
  { initial: 'S', offset: 0.42, weak: false },
  { initial: 'A', offset: 0.14, weak: true },
];

export const riderPositions = (progress: number) =>
  RIDERS.map(({ initial, offset, weak }) => ({ initial, weak, ...pointAt(progress + offset) }));
