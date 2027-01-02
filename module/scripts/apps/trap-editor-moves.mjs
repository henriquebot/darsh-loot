/** TRP-239: « And also » in the trap window of a placed trap, or of its actor. `app` is the window. */
import { loc } from "../shared.mjs";
import { dealsDamage, fallCounted, moveProblem } from "../core/trap-moves.mjs";
import { setDraftValue } from "../core/trap-draft.mjs";
import { sourcesOf } from "../core/trap-export-link.mjs";
import { placeOf } from "../adapter/trap-ground.mjs";
import { moveProblemText, movesForm, typedFeet, worldUnits } from "./trap-moves-form.mjs";

const unitsOf = app => ((app.carrier.kind === "prototype") ? worldUnits() : (app.carrier.scene?.grid.units || worldUnits()));
const placeIn = app => ((app.carrier.kind === "prototype") ? null : placeOf(app.carrier.doc));

/** The activities the trap may launch: the one chosen, else all of its sheet's. */
function launched(actor, chosen) {
  const all = (actor?.items?.contents ?? []).flatMap(i => i.system.activities?.contents ?? []);
  return all.some(a => a.id === chosen) ? all.filter(a => a.id === chosen) : all;
}

/**
 * @param {object} app
 * @param {Actor|null} actor
 * @param {object|null} simple   the simple form's context, whose answers are not on the sheet yet
 */
export function movesContext(app, actor, simple) {
  const { draft } = app, activities = launched(actor, draft.activity);
  return movesForm(draft.move, { id: app.id, units: unitsOf(app), place: placeIn(app), viewed: app.carrier.scene === canvas.scene, checked: !!app.movesChecked,
    damage: simple ? (simple.has.damage && !!simple.values.formula) : activities.some(dealsDamage),
    saves: simple ? simple.has.ability : activities.some(a => a.type === "save"),
    counted: !!actor && fallCounted({ ...draft.move, dir: "down" }, [actor.uuid, ...sourcesOf(actor)]) });
}

/** A field of the block typed or chosen. */
export function onMoveChange(app, el) {
  const path = el.dataset.draft, value = (el.type === "checkbox") ? el.checked : el.value;
  app.draft = setDraftValue(app.draft, path, (path === "move.feet") ? typedFeet(value, unitsOf(app)) : value);
  app.render({ parts: ["simple"] });
  app.actions.followArrival?.();
}

/** TRP-255: « Choose the arrival… », « Change… » — in the draft, written by « Save ». */
async function onArrivalPick() {
  const place = await this.actions.pickArrival(this);
  if ( !place || !this.rendered ) return;
  this.draft = setDraftValue(this.draft, "move.place", place);
  this.render({ parts: ["simple"] });
  this.actions.followArrival?.();
}

const onArrivalShow = function() { return this.actions.showArrival(this.draft.move.place); };

/** The actions of this block, merged into the window's (called with the window as `this`). */
export const MOVE_ACTIONS = { arrivalPick: onArrivalPick, arrivalShow: onArrivalShow };

/** Before « Save »: false when the movement chosen here cannot be (TRP-254), said. One the GM did not touch does not hold back the rest. */
export function checkMoves(app) {
  const why = (JSON.stringify(app.draft.move) === JSON.stringify(app.initial.move)) ? null : moveProblem(app.draft.move, placeIn(app));
  if ( !why ) return true;
  // TRP-246: it may be given later; the trap goes off without it meanwhile.
  if ( why === "arrival" ) { ui.notifications.warn(loc("TrapMoves.Fix", { why: moveProblemText(why) })); return true; }
  app.movesChecked = true;
  ui.notifications.warn(loc("TrapMoves.Fix", { why: moveProblemText(why) }));
  app.changeTab("simple", "view");
  app.render({ parts: ["simple"] }).then(() => app.element?.querySelector(".dlo-trap-moves")?.scrollIntoView({ block: "center" }));
  return false;
}
