/**
 * TRP-252, TRP-267: where a creature lands: its own square, else the nearest one it fits in. Pure: the grid is given by its step and its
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
