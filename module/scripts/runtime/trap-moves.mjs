/**
 * TRP-240 to TRP-254: a trap moves its victims, on the active GM's client, once the engine has said whom it got — then the falls are
 * rolled by dnd5e, one card each, and the engine does what it does for any fall. Nothing is moved before the trap went off and its dice
 * were rolled. Whom the trap got: core/trap-moves.mjs; how far: core/trap-fall.mjs; where: adapter/trap-ground.mjs.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { tellGMs } from "./feedback.mjs";
import { publicTitle } from "./trap-by-hand.mjs";
import { RESOLUTION_HOOK, engineObjectToken, resolutionReading } from "../adapter/engine.mjs";
import { isTrapToken, trapHandle } from "../adapter/trapped.mjs";
import { floorsAt, freePlace, groundAt, heightOf, levelAt, floorOn, levelsOf, placeOf, staysAloft } from "../adapter/trap-ground.mjs";
import { isHazard } from "../core/hazards.mjs";
import { fallCounted, moveProblem, moved, movesVictims, normalizeMove, verdictKnown, verdictRule } from "../core/trap-moves.mjs";
import { planHeight } from "../core/trap-fall.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { sourcesOf } from "../core/trap-export-link.mjs";
import { askVictims } from "../apps/trap-victims.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/* -------------------------------------------- */
/*  The verdict                                 */
/* -------------------------------------------- */

/** How long the engine is waited for (ms): to say anything; once all is known, for its last word; while somebody has a roll to make. */
const OPENS_MS = 5000, SETTLES_MS = 10000, PLAYER_MS = 300000;

/** The traps whose activity is being played: each hears every resolution, and keeps the last state of each. */
const ears = new Set();

function onResolution(resolution) {
  if ( !ears.size ) return;
  const reading = resolutionReading(resolution);
  if ( reading ) for ( const ear of ears ) ear.set(reading.id, { ...reading, at: Date.now() });
}

/**
 * What the engine said of this use, or null: it says nothing, gave up, or somebody never rolled.
 * @param {Map} ear
 * @param {{ origin: string|null, activity: string, rule: string }} use   `origin`: the id of the use's message
 */
async function verdictOf(ear, { origin, activity, rule }) {
  const began = Date.now();
  while ( true ) {
    const own = [...ear.values()].filter(r => (origin ? (r.origin === origin) : (r.activity === activity)));
    const targets = own.flatMap(r => r.targets), idle = Date.now() - Math.max(began, ...own.map(r => r.at));
    if ( own.some(r => r.undone) || (origin && !game.messages.has(origin)) ) return null;
    if ( own.length && own.every(r => r.final) ) return targets;
    const known = own.length && !own.some(r => r.waiting) && verdictKnown(rule, targets);
    if ( idle > (!own.length ? OPENS_MS : known ? SETTLES_MS : PLAYER_MS) ) return known ? targets : null;
    await wait(150);
  }
}

/* -------------------------------------------- */
/*  One trap going off                          */
/* -------------------------------------------- */

/**
 * The movement of a trap about to go off, or null when it moves nobody. To be made before its activity is used: the engine may speak
 * before the use is over. `play` ends it.
 * @param {object} h   its handle
 */
export function trapMovement(h) {
  if ( isHazard(h.trap) || !movesVictims(h.trap) ) return null;
  const ear = new Map();
  ears.add(ear);
  return {
    /**
     * @param {TokenDocument[]} targets   whom the trap touched
     * @param {object} use
     * @param {Activity|null} use.activity
     * @param {string|null} use.origin     the id of its message; null: it was not used
     * @param {Set<string>} use.chain      the traps that already took these creatures, one after the other (`carriedBy`)
     */
    async play(targets, use) {
      try { await moveVictims(h, targets.filter(t => !isTrapToken(t) && !engineObjectToken(t)), ear, use); }
      catch(err) { log.error(`trap ${h.name || h.kind}: its victims were not moved:`, err); tellGMs(loc("TrapMoves.Failed", { trap: nameOf(h) })); }
    },
    end: () => ears.delete(ear)
  };
}

const nameOf = h => h.name || loc("TrapZone.ThisTrap");

async function moveVictims(h, touched, ear, { activity=null, origin=null, chain=new Set() }) {
  const move = normalizeMove(h.trap.move), { scene } = h;
  if ( !touched.length ) return;
  const level = (move.to === "level") ? scene.levels.get(move.level) : null;
  if ( (move.to === "level") && !level ) return void tellGMs(loc("TrapMoves.LevelGone", { trap: nameOf(h) }));
  if ( (move.to === "feet") && !move.feet ) return void tellGMs(loc("TrapMoves.NoDistance", { trap: nameOf(h) }));
  const rule = verdictRule(activity?.type ?? null, move), seen = canvas.scene === scene;
  // A scene this GM does not view: the activity had no target, the engine knows nothing of them.
  const verdict = (activity && origin && seen && (activity.type !== "utility")) ? await verdictOf(ear, { origin, activity: activity.uuid, rule }) : null;
  const got = (rule === "all") ? touched : verdict ? touched.filter(t => moved(rule, verdict).includes(t.uuid)) : await askVictims(nameOf(h), touched);
  const victims = got.filter(t => scene.tokens.get(t.id) === t);
  if ( !victims.length ) return;
  const hurt = new Set((verdict ?? []).filter(t => t.hurt).map(t => t.token));
  const { leave, said } = planAll(h, victims, { move, level });
  for ( const line of said ) tellGMs(line, { group: "trapMoves", key: line });
  const gone = (await Promise.all(leave.map(way => send(h, way, chain)))).filter(Boolean);
  for ( const way of gone ) await tellMoved(h, way);
  const counted = fallCounted(move, activity?.actor ? [activity.actor.uuid, ...sourcesOf(activity.actor)] : []);
  for ( const way of gone.filter(w => ["fall", "throw"].includes(w.way)) ) await land(way, { counted, hurt: hurt.has(way.token.uuid), seen });
}

/* -------------------------------------------- */
/*  Where each one goes                         */
/* -------------------------------------------- */

/** The next level above, counted from the victim. */
const nextAbove = (scene, level) => scene.levels.get(levelsOf(scene).find(l => l.base > level.elevation.base)?.id) ?? null;

const WHY = { flies: "TrapMoves.Stays.flies", noBelow: "TrapMoves.Stays.noBelow", noAbove: "TrapMoves.Stays.noAbove", notLower: "TrapMoves.Stays.notLower",
  notHigher: "TrapMoves.Stays.notHigher", ceiling: "TrapMoves.Stays.ceiling", noPlace: "TrapMoves.Stays.noPlace" };

/** Where each victim goes, none on another's place, and why some stay. */
function planAll(h, victims, { move, level }) {
  const { scene } = h, by = Math.round(feetToSceneUnits(move.feet ?? 0, scene.grid.units) * 100) / 100;
  const heights = victims.map(token => ({ token, ...heightFor(token, { move, by, level }) }));
  const said = heights.filter(w => w.way === "stay").map(w => loc(WHY[w.why], { name: w.token.name }));
  const going = heights.filter(w => w.way !== "stay"), leaving = new Set(going.filter(w => ["fall", "lift"].includes(w.way)).map(w => w.token)), taken = [], leave = [];
  for ( const way of going ) {
    const { token, elevation, to, floor } = way, back = way.held || ["throw", "rise"].includes(way.way);
    const spot = back ? { x: token._source.x, y: token._source.y, aside: false } : freePlace(token, { level: to, elevation, floor }, { leaving, taken });
    if ( !spot ) { said.push(loc(WHY.noPlace, { name: token.name })); leaving.delete(token); continue; }
    taken.push({ token, place: { x: spot.x, y: spot.y, elevation, level: to.id } });
    leave.push({ ...way, x: spot.x, y: spot.y, aside: spot.aside });
  }
  return { leave, said };
}

function heightFor(token, { move, by, level }) {
  const scene = token.parent, own = scene.levels.get(token._source.level) ?? scene.initialLevel, point = token.getCenterPoint(token._source);
  const given = level ?? ((move.to === "above") ? nextAbove(scene, own) : null), { elevation } = token._source;
  // A lift stops at the floor of its level even where this square has none: the nearest place that has one is looked for next.
  const goal = given ? (floorOn(scene, given, point) ?? given.elevation.base) : null;
  const ground = groundAt(scene, own, point), floors = floorsAt(scene, point);
  const plan = planHeight({ move, by, elevation, ground, height: heightOf(token), floors, goal, flies: staysAloft(token) });
  // No floor down there: a pit dug in the floor of its level, where it is not « Falling » — not the air of the level below.
  const pit = (plan.way === "fall") && !plan.floor;
  // A floor further down: for dnd5e nothing would hold it in that pit, it would be « Falling » again. It stays at the edge's height.
  if ( pit && floors.some(z => z < plan.elevation - 0.01) ) return { ...plan, from: own, to: own, elevation: Math.min(elevation, ground), held: true };
  return { ...plan, from: own, to: ((plan.way === "stay") || pit) ? own : (given ?? levelAt(scene, plan.elevation, own)) };
}

/* -------------------------------------------- */
/*  The move, then the fall                     */
/* -------------------------------------------- */

/** The moves a trap made, and the traps that took that creature in a row: it is not taken twice by the same one (`carriedBy`). */
const carried = new Map();
export const carriedBy = movement => carried.get(movement) ?? new Set();

/** Foundry's own steps: « fall » straight down; « displace » goes through walls and floors, at no cost. */
function stepsOf({ way, token, x, y, elevation, top, to, aside }) {
  const level = (to.id !== token._source.level) ? { level: to.id } : {};
  if ( way === "throw" ) return [{ action: "displace", elevation: top }, { action: "fall", elevation }];
  return [(way === "fall") && !aside ? { action: "fall", elevation, ...level } : { action: "displace", x, y, elevation, ...level }];
}

/** Moves one creature; null when Foundry or a module refused it. */
async function send(h, way, chain) {
  const { token, distance } = way, id = foundry.utils.randomID(), falls = ["fall", "throw"].includes(way.way);
  if ( way.held && (token._source.elevation === way.elevation) ) return way;
  carried.set(id, new Set([...chain, h.uuid]));
  try {
    await token.move(stepsOf(way), { id, ...((way.way === "throw") ? {} : { animate: false }), ...(falls ? { dnd5e: { fall: { distance } } } : {}) });
  } catch(err) { log.warn(`trap: ${token.name} was not moved:`, err.message); }
  setTimeout(() => carried.delete(id), 10000);   // its entries were heard long before
  if ( Math.abs(token._source.elevation - way.elevation) < 0.01 ) return way;
  tellGMs(loc("TrapMoves.Refused", { name: token.name }));
  return null;
}

/** TRP-249: the damage of the fall is dnd5e's, on its own card, which the engine plays. */
async function land({ token, distance }, { counted, hurt, seen }) {
  if ( counted ) {
    if ( hurt && !token.actor.system.traits?.ci?.value?.has("prone") ) await token.actor.toggleStatusEffect("prone", { active: true });
    return;
  }
  // dnd5e measures a fall in the units of the scene viewed.
  if ( !seen && (canvas.scene?.grid.units !== token.parent.grid.units) ) return void tellGMs(loc("TrapMoves.RollFall", { name: token.name, distance: length(distance, token) }));
  await dnd5e.rules.postFallDamage([token], distance);
}

/* -------------------------------------------- */
/*  What is said                                */
/* -------------------------------------------- */

const length = (distance, token) => dnd5e.utils.formatLength(Math.round(distance * 10) / 10, token.parent.grid.units);

const SAID = { fall: "TrapMoves.Said.fall", throw: "TrapMoves.Said.throw", lift: "TrapMoves.Said.lift", rise: "TrapMoves.Said.rise" };

/**
 * TRP-245: what happened, to those who read the trap's card, with no place named; where, to the GMs alone. A creature the players do not
 * see is not named to them: a message, even whispered, reaches every browser.
 */
async function tellMoved(h, { way, token, distance, from, to, aside, held }) {
  const line = loc(SAID[way], { name: token.name, distance: length(distance, token) });
  if ( !token.hidden ) await ChatMessage.implementation.create({ speaker: { alias: publicTitle(h) },
    content: `<p><i class="fa-solid fa-arrows-up-down"></i> ${foundry.utils.escapeHTML(line)}</p>`, flags: { [MODULE_ID]: { trapMoved: true } } });
  const where = [...((from !== to) ? [loc("TrapMoves.Where.level", { name: token.name, level: to.name })] : []), ...(aside ? [loc("TrapMoves.Where.aside", { name: token.name })] : [])];
  if ( held ) where.push(loc("TrapMoves.Where.held", { name: token.name }));
  if ( token.hidden ) where.unshift(line);
  if ( where.length ) tellGMs(where.join(" "), { group: "trapMoves", key: token.uuid });
}

/** TRP-246: a trap just placed (dropped, pasted from another scene) on a scene that has no level to move its victims to. */
function onCreateToken(token) {
  if ( !isActiveGM() || !isTrapToken(token) ) return;
  const h = trapHandle(token), move = normalizeMove(h?.trap.move), why = (h && !isHazard(h.trap)) ? moveProblem(move, placeOf(token)) : null;
  if ( !why || (why === "feet") ) return;
  // Every scene's first level has the same id: a level of another scene may be one here, on the wrong side of the trap.
  const text = (move.to === "level") ? loc("TrapMoves.ChooseLevel", { trap: nameOf(h) }) : loc("TrapMoves.NoWay", { trap: nameOf(h), why: loc((why === "noBelow") ? "TrapMoves.Problem.noBelow" : "TrapMoves.Problem.noAbove") });
  tellGMs(text, { permanent: true, group: "trapMovesLevel", key: token.uuid });
}

export function registerTrapMoves() {
  route(RESOLUTION_HOOK, "trap: whom it got", onResolution);
  route("createToken", "trap: a level to choose", onCreateToken);
}
