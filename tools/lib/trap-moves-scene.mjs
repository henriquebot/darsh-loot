/**
 * What the scenarios of a trap that moves its victims share (`tools/scenarios/piege-deplace-*.mjs`, TRP-239 to TRP-254): the scene of
 * tools/lib/trap-token-scene.mjs with two levels, « Cellar » (0 to 20 ft) and « Hall » (20 to 40 ft), a trap placed in the Hall, the hero
 * and the walker beside it, and the gestures in the GM's page (`MOVES`).
 */
import { pageScript } from "./page-script.mjs";
import { TOOLS, trapTokenScene } from "./trap-token-scene.mjs";

export const MOVES = `
  const { fireTrap } = await import(S + "runtime/traps.mjs");
  const { movesPending } = await import(S + "runtime/trap-verdict.mjs");
  const hero = () => scene.tokens.get(args.hero), walker = () => scene.tokens.get(args.walker), h = () => trapHandle(trap());
  const hpOf = t => t.actor.system.attributes.hp.value + (t.actor.system.attributes.hp.temp ?? 0);
  const at = t => ({ x: t._source.x, y: t._source.y, e: t._source.elevation, l: t._source.level, hp: hpOf(t), prone: t.actor.statuses.has("prone"), falling: t.actor.statuses.has("falling") });
  const put = async (t, x, y, level=args.upper, elevation=20) => {
    await t.move({ x, y, elevation, level, action: "displace" }, { animate: false });
    if ( t.actor.statuses.has("prone") ) await t.actor.toggleStatusEffect("prone", { active: false });
  };
  /** What the trap launches: one activity, or nothing. */
  const launches = async (type, over={}) => {
    const actor = trap().actor, id = "dasMove000000000";
    await actor.deleteEmbeddedDocuments("Item", actor.items.map(i => i.id));
    await actor.createEmbeddedDocuments("Item", [{ name: "Blow", type: "feat", system: { activities: { [id]: { _id: id, type, ...over } } } }]);
  };
  const HURT = n => ({ parts: [{ custom: { enabled: true, formula: String(n) }, types: ["force"] }] });
  const moving = move => h().update({ move: { dir: "none", to: "feet", level: "", feet: null, always: false, counted: null, ...move }, armed: true, triggeredAt: null });
  /** The cards and the notices while \`run\` goes on, and a little after. */
  const during = async (run, after=2500) => {
    ui.notifications.clear(); await wait(300);
    const cards = [], info = ui.notifications.info, notes = [];
    const hook = Hooks.on("createChatMessage", m => cards.push({ fall: !!m.flags.dnd5e?.context?.fall, moved: !!m.flags[L]?.trapMoved, text: m.flags[L]?.trapMoved ? m.content.replace(/<[^>]*>/g, "").trim() : "", roll: m.rolls.map(r => r.formula).join() }));
    ui.notifications.info = function(text, ...rest) { notes.push(text); return info.call(this, text, ...rest); };
    try { const result = await run(); await wait(after); return { result, falls: cards.filter(c => c.fall), moved: cards.filter(c => c.moved), notes: notes.join(" | ") + " || " + (document.querySelector("#notifications")?.textContent ?? "") }; }
    finally { Hooks.off("createChatMessage", hook); ui.notifications.info = info; }
  };
  const settled = (ms=60000) => until(() => !movesPending(), ms);
  const fire = (targets, after) => during(async () => { const went = await fireTrap(h(), null, { gm: true, choice: { targets } }); await settled(); return went; }, after);
  const question = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element.classList.contains("dlo-trap-victims"));
`;

/** @returns {Promise<{ s: object, gm: Function, player: Function }|null>} */
export async function trapMovesScene(ctx, label, { grid=null }={}) {
  const set = await trapTokenScene(ctx, label);
  if ( !set ) return null;
  const { s } = set, page = pageScript(ctx, TOOLS, () => s);
  Object.assign(s, await page(`
    if ( args.grid !== null ) { await scene.update({ "grid.type": args.grid }); await until(() => canvas.ready && !canvas.loading); }
    const hero = scene.tokens.get(args.hero), walker = scene.tokens.get(args.walker);
    const hp = { value: hero.actor.system.attributes.hp.value, temp: hero.actor.system._source.attributes.hp.temp, prone: hero.actor.statuses.has("prone") };
    await hero.actor.update({ "system.attributes.hp.value": hero.actor.system.attributes.hp.max, "system.attributes.hp.temp": 60 });
    await game.actors.get(walker.actorId).update({ "system.attributes.hp": { value: 300, max: 300 } });
    await walker.actor.update({ "system.attributes.hp": { value: 300, max: 300 } });
    await scene.levels.contents[0].update({ name: "Cellar", elevation: { bottom: 0, top: 20 } });
    const [upper] = await scene.createEmbeddedDocuments("Level", [{ name: "Hall", elevation: { bottom: 20, top: 40 } }]);
    await hero.move({ x: 700, y: 700, elevation: 20, level: upper.id, action: "displace" }, { animate: false });
    await walker.move({ x: 1000, y: 700, elevation: 20, level: upper.id, action: "displace" }, { animate: false });
    await scene.view({ level: upper.id }); await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === upper.id));
    await wait(500);
    const { token } = await drop("Actor", args.darts, 450, 450);
    return { upper: upper.id, lower: scene.levels.contents.find(l => l.id !== upper.id).id, trap: token?.id ?? null, heroWas: hp };`, { grid }));
  ctx.restore(() => page(`const actor = scene.tokens.get(args.hero)?.actor; if ( !actor ) return false;
    await actor.update({ "system.attributes.hp.value": args.heroWas.value, "system.attributes.hp.temp": args.heroWas.temp }); await actor.toggleStatusEffect("prone", { active: args.heroWas.prone }); return true;`).catch(err => ctx.log(`cleanup: ${err.message}`)));
  if ( !ctx.expect(s.trap && s.upper, "two levels, a trap in the Hall") ) return null;
  return { ...set, gm: pageScript(ctx, TOOLS + MOVES, () => s) };
}
