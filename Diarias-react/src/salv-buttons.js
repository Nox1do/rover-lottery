import {
  equalFields,
  FIELD_NAMES,
  normalizeLabel,
  parseDate,
  sleep,
} from "../../Mango-react/src/helpers.js";
import { lookupSalv, SALV_DRAWS } from "./salv-sources.js";
import { createSourceTooltip } from "./source-tooltip.js";

const HIGHLIGHT_MS = 2000;
const SOURCES_KEY = "diarias-react.sources.v1";

function readFills(win) {
  const fills = new Map();
  try {
    const saved = JSON.parse(win.sessionStorage.getItem(SOURCES_KEY));
    for (const code of Object.keys(SALV_DRAWS)) {
      const entry = saved?.[code];
      if (
        entry &&
        entry.server === "PRINCIPAL" &&
        typeof entry.date === "string" &&
        parseDate(entry.date) === entry.date &&
        typeof entry.value === "string" &&
        /^\d{2}$/.test(entry.value) &&
        ["Tini Tiempos", "Apostemos"].includes(entry.source)
      ) {
        const { server, date, value, source } = entry;
        fills.set(code, { server, date, value, source });
      }
    }
  } catch {
    // Storage can be unavailable in Firefox. The current page still tracks fills.
  }
  return fills;
}

export function createSalvButtons(central, doc, { request, parseHtml }) {
  const buttons = new Map();
  const pending = new Set();
  const feedback = new Map();
  const fills = readFills(doc.defaultView);
  const highlighted = new Map();

  function saveFills() {
    try {
      const records = Object.fromEntries(
        [...fills].map(([code, { server, date, value, source }]) => [
          code,
          { server, date, value, source },
        ]),
      );
      doc.defaultView.sessionStorage.setItem(
        SOURCES_KEY,
        JSON.stringify(records),
      );
    } catch {
      // Keep the in-memory result if the browser denies access to storage.
    }
  }

  function highlight(code, input) {
    const previous = highlighted.get(code);
    if (previous === input) return;
    previous?.removeAttribute("data-diarias-react-green");
    if (input) {
      input.setAttribute("data-diarias-react-green", "");
      highlighted.set(code, input);
    } else highlighted.delete(code);
  }

  function display(
    code,
    message,
    { tone = "", title = message, verified, epoch } = {},
  ) {
    const { selectedDate, server } = central.view();
    feedback.set(code, {
      message,
      title,
      tone,
      date: selectedDate,
      server,
      processed: central.find(code)?.processed,
      verified,
      epoch,
    });
    sync();
  }

  async function stageCorrection(code, row, value, snap) {
    const input = row.inputs.primera;
    const nativeProcess = row.el.querySelector('button[title="Procesar"]');
    if (
      central.view().readOnly ||
      central.hasConflict(code, snap) ||
      !nativeProcess?.matches(":enabled") ||
      !input.isConnected ||
      input.matches(":disabled") ||
      input.readOnly
    )
      return false;

    const win = doc.defaultView;
    const setter = Object.getOwnPropertyDescriptor(
      win.HTMLInputElement.prototype,
      "value",
    ).set;
    setter.call(input, value);
    // Use Central's existing input handler so the local edit follows its own rules.
    input.dispatchEvent(new win.Event("input", { bubbles: true }));
    await sleep(35);
    central.assert(snap);
    const latest = central.find(code);
    return (
      latest?.processed === true &&
      equalFields(latest.fields, { ...row.fields, primera: value })
    );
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
    const processed = central.find(code)?.processed === true;
    const keys = processed ? FIELD_NAMES : ["primera"];
    const purpose = processed ? "recheck" : "fill";
    const guard = () => {
      central.assert(snap);
      const row = central.find(code);
      if (
        row?.processed !== processed ||
        normalizeLabel(row.name) !== SALV_DRAWS[code].name ||
        central.rowBlock(code, keys, snap, purpose) ||
        (processed && !equalFields(row.fields, snap.persisted.get(code)))
      )
        throw Error("fila_no_disponible");
      return row;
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
      const row = guard();
      if (processed && row.fields.primera === result.value) {
        display(code, "Coincide", {
          tone: "success",
          verified: result,
          epoch: snap.epoch,
        });
        return;
      }
      const filled = processed
        ? await stageCorrection(code, row, result.value, snap)
        : await central.fill(code, { primera: result.value }, snap);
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
      saveFills();
      display(code, "Llenado", { tone: "success", epoch: snap.epoch });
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
    const { active, selectedDate, server, busy: tableBusy } = central.view();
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
        ui?.watchValue.disconnect();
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
          beforeOpen: sync,
        });
        container.append(buttonArea, status, source.tooltip);
        const watchValue = new doc.defaultView.MutationObserver(sync);
        ui = { container, button, status, source, watchValue, input: null, host: null };
        buttons.set(code, ui);
      }
      // Only these two SALV cells matter; do not observe the page or poll.
      if (ui.input !== row.inputs.primera) {
        ui.watchValue.disconnect();
        ui.input = row.inputs.primera;
        ui.watchValue.observe(ui.input, { attributes: true, attributeFilter: ["value"] });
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
      const disabled = processing || row.processed === null;
      if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
      let fill = fills.get(code);
      let awaitingValue = false;
      if (fill && (fill.date !== selectedDate || fill.server !== server)) {
        fill = null;
      } else if (fill && fill.value !== row.fields.primera) {
        // React can mark a row processed one render before it paints 1era.
        // A blank input on its own neither confirms nor invalidates a receipt.
        const confirmedDifference = !tableBusy &&
          snap?.persisted.get(code)?.primera === row.fields.primera;
        awaitingValue = row.processed === true && row.fields.primera === "" &&
          !confirmedDifference && !central.isDirty(code);
        if (!tableBusy && !awaitingValue && (fill.epoch !== undefined || confirmedDifference)) {
          fills.delete(code);
          saveFills();
        }
        fill = null;
      }
      let state = feedback.get(code);
      if (
        state &&
        (state.date !== selectedDate ||
          state.server !== server ||
          state.processed !== row.processed ||
          (state.processed &&
            state.epoch !== undefined &&
            snap &&
            state.epoch !== snap.epoch) ||
          (state.verified
            ? state.verified.value !== row.fields.primera
            : state.tone === "success" && !fill))
      ) {
        feedback.delete(code);
        state = null;
      }
      const message = state?.message || (row.processed ? "Procesada" : "");
      if (ui.status.textContent !== message) ui.status.textContent = message;
      const source = processing
        ? ""
        : fill?.source ||
          (state?.verified
            ? `Verificado en ${state.verified.source}`
            : row.processed
              ? (awaitingValue ? "Fuente sin confirmar" : "Fuente no registrada")
              : "");
      const title = source ? "" : state?.title || "";
      if (ui.status.title !== title) ui.status.title = title;
      const hint = source ? "" : `Llenar ${draw.name}`;
      if (ui.button.title !== hint) ui.button.title = hint;
      ui.source.setSource(source);
      const tone = state?.tone || "";
      if (ui.status.dataset.tone !== tone) ui.status.dataset.tone = tone;
      const justFilled = Boolean(
        !processing &&
          state?.tone === "success" &&
          !state.verified &&
          fill &&
          snap?.epoch === fill.epoch &&
          Date.now() < fill.until &&
          (row.processed || !central.isDirty(code)),
      );
      ui.button.toggleAttribute("data-diarias-react-filled", justFilled);
      highlight(code, justFilled ? row.inputs.primera : null);
    }
  }

  return { sync };
}
