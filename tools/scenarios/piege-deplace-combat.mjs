/**
 * TRP-243, TRP-249, TRP-251: a move that is not made at once. In the GM's client:
 *  1. in combat, an enemy with its Reaction beside the victim: whether the engine offers it an Opportunity Attack first (a limit of the
 *     engine, known) or not, the fall is said, rolled and played once, when the token really falls;
 *  2. a move refused by a module: no line, no falling damage, the GM is told; a fall and a throw;
 *  3. two victims, one refused: the other's line and fall do not wait for it;
 *  4. refused, then the same trap again, made: one line, one falling roll;
 *  5. a lift refused, then the GM's own level button: no line of the trap; a throw refused, then that height given by hand: none either;
 *  6. a creature that flies, standing on the floor, thrown up: it rises, it stays there, no fall, and nothing says that it did not move.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

export default {
  name: "loot — TRP-243, TRP-249, TRP-251: a fall beside an enemy, a move refused, a flier thrown from the floor",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, held back");
    if ( !set ) return;
    const { gm } = set, show = v => JSON.stringify(v);

    const fight = await gm(`await launches("utility"); await moving({ dir: "down", to: "below" }); await put(hero(), 700, 700); await put(walker(), 800, 700);
      await walker().update({ disposition: -1 }); await hero().update({ disposition: 1 });
      if ( !walker().actor.items.some(i => i.type === "weapon") ) await walker().actor.createEmbeddedDocuments("Item", [{ name: "Club", type: "weapon", system: { equipped: true, proficient: 1, type: { value: "simpleM" }, damage: { base: { number: 1, denomination: 4, types: ["bludgeoning"] } }, activities: { dasClub000000000: { _id: "dasClub000000000", type: "attack", attack: { type: { value: "melee", classification: "weapon" } } } } } }]);
      const c = await Combat.implementation.create({ scene: scene.id });
      await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.hero, sceneId: scene.id, initiative: 20 }, { tokenId: args.walker, sceneId: scene.id, initiative: 10 }]);
      await c.activate(); await c.startCombat(); await wait(2500); const before = at(hero());
      const r = await during(async () => { await fireTrap(h(), null, { gm: true, choice: { targets: [hero()] } }); await until(() => hero()._source.elevation === 0, 45000); }, 5000); const after = at(hero()); await c.delete(); return { ...r, before, after, heldWords: text("TrapMoves.Refused").split("}")[1].slice(0, 20) };`, {}, 90000);
    const offered = (await ctx.engineLog()).filter(l => /Opportunity Attack offered/.test(l)).length;
    ctx.log(`fight: offered ${offered}, ${show(fight)}`);
    ctx.log(offered ? "KNOWN LIMIT of the engine: the fall opens an Opportunity Attack" : "the engine opens no Opportunity Attack on a fall");
    ctx.expect(fight.after.e === 0 && fight.falls.length === 1 && fight.moved.length === 1, `beside an enemy: it falls, one line, one falling roll (${fight.moved.length}, ${fight.falls.length})`);
    ctx.expect(fight.after.hp < fight.before.hp && fight.after.prone, `hurt and Prone (${fight.before.hp} → ${fight.after.hp})`);

    for ( const [name, move] of [["a fall", `{ dir: "down", to: "below" }`], ["a throw", `{ dir: "up", to: "feet", feet: 15 }`]] ) {
      const r = await gm(`await put(hero(), 700, 700); await moving(${move}); const before = at(hero()), hook = Hooks.on("preMoveToken", t => (t.id === args.hero) ? false : undefined);
        try { const r = await fire([hero()], 1500); return { ...r, before, at: at(hero()), word: text("TrapMoves.Refused").replace("{name}", hero().name) }; } finally { Hooks.off("preMoveToken", hook); }`);
      ctx.expect(!r.moved.length && !r.falls.length && r.at.e === 20 && r.at.hp === r.before.hp && r.notes.includes(r.word), `${name} refused by a module: no line, no damage, the GM is told (${show(r)})`);
    }

    const refusing = (who, code) => `const hook = Hooks.on("preMoveToken", t => (t.id === args.${who}) ? false : undefined); try { ${code} } finally { Hooks.off("preMoveToken", hook); }`;
    const two = await gm(`await launches("utility"); await put(hero(), 700, 700); await put(walker(), 1000, 700); await moving({ dir: "down", to: "below" }); let began = 0; const times = [], watch = Hooks.on("createChatMessage", m => times.push({ ms: Date.now() - began, line: !!m.flags[L]?.trapMoved, fall: !!m.flags.dnd5e?.context?.fall }));
      try { ${refusing("hero", `began = Date.now(); const r = await fire([hero(), walker()], 1000); return { ...r, times, hero: at(hero()).e, walker: at(walker()).e };`)} } finally { Hooks.off("createChatMessage", watch); }`);
    ctx.log(`two victims: ${show(two)}`);
    const line = two.times.find(t => t.line), roll = two.times.find(t => t.fall);
    ctx.expect(two.hero === 20 && two.walker === 0 && two.moved.length === 1 && two.falls.length === 1 && line?.ms < 2500 && roll?.ms < 2500, `one refused, the other falls at once (line ${line?.ms} ms, roll ${roll?.ms} ms; the GM is told after 3000 ms)`);

    const again = await gm(`await put(walker(), 1000, 700); await moving({ dir: "down", to: "below" }); await (async () => { ${refusing("walker", `await fire([walker()], 500);`)} })(); await h().update({ armed: true, triggeredAt: null }); const r = await fire([walker()], 3000); return { ...r, e: at(walker()).e };`);
    ctx.expect(again.e === 0 && again.moved.length === 1 && again.falls.length === 1, `refused, then the same trap again: one line, one falling roll (${again.moved.length}, ${again.falls.length})`);

    const lift = await gm(`await put(walker(), 1000, 700, args.lower, 0); await moving({ dir: "up", to: "level", level: args.upper }); const first = await (async () => { ${refusing("walker", `return await fire([walker()], 500);`)} })();
      const r = await during(async () => { await scene.moveTokens({ [walker().id]: { destination: { level: args.upper } } }, { method: "hud", animate: false }); await until(() => walker()._source.level === args.upper, 5000); }, 2000); return { first, r, at: at(walker()), word: text("TrapMoves.Stopped").replace("{name}", walker().name) };`);
    ctx.log(`lift: ${show(lift)}`);
    ctx.expect(lift.first.notes.includes(lift.word) && !lift.first.moved.length, "a lift refused: the GM is told that it does not move");
    ctx.expect(lift.at.l === set.s.upper && !lift.r.moved.length, "then the GM's own level button: no line of the trap");

    const typed = await gm(`await walker().actor.update({ "system.attributes.movement.fly": "30" }); await put(walker(), 900, 900); await walker().update({ movementAction: "walk" }); await moving({ dir: "up", to: "feet", feet: 10 }); await (async () => { ${refusing("walker", `await fire([walker()], 500);`)} })(); const was = at(walker()).e;
      const r = await during(async () => { await walker().move({ elevation: 30 }, { method: "hud" }); await until(() => walker()._source.elevation === 30, 6000); }, 2000); return { was, r, at: at(walker()) };`);
    ctx.log(`height by hand: ${show(typed)}`);
    ctx.expect(typed.was === 20 && typed.at.e === 30 && !typed.r.moved.length, "a throw refused, then that height given by the GM's hand: no line of the trap");

    const flier = await gm(`await walker().actor.update({ "system.attributes.movement.fly": "30" }); await put(walker(), 900, 900); await walker().update({ movementAction: "walk" }); await wait(500); await moving({ dir: "up", to: "feet", feet: 10 });
      const mode = walker().movementAction, r = await fire([walker()], 2500), up = at(walker()); await wait(3000); return { ...r, mode, up, later: at(walker()), word: text("TrapMoves.Refused").replace("{name}", walker().name), said: text("TrapMoves.Said.rise").split("{distance}")[0].replace("{name}", walker().name) };`);
    ctx.log(`flier: ${show(flier)}`);
    ctx.expect(flier.up.e === 30 && flier.later.e === 30 && !flier.up.falling && !flier.falls.length, `a flier on the floor (${flier.mode}) rises and stays up there`);
    ctx.expect(flier.moved.length === 1 && flier.moved[0].text.startsWith(flier.said) && !flier.notes.includes(flier.word), "said once; nothing says that it did not move");
  }
};
