/**
 * TRP-248: a creature down a pit. Its token is marked: Foundry draws by elevation, and a creature lower than the floor of its level would go
 * under that level's image; the mark has it drawn on that floor (runtime/trap-pit.mjs), its elevation untouched.
 *
 * When that level has another one further down, nothing in the scene says that the pit has a bottom: for dnd5e the creature is in the air,
 * « Falling », and it would drop again (documents/token.mjs `_isFalling`). An effect of ours holds it there, by dnd5e's own immunity to
 * falling — the engine does the same for a climber. Both go as soon as the creature is out.
 */
import { MODULE_ID, loc } from "../shared.mjs";
import { IN_PIT, floorsAt, groundAt } from "./trap-ground.mjs";

const NEAR = 0.01;

const levelOf = token => token.parent.levels.get(token._source.level) ?? token.parent.initialLevel;
const mine = actor => actor?.effects.filter(e => e.getFlag(MODULE_ID, IN_PIT)) ?? [];

/** Would nothing hold a creature at this height, over this point? */
export const needsBottom = (scene, point, elevation) => floorsAt(scene, point).some(z => z < elevation - NEAR);

/** The mark is no step of its own for Ctrl+Z (`isUndo`: Foundry does not record it): taking back the fall is enough. */
const marked = token => !!token.flags?.[MODULE_ID]?.[IN_PIT];
const mark = (token, value) => token.update({ flags: { [MODULE_ID]: { [IN_PIT]: value } } }, { isUndo: true });

/** Is there anything of ours to take away from this creature once it is out? */
export const inPit = token => marked(token) || (mine(token.actor).length > 0);

/**
 * Before it gets to the bottom.
 * @param {TokenDocument} token
 * @param {{ bottom?: boolean }} [options]   `bottom`: nothing but us holds it there — once « Falling », the engine may already make it fall
 */
export async function enterPit(token, { bottom=false }={}) {
  if ( !marked(token) ) await mark(token, true);
  if ( bottom ) await hold(token);
}

async function hold(token) {
  const { actor } = token, held = mine(actor);
  if ( held.some(e => e.getFlag(MODULE_ID, IN_PIT) === token.uuid) ) return;
  if ( held.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", held.map(e => e.id));
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: loc("TrapMoves.InPit.name"), img: "icons/svg/cave.svg", description: `<p>${loc("TrapMoves.InPit.description")}</p>`,
    system: { changes: [{ key: "system.traits.ci.value", type: "add", value: "falling" }] },
    flags: { [MODULE_ID]: { [IN_PIT]: token.uuid } }
  }]);
}

/** Below the floor of its level? On that floor, on another level or over a hole of that floor, it is out. */
function below(token) {
  return token._source.elevation < groundAt(token.parent, levelOf(token), token.getCenterPoint(token._source)) - NEAR;
}

/** The height this token is drawn at: on the floor of its level while it is down a pit dug in it. */
export function drawnAt(token) {
  const { elevation, parent: scene } = token;
  if ( !marked(token) ) return elevation;
  const level = levelOf(token), { bottom } = level.elevation;
  return Math.max(elevation, Number.isFinite(bottom) ? bottom : elevation, groundAt(scene, level, token.getCenterPoint(token._source)));
}

/** Takes the mark and the effect away once this token is out of its pit; the effect also when the actor is played by another token. */
export async function leavePit(token, { gone=false }={}) {
  // Its own sheet went with it.
  if ( gone && !token.actorLink ) return;
  if ( !gone && marked(token) && !below(token) ) await mark(token, new foundry.data.operators.ForcedDeletion());
  const { actor } = token, left = mine(actor).filter(e => {
    const own = e.getFlag(MODULE_ID, IN_PIT) === token.uuid;
    return gone ? own : (!own || !below(token));
  });
  if ( left.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", left.map(e => e.id));
}
