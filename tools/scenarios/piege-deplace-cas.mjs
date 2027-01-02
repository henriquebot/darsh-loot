/**
 * TRP-240, TRP-249, TRP-252: the same fall in other hands. In the GM's client, then the player's:
 *  1. a player rolls their own save: nobody moves before it; the trap, already re-armed, can go off again meanwhile;
 *  2. the GM applies the damage by hand, long after: a pit whose damage counts the fall hurts its victim and puts it Prone then, not before;
 *  3. « counted » ticked, then the damage removed: the fall is rolled again;
 *  4. a Large creature; one held by another: it falls, and is held no more;
 *  5. a use taken back while it waits: nobody moves, nobody is asked;
 *  6. a GM who looks at another scene: walls are still walls (a place closed by them);
 *  7. a trapped chest; the victim's move undone by the GM.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

export default {
  name: "loot — TRP-240, TRP-249: a trap's fall with a player's save, damage by hand, a Large or held victim, another scene, a chest",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, other cases");
    if ( !set ) return;
    const { s, gm } = set, show = v => JSON.stringify(v);
    const SAVE = `{ save: { ability: ["con"], dc: { calculation: "", formula: "40" } }, damage: { onSave: "half", ...HURT(4) } }`;

    const own = await gm(`await launches("save", ${SAVE}); await moving({ dir: "down", to: "below" }); await h().update({ rearm: "time", delay: 0 }); await put(hero(), 700, 700); await put(walker(), 1000, 700);
      const who = []; const hook = Hooks.on("createChatMessage", m => { if ( m.flags.dnd5e?.roll?.type === "save" || m.type === "save" ) who.push([m.author.isGM, m.speaker.token, hero()._source.elevation]); });
      const r = await during(async () => { const a = fireTrap(h(), null, { gm: true, choice: { targets: [hero()] } }); await a; const free = movesPending(), again = await fireTrap(h(), null, { gm: true, choice: { targets: [walker()] } }); await settled(); return { free, again, still: hero()._source.elevation }; }, 2500);
      Hooks.off("createChatMessage", hook); return { ...r, who, hero: at(hero()), walker: at(walker()) };`, {}, 90000);
    ctx.log(`own save: ${show(own)}`);
    const his = own.who.find(w => w[1] === s.hero);
    ctx.expect(his && !his[0] && his[2] === 20, `the player rolls their save, the hero has not moved yet (${show(his)})`);
    ctx.expect(own.result.free >= 1 && own.result.again === true, "meanwhile the trap, re-armed, goes off on another creature");
    ctx.expect(own.hero.e === 0 && own.walker.e === 0 && own.falls.length === 2, `both fall, each rolled once (${own.falls.length})`);

    const flow = await gm(`const was = game.settings.get("dnd5e-combat", "damageFlow"); await game.settings.set("dnd5e-combat", "damageFlow", "validate"); return was;`);
    ctx.restore(() => gm(`await game.settings.set("dnd5e-combat", "damageFlow", args.flow); return true;`, { flow }));
    const hand = await gm(`await put(walker(), 1000, 700); await moving({ dir: "down", to: "below", counted: true }); const before = at(walker()); await fireTrap(h(), null, { gm: true, choice: { targets: [walker()] } });
      await until(() => [...foundry.applications.instances.values()].some(a => a.options?.classes?.includes("dnd5e-combat-damage-validate")), 20000); await wait(12000); const fell = at(walker()); let pressed = null;
      const apps = () => [...foundry.applications.instances.values()].filter(a => a.options?.classes?.includes("dnd5e-combat-damage-validate")); const app = await until(() => apps()[0], 5000); pressed = app?.element.querySelector('[data-action="apply"]')?.textContent.trim() ?? null; app?.element.querySelector('[data-action="apply"]').click();
      await until(() => !movesPending(), 15000); await wait(800); return { before, fell, pressed, after: at(walker()) };`, {}, 90000);
    await gm(`await game.settings.set("dnd5e-combat", "damageFlow", args.flow); return true;`, { flow });
    ctx.log(`by hand: ${show(hand)}`);
    ctx.expect(hand.pressed && !hand.fell.prone && hand.fell.hp === hand.before.hp, `the GM has not applied the damage, twelve seconds later: not hurt, not Prone (height ${hand.fell.e})`);
    ctx.expect(hand.after.e === 0 && hand.after.hp === hand.before.hp - 4 && hand.after.prone, `applied: hurt by the trap alone, and Prone (${show(hand.after)})`);

    const empty = await gm(`await launches("save", { save: { ability: ["con"], dc: { calculation: "", formula: "40" } }, damage: { parts: [] } }); await put(walker(), 1000, 700); await moving({ dir: "down", to: "below", counted: true }); const r = await fire([walker()], 3000); return { ...r, at: at(walker()) };`, {}, 90000);
    ctx.expect(empty.at.e === 0 && empty.falls.length === 1, `« counted » without damage any more: the fall is rolled (${empty.falls.length})`);

    const large = await gm(`await launches("utility"); await moving({ dir: "down", to: "below" }); const data = walker().toObject(); delete data._id;
      const [big] = await scene.createEmbeddedDocuments("Token", [{ ...data, name: "Large", x: 1200, y: 700, elevation: 20, level: args.upper, width: 2, height: 2 }]); await put(walker(), 800, 700); await put(hero(), 700, 700);
      await walker().actor.createEmbeddedDocuments("Item", [{ name: "Hold", type: "feat", system: { activities: { dasHold000000000: { _id: "dasHold000000000", type: "utility", range: { value: "5", units: "ft", override: true } } } } }]);
      await hero().actor.createEmbeddedDocuments("ActiveEffect", [{ name: "DAS hold", statuses: ["grappled"], origin: walker().actor.items.getName("Hold").system.activities.contents[0].uuid }]); await wait(1500);
      const held = hero().actor.statuses.has("grappled"), r = await fire([big, hero()], 4000), out = { ...r, held, big: at(big), hero: at(hero()), still: hero().actor.statuses.has("grappled"), walker: at(walker()).e };
      await hero().actor.deleteEmbeddedDocuments("ActiveEffect", hero().actor.effects.filter(e => e.name === "DAS hold").map(e => e.id)); await big.delete(); return out;`);
    ctx.log(`large, held: ${show(large)}`);
    ctx.expect(large.big.e === 0 && large.big.x === 1200 && large.falls.length === 2, "a Large creature falls");
    ctx.expect(large.held && large.hero.e === 0 && !large.still && large.walker === 20, "a held one falls, and is held no more");

    const back = await gm(`await launches("check", { check: { ability: "str", dc: { calculation: "", formula: "15" } } }); await put(walker(), 800, 700); await moving({ dir: "down", to: "below" }); const last = game.messages.contents.at(-1)?.id;
      await fireTrap(h(), null, { gm: true, choice: { targets: [walker()] } }); await wait(300); for ( const m of game.messages.contents.slice(game.messages.contents.findIndex(m => m.id === last) + 1) ) await m.delete(); await wait(7000); return { at: at(walker()), asked: !!question(), pending: movesPending() };`);
    ctx.expect(back.at.e === 20 && !back.asked && !back.pending, `its card deleted while it waits: nobody moves, nobody is asked (${show(back)})`);

    const away = await gm(`await launches("utility"); await put(hero(), 700, 300); await put(walker(), 800, 300);
      const walls = await scene.createEmbeddedDocuments("Wall", [[1000, 1000, 1100, 1000], [1100, 1000, 1100, 1100], [1100, 1100, 1000, 1100], [1000, 1100, 1000, 1000]].map(c => ({ c, levels: [args.upper] })));
      await moving({ dir: "away", place: { scene: scene.id, level: args.upper, x: 1050, y: 1050, width: 0, height: 0 } }); const other = await Scene.create({ name: "DAS looked at", width: 1000, height: 1000, padding: 0 }); await other.view(); await until(() => canvas.ready && canvas.scene === other); await wait(500);
      const errors = [], was = console.error; console.error = function(...a) { errors.push(a.map(x => x?.stack ?? String(x)).join(" ").slice(0, 600)); return was.apply(this, a); };
      const r = await fire([hero(), walker()], 1500); console.error = was; await scene.view({ level: args.upper }); await until(() => canvas.ready && canvas.scene === scene); await wait(800); await other.delete(); await scene.deleteEmbeddedDocuments("Wall", walls.map(w => w.id)); return { ...r, errors, hero: at(hero()), walker: at(walker()) };`, {}, 60000);
    const noted = await gm(`return (game.modules.get("dnd5e-combat").api.debug?.errors?.() ?? []).slice(-4).map(e => JSON.stringify(e).slice(0, 900));`);
    ctx.log(`another scene: ${show(away)}`); ctx.log(`the engine's debugger: ${show(noted)}`);
    ctx.expect(away.hero.x === 1000 && away.hero.y === 1000 && away.walker.x === 800, "a GM who looks at another scene: the walls of the trap's own are kept");

    const chest = await gm(`const actor = trap().actor; await put(walker(), 1000, 700); const [region] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS chest", levels: [args.upper], shapes: [{ type: "rectangle", x: 1100, y: 700, width: 100, height: 100 }], behaviors: [{ type: L + ".container", name: "DAS chest", system: { label: "Old chest" } }] }]); await wait(600);
      const box = region.behaviors.contents[0]; await box.update({ "system.trap": { enabled: true, armed: true, actor: actor.uuid, rearm: "gm", move: { dir: "down", to: "below" } } }); await wait(500);
      const r = await during(async () => { const went = await fireTrap(trapHandle(box), walker()); await settled(); return went; }, 2500), fell = at(walker()); await region.delete(); return { ...r, fell };`);
    ctx.log(`chest: ${show(chest)}`);
    ctx.expect(chest.result && chest.fell.e === 0 && chest.falls.length === 1, "a trapped chest: whoever opens it falls");

    const undo = await gm(`await put(walker(), 1000, 700); await moving({ dir: "down", to: "below" }); await fire([walker()], 2500); const fell = at(walker()), ok = (await canvas.tokens.undoHistory())?.length ?? null; await wait(2500); return { fell, ok, after: at(walker()), cards: game.messages.contents.slice(-3).filter(m => m.flags.dnd5e?.context?.fall).length };`);
    ctx.log(`undone: ${show(undo)}`);
    ctx.expect(undo.fell.e === 0 && undo.after.hp === undo.fell.hp, `the GM takes the move back: nothing more is played (${show(undo.after)})`);
  }
};
