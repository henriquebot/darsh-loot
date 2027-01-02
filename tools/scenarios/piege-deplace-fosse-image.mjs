/**
 * TRP-248: a creature down a trap's pit is still drawn when its level has a background image. Foundry sorts images by elevation, and a level's
 * background is at the level's own bottom: a creature 10 ft lower goes under it. What is asserted is what the page really draws: the pixels of
 * the scene with the creature's image, then without it.
 * (the images used are opaque ones)
 *  1. a pit in the Hall (floor at 20 ft) above the Cellar, both with an image: on the GM's page, on the victim's player's, and on that player's
 *     page for somebody else's creature;
 *  2. the same with two real floors (Surfaces) and a tile laid on the Hall's floor;
 *  3. set back on the floor: still drawn, nothing of ours is left on the token;
 *  4. a scene with a single level, its bottom at 0 and its image there: the creature at -10 ft.
 */
import { trapMovesScene } from "../lib/trap-moves-scene.mjs";

/** In any page: is this token's own image on the screen? `px`: how many channels change when it is taken away. */
const DRAWN = `
  const pixels = t => { const b = t.object.mesh.getBounds(), r = new PIXI.Rectangle(Math.round(b.x), Math.round(b.y), Math.max(1, Math.round(b.width)), Math.max(1, Math.round(b.height)));
    canvas.app.renderer.render(canvas.stage); return canvas.app.renderer.extract.pixels(canvas.primary.renderTexture, r); };
  const drawn = t => { const mesh = t?.object?.mesh; if ( !mesh ) return { px: null }; const on = pixels(t), was = mesh.alpha; mesh.alpha = 0; const off = pixels(t); mesh.alpha = was; canvas.app.renderer.render(canvas.stage);
    let px = 0; for ( let i = 0; i < on.length; i++ ) if ( Math.abs(on[i] - off[i]) > 8 ) px++;
    return { px, visible: t.object.visible, mesh: mesh.visible, z: mesh.elevation, e: t._source.elevation, under: canvas.primary.levelTextures.filter(l => l.visible && (l.elevation > mesh.elevation) && /background/.test(l.name)).length }; };
  const look = async (x, y) => { await canvas.animatePan({ x, y, scale: 1, duration: 0 }); await new Promise(r => setTimeout(r, 900)); };
`;
const ENOUGH = 2000;

export default {
  name: "loot — TRP-248: a creature down a pit is still drawn over the image of its level",
  levels: ["full"],
  kind: "regression",
  players: true,

  async run(ctx) {
    const set = await trapMovesScene(ctx, "trap moves, pit drawn");
    if ( !set ) return;
    const { s } = set, show = v => JSON.stringify(v), gm = (code, extra) => set.gm(DRAWN + code, { ...s, ...extra });
    const player = code => ctx.asPlayer(`${DRAWN} const scene = game.scenes.get(args.scene), at = id => scene.tokens.get(id); if ( canvas.level?.id !== args.view ) { await scene.view({ level: args.view }); } for ( let i = 0; (i < 80) && !(canvas.ready && !canvas.loading && at(args.hero).object); i++ ) await new Promise(r => setTimeout(r, 100));
      at(args.hero).object?.control(); await look(850, 750); ${code}`, { ...s, view: s.upper });
    const ok = d => (d?.px > ENOUGH) && d.visible && d.mesh;
    /** Only in a capture run: a picture of the page. */
    const shot = async (name, who) => { if ( !ctx.capture ) return;
      const tidy = `document.querySelector("#pause")?.style.setProperty("display", "none"); for ( const a of [...foundry.applications.instances.values()] ) if ( a.hasFrame && a.rendered ) await a.close({ animate: false }); ui.notifications.clear(); await new Promise(r => setTimeout(r, 1200)); return true;`;
      await (who ? ctx.asPlayer(tidy, s) : gm(tidy)); await ctx.capture(name, who); };

    await gm(`await launches("utility"); await scene.levels.get(args.lower).update({ "background.src": "ui/parchment-white.jpg" }); await scene.levels.get(args.upper).update({ "background.src": "ui/parchment.jpg" });
      await until(() => canvas.ready && !canvas.loading); await wait(800); await look(850, 750); return true;`);

    for ( const floors of ["supposed", "real"] ) {
      if ( floors === "real" ) await gm(`const d = scene.dimensions, floor = (name, z, level) => ({ name, levels: [level], elevation: { bottom: z, top: z }, shapes: [{ type: "rectangle", x: 0, y: 0, width: d.width, height: d.height }], behaviors: [{ type: "defineSurface", name, system: { placement: "both" } }] });
        await scene.createEmbeddedDocuments("Region", [floor("DAS cellar floor", 0, args.lower), floor("DAS hall floor", 20, args.upper)]);
        await scene.createEmbeddedDocuments("Tile", [{ x: 900, y: 750, width: 900, height: 500, elevation: 20, levels: [args.upper], texture: { src: "ui/parchment.jpg", tint: "#a07040" } }]); await wait(1000); return true;`);
      const before = await gm(`await put(hero(), 700, 700); await put(walker(), 1000, 700); await look(850, 750); return [hero(), walker()].map(drawn);`);
      ctx.expect(before.every(ok), `${floors} floors, before: both are drawn (${show(before)})`);
      const down = await gm(`await moving({ dir: "down", feet: 10 }); const r = await fire([hero(), walker()], 3000); ui.notifications.clear(); await look(850, 750); return { e: [hero(), walker()].map(t => t._source.elevation), seen: [hero(), walker()].map(drawn) };`);
      await shot(`${floors}-gm`);
      const theirs = await player(`return [at(args.hero), at(args.walker)].map(drawn);`);
      await shot(`${floors}-player`, "player");
      ctx.log(`${floors}: ${show({ down, theirs })}`);
      ctx.expect(show(down.e) === "[10,10]" && down.seen.every(ok), `${floors} floors: 10 ft down, the GM sees both images (${show(down)})`);
      ctx.expect(ok(theirs?.[0]), `${floors} floors: the player sees their own character (${show(theirs?.[0])})`);
      ctx.expect(!theirs?.[1].visible || ok(theirs[1]), `${floors} floors: somebody else's creature, when it is in sight, is drawn for that player (${show(theirs?.[1])})`);
      ctx.expect(!!theirs?.[1].visible, `${floors} floors: and it is in sight (${show(theirs?.[1])})`);
      const up = await gm(`await put(hero(), 700, 700); await put(walker(), 1000, 700); await wait(800); await look(850, 750); return { seen: [hero(), walker()].map(drawn), flags: [hero(), walker()].map(t => t.flags[L]?.inPit ?? null) };`);
      ctx.expect(up.seen.every(d => ok(d) && (d.z === 20)) && up.flags.every(f => !f), `${floors} floors, back on the floor: drawn, nothing left on them (${show(up)})`);
    }

    const single = await gm(`await scene.deleteEmbeddedDocuments("Region", scene.regions.filter(r => r.name.startsWith("DAS ")).map(r => r.id)); await scene.deleteEmbeddedDocuments("Tile", scene.tiles.map(t => t.id));
      for ( const t of [hero(), walker(), trap()] ) await put(t, t._source.x, t._source.y, args.lower, 0); await scene.view({ level: args.lower }); await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === args.lower)); await scene.deleteEmbeddedDocuments("Level", [args.upper]); await wait(1200); await until(() => canvas.ready && !canvas.loading);
      await moving({ dir: "down", feet: 10 }); await fire([hero(), walker()], 3000); ui.notifications.clear(); await look(850, 750); return { levels: scene.levels.size, bottom: scene.levels.contents[0]._source.elevation.bottom, seen: [hero(), walker()].map(drawn) };`);
    await shot("single-gm");
    ctx.log(`single level: ${show(single)}`);
    ctx.expect(single.levels === 1 && single.bottom === 0 && single.seen.every(d => ok(d) && (d.e === -10)), `a single level, its bottom at 0: at -10 ft, still drawn (${show(single)})`);
  }
};
