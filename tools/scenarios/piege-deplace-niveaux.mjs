/**
 * TRP-248, TRP-251 to TRP-254, TRP-258, TRP-267: levels, and where a creature lands. In the GM's client, then the player's:
 *  1. a lift: the hero of the Cellar set on the Hall's floor, no damage; the player's screen follows;
 *  2. two creatures fall where one already stands: each on its own free square, the one below untouched;
 *  3. a given level; deleted since: nobody moves, the GM is told, the trap's damage is dealt;
 *  4. walking onto the trap to be thrown and come back on it: once, never in a loop;
 *  5. a trapped door: whoever opens it falls;
 *  6. the same fall with a square taken on a hexagonal and on a gridless scene.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

const TAKEN = `
  await put(hero(), 1000, 700, args.lower, 0); await put(walker(), 1000, 700); await moving({ dir: "down", to: "below" }); await launches("utility");
  const own = at(walker()), below = at(hero()), r = await fire([walker()]);`;

export default {
  name: "loot — TRP-248 to TRP-254: a trap between two levels, squares taken, a level deleted, no loop, the three grids",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, levels");
    if ( !set ) return;
    const { s, gm } = set, show = v => JSON.stringify(v);
    const level = () => ctx.asPlayer(`return canvas.level?.id ?? null;`, s);

    await gm(`await put(hero(), 1000, 1000, args.lower, 0); await wait(2000); return true;`);
    const was = await level();
    const lift = await gm(`await moving({ dir: "up", to: "above" }); await launches("utility"); const hp = hpOf(hero()), r = await fire([hero()]); return { ...r, hp, at: at(hero()) };`);
    const now = await level();
    ctx.expect(lift.at.l === s.upper && lift.at.e === 20 && lift.at.x === 1000 && !lift.falls.length && lift.at.hp === lift.hp && !lift.at.prone, `a lift: on the floor above, unharmed (${show(lift)})`);
    ctx.expect(was === s.lower && now === s.upper, `the player's screen follows it up (${show([was, now])})`);

    const taken = await gm(`${TAKEN} return { ...r, own, below, at: at(walker()), under: at(hero()) };`);
    ctx.log(`taken: ${show(taken)}`);
    ctx.expect(taken.at.e === 0 && Math.max(Math.abs(taken.at.x - 1000), Math.abs(taken.at.y - 700)) === 100 && taken.falls.length === 1, "its square taken: the next one");
    ctx.expect(show(taken.under) === show(taken.below), "the creature below is untouched");

    const gone = await gm(`
      const [deep] = await scene.createEmbeddedDocuments("Level", [{ name: "Pit", elevation: { bottom: -30, top: 0 } }]); await put(walker(), 1000, 700);
      await moving({ dir: "down", to: "level", level: deep.id }); const first = await fire([walker()]), down = at(walker());
      await put(walker(), 1000, 700); await walker().actor.update({ "system.attributes.hp.value": 300 }); await scene.deleteEmbeddedDocuments("Level", [deep.id]); await wait(1500);
      await launches("damage", { damage: HURT(6) }); await moving({ dir: "down", to: "level", level: deep.id }); const then = await fire([walker()]);
      return { first, down, deep: deep.id, then, at: at(walker()), told: text("TrapMoves.LevelGone").split("}")[1].slice(0, 30) };`);
    ctx.log(`given level: ${show(gone)}`);
    ctx.expect(gone.down.l === gone.deep && gone.down.e === -30 && gone.first.falls[0]?.roll.startsWith("5d6"), "a given level, two floors down: 50 ft");
    ctx.expect(gone.at.e === 20 && gone.at.hp === 294 && gone.then.notes.includes(gone.told), "that level deleted: nobody moves, the GM is told, the trap still hurts");

    const loop = await gm(`await put(walker(), 1000, 400); await moving({ dir: "up", feet: 15 }); await launches("damage", { damage: HURT(1) }); await h().update({ rearm: "time", delay: 0 });
      return { ...(await during(async () => { await walker().move([{ x: 400, y: 400, action: "walk" }]); await wait(7000); return at(walker()); }, 500)) };`);
    ctx.log(`loop: ${show(loop)}`);
    ctx.expect(loop.moved.length === 1 && loop.falls.length === 1 && loop.result.x === 400, `thrown up and back on the trap: once (${loop.moved.length})`);

    const door = await gm(`await put(walker(), 1000, 700); const move = { dir: "down", to: "below", level: "", feet: null, always: false, counted: null };
      const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [1400, 600, 1400, 800], door: 1, levels: [args.upper], flags: { [L]: { trap: { enabled: true, actor: args.darts, move } } } }]);
      const r = await during(() => fireTrap(trapHandle(wall), walker())); await wall.delete(); return { ...r, at: at(walker()) };`);
    ctx.expect(door.at.e === 0 && door.at.l === s.lower && door.falls.length === 1, `a trapped door: whoever opens it falls (${show(door)})`);

    for ( const [name, type] of [["hexagonal", "HEXODDR"], ["gridless", "GRIDLESS"]] ) {
      const r = await gm(`await scene.update({ "grid.type": CONST.GRID_TYPES[args.type] }); await until(() => canvas.ready && !canvas.loading, 15000); await wait(1000);
        await put(hero(), 1000, 1000, args.lower, 0); const spot = hero().getSnappedPosition(hero()._source); await put(hero(), spot.x, spot.y, args.lower, 0);
        await put(walker(), spot.x, spot.y); await moving({ dir: "down", to: "below" }); await launches("utility");
        const r = await fire([walker()]), a = at(walker()); return { ...r, at: a, far: Math.hypot(a.x - spot.x, a.y - spot.y), snapped: [walker().getSnappedPosition(a)].every(p => Math.hypot(p.x - a.x, p.y - a.y) < 2) };`, { type });
      ctx.expect(r.at.e === 0 && r.far > 50 && r.far < 130 && r.snapped && r.falls.length === 1, `${name}: the nearest free place (${show([r.far, r.at, r.notes])})`);
    }
  }
};
