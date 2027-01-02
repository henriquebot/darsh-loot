/**
 * The quick zones (runtime/trap-quick-zones.mjs) or the arrival being chosen (runtime/trap-arrival-pick.mjs) on this client, known to the other gestures that take the mouse and to the drawings,
 * without importing them: one banner at a time (TRP-229).
 */
let current = null;

/** What is open: `{ uuid, close }`, or null; `uuid`: the trap whose squares are drawn by it. */
export const quickZonesOpen = () => current;

/** Opens for a trap: another one still open is given up. */
export function holdQuickZones(held) {
  current?.close();
  current = held;
}

/** Another gesture takes the mouse, or the scene goes: nothing is written. */
export const giveUpQuickZones = () => current?.close();

/** It is over (called by its own `close`). */
export function releaseQuickZones(held) {
  if ( current === held ) current = null;
}
