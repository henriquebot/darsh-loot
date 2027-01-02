/**
 * TRP-240: what the engine says of a trap's use — whom it got, and once it has nothing more to say, whom it hurt. On the active GM's
 * client; the reading of it is core/trap-moves.mjs.
 */
import { route } from "./router.mjs";
import { RESOLUTION_HOOK, resolutionReading } from "../adapter/engine.mjs";
import { verdictKnown } from "../core/trap-moves.mjs";

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** How long the engine is waited for (ms): to say anything; once all is known, for its last word; while somebody has a roll to make. */
const OPENS_MS = 5000, SETTLES_MS = 10000;
export const PLAYER_MS = 300000;

/** The traps whose activity is being played: each hears every resolution, and keeps the last state of each. */
const ears = new Set();

/** To be made before the activity is used: the engine may speak before the use is over. `close` once its victims are moved. */
export function openEar() {
  const ear = new Map();
  ears.add(ear);
  return { ear, close: () => ears.delete(ear) };
}

/** How many traps still have victims to move. For the scenarios. */
export const movesPending = () => ears.size;

function onResolution(resolution) {
  if ( !ears.size ) return;
  const reading = resolutionReading(resolution);
  if ( reading ) for ( const ear of ears ) ear.set(reading.id, { ...reading, at: Date.now() });
}

/**
 * What the engine said of this use, or null: it says nothing, gave up, or somebody never rolled.
 * @param {Map} ear
 * @param {{ origin: string, activity: string, rule: string }} use   `origin`: the id of the use's message
 * @param {{ last?: boolean }} [options]   `last`: its last word only (the damage may be applied by hand, much later)
 * @returns {Promise<{ targets: object[], final: boolean, undone: boolean }|null>}   `undone`: the use, or its card, was taken back
 */
export async function verdictOf(ear, { origin, rule }, { last=false }={}) {
  const began = Date.now();
  while ( true ) {
    const own = [...ear.values()].filter(r => r.origin === origin);
    const targets = own.flatMap(r => r.targets), idle = Date.now() - Math.max(began, ...own.map(r => r.at));
    if ( own.some(r => r.undone) || !game.messages.has(origin) ) return { targets: [], final: true, undone: true };
    if ( own.length && own.every(r => r.final) ) return { targets, final: true, undone: false };
    const known = !!own.length && !own.some(r => r.waiting) && verdictKnown(rule, targets);
    if ( idle > (!own.length ? OPENS_MS : (known && !last) ? SETTLES_MS : PLAYER_MS) ) return (known && !last) ? { targets, final: false, undone: false } : null;
    await wait(150);
  }
}

export const registerTrapVerdict = () => route(RESOLUTION_HOOK, "trap: whom it got", onResolution);
