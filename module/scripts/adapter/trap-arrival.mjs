/**
 * TRP-255 to TRP-260, TRP-267: where a trap teleports its victims, on its scene — the place the GM's hand gave (a square, a hex, a point
 * without a grid, or a rectangle), what it is refused for, its outline, and where each creature stands once there.
 */
import { arrivalPlaces } from "../core/trap-landing.mjs";
import { moveProblem, movesVictims, normalizeMove } from "../core/trap-moves.mjs";
import { isHazard } from "../core/hazards.mjs";
import { MODULE_ID } from "../shared.mjs";
import { CONTAINER_TYPE } from "./container-behavior.mjs";
import { TRAP_ZONE } from "./trap-behavior.mjs";
import { crossed, floorOn, groundAt, heightOf, placeOf, reachOf, roomFor, staysAloft, stepOf, topOf, wallBetween, whole } from "./trap-ground.mjs";

/** Does this trap move its victims in a way its scene does not complete yet: no arrival, no level, no distance? */
export const moveToComplete = h => movesVictims(h.trap) && !isHazard(h.trap) && !!moveProblem(normalizeMove(h.trap.move), placeOf(h.doc));

/**
 * The arrivals written in this document, whatever the state of its trap: one switched off keeps its arrival, and is no trap to `trapHandle`.
 * @param {TokenDocument|WallDocument|RegionDocument|RegionBehavior} doc
 * @returns {{ doc: Document, path: string, place: object }[]}   `path`: where it is written in `doc`
 */
export function writtenArrivals(doc) {
  if ( doc.documentName === "Region" ) return doc.behaviors.contents.flatMap(writtenArrivals);
  const path = (doc.documentName !== "RegionBehavior") ? `flags.${MODULE_ID}.trap.move.place`
    : (doc.type === TRAP_ZONE) ? "system.move.place" : (doc.type === CONTAINER_TYPE) ? "system.trap.move.place" : null;
  const place = path && foundry.utils.getProperty(doc._source, path);
  return place ? [{ doc, path, place }] : [];
}

/* -------------------------------------------- */
/*  Choosing it                                 */
/* -------------------------------------------- */

const inScene = ({ sceneRect: r }, { x, y }) => (x >= r.x) && (y >= r.y) && (x < r.x + r.width) && (y < r.y + r.height);

/**
 * The place between two points of the hand: one square when both are in the same one, else a rectangle, of whole squares on a square grid,
 * cut to the scene.
 * @param {Scene} scene
 * @param {string} level   the id of the level shown
 * @returns {{ scene: string, level: string, x: number, y: number, width: number, height: number }}
 */
export function placeBetween(scene, level, a, b) {
  const { grid } = scene, r = scene.dimensions.sceneRect, half = grid.size / 2;
  const [one, two] = [a, b].map(p => (grid.isGridless ? null : grid.getOffset(p)));
  const same = one ? ((one.i === two.i) && (one.j === two.j)) : (Math.hypot(a.x - b.x, a.y - b.y) < half);
  const at = { scene: scene.id, level };
  if ( same ) { const { x, y } = one ? grid.getCenterPoint(one) : a; return { ...at, x: Math.round(x), y: Math.round(y), width: 0, height: 0 }; }
  const corners = grid.isSquare ? [one, two].map(o => grid.getTopLeftPoint(o)) : [a, b], more = grid.isSquare ? grid.size : 0;
  const left = Math.max(r.x, Math.min(...corners.map(c => c.x))), top = Math.max(r.y, Math.min(...corners.map(c => c.y)));
  const right = Math.min(r.x + r.width, Math.max(...corners.map(c => c.x)) + more), bottom = Math.min(r.y + r.height, Math.max(...corners.map(c => c.y)) + more);
  return { ...at, x: Math.round(left), y: Math.round(top), width: Math.round(Math.max(0, right - left)), height: Math.round(Math.max(0, bottom - top)) };
}

/** The middles of the squares (hexes, steps of one grid size) of a place. */
function middles(scene, { x, y, width, height }) {
  if ( !width && !height ) return [{ x, y }];
  const { grid } = scene, step = stepOf(grid), out = new Map();
  for ( let i = x + (step.x / 2); i < x + width; i += step.x ) for ( let j = y + (step.y / 2); j < y + height; j += step.y ) {
    const c = grid.isGridless ? { x: i, y: j } : grid.getCenterPoint({ x: i, y: j });
    if ( (c.x >= x) && (c.x <= x + width) && (c.y >= y) && (c.y <= y + height) ) out.set(`${Math.round(c.x)},${Math.round(c.y)}`, c);
  }
  return [...out.values()];
}

/** What prevents an arrival in this square. */
function spotProblem(scene, level, point) {
  if ( !inScene(scene.dimensions, point) ) return "outside";
  const floor = floorOn(scene, level, point);
  if ( floor === null ) return "noFloor";
  const far = 0.45 * scene.grid.size;
  return crossed({ left: point.x - far, top: point.y - far, right: point.x + far, bottom: point.y + far }, level, floor) ? "wall" : null;
}

/** Why a place just given cannot be the arrival, or null (TRP-257). A zone is good with one good square. */
export function arrivalProblem(scene, place) {
  const level = scene.levels.get(place.level), why = middles(scene, place).map(p => spotProblem(scene, level, p));
  return why.includes(null) ? null : (why[0] ?? "outside");
}

/** The outline of a place on its scene, as flat point lists. */
export function arrivalOutline(scene, { x, y, width, height }) {
  const { grid } = scene, half = grid.size / 2;
  if ( width || height ) return [[x, y, x + width, y, x + width, y + height, x, y + height]];
  if ( grid.isHexagonal ) return [grid.getVertices({ x, y }).flatMap(p => [p.x, p.y])];
  return [[x - half, y - half, x + half, y - half, x + half, y + half, x - half, y + half]];
}

/* -------------------------------------------- */
/*  Once there                                  */
/* -------------------------------------------- */

/** How high above its floor it is, for a creature that keeps itself in the air. */
function aloftBy(token) {
  const scene = token.parent, own = scene.levels.get(token._source.level) ?? scene.initialLevel;
  return staysAloft(token) ? Math.max(0, token._source.elevation - groundAt(scene, own, token.getCenterPoint(token._source))) : 0;
}

/**
 * Where a creature sent there stands: on the floor, or as high above it as it was; whole, on nobody's place, within 30 ft of the place.
 * @param {TokenDocument} token
 * @param {object} place      core/trap-moves.mjs `arrivalOn`
 * @param {{ leaving: Set<TokenDocument>, taken: object[] }} others   adapter/trap-ground.mjs `freePlace`
 * @returns {{ x: number, y: number, elevation: number, to: Level, aside: boolean }|null}   null: no room
 */
export function arrivalFor(token, place, others) {
  const scene = token.parent, { grid } = scene, to = scene.levels.get(place.level), aloft = aloftBy(token), rooms = new Map();
  const room = elevation => { if ( !rooms.has(elevation) ) rooms.set(elevation, roomFor(token, { level: to, elevation }, others)); return rooms.get(elevation); };
  const around = { step: stepOf(grid), reach: reachOf(scene), size: grid.size, snap: p => token.getSnappedPosition(p), center: p => token.getCenterPoint({ ...token._source, ...p }) };
  for ( const p of arrivalPlaces(place, token.getSize(), around) ) {
    const center = around.center(p), floor = floorOn(scene, to, center);
    if ( floor === null ) continue;
    const elevation = floor + Math.min(aloft, Math.max(0, topOf(to) - floor - heightOf(token))), at = { x: p.x, y: p.y, elevation, level: to.id };
    if ( !whole(token, at, to) || !room(elevation)(at) ) continue;
    const from = { x: Math.clamp(center.x, place.x, place.x + place.width), y: Math.clamp(center.y, place.y, place.y + place.height) };
    if ( p.aside && wallBetween(from, center, to, elevation) ) continue;   // not behind a wall
    return { ...p, elevation, to };
  }
  return null;
}
