/**
 * TRP-239 to TRP-251: a trap that makes its victim fall, or throws it up. At the GM, then on the real client of « claude player »:
 *  1. the player's character walks on the trap: nothing of it is said before; it falls to the level below, one falling roll for the 20 ft,
 *     Hit Points lost once, Prone; the player's screen follows, the GM's does not; the chat says it without a place, the GM is told where;
 *  2. 5 ft: no falling roll; the trap's own damage, the fall counted in it: no falling roll, Prone;
 *  3. rearmed: nobody comes back;
 *  4. a flying creature stays; thrown 15 ft up: one fall only, never « Falling », back on its square;
 *  5. a trap that only moves, with no actor's roll; a hidden creature is not named in the chat.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

export default {
  name: "loot — TRP-240 to TRP-251: a trap that makes its victim fall or throws it up, its damage, who stays, what each side reads",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, fall");
    if ( !set ) return;
    const { s, gm } = set, show = v => JSON.stringify(v);
    const screen = () => ctx.asPlayer(`return { level: canvas.level?.id ?? null, said: [...document.querySelectorAll(".chat-log .message")].slice(-6).map(m => m.textContent.replace(/\\s+/g, " ").trim()),
      names: [...document.querySelectorAll("#tooltip, #token-hud, .dlo-trap-moves")].map(e => e.textContent).join(" "), flag: !!game.scenes.get(args.scene)?.tokens.get(args.trap) };`, s);

    // 1. The player's own step.
    await gm(`await moving({ dir: "down", to: "below" }); await launches("damage", { damage: HURT(3) }); return true;`);
    await ctx.asPlayer(`await game.scenes.get(args.scene).view({ level: args.upper }); await new Promise(r => setTimeout(r, 2500)); return canvas.level?.id ?? null;`, s);
    const before = await screen(), start = await gm(`return at(hero());`);
    const step = gm(`return during(async () => { await until(() => hero()._source.level === args.lower, 20000); await wait(2500); return at(hero()); }, 1500);`);
    await ctx.asPlayer(`const t = game.scenes.get(args.scene).tokens.get(args.hero); await t.move([{ x: 400, y: 400, action: "walk" }]); return true;`, s);
    const fell = await step, after = await screen();
    ctx.log(`player's step: ${show({ start, fell, before: before?.level, after })}`);
    ctx.expect(fell.result.l === s.lower && fell.result.e === 0 && fell.result.x === 400 && fell.result.y === 400, "straight down, to the level below");
    ctx.expect(fell.falls.length === 1 && fell.falls[0].roll.startsWith("2d6"), `one falling roll, for 20 ft (${show(fell.falls)})`);
    ctx.expect(fell.result.prone && !fell.result.falling && (start.hp - fell.result.hp >= 5) && (start.hp - fell.result.hp <= 15), `the trap's 3 and the fall's 2d6, once (${start.hp} → ${fell.result.hp}), Prone`);
    ctx.expect(before?.level === s.upper && after?.level === s.lower, "the player's screen follows");
    ctx.expect((await gm(`return canvas.level?.id ?? null;`)) === s.upper, "the GM's does not");
    ctx.expect(fell.moved.length === 1 && !fell.moved[0].text.includes("Cellar") && after.said.some(t => t.includes(fell.moved[0].text)) && fell.notes.includes("Cellar"), `the chat says it without the place, the GM reads it (${show([fell.moved, fell.notes])})`);

    // 2, 3. A short fall; a fall counted in the damage; rearmed.
    const short = await gm(`await put(walker(), 1000, 700); await moving({ dir: "down", feet: 5 }); await launches("utility"); const r = await fire([walker()]); return { ...r, at: at(walker()), held: text("TrapMoves.Where.held").split("}")[1].slice(0, 30) };`);
    ctx.expect(short.at.e === 20 && short.at.l === s.upper && !short.falls.length && !short.at.prone && !short.at.falling && short.at.hp === 300 && short.notes.includes(short.held), `5 ft, a level further down: no roll, no harm, at the floor's height, never « Falling » (${short.notes.includes(short.held)}) (${show(short)})`);
    const counted = await gm(`await put(walker(), 1000, 700); await moving({ dir: "down", to: "below", counted: true }); await launches("damage", { damage: HURT(7) }); const r = await fire([walker()]);
      const state = await import(S + "runtime/trap-token-state.mjs"); await state.setTrapState(h(), "hidden"); await wait(500); return { ...r, at: at(walker()) };`);
    ctx.expect(counted.at.e === 0 && !counted.falls.length && counted.at.prone && counted.at.hp === 293, `counted in its damage: no falling roll, 7 lost, Prone; rearmed, it stays down (${show(counted)})`);

    const pit = await gm(`await put(walker(), 1000, 700, args.lower, 0); await walker().actor.update({ "system.attributes.hp.value": 300 }); await moving({ dir: "down", feet: 10 }); await launches("utility"); const r = await fire([walker()]); return { ...r, at: at(walker()) };`);
    ctx.expect(pit.at.e === -10 && pit.at.l === s.lower && pit.falls.length === 1 && pit.falls[0].roll.startsWith("1d6") && !pit.at.falling && pit.at.prone, `a 10 ft pit in the lowest level: 10 ft down, one 1d6, Prone (${show(pit)})`);
    await gm(`await walker().actor.update({ "system.attributes.hp.value": 293 }); return true;`);

    // 4. Who flies; thrown up.
    const flies = await gm(`await put(walker(), 1000, 700); await walker().actor.update({ "system.attributes.movement.speeds.fly": "30" }).catch(() => null); await walker().actor.update({ "system.attributes.movement.fly": "30" }).catch(() => null);
      await moving({ dir: "down", to: "below" }); await launches("damage", { damage: HURT(1) }); const r = await fire([walker()]); const where = at(walker());
      await walker().actor.update({ "system.attributes.movement.speeds.fly": "0" }).catch(() => null); await walker().actor.update({ "system.attributes.movement.fly": "0" }).catch(() => null);
      return { ...r, at: where };`);
    ctx.expect(flies.at.e === 20 && flies.at.hp === 292 && !flies.falls.length && !flies.moved.length && flies.notes.includes(await gm(`return text("TrapMoves.Stays.flies").replace("{name}", walker().name);`)), `a flying creature is hurt and stays, the GM knows why (${show(flies)})`);
    for ( const mode of ["combat", "always"] ) {
      const up = await gm(`const was = game.settings.get("dnd5e-combat", "autoFall"); await game.settings.set("dnd5e-combat", "autoFall", args.mode);
        try { await put(walker(), 1000, 700); await moving({ dir: "up", feet: 15 }); await launches("utility"); const hp = hpOf(walker()), r = await fire([walker()], 3500); return { ...r, hp, at: at(walker()) }; }
        finally { await game.settings.set("dnd5e-combat", "autoFall", was); }`, { mode });
      ctx.expect(up.at.e === 20 && up.at.l === s.upper && up.at.x === 1000 && up.falls.length === 1 && up.falls[0].roll.startsWith("1d6") && !up.at.falling && (up.hp - up.at.hp >= 1) && (up.hp - up.at.hp <= 6),
        `thrown 15 ft up, automatic fall « ${mode} »: back on its square, one 1d6 (${show(up)})`);
    }

    // 5. No actor at all; a creature the players do not see.
    const bare = await gm(`await put(walker(), 1000, 700); await walker().update({ hidden: true }); await moving({ dir: "down", to: "below" });
      await trap().actor.deleteEmbeddedDocuments("Item", trap().actor.items.map(i => i.id)); const r = await fire([walker()]); await walker().update({ hidden: false }); return { ...r, at: at(walker()), name: walker().name, nothing: text("TrapReady.empty").slice(0, 30) };`);
    ctx.expect(bare.at.e === 0 && !bare.moved.length && bare.notes.includes(bare.name) && !bare.notes.includes(bare.nothing), `a hidden creature falls, and only the GM reads it (${show(bare)})`);
    const errors = ctx.clientErrors ? await ctx.clientErrors() : [];
    ctx.log(`errors: ${show(errors)}`);
  }
};
