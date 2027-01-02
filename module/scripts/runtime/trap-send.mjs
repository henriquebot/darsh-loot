/**
 * TRP-243 to TRP-259: one creature moved by a trap, through Foundry's own steps. Foundry, the engine or a module may hold a move back and
 * make it again by itself, later, as another one (an Opportunity Attack to be settled first; a creature that takes off before it rises):
 * what follows a move — the chat's line, the fall — is played when it really happens, never when it is only asked.
 */
import { loc, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { tellGMs } from "./feedback.mjs";
import { PLAYER_MS } from "./trap-verdict.mjs";
import { enterPit, leavePit } from "../adapter/trap-pit.mjs";

/** A move not made at once: when the GMs are told (ms). It is watched for as long as somebody may have a window to answer. */
const TOLD_MS = 3000;

/** The moves a trap made, and the traps that took that creature in a row: it is not taken twice by the same one (`carriedBy`). */
const carried = new Map();
export const carriedBy = movement => carried.get(movement) ?? new Set();
function carry(id, chain) {
  carried.set(id, chain);
  setTimeout(() => carried.delete(id), 10000);   // its entries were heard long before
}

/** Foundry's own steps: « fall » straight down; « displace » goes through walls and floors, at no cost. */
export function stepsOf({ way, token, x, y, elevation, top, to, aside }) {
  const level = (to.id !== token._source.level) ? { level: to.id } : {};
  if ( way === "throw" ) return [{ action: "displace", elevation: top }, { action: "fall", elevation }];
  return [(way === "fall") && !aside ? { action: "fall", elevation, ...level } : { action: "displace", x, y, elevation, ...level }];
}

const near = (a, b) => Math.abs(a - b) < 0.01;
const there = ({ x, y, elevation, to, token }) => near(token._source.elevation, elevation) && (Math.hypot(token._source.x - x, token._source.y - y) < 1) && (token._source.level === to.id);

/** The moves asked and not seen yet. */
const watched = new Set();
/** Does this creature still have to get to the bottom of a pit? */
export const awaitsPit = token => [...watched].some(w => w.way.bottom && (w.way.token === token));

/** A move that will not be made: the creature is not held at the bottom of a pit it did not fall in. */
function giveUp(watch) {
  watched.delete(watch);
  if ( watch.way.bottom && !awaitsPit(watch.way.token) ) leavePit(watch.way.token).catch(err => log.warn("trap: the bottom of a pit:", err.message));
}

/**
 * Gone in one displacement: a teleport, a lift, a fall that lands aside. The engine holds none of them back — it was refused, and is not
 * waited for: the GM's own change of level, which the engine makes again as a displacement, would pass for it.
 */
const jumps = way => ["away", "lift"].includes(way.way) || ((way.way === "fall") && way.aside);

/** Is this move the one waited for? A fall only by a falling step — not by a GM who sets the token down there. */
function serves({ way, falls, up }, steps) {
  const last = steps.at(-1)?.action;
  return up && (falls ? (last === "fall") : (!jumps(way) || (last === "displace"))) && there(way);
}

/**
 * A move that was made: one of those waited for? Never one of a hand (mouse, keys, sheet, HUD, undo): what the engine or a module makes
 * again is an "api" move. One move ends one wait, its own first; the others that wanted the creature there have nothing left to do.
 */
function onMoveToken(token, movement) {
  if ( movement.method !== "api" ) return;
  const steps = movement.passed.waypoints, mine = [...watched].filter(w => w.way.token === token);
  for ( const watch of mine ) watch.up ||= (watch.way.way !== "throw") || steps.some(w => near(w.elevation, watch.way.top));
  const served = mine.filter(watch => serves(watch, steps)), one = served.find(w => w.id === movement.id) ?? served[0];
  for ( const watch of served ) watched.delete(watch);
  if ( !one ) return;
  if ( movement.id !== one.id ) carry(movement.id, one.chain);
  one.made();
}

/**
 * Moves one creature.
 * @param {object} h        the trap
 * @param {object} way      where it goes (runtime/trap-moves.mjs)
 * @param {Set<string>} chain   the traps that already took it
 * @param {(way: object) => void} late   what follows, when the move is made after the GMs were told it is held back
 * @returns {Promise<object|null>}   the way once made; null: not yet, or never
 */
export async function send(h, way, chain, late) {
  const { token, distance } = way, falls = ["fall", "throw"].includes(way.way);
  const id = foundry.utils.randomID(), watch = { id, way, trap: h.uuid, chain: new Set([...chain, h.uuid]), falls: falls && !way.aside };
  for ( const older of watched ) if ( (older.way.token === token) && (older.trap === h.uuid) ) watched.delete(older);   // it goes off again: one move, one line
  const made = new Promise(resolve => { watch.made = () => resolve(true); });
  watched.add(watch);
  carry(id, watch.chain);
  let done = false;
  try {
    if ( way.bottom ) await enterPit(token);
    done = await token.move(stepsOf(way), { id, ...((way.way === "throw") ? {} : { animate: false }),
      // The floor opens under it: a real one (a Surface) stops any step but a displacement.
      ...((way.way === "fall") ? { constrainOptions: { ignoreWalls: true } } : {}), ...(falls ? { dnd5e: { fall: { distance } } } : {}) });
  } catch(err) { log.warn(`trap: ${token.name} was not moved:`, err.message); }
  if ( done && there(way) ) { watched.delete(watch); return way; }
  if ( await Promise.race([made, new Promise(resolve => setTimeout(() => resolve(false), TOLD_MS))]) ) return way;
  if ( !watched.has(watch) ) return null;   // given up meanwhile: the same trap again, or another one
  if ( jumps(way) ) giveUp(watch);
  tellGMs(loc(jumps(way) ? "TrapMoves.Stopped" : "TrapMoves.Refused", { name: token.name }), { group: "trapMoves", key: `held ${token.uuid}` });
  if ( jumps(way) ) return null;
  const gaveUp = setTimeout(() => giveUp(watch), PLAYER_MS);
  made.then(() => { clearTimeout(gaveUp); late(way); });
  return null;
}

export const registerTrapSend = () => route("moveToken", "trap: a move held back is made", onMoveToken);
