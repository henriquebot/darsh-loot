/**
 * In a GM's page, after `TOOLS` and `MOVES` (tools/lib/trap-moves-scene.mjs): the choice of a trap's arrival as the GM's hand makes it
 * (TRP-255) — real mouse and key events, the banner, the trap's window.
 */
export const ARRIVAL = `
  const { arrivalPickState } = await import(S + "runtime/trap-arrival-pick.mjs"), { arrivalsShown } = await import(S + "runtime/trap-arrival-mark.mjs");
  const { openTrapEditor } = await import(S + "runtime/trap-editor.mjs");
  const banner = () => document.querySelector(".dlo-arrival-bar");
  const mouse = (type, x, y, button, buttons) => { const p = canvas.clientCoordinatesFromCanvas({ x, y });
    canvas.app.view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, button, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true, view: window })); };
  const click = async (x, y, button=0) => { mouse("pointermove", x, y, -1, 0); await wait(40); mouse("pointerdown", x, y, button, button ? 2 : 1); await wait(40); mouse("pointerup", x, y, button, 0); await wait(250); };
  const drag = async (x, y, x2, y2) => { mouse("pointermove", x, y, -1, 0); await wait(40); mouse("pointerdown", x, y, 0, 1); for ( const t of [0.3, 0.7, 1] ) { mouse("pointermove", x + ((x2 - x) * t), y + ((y2 - y) * t), -1, 1); await wait(40); }
    const shown = arrivalPickState()?.place ?? null; mouse("pointerup", x2, y2, 0, 0); await wait(250); return shown; };
  const escape = async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true })); await wait(250); };
  const app = () => TrapEditor.open.get(args.trap ? trap().uuid : ""), el = q => app()?.element.querySelector(q);
  const openWindow = async () => { openTrapEditor(trap()); await until(() => app()?.rendered && el(".dlo-trap-moves")); await wait(300); };
  const setField = async (path, value) => { const i = el('[data-draft="' + path + '"]'); i.value = value; i.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); };
  const ask = async () => { el('[data-action="arrivalPick"]').click(); await until(banner, 4000); await wait(200); return banner()?.textContent.trim() ?? null; };
  const block = () => ({ text: el(".dlo-trap-moves").innerText.replace(/\\s+/g, " "), problem: el('.dlo-trap-moves [role="alert"]')?.textContent.trim() ?? null, small: !!app()?.minimized });
  const saveWindow = async () => { el('button[type="submit"]').click(); await until(() => !app(), 5000); await wait(500); };
  const placeAt = (x, y, width=0, height=0, level=args.upper) => ({ scene: scene.id, level, x, y, width, height });
  const warned = async fn => { const told = [], was = ui.notifications.warn; ui.notifications.warn = function(t, ...rest) { told.push(String(t)); return was.call(this, t, ...rest); }; try { await fn(); } finally { ui.notifications.warn = was; } return told; };
  const view = async (x=700, y=700) => { await canvas.animatePan({ x, y, scale: 0.6, duration: 0 }); await wait(250); };
  const onLevel = async level => { await scene.view({ level }); await until(() => canvas.ready && !canvas.loading && (canvas.level?.id === level)); await wait(500); };
`;
