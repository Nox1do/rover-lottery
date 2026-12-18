import { FIELD_NAMES, equalFields, fields, normalizeLabel, parseDate, todayInZone,
  trimCode } from "../../Mango-react/src/helpers.js";
import { TENNESSEE_DRAWS } from "./tennessee-source.js";

const INTENT_MS = 5_000;
const MAX_REQUESTS = 8;
const SETTLE_MS = 100;
const knownCodes = new Set(TENNESSEE_DRAWS.flatMap((d) => d.codes));
const loading = Object.freeze({ message: "Cargando Central…", title: "Esperando una carga verificable de la fecha seleccionada." });
const idle = Object.freeze({ message: "Pulsa Buscar", title: "Todavía no hay una búsqueda de esta fecha." });
const titles = {
  transport: "No observé una consulta fetch compatible después de Buscar.",
  method: "La consulta observada no era la carga POST de resultados.",
  server: "La consulta no confirmó un servidor consistente.",
  requestDate: "No pude comprobar que la consulta pidiera la fecha seleccionada.",
  responseDate: "La respuesta no confirmó la fecha seleccionada.",
  shape: "La respuesta no traía una tabla verificable.",
  network: "La consulta observada no devolvió una respuesta utilizable.",
  responseWait: "La consulta observada no terminó a tiempo.",
  overflow: "Hubo demasiadas consultas para atribuir esta carga con seguridad.",
};
const failure = (reason) => ({ message: "No pude comprobar la carga", title: titles[reason] || titles.transport });
export const isTennesseePastDate = (date) => typeof date === "string" &&
  parseDate(date) === date && date < todayInZone();

export function createTennesseeHistory(central, doc, onChange) {
  // Token for one real Buscar activation. This separate historical witness
  // never invokes Central's editing adapter or extends its write authority.
  let scope = null, pairedClick = null;
  let unique = 0;

  function view(base = central.view()) {
    if (!base.active || (base.form && base.search)) return base;
    // Some implementations use a button handler without a submit button.
    // Only accept one unambiguous results form/date control, in historical mode.
    const candidates = [];
    for (const form of doc.querySelectorAll("#root form")) {
      if (form.closest('[role="dialog"], [role="alertdialog"]')) continue;
      const buttons = [...form.querySelectorAll("button")].filter((b) => normalizeLabel(b.textContent) === "BUSCAR");
      const pickers = [...form.querySelectorAll('button[aria-haspopup="dialog"]')];
      if (buttons.length !== 1 || pickers.length !== 1) continue;
      const selectedDate = parseDate(pickers[0].textContent);
      if (!isTennesseePastDate(selectedDate)) continue;
      candidates.push({ form, search: buttons[0], selectedDate });
    }
    if (candidates.length !== 1) return base;
    const c = candidates[0];
    return Object.create(base, Object.fromEntries(Object.entries({
      ...c,
      busy: base.busy || c.search.disabled,
      tableReady: base.rowCount > 0 && !!base.server,
    }).map(([k, value]) => [k, { value }])));
  }

  function matches(current, expected) {
    return !!expected && current.active && current.form === expected.form &&
      current.search === expected.search && current.server === "PRINCIPAL" &&
      current.server === expected.server && current.selectedDate === expected.date &&
      isTennesseePastDate(current.selectedDate);
  }

  function generation(current = view()) {
    if (!matches(current, scope)) {
      scope = null;
      pairedClick = null;
    }
    return scope;
  }

  function arm(current, paired) {
    if (!current.active || !current.form || !current.search ||
      current.server !== "PRINCIPAL" || !isTennesseePastDate(current.selectedDate))
      return;
    const currentScope = {
      id: ++unique, form: current.form, search: current.search, server: current.server,
      date: current.selectedDate, deadline: Date.now() + INTENT_MS, requests: [],
    };
    scope = currentScope;
    if (paired) {
      pairedClick = currentScope;
      setTimeout(() => { if (pairedClick === currentScope) pairedClick = null; }, 0);
    }
    setTimeout(() => { if (scope === currentScope) onChange(); }, INTENT_MS + 30);
    onChange();
  }

  doc.addEventListener("click", (event) => {
    const button = event.isTrusted && event.target?.closest?.("button");
    if (!button || normalizeLabel(button.textContent) !== "BUSCAR") return;
    const current = view();
    if (button === current.search && !button.disabled) arm(current, true);
  }, true);
  doc.addEventListener("submit", (event) => {
    if (!event.isTrusted) return;
    const current = view();
    if (event.target !== current.form) return;
    // A single button action can synchronously fetch and also submit.
    if (matches(current, pairedClick) && pairedClick === scope) return;
    if (!event.submitter || event.submitter === current.search) arm(current, false);
  }, true);

  function reserve({ method, serverId }) {
    const active = generation();
    if (!active || Date.now() > active.deadline || active.overflow) return null;
    if (active.requests.length >= MAX_REQUESTS) {
      active.overflow = true;
      onChange();
      return null;
    }
    const t = { active, serverId, at: Date.now(), state: "datePending" };
    active.requests.push(t);
    if (method !== "POST" || !/^[\w.-]{1,64}$/.test(serverId)) {
      t.state = "ineligible";
      t.issue = method !== "POST" ? "method" : "server";
      onChange();
      return null;
    }
    return t;
  }

  const currentTicket = (t) => !!t && generation() === t.active && !t.active.overflow;

  function requestDate(t, date) {
    if (!currentTicket(t)) return false;
    if (date !== t.active.date) {
      t.state = "ineligible";
      t.issue = "requestDate";
      onChange();
      return false;
    }
    t.state = "loading";
    t.eligible = true;
    setTimeout(() => { if (currentTicket(t) && t.state === "loading") onChange(); }, 15_030);
    onChange();
    return true;
  }

  function result(t, data, error = false) {
    if (!currentTicket(t) || !t.eligible || t.state !== "loading") return;
    const fail = (issue) => { t.state = "failed"; t.issue = issue; };
    if (error) fail("network");
    else if (parseDate(data?.fecha) !== t.active.date) fail("responseDate");
    else if (!Array.isArray(data.filas)) fail("shape");
    else {
      const seen = new Set();
      t.rows = new Map();
      for (const row of data.filas) {
        const code = trimCode(row?.abrev);
        if (!knownCodes.has(code)) continue;
        if (seen.has(code)) {
          // Ambiguous native abbreviations cannot prove a row.
          t.rows.delete(code);
          continue;
        }
        seen.add(code);
        if (![true, false, 0, 1].includes(row.procesado)) continue;
        t.rows.set(code, Object.freeze({
          ...fields(row),
          nombre: String(row.nombre ?? ""),
          procesado: row.procesado === true || row.procesado === 1,
        }));
      }
      t.state = "ready";
      t.readyAt = Date.now() + SETTLE_MS;
      setTimeout(() => { if (currentTicket(t)) onChange(); }, SETTLE_MS + 15);
    }
    onChange();
  }

  function inspect(current = view()) {
    const active = generation(current);
    if (!active) return { diagnostic: idle };
    if (active.overflow) return { diagnostic: failure("overflow") };
    const ids = new Set(active.requests.filter((r) => r.eligible).map((r) => r.serverId));
    if (ids.size > 1) return { diagnostic: failure("server") };
    const latest = [...active.requests].reverse().find((r) => r.state !== "ineligible");
    if (!latest) {
      const last = active.requests.at(-1);
      if (last || Date.now() > active.deadline) return { diagnostic: failure(last?.issue) };
      return { diagnostic: loading };
    }
    if (latest.state === "failed") return { diagnostic: failure(latest.issue) };
    if (latest.state !== "ready") {
      return { diagnostic: Date.now() > latest.at + 15_000 ? failure("responseWait") : loading };
    }
    if (current.busy || current.dialog || !current.tableReady || Date.now() < latest.readyAt)
      return { diagnostic: loading };
    return { proof: latest };
  }

  const snapshot = (current = view()) => inspect(current).proof ?? null;
  function diagnostic(current = view()) { return inspect(current).diagnostic ?? null; }

  function readRow(snap, row) {
    if (!snap || snapshot() !== snap) throw new Error("context_changed");
    // Re-prove the exact connected row every time against the immutable
    // native data. The first React repaint may happen after the settle timer.
    const stored = row && snap.rows.get(row.code);
    if (!stored || !row.el?.isConnected || stored.procesado !== row.processed ||
        (stored.nombre && normalizeLabel(stored.nombre) !== normalizeLabel(row.name)) ||
        !equalFields(stored, row.fields, FIELD_NAMES))
      throw new Error("row_changed");
    return stored;
  }

  function sync() { if (scope) generation(); }
  function onLegacy(event) {
    if (event.kind === "publishing" && event.type === "start") {
      scope = pairedClick = null;
      onChange();
    }
  }

  return { view, generation, reserve, requestDate, result, snapshot, diagnostic, readRow, sync, onLegacy };
}
