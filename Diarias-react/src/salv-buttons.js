import { normalizeLabel } from "../../Mango-react/src/helpers.js";
import { lookupSalv, SALV_DRAWS } from "./salv-sources.js";
import { createSourceTooltip } from "./source-tooltip.js";

const HIGHLIGHT_MS = 2000;
export function createSalvButtons(central, doc, { request, parseHtml }) {
  const buttons = new Map();
  const pending = new Set();
  const feedback = new Map();
  const fills = new Map();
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

  function display(code, message, { tone = "", title = message } = {}) {
    feedback.set(code, {
      message,
      title,
      tone,
      date: central.view().selectedDate,
    });
    sync();
  }

  async function fillRow(code) {
    if (pending.has(code)) return;
    const snap = central.snapshot();
    if (!snap) {
      display(code, "Tabla sin verificar", {
        tone: "warning",
        title: central.message,
      });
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
        onSource: (source) =>
          display(code, "Buscando…", { title: `Buscando en ${source}` }),
      });
      if (!result) {
        display(code, "Sin resultado", { tone: "warning" });
        return;
      }
      const expected = { primera: result.value };
      // The fill adapter checks permissions, edits, native conflicts and the
      // values React retains. The existing publish action stays with the user.
      const filled = await central.fill(code, expected, snap);
      if (!filled) {
        display(code, "Revisa la fila", { tone: "warning" });
        return;
      }
      central.assert(snap);
      fills.set(code, {
        ...result,
        date: snap.date,
        server: snap.server,
        epoch: snap.epoch,
        until: Date.now() + HIGHLIGHT_MS,
      });
      display(code, "Llenado", { tone: "success" });
      setTimeout(sync, HIGHLIGHT_MS);
    } catch (error) {
      display(
        code,
        error.message === "context_changed" ? "Pulsa Buscar" : "Revisa la fila",
        { tone: "warning" },
      );
    } finally {
      pending.delete(code);
      sync();
    }
  }

  function sync() {
    const { active, selectedDate, server } = central.view();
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
        ui?.source.setSource("");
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
        button.addEventListener("click", () => void fillRow(code));
        const icon = doc.createElement("span");
        icon.className = "diarias-react-icon";
        icon.setAttribute("aria-hidden", "true");
        button.append(icon);
        const buttonArea = doc.createElement("span");
        buttonArea.className = "diarias-react-button";
        buttonArea.append(button);
        const status = doc.createElement("span");
        status.setAttribute("role", "status");
        const source = createSourceTooltip(doc, code, {
          status,
          buttonArea,
          button,
        });
        container.append(buttonArea, status, source.tooltip);
        ui = { container, button, status, source, host: null };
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
      let fill = fills.get(code);
      if (fill && (fill.date !== selectedDate || fill.server !== server)) {
        fill = null;
      } else if (fill && fill.value !== row.fields.primera) {
        fills.delete(code);
        fill = null;
      }
      let state = feedback.get(code);
      if (
        state &&
        (state.date !== selectedDate || (state.tone === "success" && !fill))
      ) {
        feedback.delete(code);
        state = null;
      }
      const message = row.processed ? "Procesada" : state?.message || "";
      if (ui.status.textContent !== message) ui.status.textContent = message;
      const source =
        row.processed || state?.tone === "success" ? fill?.source || "" : "";
      const title = row.processed || source ? "" : state?.title || "";
      if (ui.status.title !== title) ui.status.title = title;
      const hint = row.processed || source ? "" : `Llenar ${draw.name}`;
      if (ui.button.title !== hint) ui.button.title = hint;
      ui.source.setSource(source);
      const tone = row.processed ? "" : state?.tone || "";
      if (ui.status.dataset.tone !== tone) ui.status.dataset.tone = tone;
      const justFilled = Boolean(
        !processing &&
          state?.tone === "success" &&
          fill &&
          snap?.epoch === fill.epoch &&
          Date.now() < fill.until &&
          row.processed === false &&
          !central.isDirty(code),
      );
      ui.button.toggleAttribute("data-diarias-react-filled", justFilled);
      highlight(code, justFilled ? row.inputs.primera : null);
    }
  }

  return { sync };
}
