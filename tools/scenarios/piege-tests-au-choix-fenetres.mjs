/**
 * TRP-268 to TRP-273 (darsh-loot#18, #36): the check that spots a trap and the one that disarms it, chosen in the windows. In the GM's client:
 *  1. « Create a trap »: every dnd5e skill to spot it, every skill and every tool to disarm it, under dnd5e's own names; the choice is in
 *     the sentence and in the recap, then on the trap dropped on the scene;
 *  2. the window of a placed trap shows that choice, changes it, and keeps it when it is opened again;
 *  3. a trap written before the choice existed reads Perception and thieves' tools; its window saved without a change writes nothing;
 *  4. the wall's window, a tile's zone and a container offer the same skills, and the wall keeps the one chosen.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const LOCAL = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const el = sel => TrapCreator.instance?.element?.querySelector(sel);
  const press = async sel => { el(sel).click(); await wait(400); };
  const type = async (sel, value) => { const i = el(sel); i.focus(); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(400); };
  const say = () => el(".dlo-creator-say").textContent.replace(/\\s+/g, " ").trim();
  const goTo = async step => { for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== step); k++ ) await press('button[type="submit"]'); };
  const read = select => select && { value: select.value, ids: [...select.options].map(o => o.value), labels: Object.fromEntries([...select.options].map(o => [o.value, o.textContent.trim()])),
    groups: [...select.querySelectorAll("optgroup")].map(g => g.label) };
  const SKILLS = Object.keys(CONFIG.DND5E.skills), TOOLS = Object.keys(CONFIG.DND5E.tools);
  const toolName = id => dnd5e.documents.Trait.keyLabel(id, { trait: "tool" });
  const same = (a, b) => [...a].sort().join() === [...b].sort().join();
  /** Nothing missing, nothing twice, every name dnd5e's own (thieves' tools have this module's), none left as an id. */
  const whole = (list, tools) => !!list && same(list.ids, tools ? [...SKILLS, ...TOOLS] : SKILLS)
    && SKILLS.every(id => list.labels[id] === CONFIG.DND5E.skills[id].label) && (!tools || TOOLS.every(id => (id === "thief") || ((list.labels[id] === toolName(id)) && (list.labels[id] !== id))));
  /** The window of a placed trap, its advanced options drawn. */
  const editor = async uuid => { const app = await until(() => { const a = TrapEditor.open.get(uuid); return (a?.rendered && a.element.querySelector('[data-draft="disarmCheck"]')) ? a : null; }); await wait(300); return app; };
  const field = (app, path) => app.element.querySelector('[data-draft="' + path + '"]');
  const choose = async (app, path, value) => { const i = field(app, path); i.value = value; i.dispatchEvent(new Event("change", { bubbles: true })); await wait(400); };
  const save = async app => { app.submit(); for ( let n = 0; n < 40 && app.rendered; n++ ) { document.querySelector('dialog [data-action="one"], .dialog [data-action="one"]')?.click(); await wait(100); } await wait(600); return !app.rendered; };
  const stored = doc => JSON.stringify(doc._source.flags[L]);`;

export default {
  name: "loot — TRP-268: the checks that spot and disarm a trap, chosen among dnd5e's skills and tools in every window",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "checks chosen, windows");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(LOCAL + code, extra), show = v => JSON.stringify(v);

    // 1. « Create a trap »
    const lists = await gm(`
      game.modules.get(L).api.openTrapCreator({ name: "DAS checks pit" }); await until(() => el(".dlo-creator-footer")); await wait(300); await goTo("spot");
      const skill = read(el('[name="skill"]')), tools = read(el('[name="tools"]'));
      return { at: TrapCreator.instance.at, skill: { value: skill?.value, whole: whole(skill, false), first: skill?.ids.slice(0, 3), groups: skill?.groups },
        tools: { value: tools?.value, whole: whole(tools, true), first: tools?.ids.slice(0, 3), groups: tools?.groups, smith: tools?.labels.smith }, before: say(), n: [SKILLS.length, TOOLS.length] };`);
    ctx.log(`creator: ${show(lists)}`);
    ctx.expect(lists?.skill.value === "prc" && lists.tools.value === "thief", "a new trap: Perception and thieves' tools, as before");
    ctx.expect(lists?.skill.whole && lists.tools.whole, "every dnd5e skill spots it, every skill and every tool disarms it, once each, under dnd5e's names");
    ctx.expect(lists?.skill.first.join() === "prc,arc,inv" && lists.tools.first.join() === "thief,slt,arc" && lists.skill.groups.length === 1 && lists.tools.groups.length === 5 && lists.tools.groups.every(g => g && !g.startsWith("DLO.")),
      "the usual ones first, then the skills, the tools by family");

    const made = await gm(`
      await type('[name="skill"]', "sur"); await type('[name="spotDc"]', "17"); await type('[name="tools"]', "smith"); await type('[name="disarmDc"]', "18");
      const names = { skill: CONFIG.DND5E.skills.sur.label, tool: toolName("smith") }, sentence = say(), kept = [el('[name="skill"]').value, el('[name="tools"]').value];
      await goTo("check"); const recap = [...document.querySelectorAll(".dlo-creator-recap > div")].map(r => r.innerText.replace(/\\s+/g, " ")).join(" | ");
      await press('button[type="submit"]'); const a = await until(() => game.actors.getName("DAS checks pit")); await until(() => !TrapCreator.instance); await wait(400);
      return { names, sentence, kept, recap, uuid: a?.uuid };`);
    ctx.log(`made: ${show(made)}`);
    ctx.expect(made?.kept.join() === "sur,smith" && [made.sentence, made.recap].every(t => t.includes(made.names.skill) && t.includes(made.names.tool) && t.includes("17") && t.includes("18")), "the choice is read in the sentence and in the recap");
    s.trap = await gm(`const { token } = await drop("Actor", args.uuid, 850, 450); return token?.id ?? null;`, { uuid: made?.uuid });
    if ( !ctx.expect(s.trap, "the trap dropped") ) return;
    const born = await gm(`const t = settings(); return [t.hidden?.skill, t.hidden?.dc, t.disarmCheck, t.disarmDc];`);
    ctx.expect(born?.join() === "sur,17,smith,18", `the trap on the scene has it (${show(born)})`);

    // 2. A placed trap. The window is opened by a call of its own: the first one of a client reads the premium packs.
    await gm(`openTrapEditor(trap()); await wait(4000); return true;`);
    const placed = await gm(`
      const app = await editor(trap().uuid), skill = read(field(app, "hidden.skill")), check = read(field(app, "disarmCheck"));
      const hints = app.element.textContent; const told = hints.includes(toolName("smith")) && hints.includes(CONFIG.DND5E.skills.sur.label);
      const out = { skill: skill.value, check: check.value, whole: whole(skill, false) && whole(check, true), told };
      await choose(app, "disarmCheck", "slt"); await choose(app, "hidden.skill", "nat"); out.closed = await save(app);
      const t = settings(); return { ...out, stored: [t.hidden.skill, t.hidden.dc, t.disarmCheck, t.disarmDc] };`);
    ctx.log(`placed: ${show(placed)}`);
    ctx.expect(placed?.skill === "sur" && placed.check === "smith" && placed.whole && placed.told, "the placed trap's window shows the two checks, named in its basic settings too");
    ctx.expect(placed?.closed && placed.stored.join() === "nat,17,slt,18", "changed there and saved: the two checks, and nothing else, have changed");
    const again = await gm(`
      openTrapEditor(trap()); const app = await editor(trap().uuid), before = stored(trap()), shown = [field(app, "hidden.skill").value, field(app, "disarmCheck").value];
      const closed = await save(app); return { shown, closed, untouched: stored(trap()) === before };`);
    ctx.expect(again?.shown.join() === "nat,slt" && again.closed && again.untouched, `opened again: still there; saved without a change, nothing written (${show(again)})`);

    // 3. A trap from before.
    const old = await gm(`
      const { token } = await drop("Actor", args.darts, 450, 850); await token.update({ ["flags." + L + ".trap"]: { enabled: true, actor: token.actor.uuid, disarmDc: 19, rearm: "gm", hidden: { enabled: true, dc: 14 } } }); await wait(500);
      const raw = token._source.flags[L].trap, t = trapHandle(token); return { id: token.id, uuid: token.uuid, raw: [raw.hidden.skill ?? null, raw.disarmCheck ?? null], reads: [t.hidden.skill, t.trap.disarmCheck] };`);
    await gm(`openTrapEditor(fromUuidSync(args.uuid)); await wait(1500); return true;`, { uuid: old?.uuid });
    const kept = await gm(`
      const token = fromUuidSync(args.uuid), before = stored(token), app = await editor(args.uuid), shown = [field(app, "hidden.skill").value, field(app, "disarmCheck").value], closed = await save(app);
      return { shown, closed, untouched: stored(token) === before };`, { uuid: old?.uuid });
    ctx.expect(old?.raw.join() === "," && old.reads.join() === "prc,thief", `a trap with neither choice written reads Perception and thieves' tools (${show(old)})`);
    ctx.expect(kept?.shown.join() === "prc,thief" && kept.closed && kept.untouched, `its window saved without a change writes nothing (${show(kept)})`);

    // 4. What else is hidden.
    const wall = await gm(`
      const [w] = await scene.createEmbeddedDocuments("Wall", [{ c: [1500, 300, 1500, 600], door: 2 }]); await w.sheet.render({ force: true });
      const select = await until(() => w.sheet.element?.querySelector('[name="flags.darsh-loot.hidden.skill"]')), list = read(select);
      w.sheet.element.querySelector('[name="flags.darsh-loot.hidden.enabled"]').checked = true; select.value = "his"; select.dispatchEvent(new Event("change", { bubbles: true })); await wait(300);
      await w.sheet.submit(); await wait(600); const flag = w.getFlag(L, "hidden"); await w.sheet.close();
      return { value: list.value, whole: whole(list, false), flag: [flag?.enabled, flag?.skill] };`);
    ctx.expect(wall?.value === "prc" && wall.whole && wall.flag.join() === "true,his", `a hidden wall: the same skills, the one chosen is kept (${show(wall)})`);
    const others = await gm(`
      const { promptTileZone } = await import(S + "apps/tile-zone-dialog.mjs");
      const answer = promptTileZone({ types: [{ kind: "container", id: "darsh-loot.container" }], name: "DAS checks tile" }), select = await until(() => document.querySelector('dialog [name="skill"], .application [name="skill"]')), tile = read(select);
      const app = [...foundry.applications.instances.values()].find(a => a.element?.contains(select)); await app.close(); await answer.catch(() => null);
      const [r] = await scene.createEmbeddedDocuments("Region", [{ name: "DAS checks chest", shapes: [{ type: "rectangle", x: 1100, y: 200, width: 100, height: 100 }], behaviors: [{ type: "darsh-loot.container", name: "DAS checks chest", system: { label: "DAS checks chest", hidden: { enabled: true, skill: "med" } } }] }]);
      const b = r.behaviors.contents[0]; await b.sheet.render({ force: true }); const chest = read(await until(() => b.sheet.element?.querySelector('[name="system.hidden.skill"]'))); await b.sheet.close();
      return { tile: [tile?.value, whole(tile, false)], chest: [chest?.value, whole(chest, false)], stored: b._source.system.hidden.skill };`);
    ctx.log(`others: ${show(others)}`);
    ctx.expect(others?.tile.join() === "prc,true" && others.chest.join() === "med,true" && others.stored === "med", "a tile's zone and a container: the same skills, the one chosen is kept");
    await gm(`const stores = game.actors.filter(a => (a.getFlag(L, "containerOf") ?? "").startsWith("Scene." + args.scene + ".")); if ( stores.length ) await Actor.implementation.deleteDocuments(stores.map(a => a.id)); return true;`);
  }
};
