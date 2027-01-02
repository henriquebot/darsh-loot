/**
 * TRP-240 to TRP-260: a trap moves its victims, on the active GM's client, once the engine has said whom it got — then the falls are
 * rolled by dnd5e, one card each, and the engine does what it does for any fall. Nothing is moved before the trap went off and its dice
 * were rolled. Whom the trap got: core/trap-moves.mjs; how far: core/trap-fall.mjs; where: adapter/trap-ground.mjs,
 * and for a teleport adapter/trap-arrival.mjs: « displace », which spends no movement and provokes nothing; the engine settles a grapple itself.
 */
import { MODULE_ID, loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { tellGMs } from "./feedback.mjs";
import { publicTitle } from "./trap-by-hand.mjs";
import { openEar, registerTrapVerdict, verdictOf } from "./trap-verdict.mjs";
import { registerTrapSend, send } from "./trap-send.mjs";
import { engineObjectToken } from "../adapter/engine.mjs";
import { isTrapToken, trapHandle } from "../adapter/trapped.mjs";
import { REACH, floorsAt, freePlace, groundAt, heightOf, levelAt, floorOn, levelsOf, placeOf, staysAloft } from "../adapter/trap-ground.mjs";
import { arrivalFor } from "../adapter/trap-arrival.mjs";
import { isHazard } from "../core/hazards.mjs";
import { arrivalOn, dealsDamage, fallCounted, moveProblem, moved, movesVictims, normalizeMove, verdictRule } from "../core/trap-moves.mjs";
import { planHeight } from "../core/trap-fall.mjs";
import { feetToSceneUnits } from "../core/units.mjs";
import { sourcesOf } from "../core/trap-export-link.mjs";
import { askVictims } from "../apps/trap-victims.mjs";

const isActiveGM = () => game.users.activeGM?.isSelf === true;

/* -------------------------------------------- */
/*  One trap going off                          */
/* -------------------------------------------- */

/**
 * The movement of a trap about to go off, or null when it moves nobody. To be made before its activity is used: the engine may speak
 * before the use is over. `play` ends it; `end` when it is never played.
 * @param {object} h   its handle
 */
export function trapMovement(h) {
  if ( isHazard(h.trap) || !movesVictims(h.trap) ) return null;
  const { ear, close } = openEar();
  return {
    /**
     * @param {TokenDocument[]} targets   whom the trap touched
     * @param {object} use
     * @param {Activity|null} use.activity
     * @param {string|null} use.origin     the id of its message; null: nothing tells that it was used
     * @param {Set<string>} use.chain      the traps that already took these creatures, one after the other (`carriedBy`)
     */
    async play(targets, use) {
      try { await moveVictims(h, targets.filter(t => !isTrapToken(t) && !engineObjectToken(t)), ear, use); }
      catch(err) { log.error(`trap ${h.name || h.kind}: its victims were not moved:`, err); tellGMs(loc("TrapMoves.Failed", { trap: nameOf(h) })); }
      finally { close(); }
    },
    end: close
  };
}

const nameOf = h => h.name || loc("TrapZone.ThisTrap");

async function moveVictims(h, touched, ear, { activity=null, origin=null, chain=new Set() }) {
  const move = normalizeMove(h.trap.move), { scene } = h;
  if ( !touched.length ) return;
  const away = move.dir === "away", place = arrivalOn(move, scene.id), toLevel = !away && (move.to === "level");
  const level = toLevel ? scene.levels.get(move.level) : null;
  if ( away && !scene.levels.has(place?.level) ) return void tellGMs(loc("TrapMoves.NoArrival", { trap: nameOf(h) }));
  if ( toLevel && !level ) return void tellGMs(loc("TrapMoves.LevelGone", { trap: nameOf(h) }));
  if ( !away && (move.to === "feet") && !move.feet ) return void tellGMs(loc("TrapMoves.NoDistance", { trap: nameOf(h) }));
  const rule = verdictRule(activity?.type ?? null, move), seen = canvas.scene === scene;
  // A scene this GM does not view: the activity had no target, the engine knows nothing of them.
  const verdict = (activity && origin && seen && (activity.type !== "utility")) ? await verdictOf(ear, { origin, rule }) : null;
  if ( verdict?.undone ) return;   // the use was taken back: the trap got nobody
  // No message of a use that was asked: cancelled, or hidden by a module. The GM says.
  const got = ((rule === "all") && (origin || !activity)) ? touched : verdict ? touched.filter(t => moved(rule, verdict.targets).includes(t.uuid)) : await askVictims(nameOf(h), touched);
  const victims = got.filter(t => scene.tokens.get(t.id) === t);
  if ( !victims.length ) return;
  const { leave, said } = planAll(h, victims, { move, level, place });
  for ( const line of said ) tellGMs(line, { group: "trapMoves", key: line });
  const counted = dealsDamage(activity) && fallCounted(move, activity.actor ? [activity.actor.uuid, ...sourcesOf(activity.actor)] : []);
  // The damage may be applied by the GM's hand, after the move: who was hurt is known once the engine has nothing more to say.
  const last = (counted && verdict && !verdict.final) ? verdictOf(ear, { origin, rule }, { last: true }) : verdict;
  const landed = async way => { if ( ["fall", "throw"].includes(way.way) ) await land(way, { counted, seen, hurt: async () => !!(await last)?.targets.some(t => t.hurt && (t.token === way.token.uuid)) }); };
  // One after the other as each is made: one held back does not hold the others. A counted fall waits for the engine, apart.
  const wrong = err => log.error(`trap ${h.name}: what follows its move:`, err), ends = [];
  let line = Promise.resolve();
  const follow = way => (line = line.then(async () => {
    await tellMoved(h, way);
    const end = landed(way).catch(wrong);
    if ( counted ) ends.push(end);
    else await end;
  }).catch(wrong));
  await Promise.all(leave.map(way => send(h, way, chain, follow).then(made => made ? follow(made) : null)));
  await Promise.all(ends);
  await last;
}

/* -------------------------------------------- */
/*  Where each one goes                         */
/* -------------------------------------------- */

/** The next level above, counted from the victim. */
const nextAbove = (scene, level) => scene.levels.get(levelsOf(scene).find(l => l.base > level.elevation.base)?.id) ?? null;

const WHY = { flies: "TrapMoves.Stays.flies", noBelow: "TrapMoves.Stays.noBelow", noAbove: "TrapMoves.Stays.noAbove", notLower: "TrapMoves.Stays.notLower",
  notHigher: "TrapMoves.Stays.notHigher", ceiling: "TrapMoves.Stays.ceiling", noPlace: "TrapMoves.Stays.noPlace", already: "TrapMoves.Stays.already" };

/** Where each victim goes, none on another's place, and why some stay. */
function planAll(h, victims, { move, level, place }) {
  const { scene } = h, by = Math.round(feetToSceneUnits(move.feet ?? 0, scene.grid.units) * 100) / 100;
  const heights = victims.map(token => ({ token, ...(place ? { way: "away" } : heightFor(token, { move, by, level })) }));
  const said = heights.filter(w => w.way === "stay").map(w => loc(WHY[w.why], { name: w.token.name }));
  const going = heights.filter(w => w.way !== "stay"), leaving = new Set(going.filter(w => ["fall", "lift", "away"].includes(w.way)).map(w => w.token)), taken = [], leave = [];
  for ( const way of going ) {
    const { token, floor } = way, back = way.held || ["throw", "rise"].includes(way.way);
    const spot = back ? { x: token._source.x, y: token._source.y, aside: false } : place ? arrivalFor(token, place, { leaving, taken })
      : freePlace(token, { level: way.to, elevation: way.elevation, floor }, { leaving, taken });
    if ( !spot ) { said.push(loc(WHY.noPlace, { name: token.name, distance: length(feetToSceneUnits(REACH, scene.grid.units), token) })); leaving.delete(token); continue; }
    // Already on the square it would arrive on: Foundry makes no such move, and nothing is seen.
    if ( place && (spot.x === token._source.x) && (spot.y === token._source.y) && (Math.abs(spot.elevation - token._source.elevation) < 0.01) && (spot.to.id === token._source.level) ) {
      said.push(loc(WHY.already, { name: token.name }));
      taken.push({ token, place: { x: spot.x, y: spot.y, elevation: spot.elevation, level: spot.to.id } });
      continue;
    }
    const goes = { ...way, ...spot, from: scene.levels.get(token._source.level) ?? scene.initialLevel };
    taken.push({ token, place: { x: goes.x, y: goes.y, elevation: goes.elevation, level: goes.to.id } });
    leave.push(goes);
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

/** TRP-249: the damage of the fall is dnd5e's, on its own card, which the engine plays. */
async function land({ token, distance }, { counted, hurt, seen }) {
  if ( counted ) {
    if ( await hurt() && !token.actor.system.traits?.ci?.value?.has("prone") ) await token.actor.toggleStatusEffect("prone", { active: true });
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

const SAID = { fall: "TrapMoves.Said.fall", throw: "TrapMoves.Said.throw", lift: "TrapMoves.Said.lift", rise: "TrapMoves.Said.rise", away: "TrapMoves.Said.away" };

/**
 * TRP-245: what happened, to those who read the trap's card, with no place named; where, to the GMs alone. A creature the players do not
 * see is not named to them: a message, even whispered, reaches every browser.
 */
async function tellMoved(h, { way, token, distance, from, to, aside, held }) {
  const away = way === "away", line = loc(SAID[way], { name: token.name, ...(away ? {} : { distance: length(distance, token) }) });
  if ( !token.hidden ) await ChatMessage.implementation.create({ speaker: { alias: publicTitle(h) },
    content: `<p><i class="fa-solid ${away ? "fa-person-from-portal" : "fa-arrows-up-down"}"></i> ${foundry.utils.escapeHTML(line)}</p>`, flags: { [MODULE_ID]: { trapMoved: true } } });
  const where = [...(away ? [loc("TrapMoves.Where.away", { name: token.name })] : []), ...((from !== to) ? [loc("TrapMoves.Where.level", { name: token.name, level: to.name })] : []), ...(aside ? [loc("TrapMoves.Where.aside", { name: token.name })] : [])];
  if ( held ) where.push(loc("TrapMoves.Where.held", { name: token.name }));
  if ( token.hidden ) where.unshift(line);
  if ( where.length ) tellGMs(where.join(" "), { group: "trapMoves", key: token.uuid });
}

/** TRP-246: a trap just placed (dropped, pasted from another scene) on a scene that has no level or no arrival to move its victims to. */
function onCreateToken(token, options) {
  if ( !isActiveGM() || !isTrapToken(token) ) return;
  const h = trapHandle(token), move = normalizeMove(h?.trap.move), why = (h && !isHazard(h.trap)) ? moveProblem(move, placeOf(token)) : null;
  if ( !why || (why === "feet") || ((why === "arrival") && options?.dloDropped) ) return;   // dropped: its arrival is asked (runtime/trap-arrival.mjs)
  if ( why === "arrival" ) return void tellGMs(loc("TrapMoves.ChooseArrival", { trap: nameOf(h) }), { permanent: true, group: "trapMovesLevel", key: token.uuid });
  // Every scene's first level has the same id: a level of another scene may be one here, on the wrong side of the trap.
  const text = (move.to === "level") ? loc("TrapMoves.ChooseLevel", { trap: nameOf(h) }) : loc("TrapMoves.NoWay", { trap: nameOf(h), why: loc((why === "noBelow") ? "TrapMoves.Problem.noBelow" : "TrapMoves.Problem.noAbove") });
  tellGMs(text, { permanent: true, group: "trapMovesLevel", key: token.uuid });
}

export function registerTrapMoves() {
  registerTrapVerdict();
  registerTrapSend();
  route("createToken", "trap: a level to choose", onCreateToken);
}
