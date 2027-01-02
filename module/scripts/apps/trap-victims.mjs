/**
 * TRP-242: « Who is moved? », asked to the active GM when the engine gives no verdict: the creatures the trap touched, each with a box.
 * Closed, or « Nobody »: nobody moves.
 */
import { loc } from "../shared.mjs";

/**
 * @param {string} name   the trap's
 * @param {TokenDocument[]} tokens
 * @returns {Promise<TokenDocument[]>}
 */
export async function askVictims(name, tokens) {
  const { escapeHTML } = foundry.utils, title = loc("TrapMoves.Who.Title");
  const boxes = tokens.map(t => `<label class="checkbox"><input type="checkbox" name="${t.id}"> ${escapeHTML(t.name)}</label>`).join("");
  const ids = await foundry.applications.api.DialogV2.wait({
    classes: ["dlo-loot", "dlo-trap-victims", "dnd5e2", "das-themed"],
    window: { title, icon: "fa-solid fa-arrows-up-down" },
    position: { width: 420 },
    content: `<p>${loc("TrapMoves.Who.Text", { name: escapeHTML(name) })}</p><fieldset>${boxes}</fieldset>`,
    buttons: [{ action: "move", label: loc("TrapMoves.Who.Move"), icon: "fa-solid fa-arrows-up-down", default: true,
      callback: (event, button) => tokens.filter(t => button.form.elements[t.id]?.checked).map(t => t.id) },
    { action: "nobody", label: loc("TrapMoves.Who.Nobody"), icon: "fa-solid fa-ban", callback: () => [] }],
    rejectClose: false
  });
  return Array.isArray(ids) ? tokens.filter(t => ids.includes(t.id)) : [];
}
