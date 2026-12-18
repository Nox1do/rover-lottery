import { FIELD_NAMES, equalFields, normalizeLabel } from "../../Mango-react/src/helpers.js";
import { TENNESSEE_DRAWS } from "./tennessee-source.js";
import { isTennesseePastDate } from "./tennessee-history.js";

function youtubeIssue(result) {
  if (result?.issue === "unavailable") return "YouTube no respondió";
  if (result?.issue === "unreadable") return "No pude leer YouTube";
  return "";
}


export function createTennesseeButtons(central, doc, lookup, history) {
  const controls = new Map(), pending = new Set(), feedback = new Map();
  const historicalPending = new Map(), historicalDiagnostics = new Map();
  const waitingClicks = new Map();
  let writeQueue = Promise.resolve();

  function cancelWaiting(turn) {
    const waiting = waitingClicks.get(turn);
    if (waiting) {
      clearTimeout(waiting.timer);
      clearTimeout(waiting.paintTimer);
      waiting.paintObserver?.disconnect();
    }
    waitingClicks.delete(turn);
  }

  // Only an explicit historical click can start this one-shot wait. Never
  // transfer it to another Buscar, date, server, alias, or mounted row.
  function rememberClick(draw, row, generation) {
    const turn = draw.turn, prior = waitingClicks.get(turn);
    if (prior?.generation === generation && prior.el === row.el && prior.code === row.code) return;
    cancelWaiting(turn);
    const waiting = { generation, code: row.code, el: row.el, until: Date.now() + 16_000 };
    waitingClicks.set(turn, waiting);
    waiting.timer = setTimeout(() => {
      if (waitingClicks.get(turn) !== waiting) return;
      cancelWaiting(turn);
      if (history.generation() !== generation) return;
      historicalDiagnostics.delete(turn);
      show(draw, row.code, "Carga no confirmada", "No se verificó la fila a tiempo; vuelve a pulsar Buscar.", null, generation);
    }, 16_000);
  }

  function resumeIfReady(draw, row, generation, proof, diagnostic) {
    const turn = draw.turn, waiting = waitingClicks.get(turn);
    if (!waiting) return;
    if (generation !== waiting.generation || waiting.code !== row?.code || waiting.el !== row?.el ||
        (!proof && !diagnostic?.waiting)) return cancelWaiting(turn);
    const stop = () => {
      cancelWaiting(turn);
      show(draw, row.code, "Revisa la fila", "No se confirmó la fila solicitada; vuelve a verificarla.", proof, generation);
    };
    if (Date.now() >= waiting.until || (waiting.paintUntil && Date.now() >= waiting.paintUntil) ||
        generation.edited.has(row.el) || (waiting.proof && waiting.proof !== proof)) return stop();
    if (!proof || waiting.scheduled) return;
    waiting.proof = proof;
    try { history.readRow(proof, row); } catch {
      const remaining = history.paintWait(proof, row);
      if (!remaining) return stop();
      if (!waiting.paintTimer) {
        waiting.paintUntil = Date.now() + remaining;
        waiting.paintTimer = setTimeout(sync, remaining + 5);
        // React may update only input.value's reflected attribute. Observe just
        // this row during the explicitly requested wait, not the full page.
        waiting.paintObserver = new MutationObserver(sync);
        waiting.paintObserver.observe(row.el, { subtree: true, childList: true, characterData: true,
          attributes: true, attributeFilter: ["value", "class", "disabled"] });
      }
      return;
    }
    waiting.scheduled = true;
    queueMicrotask(() => {
      waiting.scheduled = false;
      if (waitingClicks.get(turn) !== waiting) return;
      const current = select(draw, central.rows());
      if (!current || current.code !== waiting.code || current.el !== waiting.el || history.generation() !== generation)
        return cancelWaiting(turn);
      if (history.snapshot() !== proof) return sync();
      cancelWaiting(turn);
      void verifyHistorical(draw, current); // rechecks the proof before and after the lookup
    });
  }

  function select(draw, allRows) {
    const rows = allRows
      ? allRows.filter((row) => draw.codes.includes(row.code))
      : draw.codes.map((code) => central.find(code)).filter(Boolean);
    return rows.length === 1 &&
      normalizeLabel(rows[0].name) === normalizeLabel("Tennessee " + draw.turn)
      ? rows[0] : null;
  }

  function show(draw, code, message, source = "", historicalProof = null, historicalGen = null) {
    const view = historicalGen ? history.view() : central.view();
    feedback.set(draw.turn, { code, message, source, date: view.selectedDate, server: view.server,
      historicalProof, historicalGen });
    sync();
  }

  function historyRowMatches(proof, row) {
    try { history.readRow(proof, row); return true; } catch { return false; }
  }

  async function verifyHistorical(draw, row) {
    const { code, el } = row, view = history.view();
    const generation = history.generation(view), snap = history.snapshot(view);
    historicalDiagnostics.set(draw.turn, { code, el, form: view.form, date: view.selectedDate, server: view.server });
    if (!snap || !generation) {
      // Derive the message on each render; never keep an idle prompt after a
      // real Buscar begins or after a different date/form replaces this one.
      if (generation && history.diagnostic(view)?.waiting) rememberClick(draw, row, generation);
      else cancelWaiting(draw.turn);
      feedback.delete(draw.turn);
      sync();
      return;
    }
    if (history.paintWait(snap, row) && !historyRowMatches(snap, row)) {
      rememberClick(draw, row, generation);
      feedback.delete(draw.turn);
      sync();
      return;
    }
    cancelWaiting(draw.turn);
    if (historicalPending.get(draw.turn) === generation) return;
    const check = () => {
      if (history.generation() !== generation) throw new Error("context_changed");
      const latest = select(draw, central.rows());
      if (!latest || latest.code !== code || latest.el !== el)
        throw new Error("row_changed");
      return history.readRow(snap, latest);
    };
    const report = (message, title) => {
      if (history.generation() === generation && history.snapshot() === snap)
        show(draw, code, message, title, snap, generation);
    };
    historicalPending.set(draw.turn, generation);
    try {
      const saved = check();
      const complete = ({ pick3, pick4 }) => /^\d{3}$/.test(pick3) && /^\d{4}$/.test(pick4);
      if (!complete(saved)) return report("Sin números guardados", "El histórico solo verifica una pareja de Picks completa");
      report("Buscando en YouTube…");
      const result = await lookup(generation.date, draw.turn);
      const current = check();
      if (result?.conflict)
        return report("Resultados distintos", "Los videos oficiales no coinciden; no se cambió la fila");
      if (youtubeIssue(result)) return report(youtubeIssue(result));
      if (!result || !complete(result))
        return report("Sin resultado verificable", "No pude verificar los dos Picks en YouTube.");
      const source = result.via === "video" ? result.source : result.source + " (" + result.via + ")";
      if (current.pick3 === result.pick3 && current.pick4 === result.pick4)
        return report("Coincide", source + " · Solo lectura");
      return report("Resultados distintos", "Central no coincide con " + source + "; no se cambió la fila");
    } catch (error) {
      if (error.message !== "context_changed") report("Revisa la fila", "Los campos de la fila no coinciden con la respuesta cargada.");
    } finally {
      if (historicalPending.get(draw.turn) === generation) historicalPending.delete(draw.turn);
      sync();
    }
  }

  async function copy(draw) {
    if (pending.has(draw.turn)) return;
    const row = select(draw, central.rows());
    if (!row) return;
    if (isTennesseePastDate(history.view().selectedDate))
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
      if (youtubeIssue(result)) return show(draw, code, youtubeIssue(result));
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
    const view = history.view();
    const historicalMode = isTennesseePastDate(view.selectedDate);
    if (!historicalMode) historicalDiagnostics.clear();
    const historicalGen = historicalMode ? history.generation(view) : null;
    const historicalProof = historicalMode ? history.snapshot(view) : null;
    const diagnostic = historicalMode ? history.diagnostic(view) : null;
    for (const draw of TENNESSEE_DRAWS) {
      const { turn } = draw;
      const row = view.active ? select(draw) : null;
      const badge = row && [...row.el.querySelectorAll('[data-slot="badge"]')]
        .find((node) => node.textContent.trim() === row.code);
      if (historicalProof && row) history.notePaint(historicalProof, row);
      resumeIfReady(draw, row, historicalGen, historicalProof, diagnostic);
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
        button.addEventListener("click", (event) => {
          if (!event.isTrusted && isTennesseePastDate(history.view().selectedDate)) return;
          void copy(draw);
        });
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
      const waiting = waitingClicks.has(turn);
      const loading = waiting || pending.has(turn) || (historicalGen && historicalPending.get(turn) === historicalGen);
      const canWait = historicalMode && historicalGen && diagnostic?.waiting;
      const disabled = loading || row.processed === null || (view.busy && !canWait) || view.dialog ||
        (historicalMode ? view.server !== "PRINCIPAL" : view.readOnly);
      if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
      const busy = String(loading);
      if (ui.button.getAttribute("aria-busy") !== busy) ui.button.setAttribute("aria-busy", busy);
      const last = feedback.get(turn);
      let state = last?.code === row.code && last.date === view.selectedDate && last.server === view.server &&
        (!last.historicalProof || last.historicalProof === historicalProof) &&
        (!last.historicalGen || last.historicalGen === historicalGen)
        ? last : null;
      if (state?.historicalProof && ["Coincide", "Resultados distintos"].includes(state.message)) {
        try { history.readRow(state.historicalProof, row); }
        catch { state = null; }
      }
      const watched = historicalDiagnostics.get(turn);
      const sameWatch = watched?.code === row.code && watched.el === row.el && watched.form === view.form &&
        watched.date === view.selectedDate && watched.server === view.server;
      if (watched && !sameWatch) historicalDiagnostics.delete(turn);
      const stage = sameWatch ? diagnostic : null;
      const message = historicalMode && view.server !== "PRINCIPAL"
        ? "Solo PRINCIPAL" : stage?.message ?? (waiting ? "Esperando la fila…" : null) ?? state?.message ?? (row.processed ? "Procesada" : "");
      if (ui.status.textContent !== message) ui.status.textContent = message;
      const title = stage?.title || state?.source || "";
      if (ui.status.title !== title) ui.status.title = title;
    }
  }
  return { sync };
}
