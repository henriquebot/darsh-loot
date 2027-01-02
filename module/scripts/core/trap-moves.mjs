/**
 * TRP-239 to TRP-260: what a trap does to the place of its victims — they fall, they are raised, or they are teleported. Pure: the setting,
 * what is missing in it, and who is moved once the dice are rolled. Where a creature ends is core/trap-fall.mjs and core/trap-landing.mjs.
 *
 * The setting, `move`:
 * - `dir`: "none" | "down" | "up" | "away" (teleported);
 * - `to`: "feet" (a distance, always kept in feet), "below" / "above" (the next level, counted from the victim) or "level" (one given
 *   level of this scene, `level`: its id — never on a trap actor, nor in a file, where "level" stays to be completed); unread for "away";
 * - `place`: where "away" goes (TRP-255), `{ scene, level, x, y, width, height }` in pixels, a point when it has no size; null: to be
 *   chosen. It belongs to one scene, whose id it keeps: every scene's first level has the same id. Never on a trap actor, nor in a file;
 * - `always`: even on a successful save (TRP-240);
 * - `counted`: the trap's own damage already is the fall's (TRP-249); null, not said: true for the two pits of the DMG.
 */
import { isDmgPit } from "./dmg-traps.mjs";

export const MOVE_DIRS = Object.freeze(["none", "down", "up", "away"]);
/** The keys of the setting, as they are written one by one. */
export const MOVE_KEYS = Object.freeze(["dir", "to", "level", "feet", "place", "always", "counted"]);
/** The goals each direction offers, a given level aside. */
export const MOVE_GOALS = Object.freeze({ none: [], down: ["feet", "below"], up: ["feet", "above"], away: [] });
/** The distance: what can be typed, in any unit. */
export const MOVE_BOUNDS = Object.freeze({ min: 1, max: 1000 });

const NEXT = { down: "below", up: "above" };

/** A place as stored, or null. */
function normalizePlace(raw) {
  const { scene, level } = raw ?? {}, [x, y, width, height] = ["x", "y", "width", "height"].map(k => Number(raw?.[k] ?? NaN));
  if ( !scene || !level || (typeof scene !== "string") || (typeof level !== "string") || ![x, y, width, height].every(Number.isFinite) ) return null;
  return { scene, level, x, y, width: Math.max(0, width), height: Math.max(0, height) };
}

/** The complete setting: what is absent or unknown reads as « moves nobody ». */
export function normalizeMove(raw) {
  const dir = MOVE_DIRS.includes(raw?.dir) ? raw.dir : "none", feet = Number(raw?.feet);
  const to = ["below", "above"].includes(raw?.to) ? (NEXT[dir] ?? raw.to) : (raw?.to === "level") ? "level" : "feet";
  return { dir, to, level: (typeof raw?.level === "string") ? raw.level : "", feet: (raw?.feet && (feet > 0) && Number.isFinite(feet)) ? feet : null,
    place: normalizePlace(raw?.place), always: raw?.always === true, counted: (typeof raw?.counted === "boolean") ? raw.counted : null };
}

/** Does this trap move its victims? */
export const movesVictims = trap => normalizeMove(trap?.move).dir !== "none";

/** TRP-260: where it teleports on this scene, or null: chosen on another one, or not yet. */
export const arrivalOn = (move, scene) => (((move.dir === "away") && (move.place?.scene === scene)) ? move.place : null);

/** Does this activity deal damage of its own? */
export const dealsDamage = activity => !!activity?.damage?.parts?.length || !!(activity?.damage?.includeBase && activity.item?.system.damage?.base?.formula);

/** Is the fall already in the trap's damage? Said by the GM, else true for the DMG's two pits. `sources`: the actor's uuid and those it comes from. */
export const fallCounted = (move, sources=[]) => (move.dir === "down") && (move.counted ?? sources.some(isDmgPit));

/** The goal as one choice of a list: "feet", "below", "above" or "level:<id>". */
export const goalOf = move => ((move.to === "level") ? `level:${move.level}` : move.to);

/** One key of the setting set from a form; `goal` is `goalOf`'s. The same setting when the value is not one of its own. */
export function setMoveValue(move, key, value) {
  if ( key === "goal" ) {
    const [to, level=""] = String(value).split(":");
    return normalizeMove({ ...move, to, level: (to === "level") ? level : "" });
  }
  if ( !MOVE_KEYS.includes(key) || ((key === "dir") && !MOVE_DIRS.includes(value)) ) return move;
  if ( key === "feet" ) return ((value === "") || (value === null)) ? { ...move, feet: null } : normalizeMove({ ...move, feet: value });
  if ( ["always", "counted"].includes(key) ) return { ...move, [key]: (value === true) || (value === "true") };
  // Another direction has no use for the level given to this one.
  return normalizeMove({ ...move, [key]: value, ...(((key === "dir") && (value !== move.dir)) ? { level: "" } : {}) });
}

/**
 * What prevents this movement, or null (TRP-254). None can be forced: there is nowhere to go.
 * @param {object} move
 * @param {{ scene: string, levels: { id: string, base: number }[], here: { min: number, max: number } }|null} place  the trap's scene, its
 *   levels and the base of its own (several: the lowest and the highest); null: a trap actor, on no scene
 * @returns {"feet"|"arrival"|"level"|"noBelow"|"noAbove"|"notLower"|"notHigher"|null}
 */
export function moveProblem(move, place=null) {
  if ( move.dir === "none" ) return null;
  if ( move.dir === "away" ) return (!place || place.levels.some(l => l.id === arrivalOn(move, place.scene)?.level)) ? null : "arrival";
  const down = move.dir === "down";
  if ( move.to === "feet" ) return ((move.feet > 0) && (move.feet <= MOVE_BOUNDS.max)) ? null : "feet";
  if ( !place ) return null;
  const reached = base => (down ? (base < place.here.max) : (base > place.here.min));
  if ( move.to !== "level" ) return place.levels.some(l => reached(l.base)) ? null : down ? "noBelow" : "noAbove";
  const level = place.levels.find(l => l.id === move.level);
  return !level ? "level" : reached(level.base) ? null : down ? "notLower" : "notHigher";
}

/* -------------------------------------------- */
/*  Who is moved                                */
/* -------------------------------------------- */

/** The activities that give no verdict: everybody touched is moved. */
const NO_VERDICT = new Set(["damage", "utility", "heal"]);

/**
 * How the victims of this activity are told: "all", the ones "hit", the ones who "failed", or the GM is asked ("ask").
 * @param {string|null} type   the activity's; null: the trap launches nothing
 * @param {object} move
 */
export function verdictRule(type, move) {
  if ( !type || NO_VERDICT.has(type) || (move.always && (type === "save")) ) return "all";
  return (type === "attack") ? "hit" : (type === "save") ? "failed" : "ask";
}

/** Did the trap get this target? null: not known yet. `target`: `{ hit: boolean|null, saved: boolean|null }`. */
const GOT = { all: () => true, hit: t => t.hit ?? null, failed: t => ((typeof t.saved === "boolean") ? !t.saved : null) };

/** Is the verdict of each target known? */
export const verdictKnown = (rule, targets) => !!targets.length && targets.every(t => GOT[rule](t) !== null);

/** The targets the trap got, by uuid. */
export const moved = (rule, targets) => targets.filter(t => GOT[rule](t) === true).map(t => t.token);
