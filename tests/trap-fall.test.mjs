/** TRP-248 to TRP-252: how far a creature falls or rises, and the nearest place where it fits, on the three grids. */
import { describe, it, expect } from "vitest";
import { planHeight } from "../module/scripts/core/trap-fall.mjs";
import { landingPlace, placesAround } from "../module/scripts/core/trap-landing.mjs";
import { feetToSceneUnits, sceneUnitsToFeet } from "../module/scripts/core/units.mjs";

const plan = (dir, to, over={}) => planHeight({ move: { dir, to }, by: null, elevation: 20, ground: 20, height: 5, floors: [0, 20, 40], goal: null, flies: false, ...over });

describe("a fall", () => {
  it("a distance: it stops at the floor on the way, for the real distance; else in a pit", () => {
    expect(plan("down", "feet", { by: 50 })).toMatchObject({ way: "fall", elevation: 0, distance: 20, floor: true });
    expect(plan("down", "feet", { by: 10 })).toMatchObject({ way: "fall", elevation: 10, distance: 10, floor: false });
    expect(plan("down", "feet", { by: 20, elevation: 0, ground: 0, floors: [0] })).toMatchObject({ elevation: -20, distance: 20 });
    expect(plan("down", "feet", { by: 20, elevation: -20, ground: 0, floors: [0] })).toMatchObject({ elevation: -40, distance: 20 });
  });
  it("the level below; none; a given level, lower or not", () => {
    expect(plan("down", "below", { elevation: 40, ground: 40 })).toMatchObject({ elevation: 20, distance: 20 });
    expect(plan("down", "below", { elevation: 0, ground: 0 })).toEqual({ way: "stay", why: "noBelow" });
    expect(plan("down", "level", { elevation: 40, ground: 40, goal: 0 })).toMatchObject({ elevation: 0, distance: 40 });
    expect(plan("down", "level", { goal: 20 })).toEqual({ way: "stay", why: "notLower" });
  });
  it("a creature in the air that does not fly falls from where it is", () => expect(plan("down", "below", { elevation: 30 })).toMatchObject({ elevation: 0, distance: 30 }));
  it("one that flies stays", () => expect(plan("down", "feet", { by: 50, flies: true })).toEqual({ way: "stay", why: "flies" }));
});

describe("a rise", () => {
  it("to a level: set on its floor, nothing to fall from; a flying creature too", () => {
    for ( const flies of [false, true] ) expect(plan("up", "above", { goal: 40, flies })).toMatchObject({ way: "lift", elevation: 40, floor: true });
    expect([plan("up", "above"), plan("up", "level", { goal: 20 })]).toEqual([{ way: "stay", why: "noAbove" }, { way: "stay", why: "notHigher" }]);
  });
  it("of a distance: up and back at once, under the ceiling; a flying creature stays up there", () => {
    expect(plan("up", "feet", { by: 10 })).toMatchObject({ way: "throw", top: 30, elevation: 20, distance: 10 });
    expect(plan("up", "feet", { by: 50 })).toMatchObject({ top: 35, distance: 15 });
    expect(plan("up", "feet", { by: 10, flies: true })).toMatchObject({ way: "rise", elevation: 30 });
    expect(plan("up", "feet", { by: 10, height: 20 })).toEqual({ way: "stay", why: "ceiling" });
  });
});

describe("the nearest place", () => {
  const square = { step: { x: 100, y: 100 }, reach: 600, snap: p => p };
  // Pointy hexes, 100 wide: rows 86.6 apart, every other one shifted.
  const hex = { step: { x: 50, y: 43.3 }, reach: 600, snap: ({ x, y }) => { const row = Math.round(y / 86.6), shift = (row % 2) ? 50 : 0; return { x: (Math.round((x - shift) / 100) * 100) + shift, y: row * 86.6 }; } };
  const gridless = { step: { x: 100, y: 100 }, reach: 600, snap: p => p };
  it("its own when it is free", () => expect(landingPlace({ x: 500, y: 500 }, square, () => true)).toEqual({ x: 500, y: 500, aside: false }));
  it("else the nearest one, up to the reach", () => {
    expect(landingPlace({ x: 500, y: 500 }, square, (p, own) => !own)).toMatchObject({ x: 500, y: 400, aside: true });
    expect(landingPlace({ x: 500, y: 500 }, square, p => p.x >= 1100)).toMatchObject({ x: 1100, y: 500 });
    expect(landingPlace({ x: 500, y: 500 }, square, p => p.x >= 1200)).toBeNull();
  });
  it("hexes: the six around first, each once; no grid: one grid size away, from any point", () => {
    const around = placesAround({ x: 1000, y: 866 }, hex), near = around.filter(p => p.far < 110);
    expect(near).toHaveLength(6);
    expect(new Set(around.map(p => `${p.x},${p.y}`)).size).toBe(around.length);
    expect(placesAround({ x: 533, y: 517 }, gridless)[0]).toMatchObject({ x: 533, y: 417 });
  });
});

it("a distance typed in metres comes back as it was", () => {
  for ( const metres of [1.5, 2, 6, 7.25] ) expect(Math.round(feetToSceneUnits(sceneUnitsToFeet(metres, "m"), "m") * 100) / 100).toBe(metres);
  expect(sceneUnitsToFeet(20, "ft")).toBe(20);
});
