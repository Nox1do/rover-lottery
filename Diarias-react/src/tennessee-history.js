import { createContext } from "../../Mango-react/src/context.js";
import { FIELD_NAMES, equalFields, normalizeLabel, parseDate, todayInZone } from "../../Mango-react/src/helpers.js";

export const isTennesseePastDate = (date) => typeof date === "string" &&
  parseDate(date) === date && date < todayInZone();

export function createTennesseeHistory(central, doc, onChange) {
  // Separate observer-backed proof for comparison only. Never call fill or
  // expose this context to Central's existing today-only write adapter.
  let armed = null, scope = null, request = null;
  const proof = createContext({ today: () => scope?.date ?? null });
  const proofView = (view) => Object.create(view, {
    // Central can disallow writes on historical views. Reading already
    // visible numbers remains allowed; this context has no mutation methods.
    readOnly: { value: false },
  });

  function reset() {
    armed = scope = request = null;
    proof.invalidate("Histórico sin una respuesta verificable de Buscar.");
  }

  function matches(view, expected) {
    return !!expected && view.active && view.form === expected.form &&
      view.server === "PRINCIPAL" && view.server === expected.server &&
      view.selectedDate === expected.date && isTennesseePastDate(view.selectedDate);
  }

  doc.addEventListener("submit", (event) => {
    const view = central.view();
    if (event.target !== view.form) return;
    reset();
    if (view.active && view.server === "PRINCIPAL" && isTennesseePastDate(view.selectedDate))
      armed = { form: view.form, date: view.selectedDate, server: view.server };
  }, true);

  function sync() {
    if (!armed && !scope) return;
    const view = central.view();
    if (!matches(view, scope ?? armed)) {
      reset();
      return;
    }
    if (scope) proof.sync(proofView(view));
  }

  function onNative(event) {
    if (event.kind === "publishing" && event.type === "start") {
      reset();
      return;
    }
    if (event.kind !== "main") return;
    if (event.type === "start") {
      const target = armed;
      reset();
      if (!target) return;
      const view = central.view();
      if (!matches(view, target) || parseDate(event.date) !== target.date ||
          event.method !== "POST" || !event.serverId) return;
      scope = { ...target, serverId: event.serverId };
      request = { native: event.id, proofId: proof.begin(scope) };
      return;
    }

    if (!request || request.native !== event.id) return;
    const id = request.proofId, view = central.view();
    request = null;
    if (event.type !== "success" || !matches(view, scope) ||
        event.serverId !== scope.serverId || parseDate(event.date) !== scope.date ||
        parseDate(event.data?.fecha) !== scope.date) {
      reset();
      onChange();
      return;
    }
    proof.finish(id, event.data);
    // Wait for the same natively rendered table to settle before using it.
    setTimeout(onChange, 120);
  }

  function snapshot(view = central.view()) {
    if (!matches(view, scope)) {
      if (scope) reset();
      return null;
    }
    return proof.snapshot(proofView(view));
  }

  function readRow(snap, row) {
    if (!snap || snapshot() !== snap) throw new Error("context_changed");
    const stored = row && snap.persisted.get(row.code);
    const verified = row && snap.verifiedRows.get(row.code);
    if (!stored || !verified || snap.invalidRows.has(row.code) ||
        stored.procesado !== row.processed ||
        (stored.nombre && normalizeLabel(stored.nombre) !== normalizeLabel(row.name)) ||
        !equalFields(stored, row.fields, FIELD_NAMES))
      throw new Error("row_changed");
    return stored;
  }

  return { onNative, sync, snapshot, readRow };
}
