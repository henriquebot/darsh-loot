/** TRP-248: a creature down a trap's pit — its mark, the effect that holds it there, the height it is drawn at, and when both go. */
import { describe, expect, it, vi } from "vitest";
vi.mock("../module/scripts/shared.mjs", async original => ({ ...(await original()), loc: key => key, log: { warn() {}, info() {}, error() {} } }));
vi.mock("../module/scripts/adapter/trapped.mjs", () => ({ isTrapToken: () => false }));
class ForcedDeletion {}
vi.stubGlobal("foundry", { data: { operators: { ForcedDeletion } } });
const { drawnAt, enterPit, inPit, leavePit, needsBottom } = await import("../module/scripts/adapter/trap-pit.mjs");
const L = "darsh-loot";

/** Two levels with no Surface: dnd5e supposes a floor at the bottom of each. */
function scene(levels=[["cellar", 0, 20], ["hall", 20, 40]]) {
  const all = new Map(levels.map(([id, bottom, top]) => [id, { id, elevation: { bottom, top, base: bottom } }]));
  return { levels: { get: id => all.get(id), [Symbol.iterator]: () => all.values() }, initialLevel: all.get(levels[0][0]), getSurfaces: () => [], regions: [] };
}
function actor() {
  const a = { effects: [], deleted: 0 };
  a.createEmbeddedDocuments = vi.fn(async (type, data) => { for ( const d of data ) a.effects.push({ ...d, id: `e${a.effects.length}`, getFlag: (m, k) => d.flags?.[m]?.[k] }); });
  a.deleteEmbeddedDocuments = vi.fn(async (type, ids) => { a.effects = a.effects.filter(e => !ids.includes(e.id)); });
  return a;
}
function token(parent, { uuid="t", elevation=20, level="hall", who=actor(), actorLink=true }={}) {
  const t = { uuid, parent, actor: who, actorLink, elevation, flags: {}, _source: { x: 0, y: 0, elevation, level }, getCenterPoint: () => ({ x: 50, y: 50 }) };
  t.update = vi.fn(async ({ flags }) => { const v = flags[L].inPit; if ( v instanceof ForcedDeletion ) delete t.flags[L].inPit; else t.flags[L] = { inPit: v }; });
  t.to = (elevation, level="hall") => { t.elevation = t._source.elevation = elevation; t._source.level = level; };
  return t;
}
const held = t => t.actor.effects.length;

describe("a pit has a bottom of its own", () => {
  it("only above another floor", () => {
    expect([needsBottom(scene(), {}, 10), needsBottom(scene(), {}, 0), needsBottom(scene([["only", 0, 20]]), {}, -10)]).toEqual([true, false, false]);
  });
  it("above another level: marked and held; on a single level: marked only", async () => {
    const t = token(scene()), one = token(scene([["only", 0, 20]]), { elevation: 0, level: "only" });
    await enterPit(t, { bottom: true });
    await enterPit(one, { bottom: false });
    expect([t, one].map(x => [inPit(x), held(x)])).toEqual([[true, 1], [true, 0]]);
    expect(t.actor.effects[0].system.changes).toEqual([{ key: "system.traits.ci.value", type: "add", value: "falling" }]);
  });
  it("its mark is no step of Ctrl+Z, and is written once, as its effect", async () => {
    const t = token(scene());
    await enterPit(t, { bottom: true });
    await enterPit(t, { bottom: true });
    expect([t.update.mock.calls.length, t.update.mock.calls[0][1], held(t)]).toEqual([1, { isUndo: true }, 1]);
  });
});

describe("the height it is drawn at", () => {
  it("the floor of its level while it is below; its own anywhere else, or without the mark", async () => {
    const t = token(scene());
    t.to(10);
    expect(drawnAt(t)).toBe(10);
    await enterPit(t);
    expect(drawnAt(t)).toBe(20);
    t.to(30);
    expect(drawnAt(t)).toBe(30);
  });
  it("a single level, its bottom at 0", async () => {
    const t = token(scene([["only", 0, 20]]), { elevation: -10, level: "only" });
    await enterPit(t);
    expect(drawnAt(t)).toBe(0);
  });
});

describe("out of it", () => {
  const down = async over => { const t = token(scene(), over); await enterPit(t, { bottom: true }); t.to(10); return t; };
  it("still below the floor of its level: nothing goes", async () => {
    const t = await down();
    await leavePit(t);
    expect([inPit(t), held(t)]).toEqual([true, 1]);
  });
  it("back on the floor, or on another level: the mark and the effect go", async () => {
    const up = await down(), under = await down();
    up.to(20); under.to(0, "cellar");
    await leavePit(up); await leavePit(under);
    expect([up, under].map(t => [inPit(t), held(t)])).toEqual([[false, 0], [false, 0]]);
  });
  it("the same actor on another token: the effect goes, the first token keeps its mark", async () => {
    const first = await down(), twin = token(first.parent, { uuid: "twin", who: first.actor });
    await leavePit(twin);
    expect([held(first), first.flags[L].inPit]).toEqual([0, true]);
  });
  it("its token deleted: a linked actor is let go; an unlinked one went with its token", async () => {
    const linked = await down(), own = await down({ actorLink: false });
    await leavePit(linked, { gone: true }); await leavePit(own, { gone: true });
    expect([held(linked), own.actor.deleteEmbeddedDocuments.mock.calls.length, own.update.mock.calls.length]).toEqual([0, 0, 1]);
  });
  it("another token of that actor deleted: the one down there stays held", async () => {
    const first = await down(), twin = token(first.parent, { uuid: "twin", who: first.actor });
    await leavePit(twin, { gone: true });
    expect(held(first)).toBe(1);
  });
});
