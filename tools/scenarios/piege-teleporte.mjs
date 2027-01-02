/**
 * TRP-239, TRP-245, TRP-255, TRP-257, TRP-259: a trap that teleports. In the GM's client, then the player's:
 *  1. its window: « Teleport it », no arrival yet, said; the banner; Escape, then a right click, change nothing; outside the scene and across a wall
 *     are refused and the banner stays; a click: one square; the level changed with the banner open, a drag: a zone on that level; saved;
 *  2. the GM sees the arrival marked while the window is open or the trap selected, never otherwise; the player never, and no entry names it;
 *  3. it goes off: the hero vanishes, the player's chat names no place, the GM is told where; nobody falls;
 *  4. in combat, an enemy beside the hero: no Opportunity Attack, no movement spent, the turn goes on; a walk away is offered one (control);
 *  5. a Grappled hero sent away is free: the Core settles it.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";
import { ARRIVAL } from "../lib/trap-arrival-page.mjs";

export default {
  name: "loot — TRP-255, TRP-259: a trap that teleports — the arrival chosen on the scene, the departure, the combat",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap teleports");
    if ( !set ) return;
    const { s, player } = set, gm = (code, extra) => set.gm(ARRIVAL + code, extra), show = v => JSON.stringify(v);
    /** The player's page has no `until` of its own. */
    const UNTIL = "const until = async (ok, ms) => { for ( const stop = Date.now() + ms; !ok() && (Date.now() < stop); ) await new Promise(r => setTimeout(r, 50)); };";
    ctx.restore(() => gm(`for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete(); banner()?.querySelector("button").click(); await app()?.close({ force: true }); return true;`));

    const chosen = await gm(`await view(); await launches("utility"); await openWindow(); await setField("move.dir", "away"); const none = block(), asked = await ask(), small = app().minimized;
      await escape(); const escaped = { bar: !!banner(), ...block(), small: app().minimized }; await ask(); await click(850, 1050, 2); const right = { bar: !!banner(), ...block() };
      const [wall] = await scene.createEmbeddedDocuments("Wall", [{ c: [1500, 1050, 1700, 1050], levels: [args.upper] }]); await wait(300); await ask();
      const out = await warned(() => click(-60, 300)), walled = await warned(() => click(1650, 1050)), still = !!banner(); await wall.delete(); await wait(200);
      await click(1660, 1040); await until(() => app().draft.move.place, 4000); await wait(500); const one = { bar: !!banner(), ...block(), place: app().draft.move.place, shown: arrivalsShown().length };
      return { none, asked, small, escaped, right, out, walled, still, one, saved: settings().move?.place ?? null, words: [text("TrapMoves.Pick.outside"), text("TrapMoves.Pick.wall")] };`);
    ctx.log(`chosen: ${show(chosen)}`);
    ctx.expect(chosen.none.problem && chosen.asked && chosen.small, `« Teleport it »: no arrival yet, said (${chosen.none.problem}); the banner, the window aside (${chosen.asked})`);
    ctx.expect(!chosen.escaped.bar && chosen.escaped.problem && !chosen.escaped.small && !chosen.right.bar && chosen.right.problem, "Escape, then a right click: nothing chosen, the window is back");
    ctx.expect(chosen.out[0] === chosen.words[0] && chosen.walled[0] === chosen.words[1] && chosen.still, "outside the scene, across a wall: refused with the reason, the banner stays");
    ctx.expect(!chosen.one.bar && !chosen.one.problem && show(chosen.one.place) === show({ scene: s.scene, level: s.upper, x: 1650, y: 1050, width: 0, height: 0 }) && chosen.one.shown === 1, `a click: one square, marked on the scene (${show(chosen.one)})`);
    ctx.expect(chosen.saved === null, "nothing written before « Save »");

    const zone = await gm(`await ask(); await onLevel(args.lower); const kept = !!banner(), shown = await drag(1220, 1120, 1480, 1260); await until(() => app().draft.move.place?.width, 4000); await wait(500); const draft = app().draft.move.place, said = block().text;
      await onLevel(args.upper); const above = arrivalsShown().length; el('[data-action="arrivalShow"]').click(); await until(() => canvas.level?.id === args.lower); await wait(800); const went = { level: canvas.level.id, x: Math.round(canvas.stage.pivot.x), y: Math.round(canvas.stage.pivot.y) };
      await saveWindow(); await onLevel(args.lower); canvas.tokens.releaseAll(); await wait(300); const closed = arrivalsShown().length; return { kept, shown, draft, said, above, went, closed, saved: settings().move };`);
    ctx.log(`zone: ${show(zone)}`);
    ctx.expect(zone.kept && show(zone.draft) === show({ scene: s.scene, level: s.lower, x: 1200, y: 1100, width: 300, height: 200 }) && show(zone.shown) === show(zone.draft), "the level changed with the banner open; a drag: a zone of whole squares on that level");
    ctx.expect(zone.said.includes("Cellar") && zone.above === 0 && zone.went.level === s.lower && zone.went.x === 1350 && zone.went.y === 1200, `said with its level; « Show » goes there (${show(zone.went)})`);
    ctx.expect(zone.saved.dir === "away" && show(zone.saved.place) === show(zone.draft) && zone.closed === 0, "saved; no mark once the window is closed");

    await gm(`await moving({ dir: "away", place: placeAt(1650, 1050) }); await h().update({ "hidden.found": true, "source.hidden.found": true }); await onLevel(args.upper); return true;`);
    const marks = await gm(`trap().object.control({ releaseOthers: true }); await wait(200); const on = arrivalsShown().length; canvas.tokens.releaseAll(); await wait(200); return [on, arrivalsShown().length];`);
    const theirs = await player(`const { arrivalsShown } = await import(S + "runtime/trap-arrival-mark.mjs"), words = ["Arrival", "Choose", "Dir.away"].map(k => text("TrapMoves." + k));
      const list = game.modules.get("dnd5e-combat").api.ui.tokenMenu(trap().object ?? trap()) ?? []; return { level: canvas.level?.id, hero: !!scene.tokens.get(args.hero).object, shown: arrivalsShown().length, named: list.some(e => words.some(w => (e.label + " " + (e.title ?? "")).includes(w))), entries: list.length };`);
    ctx.expect(marks[0] === 1 && marks[1] === 0, `the GM: marked while the trap is selected, not after (${show(marks)})`);
    ctx.expect(theirs.shown === 0 && !theirs.named, `the player, on a spotted trap: no mark, no entry (${show(theirs)})`);

    const gone = await gm(`await put(hero(), 700, 700); const before = at(hero()), r = await fire([hero()]); return { ...r, before, at: at(hero()), said: text("TrapMoves.Said.away").replace("{name}", hero().name), where: text("TrapMoves.Where.away").replace("{name}", hero().name) };`);
    ctx.log(`gone: ${show(gone)}`);
    ctx.expect(gone.at.x === 1600 && gone.at.y === 1000 && gone.at.e === 20 && gone.at.hp === gone.before.hp && !gone.falls.length && !gone.at.falling && !gone.at.prone, "the hero is on the square chosen, no fall, unharmed");
    ctx.expect(gone.moved.length === 1 && gone.moved[0].text === gone.said && gone.notes.includes(gone.where), `the chat names no place, the GM is told (${gone.moved[0]?.text})`);
    const heard = await player(`${UNTIL} const me = scene.tokens.get(args.hero); await until(() => me.object && Math.abs(me.object.position.x - 1600) < 1, 5000); return { at: [me._source.x, me._source.y, me._source.level], view: [canvas.scene?.id === scene.id, canvas.level?.id, canvas.ready, canvas.loading], drawn: me.object ? [Math.round(me.object.position.x), Math.round(me.object.position.y)] : null, chat: game.messages.contents.filter(m => m.visible && m.flags[L]?.trapMoved).map(m => m.content.replace(/<[^>]*>/g, "").trim()).pop(), notes: document.querySelector("#notifications")?.textContent ?? "" };`);
    ctx.expect(heard.chat === gone.said && !heard.notes.includes(gone.where), `the player reads it in the chat, and no more (${show(heard)})`);

    ctx.expect(show(heard.at) === show([1600, 1000, s.upper]) && show(heard.drawn) === show([1600, 1000]), `on the player's screen the hero is on its new square (${show([heard.at, heard.drawn, heard.view])})`);
    const below = await gm(`await moving({ dir: "away", place: placeAt(1250, 1250, 0, 0, args.lower) }); const r = await fire([hero()]); return { ...r, at: at(hero()), view: canvas.level.id };`);
    const seen = await player(`${UNTIL} await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === args.lower), 8000); await new Promise(r => setTimeout(r, 500)); const me = scene.tokens.get(args.hero); return { level: canvas.level?.id, visible: !!me.object?.visible, drawn: me.object ? [Math.round(me.object.position.x), Math.round(me.object.position.y)] : null };`);
    ctx.log(`another level: ${show([below, seen])}`);
    ctx.expect(below.at.l === s.lower && below.at.e === 0 && below.at.x === 1200 && !below.falls.length && !below.at.falling && below.view === s.upper, "to another level: on its floor, no fall, the GM's view stays");
    ctx.expect(seen.level === s.lower && seen.visible && show(seen.drawn) === show([1200, 1200]), `the player's view follows their hero (${show(seen)})`);
    const undone = await gm(`await moving({ dir: "away", place: placeAt(1650, 1050) }); await put(hero(), 700, 700); await put(walker(), 900, 700); await fire([walker()]); const went = at(walker()); canvas.tokens.activate(); let r = null; r = await during(async () => { await canvas.tokens.undoHistory(); await wait(4000); }); return { went, back: at(walker()), moved: r.moved, falls: r.falls, pending: movesPending() };`, {}, 60000);
    ctx.log(`undone: ${show(undone)}`);
    ctx.expect(undone.went.x === 1600 && undone.back.x === 900 && undone.back.y === 700 && !undone.moved.length && !undone.falls.length && !undone.pending, "Ctrl+Z on a teleport: it is back on its square, nothing more is said or rolled");
    await gm(`await onLevel(args.upper); await put(hero(), 1600, 1000); await put(walker(), 800, 300); return true;`);

    const fight = await gm(`
      await put(hero(), 700, 700); await put(walker(), 800, 700); await walker().update({ disposition: -1 }); await hero().update({ disposition: 1 });
      await walker().actor.createEmbeddedDocuments("Item", [{ name: "Club", type: "weapon", system: { equipped: true, proficient: 1, type: { value: "simpleM" }, damage: { base: { number: 1, denomination: 4, types: ["bludgeoning"] } }, activities: { dasClub000000000: { _id: "dasClub000000000", type: "attack", attack: { type: { value: "melee", classification: "weapon" } } } } } }]);
      const c = await Combat.implementation.create({ scene: scene.id });
      await c.createEmbeddedDocuments("Combatant", [{ tokenId: args.hero, sceneId: scene.id, initiative: 20 }, { tokenId: args.walker, sceneId: scene.id, initiative: 10 }]);
      await c.activate(); await c.startCombat(); await wait(2500);
      const ui5 = game.modules.get("dnd5e-combat").api.ui;
      await hero().move({ x: 700, y: 800, action: "walk" }, { animate: false }); await wait(800);
      const before = { spent: ui5.movement(hero()), turn: c.turn, round: c.round }, r = await fire([hero()], 3500);
      const after = { spent: ui5.movement(hero()), turn: c.turn, round: c.round, in: c.combatants.some(x => x.tokenId === args.hero) }, there = at(hero()); return { before, after, there };`);
    const offers = async () => (await ctx.engineLog()).filter(l => /Opportunity Attack offered/.test(l)).length;
    fight.away = await offers();
    await gm(`await put(hero(), 700, 700); await wait(500); hero().move([{ x: 400, y: 1000, action: "walk" }], { method: "dragging" }); await wait(4000); return true;`);
    fight.walked = await offers();
    ctx.log(`fight: ${show(fight)}`);
    ctx.expect(fight.there.x === 1600 && show(fight.before.spent) === show(fight.after.spent) && fight.before.spent, `in combat: no movement spent (${show([fight.before.spent, fight.after.spent])})`);
    ctx.expect(fight.after.in && fight.after.turn === fight.before.turn && fight.after.round === fight.before.round, "the turn and the order stay");
    ctx.expect(fight.away === 0 && fight.walked > 0, `no Opportunity Attack offered on the teleport, one on a walk away (${fight.away}, ${fight.walked})`);

    const free = await gm(`
      for ( const c of game.combats.filter(c => c.scene?.id === args.scene) ) await c.delete();
      for ( const a of [...foundry.applications.instances.values()].filter(a => a.rendered && /opportun/i.test(a.element?.textContent ?? "")) ) await a.close({ force: true });
      await wait(800); await hero().stopMovement?.(); await put(hero(), 700, 700); await put(walker(), 800, 700);
      await walker().actor.createEmbeddedDocuments("Item", [{ name: "Hold", type: "feat", system: { activities: { dasHold000000000: { _id: "dasHold000000000", type: "utility", range: { value: "5", units: "ft", override: true } } } }, effects: [{ _id: "dasHoldEffect000", name: "Hold", statuses: ["grappled"], transfer: false }] }]);
      const item = walker().actor.items.getName("Hold"), made = item.effects.contents[0].toObject(); delete made._id;
      await hero().actor.createEmbeddedDocuments("ActiveEffect", [{ ...made, name: "DAS hold", origin: item.system.activities.contents[0].uuid, disabled: false }]); await wait(1500);
      const held = hero().actor.statuses.has("grappled"); await fire([hero()], 4000); const still = hero().actor.statuses.has("grappled"), x = hero()._source.x;
      await hero().actor.deleteEmbeddedDocuments("ActiveEffect", hero().actor.effects.filter(e => e.name === "DAS hold").map(e => e.id)); return { held, still, x, walker: walker()._source.x };`);
    ctx.log(`grapple: ${show(free)}`);
    ctx.expect(free.held && !free.still && free.x === 1600 && free.walker === 800, `Grappled, then sent away: free, the grappler stays (${show(free)})`);
  }
};
