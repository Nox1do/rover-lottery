import { normalizeLabel } from "../../Mango-react/src/helpers.js";
import { lookupSalv, SALV_DRAWS } from "./salv-sources.js";

const HIGHLIGHT_MS = 2000;
export function createSalvButtons(central, doc, { request, parseHtml }) {
  const buttons = new Map();
  const pending = new Set();
  const feedback = new Map();
  const highlighted = new Map();

  function highlight(code, input) {
    const previous = highlighted.get(code);
    if (previous === input) return;
    previous?.removeAttribute("data-diarias-react-green");
    if (input) {
      input.setAttribute("data-diarias-react-green", "");
      highlighted.set(code, input);
    } else highlighted.delete(code);
  }

  function display(code, message, tone = "", fill = null) {
    feedback.set(code, {
      message,
      tone,
      date: central.view().selectedDate,
      fill,
    });
    sync();
  }

  async function fillRow(code) {
    if (pending.has(code)) return;
    const snap = central.snapshot();
    if (!snap) {
      display(code, central.message, "warning");
      return;
    }
    const guard = () => {
      central.assert(snap);
      if (central.rowBlock(code, ["primera"], snap))
        throw Error("fila_no_disponible");
    };
    pending.add(code);
    try {
      const result = await lookupSalv({
        request,
        parseHtml,
        date: snap.date,
        code,
        guard,
        onSource: (source) => display(code, `Consultando ${source}…`),
      });
      if (!result) {
        display(code, "Sin resultado verificado para este sorteo.", "warning");
        return;
      }
      const expected = { primera: result.value };
      // The fill adapter checks permissions, edits, native conflicts and the
      // values React retains. The existing publish action stays with the user.
      const filled = await central.fill(code, expected, snap);
      if (filled) central.assert(snap);
      display(
        code,
        filled
          ? `Llenado · ${result.source}`
          : "Revisa la fila antes de volver a intentar.",
        filled ? "success" : "warning",
        filled
          ? {
              value: result.value,
              epoch: snap.epoch,
              until: Date.now() + HIGHLIGHT_MS,
            }
          : null,
      );
      if (filled) setTimeout(sync, HIGHLIGHT_MS);
    } catch (error) {
      display(
        code,
        error.message === "context_changed"
          ? "Cambió la tabla. Pulsa Buscar y vuelve a intentar."
          : "La fila cambió o tiene una edición pendiente.",
        "warning",
      );
    } finally {
      pending.delete(code);
      sync();
    }
  }

  function sync() {
    const { active, selectedDate } = central.view();
    const snap = active ? central.snapshot() : null;
    for (const [code, draw] of Object.entries(SALV_DRAWS)) {
      const row = active ? central.find(code) : null;
      const badge =
        row &&
        [...row.el.querySelectorAll('[data-slot="badge"]')].find(
          (element) => element.textContent.trim() === code,
        );
      let ui = buttons.get(code);
      if (!badge || normalizeLabel(row.name) !== draw.name) {
        highlight(code);
        ui?.host?.removeAttribute("data-diarias-react-lottery");
        ui?.container.remove();
        buttons.delete(code);
        if (!active) feedback.delete(code);
        continue;
      }
      if (!ui) {
        const container = doc.createElement("span");
        container.className = "diarias-react";
        const button = doc.createElement("button");
        button.type = "button";
        button.setAttribute("aria-label", `Llenar ${draw.name}`);
        button.title = `Llenar ${draw.name} · Tini Tiempos / Apostemos`;
        button.addEventListener("click", () => void fillRow(code));
        const status = doc.createElement("span");
        status.setAttribute("role", "status");
        container.append(button, status);
        ui = { container, button, status, host: null };
        buttons.set(code, ui);
      }
      const host = badge.parentElement;
      if (host !== ui.host) {
        ui.host?.removeAttribute("data-diarias-react-lottery");
        host.setAttribute("data-diarias-react-lottery", "");
        ui.host = host;
      }
      if (badge.nextElementSibling !== ui.container) badge.after(ui.container);
      const processing = pending.has(code);
      const busy = String(processing);
      if (ui.button.getAttribute("aria-busy") !== busy)
        ui.button.setAttribute("aria-busy", busy);
      const disabled = processing || row.processed !== false;
      if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
      let state = feedback.get(code);
      if (
        state &&
        (state.date !== selectedDate ||
          (state.fill && state.fill.value !== row.fields.primera))
      ) {
        feedback.delete(code);
        state = null;
      }
      const message = row.processed ? "Procesada" : state?.message || "";
      if (ui.status.textContent !== message) {
        ui.status.textContent = message;
        ui.status.title = message;
      }
      const tone = row.processed ? "" : state?.tone || "";
      if (ui.status.dataset.tone !== tone) ui.status.dataset.tone = tone;
      const fill = state?.fill;
      if (
        fill &&
        snap?.epoch === fill.epoch &&
        Date.now() < fill.until &&
        row.processed === false &&
        !central.isDirty(code)
      )
        highlight(code, row.inputs.primera);
      else highlight(code);
    }
  }

  return { sync };
}
