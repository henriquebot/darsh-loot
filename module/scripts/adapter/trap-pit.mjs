/**
 * TRP-248: a creature down a pit dug in the floor of a level that has another one further down. Nothing in the scene says that the pit has
 * a bottom: for dnd5e that creature is in the air, « Falling », and it would drop again (documents/token.mjs `_isFalling`). An effect of
 * ours holds it there, by dnd5e's own immunity to falling — the engine does the same for a climber. It goes as soon as the creature is out.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { floorsAt, groundAt } from "./trap-ground.mjs";

const NEAR = 0.01;
const FLAG = "inPit";

const levelOf = token => token.parent.levels.get(token._source.level) ?? token.parent.initialLevel;
const mine = actor => actor?.effects.filter(e => e.getFlag(MODULE_ID, FLAG)) ?? [];

/** Would nothing hold a creature at this height, over this point? */
export const needsBottom = (scene, point, elevation) => floorsAt(scene, point).some(z => z < elevation - NEAR);

/** Is this creature held at the bottom of a pit by us? */
export const heldInPit = actor => mine(actor).length > 0;

/** Holds it at the bottom, before it gets there: once « Falling », the engine may already make it fall. */
export async function enterPit(token) {
  const { actor } = token, held = mine(actor);
  if ( held.some(e => e.getFlag(MODULE_ID, FLAG) === token.uuid) ) return;
  if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held.map(e => e.id));
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: loc("TrapMoves.InPit.name"), img: "icons/svg/cave.svg", description: `<p>${loc("TrapMoves.InPit.description")}</p>`,
    system: { changes: [{ key: "system.traits.ci.value", type: "add", value: "falling" }] },
    flags: { [MODULE_ID]: { [FLAG]: token.uuid } }
  }]);
}

/** Below the floor of its level? On that floor, on another level or over a hole of that floor, it is out. */
function below(token) {
  return token._source.elevation < groundAt(token.parent, levelOf(token), token.getCenterPoint(token._source)) - NEAR;
}

/** Takes the effect away once this token is out of its pit; also when the actor is played by another token. */
export async function leavePit(token, { gone=false }={}) {
  const { actor } = token, left = mine(actor).filter(e => {
    const own = e.getFlag(MODULE_ID, FLAG) === token.uuid;
    return gone ? own : (!own || !below(token));
  });
  if ( left.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", left.map(e => e.id));
}
