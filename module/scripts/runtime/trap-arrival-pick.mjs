/**
 * TRP-255, TRP-257: the GM's hand gives an arrival on the scene — a banner at the top, a click for one square, a drag for a zone. Nothing is
 * written here. A right click or Escape gives up; the right button held moves the view. The level may be changed meanwhile: the arrival is
 * on the level shown. One banner at a time with the quick zones (runtime/trap-quick-state.mjs), whose way of taking the mouse this is.
 */
import { loc } from "../shared.mjs";
import { ARRIVAL_COLOR } from "../core/trap-draw.mjs";
import { arrivalOutline, arrivalProblem, placeBetween } from "../adapter/trap-arrival.mjs";
import { route } from "./router.mjs";
import { giveUpQuickZones, holdQuickZones, quickZonesOpen, releaseQuickZones } from "./trap-quick-state.mjs";
import { giveUpDrawing } from "./trap-zones.mjs";
import { giveUpPick } from "./pick.mjs";
import { trapPieceGraphics } from "./trap-piece-draw.mjs";

const WHY = { outside: "TrapMoves.Pick.outside", wall: "TrapMoves.Pick.wall", noFloor: "TrapMoves.Pick.noFloor" };

/** The choice waiting on this client: `{ uuid, place }` — the trap it is for, what is drawn under the hand —, or null (read by the scenarios). */
export const arrivalPickState = () => { const mine = quickZonesOpen()?.arrival; return mine ? { uuid: mine.uuid, place: mine.shown } : null; };

/**
 * GM: waits for an arrival on the viewed scene.
 * @param {{ uuid: string, name: string, later?: boolean }} trap   `later`: just dropped, its arrival may be given later
 * @returns {Promise<object|null>}   core/trap-moves.mjs `place`; null: given up
 */
export function pickArrival({ uuid, name, later=false }) {
  if ( !canvas.ready ) return Promise.resolve(null);
  giveUpDrawing();
  giveUpPick();
  canvas.regions._cancelPlacement?.();
  return new Promise(resolve => {
    const mine = { uuid, scene: canvas.scene, from: null, right: null, shown: null, art: null };
    const on = { pointerdown: e => onDown(mine, e), pointerup: e => onUp(mine, e), pointermove: e => onMove(mine, e), keydown: e => onKey(mine, e), contextmenu: block };
    const bar = bannerOf({ name, later }, () => mine.done(null));
    const held = { arrival: mine, close: () => mine.done(null) };
    mine.done = place => {
      if ( mine.over ) return;
      mine.over = true;
      for ( const [type, fn] of Object.entries(on) ) if ( type !== "contextmenu" ) window.removeEventListener(type, fn, true);
      setTimeout(() => window.removeEventListener("contextmenu", block, true), 300);   // the one of the right click that gave up comes after it
      canvas.app?.view?.classList.remove("dlo-picking");
      bar.remove();
      clear(mine);
      releaseQuickZones(held);
      resolve(place);
    };
    holdQuickZones(held);
    for ( const [type, fn] of Object.entries(on) ) window.addEventListener(type, fn, true);
    canvas.app.view.classList.add("dlo-picking");
    document.body.append(bar);
  });
}

function bannerOf({ name, later }, giveUp) {
  const bar = document.createElement("div"), text = document.createElement("span"), no = document.createElement("button");
  bar.className = "dlo-loot dlo-scene-edit-bar dlo-zones-bar dlo-arrival-bar";
  text.setAttribute("role", "status");
  text.textContent = loc(later ? "TrapMoves.Pick.AskLater" : "TrapMoves.Pick.Ask", { name });
  no.type = "button";
  no.dataset.zones = "cancel";
  no.innerHTML = `<i class="fa-solid ${later ? "fa-clock" : "fa-xmark"}" inert></i> `;
  no.append(loc(later ? "TrapMoves.Pick.Later" : "TrapMoves.Pick.Cancel"));
  no.addEventListener("click", giveUp);
  bar.append(text, no);
  return bar;
}

/* -------------------------------------------- */
/*  The mouse and the keys                      */
/* -------------------------------------------- */

const onScene = event => event.target === canvas.app.view;
const pointOf = event => canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
/** How far the right button may slip and still be a click (px). */
const SLIP = 5;

function take(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}
const block = event => { if ( onScene(event) ) take(event); };

function onDown(mine, event) {
  if ( !onScene(event) || !canvas.ready || ![0, 2].includes(event.button) ) return;
  take(event);
  if ( event.button === 2 ) mine.right = { x: event.clientX, y: event.clientY, far: 0 };
  else mine.from = pointOf(event);
}

function onUp(mine, event) {
  if ( (event.button === 2) && mine.right ) {
    const { far } = mine.right;
    mine.right = null;
    take(event);
    if ( far < SLIP ) mine.done(null);
  } else if ( (event.button === 0) && mine.from ) {
    const { from } = mine;
    mine.from = null;
    take(event);
    give(mine, from, pointOf(event));
  }
}

function onMove(mine, event) {
  if ( !canvas.ready ) return;
  // The core plays a move again after each pan, with no button held: a real one has -1 as its `button`.
  if ( mine.right && !event.buttons && (event.button === 0) ) return take(event);
  if ( !(event.buttons & 2) ) mine.right = null;
  if ( !(event.buttons & 1) ) mine.from = null;   // released outside the window
  if ( mine.right ) {
    const { x, y, far } = mine.right, { pivot, scale } = canvas.stage, dx = event.clientX - x, dy = event.clientY - y;
    mine.right = { x: event.clientX, y: event.clientY, far: far + Math.hypot(dx, dy) };
    canvas.pan({ x: pivot.x - (dx / scale.x), y: pivot.y - (dy / scale.y) });
    return take(event);
  }
  if ( !onScene(event) ) return clear(mine);
  const at = pointOf(event);
  draw(mine, placeBetween(canvas.scene, canvas.level.id, mine.from ?? at, at));
  take(event);
}

function onKey(mine, event) {
  if ( event.key !== "Escape" ) return;
  take(event);
  mine.done(null);
}

/** The button released: the arrival, or why not — and the choice goes on. */
function give(mine, from, to) {
  const place = placeBetween(canvas.scene, canvas.level.id, from, to), why = arrivalProblem(canvas.scene, place);
  if ( why ) return void ui.notifications.warn(loc(WHY[why]));
  mine.done(place);
}

/* -------------------------------------------- */
/*  What is under the hand                      */
/* -------------------------------------------- */

function clear(mine) {
  if ( mine.art && !mine.art.destroyed ) mine.art.destroy({ children: true });
  mine.art = mine.shown = null;
}

function draw(mine, place) {
  if ( JSON.stringify(place) === JSON.stringify(mine.shown) ) return;
  clear(mine);
  mine.shown = place;
  if ( PIXI.smooth?.SmoothGraphics ) mine.art = canvas.interface.addChild(trapPieceGraphics([arrivalPiece(canvas.scene, place)], []));
}

/** An arrival as the GM's drawing of the traps shows it: a full line, a flat fill, its name. */
export const arrivalPiece = (scene, place) => ({ role: "arrival", color: ARRIVAL_COLOR, halo: null, state: "edit", style: "solid", label: loc("TrapMoves.Arrival"),
  polygons: arrivalOutline(scene, place) });

export function registerArrivalPick() {
  const choosing = () => quickZonesOpen()?.arrival ?? null;
  route("canvasTearDown", "arrival: another level, or the scene is left", () => { const mine = choosing(); if ( mine ) { clear(mine); mine.from = mine.right = null; } });
  route("canvasReady", "arrival: another level, or the scene is left", () => {
    const mine = choosing();
    if ( mine && (canvas.scene !== mine.scene) ) giveUpQuickZones();
    else if ( mine ) canvas.app.view.classList.add("dlo-picking");
  });
  // The trap went meanwhile: nothing to choose for.
  for ( const type of ["Token", "Wall", "Region", "RegionBehavior"] ) route(`delete${type}`, "arrival: its trap is gone", () => {
    const mine = choosing();
    if ( mine && !fromUuidSync(mine.uuid, { strict: false }) ) giveUpQuickZones();
  });
}
