/**
 * TRP-239, TRP-246, TRP-248, TRP-249, TRP-254: « And also » in a placed trap's window, in the « Create a trap » window, and on the trap's actor.
 * In the GM's client:
 *  1. nothing by default; « Make it fall »: a distance is asked, « Save » refused without it, and says why; the two hints;
 *  2. the levels on its own side only; saved, read again; « No » gives all back;
 *  3. « Create a trap »: « No damage » alone is refused, with a movement it goes on; the trap made has it, and so does its token;
 *  4. a trap pasted on another scene: its level is not there, the GM is told at once.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

const WINDOW = `
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const app = () => [...TrapEditor.open.values()][0], el = q => app()?.element.querySelector(q);
  const open = async () => { openTrapEditor(trap()); await until(() => app()?.rendered && el(".dlo-trap-moves")); await wait(300); };
  const set = async (path, value) => { const i = el('[data-draft="' + path + '"]'); if ( i.type === "checkbox" ) i.checked = value; else i.value = value; i.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); };
  const block = () => ({ text: el(".dlo-trap-moves").innerText.replace(/\\s+/g, " "), goals: [...(el('[data-draft="move.goal"]')?.options ?? [])].map(o => o.value), orange: !!el("[data-fall-hint].dlo-simple-problem"), problem: el('.dlo-trap-moves [role="alert"]')?.textContent.trim() ?? null,
    counted: !!el('[data-draft="move.counted"]')?.closest(".form-group").checkVisibility(), always: !!el('[data-draft="move.always"]') });
  const save = async () => { el('button[type="submit"]').click(); await wait(1500); };
`;
const CREATOR = `
  const { TrapCreator } = await import(S + "apps/trap-creator.mjs"), { openTrapCreator } = await import(S + "runtime/trap-creator.mjs");
  const on = q => TrapCreator.instance?.element?.querySelector(q);
  const put2 = async (name, value, type="input") => { const i = on('[name="' + name + '"]'); i.value = value; i.dispatchEvent(new Event(type, { bubbles: true })); await wait(500); };
  const press = async q => { on(q).click(); await wait(500); };
  const state = () => ({ at: TrapCreator.instance?.at, blocked: on('button[type="submit"]')?.disabled, why: on(".dlo-creator-footer p")?.textContent.trim(), say: on(".dlo-creator-say")?.textContent.replace(/\\s+/g, " ").trim() });
`;

export default {
  name: "loot — TRP-239, TRP-246, TRP-254: « And also », in both trap windows and on the trap's actor",
  levels: ["full"],
  kind: "regression",

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, windows");
    if ( !set ) return;
    const { s } = set, gm = (code, extra) => set.gm(WINDOW + CREATOR + code, extra), show = v => JSON.stringify(v);
    ctx.restore(() => gm(`TrapCreator.instance?.close({ force: true }); await app()?.close({ force: true }); return true;`));

    const first = await gm(`await launches("save", { save: { ability: ["con"], dc: { calculation: "", formula: "15" } }, damage: { onSave: "half", ...HURT(4) } }); await open(); const none = block();
      await set("move.dir", "down"); const down = block(); await save(); const kept = { open: !!app(), move: settings().move ?? null, ...block() };
      await set("move.feet", "20"); const typed = block(); await set("move.counted", true); const counted = block(); await set("move.counted", false);
      await set("move.goal", "level:" + args.lower); await set("move.always", true); await save(); return { none, down, kept, typed, counted, closed: !app(), saved: settings().move };`);
    ctx.log(`window: ${show(first)}`);
    ctx.expect(first.none.goals.length === 0 && !first.none.problem, "nothing by default");
    ctx.expect(first.down.goals.join() === ["feet", "below", `level:${s.lower}`].join() && first.down.orange && first.down.counted && first.down.always, "« Make it fall »: a distance or a lower level; the fall's damage said in orange, both boxes");
    ctx.expect(first.kept.open && first.kept.problem && !(first.kept.move?.dir === "down"), `« Save » without a distance is refused, and says why (${first.kept.problem})`);
    ctx.expect(!first.typed.problem && !first.counted.orange, "typed: no problem left; counted in the damage: no longer orange");
    ctx.expect(first.closed && first.saved?.dir === "down" && first.saved.to === "level" && first.saved.level === s.lower && first.saved.always === true, `saved (${show(first.saved)})`);

    const back = await gm(`await open(); const read = el('[data-draft="move.goal"]').value; await set("move.dir", "up"); const up = block(); await save(); const refused = !!app(); await set("move.dir", "none"); await save(); return { read, up, refused, dir: settings().move.dir };`);
    ctx.log(`again: ${show(back)}`);
    ctx.expect(back.read === `level:${s.lower}` && back.up.problem && back.refused && back.dir === "none", "read again; upward from the highest level: refused with its reason; « No » saved");

    const made = await gm(`openTrapCreator({ name: "DAS mover" }); await until(() => on(".dlo-creator-footer")); for ( let k = 0; (k < 4) && (TrapCreator.instance.at !== "strike"); k++ ) await press('button[type="submit"]');
      await press('[data-field="kind"][data-value="none"]'); const alone = { ...state(), damage: !!on('[name="formula"]') }; await put2("move.dir", "down"); const asked = state(); await put2("move.feet", "20"); const good = state();
      for ( let k = 0; (k < 9) && (TrapCreator.instance.at !== "check"); k++ ) await press('button[type="submit"]'); const check = on(".dlo-creator-recap").innerText.replace(/\\s+/g, " ");
      await press('button[type="submit"]'); const actor = await until(() => game.actors.getName("DAS mover")); await until(() => !TrapCreator.instance);
      const { token } = await drop("Actor", actor.uuid, 850, 450), flag = token?.getFlag(L, "trap").move; args.trap = token.id; await put(walker(), 1000, 700);
      const fell = await fire([walker()]); return { alone, asked, good, check, type: actor.items.contents[0].system.activities.contents[0].type, flag, fell, at: at(walker()) };`);
    ctx.log(`creator: ${show(made)}`);
    ctx.expect(made.alone.blocked && made.alone.why && !made.alone.damage && made.asked.blocked && made.asked.why !== made.alone.why && !made.good.blocked, "« No damage » alone is refused, then the distance is asked");
    ctx.expect(/20/.test(made.good.say) && /20/.test(made.check), `the sentence and the last screen say it (${made.good.say})`);
    ctx.expect(made.type === "utility" && made.flag?.dir === "down" && made.flag.feet === 20 && made.at.e === 0 && made.fell.falls.length === 1, `made, dropped, set off: it falls (${show(made.flag)})`);

    const pasted = await gm(`await moving({ dir: "down", to: "level", level: args.lower });
      const other = await Scene.create({ name: "DAS Loot — trap moves, other (test)", width: 1000, height: 1000, padding: 0, grid: { size: 100, distance: 5 }, flags: { [L]: { test: true } } });
      try { const data = trap().toObject(); delete data._id; delete data.level; return await during(async () => { await other.createEmbeddedDocuments("Token", [data]); }, 2500).then(r => ({ notes: r.notes, told: text("TrapMoves.ChooseLevel").split("}")[1].slice(0, 30) })); }
      finally { await other.delete(); }`);
    ctx.expect(pasted.notes.includes(pasted.told), `pasted on another scene: the GM is asked for a level (${pasted.notes})`);
  }
};
