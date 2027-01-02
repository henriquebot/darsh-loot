/**
 * TRP-246, TRP-257: a teleport that cannot be done, or whose arrival is missing. In the GM's client:
 *  1. an arrival closed by walls, two creatures: the first goes, the other stays, the GM is told which;
 *  2. a trap actor that teleports, dropped: its banner at the drop; « Later »: the GM is told, the chip says « to complete », its menu offers the
 *     arrival, the trap goes off without it and says so; chosen from the menu: written, the chip is clean;
 *  3. pasted on the same scene: its place is kept; on another scene, whose level has the same id: none, the GM is told;
 *  4. the whole scene duplicated: the arrival is on the new one;
 *  5. that other scene duplicated in its turn: the trap pasted there still has no arrival, in its data too;
 *     The same, last of all, for a zone (switched off when it is pasted, then on), a chest (its trap off) and a door; and the scene of origin duplicated with them;
 *  6. the trap moved: its arrival stays where it is (TRP-247);
 *  7. a creature already on the square of arrival: it stays, the GM is told at once, nothing in the chat;
 *  8. the trap's window closed while the arrival is chosen: the banner goes with it;
 *  9. « Every trap of this kind »: the GM is told which other traps now lack their arrival.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";
import { ARRIVAL } from "../lib/trap-arrival-page.mjs";

export default {
  name: "loot — TRP-246, TRP-257: a teleport with no room, no arrival, pasted, duplicated",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap teleports, refused");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(ARRIVAL + code, extra), show = v => JSON.stringify(v);
    ctx.restore(() => gm(`banner()?.querySelector("button").click(); for ( const x of game.scenes.filter(x => x.name.startsWith("DAS arrival")) ) await x.delete(); return true;`));

    const room = await gm(`await view(); await launches("utility"); await put(hero(), 700, 300); await put(walker(), 800, 300);
      await scene.createEmbeddedDocuments("Wall", [[1000, 1000, 1100, 1000], [1100, 1000, 1100, 1100], [1100, 1100, 1000, 1100], [1000, 1100, 1000, 1000]].map(c => ({ c, levels: [args.upper] }))); await wait(500);
      await moving({ dir: "away", place: placeAt(1050, 1050) }); const r = await fire([hero(), walker()]); return { ...r, at: [at(hero()), at(walker())], names: [hero().name, walker().name], why: text("TrapMoves.Stays.noPlace") };`);
    ctx.log(`no room: ${show(room)}`);
    ctx.expect(room.at[0].x === 1000 && room.at[0].y === 1000 && room.at[1].x === 800 && room.at[1].y === 300, "a cell for one: the first goes, the other stays");
    ctx.expect(room.notes.includes(room.why.split("{distance}")[0].replace("{name}", room.names[1])) && room.moved.length === 1, "the GM is told which one and why; the chat speaks of the other alone");

    const dropped = await gm(`const actor = game.actors.get(trap().actorId); await actor.update({ ["prototypeToken.flags." + L + ".trap.move"]: { dir: "away" } });
      const { trapLookState } = await import(S + "runtime/trap-token-look.mjs"); const wasTrap = args.trap, { token } = await drop("Actor", actor.uuid, 450, 1050); args.trap = token.id; await until(banner, 4000);
      const asked = banner()?.textContent ?? null, told = await warned(async () => { banner().querySelector("button").click(); await wait(600); }); await wait(600);
      const marks = trapLookState(token.object).marks, label = text("TrapMoves.Choose"), offered = entries().find(e => e.label === label); await put(walker(), 800, 300); await launches("utility");
      const r = await fire([walker()]), stayed = at(walker()); offered?.run(); await until(banner, 3000); await click(1350, 1250); await wait(900);
      return { asked, later: text("TrapMoves.Pick.Later"), told, marks, offered: !!offered, r, stayed, place: settings().move.place, clean: trapLookState(token.object).marks, gone: !entries().some(e => e.label === label), no: text("TrapMoves.NoArrival").split("}")[1], dropped: token.id };`);
    ctx.log(`dropped: ${show(dropped)}`);
    ctx.expect(dropped.asked?.includes(dropped.later) && dropped.told.length === 1 && dropped.marks.includes("toComplete"), "dropped: the banner asks; « Later »: said, and marked « to complete »");
    ctx.expect(dropped.stayed.x === 800 && dropped.r.notes.includes(dropped.no) && !dropped.r.moved.length, "without an arrival it goes off, moves nobody, and the GM is told");
    ctx.expect(dropped.offered && show(dropped.place) === show({ scene: s.scene, level: s.upper, x: 1350, y: 1250, width: 0, height: 0 }) && !dropped.clean.includes("toComplete") && dropped.gone, "chosen from its menu: written, no mark, no entry left");

    const pasted = await gm(`args.trap = args.dropped; const data = trap().toObject(), first = scene.levels.contents[0].id; delete data._id; await h().update({ "move.place.level": first }); data.flags[L].trap.move.place.level = first;
      const [same] = await scene.createEmbeddedDocuments("Token", [{ ...data, x: 200, y: 200 }]); await wait(1500); const kept = trapHandle(same).trap.move.place;
      const other = await Scene.create({ name: "DAS arrival elsewhere", width: 1500, height: 1500, padding: 0, grid: { size: 100, distance: 5 } }), level = other.levels.contents[0].id; let r = null, lacks = null;
      r = await during(async () => { const [t] = await other.createEmbeddedDocuments("Token", [{ ...data, x: 200, y: 200, level }]); await wait(1500); const { moveToComplete } = await import(S + "adapter/trap-arrival.mjs"); lacks = moveToComplete(trapHandle(t)); });
      const raw = other.tokens.contents[0].toObject().flags[L].trap.move.place ?? null, copy = await other.clone({ name: "DAS arrival elsewhere twin" }, { save: true }); await wait(2000);
      const c = copy.tokens.contents[0], { moveToComplete: incomplete } = await import(S + "adapter/trap-arrival.mjs"), copied = { place: trapHandle(c).trap.move.place ?? null, lacks: incomplete(trapHandle(c)) };
      const twin = await scene.clone({ name: "DAS arrival twin" }, { save: true }); await wait(2000); const t2 = twin.tokens.get(args.trap); return { raw, copied, sameLevel: level === first, kept, notes: r.notes, lacks, asks: text("TrapMoves.ChooseArrival").split("}")[1].slice(0, 30), twin: twin.id, there: t2 ? trapHandle(t2).trap.move.place : "no such token" };`, { dropped: dropped.dropped });
    ctx.log(`pasted: ${show(pasted)}`);
    ctx.expect(pasted.kept?.x === 1350, "pasted on the same scene: its place is kept");
    ctx.expect(pasted.sameLevel && pasted.lacks && pasted.notes.includes(pasted.asks), "on another scene, its first level of the same id: no arrival, the GM is told");
    ctx.expect(pasted.there?.scene === pasted.twin && pasted.there.x === 1350, `the scene duplicated: the arrival is on the new one (${show(pasted.there)})`);

    ctx.expect(pasted.raw === null && pasted.copied.place === null && pasted.copied.lacks, `that scene duplicated: the trap pasted there still has no arrival (${show([pasted.raw, pasted.copied])})`);

    const moved = await gm(`args.trap = args.dropped; const before = show(settings().move.place); function show(v) { return JSON.stringify(v); } await trap().update({ locked: false }); await trap().update({ x: 600, y: 1200, rotation: 90 }, { animate: false }); await wait(800); return { same: show(settings().move.place) === before, x: trap()._source.x };`, { dropped: dropped.dropped });
    ctx.expect(moved.same && moved.x === 600, "the trap moved and turned: its arrival does not follow");

    const here = await gm(`await onLevel(args.upper); await moving({ dir: "away", place: placeAt(1350, 1250) }); await put(walker(), 1300, 1200); await put(hero(), 700, 300); await launches("utility"); const r = await fire([walker(), hero()], 4000); return { ...r, at: [at(walker()), at(hero())], why: text("TrapMoves.Stays.already").replace("{name}", walker().name), held: text("TrapMoves.Refused").split("}")[1].slice(0, 20) };`);
    ctx.log(`already there: ${show(here)}`);
    ctx.expect(here.at[0].x === 1300 && here.at[0].y === 1200 && here.notes.includes(here.why) && !here.notes.includes(here.held) && here.moved.length === 1, "already on the square of arrival: it stays, the GM is told why, the chat speaks of the other alone");
    ctx.expect(here.at[1].x !== 700 && (here.at[1].x !== 1300 || here.at[1].y !== 1200), "the other lands beside it");

    const shut = await gm(`await openWindow(); await ask(); const was = !!banner(); await app().close({ force: true }); await wait(600); return { was, left: !!banner(), state: arrivalPickState() };`);
    ctx.expect(shut.was && !shut.left && shut.state === null, `the window closed during the choice: the banner goes with it (${show(shut)})`);

    const kind = await gm(`const { saveKind } = await import(S + "runtime/trap-kind.mjs"), { carrierOf } = await import(S + "adapter/trap-carrier.mjs"); await moving({ dir: "none" }); const all = game.scenes.contents.flatMap(x => x.tokens.contents).filter(t => (t.actorId === trap().actorId) && (t !== trap()) && trapHandle(t));
      for ( const t of all ) await trapHandle(t).update({ "move.dir": "none", "move.place": null });
      const carrier = carrierOf(trap()), initial = carrier.draft, draft = foundry.utils.deepClone(initial); Object.assign(draft.move, { dir: "away", place: placeAt(1350, 1250) });
      const r = await during(() => saveKind(carrier, initial, draft, null, async () => { await h().update({ "move.dir": "away", "move.place": draft.move.place }); return true; })); return { notes: r.notes, n: all.length, dirs: all.map(t => trapHandle(t).trap.move.dir), lead: text("TrapMoves.KindToComplete").split("{")[0], elsewhere: all.some(t => t.parent !== scene) };`);
    ctx.log(`every trap of this kind: ${show(kind)}`);
    ctx.expect(kind.n > 0 && kind.elsewhere && kind.dirs.every(d => d === "away") && kind.notes.includes(kind.lead) && kind.notes.includes("DAS arrival elsewhere"), "every trap of this kind: the GM is told which ones lack their arrival, with their scene");

    const kinds = await gm(`const first = scene.levels.contents[0].id, place = { scene: scene.id, level: first, x: 1350, y: 1250, width: 0, height: 0 }, move = { dir: "away", to: "feet", level: "", feet: null, place, always: false, counted: null }, box = { type: "rectangle", x: 100, y: 1300, width: 100, height: 100 };
      const made = await scene.createEmbeddedDocuments("Region", [{ name: "DAS zone", shapes: [box], behaviors: [{ type: L + ".trap", name: "DAS zone", disabled: true, system: { move } }] }, { name: "DAS box", shapes: [{ ...box, x: 300 }], behaviors: [{ type: L + ".container", name: "DAS box", system: { trap: { enabled: false, move } } }] }]);
      const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [100, 1100, 200, 1100], door: 1, flags: { [L]: { trap: { enabled: true, move } } } }]); await wait(1000);
      const read = x => { const beh = n => x.regions.getName(n)?.behaviors.contents[0], z = beh("DAS zone"), b = beh("DAS box"), d = x.walls.find(w => w.flags[L]?.trap?.move); return { zone: z?._source.system.move?.place ?? null, box: b?._source.system.trap?.move?.place ?? null, door: d?._source.flags[L].trap.move.place ?? null, n: [z, b, d].filter(Boolean).length }; };
      const other = await Scene.create({ name: "DAS arrival kinds", width: 1500, height: 1500, padding: 0, grid: { size: 100, distance: 5 } }), strip = d => { const o = d.toObject(); delete o._id; return o; };
      const r = await during(async () => { await other.createEmbeddedDocuments("Region", made.map(strip)); await other.createEmbeddedDocuments("Wall", [strip(door)]); await wait(1500); }); const pasted = read(other);
      await other.regions.getName("DAS zone").behaviors.contents[0].update({ disabled: false }); await other.regions.getName("DAS box").behaviors.contents[0].update({ "system.trap.enabled": true });
      const copy = await other.clone({ name: "DAS arrival kinds twin" }, { save: true }); await wait(2000); const twin = await scene.clone({ name: "DAS arrival origin twin" }, { save: true }); await wait(2000);
      const out = { here: read(scene), pasted, copy: read(copy), twin: read(twin), id: twin.id, notes: r.notes }; const t0 = performance.now(); await other.createEmbeddedDocuments("Wall", Array.from({ length: 2000 }, (_, i) => ({ c: [i % 1400, 10, (i % 1400) + 5, 20] }))); out.walls = Math.round(performance.now() - t0);
      await scene.deleteEmbeddedDocuments("Region", made.map(m => m.id), { dloTrapDelete: true }); await door.delete({ dloTrapDelete: true }); return out;`, {}, 90000);
    ctx.log(`zone, chest, door: ${show(kinds)}`);
    const none = k => k.n === 3 && !k.zone && !k.box && !k.door;
    ctx.expect(kinds.here.zone && kinds.here.box && kinds.here.door && none(kinds.pasted), "a zone switched off, a chest, a door pasted on another scene: no arrival left in their data");
    ctx.expect(none(kinds.copy), "switched on there, then that scene duplicated: still none");
    ctx.expect(["zone", "box", "door"].every(k => kinds.twin[k]?.scene === kinds.id), "their own scene duplicated: each has its arrival on the new one, switched off or not");
  }
};
