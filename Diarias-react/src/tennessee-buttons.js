import { FIELD_NAMES, equalFields, normalizeLabel } from "../../Mango-react/src/helpers.js";
import { TENNESSEE_DRAWS } from "./tennessee-source.js";
import { isTennesseePastDate } from "./tennessee-history.js";

export function createTennesseeButtons(central, doc, lookup, history) {
  const controls = new Map(), pending = new Set(), feedback = new Map();
  let writeQueue = Promise.resolve();

  function select(draw, allRows) {
    const rows = allRows
      ? allRows.filter((row) => draw.codes.includes(row.code))
      : draw.codes.map((code) => central.find(code)).filter(Boolean);
    return rows.length === 1 &&
      normalizeLabel(rows[0].name) === normalizeLabel("Tennessee " + draw.turn)
      ? rows[0] : null;
  }

  function show(draw, code, message, source = "", historicalProof = null) {
    const view = central.view();
    feedback.set(draw.turn, { code, message, source, date: view.selectedDate, server: view.server, historicalProof });
    sync();
  }

  async function verifyHistorical(draw, row) {
    const { code, el } = row, snap = history.snapshot();
    if (!snap) return show(draw, code, "Pulsa Buscar", "Carga esta fecha en Central para verificar sin editar");
    const check = () => {
      const latest = select(draw, central.rows());
      if (!latest || latest.code !== code || latest.el !== el)
        throw new Error("row_changed");
      return history.readRow(snap, latest);
    };
    const report = (message, title) => show(draw, code, message, title, snap);
    pending.add(draw.turn);
    try {
      const saved = check();
      const complete = ({ pick3, pick4 }) => /^\d{3}$/.test(pick3) && /^\d{4}$/.test(pick4);
      if (!complete(saved)) return report("Sin números guardados", "El histórico solo verifica una pareja de Picks completa");
      report("Buscando…");
      const result = await lookup(snap.date, draw.turn);
      const current = check();
      if (result?.conflict)
        return report("Resultados distintos", "Los videos oficiales no coinciden; no se cambió la fila");
      if (!result || !complete(result)) return report("Sin resultado");
      const source = result.via === "video" ? result.source : result.source + " (" + result.via + ")";
      if (current.pick3 === result.pick3 && current.pick4 === result.pick4)
        return report("Coincide", source + " · Solo lectura");
      return report("Resultados distintos", "Central no coincide con " + source + "; no se cambió la fila");
    } catch (error) {
      show(draw, code, error.message === "context_changed" ? "Pulsa Buscar" : "Revisa la fila");
    } finally {
      pending.delete(draw.turn);
      sync();
    }
  }

  async function copy(draw) {
    if (pending.has(draw.turn)) return;
    const row = select(draw, central.rows());
    if (!row) return;
    if (isTennesseePastDate(central.view().selectedDate))
      return verifyHistorical(draw, row);
    const { code, el } = row, snap = central.snapshot(), processed = row.processed;
    if (!snap) return show(draw, code, "Pulsa Buscar");
    const sameRow = () => {
      central.assert(snap);
      const current = select(draw, central.rows());
      if (!current || current.code !== code || current.el !== el || current.processed !== processed)
        throw new Error("row_changed");
      return current;
    };
    const check = () => {
      const current = sameRow();
      if (central.rowBlock(code, FIELD_NAMES, snap, processed ? "recheck" : "fill"))
        throw new Error("row_changed");
      return current;
    };

    pending.add(draw.turn);
    try {
      check();
      show(draw, code, "Buscando…");
      const result = await lookup(snap.date, draw.turn);
      const current = check();
      if (result?.conflict)
        return show(draw, code, "Resultados distintos", "Los videos oficiales no coinciden; revisa antes de procesar");
      if (!result) return show(draw, code, "Sin resultado");
      const { pick3, pick4, source, via } = result;
      if (!/^\d{3}$/.test(pick3) || !/^\d{4}$/.test(pick4))
        return show(draw, code, "Sin resultado");
      const numbers = {
        pick3, pick4, primera: pick3.slice(-2),
        segunda: pick4.slice(0, 2), tercera: pick4.slice(-2),
      };
      const hint = via === "video" ? source : source + " (" + via + ")";
      if (equalFields(current.fields, numbers)) return show(draw, code, "Coincide", hint);
      if (processed) return show(draw, code, "Revisa la fila", hint);

      // Network can run in parallel; stage each row serially without
      // publishing it. Recheck eligibility after any wait in the write queue.
      const work = writeQueue.then(async () => {
        const latest = check();
        if (equalFields(latest.fields, numbers)) return "Coincide";
        return await central.fill(code, { pick3, pick4 }, snap, sameRow)
          ? "Copiado" : "Revisa la fila";
      });
      writeQueue = work.catch(() => {});
      show(draw, code, await work, hint);
    } catch (error) {
      show(draw, code, error.message === "context_changed" ? "Pulsa Buscar" : "Revisa la fila");
    } finally {
      pending.delete(draw.turn);
      sync();
    }
  }

  function sync() {
    const view = central.view();
    const historicalMode = isTennesseePastDate(view.selectedDate);
    const historicalProof = historicalMode ? history.snapshot(view) : null;
    for (const draw of TENNESSEE_DRAWS) {
      const { turn } = draw;
      const row = view.active ? select(draw) : null;
      const badge = row && [...row.el.querySelectorAll('[data-slot="badge"]')]
        .find((node) => node.textContent.trim() === row.code);
      let ui = controls.get(turn);
      if (!badge?.parentElement) {
        ui?.host?.removeAttribute("data-diarias-tn-lottery");
        ui?.container.remove();
        controls.delete(turn);
        if (!view.active) feedback.delete(turn);
        continue;
      }
      if (!ui) {
        const container = doc.createElement("span");
        container.className = "diarias-react diarias-tn";
        const button = doc.createElement("button");
        button.type = "button";
        button.textContent = "Copiar";
        button.setAttribute("aria-label", "Copiar Tennessee " + turn);
        button.title = "Prellena Pick 3 y Pick 4; no procesa";
        button.addEventListener("click", () => void copy(draw));
        const status = doc.createElement("span");
        status.setAttribute("role", "status");
        container.append(button, status);
        ui = { container, button, status, host: null };
        controls.set(turn, ui);
      }
      const host = badge.parentElement;
      if (ui.host !== host) {
        ui.host?.removeAttribute("data-diarias-tn-lottery");
        host.setAttribute("data-diarias-tn-lottery", "");
        ui.host = host;
      }
      if (badge.nextElementSibling !== ui.container) badge.after(ui.container);
      const action = historicalMode ? "Verificar" : "Copiar";
      const titleAction = historicalMode
        ? "Compara los Picks guardados sin modificarlos"
        : "Prellena Pick 3 y Pick 4; no procesa";
      if (ui.button.textContent !== action) ui.button.textContent = action;
      const label = action + " Tennessee " + turn;
      if (ui.button.getAttribute("aria-label") !== label) ui.button.setAttribute("aria-label", label);
      if (ui.button.title !== titleAction) ui.button.title = titleAction;
      const loading = pending.has(turn);
      const disabled = loading || row.processed === null || view.busy || view.dialog ||
        (historicalMode ? view.server !== "PRINCIPAL" : view.readOnly);
      if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
      const busy = String(loading);
      if (ui.button.getAttribute("aria-busy") !== busy) ui.button.setAttribute("aria-busy", busy);
      const last = feedback.get(turn);
      const state = last?.code === row.code && last.date === view.selectedDate && last.server === view.server &&
        (!last.historicalProof || last.historicalProof === historicalProof)
        ? last : null;
      const message = historicalMode && view.server !== "PRINCIPAL"
        ? "Solo PRINCIPAL" : state?.message ?? (row.processed ? "Procesada" : "");
      if (ui.status.textContent !== message) ui.status.textContent = message;
      const title = state?.source || "";
      if (ui.status.title !== title) ui.status.title = title;
    }
  }
  return { sync };
}
