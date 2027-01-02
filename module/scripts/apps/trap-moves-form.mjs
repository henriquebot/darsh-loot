/**
 * TRP-239, TRP-248 to TRP-256: « And also », what the trap does to the place of its victims — the same block in the « Create a trap » window
 * and in a placed trap's (templates/trap-editor/moves.hbs). The setting keeps feet; the form shows the unit of the scene, or the world's.
 */
import { loc, sentence } from "../shared.mjs";
import { MOVE_DIRS, MOVE_GOALS, arrivalOn, goalOf, moveProblem } from "../core/trap-moves.mjs";
import { feetToSceneUnits, sceneUnitsToFeet } from "../core/units.mjs";

const DIR = { none: "TrapMoves.Dir.none", down: "TrapMoves.Dir.down", up: "TrapMoves.Dir.up", away: "TrapMoves.Dir.away" };
const GOAL = { feet: "TrapMoves.Goal.feet", below: "TrapMoves.Goal.below", above: "TrapMoves.Goal.above" };
const PROBLEM = { feet: "TrapMoves.Problem.feet", arrival: "TrapMoves.Problem.arrival", level: "TrapMoves.Problem.level", noBelow: "TrapMoves.Problem.noBelow", noAbove: "TrapMoves.Problem.noAbove",
  notLower: "TrapMoves.Problem.notLower", notHigher: "TrapMoves.Problem.notHigher" };
/** What is moved, in words: `{ distance }`. */
const WHAT = { "down.feet": "TrapMoves.What.downFeet", "down.below": "TrapMoves.What.downBelow", "down.level": "TrapMoves.What.downLevel",
  "up.feet": "TrapMoves.What.upFeet", "up.above": "TrapMoves.What.upAbove", "up.level": "TrapMoves.What.upLevel" };

export const moveProblemText = why => loc(PROBLEM[why]);

/** The unit of distances outside any scene. */
export const worldUnits = () => dnd5e.utils.defaultUnits("length");

const round = n => Math.round(n * 100) / 100;
/** A distance typed, in feet, or an empty text. */
export const typedFeet = (value, units) => (((value === "") || !Number.isFinite(Number(value))) ? "" : sceneUnitsToFeet(Number(value), units));

/** « it falls 20 feet ». */
export const moveSaid = (move, units=worldUnits()) => ((move.dir === "away") ? loc("TrapMoves.What.away") : loc(WHAT[`${move.dir}.${move.to}`], { distance: dnd5e.utils.formatLength(round(feetToSceneUnits(move.feet ?? 0, units)), units) }));

/**
 * TRP-255: what the window says of an arrival, and its buttons.
 * @param {object} move
 * @param {object|null} place   `movesForm`; null: the trap is on no scene, its arrival is chosen once placed
 * @param {boolean} viewed      the GM looks at the trap's scene
 */
function arrivalForm(move, place, viewed) {
  if ( !place ) return { placed: false };
  const at = arrivalOn(move, place.scene), level = at && place.levels.find(l => l.id === at.level);
  if ( !level ) return { placed: true, set: false, locked: !viewed };
  const what = loc((at.width || at.height) ? "TrapMoves.Chosen.zone" : "TrapMoves.Chosen.square");
  return { placed: true, set: true, locked: !viewed, text: (place.levels.length > 1) ? loc("TrapMoves.Chosen.onLevel", { what, level: level.name }) : what };
}

/** Damage typed or emptied elsewhere in the window: what the block says of it, without drawing it again under the GM's hand. */
export function followDamage(root, damage) {
  for ( const el of root.querySelectorAll("[data-damage-only]") ) el.hidden = !damage;
  for ( const el of root.querySelectorAll("[data-fall-hint]") ) el.classList.toggle("dlo-simple-problem", damage && (el.dataset.fallHint !== "counted"));
}

/**
 * @param {object} move     core/trap-moves.mjs `normalizeMove`
 * @param {object} about
 * @param {string} about.id       prefix of the fields' ids
 * @param {string} about.units
 * @param {object|null} [about.place]  the levels of its scene (adapter/trap-ground.mjs `placeOf`), null when it is on none
 * @param {boolean} about.damage  the trap deals damage of its own
 * @param {boolean} about.saves   its victims roll a saving throw
 * @param {boolean} about.counted the fall is already in that damage
 * @param {boolean} [about.viewed]   the GM looks at its scene
 * @param {boolean} [about.checked]  a distance not typed yet is said
 */
export function movesForm(move, { id, units, place=null, damage, saves, counted, viewed=false, checked=false }) {
  const down = move.dir === "down", moves = move.dir !== "none", away = move.dir === "away", why = moveProblem(move, place);
  const near = MOVE_GOALS[move.dir].filter(goal => !place || (goal === "feet") || (place.levels.length > 1) || (goal === move.to));
  const levels = ((place?.levels.length > 1) && !away) ? place.levels.filter(l => (down ? (l.base < place.here.max) : (l.base > place.here.min))) : [];
  const goals = Object.fromEntries([...near.map(goal => [goal, loc(GOAL[goal])]), ...levels.map(l => [`level:${l.id}`, loc("TrapMoves.Goal.level", { name: l.name })])]);
  const goal = goalOf(move);
  // A level of another scene, deleted, or not one this trap can send to: still what it is set on.
  if ( moves && !goals[goal] ) goals[goal] = loc("TrapMoves.Goal.toChoose");
  const falls = down || (!away && (move.to === "feet"));
  return { id, moves, height: moves && !away, arrival: away ? arrivalForm(move, place, viewed) : null, goals, goal, always: move.always, counted, dir: move.dir, dirs: Object.fromEntries(MOVE_DIRS.map(d => [d, loc(DIR[d])])),
    typed: moves && !away && (move.to === "feet"), distance: move.feet ? round(feetToSceneUnits(move.feet, units)) : "", units,
    saves: moves && saves, down, damage, falls: moves && falls, once: down && counted, twice: moves && falls && damage && !(down && counted),
    pit: down && (move.to === "feet") && !!place?.levels.some(l => l.base < place.here.max), thrown: (move.dir === "up") && (move.to === "feet"), lifted: (move.dir === "up") && (move.to !== "feet"),
    problem: (why && (checked || (why !== "feet"))) ? sentence(moveProblemText(why)) : "" };
}
