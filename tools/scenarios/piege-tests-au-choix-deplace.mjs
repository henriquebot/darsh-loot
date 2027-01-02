/**
 * TRP-246, TRP-255, TRP-268, TRP-269 (darsh-loot#36 with lot 4): a trap with both checks chosen by the GM and a movement keeps both, in the GM's client:
 *  1. « Create a trap »: Survival, smith's tools and a fall of 20 ft; the same with a teleport: on the actor, then on the trap dropped;
 *  2. « Edit the trap »: the disarm check changed alone leaves the fall, the fall changed alone leaves the checks;
 *  3. the placed trap's window: the same, then both changed in one « Save », the arrival chosen on the scene.
 *
 * On the bench: `npm run banc:passe -- --banc auto --module darsh-loot "<worktree>" "<this file's full path>"`.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";
import { ARRIVAL } from "../lib/trap-arrival-page.mjs";

const PAGE = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs");
  const on = q => TrapCreator.instance?.element?.querySelector(q);
  const press = async q => { on(q).click(); await wait(500); };
  const put2 = async (name, value) => { const i = on('[name="' + name + '"]'); i.value = value; i.dispatchEvent(new Event("input", { bubbles: true })); await wait(500); };
  const openCreator = async given => { game.modules.get(L).api.openTrapCreator(given); await until(() => on(".dlo-creator-footer")); await wait(400); };
  const next = async step => { for ( let k = 0; (k < 10) && TrapCreator.instance && (TrapCreator.instance.at !== step); k++ ) await press('button[type="submit"]'); };
  const jump = step => press('[data-action="goStep"][data-step="' + step + '"]');
  const finish = async () => { await next("check"); await press('button[type="submit"]'); await until(() => !TrapCreator.instance); await wait(600); };
  const told = t => ({ skill: t.hidden?.skill, spot: t.hidden?.dc, check: t.disarmCheck, dc: t.disarmDc, dir: t.move?.dir, feet: t.move?.feet ?? null, place: t.move?.place ?? null });
  const own = a => told(a.prototypeToken.flags[L].trap), mine = () => told(settings());
  const save = async () => { el('button[type="submit"]').click(); for ( let n = 0; n < 40 && app(); n++ ) { document.querySelector('dialog [data-action="one"], .dialog [data-action="one"]')?.click(); await wait(100); } await wait(600); return !app(); };
`;

export default {
  name: "loot — TRP-246/268/269: a trap with chosen checks and a movement keeps both, from the creator and from its window",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "checks and moves");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(ARRIVAL + PAGE + code, extra), show = v => JSON.stringify(v);
    ctx.restore(() => gm(`banner()?.querySelector("button").click(); await TrapCreator.instance?.close({ force: true }); await app()?.close({ force: true }); return true;`));
    const is = (t, skill, spot, check, dc, dir, feet=null) => !!t && (t.skill === skill) && (t.spot === spot) && (t.check === check) && (t.dc === dc) && (t.dir === dir) && ((feet === null) || (t.feet === feet));
    const create = (name, dir, feet) => gm(`
      await openCreator({ name: args.name }); await next("strike"); await put2("move.dir", args.dir); if ( args.feet ) await put2("move.feet", String(args.feet));
      await next("spot"); await put2("skill", "sur"); await put2("spotDc", "17"); await put2("tools", "smith"); await put2("disarmDc", "18"); const say = on(".dlo-creator-say").textContent.replace(/\\s+/g, " ").trim();
      await finish(); const a = game.actors.getName(args.name); return { say, uuid: a?.uuid, own: a && own(a) };`, { name, dir, feet });
    /** A trap that teleports asks for its arrival at once: « Later », or that banner would take the click meant for another trap. */
    const dropped = (uuid, x, wait) => gm(`const { token } = await drop("Actor", args.uuid, args.x, 850); args.trap = token?.id; const asked = !!(await until(banner, args.wait)); banner()?.querySelector("button").click(); await until(() => !banner()); return { id: token?.id, asked, mine: token && mine() };`, { uuid, x, wait });

    // 1. « Create a trap ».
    const fall = await create("DAS checks fall", "down", 20), away = await create("DAS checks away", "away", null);
    ctx.log(`created: ${show([fall, away])}`);
    ctx.expect(is(fall?.own, "sur", 17, "smith", 18, "down", 20), "created with a fall: the actor has the checks and the fall");
    ctx.expect(is(away?.own, "sur", 17, "smith", 18, "away"), "created with a teleport: the actor has the checks and the teleport");
    const fell = await dropped(fall?.uuid, 850, 500), went = await dropped(away?.uuid, 1150, 5000);
    ctx.expect(is(fell?.mine, "sur", 17, "smith", 18, "down", 20) && is(went?.mine, "sur", 17, "smith", 18, "away"), `dropped: both traps have them (${show([fell, went])})`);
    ctx.expect(!fell?.asked && went?.asked, "only the one that teleports asks for its arrival when dropped");
    if ( !fell?.id || !went?.id ) return;

    // 2. « Edit the trap ».
    const edited = await gm(`
      const a = await fromUuid(args.uuid); await openCreator({ actor: a }); await jump("spot"); await put2("tools", "slt"); await finish(); const check = own(a);
      await openCreator({ actor: a }); await jump("strike"); await put2("move.feet", "30"); await finish(); return { check, move: own(a) };`, { uuid: fall.uuid });
    ctx.expect(is(edited?.check, "sur", 17, "slt", 18, "down", 20), `edited, the disarm check alone: the fall stays (${show(edited?.check)})`);
    ctx.expect(is(edited?.move, "sur", 17, "slt", 18, "down", 30), `edited, the fall alone: the checks stay (${show(edited?.move)})`);

    // 3. The placed trap's window.
    s.trap = fell.id;
    await gm(`await view(); openTrapEditor(trap()); await wait(4000); return true;`);
    const placed = await gm(`
      await openWindow(); await setField("disarmCheck", "ath"); const a = await save(), check = mine();
      await openWindow(); await setField("move.feet", "40"); const b = await save(); return { closed: a && b, check, move: mine() };`);
    ctx.expect(placed?.closed && is(placed.check, "sur", 17, "ath", 18, "down", 20), `placed, the disarm check alone: the fall stays (${show(placed?.check)})`);
    ctx.expect(is(placed?.move, "sur", 17, "ath", 18, "down", 40), `placed, the fall alone: the checks stay (${show(placed?.move)})`);
    for ( const [what, id] of [["fall made a teleport", fell.id], ["teleport without its arrival yet", went.id]] ) {
      s.trap = id;
      const both = await gm(`
        const early = mine().place; await openWindow(); await setField("move.dir", "away"); await setField("hidden.skill", "nat"); await setField("disarmCheck", "herb"); await ask(); await click(1660, 1040); await until(() => app().draft.move.place, 4000); await wait(400);
        const closed = await save(), saved = mine(); await openWindow(); const shown = [el('[data-draft="hidden.skill"]').value, el('[data-draft="disarmCheck"]').value, el('[data-draft="move.dir"]').value]; await app().close(); return { early, closed, saved, shown };`);
      ctx.expect(both?.closed && !both.early && is(both.saved, "nat", 17, "herb", 18, "away") && both.saved.place?.x === 1650 && both.saved.place.y === 1050 && both.shown.join() === "nat,herb,away",
        `placed, ${what}: both checks and the arrival in one « Save », read again (${show(both)})`);
    }
  }
};
