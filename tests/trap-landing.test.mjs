/** TRP-255, TRP-256, TRP-267: the places tried for a creature sent to an arrival — a square or a zone, its size, the three grids. */
import { describe, it, expect } from "vitest";
import { arrivalPlaces } from "../module/scripts/core/trap-landing.mjs";

const S = 100, sq = v => Math.round(v / S) * S;
const point = (x, y) => ({ x, y, width: 0, height: 0 });
/** A creature of so many squares on a square grid. */
const square = (n=1) => [{ width: n * S, height: n * S }, { step: { x: S, y: S }, reach: 6 * S, size: S, snap: p => ({ x: sq(p.x), y: sq(p.y) }), center: p => ({ x: p.x + (n * S / 2), y: p.y + (n * S / 2) }) }];
/** Hexes in rows, half a hex apart: 100 wide, 87 between two rows. */
const hex = () => {
  const snap = p => { const j = Math.round(p.y / 87), off = (Math.abs(j) % 2) * 50; return { x: (Math.round((p.x - off) / S) * S) + off, y: j * 87 }; };
  return [{ width: S, height: 115 }, { step: { x: 50, y: 43.5 }, reach: 6 * S, size: S, snap, center: p => ({ x: p.x + 50, y: p.y + 57.5 }) }];
};
const free = () => [{ width: S, height: S }, { step: { x: S, y: S }, reach: 6 * S, size: S, snap: p => p, center: p => ({ x: p.x + 50, y: p.y + 50 }) }];
const places = (area, [size, grid], random=() => 0.5) => arrivalPlaces(area, size, grid, random);
const at = ({ x, y }) => `${x},${y}`;

describe("one square chosen", () => {
  const list = places(point(450, 450), square());
  it("the first takes it, the others the nearest around, every place once", () => {
    expect(list[0]).toEqual({ x: 400, y: 400, aside: false });
    expect(list.slice(1, 5).map(at).sort()).toEqual(["300,400", "400,300", "400,500", "500,400"]);
    expect(list.slice(1).every(p => p.aside)).toBe(true);
    expect(new Set(list.map(at)).size).toBe(list.length);
  });
  it("no further than 30 feet", () => {
    const far = p => Math.hypot(p.x - 400, p.y - 400);
    expect(Math.max(...list.map(far))).toBe(600);
    expect(list.map(at)).toContain("1000,400");
  });
  it("a Large creature covers it, whichever of its squares is on it", () => {
    const large = places(point(450, 450), square(2));
    expect(large.slice(0, 4).map(at).sort()).toEqual(["300,300", "300,400", "400,300", "400,400"]);
    expect(large.filter(p => !p.aside)).toHaveLength(4);
  });
});

describe("a zone drawn", () => {
  const zone = { x: 400, y: 400, width: 300, height: 200 };
  it("its squares first, drawn at random, then the nearest around", () => {
    const list = places(zone, square(), Math.random), inside = ["400,400", "400,500", "500,400", "500,500", "600,400", "600,500"];
    expect(list.slice(0, 6).map(at).sort()).toEqual(inside);
    expect(list.slice(0, 6).every(p => !p.aside) && list.slice(6).every(p => p.aside)).toBe(true);
    const firsts = new Set(Array.from({ length: 200 }, () => at(places(zone, square(), Math.random)[0])));
    expect(firsts.size).toBe(6);
  });
  it("a Large creature whole inside it before astride", () => {
    const list = places(zone, square(2), Math.random);
    expect(list.slice(0, 2).map(at).sort()).toEqual(["400,400", "500,400"]);
    expect(list[2].aside).toBe(false);
  });
});

describe("the other grids (TRP-267)", () => {
  it("hexes: the one chosen, then its six neighbours", () => {
    const list = places(point(450, 405.5), hex());   // the hex of the fifth row, 400 px in
    expect(list[0]).toMatchObject({ x: 400, y: 348, aside: false });
    expect(list.slice(1, 7).map(at).sort()).toEqual(["300,348", "350,261", "350,435", "450,261", "450,435", "500,348"]);
  });
  it("no grid: on the point, then steps of one grid size", () => {
    const list = places(point(433, 417), free());
    expect(list[0]).toEqual({ x: 383, y: 367, aside: false });
    expect(list.slice(1, 5).map(at).sort()).toEqual(["283,367", "383,267", "383,467", "483,367"]);
  });
});
