/**
 * TRP-256, TRP-259, TRP-267: several creatures sent to one place. In the GM's client:
 *  1. one square, already taken: three creatures, one Large, each on free squares of its own, the one there untouched;
 *  2. a zone: each on a square of it; the Large one whole inside; the same gone off several times: not always the same squares;
 *  3. a flying creature keeps its height above the floor of the arrival, in the Hall then in the Cellar;
 *  4. hexes, no grid: the place chosen, then the nearest free.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";
import { ARRIVAL } from "../lib/trap-arrival-page.mjs";

export default {
  name: "loot — TRP-256, TRP-267: several creatures teleported, a Large one, a square taken, a zone, the three grids",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap teleports several");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(ARRIVAL + code, extra), show = v => JSON.stringify(v);
    Object.assign(s, await gm(`const data = walker().toObject(), more = (name, x, size, over={}) => ({ ...data, _id: undefined, name, x, y: 300, width: size, height: size, ...over });
      const [large, other, fly] = await scene.createEmbeddedDocuments("Token", [more("Large", 800, 2), more("Other", 1100, 1), more("Flyer", 1300, 1, { elevation: 30 })]);
      await fly.actor.update({ "system.attributes.movement.fly": "30", "system.attributes.movement.hover": true }); await launches("utility"); await wait(500); return { large: large.id, other: other.id, flyer: fly.id };`));
    const HERE = `const large = scene.tokens.get(args.large), other = scene.tokens.get(args.other), flyer = scene.tokens.get(args.flyer);
      const home = async () => { await put(walker(), 700, 300); await put(large, 800, 300); await put(other, 1100, 300); };
      const cells = t => t.getOccupiedGridSpaceOffsets({ ...t._source }).map(o => o.i + "," + o.j);`;

    const one = await gm(`${HERE} await home(); await put(hero(), 1000, 900); await moving({ dir: "away", place: placeAt(1050, 950) }); const r = await fire([walker(), large, other]);
      return { notes: r.notes, moved: r.moved.length, hero: at(hero()), places: [hero(), walker(), large, other].map(cells), at: [walker(), large, other].map(at) };`);
    ctx.log(`one square: ${show(one)}`);
    const all = one.places.flat(), near = one.at.every(p => Math.max(Math.abs(p.x - 1000), Math.abs(p.y - 900)) <= 200);
    ctx.expect(new Set(all).size === all.length && all.length === 7 && one.moved === 3 && near, "a square taken: each on free squares of its own, beside it, the Large one on four");
    ctx.expect(one.hero.x === 1000 && one.hero.y === 900, "the one who was there has not moved");

    const zone = await gm(`${HERE} await put(hero(), 700, 1200); await moving({ dir: "away", place: placeAt(1000, 800, 500, 300) }); const runs = [];
      for ( let k = 0; k < 4; k++ ) { await home(); await h().update({ armed: true, triggeredAt: null }); await fire([walker(), large, other], 300); runs.push({ cells: [walker(), large, other].map(cells), at: [walker(), large, other].map(t => [t._source.x, t._source.y, t._source.width]) }); } return runs;`);
    ctx.log(`zone: ${show(zone)}`);
    ctx.expect(zone.every(r => r.at.every(([x, y, w]) => x >= 1000 && y >= 800 && x + w * 100 <= 1500 && y + w * 100 <= 1100)), "a zone: each whole inside it");
    ctx.expect(zone.every(r => new Set(r.cells.flat()).size === 6) && new Set(zone.map(r => show(r.at))).size > 1, "never on the same square, and drawn at random");

    const fly = await gm(`${HERE} await put(flyer, 1300, 300, args.upper, 30); await moving({ dir: "away", place: placeAt(1050, 950) }); await fire([flyer], 500); const hall = at(flyer);
      await put(flyer, 1300, 300, args.upper, 30); await moving({ dir: "away", place: placeAt(1050, 950, 0, 0, args.lower) }); const r = await fire([flyer], 500); return { hall, cellar: at(flyer), falls: r.falls.length };`);
    ctx.expect(fly.hall.e === 30 && fly.cellar.e === 10 && fly.cellar.l === s.lower && !fly.cellar.falling && !fly.falls, `a flyer 10 ft up stays 10 ft above the floor (${show(fly)})`);

    for ( const [name, type] of [["hexagonal", "HEXODDR"], ["gridless", "GRIDLESS"]] ) {
      const r = await gm(`${HERE} await scene.update({ "grid.type": CONST.GRID_TYPES[args.type] }); await until(() => canvas.ready && !canvas.loading, 15000); await wait(1000); await home();
        const { placeBetween } = await import(S + "adapter/trap-arrival.mjs"), place = placeBetween(scene, args.upper, { x: 1040, y: 950 }, { x: 1040, y: 950 }); await moving({ dir: "away", place });
        await fire([walker(), other], 500); const c = t => t.getCenterPoint(t._source), far = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y)); return { place, first: far(c(walker()), place), apart: far(c(walker()), c(other)) };`, { type });
      ctx.expect(r.first <= 2 && r.apart >= 85 && r.apart <= 150, `${name}: the first on the place, the other right beside (${show(r)})`);
    }
  }
};
