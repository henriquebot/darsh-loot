/**
 * TRP-252, TRP-256, TRP-267: where a creature lands: its own square, or the place it is sent to, else the nearest one it fits in. Pure: the grid is given by its step and its
 * snapping, and whether a place is good by `fits`.
 */

/**
 * The places around a point, the nearest first, itself left out.
 * @param {{ x: number, y: number }} start   the creature's corner
 * @param {object} grid
 * @param {{ x: number, y: number }} grid.step   squares: one square; hexes: half of one, so that none is missed; no grid: one grid size
 * @param {number} grid.reach                 how far, in pixels
 * @param {(p: object) => object} grid.snap   on the grid (the point itself without one)
 */
export function placesAround(start, { step, reach, snap }) {
  const found = new Map(), nx = Math.ceil(reach / step.x), ny = Math.ceil(reach / step.y);
  for ( let i = -nx; i <= nx; i++ ) for ( let j = -ny; j <= ny; j++ ) {
    if ( !i && !j ) continue;
    const p = snap({ x: start.x + (i * step.x), y: start.y + (j * step.y) }), x = Math.round(p.x), y = Math.round(p.y);
    const far = Math.hypot(x - start.x, y - start.y);
    if ( (far > 1) && (far <= reach + 1) ) found.set(`${x},${y}`, { x, y, far });
  }
  return [...found.values()].sort((a, b) => (a.far - b.far) || (a.y - b.y) || (a.x - b.x));
}

/**
 * @param {{ x: number, y: number }} start
 * @param {object} grid      `placesAround`
 * @param {(p: { x: number, y: number }, own: boolean) => boolean} fits   `own`: its own square
 * @returns {{ x: number, y: number, aside: boolean }|null}   null: nowhere within reach
 */
export function landingPlace(start, grid, fits) {
  if ( fits(start, true) ) return { x: start.x, y: start.y, aside: false };
  const place = placesAround(start, grid).find(p => fits(p, false));
  return place ? { x: place.x, y: place.y, aside: true } : null;
}

/** How far a point is from a place, 0 inside it. */
const farFrom = ({ x, y }, a) => Math.hypot(Math.max(a.x - x, 0, x - (a.x + a.width)), Math.max(a.y - y, 0, y - (a.y + a.height)));

/**
 * TRP-255, TRP-256: the corners a creature sent to a place may have, in the order they are tried. A point: the nearest first. A zone: those
 * that hold it whole, drawn at random, then the nearest.
 * @param {{ x: number, y: number, width: number, height: number }} area   a point when it has no size
 * @param {{ width: number, height: number }} size                       the creature's
 * @param {object} grid      `placesAround`; `reach` is counted from the area to the nearest square of the creature
 * @param {(p: object) => object} grid.center                            the middle of the creature there
 * @param {number} grid.size                                             one square
 * @param {() => number} [random]
 * @returns {{ x: number, y: number, aside: boolean }[]}                 `aside`: beside the place, not on it
 */
export function arrivalPlaces(area, size, { step, reach, snap, center, size: square }, random=Math.random) {
  const found = new Map(), zone = (area.width > 0) || (area.height > 0), near = 1, large = Math.max(0, (Math.max(size.width, size.height) - square) / 2);
  const nx = Math.ceil((area.width + (2 * reach) + (2 * size.width)) / step.x), ny = Math.ceil((area.height + (2 * reach) + (2 * size.height)) / step.y);
  const from = { x: area.x - reach - (1.5 * size.width), y: area.y - reach - (1.5 * size.height) };
  for ( let i = 0; i <= nx; i++ ) for ( let j = 0; j <= ny; j++ ) {
    const p = snap({ x: from.x + (i * step.x), y: from.y + (j * step.y) }), x = Math.round(p.x), y = Math.round(p.y), key = `${x},${y}`;
    if ( found.has(key) ) continue;
    const c = center({ x, y }), far = farFrom(c, area), left = c.x - (size.width / 2), top = c.y - (size.height / 2);
    if ( far > reach + large + near ) continue;
    const whole = zone && (far === 0) && (left >= area.x - near) && (top >= area.y - near) && (left + size.width <= area.x + area.width + near) && (top + size.height <= area.y + area.height + near);
    const on = zone ? (far === 0) : ((Math.abs(c.x - area.x) <= (size.width / 2) + near) && (Math.abs(c.y - area.y) <= (size.height / 2) + near));
    found.set(key, { x, y, far, draw: whole ? random() : 1, aside: !on });
  }
  return [...found.values()].sort((a, b) => (a.draw - b.draw) || (a.far - b.far) || (a.y - b.y) || (a.x - b.x)).map(({ x, y, aside }) => ({ x, y, aside }));
}
