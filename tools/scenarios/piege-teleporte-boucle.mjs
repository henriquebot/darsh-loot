/**
 * TRP-258: a teleport that ends on something. In the GM's client:
 *  1. two teleport traps facing each other, always armed: a creature walking onto the first goes to the second, comes back, and stops;
 *  2. the rest of its walk is given up: it does not walk on from the arrival;
 *  3. an arrival in a hazard: the hazard strikes.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";
import { ARRIVAL } from "../lib/trap-arrival-page.mjs";

export default {
  name: "loot — TRP-258: two teleport traps facing each other, an arrival in a hazard: no endless loop",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap teleports, loop");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(ARRIVAL + code, extra), show = v => JSON.stringify(v);

    const loop = await gm(`await launches("utility"); await h().update({ rearm: "time", delay: 0 }); await moving({ dir: "away", place: placeAt(1450, 1050) });
      const actor = game.actors.get(trap().actorId), { token: far } = await drop("Actor", actor.uuid, 1450, 1050); await until(() => autoRegionOf(far));
      const one = args.trap; args.trap = far.id; await launches("utility"); await h().update({ rearm: "time", delay: 0 }); await moving({ dir: "away", place: placeAt(450, 450) }); args.trap = one;
      await put(walker(), 800, 400); const places = [], hook = Hooks.on("moveToken", (t, m) => { if ( t.id === args.walker ) places.push([m.destination.x, m.destination.y, m.passed.waypoints.at(-1)?.action]); });
      const r = await during(async () => { await walker().move([{ x: 200, y: 400, action: "walk" }]); await wait(9000); }, 500); Hooks.off("moveToken", hook); return { places, moved: r.moved.length, at: at(walker()), far: far.id, notes: r.notes };`);
    ctx.log(`loop: ${show(loop)}`);
    ctx.expect(loop.moved === 2 && loop.at.x === 400 && loop.at.y === 400, `there, back, and no more; the walk goes no further (${loop.moved}, ${show(loop.at)})`);

    const hazard = await gm(`await trapHandle(scene.tokens.get(args.far)).update({ rearm: "gm", armed: false }); await wait(500); const gas = await Actor.create({ name: "DAS gas", type: "npc", flags: { [L]: { test: true } }, items: [{ name: "Gas", type: "feat", system: { activities: { dasGas0000000000: { _id: "dasGas0000000000", type: "damage", damage: HURT(7) } } } }] });
      await scene.createEmbeddedDocuments("Region", [{ name: "DAS gas", levels: [args.upper], shapes: [{ type: "rectangle", x: 1400, y: 1000, width: 200, height: 200 }], behaviors: [{ type: L + ".trap", name: "DAS gas", system: { variant: "hazard", actor: gas.uuid, hidden: { enabled: false } } }] }]); await wait(800);
      await put(walker(), 800, 400); const before = at(walker()); await h().update({ armed: true, triggeredAt: null }); const r = await fire([walker()], 6000), after = at(walker()); await gas.delete(); return { before, after, notes: r.notes };`, { far: loop.far });
    ctx.expect(hazard.after.x === 1400 && hazard.before.hp - hazard.after.hp === 7, `an arrival in a hazard: it strikes (${show(hazard)})`);
  }
};
