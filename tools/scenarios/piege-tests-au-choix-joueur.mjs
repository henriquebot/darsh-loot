/**
 * TRP-268, TRP-271, TRP-272 (darsh-loot#18, #36): the checks chosen, played by the real client of « claude player », watched at the GM's:
 *  1. passive: walking by, Survival finds the trap set to Survival, not the one set to Perception with the same DC;
 *  2. search: Nature finds what is set to Nature; the player reads neither the skill nor the DC, the GMs' message names the skill;
 *  3. disarming with another skill (Athletics): the question names it, without the DC; the roll is that one; disarmed;
 *  4. disarming with another tool (smith's tools), which the character neither owns nor is proficient with: rolled all the same, with the
 *     ability alone; the trap follows the total;
 *  5. a trap from before the choice: thieves' tools, asked with the same sentence as before.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapTokenScene } from "../lib/trap-token-scene.mjs";

const HERO = `const hero = scene.tokens.get(args.hero), zone = name => scene.regions.find(r => r.name === name)?.behaviors.contents[0], h = name => trapHandle(zone(name));`;

export default {
  name: "loot — TRP-268: a trap spotted and disarmed with the checks the GM chose, on the player's client",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapTokenScene(ctx, "checks chosen, player");
    if ( !set ) return;
    const { player } = set, gm = (code, extra) => set.gm(HERO + code, extra), show = v => JSON.stringify(v);

    const kept = await gm(`
      const keys = ["searchDuration", "searchCooldown", "disarmDuration", "searchMerge"], { skills, tools } = hero.actor._source.system;
      const kept = { settings: Object.fromEntries(keys.map(k => [k, game.settings.get(L, k)])), skills: Object.fromEntries(["sur", "nat", "ath"].map(k => [k, skills?.[k]?.bonuses ?? null])), smith: tools?.smith ?? null };
      for ( const [k, v] of Object.entries({ searchDuration: 0, searchCooldown: 0, disarmDuration: 0, searchMerge: false }) ) await game.settings.set(L, k, v);
      return kept;`);
    ctx.restore(() => gm(`
      for ( const [k, v] of Object.entries(args.kept.settings) ) await game.settings.set(L, k, v);
      const update = {}; for ( const [k, b] of Object.entries(args.kept.skills) ) { update["system.skills." + k + ".bonuses.check"] = b?.check ?? ""; update["system.skills." + k + ".bonuses.passive"] = b?.passive ?? ""; }
      await hero?.actor.update(update); await hero?.actor.unsetFlag(L, "lastSearch"); return true;`, { kept }).catch(err => ctx.log(`cleanup: ${err.message}`)));
    ctx.expect(kept && !kept.smith, "the character is not proficient with smith's tools");
    const start = await gm(`
      await hero.actor.update({ "system.skills.sur.bonuses.passive": "+40", "system.skills.nat.bonuses.check": "+50", "system.skills.ath.bonuses.check": "+50" });
      const zoneOf = (name, x, y, system) => ({ name, shapes: [{ type: "rectangle", x, y, width: 100, height: 100 }], levels: args.level ? [args.level] : [], behaviors: [{ type: "darsh-loot.trap", name, system: { label: name, actor: args.darts, failure: "nothing", ...system } }] });
      const hidden = (skill, passive) => ({ enabled: true, found: false, skill, dc: 37, passive, radius: 30 }), open = { enabled: false };
      await scene.createEmbeddedDocuments("Region", [
        zoneOf("Spot survival", 600, 300, { hidden: hidden("sur", 30) }), zoneOf("Spot perception", 800, 300, { hidden: hidden("prc", 30) }), zoneOf("Spot nature", 600, 700, { hidden: hidden("nat", 0) }),
        zoneOf("Disarm athletics", 800, 600, { hidden: open, disarmCheck: "ath", disarmDc: 33 }), zoneOf("Disarm smith", 600, 500, { hidden: open, disarmCheck: "smith", disarmDc: 33 }), zoneOf("Disarm smith easy", 800, 500, { hidden: open, disarmCheck: "smith", disarmDc: 2 }),
        zoneOf("Disarm before", 700, 600, { hidden: open, disarmDc: 33 })]);
      await wait(1200); const k = hero.actor.system.skills; return { passive: [k.sur.passive, k.prc.passive], at: [hero.x, hero.y] };`);
    ctx.log(`start: ${show(start)}`);
    if ( !ctx.expect(start?.passive[0] >= 37 && start.passive[1] < 37, `Survival alone reaches the DC (${show(start?.passive)})`) ) return;

    // 1. Passive, the player moves their own token.
    await player(`await scene.tokens.get(args.hero).update({ x: 700, y: 500 }, { teleport: true }); await wait(2500); return true;`);
    const passive = await gm(`return ["Spot survival", "Spot perception", "Spot nature"].map(n => h(n).hidden.found === true);`);
    ctx.expect(passive?.join() === "true,false,false", `walking by: found with Survival, not with Perception at the same DC (${show(passive)})`);

    // 2. Search, from the player's page. What a page shows of the messages made since.
    const SAID = `const said = known => [...game.messages].filter(m => !known.has(m.id)).map(m => ({ id: m.id, roll: m.isContentVisible && !!m.rolls.length, skill: m.system?.skill ?? null, tool: m.system?.tool ?? null, total: m.rolls[0]?.total ?? null, formula: m.rolls[0]?.formula ?? null,
      text: document.querySelector('[data-message-id="' + m.id + '"]')?.innerText.replace(/\\s+/g, " ").trim() ?? "" }));`;
    const searched = await player(`${SAID}
      const { requestSearch } = await import(S + "runtime/hidden.mjs"), known = new Set(game.messages.keys());
      const r = await requestSearch(scene.tokens.get(args.hero)); await wait(2000);
      return { gm: game.user.isGM, r, said: said(known), nature: CONFIG.DND5E.skills.nat.label };`);
    const found = await gm(`const m = game.messages.filter(m => m.getFlag(L, "searchReport")).at(-1); return { nature: h("Spot nature").hidden.found, perception: h("Spot perception").hidden.found, report: m?.content.replace(/<[^>]+>/g, " ") ?? "", label: CONFIG.DND5E.skills.nat.label };`);
    ctx.log(`searched: ${show(searched)}`);
    ctx.log(`GM's report: ${found?.report}`);
    ctx.expect(searched && !searched.gm && found?.nature === true && found.perception === false, "the player's search finds what is set to Nature");
    ctx.expect(searched?.said.length > 0 && searched.said.every(m => !m.roll && !m.text.includes(searched.nature) && !/\b37\b/.test(m.text)), "the player reads neither the skill rolled nor the DC");
    ctx.expect(found?.report.includes(found.label) && found.report.includes("37"), "the GMs' message names the skill, with the DC");

    // 3 to 5. Disarm, from the player's page, the question answered by its own button.
    const disarm = name => player(`${SAID}
      const { requestDisarm } = await import(S + "runtime/traps.mjs"), zone = scene.regions.find(r => r.name === args.name).behaviors.contents[0], known = new Set(game.messages.keys());
      const answer = requestDisarm(zone, scene.tokens.get(args.hero)); let yes; for ( let i = 0; i < 50 && !yes; i++ ) { await wait(100); yes = [...document.querySelectorAll('[data-action="yes"]')].find(b => b.offsetParent); }
      const asked = yes?.closest("dialog, .application")?.querySelector("p")?.innerText ?? null; yes?.click(); const r = await answer; await wait(1500);
      const ready = k => game.i18n.localize(k), smith = dnd5e.documents.Trait.keyLabel("smith", { trait: "tool" });
      const list = said(known); return { asked, r, rolls: list.filter(m => m.roll), texts: list.map(m => m.text), labels: { ath: CONFIG.DND5E.skills.ath.label, smith }, before: game.i18n.format("DLO.TrapZone.ConfirmText", { name: scene.tokens.get(args.hero).name, trap: "@" }).split("@").at(-1) };`, { name });
    const state = name => gm(`const t = h(args.name).trap; return { disarmed: t.disarmed, armed: t.armed };`, { name });
    const quiet = d => !/\b33\b/.test([d?.asked, ...(d?.texts ?? [])].join(" "));

    const skill = await disarm("Disarm athletics"), skillAfter = await state("Disarm athletics");
    ctx.log(`another skill: ${show(skill)}`);
    ctx.expect(skill?.asked?.includes(skill.labels.ath) && skill.rolls.length === 1 && skill.rolls[0].skill === "ath" && !skill.rolls[0].tool, "another skill: the question names it, the roll is that one");
    ctx.expect(skill?.r?.ok === true && skillAfter?.disarmed === true && !skillAfter.armed, "the trap is disarmed");
    const tool = await disarm("Disarm smith"), toolAfter = await state("Disarm smith");
    ctx.log(`another tool: ${show(tool)}`);
    ctx.expect(tool?.asked?.includes(tool.labels.smith) && tool.labels.smith !== "smith" && tool.rolls.length === 1 && tool.rolls[0].tool === "smith" && !tool.rolls[0].skill, "another tool: the question names it, the roll is that one");
    ctx.expect(tool?.r?.ok === false && !toolAfter?.disarmed && toolAfter.armed, "missed: still armed");
    const easy = await disarm("Disarm smith easy"), easyAfter = await state("Disarm smith easy");
    ctx.expect(easy?.rolls[0]?.tool === "smith" && (easy.rolls[0].total >= 2) === easyAfter?.disarmed, `neither owned nor mastered: rolled, and the trap follows the total (${show([easy?.rolls, easyAfter])})`);
    const before = await disarm("Disarm before");
    ctx.log(`a trap from before: ${show(before)}`);
    ctx.expect(before?.asked?.endsWith(before.before) && before.rolls.length === 1 && before.rolls[0].tool === "thief", "a trap left alone: thieves' tools, asked as before");
    ctx.expect([skill, tool, easy, before].every(quiet), "the player never reads the DC to disarm");
  }
};
