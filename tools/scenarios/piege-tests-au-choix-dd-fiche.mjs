/**
 * TRP-16, TRP-269 (darsh-loot#36): a trap given an actor and another disarm check in the same « Save » keeps the DCs of that actor's sheet.
 * A trap zone and a trapped door, in the GM's client, with two stand-in actors whose text holds checks as the premium traps do:
 *  1. no actor yet: the first one and « Arcana » are chosen, saved: the DCs are the sheet's, the check is Arcana;
 *  2. the second one and « Athletics »: the DCs are the second sheet's, not the first's, the check is Athletics.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

export default {
  name: "loot — TRP-16/269: an actor and another disarm check chosen in one « Save »: the DCs are still the sheet's",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "sheet's DCs");
    if ( !set ) return;
    const { gm } = set, show = v => JSON.stringify(v);
    const made = await gm(`
      const sheet = async (name, spot, disarm) => (await Actor.implementation.create({ name, type: "npc", img: "icons/svg/trap.svg", flags: { [L]: { test: true } }, system: { details: { type: { value: "custom", custom: "Trap" } } },
        items: [{ name: "Checks", type: "feat", system: { description: { value: "<p>[[/check prc " + spot + "]] [[/check slt " + disarm + "]]</p>" }, activities: { dasDart000000000: { _id: "dasDart000000000", type: "damage", damage: { parts: [{ number: 1, denomination: 4, types: ["piercing"] }] } } } } }] })).uuid;
      const first = await sheet("DAS sheet one", 13, 16), second = await sheet("DAS sheet two", 11, 22);
      const [r] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS sheet zone", shapes: [{ type: "rectangle", x: 400, y: 400, width: 100, height: 100 }], levels: args.level ? [args.level] : [], behaviors: [{ type: "darsh-loot.trap", name: "DAS sheet zone", system: { label: "DAS sheet zone" } }] }]);
      const [w] = await scene.createEmbeddedDocuments("Wall", [{ c: [900, 700, 1000, 700], door: 1, flags: { [L]: { trap: { enabled: true } } } }]);
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs"); await wait(800);
      openTrapEditor(r.behaviors.contents[0]); await wait(4000); await TrapEditor.open.get(r.behaviors.contents[0].uuid)?.close();   // the first window of a client reads the premium packs
      return { first, second, zone: r.behaviors.contents[0].uuid, door: w.uuid };`);
    if ( !ctx.expect(made?.zone && made.door, "a zone, a door and two sheets") ) return;

    const choose = (uuid, actor, check) => gm(`
      const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs"), doc = fromUuidSync(args.uuid); openTrapEditor(doc);
      const app = await until(() => { const a = TrapEditor.open.get(args.uuid); return (a?.rendered && a.element.querySelector('[data-draft="disarmCheck"]')) ? a : null; }); if ( !app ) return null;
      app.which = "own"; app.draft = { ...app.draft, actor: args.actor }; await app.render(); await wait(400);
      const field = app.element.querySelector('[data-draft="disarmCheck"]'); field.value = args.check; field.dispatchEvent(new Event("change", { bubbles: true })); await wait(300);
      app.submit(); for ( let n = 0; n < 30 && app.rendered; n++ ) { document.querySelector('dialog [data-action="one"], .dialog [data-action="one"]')?.click(); await wait(100); }
      await wait(1500); const t = trapHandle(doc);
      return { closed: !app.rendered, actor: t.trap.actor === args.actor, skill: t.hidden.skill, dc: t.hidden.dc, disarmDc: t.trap.disarmDc, check: t.trap.disarmCheck, failure: t.trap.failure };`, { uuid, actor, check });
    const reads = (r, dc, disarmDc, check) => !!r && r.closed && r.actor && (r.skill === "prc") && (r.dc === dc) && (r.disarmDc === disarmDc) && (r.check === check) && (r.failure === "trigger");
    for ( const kind of ["zone", "door"] ) {
      const one = await choose(made[kind], made.first, "arc");
      ctx.expect(reads(one, 13, 16, "arc"), `${kind}: the first sheet's DCs, with Arcana (${show(one)})`);
      const two = await choose(made[kind], made.second, "ath");
      ctx.expect(reads(two, 11, 22, "ath"), `${kind}: the second sheet's DCs, with Athletics (${show(two)})`);
    }
  }
};
