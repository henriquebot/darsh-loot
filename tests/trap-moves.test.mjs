/** TRP-239 to TRP-254: the movement a trap gives its victims — its setting, what is missing in it, whom it takes, and where it is kept. */
import { describe, it, expect } from "vitest";
import { arrivalOn, fallCounted, goalOf, moveProblem, moved, movesVictims, normalizeMove, setMoveValue, verdictKnown, verdictRule } from "../module/scripts/core/trap-moves.mjs";
import { simpleProblems, emptySimple, simpleItem, readSimple, simpleChanges, mergeSimple } from "../module/scripts/core/simple-trap.mjs";
import { draftChanges, prototypeSystem, setDraftValue, toDraft } from "../module/scripts/core/trap-draft.mjs";
import { kindChanges } from "../module/scripts/core/trap-kind.mjs";
import { exportTrap, importPlan, parseTrapFile } from "../module/scripts/core/trap-export.mjs";
import { resolutionReading } from "../module/scripts/adapter/engine.mjs";

const set = (changes, from=normalizeMove()) => Object.entries(changes).reduce((m, [k, v]) => setMoveValue(m, k, v), from);

describe("the setting", () => {
  it("moves nobody by default, whatever is absent or unknown", () => {
    for ( const raw of [undefined, null, {}, { dir: "sideways" }] ) expect(movesVictims({ move: raw })).toBe(false);
    expect(normalizeMove()).toEqual({ dir: "none", to: "feet", level: "", feet: null, place: null, always: false, counted: null });
  });
  it("a teleport keeps its place, as the scene gave it; anything else is no place", () => {
    const place = { scene: "s1", level: "hall", x: 450, y: 450, width: 0, height: 0 };
    expect(set({ dir: "away", place }).place).toEqual(place);
    expect(set({ dir: "none" }, set({ dir: "away", place })).place).toEqual(place);
    for ( const bad of [null, "here", {}, { ...place, scene: "" }, { ...place, x: null }, { ...place, level: 3 }, { ...place, y: "a" }] ) expect(set({ dir: "away", place: bad }).place).toBeNull();
    expect([arrivalOn(set({ dir: "away", place }), "s1"), arrivalOn(set({ dir: "away", place }), "s2"), arrivalOn(set({ dir: "down", place }), "s1")]).toEqual([place, null, null]);
  });
  it("a goal is one choice: a distance, the next level on its own side, or a given level", () => {
    expect(set({ dir: "down", goal: "below" })).toMatchObject({ to: "below", level: "" });
    expect(set({ dir: "up", goal: "level:hall" })).toMatchObject({ to: "level", level: "hall" });
    expect(goalOf(set({ dir: "up", goal: "level:hall" }))).toBe("level:hall");
    expect(set({ dir: "down", goal: "below" , ...{} }) && set({ dir: "up" }, set({ dir: "down", goal: "below" }))).toMatchObject({ to: "above" });
    expect(set({ dir: "down" }, set({ dir: "up", goal: "level:hall" }))).toMatchObject({ to: "level", level: "" });
  });
  it("a distance that is none is empty", () => {
    for ( const feet of ["", "0", "-5", "abc", null] ) expect(set({ dir: "down", feet }).feet).toBeNull();
    expect(set({ dir: "down", feet: "20" }).feet).toBe(20);
  });
  it("the fall is in the damage of the DMG's two pits, unless the GM says otherwise", () => {
    const pit = ["Actor.a", "Compendium.dnd-dungeon-masters-guide.actors.Actor.dmgHiddenPitTrap"], down = set({ dir: "down" });
    expect([fallCounted(down, pit), fallCounted(down, ["Actor.a"]), fallCounted({ ...down, counted: false }, pit), fallCounted({ ...down, counted: true }), fallCounted(set({ dir: "up" }), pit)]).toEqual([true, false, false, true, false]);
  });
});

describe("what prevents it (TRP-254)", () => {
  const levels = [{ id: "cellar", base: 0 }, { id: "hall", base: 20 }, { id: "attic", base: 40 }];
  const at = base => ({ levels, here: { min: base, max: base } });
  const why = (dir, goal, place, feet="") => moveProblem(set({ dir, goal, feet }), place);
  it("no distance; no level on that side; a level on the wrong one, or not of this scene", () => {
    expect([why("down", "feet", at(20)), why("down", "feet", at(20), "20")]).toEqual(["feet", null]);
    expect([why("down", "below", at(0)), why("down", "below", at(20)), why("up", "above", at(40)), why("up", "above", at(20))]).toEqual(["noBelow", null, "noAbove", null]);
    expect([why("down", "level:attic", at(20)), why("down", "level:hall", at(20)), why("up", "level:cellar", at(20)), why("down", "level:gone", at(20)), why("down", "level:cellar", at(20))])
      .toEqual(["notLower", "notLower", "notHigher", "level", null]);
  });
  it("no arrival, one of another scene whose level has the same id, or on a level deleted (TRP-246)", () => {
    const place = { scene: "s1", level: "hall", x: 450, y: 450, width: 0, height: 0 }, here = { ...at(20), scene: "s1" };
    const arrival = (given, where=here) => moveProblem(set({ dir: "away", place: given }), where);
    expect([arrival(place), arrival(null), arrival({ ...place, scene: "s2" }), arrival({ ...place, level: "gone" }), arrival(null, null)]).toEqual([null, "arrival", "arrival", "arrival", null]);
  });
  it("on no scene, a level stays to be chosen: nothing is wrong yet", () => expect([why("down", "below", null), why("down", "level:", null), why("none", "feet", null)]).toEqual([null, null, null]));
});

describe("whom it takes (TRP-240)", () => {
  const t = (token, hit, saved) => ({ token, hit, saved }), move = set({ dir: "down" });
  it("the creatures hit, those who failed, everybody without a roll; the box only concerns a save", () => {
    expect(["attack", "save", "damage", "utility", null, "cast", "check"].map(type => verdictRule(type, move))).toEqual(["hit", "failed", "all", "all", "all", "ask", "ask"]);
    expect(["attack", "save"].map(type => verdictRule(type, { ...move, always: true }))).toEqual(["hit", "all"]);
    const list = [t("a", true, null), t("b", false, null)], saves = [t("a", null, false), t("b", null, true)];
    expect([moved("hit", list), moved("failed", saves), moved("all", saves)]).toEqual([["a"], ["a"], ["a", "b"]]);
  });
  it("one roll missing: not known yet, and that creature is not taken", () => {
    expect([verdictKnown("failed", [t("a", null, false), t("b", null, null)]), verdictKnown("failed", []), verdictKnown("hit", [t("a", false, null)])]).toEqual([false, false, true]);
    expect(moved("failed", [t("b", null, null)])).toEqual([]);
  });
  it("what the engine says: a missed attack hit nobody; a roll awaited; Hit Points lost", () => {
    const read = (step, target={}) => resolutionReading({ id: "r", origin: "m", activity: "A", step, targets: [{ token: "T", ...target }] });
    expect(read("missed").targets[0].hit).toBe(false);
    expect([read("awaitingRolls").waiting, read("done").final, read("undone").undone]).toEqual([true, true, true]);
    expect(read("done", { save: { success: false }, damage: { applied: 5 } }).targets).toEqual([{ token: "T", hit: null, saved: false, hurt: true }]);
    expect(resolutionReading(null)).toBeNull();
  });
});

describe("a trap that only moves (TRP-239)", () => {
  const LISTS = { abilities: ["dex"], types: ["fire"], conditions: ["prone"] }, ID = { name: "Lift", img: "a.svg", activity: "a".repeat(16), effect: "e".repeat(16), condition: { label: "Prone", img: "p.svg" } };
  const values = v => ({ ...emptySimple(), ...v }), NONE = values({ kind: "none", formula: "1d6", type: "fire", condition: "prone" });
  it("no damage is accepted only then; a save with nothing too", () => {
    expect([simpleProblems(NONE, LISTS), simpleProblems(NONE, LISTS, { moves: true })]).toEqual([{ kind: "useless" }, {}]);
    const save = values({ kind: "save", ability: "dex", dc: "15" });
    expect([simpleProblems(save, LISTS), simpleProblems(save, LISTS, { moves: true })]).toEqual([{ formula: "nothing" }, {}]);
  });
  it("it rolls and gives nothing, whatever another kind left in the form, and is read back", () => {
    const item = simpleItem(NONE, ID), activity = item.system.activities[ID.activity];
    expect(activity).toMatchObject({ type: "utility", effects: [] });
    expect(activity.damage?.parts ?? []).toEqual([]);
    expect(item.effects).toEqual([]);
    const stored = [{ _id: "i", ...item }], read = readSimple("Lift", stored);
    expect(read.values).toMatchObject({ kind: "none", formula: "", condition: "" });
    // Back to a blow, then to none again: another activity each time, under the same id.
    const blow = simpleChanges(read, values({ kind: "damage", formula: "1d6", type: "fire" }), activity, "n".repeat(16)).replace;
    expect(blow).toMatchObject({ _id: ID.activity, type: "damage" });
    expect(readSimple("Lift", [{ ...stored[0], system: { ...item.system, activities: { [ID.activity]: { ...activity, roll: { formula: "1d4" } } } } }])).toBeNull();
  });
  it("merged into another trap, it is not given the damage it does not have", () => {
    const was = values({ kind: "save", ability: "dex", dc: "15", formula: "2d6", type: "fire" }), now = { ...was, formula: "", type: "" };
    expect(mergeSimple(was, was, now)).toMatchObject({ formula: "" });
  });
});

describe("where it is kept (TRP-246)", () => {
  const before = toDraft("token", { enabled: true, effectOn: "opener" });
  const draft = [["move.dir", "down"], ["move.goal", "level:hall"], ["move.always", true]].reduce((d, [path, v]) => setDraftValue(d, path, v), before);
  it("written key by key, and read back", () => {
    expect(draftChanges("token", before, draft)).toEqual(Object.fromEntries(Object.entries({ dir: "down", to: "level", level: "hall", always: true }).map(([k, v]) => [`flags.darsh-loot.trap.move.${k}`, v])));
    expect(toDraft("token", { move: normalizeMove(draft.move) }).move).toEqual(draft.move);
  });
  it("a level of this scene is neither the kind's nor the next tokens'", () => {
    expect(kindChanges(draftChanges("token", before, draft))).toEqual({ "move.dir": "down", "move.to": "level", "move.always": true });
    expect(prototypeSystem({ enabled: true, move: draft.move }).move ?? {}).toMatchObject({ to: "level", level: "" });
  });
  it("nor is where it teleports: written for this trap, never for its kind, the next tokens or a file", () => {
    const place = { scene: "s1", level: "hall", x: 450, y: 450, width: 200, height: 100 };
    const away = [["move.dir", "away"], ["move.place", place]].reduce((d, [path, v]) => setDraftValue(d, path, v), before), writes = draftChanges("token", before, away);
    expect(writes).toEqual({ "flags.darsh-loot.trap.move.dir": "away", "flags.darsh-loot.trap.move.place": place });
    expect(kindChanges(writes)).toEqual({ "move.dir": "away" });
    expect(prototypeSystem({ enabled: true, move: away.move }).move).toMatchObject({ dir: "away", place: null });
    const text = JSON.stringify(exportTrap(away, { name: "Door" }));
    expect(text).not.toContain("s1");
    expect(importPlan(parseTrapFile(text).file, before).draft.move).toMatchObject({ dir: "away", place: null });
  });
  it("nor in a file, which brings back all the rest; a broken value changes nothing", () => {
    const file = exportTrap(setDraftValue(draft, "move.counted", true), { name: "Lift" }), text = JSON.stringify(file);
    expect(text).not.toContain("hall");
    const plan = importPlan(parseTrapFile(text).file, before);
    expect(plan.draft.move).toEqual({ dir: "down", to: "level", level: "", feet: null, place: null, always: true, counted: true });
    const bad = JSON.parse(text.replace('"down"', '"sideways"'));
    expect(importPlan(parseTrapFile(JSON.stringify(bad)).file, before).draft.move.dir).toBe("none");
  });
});
