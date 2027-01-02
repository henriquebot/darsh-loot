/**
 * TRP-248: on the active GM's client, a creature that leaves its pit (climbed out, moved by hand, gone to another scene) is held no more.
 * On every client, a creature down a pit is drawn on the floor of its level, not under that level's image.
 */
import { MODULE_ID, log } from "../shared.mjs";
import { route } from "./router.mjs";
import { awaitsPit } from "./trap-send.mjs";
import { IN_PIT } from "../adapter/trap-ground.mjs";
import { drawnAt, inPit, leavePit } from "../adapter/trap-pit.mjs";

const PLACE = ["x", "y", "elevation", "level"];

function check(token, options) {
  // Its fall is held back: it is still at the edge, and is to be held when it gets down.
  if ( !game.users.activeGM?.isSelf || !inPit(token) || awaitsPit(token) ) return;
  leavePit(token, options).catch(err => log.warn(`${token.name}: still held in its pit:`, err.message));
}

/** Foundry has just given the image the token's own elevation. */
function onRefreshToken(token) {
  const { mesh } = token;
  if ( !mesh || mesh.destroyed || !token.document.flags?.[MODULE_ID]?.[IN_PIT] ) return;
  const z = drawnAt(token.document);
  if ( mesh.elevation !== z ) mesh.elevation = z;
}

export function registerTrapPit() {
  route("refreshToken", "trap: drawn in its pit", onRefreshToken);
  route("updateToken", "trap: out of its pit", (token, changes) => {
    if ( foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) ) token.object?.renderFlags.set({ refreshElevation: true });
    if ( PLACE.some(key => key in changes) ) check(token);
  });
  route("createToken", "trap: out of its pit", token => check(token));
  route("deleteToken", "trap: out of its pit", token => check(token, { gone: true }));
}
