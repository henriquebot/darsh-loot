/**
 * TRP-240 to TRP-243: whom a trap moves, and when. In the GM's client:
 *  1. a save, two creatures: the one that failed falls, the other stays; nobody moves before the dice; the box ticked: both;
 *  2. an attack that hits; a creature brought to 0 Hit Points falls all the same;
 *  3. no verdict (an activity the engine does not follow): « Who is moved? », the creatures ticked only; closed: nobody;
 *  4. a trap that acts each round moves its victim at its turn.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

export default {
  name: "loot — TRP-240 to TRP-243: a trap moves those who failed, those hit, or those the GM ticks, after the dice",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, verdict");
    if ( !set ) return;
    const { s, gm } = set, show = v => JSON.stringify(v);
    s.strong = await gm(`
      const a = await Actor.implementation.create({ name: "DAS test strong", type: "npc", flags: { [L]: { test: true } }, system: { attributes: { hp: { value: 300, max: 300 } }, bonuses: { abilities: { save: "+50" } } } });
      const [t] = await scene.createEmbeddedDocuments("Token", [{ name: a.name, actorId: a.id, actorLink: false, x: 1200, y: 700, elevation: 20, level: args.upper }]);
      await walker().actor.update({ "system.bonuses.abilities.save": "-50" }); return t.id;`);
    const STRONG = `const strong = () => scene.tokens.get(args.strong); const reset = async () => { await put(walker(), 1000, 700); await put(strong(), 1200, 700); };
      const SAVE = { save: { ability: ["con"], dc: { calculation: "", formula: "15" } }, damage: { onSave: "half", ...HURT(4) } };`;

    for ( const always of [false, true] ) {
      const r = await gm(`${STRONG} await reset(); await moving({ dir: "down", to: "below", always: args.always }); await launches("save", SAVE);
        const order = [], a = Hooks.on("dnd5e-combat.resolution", x => order.push(x.step)), b = Hooks.on("moveToken", t => order.push("move " + t.name));
        try { const out = await fire([walker(), strong()], 3500); return { ...out, order, weak: at(walker()), strong: at(strong()) }; } finally { Hooks.off("dnd5e-combat.resolution", a); Hooks.off("moveToken", b); }`, { always });
      ctx.log(`save, always ${always}: ${show(r)}`);
      ctx.expect(r.weak.e === 0 && r.strong.e === (always ? 0 : 20), always ? "the box ticked: both fall" : "the one that failed falls, the other stays");
      ctx.expect(r.falls.length === (always ? 2 : 1), `a falling roll for each one that fell (${r.falls.length})`);
      const move = r.order.findIndex(o => o.startsWith("move"));
      ctx.expect(move > r.order.lastIndexOf("damageRolled") && (always || r.order.slice(0, move).includes("done")), `nobody moves before the dice are rolled (${show(r.order)})`);
    }

    const hit = await gm(`${STRONG} await reset(); await walker().actor.update({ "system.attributes.hp.value": 2 }); await moving({ dir: "down", to: "below" });
      await launches("attack", { attack: { flat: true, bonus: "60", ability: "none", type: { value: "ranged", classification: "weapon" } }, damage: { includeBase: false, ...HURT(9) } });
      const out = await fire([walker()], 3000), down = at(walker()); await walker().actor.update({ "system.attributes.hp.value": 300 });
      await wait(1500); for ( const id of ["unconscious", "prone"] ) if ( walker().actor.statuses.has(id) ) await walker().actor.toggleStatusEffect(id, { active: false }); return { ...out, down };`);
    ctx.expect(hit.down.hp === 0 && hit.down.e === 0, `hit, at 0 Hit Points: it falls all the same (${show(hit)})`);

    for ( const answer of ["move", "nobody"] ) {
      const asked = await gm(`${STRONG} await reset(); await moving({ dir: "down", to: "below" }); await launches("check", { check: { ability: "str", dc: { calculation: "", formula: "15" } } });
        const pending = fire([walker(), strong()], 2500), q = await until(question, 30000), still = [at(walker()).e, at(strong()).e];
        const out = q && { text: q.element.textContent.replace(/\\s+/g, " ").trim(), boxes: q.element.querySelectorAll('input[type="checkbox"]').length };
        if ( q ) { q.element.querySelector('[name="' + args.strong + '"]').click(); q.element.querySelector('[data-action="' + args.answer + '"]').click(); }
        await pending; return { out, still, weak: at(walker()).e, strong: at(strong()).e };`, { answer }, 90000);
      ctx.log(`asked, ${answer}: ${show(asked)}`);
      ctx.expect(asked.out?.boxes === 2 && asked.still.join() === "20,20", "no verdict: the GM is asked, nobody has moved");
      ctx.expect(asked.weak === 20 && asked.strong === ((answer === "move") ? 0 : 20), (answer === "move") ? "only the creature ticked is moved" : "« Nobody »: nobody moves");
    }

    const round = await gm(`${STRONG} await reset(); await put(walker(), trap()._source.x, trap()._source.y); await moving({ dir: "up", to: "feet", feet: 15 }); await launches("damage", { damage: HURT(1) });
      await h().update({ eachRound: true, initiative: 20, armed: true }); await strong().update({ x: 1500 });
      const combat = await Combat.implementation.create({ scene: scene.id, active: true }); await combat.createEmbeddedDocuments("Combatant", [{ tokenId: strong().id, sceneId: scene.id, actorId: strong().actorId, initiative: 10 }]);
      const out = await during(async () => { await combat.startCombat(); await wait(9000); return combat.combatant?.name ?? null; }, 500);
      const r = { ...out, at: at(walker()) }; await combat.delete(); return r;`, {}, 90000);
    ctx.log(`each round: ${show(round)}`);
    ctx.expect(round.falls.length === 1 && round.moved.length === 1 && round.at.e === 20, `at its turn, it throws whoever stands there, once (${round.falls.length})`);
  }
};
