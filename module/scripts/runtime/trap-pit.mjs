/** TRP-248: on the active GM's client, a creature that leaves its pit (climbed out, moved by hand, gone to another scene) is held no more. */
import { log } from "../shared.mjs";
import { route } from "./router.mjs";
import { awaitsMove } from "./trap-send.mjs";
import { heldInPit, leavePit } from "../adapter/trap-pit.mjs";

const PLACE = ["x", "y", "elevation", "level"];

function check(token, options) {
  // Its fall is held back: it is still at the edge, and is to be held when it gets down.
  if ( !game.users.activeGM?.isSelf || !heldInPit(token.actor) || awaitsMove(token) ) return;
  leavePit(token, options).catch(err => log.warn(`${token.name}: still held in its pit:`, err.message));
}

export function registerTrapPit() {
  route("updateToken", "trap: out of its pit", (token, changes) => { if ( PLACE.some(key => key in changes) ) check(token); });
  route("createToken", "trap: out of its pit", token => check(token));
  route("deleteToken", "trap: out of its pit", token => check(token, { gone: true }));
}
