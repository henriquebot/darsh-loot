/** TRP-240, TRP-243, TRP-249, TRP-251: the engine's word on a trap's use, and a move that is made at once, later, or never. */
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const routes = vi.hoisted(() => ({}));
const told = vi.hoisted(() => []);
const pits = vi.hoisted(() => []);
vi.mock("../module/scripts/adapter/trap-pit.mjs", () => ({ enterPit: async (token, { bottom }) => { pits.push([bottom ? "held" : "in", token._source.elevation]); }, leavePit: async token => { pits.push(["out", token._source.elevation]); } }));
vi.mock("../module/scripts/runtime/router.mjs", () => ({ route: (hook, name, run) => { routes[hook] = run; } }));
vi.mock("../module/scripts/runtime/feedback.mjs", () => ({ tellGMs: text => told.push(text) }));
vi.mock("../module/scripts/shared.mjs", async original => ({ ...(await original()), loc: key => key, log: { warn() {}, info() {}, error() {} } }));
vi.stubGlobal("foundry", { utils: { randomID: () => `id${++n}` } });
let n = 0;
const { awaitsPit, carriedBy, registerTrapSend, send, stepsOf } = await import("../module/scripts/runtime/trap-send.mjs");
const { movesPending, openEar, registerTrapVerdict, verdictOf } = await import("../module/scripts/runtime/trap-verdict.mjs");
const { resolutionReading } = await import("../module/scripts/adapter/engine.mjs");
registerTrapSend();
registerTrapVerdict();

beforeEach(() => { vi.useFakeTimers(); told.length = 0; vi.stubGlobal("game", { messages: new Map([["m", {}]]) }); });
afterEach(() => vi.useRealTimers());

describe("the engine's word on a use", () => {
  const say = (step, target={}, origin="m") => routes["dnd5e-combat.resolution"]({ id: "r", origin, activity: "a", step, targets: [{ token: "t", ...target }] });
  const use = { origin: "m", rule: "failed" };
  const hear = (options, over) => { const { ear, close } = openEar(); let out; verdictOf(ear, { ...use, ...over }, options).then(v => { out = v; }); return { close, after: async ms => { await vi.advanceTimersByTimeAsync(ms); return out; } }; };

  it("final: whom it got, and whom it hurt", async () => {
    const ear = hear();
    say("done", { save: { success: false }, damage: { applied: 4 } });
    expect(await ear.after(200)).toMatchObject({ final: true, undone: false, targets: [{ token: "t", saved: false, hurt: true }] });
    ear.close();
  });
  it("the save known, the damage not applied: said after ten seconds, as not its last word; the last word only, on demand", async () => {
    const first = hear(), last = hear({ last: true });
    say("damageRolled", { save: { success: false } });
    expect(await first.after(9000)).toBeUndefined();
    expect(await first.after(2000)).toMatchObject({ final: false, targets: [{ saved: false, hurt: false }] });
    expect(await last.after(60000)).toBeUndefined();
    say("done", { save: { success: false }, damage: { applied: 4 } });
    expect(await last.after(200)).toMatchObject({ final: true, targets: [{ hurt: true }] });
    first.close(); last.close();
  });
  it("taken back, or its card deleted: undone, nobody is got", async () => {
    const one = hear(); say("undone"); expect(await one.after(200)).toMatchObject({ undone: true, targets: [] }); one.close();
    const two = hear(); game.messages.clear(); expect(await two.after(200)).toMatchObject({ undone: true }); two.close();
  });
  it("nothing said, or a player who never rolls: unknown; another use is not heard", async () => {
    const one = hear(); say("done", { save: { success: false } }, "another"); expect(await one.after(4000)).toBeUndefined(); expect(await one.after(2000)).toBeNull(); one.close();
    const two = hear(); say("damageRolled", { save: null }); expect(await two.after(290000)).toBeUndefined(); expect(await two.after(20000)).toBeNull(); two.close();
    expect(movesPending()).toBe(0);
  });
  it("an attack that missed hits nobody, and nothing at all is no reading", () => {
    expect(resolutionReading({ id: "r", step: "missed", targets: [{ token: "t", hit: true }] }).targets[0].hit).toBe(false);
    expect(resolutionReading(null)).toBeNull();
  });
});

describe("a move", () => {
  const level = { id: "hall" };
  /** A token; `move` makes it, or refuses it. */
  const creature = (move, elevation=20) => { const token = { uuid: "t", name: "Ann", _source: { x: 0, y: 0, elevation, level: "hall" } }; token.move = vi.fn(async (steps, options) => move(token, steps, options)); return token; };
  const made = (token, steps, id="other", method="api") => { Object.assign(token._source, steps.at(-1)); routes.moveToken(token, { id, method, passed: { waypoints: steps } }); return true; };
  const fall = token => ({ way: "fall", token, x: 0, y: 0, elevation: 0, distance: 20, to: level, aside: false });
  const thrown = token => ({ way: "throw", token, x: 0, y: 0, elevation: 20, top: 35, distance: 15, to: level, aside: false });
  const ask = (way, chain=new Set()) => { const late = vi.fn(); let out; send({ uuid: "trap" }, way, chain, late).then(v => { out = v; }); return { late, after: async ms => { await vi.advanceTimersByTimeAsync(ms); return out; } }; };

  it("made at once; its entries know the traps behind it", async () => {
    const token = creature((t, steps, { id }) => made(t, steps, id)), way = fall(token), sent = ask(way, new Set(["first"]));
    expect(await sent.after(0)).toBe(way);
    expect([...carriedBy(token.move.mock.calls[0][1].id)]).toEqual(["first", "trap"]);
    expect(token.move.mock.calls[0][1]).toMatchObject({ animate: false, constrainOptions: { ignoreWalls: true }, dnd5e: { fall: { distance: 20 } } });
    expect([told, sent.late.mock.calls]).toEqual([[], []]);
  });
  it("refused: nothing follows, the GMs are told; a thrown creature too, though it is where it would fall back", async () => {
    for ( const make of [fall, thrown] ) {
      told.length = 0;
      const sent = ask(make(creature(() => false)));
      expect(await sent.after(2500)).toBeUndefined();
      expect(await sent.after(1000)).toBeNull();
      expect(told).toEqual(["TrapMoves.Refused"]);
      await sent.after(400000);
      expect(sent.late).not.toHaveBeenCalled();
    }
  });
  it("held back, then made by another move: what follows is played then, once, with the traps behind it", async () => {
    const token = creature(() => false), way = fall(token), sent = ask(way);
    expect(await sent.after(4000)).toBeNull();
    made(token, [{ action: "fall", elevation: 0 }], "again");
    await sent.after(0);
    expect(sent.late.mock.calls).toEqual([[way]]);
    expect([...carriedBy("again")]).toEqual(["trap"]);
    made(token, [{ action: "fall", elevation: 0 }], "more");
    await sent.after(0);
    expect(sent.late).toHaveBeenCalledTimes(1);
  });
  it("made a moment later: the GMs are told nothing", async () => {
    const token = creature(() => false), way = { ...fall(token), way: "rise", elevation: 35 }, sent = ask(way);
    await sent.after(500);
    made(token, [{ action: "fly", elevation: 35 }]);
    expect(await sent.after(0)).toBe(way);
    expect(told).toEqual([]);
  });
  it("set down there by a GM's hand, or moved elsewhere: not its fall", async () => {
    const token = creature(() => false), sent = ask(fall(token));
    await sent.after(4000);
    made(token, [{ action: "fall", elevation: 10 }]);
    made(token, [{ action: "displace", elevation: 0 }]);
    await sent.after(0);
    expect(sent.late).not.toHaveBeenCalled();
  });
  const arrive = { x: 500, y: 0, elevation: 20 }, away = token => ({ way: "away", token, ...arrive, to: level });
  it("a teleport, a lift, a fall aside refused: said so, and not waited for — the GM's level button is made again by the engine as a displacement", async () => {
    for ( const make of [away, token => ({ ...away(token), way: "lift" }), token => ({ ...fall(token), x: 100, aside: true })] ) {
      told.length = 0;
      const token = creature(() => false), way = make(token), sent = ask(way);
      expect(await sent.after(4000)).toBeNull();
      expect(told).toEqual(["TrapMoves.Stopped"]);
      made(token, [{ action: "displace", x: way.x, y: way.y, elevation: way.elevation }], "again");
      await sent.after(0);
      expect(sent.late).not.toHaveBeenCalled();
    }
  });
  it("a teleport the engine makes again at once: its own; not by a hand, nor by a walk that ends there", async () => {
    for ( const [action, method, own] of [["displace", "api", true], ["displace", "dragging", false], ["displace", "undo", false], ["walk", "api", false]] ) {
      const token = creature(() => false), way = away(token), sent = ask(way);
      await sent.after(200);
      made(token, [{ action, ...arrive }], "again", method);
      expect([action, method, await sent.after(4000)]).toEqual([action, method, own ? way : null]);
    }
  });
  it("held back, then the same trap goes off again: one line, one fall", async () => {
    const token = creature(() => false), first = ask(fall(token));
    await first.after(4000);
    token.move = vi.fn(async (steps, { id }) => made(token, steps, id));
    const way = fall(token), second = ask(way);
    expect(await second.after(0)).toBe(way);
    await second.after(400000);
    expect([first.late.mock.calls, second.late.mock.calls]).toEqual([[], []]);
  });
  it("a pit above another level: held at the bottom before it falls; never made: let go, when it is given up", async () => {
    pits.length = 0;
    const token = creature((t, steps, { id }) => made(t, steps, id)), way = { ...fall(token), elevation: 10, pit: true, bottom: true };
    expect(await ask(way).after(0)).toBe(way);
    expect(pits).toEqual([["held", 20]]);
    pits.length = 0;
    const other = creature(() => false), refused = ask({ ...fall(other), elevation: 10, pit: true, bottom: false });
    await refused.after(4000);
    expect([pits, awaitsPit(other)]).toEqual([[["in", 20]], true]);
    await refused.after(400000);
    expect([pits, awaitsPit(other)]).toEqual([[["in", 20], ["out", 20]], false]);
  });
  it("two traps want it down there: one move serves one of them", async () => {
    const token = creature(() => false), ways = [fall(token), fall(token)], lates = ways.map(() => vi.fn());
    ways.forEach((way, i) => send({ uuid: `trap${i}` }, way, new Set(), lates[i]));
    await vi.advanceTimersByTimeAsync(4000);
    made(token, [{ action: "fall", elevation: 0 }], "again");
    await vi.advanceTimersByTimeAsync(0);
    expect(lates.map(l => l.mock.calls.length)).toEqual([1, 0]);
  });
  it("Foundry's steps: straight down, aside, thrown, another level", () => {
    const token = creature(() => true), cellar = { id: "cellar" };
    expect(stepsOf(fall(token))).toEqual([{ action: "fall", elevation: 0 }]);
    expect(stepsOf({ ...fall(token), to: cellar, aside: true, x: 100 })).toEqual([{ action: "displace", x: 100, y: 0, elevation: 0, level: "cellar" }]);
    expect(stepsOf(thrown(token))).toEqual([{ action: "displace", elevation: 35 }, { action: "fall", elevation: 20 }]);
  });
});
