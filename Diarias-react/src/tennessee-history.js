import { FIELD_NAMES, equalFields, fields, normalizeLabel, parseDate, todayInZone,
  trimCode } from "../../Mango-react/src/helpers.js";
import { TENNESSEE_DRAWS } from "./tennessee-source.js";

const INTENT_MS = 5_000;
const MAX_REQUESTS = 8;
const SETTLE_MS = 100;
const PAINT_GRACE_MS = 1_500;
const knownCodes = new Set(TENNESSEE_DRAWS.flatMap((d) => d.codes));
const loading = Object.freeze({ waiting: true, message: "Cargando Central…", title: "Esperando una carga verificable de la fecha seleccionada." });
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
const bindingAttrs = ["data-servidor-id", "data-server-id"];
const validId = (value) => typeof value === "string" && /^[\w.-]{1,64}$/.test(value);
const serverDiagnostic = (reason) => ({ message: "Servidor sin confirmar", title: {
  missing: "El selector de PRINCIPAL no expone un ID inequívoco; no se verificó.",
  mismatch: "El ID de la consulta no coincide con el del selector PRINCIPAL; no se verificó.",
  changed: "Cambió la identidad de PRINCIPAL durante la carga; pulsa Buscar de nuevo.",
}[reason] });

// A displayed name and a syntactically valid request header are not a mapping.
// Only use ID metadata on the SAME native control that explicitly names PRINCIPAL.
function principalBinding(doc) {
  const controls = doc.querySelectorAll('#root button[title="Servidor cuyos datos se están viendo"]');
  if (controls.length !== 1) return null;
  const control = controls[0], labels = control.querySelectorAll(".truncate");
  if (control.closest('[role="dialog"], [role="alertdialog"]') || labels.length !== 1 ||
      normalizeLabel(labels[0].textContent) !== "PRINCIPAL") return null;
  const values = bindingAttrs.filter((a) => control.hasAttribute(a)).map((a) => control.getAttribute(a));
  if (!values.length || !values.every((id) => validId(id) && id === values[0])) return null;
  return { control, id: values[0] };
}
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

  function reset() {
    scope?.observer?.disconnect();
    scope = pairedClick = null;
  }

  function generation(current = view()) {
    if (!matches(current, scope)) reset();
    return scope;
  }

  function noteMutations(active, records) {
    if (records.some((r) => r.oldValue !== r.target.getAttribute(r.attributeName)))
      active.bindingIssue = "changed"; // Includes A → B → A in the same render turn.
  }

  function bindingIssue(active) {
    if (!active.binding) return "missing";
    if (active.observer) noteMutations(active, active.observer.takeRecords());
    const current = principalBinding(doc);
    if (current?.control !== active.binding.control || current.id !== active.binding.id)
      active.bindingIssue = "changed";
    return active.bindingIssue;
  }

  function arm(current, paired) {
    if (!current.active || !current.form || !current.search ||
      current.server !== "PRINCIPAL" || !isTennesseePastDate(current.selectedDate))
      return;
    reset();
    const currentScope = {
      id: ++unique, form: current.form, search: current.search, server: current.server,
      before: new Map(), edited: new WeakSet(), binding: principalBinding(doc), date: current.selectedDate, deadline: Date.now() + INTENT_MS, requests: [],
    };
    for (const code of knownCodes) {
      const row = central.find(code);
      if (row) currentScope.before.set(code, { el: row.el, name: row.name, processed: row.processed, fields: { ...row.fields } });
    }
    scope = currentScope;
    if (currentScope.binding) {
      const observer = new MutationObserver((records) => {
        if (scope !== currentScope) return;
        noteMutations(currentScope, records);
        onChange();
      });
      observer.observe(currentScope.binding.control, { attributes: true, attributeOldValue: true,
        attributeFilter: bindingAttrs });
      currentScope.observer = observer;
    }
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

  for (const type of ["input", "change"]) doc.addEventListener(type, (event) => {
    if (!scope || !event.target?.matches?.("input")) return;
    const tr = event.target.closest("tr");
    if (tr && [...scope.before.values()].some((row) => row.el === tr)) {
      scope.edited.add(tr);
      onChange();
    }
  }, true);

  function reserve({ method, serverId }) {
    const active = generation();
    if (!active || Date.now() > active.deadline || active.overflow) return null;
    if (bindingIssue(active)) return null;
    if (active.requests.length >= MAX_REQUESTS) {
      active.overflow = true;
      onChange();
      return null;
    }
    const t = { active, serverId, at: Date.now(), state: "datePending" };
    active.requests.push(t);
    if (method !== "POST" || !validId(serverId)) {
      t.state = "ineligible";
      t.issue = method !== "POST" ? "method" : "server";
      onChange();
      return null;
    }
    if (serverId !== active.binding.id) {
      active.bindingIssue = "mismatch";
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
      t.painted = new Set();
      t.state = "ready";
      t.readyAt = Date.now() + SETTLE_MS;
      setTimeout(() => { if (currentTicket(t)) onChange(); }, SETTLE_MS + 15);
    }
    onChange();
  }

  function inspect(current = view()) {
    const active = generation(current);
    if (!active) return { diagnostic: idle };
    const unbound = bindingIssue(active);
    if (unbound) return { diagnostic: serverDiagnostic(unbound) };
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

  function provenRow(snap, row) {
    const stored = row && snap?.rows.get(row.code);
    return stored && row.el?.isConnected && stored.procesado === row.processed &&
      (!stored.nombre || normalizeLabel(stored.nombre) === normalizeLabel(row.name)) &&
      equalFields(stored, row.fields, FIELD_NAMES) ? stored : null;
  }

  function notePaint(snap, row) {
    if (provenRow(snap, row)) snap.painted.add(row.code);
  }

  function paintWait(snap, row) {
    if (!row || !snap || !snap.rows.has(row.code) || snap.painted.has(row.code) ||
        snap.active.edited.has(row.el) || snapshot() !== snap) return 0;
    const previous = snap.active.before.get(row.code);
    if (!previous || previous.el !== row.el || previous.name !== row.name ||
        previous.processed !== row.processed || !equalFields(previous.fields, row.fields, FIELD_NAMES)) return 0;
    // A brief repaint delay is plausible ONLY while this is exactly the old,
    // untouched row from before Buscar, not just any mismatching input.
    return Math.max(0, snap.readyAt + PAINT_GRACE_MS - Date.now());
  }

  function readRow(snap, row) {
    if (!snap || snapshot() !== snap) throw new Error("context_changed");
    const stored = provenRow(snap, row);
    if (!stored) throw new Error("row_changed");
    return stored;
  }

  function sync() { if (scope) generation(); }
  function onLegacy(event) {
    if (event.kind === "publishing" && event.type === "start") {
      reset();
      onChange();
    }
  }

  return { view, generation, reserve, requestDate, result, snapshot, diagnostic, notePaint, paintWait, readRow, sync, onLegacy };
}
