/**
 * TRP-255: on a GM's screen alone, where a trap teleports, while it is selected or its window is open (then as the window shows it, saved or
 * not). A player's client never draws it. Drawn by runtime/highlight.mjs with the rest.
 */
import { arrivalOn, normalizeMove } from "../core/trap-moves.mjs";
import { isHazard } from "../core/hazards.mjs";
import { trapHandle } from "../adapter/trapped.mjs";
import { TrapEditor } from "../apps/trap-editor.mjs";
import { arrivalPiece } from "./trap-arrival-pick.mjs";
import { trapPieceGraphics } from "./trap-piece-draw.mjs";

/** The arrivals to show now on the viewed level. */
export function arrivalsShown() {
  if ( !game.user.isGM || !canvas.ready ) return [];
  const moves = new Map();
  const selected = [canvas.tokens, canvas.walls, canvas.regions].flatMap(layer => layer.controlled.map(o => o.document)).flatMap(doc => (doc.behaviors ? [...doc.behaviors] : [doc]));
  for ( const h of selected.map(doc => trapHandle(doc)).filter(Boolean) ) if ( !isHazard(h.trap) ) moves.set(h.doc.uuid, normalizeMove(h.trap.move));
  for ( const { carrier, draft } of TrapEditor.open.values() ) if ( (carrier.kind !== "prototype") && (draft.variant !== "hazard") ) moves.set(carrier.doc.uuid, draft.move);
  return [...moves.values()].map(move => arrivalOn(move, canvas.scene.id)).filter(place => place && (!canvas.level || (place.level === canvas.level.id)));
}

/** Their drawing, or null when there is none. */
export function arrivalGraphics() {
  const places = PIXI.smooth?.SmoothGraphics ? arrivalsShown() : [];
  return places.length ? trapPieceGraphics(places.map(place => arrivalPiece(canvas.scene, place)), []) : null;
}
