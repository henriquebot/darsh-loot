/**
 * TRP-248 to TRP-251: how far a creature falls or rises. Pure: heights only, all in the scene's unit. The place on the ground is
 * core/trap-landing.mjs.
 */

const NEAR = 1e-6;
const highest = list => (list.length ? Math.max(...list) : null);

/**
 * @param {object} o
 * @param {{ dir: "down"|"up", to: string }} o.move
 * @param {number|null} o.by        the distance, for « so many feet »
 * @param {number} o.elevation      the creature's feet now
 * @param {number} o.ground         the floor under it
 * @param {number} o.height         its own height
 * @param {number[]} o.floors       every floor above or below this square
 * @param {number|null} o.goal      the floor of the level given, or of the next one; null: no such level
 * @param {boolean} o.flies         it does not fall (TRP-250)
 * @returns {{ way: "fall"|"lift"|"throw"|"rise"|"stay", elevation?: number, distance?: number, top?: number, floor?: boolean, why?: string }}
 *   `way`: "throw": up to `top`, then back down; "rise": up, and it stays there; "stay": `why`; `floor`: it stands on a floor there
 */
export function planHeight({ move, by, elevation, ground, height, floors, goal, flies }) {
  const stay = why => ({ way: "stay", why });
  // The floor it stands on opens under it; one in a pit already is below the floor of its level.
  const from = Math.min(elevation, ground);
  if ( move.dir === "down" ) {
    if ( flies ) return stay("flies");
    const under = highest(floors.filter(z => z < from - NEAR));
    const to = (move.to === "level") ? goal : (move.to === "below") ? under : Math.max(from - by, under ?? -Infinity);
    if ( to === null ) return stay("noBelow");
    if ( to > elevation - NEAR ) return stay("notLower");
    return { way: "fall", elevation: to, distance: elevation - to, floor: (move.to !== "feet") || (to === under) };
  }
  if ( move.to !== "feet" ) {
    if ( goal === null ) return stay("noAbove");
    return (goal < elevation + NEAR) ? stay("notHigher") : { way: "lift", elevation: goal, distance: goal - elevation, floor: true };
  }
  const ceiling = Math.min(...floors.filter(z => z > elevation + NEAR), Infinity);
  const top = Math.min(elevation + by, ceiling - height);
  if ( top < elevation + NEAR ) return stay("ceiling");
  return flies ? { way: "rise", elevation: top, distance: top - elevation, floor: false }
    : { way: "throw", top, elevation: from, distance: top - from, floor: true };
}
