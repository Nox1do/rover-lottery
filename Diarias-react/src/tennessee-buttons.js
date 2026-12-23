import { FIELD_NAMES, equalFields, normalizeLabel } from "../../Mango-react/src/helpers.js";
import { VIDEO_DRAWS } from "./tennessee-source.js";
import { isTennesseePastDate } from "./tennessee-history.js";

function youtubeIssue(result) {
  if (result?.issue === "unavailable") return "YouTube no respondió";
  if (result?.issue === "unreadable") return "No pude leer YouTube";
  return "";
}


export function createVideoButtons(central, doc, lookup, history) {
  const controls = new Map(), pending = new Set(), feedback = new Map();
  const historicalPending = new Map(), historicalDiagnostics = new Map();
  const waitingClicks = new Map();
  const highlights = new Map();

  function highlight(draw, row, snap, numbers) {
    highlights.get(draw)?.clear();
    const inputs = FIELD_NAMES.map(name => row.inputs[name]);
    for (const input of inputs) {
      input.classList.add("diarias-filled", "diarias-flash");
    }
    const timer = setTimeout(() => {
      for (const input of inputs) input.classList.remove("diarias-flash");
    }, 1000);
    function clear() {
      clearTimeout(timer);
      for (const input of inputs) input.classList.remove("diarias-filled", "diarias-flash");
      row.el.removeEventListener("input", clear, true);
      highlights.delete(draw);
    }
    row.el.addEventListener("input", clear, true);
    highlights.set(draw, {
      clear,
      matches: (current, view) => current?.el === row.el && current.code === row.code &&
        view.selectedDate === snap.date && view.server === snap.server &&
        FIELD_NAMES.every((name, i) => current.inputs[name] === inputs[i] && inputs[i].value === numbers[name]),
    });
  }

  let writeQueue = Promise.resolve();

  function cancelWaiting(draw) {
    const waiting = waitingClicks.get(draw);
    if (waiting) {
      clearTimeout(waiting.timer);
      clearTimeout(waiting.paintTimer);
      waiting.paintObserver?.disconnect();
    }
    waitingClicks.delete(draw);
  }

  // Only an explicit historical click can start this one-shot wait. Never
  // transfer it to another Buscar, date, server, alias, or mounted row.
  function rememberClick(draw, row, generation) {
    const prior = waitingClicks.get(draw);
    if (prior?.generation === generation && prior.el === row.el && prior.code === row.code) return;
    cancelWaiting(draw);
    const waiting = { generation, code: row.code, el: row.el, until: Date.now() + 16_000 };
    waitingClicks.set(draw, waiting);
    waiting.timer = setTimeout(() => {
      if (waitingClicks.get(draw) !== waiting) return;
      cancelWaiting(draw);
      if (history.generation() !== generation) return;
      historicalDiagnostics.delete(draw);
      show(draw, row.code, "Carga no confirmada", "No se verificó la fila a tiempo; vuelve a pulsar Buscar.", null, generation);
    }, 16_000);
  }

  function resumeIfReady(draw, row, generation, proof, diagnostic) {
    const waiting = waitingClicks.get(draw);
    if (!waiting) return;
    if (generation !== waiting.generation || waiting.code !== row?.code || waiting.el !== row?.el ||
        (!proof && !diagnostic?.waiting)) return cancelWaiting(draw);
    const stop = () => {
      cancelWaiting(draw);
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
      if (waitingClicks.get(draw) !== waiting) return;
      const current = select(draw, central.rows());
      if (!current || current.code !== waiting.code || current.el !== waiting.el || history.generation() !== generation)
        return cancelWaiting(draw);
      if (history.snapshot() !== proof) return sync();
      cancelWaiting(draw);
      void verifyHistorical(draw, current); // rechecks the proof before and after the lookup
    });
  }

  function select(draw, allRows) {
    const rows = allRows
      ? allRows.filter((row) => draw.codes.includes(row.code))
      : draw.codes.map((code) => central.find(code)).filter(Boolean);
    return rows.length === 1 &&
      normalizeLabel(rows[0].name) === normalizeLabel(draw.name)
      ? rows[0] : null;
  }

  function show(draw, code, message, source = "", historicalProof = null, historicalGen = null) {
    const view = historicalGen ? history.view() : central.view();
    feedback.set(draw, { code, message, source, date: view.selectedDate, server: view.server,
      historicalProof, historicalGen });
    sync();
  }

  function historyRowMatches(proof, row) {
    try { history.readRow(proof, row); return true; } catch { return false; }
  }

  async function verifyHistorical(draw, row) {
    const { code, el } = row, view = history.view();
    const generation = history.generation(view), snap = history.snapshot(view);
    historicalDiagnostics.set(draw, { code, el, form: view.form, date: view.selectedDate, server: view.server });
    if (!snap || !generation) {
      // Derive the message on each render; never keep an idle prompt after a
      // real Buscar begins or after a different date/form replaces this one.
      if (generation && history.diagnostic(view)?.waiting) rememberClick(draw, row, generation);
      else cancelWaiting(draw);
      feedback.delete(draw);
      sync();
      return;
    }
    if (history.paintWait(snap, row) && !historyRowMatches(snap, row)) {
      rememberClick(draw, row, generation);
      feedback.delete(draw);
      sync();
      return;
    }
    cancelWaiting(draw);
    if (historicalPending.get(draw) === generation) return;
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
    historicalPending.set(draw, generation);
    try {
      const saved = check();
      const complete = ({ pick3, pick4 }) => /^\d{3}$/.test(pick3) && /^\d{4}$/.test(pick4);
      if (!complete(saved)) return report("Sin números guardados", "El histórico solo verifica una pareja de Picks completa");
      report("Buscando en YouTube…");
      const result = await lookup(generation.date, draw);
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
      if (historicalPending.get(draw) === generation) historicalPending.delete(draw);
      sync();
    }
  }

  async function copy(draw) {
    if (pending.has(draw)) return;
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

    pending.add(draw);
    try {
      check();
      show(draw, code, "Buscando…");
      const result = await lookup(snap.date, draw);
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
      const message = await work;
      if (message === "Copiado") highlight(draw, sameRow(), snap, numbers);
      show(draw, code, message, hint);
    } catch (error) {
      show(draw, code, error.message === "context_changed" ? "Pulsa Buscar" : "Revisa la fila");
    } finally {
      pending.delete(draw);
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
    for (const draw of VIDEO_DRAWS) {
      const row = view.active ? select(draw) : null;
      const highlightState = highlights.get(draw);
      if (highlightState && !highlightState.matches(row, view)) highlightState.clear();
      const badge = row && [...row.el.querySelectorAll('[data-slot="badge"]')]
        .find((node) => node.textContent.trim() === row.code);
      if (historicalProof && row) history.notePaint(historicalProof, row);
      resumeIfReady(draw, row, historicalGen, historicalProof, diagnostic);
      let ui = controls.get(draw);
      if (!badge?.parentElement) {
        ui?.host?.removeAttribute("data-diarias-tn-lottery");
        ui?.container.remove();
        controls.delete(draw);
        if (!view.active) feedback.delete(draw);
        continue;
      }
      if (!ui) {
        const container = doc.createElement("span");
        container.className = "diarias-react diarias-tn";
        const button = doc.createElement("button");
        button.type = "button";
        button.textContent = "Copiar";
        button.setAttribute("aria-label", "Copiar " + draw.name);
        button.title = "Prellena Pick 3 y Pick 4; no procesa";
        button.addEventListener("click", (event) => {
          if (!event.isTrusted && isTennesseePastDate(history.view().selectedDate)) return;
          void copy(draw);
        });
        const status = doc.createElement("span");
        status.setAttribute("role", "status");
        container.append(button, status);
        ui = { container, button, status, host: null };
        controls.set(draw, ui);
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
      const label = action + " " + draw.name;
      if (ui.button.getAttribute("aria-label") !== label) ui.button.setAttribute("aria-label", label);
      if (ui.button.title !== titleAction) ui.button.title = titleAction;
      const waiting = waitingClicks.has(draw);
      const loading = waiting || pending.has(draw) || (historicalGen && historicalPending.get(draw) === historicalGen);
      const canWait = historicalMode && historicalGen && diagnostic?.waiting;
      const disabled = loading || row.processed === null || (view.busy && !canWait) || view.dialog ||
        (historicalMode ? view.server !== "PRINCIPAL" : view.readOnly);
      if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
      const busy = String(loading);
      if (ui.button.getAttribute("aria-busy") !== busy) ui.button.setAttribute("aria-busy", busy);
      const last = feedback.get(draw);
      let state = last?.code === row.code && last.date === view.selectedDate && last.server === view.server &&
        (!last.historicalProof || last.historicalProof === historicalProof) &&
        (!last.historicalGen || last.historicalGen === historicalGen)
        ? last : null;
      if (state?.historicalProof && ["Coincide", "Resultados distintos"].includes(state.message)) {
        try { history.readRow(state.historicalProof, row); }
        catch { state = null; }
      }
      const watched = historicalDiagnostics.get(draw);
      const sameWatch = watched?.code === row.code && watched.el === row.el && watched.form === view.form &&
        watched.date === view.selectedDate && watched.server === view.server;
      if (watched && !sameWatch) historicalDiagnostics.delete(draw);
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
