/**
 * TRP-246, TRP-255: when the GM chooses where a trap teleports — at its drop, from its menu while it has no arrival, from its window — and
 * the arrivals of a scene imported or duplicated, which are its own. The gesture itself: runtime/trap-arrival-pick.mjs.
 */
import { loc, log, sentence } from "../shared.mjs";
import { arrivalOn, normalizeMove } from "../core/trap-moves.mjs";
import { isHazard } from "../core/hazards.mjs";
import { allTraps, ownTrapName, trapHandle } from "../adapter/trapped.mjs";
import { route } from "./router.mjs";
import { tellGMs } from "./feedback.mjs";
import { openWindowOf } from "./trap-editor.mjs";
import { arrivalPickState, pickArrival, registerArrivalPick } from "./trap-arrival-pick.mjs";
import { giveUpQuickZones } from "./trap-quick-state.mjs";

const nameOf = h => sentence(h.name || ownTrapName(h) || loc("TrapZone.ThisTrap"));
/** Does this trap teleport, without knowing where on its scene? */
const lacksArrival = h => !isHazard(h.trap) && (normalizeMove(h.trap.move).dir === "away") && !h.scene.levels.has(arrivalOn(normalizeMove(h.trap.move), h.scene.id)?.level);

/** Waits for the arrival of a placed trap, and writes it. False: given up. */
async function choose(h, later) {
  const place = await pickArrival({ uuid: h.doc.uuid, name: nameOf(h), later }), now = trapHandle(fromUuidSync(h.doc.uuid, { strict: false }));
  if ( !place || !now ) return false;
  await now.update({ "move.place": place });
  log.info(`trap ${nameOf(h)}: its arrival chosen`, place);
  ui.notifications.info(loc("TrapMoves.Pick.Done", { name: foundry.utils.escapeHTML(nameOf(h)) }));
  return true;
}

/** GM: a trap just dropped that teleports: where? « Later » leaves it without, and says how to come back to it. */
export async function askArrival(token) {
  const h = trapHandle(token);
  if ( !h || !lacksArrival(h) || (h.scene !== canvas.scene) ) return;
  if ( !(await choose(h, true)) && token.parent.tokens.has(token.id) ) ui.notifications.warn(loc("TrapMoves.ChooseArrival", { trap: foundry.utils.escapeHTML(nameOf(h)) }));
}

/** The GM's entry, in the menu of a trap that has no arrival yet. */
export const arrivalEntries = h => ((lacksArrival(h) && (h.scene === canvas.scene) && !openWindowOf(h.doc))
  ? [{ icon: "fa-solid fa-person-from-portal", label: loc("TrapMoves.Choose"), run: () => { choose(h, false).catch(err => ui.notifications.warn(loc("Notice.Refused", { reason: err.message }))); } }] : []);

/** From the trap's window, which steps aside. Closed meanwhile, it takes the banner with it: nobody would write the arrival. */
export async function pickForWindow(carrier, app) {
  const { uuid } = carrier.doc, gone = () => { if ( arrivalPickState()?.uuid === uuid ) giveUpQuickZones(); };
  await app.minimize();
  app.addEventListener("close", gone, { once: true });
  const place = app.rendered ? await pickArrival({ uuid, name: app.draft.label || nameOf({ name: carrier.doc.name }) }) : null;
  app.removeEventListener("close", gone);
  if ( app.rendered ) await app.maximize();
  return place;
}

/** The view goes to the arrival, on its level. */
export async function showArrival(place) {
  if ( canvas.scene?.id !== place.scene ) return;
  const at = { x: place.x + (place.width / 2), y: place.y + (place.height / 2) };
  if ( canvas.level && (canvas.level.id !== place.level) ) await canvas.scene.view({ level: place.level });
  await canvas.animatePan(at);
}

/** A whole scene imported or duplicated: the arrivals of its traps are on it. By the GM who made it. */
async function onCreateScene(scene, options, userId) {
  if ( (userId !== game.user.id) || !game.user.isGM ) return;
  for ( const h of allTraps(scene) ) {
    const { place } = normalizeMove(h.trap.move);
    if ( !place || (place.scene === scene.id) || !scene.levels.has(place.level) ) continue;
    try { await h.update({ "move.place.scene": scene.id }); }
    catch(err) { log.warn(`trap ${nameOf(h)}: its arrival was not kept:`, err.message); }
  }
}

/**
 * A trap pasted from another scene: its arrival there is forgotten, not only unread — this scene duplicated later would take it for its own.
 * By the GM who pasted it. A trap token's GMs are told by runtime/trap-moves.mjs; the others are told here.
 */
async function onCreateCarrier(doc, options, userId) {
  if ( (userId !== game.user.id) || !game.user.isGM || !doc.parent ) return;
  const scene = (doc.documentName === "RegionBehavior") ? doc.parent.parent : doc.parent;
  for ( const h of allTraps(scene) ) {
    if ( (h.doc !== doc) && (h.doc.parent !== doc) ) continue;
    const move = normalizeMove(h.trap.move);
    if ( !move.place || (move.place.scene === scene.id) ) continue;
    try { await h.update({ "move.place": null }); }
    catch(err) { log.warn(`trap ${nameOf(h)}: its arrival on another scene was not forgotten:`, err.message); }
    if ( (doc.documentName !== "Token") && lacksArrival(h) ) tellGMs(loc("TrapMoves.ChooseArrival", { trap: nameOf(h) }), { permanent: true, group: "trapMovesLevel", key: h.doc.uuid });
  }
}

export function registerTrapArrival() {
  registerArrivalPick();
  for ( const type of ["Token", "Region", "RegionBehavior", "Wall"] ) route(`create${type}`, "trap: an arrival of another scene is forgotten", onCreateCarrier);
  route("createScene", "trap: its arrival follows its scene", onCreateScene);
}
