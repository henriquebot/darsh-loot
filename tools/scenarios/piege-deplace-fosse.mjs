/**
 * TRP-248 (owner, 2027-01-02): a creature that falls in a pit changes its elevation, its level or not. The pit is dug in the Hall (floor at
 * 20 ft), above the Cellar (0 ft). Twice: the floors dnd5e supposes, then two real ones (Surfaces). dnd5e's automatic fall is on. Each time:
 *  1. a 10 ft pit: 10 ft up, same level, one 1d6, Prone, never « Falling », not even when its sheet changes afterwards; its effect says why;
 *  2. another trap, down there: to the level below, for the 10 ft left; the effect is gone;
 *  3. a 5 ft pit, then back on the floor by the GM's hand: the effect is gone, it can fall again;
 *  4. the player's own character: on their screen too, it is seen at the bottom; their step out of it is not a free walk;
 * then: the same character placed by another token is not held by the first one's pit.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

export default {
  name: "loot — TRP-248: a pit above another level, the victim at its real depth",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, pit");
    if ( !set ) return;
    const { s, gm } = set, show = v => JSON.stringify(v);
    const PIT = `const pits = t => t.actor.effects.filter(e => e.getFlag(L, "inPit")).map(e => e.name), immune = t => !!t.actor.system.traits.ci.value.has("falling"), state = t => ({ ...at(t), pits: pits(t), immune: immune(t) });`;
    const was = await gm(`const v = game.settings.get("dnd5e-combat", "autoFall"); await game.settings.set("dnd5e-combat", "autoFall", "always"); await launches("utility"); return v;`);
    ctx.restore(() => gm(`await game.settings.set("dnd5e-combat", "autoFall", args.was); return true;`, { was }));

    for ( const floors of ["supposed", "real"] ) {
      if ( floors === "real" ) {
        const n = await gm(`const d = scene.dimensions, floor = (name, z, level) => ({ name, levels: [level], elevation: { bottom: z, top: z }, shapes: [{ type: "rectangle", x: 0, y: 0, width: d.width, height: d.height }], behaviors: [{ type: "defineSurface", name, system: { placement: "both" } }] });
          await scene.createEmbeddedDocuments("Region", [floor("DAS cellar floor", 0, args.lower), floor("DAS hall floor", 20, args.upper)]); await wait(800); return scene.getSurfaces({ type: "move" }).length;`);
        ctx.expect(n >= 2, `two real floors (${n})`);
      }
      const pit = await gm(`${PIT} await put(walker(), 1000, 700); await walker().actor.update({ "system.attributes.hp.value": 300 }); await moving({ dir: "down", feet: 10 }); const r = await fire([walker()]), fell = state(walker());
        await walker().actor.update({ "system.attributes.hp.value": 250 }); await wait(1500); return { ...r, fell, later: state(walker()) };`);
      ctx.expect(pit.fell.e === 10 && pit.fell.l === s.upper && pit.falls.length === 1 && pit.falls[0].roll.startsWith("1d6") && pit.fell.prone && !pit.fell.falling && pit.fell.pits.length === 1, `${floors} floors, a 10 ft pit: 10 ft down on the same level, one 1d6, Prone (${show(pit)})`);
      ctx.expect(pit.later.e === 10 && !pit.later.falling && pit.later.hp === 250, `its sheet changes: still at the bottom (${show(pit.later)})`);

      const on = await gm(`${PIT} await moving({ dir: "down", to: "below" }); const r = await fire([walker()], 3000); return { ...r, at: state(walker()) };`);
      ctx.expect(on.at.e === 0 && on.at.l === s.lower && on.falls.length === 1 && on.falls[0].roll.startsWith("1d6") && !on.at.pits.length && !on.at.immune, `another trap down there: to the Cellar, for the 10 ft left, held no more (${show(on)})`);

      const out = await gm(`${PIT} await put(walker(), 1000, 700); await moving({ dir: "down", feet: 5 }); const r = await fire([walker()]), down = state(walker()); await put(walker(), 1000, 700); await until(() => !pits(walker()).length, 4000); return { falls: r.falls, down, up: state(walker()) };`);
      ctx.expect(out.down.e === 15 && !out.falls.length && !out.down.falling && out.up.e === 20 && !out.up.pits.length && !out.up.immune, `5 ft, then set back on the floor by the GM: held no more (${show(out)})`);

      await gm(`await put(hero(), 700, 700); return true;`);
      await ctx.asPlayer(`await game.scenes.get(args.scene).view({ level: args.upper }); await new Promise(r => setTimeout(r, 2000)); game.scenes.get(args.scene).tokens.get(args.hero).object?.control(); return true;`, s);
      const mine = await gm(`${PIT} await moving({ dir: "down", feet: 10 }); const r = await fire([hero()], 3000); return { ...r, at: state(hero()) };`);
      const seen = await ctx.asPlayer(`const scene = game.scenes.get(args.scene), me = scene.tokens.get(args.hero), other = scene.tokens.get(args.walker); await new Promise(r => setTimeout(r, 800));
        const before = { level: canvas.level?.id, e: me._source.elevation, visible: !!me.object?.visible, other: !!other.object?.visible, effect: me.actor.effects.filter(e => e.getFlag("darsh-loot", "inPit")).map(e => e.name) };
        const went = await Promise.race([me.move([{ x: me._source.x + 100, y: me._source.y, action: "walk" }]), new Promise(r => setTimeout(() => r("pending"), 4000))]); await new Promise(r => setTimeout(r, 800));
        return { before, went, after: { x: me._source.x, e: me._source.elevation }, warned: document.querySelector("#notifications")?.textContent ?? "", windows: [...document.querySelectorAll("dialog, .application.dialog")].map(e => e.textContent.replace(/\\s+/g, " ").trim().slice(0, 300)) };`, s);
      ctx.expect(mine.at.e === 10 && mine.at.l === s.upper && mine.falls.length === 1 && !mine.at.falling, `the player's character: at the bottom (${show(mine)})`);
      ctx.expect(seen.before.level === s.upper && seen.before.e === 10 && seen.before.visible && seen.before.effect.length === 1, `on the player's screen it is there, and its sheet says so (${show(seen.before)})`);
      ctx.expect(!(seen.after.x === 800 && seen.after.e === 20 && seen.went === true && !seen.windows.length && !seen.warned), `the player's step out of it is not a free walk (${show(seen)})`);
      await ctx.asPlayer(`for ( const a of [...foundry.applications.instances.values()].filter(a => a.element?.matches?.("dialog, .dialog")) ) await a.close(); return true;`, s);
      if ( floors === "supposed" ) await gm(`await put(hero(), 700, 700); await wait(800); return true;`);
    }

    const twin = await gm(`${PIT} if ( !pits(hero()).length ) { await put(hero(), 700, 700); await moving({ dir: "down", feet: 10 }); await fire([hero()]); } const held = pits(hero()).length, linked = hero().actorLink;
      const o = hero().toObject(); delete o._id; const [t] = await scene.createEmbeddedDocuments("Token", [{ ...o, x: 1200, y: 1200, elevation: 20 }]); await until(() => !pits(t).length, 5000); const out = { held, linked, after: pits(t).length }; await t.delete(); return out;`);
    ctx.expect(twin.held === 1 && twin.after === 0, `its character placed again elsewhere: not held there (${show(twin)})`);
  }
};
