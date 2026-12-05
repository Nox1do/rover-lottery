import { normalizeLabel } from "./helpers.js";
import { lookupSalv, SALV_DRAWS } from "./salv-sources.js";

export function createSalvButtons(
  central,
  doc,
  { request, parseHtml, onFilled },
) {
  const buttons = new Map();
  const pending = new Set();
  const feedback = new Map();

  function display(code, message, tone = "", value = null) {
    feedback.set(code, {
      message,
      tone,
      value,
      date: central.view().selectedDate,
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
      if (filled) {
        central.assert(snap);
        onFilled(code, snap);
      }
      display(
        code,
        filled
          ? `Llenado · ${result.source}`
          : "Revisa la fila antes de volver a intentar.",
        filled ? "success" : "warning",
        filled ? result.value : null,
      );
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
    for (const [code, draw] of Object.entries(SALV_DRAWS)) {
      const row = active ? central.find(code) : null;
      let ui = buttons.get(code);
      if (!row || normalizeLabel(row.name) !== draw.name) {
        ui?.container.remove();
        buttons.delete(code);
        if (!active) feedback.delete(code);
        continue;
      }
      if (ui?.container.parentElement !== row.lotteryCell) {
        ui?.container.remove();
        const container = doc.createElement("span");
        container.className = "mango-salv";
        const button = doc.createElement("button");
        button.type = "button";
        button.setAttribute("aria-label", `Llenar ${draw.name}`);
        button.title = `Llenar ${draw.name} · Tini Tiempos / Apostemos`;
        button.addEventListener("click", () => void fillRow(code));
        const status = doc.createElement("span");
        status.setAttribute("role", "status");
        container.append(button, status);
        row.lotteryCell.append(container);
        ui = { container, button, status };
        buttons.set(code, ui);
      }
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
          (state.value !== null && state.value !== row.fields.primera))
      ) {
        feedback.delete(code);
        state = null;
      }
      const message = row.processed ? "Procesada" : state?.message || "";
      if (ui.status.textContent !== message) ui.status.textContent = message;
      const tone = row.processed ? "" : state?.tone || "";
      if (ui.status.dataset.tone !== tone) ui.status.dataset.tone = tone;
    }
  }

  return {
    sync,
    get busy() {
      return pending.size > 0;
    },
  };
}
