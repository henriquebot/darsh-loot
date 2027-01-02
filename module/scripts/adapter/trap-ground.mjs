/**
 * TRP-248 to TRP-252: the floors and the levels of a scene, and the free places on them. The Core finds the ground in the same way for its
 * own falls (its adapter/movement/altitude.mjs, not in its public API):
 * - a floor is a Surface that stops movement (`Scene#getSurfaces({ type: "move" })`), at a level when its height is in that level's slice;
 * - a scene with no such surface has the base of each of its levels as floors; with some, only the lowest levels, up to the scene's first
 *   one, have their base: higher up, outside any surface, there is nothing underfoot.
 */
import { MODULE_ID } from "../shared.mjs";
import { isTrapToken } from "./trapped.mjs";
import { engineObjectToken } from "./engine.mjs";
import { landingPlace } from "../core/trap-landing.mjs";
import { feetToSceneUnits } from "../core/units.mjs";

const NEAR = 1e-6;
/** TRP-252: how far a free place is looked for, in feet. */
export const REACH = 30;

const bottomOf = level => level.elevation.bottom ?? -Infinity;
export const topOf = level => level.elevation.top ?? Infinity;
const holds = (level, z) => (z >= bottomOf(level) - NEAR) && (z < topOf(level) - NEAR);

/** The levels of a scene, the lowest first: `{ id, name, base }`. */
export const levelsOf = scene => [...(scene?.levels ?? [])].map(l => ({ id: l.id, name: l.name, base: l.elevation.base })).sort((a, b) => a.base - b.base);

const covering = (scene, point, level) => (scene.getSurfaces({ type: "move", ...(level ? { level: level.id } : {}) }))
  .filter(s => Number.isFinite(s.elevation) && s.region.polygonTree.testPoint(point)).map(s => s.elevation);

/** The floor of this level at this point, or null: nothing underfoot there. */
export function floorOn(scene, level, point) {
  const own = covering(scene, point, level).filter(z => holds(level, z));
  if ( own.length ) return Math.max(...own);
  const { base } = level.elevation;
  return (!scene.getSurfaces({ type: "move" }).length || (base <= scene.initialLevel.elevation.base + NEAR)) ? base : null;
}

/** A creature down a trap's pit: the key of the mark on its token, and on the effect that holds it there (adapter/trap-pit.mjs). */
export const IN_PIT = "inPit";

/** Every floor above or below this point. */
export function floorsAt(scene, point) {
  const floors = [...scene.levels].map(level => floorOn(scene, level, point)).filter(z => z !== null);
  return [...new Set([...covering(scene, point), ...floors])].sort((a, b) => a - b);
}

/** The floor under a creature of this level at this point. */
export function groundAt(scene, level, point) {
  const own = floorOn(scene, level, point), under = floorsAt(scene, point).filter(z => z < bottomOf(level));
  return own ?? (under.length ? Math.max(...under) : level.elevation.base);
}

/** The level of a height: the one that holds it; the current one when it does, or when none or several do. */
export function levelAt(scene, elevation, current) {
  if ( holds(current, elevation) ) return current;
  const homes = [...scene.levels].filter(level => holds(level, elevation));
  return (homes.length === 1) ? homes[0] : current;
}

/** Can it keep itself in the air, or does it never fall (TRP-250)? dnd5e's own test for « Falling » (documents/token.mjs `_isFalling`), which is internal. */
export function staysAloft(token) {
  const { actor } = token, { hover, speeds } = actor?.system.attributes?.movement ?? {};
  // Held at the bottom of a pit by us (adapter/trap-pit.mjs): another trap may make it fall further.
  const held = actor?.effects.some(e => e.getFlag(MODULE_ID, IN_PIT));
  if ( !actor || (actor.system.traits?.ci?.value?.has("falling") && !held) || hover ) return true;
  return (speeds?.fly > 0) && !actor.statuses.has("prone") && !actor.statuses.has("incapacitated");
}

/** A creature's own height, in the scene's unit. */
export const heightOf = token => (token._source.depth ?? 1) * token.parent.grid.distance;

/* -------------------------------------------- */
/*  A free place                                */
/* -------------------------------------------- */

/** The walls are those of the level given, whatever scene this GM views (Foundry 14.371, `PointSourcePolygon#scene`). */
export const wallBetween = (a, b, level, elevation) => CONFIG.Canvas.polygonBackends.move.testCollision({ ...a, elevation }, { ...b, elevation }, { type: "move", mode: "any", level });

/** The squares (or hexes) covered there, as text. */
const cells = (token, place) => token.getOccupiedGridSpaceOffsets(place).map(o => `${o.i},${o.j}`);

/** Without a grid: its box, a little smaller, so that two creatures side by side do not touch. */
function box(token, { x, y }) {
  const { width, height } = token.getSize(), inset = 0.05 * Math.min(width, height);
  return { left: x + inset, top: y + inset, right: x + width - inset, bottom: y + height - inset };
}
const overlap = (a, b) => (a.left < b.right) && (b.left < a.right) && (a.top < b.bottom) && (b.top < a.bottom);

/** The distance, in pixels of this scene, within which a free place is looked for. */
export const reachOf = scene => (feetToSceneUnits(REACH, scene.grid.units) / scene.grid.distance) * scene.grid.size;

/** The step that misses no place of this grid: one square, half a hex, one grid size. */
export const stepOf = grid => (grid.isHexagonal ? { x: grid.sizeX / 2, y: grid.sizeY / 2 } : { x: grid.sizeX, y: grid.sizeY });

/** Is the creature whole there: inside the scene, no wall across it? */
export function whole(token, place, level) {
  const { sceneX, sceneY, sceneWidth, sceneHeight } = token.parent.dimensions, { width, height } = token.getSize();
  if ( (place.x < sceneX - 1) || (place.y < sceneY - 1) || (place.x + width > sceneX + sceneWidth + 1) || (place.y + height > sceneY + sceneHeight + 1) ) return false;
  return !crossed(box(token, place), level, place.elevation);
}

/** Does a wall cross this box? Corner to corner: one that passes exactly through its middle is not seen by a ray that starts there. */
export const crossed = ({ left, top, right, bottom }, level, elevation) => wallBetween({ x: left, y: top }, { x: right, y: bottom }, level, elevation)
  || wallBetween({ x: right, y: top }, { x: left, y: bottom }, level, elevation);

/** Who stands at this height of this level: creatures only; a trap token, a Core object or loot takes no place. */
const standing = (token, { level, elevation }, leaving) => token.parent.tokens.filter(t => (t !== token) && !leaving.has(t) && !isTrapToken(t) && !engineObjectToken(t)
  && (t._source.level === level.id) && (t._source.elevation < elevation + heightOf(token) - NEAR) && (elevation < t._source.elevation + heightOf(t) - NEAR));

/**
 * Is a place free of creatures, at this height of this level?
 * @param {TokenDocument} token
 * @param {{ level: Level, elevation: number }} at
 * @param {{ leaving: Set<TokenDocument>, taken: object[] }} others   `freePlace`
 * @returns {(place: object) => boolean}
 */
export function roomFor(token, { level, elevation }, { leaving, taken }) {
  const { grid } = token.parent;
  const busy = [...standing(token, { level, elevation }, leaving).map(t => ({ token: t, place: { x: t._source.x, y: t._source.y, elevation: t._source.elevation, level: level.id } })),
    ...taken.filter(t => (t.place.level === level.id) && (Math.abs(t.place.elevation - elevation) < heightOf(token) - NEAR))];
  const squares = new Set(busy.flatMap(({ token: t, place }) => (grid.isGridless ? [] : cells(t, place))));
  return p => (grid.isGridless ? !busy.some(({ token: t, place }) => overlap(box(token, p), box(t, place))) : !cells(token, p).some(c => squares.has(c)));
}

/**
 * The nearest free place of a creature at this height of this level.
 * @param {TokenDocument} token
 * @param {{ level: Level, elevation: number, floor: boolean }} at   `floor`: it must have that floor underfoot
 * @param {{ leaving?: Set<TokenDocument>, taken?: { token: TokenDocument, place: object }[] }} others   those who go, and where others were just sent
 * @returns {{ x: number, y: number, aside: boolean }|null}   null: nowhere within 30 ft
 */
export function freePlace(token, { level, elevation, floor }, { leaving=new Set(), taken=[] }={}) {
  const scene = token.parent, { grid } = scene, start = { x: token._source.x, y: token._source.y };
  const placed = p => ({ x: p.x, y: p.y, elevation, level: level.id });
  const free = roomFor(token, { level, elevation }, { leaving, taken }), own = token.getCenterPoint(placed(start)), standsThere = whole(token, placed(start), level);
  const fits = (p, here) => {
    const place = placed(p), center = token.getCenterPoint(place);
    if ( !(here ? standsThere : whole(token, place, level)) || !free(place) ) return false;
    if ( floor && !(Math.abs((floorOn(scene, level, center) ?? Infinity) - elevation) < NEAR) ) return false;
    return here || !standsThere || !wallBetween(own, center, level, elevation);   // not behind a wall
  };
  return landingPlace(start, { step: stepOf(grid), reach: reachOf(scene), snap: p => token.getSnappedPosition(p) }, fits);
}

/**
 * Where a trap is among the levels of its scene (core/trap-moves.mjs `moveProblem`).
 * @param {TokenDocument|WallDocument|RegionBehavior} doc
 */
export function placeOf(doc) {
  const at = doc.region ?? doc, scene = at.parent, levels = levelsOf(scene);
  const own = (at.documentName === "Token") ? levels.filter(l => l.id === at._source.level) : levels.filter(l => at.includedInLevel(l.id));
  const bases = (own.length ? own : levels).map(l => l.base);
  return { scene: scene.id, levels, here: { min: Math.min(...bases), max: Math.max(...bases) } };
}
