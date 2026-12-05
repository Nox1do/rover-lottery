// ==UserScript==
// @name         Mango/Rover React
// @namespace    https://github.com/Nox1do/rover-lottery/Mango-react
// @version      0.1.13
// @description  Entrega Mango para Central React: PRINCIPAL, fecha verificada, edición segura y confirmación persistida.
// @match        https://central.roversport.net/*
// @connect      rover-lottery-api.loteriasrovers.workers.dev
// @connect      tini.algorym.cloud
// @connect      ilottery.loto.sv
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @sandbox      JavaScript
// @run-at       document-start
// @noframes
// @updateURL    https://raw.githubusercontent.com/Nox1do/rover-lottery/main/Mango-react/Mango-Rover-React.meta.js
// @downloadURL  https://raw.githubusercontent.com/Nox1do/rover-lottery/main/Mango-react/Mango-Rover-React.user.js
// @supportURL   https://github.com/Nox1do/rover-lottery/issues
// ==/UserScript==

(() => {
  // src/helpers.js
  var FIELD_NAMES = Object.freeze([
    "primera",
    "segunda",
    "tercera",
    "pick3",
    "pick4"
  ]);
  var API_BASE = "https://rover-lottery-api.loteriasrovers.workers.dev";
  var trimCode = (value) => typeof value === "string" ? value.trim() : "";
  var normalizeLabel = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  var clean = (value) => /^[-—]+$/.test(String(value ?? "").trim()) ? "" : String(value ?? "").trim().toUpperCase();
  var fields = (row) => Object.fromEntries(FIELD_NAMES.map((k) => [k, clean(row?.[k])]));
  var equalFields = (a, b, keys = FIELD_NAMES) => keys.every((k) => clean(a?.[k]) === clean(b?.[k]));
  var uid = (prefix) => `${prefix}-${crypto.randomUUID()}`;
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function parseDate(value) {
    const s = String(value ?? "").trim().toLowerCase();
    let y, m, d;
    let a;
    if (a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)) {
      [, y, m, d] = a;
    } else if (a = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)) {
      [, m, d, y] = a;
    } else if (a = /^(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|sept|oct|nov|dic)\.?\s+(\d{4})$/.exec(
      s
    )) {
      d = a[1];
      y = a[3];
      m = [
        "ene",
        "feb",
        "mar",
        "abr",
        "may",
        "jun",
        "jul",
        "ago",
        "sep",
        "oct",
        "nov",
        "dic"
      ].indexOf(a[2].slice(0, 3)) + 1;
    } else return null;
    y = Number(y);
    m = Number(m);
    d = Number(d);
    const date = new Date(Date.UTC(y, m - 1, d));
    return y >= 2e3 && y <= 2200 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
  }
  function todayInZone(now = /* @__PURE__ */ new Date()) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Santo_Domingo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(now).map((p) => [p.type, p.value])
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  function validExpected(value) {
    return value && typeof value === "object" && Object.keys(value).length > 0 && Object.entries(value).every(
      ([k, v]) => FIELD_NAMES.includes(k) && typeof v === "string" && new RegExp(
        `^[0-9X]{${k === "pick3" ? 3 : k === "pick4" ? 4 : "1,2"}}$`
      ).test(v)
    );
  }

  // src/context.js
  function createContext({ today = todayInZone, now = Date.now } = {}) {
    let epoch = 0, request = null, candidate = null, confirmed = null, retained = null, message = "Pulsa Buscar para verificar la fecha cargada.";
    function invalidate(reason) {
      epoch++;
      request = null;
      candidate = null;
      confirmed = null;
      retained = null;
      message = reason;
    }
    function begin(meta) {
      const baseline = confirmed || retained || request?.previous || candidate?.previous;
      const previous = baseline?.date === meta.date && baseline?.server === meta.server && baseline?.serverId === meta.serverId ? baseline : null;
      retained = null;
      epoch++;
      confirmed = null;
      candidate = null;
      request = { ...meta, id: epoch, previous };
      message = "Central est\xE1 cargando resultados\u2026";
      return epoch;
    }
    function finish(id, data) {
      if (!request || request.id !== id) return;
      const date = parseDate(data?.fecha), map = /* @__PURE__ */ new Map();
      if (date !== request.date || !Array.isArray(data.filas)) {
        invalidate("Respuesta de Central no corresponde a la fecha solicitada.");
        return;
      }
      const invalidRows = /* @__PURE__ */ new Map();
      for (const row of data.filas) {
        const code = trimCode(row?.abrev);
        if (!code) continue;
        if (map.has(code) || invalidRows.has(code)) {
          map.delete(code);
          invalidRows.set(code, "codigo_duplicado");
          continue;
        }
        if (![true, false, 0, 1].includes(row.procesado)) {
          invalidRows.set(code, "proc_desconocido");
          continue;
        }
        map.set(code, {
          ...fields(row),
          abrev: code,
          nombre: String(row.nombre ?? ""),
          procesado: row.procesado === true || row.procesado === 1
        });
      }
      candidate = {
        ...request,
        date,
        persisted: map,
        invalidRows,
        readyAt: now() + 100
      };
      request = null;
      message = "Respuesta recibida; verificando la tabla de Central\u2026";
    }
    function fail(id) {
      if (request?.id === id) {
        const previous = request.previous;
        invalidate("Fall\xF3 la carga de Central. Pulsa Buscar nuevamente.");
        retained = previous;
      }
    }
    function prepareSearch(view, reason = "Esperando la respuesta de Buscar.") {
      sync(view);
      const previous = confirmed || retained || request?.previous || candidate?.previous;
      invalidate(reason);
      retained = previous;
    }
    function sync(view) {
      const current = confirmed || candidate || request || retained;
      if (!view.active || view.readOnly || view.server !== "PRINCIPAL" || view.selectedDate !== today()) {
        if (current)
          invalidate(
            "Solo PRINCIPAL y fecha de hoy; requiere permiso de escritura."
          );
        return;
      }
      if (current && (current.date !== view.selectedDate || current.server !== view.server)) {
        invalidate("Cambi\xF3 la fecha o el servidor. Pulsa Buscar.");
        return;
      }
      if (confirmed && view.tableReady === false && !view.busy) {
        invalidate("La estructura de Central no es verificable. Pulsa Buscar.");
        return;
      }
      if (candidate && view.tableReady !== false && !view.busy && !view.dialog && now() >= candidate.readyAt && view.rows?.length) {
        const rows = view.rows;
        const counts = /* @__PURE__ */ new Map();
        for (const row of rows)
          counts.set(row.code, (counts.get(row.code) || 0) + 1);
        const verifiedRows = /* @__PURE__ */ new Map(), incidences = [];
        for (const row of rows) {
          const stored = candidate.persisted.get(row.code);
          let motivo = candidate.invalidRows.get(row.code) || (counts.get(row.code) !== 1 ? "codigo_duplicado" : !stored ? "codigo_no_encontrado" : stored.procesado !== row.processed ? "proc_distinto" : null);
          const old = candidate.previous?.verifiedRows.get(row.code);
          const previousKeys = old?.keys || [];
          const knownDirty = row.dirty && old && equalFields(old.fields, stored, previousKeys);
          const different = FIELD_NAMES.filter(
            (key) => !equalFields(stored, row.fields, [key])
          );
          if (!motivo && different.length && !knownDirty)
            motivo = "campos_distintos";
          if (motivo)
            incidences.push({ codigo: row.code, motivo, campos: different });
          else
            verifiedRows.set(row.code, {
              epoch,
              date: candidate.date,
              server: candidate.server,
              serverId: candidate.serverId,
              keys: different.length ? [...previousKeys] : [...FIELD_NAMES],
              fields: fields(stored),
              procesado: stored.procesado
            });
        }
        confirmed = {
          epoch,
          date: candidate.date,
          server: candidate.server,
          serverId: candidate.serverId,
          persisted: candidate.persisted,
          invalidRows: candidate.invalidRows,
          verifiedRows,
          previousVerified: candidate.previous?.verifiedRows || /* @__PURE__ */ new Map(),
          incidences,
          incidenceTotal: incidences.length
        };
        candidate = null;
        message = "Fecha y servidor verificados; comprobaci\xF3n por loter\xEDa.";
      }
    }
    function snapshot(view) {
      sync(view);
      if (!confirmed || view.busy || view.dialog) return null;
      return confirmed;
    }
    function assert(snap, view) {
      const cur = snapshot(view);
      if (!snap || !cur || cur.epoch !== snap.epoch || cur.date !== snap.date || cur.server !== snap.server)
        throw new Error("context_changed");
      return cur;
    }
    function recordProof(code, proof, snap) {
      if (!confirmed || snap !== confirmed || proof?.epoch !== epoch || proof.date !== snap.date || proof.server !== snap.server || proof.serverId !== snap.serverId)
        throw Error("context_changed");
      const stored = snap.persisted.get(code);
      if (!stored || snap.invalidRows.has(code) || !proof.keys?.length || proof.keys.some((key) => !FIELD_NAMES.includes(key)) || proof.procesado !== stored.procesado || !equalFields(proof.fields, stored, proof.keys))
        throw Error("invalid_row_proof");
      const old = snap.verifiedRows.get(code);
      snap.verifiedRows.set(code, {
        ...proof,
        fields: fields(stored),
        keys: [.../* @__PURE__ */ new Set([...old?.keys || [], ...proof.keys])]
      });
    }
    return {
      begin,
      prepareSearch,
      finish,
      fail,
      sync,
      snapshot,
      assert,
      invalidate,
      recordProof,
      get message() {
        return message;
      },
      get epoch() {
        return epoch;
      }
    };
  }

  // src/dependencies.js
  var copies = {
    "1ra": "primera",
    "2da": "segunda",
    "3ra": "tercera",
    p3: "pick3",
    p4: "pick4"
  };
  function projectRule(rule, source) {
    const projected = {};
    for (const key of FIELD_NAMES) {
      const token2 = rule[key] ?? "";
      if (token2 === "") continue;
      if (token2 === "X") {
        projected[key] = "X";
        continue;
      }
      if (Object.hasOwn(copies, token2)) {
        projected[key] = clean(source[copies[token2]]);
        continue;
      }
      if (typeof token2 !== "string") return null;
      const match = /^p([34]):([1-4])-([1-4])$/.exec(token2);
      if (!match) return null;
      const size = Number(match[1]), start = Number(match[2]), end = Number(match[3]);
      if (start > end || end > size) return null;
      const value = clean(source[size === 3 ? "pick3" : "pick4"]);
      projected[key] = value.length === size && /^\d+$/.test(value) ? value.slice(start - 1, end) : "";
    }
    return projected;
  }

  // src/row-context.js
  function checkRow({
    snap,
    code,
    keys,
    visible,
    previousProof,
    localEvidence,
    purpose
  }) {
    const fail = (motivo, campos = []) => ({
      ok: false,
      motivo,
      codigo: code,
      campos,
      proposito: purpose
    });
    if (snap.invalidRows?.has(code)) return fail(snap.invalidRows.get(code));
    const stored = snap.persisted.get(code);
    if (!stored) return fail("fila_no_verificada");
    if (!visible || visible.code !== code) return fail("fila_no_visible");
    if (typeof visible.processed !== "boolean" || stored.procesado !== visible.processed)
      return fail("proc_distinto");
    if (!keys.length || keys.some((key) => !FIELD_NAMES.includes(key)))
      return fail("sin_campos_administrados");
    if (localEvidence === "manual" && ["fill", "dependency"].includes(purpose))
      return fail("edicion_local");
    const different = keys.filter(
      (key) => !equalFields(stored, visible.fields, [key])
    );
    const knownLocal = localEvidence && previousProof && previousProof.date === snap.date && previousProof.server === snap.server && previousProof.serverId === snap.serverId && different.every((key) => previousProof.keys.includes(key)) && equalFields(previousProof.fields, stored, different);
    if (different.length && !knownLocal)
      return fail("campos_distintos", different);
    return {
      ok: true,
      stored,
      visible,
      proof: {
        epoch: snap.epoch,
        date: snap.date,
        server: snap.server,
        serverId: snap.serverId,
        keys: [...keys],
        fields: fields(stored),
        procesado: stored.procesado
      }
    };
  }

  // src/polling.js
  function nextDelay(rows, nearDraw = false) {
    return nearDraw || rows.some(
      (r) => r.proc_state !== "processed" && (r.components || []).some(
        (c) => ["awaiting_result", "ready"].includes(c.state)
      )
    ) ? 5e3 : 12e4;
  }
  var clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Santo_Domingo",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  function isNearDraw(value, now = Date.now()) {
    const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(
      String(value ?? "").trim()
    );
    if (!match) return false;
    let hour = Number(match[1]);
    const minute = Number(match[2]), second = Number(match[3] || 0), ampm = match[4]?.toUpperCase();
    if (minute > 59 || second > 59 || (ampm ? hour < 1 || hour > 12 : hour > 23))
      return false;
    if (ampm) hour = hour % 12 + (ampm === "PM" ? 12 : 0);
    const parts = Object.fromEntries(
      clock.formatToParts(new Date(now)).map((p) => [p.type, p.value])
    );
    const elapsed = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second) - (hour * 3600 + minute * 60 + second);
    return elapsed >= -180 && elapsed <= 300;
  }

  // src/central.js
  var HEADERS = {
    primera: "1ERA",
    segunda: "2DA",
    tercera: "3RA",
    pick3: "PICK 3",
    pick4: "PICK 4"
  };
  var label = (el) => normalizeLabel(el?.textContent);
  function createCentralAdapter(doc, win, onChange = () => {
  }) {
    const context = createContext();
    let cache2 = null, activity = 0, lastRefresh = Date.now(), publishedBusy = 0, suspendedEpoch = null;
    const suspended = /* @__PURE__ */ new Set();
    function rowSuspended(code, snap) {
      if (suspendedEpoch !== snap.epoch) {
        suspended.clear();
        suspendedEpoch = snap.epoch;
      }
      return suspended.has(code);
    }
    const ownEvents = /* @__PURE__ */ new WeakSet(), sessionWrites = /* @__PURE__ */ new Map(), dependentWrites = /* @__PURE__ */ new Map(), touched = /* @__PURE__ */ new Set(), nativeRequests = /* @__PURE__ */ new Map(), rulesByServer = /* @__PURE__ */ new Map(), revisionByDate = /* @__PURE__ */ new Map();
    const touchKey = (code, view2) => `${view2.server}|${view2.selectedDate}|${code}`;
    function active() {
      const q = new URLSearchParams(win.location.search);
      return win.location.pathname.replace(/\/$/, "") === "/loteria/resultados/ver" && !["horarios", "dependientes"].includes(q.get("vista")) && q.get("horarios") !== "1";
    }
    function table() {
      if (cache2?.el.isConnected) return cache2;
      const matches = [...doc.querySelectorAll("#root table")].filter((t) => !t.closest('[role="dialog"]')).map((el) => ({
        el,
        headers: [...el.querySelectorAll("thead th")].map(label)
      })).filter(
        (t) => ["LOTERIA", "PROC", ...Object.values(HEADERS)].every(
          (h) => t.headers.filter((x) => x === h).length === 1
        )
      );
      if (matches.length !== 1) return null;
      cache2 = { ...matches[0], index: null };
      return cache2;
    }
    function indexedRows() {
      const t = table();
      if (!t) return [];
      if (!t.index)
        t.index = [...t.el.querySelectorAll("tbody tr")].map((el) => {
          const first = el.cells[t.headers.indexOf("LOTERIA")];
          const code = trimCode(
            first?.querySelector('[data-slot="badge"]')?.textContent
          );
          const name = first?.querySelector(".font-medium")?.textContent.trim();
          const inputs = Object.fromEntries(
            Object.entries(HEADERS).map(([k, h]) => [
              k,
              el.cells[t.headers.indexOf(h)]?.querySelector("input")
            ])
          );
          return {
            el,
            code,
            name,
            lotteryCell: first,
            inputs,
            procCell: el.cells[t.headers.indexOf("PROC")]
          };
        }).filter(
          (r) => r.code && r.name && Object.values(r.inputs).every(Boolean)
        );
      return t.index;
    }
    function readRow(r) {
      return {
        ...r,
        fields: fields(
          Object.fromEntries(FIELD_NAMES.map((k) => [k, r.inputs[k].value]))
        ),
        processed: r.procCell?.querySelector(
          ".lucide-circle-check, .lucide-check-circle-2, .lucide-circle-check-big, .lucide-circle-check-2"
        ) ? true : r.procCell?.querySelector(".lucide-circle-x") ? false : null
      };
    }
    function rows() {
      return indexedRows().map(readRow);
    }
    function view() {
      const forms = [...doc.querySelectorAll("#root form")].filter(
        (f) => !f.closest('[role="dialog"]')
      );
      const matches = forms.map((form2) => ({
        form: form2,
        search: [...form2.querySelectorAll('button[type="submit"]')].find(
          (b) => label(b) === "BUSCAR"
        )
      })).filter((x) => x.search);
      const { form, search } = matches.length === 1 ? matches[0] : {};
      const picker = form?.querySelector('button[aria-haspopup="dialog"]');
      const serverButton = doc.querySelector(
        'button[title="Servidor cuyos datos se est\xE1n viendo"]'
      );
      const server = label(serverButton?.querySelector(".truncate"));
      let currentRows;
      const current = {
        active: active(),
        selectedDate: parseDate(picker?.textContent),
        server,
        busy: !!search?.disabled || publishedBusy > 0,
        dialog: !!doc.querySelector(
          '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"])'
        ),
        readOnly: !!doc.querySelector(
          '[title="Las acciones que modifican datos est\xE1n bloqueadas"]'
        ),
        form,
        search,
        tableReady: !!table() && !!form && !!serverButton,
        rowCount: indexedRows().length,
        // Only a candidate response or a consumer needing values reads all rows.
        get rows() {
          return currentRows ??= rows().map((r) => ({
            ...r,
            dirty: touched.has(touchKey(r.code, current)) || sessionWrites.has(touchKey(r.code, current)) || dependentWrites.has(touchKey(r.code, current))
          }));
        }
      };
      return current;
    }
    function snapshot() {
      return context.snapshot(view());
    }
    function assert(snap) {
      return context.assert(snap, view());
    }
    function onNative(event) {
      const v = view();
      if (event.type === "start") {
        nativeRequests.set(event.id, {
          server: v.server,
          date: parseDate(event.date),
          serverId: event.serverId
        });
        if (event.kind === "main") {
          if (!v.active || parseDate(event.date) !== v.selectedDate) {
            context.invalidate("Consulta sin contexto verificable.");
            return;
          }
          const id = context.begin({
            date: parseDate(event.date),
            server: v.server,
            serverId: event.serverId
          });
          nativeRequests.get(event.id).contextId = id;
        } else if (event.kind === "publishing") {
          publishedBusy++;
          context.invalidate("Publicaci\xF3n en curso; esperando nueva carga.");
        }
        return;
      }
      const req = nativeRequests.get(event.id);
      nativeRequests.delete(event.id);
      if (!req) return;
      if (event.kind === "publishing") {
        publishedBusy = Math.max(0, publishedBusy - 1);
        return;
      }
      if (event.kind === "main") {
        if (event.type === "success" && req.server === v.server && v.active)
          context.finish(req.contextId, event.data);
        else context.fail(req.contextId);
        setTimeout(() => {
          context.sync(view());
          onChange();
        }, 120);
      }
      const serverKey = `${req.server}|${req.serverId}`;
      if (event.kind === "rules")
        rulesByServer.set(
          serverKey,
          event.type === "success" && Array.isArray(event.data?.reglas) ? event.data.reglas : null
        );
      if (event.kind === "revision")
        revisionByDate.set(
          `${serverKey}|${req.date}`,
          event.type === "success" && Array.isArray(event.data?.revisiones) ? event.data.revisiones : null
        );
      onChange();
    }
    function find(code) {
      const r = indexedRows().filter((r2) => r2.code === code);
      return r.length === 1 ? readRow(r[0]) : null;
    }
    function rowBlock(code, keys, snap, purpose = "fill") {
      assert(snap);
      if (rowSuspended(code, snap))
        return { motivo: "llenado_suspendido", codigo: code, proposito: purpose };
      const row = find(code), v = view(), key = touchKey(code, v);
      const own = sessionWrites.get(key), dependent = dependentWrites.get(key);
      const rules = rulesByServer.get(`${snap.server}|${snap.serverId}`) || [];
      const ownSource = own && equalFields(own.fields, row?.fields) && sameBaseline(own.baseline, snap.persisted.get(code));
      const ownDependent = dependent && equalFields(dependent.fields, row?.fields) && sameBaseline(dependent.baseline, snap.persisted.get(code)) && ruleSignature(
        dependentGroups(dependent.principal, rules).get(code) || []
      ) === dependent.signature;
      const localEvidence = touched.has(key) ? "manual" : ownSource || ownDependent ? "own" : null;
      const result = checkRow({
        snap,
        code,
        keys,
        visible: row,
        purpose,
        localEvidence,
        previousProof: snap.verifiedRows.get(code) || snap.previousVerified.get(code)
      });
      if (!result.ok)
        return {
          motivo: result.motivo,
          codigo: code,
          campos: result.campos,
          proposito: result.proposito
        };
      context.recordProof(code, result.proof, snap);
      return null;
    }
    function locked(row) {
      return !row || row.processed !== false || Object.values(row.inputs).some((x) => x.disabled || x.readOnly) || ![...row.el.querySelectorAll("button")].some(
        (b) => (b.title === "Procesar" || label(b) === "PROCESAR") && !b.disabled
      );
    }
    function hasConflict(code, snap) {
      const data = revisionByDate.get(
        `${snap.server}|${snap.serverId}|${snap.date}`
      );
      return !data || data.some((r) => trimCode(r.loteria) === code && r.estado === "conflicto");
    }
    function canFill(code, expected, snap) {
      return !fillBlock(code, expected, snap);
    }
    function dependentGroups(code, rules) {
      const groups = /* @__PURE__ */ new Map();
      for (const rule of rules.filter(
        (r) => r.activo && trimCode(r.principal) === code
      )) {
        const dependent = trimCode(rule.dependiente);
        if (!groups.has(dependent)) groups.set(dependent, []);
        groups.get(dependent).push(rule);
      }
      return groups;
    }
    const ruleSignature = (rules) => JSON.stringify(rules.map((rule) => FIELD_NAMES.map((k) => rule[k] ?? "")));
    const baseline = (stored) => ({
      ...fields(stored),
      procesado: stored?.procesado
    });
    const sameBaseline = (a, b) => !!a && !!b && a.procesado === b.procesado && equalFields(a, b);
    function isOwnDependent(code, row, dependent, rules, snap, v) {
      const own = dependentWrites.get(touchKey(dependent.code, v));
      return own?.principal === code && own.serverId === snap.serverId && own.signature === ruleSignature(rules) && equalFields(own.sourceFields, row.fields) && equalFields(own.fields, dependent.fields) && sameBaseline(own.sourceBaseline, snap.persisted.get(code)) && sameBaseline(own.baseline, snap.persisted.get(dependent.code));
    }
    function fillBlock(code, expected, snap) {
      assert(snap);
      if (!validExpected(expected)) return { motivo: "campos_invalidos" };
      const v = view(), row = find(code), serverKey = `${snap.server}|${snap.serverId}`, rules = rulesByServer.get(serverKey);
      if (rowSuspended(code, snap)) return { motivo: "llenado_suspendido" };
      if (locked(row)) return { motivo: "fila_bloqueada" };
      if (row.dirty || touched.has(touchKey(code, v)))
        return { motivo: "edicion_local" };
      if (!rules) return { motivo: "reglas_no_disponibles" };
      if (!revisionByDate.has(`${serverKey}|${snap.date}`) || !revisionByDate.get(`${serverKey}|${snap.date}`))
        return { motivo: "revision_no_disponible" };
      if (hasConflict(code, snap)) return { motivo: "conflicto_nativo" };
      if (Object.entries(expected).some(
        ([k, value]) => row.fields[k] && row.fields[k] !== value
      ))
        return { motivo: "valores_existentes_distintos" };
      const affected = { ...expected };
      if (expected.pick3) affected.primera = expected.pick3.slice(-2);
      if (expected.pick4) {
        affected.segunda = expected.pick4.slice(0, 2);
        affected.tercera = expected.pick4.slice(2);
      }
      const sourceKeys = new Set(Object.keys(affected));
      const groups = dependentGroups(code, rules);
      for (const group of groups.values())
        for (const rule of group) {
          if (projectRule(rule, row.fields) === null)
            return { motivo: "regla_dependiente_desconocida" };
          for (const token2 of FIELD_NAMES.map((key) => rule[key])) {
            const read = {
              "1ra": "primera",
              "2da": "segunda",
              "3ra": "tercera",
              p3: "pick3",
              p4: "pick4"
            }[token2];
            if (read) sourceKeys.add(read);
            else if (typeof token2 === "string" && /^p[34]:/.test(token2))
              sourceKeys.add(token2[1] === "3" ? "pick3" : "pick4");
          }
        }
      const block = rowBlock(code, [...sourceKeys], snap, "fill");
      if (block) return block;
      if (Object.entries(affected).some(
        ([k, value]) => row.fields[k] && row.fields[k] !== value
      ))
        return { motivo: "premios_derivados_distintos" };
      for (const [dependentCode, group] of dependentGroups(code, rules)) {
        if (!dependentCode) return { motivo: "regla_dependiente_invalida" };
        if (!snap.persisted.has(dependentCode)) {
          if (find(dependentCode) || snap.invalidRows.has(dependentCode))
            return {
              motivo: "dependiente_no_verificada",
              dependiente: dependentCode
            };
          continue;
        }
        const dependent = find(dependentCode);
        if (locked(dependent))
          return { motivo: "dependiente_bloqueada", dependiente: dependentCode };
        if (touched.has(touchKey(dependentCode, v)))
          return { motivo: "dependiente_editada", dependiente: dependentCode };
        const keys = [
          ...new Set(
            group.flatMap(
              (rule) => Object.keys(projectRule(rule, row.fields) || {})
            )
          )
        ];
        if (keys.length) {
          const block2 = rowBlock(dependentCode, keys, snap, "dependency");
          if (block2) return { ...block2, dependiente: dependentCode };
        }
        if (Object.values(dependent.fields).some(Boolean) && !isOwnDependent(code, row, dependent, group, snap, v))
          return {
            motivo: "dependiente_con_valores",
            dependiente: dependentCode
          };
        if (Object.values(dependent.fields).some(Boolean) && hasConflict(dependentCode, snap))
          return { motivo: "conflicto_dependiente", dependiente: dependentCode };
      }
      return null;
    }
    const effectSignature = (code, rules) => JSON.stringify(
      [...dependentGroups(code, rules)].map(([dependent, group]) => [
        dependent,
        ruleSignature(group)
      ])
    );
    function effectBlock(receipt, snap) {
      const v = view(), rules = rulesByServer.get(`${snap.server}|${snap.serverId}`);
      if (!rules || effectSignature(receipt.code, rules) !== receipt.signature)
        return { motivo: "reglas_cambiaron", proposito: "dependency" };
      const source = find(receipt.code);
      if (locked(source) || touched.has(touchKey(receipt.code, v)) || hasConflict(receipt.code, snap) || !equalFields(source.fields, receipt.fields))
        return { motivo: "fuente_cambio", proposito: "fill" };
      for (const effect of receipt.effects) {
        const dependent = find(effect.code);
        if (rowSuspended(effect.code, snap) || locked(dependent) || touched.has(touchKey(effect.code, v)) || hasConflict(effect.code, snap) || !equalFields(dependent.fields, effect.fields))
          return {
            motivo: "efectos_nativos_distintos",
            dependiente: effect.code,
            proposito: "dependency"
          };
      }
      return null;
    }
    function suspendScope(code, effects, snap) {
      rowSuspended(code, snap);
      suspended.add(code);
      for (const effect of effects) suspended.add(effect.code);
    }
    function presentationBlock(code, expected, snap) {
      assert(snap);
      const receipt = sessionWrites.get(touchKey(code, view()));
      if (!receipt || !equalFields(receipt.expected, expected, Object.keys(expected)))
        return { motivo: "sin_prueba_de_llenado", proposito: "presented" };
      const block = effectBlock(receipt, snap);
      if (block) suspendScope(code, receipt.effects, snap);
      return block;
    }
    function settleNativeQueue() {
      return new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
          channel.port1.close();
          channel.port2.close();
          resolve();
        };
        channel.port2.postMessage(null);
      });
    }
    async function fill(code, expected, snap, guard = () => {
    }) {
      if (!canFill(code, expected, snap)) return false;
      const v = view(), userActivity = activity, focus = doc.activeElement;
      const stepFields = { ...find(code).fields };
      const sourceFields = { ...stepFields, ...expected };
      if (expected.pick3) sourceFields.primera = expected.pick3.slice(-2);
      if (expected.pick4) {
        sourceFields.segunda = expected.pick4.slice(0, 2);
        sourceFields.tercera = expected.pick4.slice(2);
      }
      const dependentPlan = [];
      const rules = rulesByServer.get(`${snap.server}|${snap.serverId}`);
      for (const [dependentCode, group] of dependentGroups(code, rules)) {
        const dependent = find(dependentCode);
        if (!dependent || !snap.persisted.has(dependentCode)) continue;
        const projections = group.map((rule) => projectRule(rule, sourceFields));
        if (projections.some((projection) => projection === null)) continue;
        dependentPlan.push({
          code: dependentCode,
          principal: code,
          date: snap.date,
          serverId: snap.serverId,
          signature: ruleSignature(group),
          sourceFields,
          sourceBaseline: baseline(snap.persisted.get(code)),
          baseline: baseline(snap.persisted.get(dependentCode)),
          fields: Object.assign({ ...dependent.fields }, ...projections),
          initialFields: { ...dependent.fields },
          rules: group
        });
      }
      const signature = effectSignature(code, rules);
      let hasWritten = false;
      const receiptFor = (currentFields) => ({
        code,
        signature,
        fields: { ...currentFields },
        effects: dependentPlan.map((plan) => ({
          code: plan.code,
          fields: Object.assign(
            { ...plan.initialFields },
            ...hasWritten ? plan.rules.map((rule) => projectRule(rule, currentFields)) : []
          )
        }))
      });
      const scrolling = [...doc.querySelectorAll("#root div")].filter((x2) => x2.scrollTop || x2.scrollLeft).map((el) => ({ el, top: el.scrollTop, left: el.scrollLeft }));
      const x = win.scrollX, y = win.scrollY;
      const keys = Object.keys(expected).filter(
        (k) => !(k === "primera" && expected.pick3) && !(["segunda", "tercera"].includes(k) && expected.pick4)
      );
      let ok = true, completed = false, settled = false;
      try {
        for (const key of keys) {
          assert(snap);
          guard();
          const row = find(code);
          if (locked(row) || effectBlock(receiptFor(stepFields), snap) || activity !== userActivity || touched.has(touchKey(code, v))) {
            ok = false;
            break;
          }
          const input = row.inputs[key];
          if (clean(input.value) === expected[key]) continue;
          if (clean(input.value) !== "") {
            ok = false;
            break;
          }
          const setter = Object.getOwnPropertyDescriptor(
            win.HTMLInputElement.prototype,
            "value"
          ).set;
          setter.call(input, expected[key]);
          const event = new win.Event("input", { bubbles: true });
          ownEvents.add(event);
          input.dispatchEvent(event);
          hasWritten = true;
          stepFields[key] = expected[key];
          if (key === "pick3") stepFields.primera = expected[key].slice(-2);
          if (key === "pick4") {
            stepFields.segunda = expected[key].slice(0, 2);
            stepFields.tercera = expected[key].slice(2);
          }
          await Promise.resolve();
          if (dependentPlan.length && key !== keys.at(-1))
            await settleNativeQueue();
          assert(snap);
          guard();
          if (effectBlock(receiptFor(stepFields), snap) || clean(find(code)?.inputs[key]?.value) !== expected[key]) {
            ok = false;
            break;
          }
        }
        await sleep(35);
        settled = true;
        assert(snap);
        guard();
        const latest = find(code);
        ok = ok && !!latest && equalFields(latest.fields, expected, Object.keys(expected)) && !effectBlock(receiptFor(stepFields), snap) && activity === userActivity && !touched.has(touchKey(code, v));
        completed = ok;
      } finally {
        if (!completed) {
          suspendScope(code, dependentPlan, snap);
        }
        if (!settled) await sleep(0);
        if (activity === userActivity) {
          if (focus?.isConnected && doc.activeElement !== focus)
            focus.focus({ preventScroll: true });
          for (const s of scrolling)
            if (s.el.isConnected) {
              s.el.scrollTop = s.top;
              s.el.scrollLeft = s.left;
            }
          win.scrollTo(x, y);
        }
      }
      if (ok) {
        sessionWrites.set(touchKey(code, v), {
          ...receiptFor(sourceFields),
          expected: { ...expected },
          baseline: baseline(snap.persisted.get(code))
        });
        for (const [key, own] of dependentWrites)
          if (own.date !== snap.date || own.serverId !== snap.serverId)
            dependentWrites.delete(key);
        for (const plan of dependentPlan) {
          const key = touchKey(plan.code, v), dependent = find(plan.code);
          dependentWrites.delete(key);
          if (!locked(dependent) && !touched.has(key) && !hasConflict(plan.code, snap) && equalFields(find(code).fields, sourceFields) && equalFields(dependent.fields, plan.fields))
            dependentWrites.set(key, plan);
        }
      }
      return ok;
    }
    function hasImminentDraw(snap) {
      assert(snap);
      const t = table(), column = t?.headers.indexOf("HORA"), now = Date.now();
      if (column == null || column < 0) return false;
      return indexedRows().some(
        (row) => row.procCell?.querySelector(".lucide-circle-x") && isNearDraw(row.el.cells[column]?.textContent, now)
      );
    }
    function refreshIfSafe(snap) {
      assert(snap);
      if (Date.now() - lastRefresh < 12e4) return false;
      const v = view();
      const prefix = `${snap.server}|${snap.date}|`;
      const published = (code) => {
        const row = find(code), stored = snap.persisted.get(code);
        return stored?.procesado === true && row?.processed === true && equalFields(row.fields, stored);
      };
      if (v.dialog || v.busy || [...touched].some(
        (key) => key.startsWith(prefix) && !published(key.slice(prefix.length))
      ) || [...sessionWrites, ...dependentWrites].some(
        ([key, write]) => key.startsWith(prefix) && !published(write.code)
      ) || v.rows.some(
        (r) => r.dirty && !published(r.code) || !equalFields(r.fields, snap.persisted.get(r.code))
      ))
        return false;
      lastRefresh = Date.now();
      v.form?.requestSubmit(v.search);
      return true;
    }
    doc.addEventListener(
      "input",
      (event) => {
        const row = indexedRows().find(
          (r) => Object.values(r.inputs).includes(event.target)
        );
        if (row && !ownEvents.has(event)) {
          const v = view();
          touched.add(touchKey(row.code, v));
          for (const [key, own] of dependentWrites) {
            if (own.date !== v.selectedDate) continue;
            const rules = rulesByServer.get(`${v.server}|${own.serverId}`) || [];
            if (own.principal === row.code || own.code === row.code || rules.some(
              (rule) => rule.activo && trimCode(rule.principal) === row.code && trimCode(rule.dependiente) === own.code
            )) {
              dependentWrites.delete(key);
              touched.add(key);
            }
          }
          activity++;
          onChange();
        }
      },
      true
    );
    for (const type of ["pointerdown", "keydown"])
      doc.addEventListener(type, () => activity++, true);
    doc.addEventListener(
      "submit",
      (e) => {
        if (e.target === view().form) context.prepareSearch(view());
      },
      true
    );
    function watch() {
      const observer = new win.MutationObserver((records) => {
        if (records.some((r) => r.type === "childList")) cache2 = null;
        context.sync(view());
        onChange();
      });
      observer.observe(doc.getElementById("root") || doc.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["disabled", "title"]
      });
    }
    if (doc.body) watch();
    else doc.addEventListener("DOMContentLoaded", watch, { once: true });
    win.addEventListener("popstate", () => context.sync(view()));
    return {
      onNative,
      snapshot,
      assert,
      rows,
      find,
      fill,
      canFill,
      fillBlock,
      rowBlock,
      presentationBlock,
      hasConflict,
      refreshIfSafe,
      hasImminentDraw,
      view,
      isDirty: (code) => touched.has(touchKey(code, view())),
      get message() {
        return context.message;
      },
      // Suspend effects without losing the verified baseline for unsaved edits.
      // A fresh matching native response is still required before resuming.
      invalidate: (reason) => context.prepareSearch(view(), reason)
    };
  }

  // src/native.js
  var BASE = "/api/loteria/resultadosLoteria2";
  function installNativeObserver(page, exportToPage, notify) {
    const original = page.fetch;
    let sequence = 0;
    if (typeof original !== "function") return false;
    const report = (event) => {
      try {
        notify(event);
      } catch {
      }
    };
    function observe(input, options) {
      let meta;
      try {
        const url = new URL(
          typeof input === "string" ? input : input.url,
          page.location.href
        );
        const origin = new URL(page.location.href).origin;
        const kind = url.pathname === BASE ? "main" : url.pathname === BASE + "/dependientes" ? "rules" : url.pathname === BASE + "/revision" ? "revision" : url.pathname === BASE + "/procesar" ? "publishing" : null;
        if (url.origin === origin && kind) {
          const method = String(
            options?.method || input?.method || "GET"
          ).toUpperCase();
          const body = typeof options?.body === "string" ? JSON.parse(options.body) : null;
          const headers = new Headers(options?.headers || input?.headers || {});
          meta = {
            id: ++sequence,
            kind,
            date: body?.fecha || url.searchParams.get("fecha"),
            serverId: headers.get("X-Servidor") || "",
            method
          };
          report({ type: "start", ...meta });
        }
      } catch {
      }
      let result;
      try {
        result = Reflect.apply(original, this, arguments);
      } catch (error) {
        if (meta) report({ type: "failure", ...meta });
        throw error;
      }
      if (meta) {
        try {
          result.then(
            exportToPage((response) => {
              try {
                if (!response.ok) throw new Error("native_http_error");
                if (meta.kind === "publishing") {
                  report({ type: "success", ...meta });
                  return;
                }
                const clone = response.clone();
                void (async () => {
                  try {
                    const text = await clone.text();
                    if (text.length > 4e6)
                      throw new Error("native_payload_too_large");
                    const data = JSON.parse(text);
                    report({ type: "success", ...meta, data });
                  } catch {
                    report({ type: "failure", ...meta });
                  }
                })();
              } catch {
                report({ type: "failure", ...meta });
              }
            }, page),
            exportToPage(() => report({ type: "failure", ...meta }), page)
          );
        } catch {
          report({ type: "failure", ...meta });
        }
      }
      return result;
    }
    try {
      page.fetch = exportToPage(observe, page);
      return page.fetch !== original;
    } catch {
      return false;
    }
  }

  // src/api.js
  function createApi({
    getToken,
    request,
    onUnauthorized = () => {
    },
    monotonicNow = () => performance.now()
  }) {
    const reservationClocks = /* @__PURE__ */ new WeakMap();
    async function json(path, { auth: auth2 = false, body, method = body === void 0 ? "GET" : "POST" } = {}) {
      if (!path.startsWith("/v1/mango/")) throw Error("unsupported_api_path");
      const token2 = auth2 ? getToken() : "";
      if (auth2 && !token2) throw Error("token_missing");
      const started = monotonicNow();
      const response = await new Promise((resolve, reject) => {
        request({
          method,
          url: API_BASE + path,
          headers: {
            Accept: "application/json",
            ...body !== void 0 ? { "Content-Type": "application/json" } : {},
            ...auth2 ? { Authorization: `Bearer ${token2}` } : {}
          },
          ...body === void 0 ? {} : { data: JSON.stringify(body) },
          timeout: 15e3,
          onload: resolve,
          onerror: () => reject(Error("network_error")),
          ontimeout: () => reject(Error("network_timeout")),
          onabort: () => reject(Error("request_aborted"))
        });
      });
      if (auth2 && token2 !== getToken()) throw Error("token_changed");
      if (response.status === 401) onUnauthorized();
      let data;
      try {
        data = JSON.parse(response.responseText);
      } catch {
        throw Error("invalid_json_response");
      }
      if (response.status < 200 || response.status >= 300) {
        const error = Error(String(data?.error || `http_${response.status}`));
        error.status = response.status;
        throw error;
      }
      if (data?.ok === false) throw Error(String(data.error || "api_rejected"));
      if (path === "/v1/mango/rows/reconcile" && data?.should_paint === true) {
        const headers = String(response.responseHeaders || "");
        const dates = [...headers.matchAll(/^date:[ \t]*([^\r\n]+)/gim)];
        const ages = [...headers.matchAll(/^age:[ \t]*([^\r\n]+)/gim)];
        const serverDate = dates.length === 1 ? Date.parse(dates[0][1]) : NaN;
        if (Number.isFinite(serverDate) && ages.every((a) => a[1].trim() === "0")) {
          reservationClocks.set(data, { serverDate, started });
        }
      }
      return data;
    }
    return {
      get: (path, auth2 = false) => json(path, { auth: auth2 }),
      post: (path, body) => json(path, { auth: true, body }),
      reservationNow(response) {
        const clock2 = reservationClocks.get(response);
        return clock2 ? clock2.serverDate + 1e3 + monotonicNow() - clock2.started : NaN;
      }
    };
  }

  // src/visuals.js
  var FILL_HIGHLIGHT_MS = 2e3;
  function createVisuals(central2) {
    const timers = /* @__PURE__ */ new Map(), tracked = /* @__PURE__ */ new Set(), greens = /* @__PURE__ */ new Map(), owners = /* @__PURE__ */ new WeakMap();
    let scope = null;
    const key = (code, name) => JSON.stringify([code, name]);
    function remove(input) {
      clearTimeout(timers.get(input));
      timers.delete(input);
      tracked.delete(input);
      owners.delete(input);
      input.removeAttribute("data-mango-react-visual");
    }
    function dropGreen(id, receipt) {
      clearTimeout(receipt.timer);
      greens.delete(id);
      if (receipt.node && owners.get(receipt.node) === receipt)
        remove(receipt.node);
    }
    function mountGreen(id, receipt, row) {
      const input = row?.inputs[receipt.name];
      if (receipt.node !== input) {
        if (receipt.node && owners.get(receipt.node) === receipt)
          remove(receipt.node);
        receipt.node = null;
      }
      if (Date.now() >= receipt.until) {
        dropGreen(id, receipt);
        return;
      }
      if (!row || !input || input.isConnected === false) return;
      if (row.processed !== false || central2.isDirty?.(receipt.code) || input.value !== receipt.value) {
        dropGreen(id, receipt);
        return;
      }
      receipt.node = input;
      owners.set(input, receipt);
      tracked.add(input);
      if (input.dataset.mangoReactVisual !== "green")
        input.setAttribute("data-mango-react-visual", "green");
    }
    function clear(code, state) {
      if (!state || state === "green") {
        for (const [id, receipt] of greens)
          if (receipt.code === code) dropGreen(id, receipt);
      }
      const row = central2.find(code);
      if (!row) return;
      for (const input of Object.values(row.inputs))
        if (!state || input.dataset.mangoReactVisual === state) remove(input);
    }
    function paint(code, names, state, duration = 0) {
      const row = central2.find(code);
      if (!row) return;
      for (const name of names) {
        const input = row.inputs[name];
        if (!input) continue;
        if (state === "blue" && input.dataset.mangoReactVisual === "green")
          continue;
        if (state === "green") {
          const id = key(code, name), old = greens.get(id);
          if (old) dropGreen(id, old);
          const receipt = {
            code,
            name,
            value: input.value,
            until: duration ? Date.now() + duration : Infinity,
            node: null,
            timer: null
          };
          greens.set(id, receipt);
          if (duration)
            receipt.timer = setTimeout(() => {
              if (greens.get(id) === receipt) dropGreen(id, receipt);
            }, duration);
          mountGreen(id, receipt, row);
        } else {
          clearTimeout(timers.get(input));
          tracked.add(input);
          input.setAttribute("data-mango-react-visual", state);
          if (duration)
            timers.set(
              input,
              setTimeout(() => remove(input), duration)
            );
        }
      }
    }
    function syncBlue(plans) {
      for (const input of tracked) if (input.isConnected === false) remove(input);
      for (const [id, receipt] of greens)
        mountGreen(id, receipt, central2.find(receipt.code));
      const waiting = /* @__PURE__ */ new Set();
      for (const { code, names } of plans) {
        const row = central2.find(code);
        if (!row) continue;
        for (const name of names)
          if (row.inputs[name]) waiting.add(row.inputs[name]);
      }
      for (const input of tracked)
        if (input.dataset.mangoReactVisual === "blue" && !waiting.has(input))
          remove(input);
      for (const input of waiting) {
        if (["blue", "green"].includes(input.dataset.mangoReactVisual)) continue;
        tracked.add(input);
        input.setAttribute("data-mango-react-visual", "blue");
      }
    }
    function clearAll() {
      for (const [id, receipt] of greens) dropGreen(id, receipt);
      for (const input of tracked) remove(input);
    }
    function setContext(context) {
      const next = context ? JSON.stringify([
        context.epoch,
        context.date,
        context.server,
        context.serverId ?? ""
      ]) : null;
      if (next !== scope) {
        clearAll();
        scope = next;
      }
    }
    return { paint, clear, clearAll, syncBlue, setContext };
  }
  function installStyle(doc) {
    if (doc.getElementById("mango-react-style")) return;
    const style = doc.createElement("style");
    style.id = "mango-react-style";
    style.textContent = 'input[data-mango-react-visual="blue"]{background-color:#dbeafe!important;border-color:#3b82f6!important;color:#172554!important}input[data-mango-react-visual="green"]{background-color:#d4edda!important;border-color:#28a745!important;color:#14532d!important}.mango-salv{display:inline-flex;align-items:center;flex-wrap:wrap;gap:4px 7px;margin-top:3px;font-size:.69rem}.mango-salv button{display:inline-grid;place-items:center;width:1.65rem;height:1.65rem;padding:0;border:1px solid #77b5a5;border-radius:6px;background:#edf7f4;color:#214d41;cursor:pointer}.mango-salv button::before{content:"\u21BB";display:block;font:600 1rem/1 system-ui,sans-serif}.mango-salv button:hover:not(:disabled){background:#d7eee6}.mango-salv button[aria-busy="true"]{cursor:progress}.mango-salv button[aria-busy="true"]::before{animation:mango-salv-spin .7s linear infinite}@keyframes mango-salv-spin{to{transform:rotate(1turn)}}@media(prefers-reduced-motion:reduce){.mango-salv button[aria-busy="true"]::before{animation:none}}.mango-salv button:focus-visible{outline:2px solid #248574;outline-offset:2px}.mango-salv button:disabled{opacity:.55;cursor:default}.mango-salv [role="status"]{white-space:normal}.mango-salv [data-tone="success"]{color:var(--mango-salv-ok,#17634f)}.mango-salv [data-tone="warning"]{color:var(--mango-salv-warning,#80571c)}.dark .mango-salv{--mango-salv-ok:#91dbc4;--mango-salv-warning:#f4ce95}';
    (doc.head || doc.documentElement).append(style);
  }

  // src/delivery.js
  function createDelivery({
    central: central2,
    api: api2,
    clientId,
    visuals: visuals2 = { paint() {
    }, clear() {
    }, syncBlue() {
    } }
  }) {
    const operations = /* @__PURE__ */ new Map(), acknowledged = /* @__PURE__ */ new Set(), painted = /* @__PURE__ */ new Map(), requestIds = /* @__PURE__ */ new Map(), reconciliations = /* @__PURE__ */ new Map(), verified = /* @__PURE__ */ new Set(), matchedCodes = /* @__PURE__ */ new Set();
    let errors = [], mismatches = [], omitted = [], matched = 0, lastDate = null, lastEpoch = null;
    function omit(row, code, block) {
      verified.delete(row.lottery_id);
      omitted.push({ loteria: row.lottery_id, codigo: code, ...block });
      return false;
    }
    function rowBlock(code, keys, snap, purpose) {
      return central2.rowBlock?.(code, keys, snap, purpose) || null;
    }
    function fillBlock(code, expected, snap) {
      return central2.fillBlock ? central2.fillBlock(code, expected, snap) : central2.canFill(code, expected, snap) ? null : { motivo: "llenado_no_permitido" };
    }
    const protocolLabel = (value) => typeof value === "string" && /^[a-z][a-z0-9_]{0,79}$/.test(value) ? value : null;
    function rememberReconcile(row, code, snap, response) {
      reconciliations.delete(row.lottery_id);
      reconciliations.set(row.lottery_id, {
        loteria: row.lottery_id,
        codigo: code,
        fecha: snap.date,
        revision: Number.isInteger(row.revision) ? row.revision : null,
        consulta: (/* @__PURE__ */ new Date()).toISOString(),
        accion: protocolLabel(response?.action),
        motivo_servicio: protocolLabel(response?.reason),
        should_paint: response?.should_paint === true,
        autoriza_llenado: response?.should_paint === true && response?.action === "paint_fields"
      });
      if (reconciliations.size > 20)
        reconciliations.delete(reconciliations.keys().next().value);
    }
    function match(row, visible) {
      const labels = new Set(
        [
          row.name,
          row.lottery_id,
          ...Array.isArray(row.aliases) ? row.aliases : []
        ].map(normalizeLabel).filter(Boolean)
      );
      const matches = visible.filter(
        (r) => labels.has(normalizeLabel(r.code)) || labels.has(normalizeLabel(r.name))
      );
      return matches.length === 1 ? matches[0] : null;
    }
    function names(row) {
      const list = Array.isArray(row.owned_fields) && row.owned_fields.length ? row.owned_fields : Object.keys(row.expected_fields || {});
      return list.filter((k) => FIELD_NAMES.includes(k));
    }
    function matchingRows(rows, snap) {
      const visible = central2.rows(), matches = rows.filter((row) => row.draw_date === snap.date).map((row) => ({ row, visible: match(row, visible) }));
      const counts = /* @__PURE__ */ new Map();
      for (const x of matches)
        if (x.visible)
          counts.set(x.visible.code, (counts.get(x.visible.code) || 0) + 1);
      return matches.filter((x) => x.visible && counts.get(x.visible.code) === 1);
    }
    function updateWaiting(matches, snap) {
      visuals2.syncBlue(
        matches.filter(
          ({ row, visible }) => row.visual?.state === "blue" && row.proc_state !== "processed" && visible.processed === false && snap.persisted.get(visible.code)?.procesado === false && !rowBlock(visible.code, names(row), snap, "blue")
        ).map(({ row, visible }) => ({
          code: visible.code,
          names: names(row).filter((key) => !visible.fields[key])
        }))
      );
    }
    function syncVisuals(rows, snap) {
      central2.assert(snap);
      updateWaiting(matchingRows(rows, snap), snap);
    }
    function assertReservation(row, response) {
      const operation = response?.operation;
      const expected = response?.expected_fields || operation?.expected_fields;
      if (!operation?.operation_id || operation.status !== "reserved" || !Number.isInteger(operation.revision) || !validExpected(expected))
        throw Error("invalid_paint_contract");
      if (operation.revision !== row.revision || Object.entries(expected).some(
        ([key, value]) => !names(row).includes(key) || clean(row.expected_fields?.[key]) !== value
      ) || operation.expected_fields && !equalFields(
        operation.expected_fields,
        expected,
        Object.keys(expected)
      ))
        throw Error("stale_revision");
      const serverNow = api2.reservationNow(response);
      if (!Number.isFinite(serverNow))
        throw Error("reservation_clock_unavailable");
      const expiresAt = Date.parse(operation.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= serverNow)
        throw Error("operation_expired");
    }
    async function present(row, code, snap, response) {
      const guard = () => {
        central2.assert(snap);
        assertReservation(row, response);
      };
      guard();
      const expected = response.expected_fields || response.operation?.expected_fields, operation = response.operation;
      if (!operation?.operation_id || !Number.isInteger(operation.revision) || !validExpected(expected))
        throw Error("invalid_paint_contract");
      const localBlock = rowBlock(code, names(row), snap, "fill");
      if (localBlock) return omit(row, code, localBlock);
      if (central2.isDirty?.(code))
        return omit(row, code, { motivo: "edicion_local" });
      const current = central2.find(code);
      if (!current || current.processed !== false)
        return omit(row, code, { motivo: "fila_bloqueada" });
      if (!equalFields(current.fields, expected, Object.keys(expected))) {
        const block = fillBlock(code, expected, snap);
        if (block) return omit(row, code, block);
        if (!await central2.fill(code, expected, snap, guard))
          throw Error("write_not_retained");
      }
      guard();
      const after = central2.find(code);
      if (!after || after.processed !== false || central2.isDirty?.(code) || !equalFields(after.fields, expected, Object.keys(expected)))
        throw Error("write_not_retained");
      const afterBlock = rowBlock(code, names(row), snap, "fill");
      if (afterBlock) return omit(row, code, afterBlock);
      if (central2.presentationBlock) {
        await sleep(0);
        guard();
      }
      const effectsBlock = central2.presentationBlock?.(code, expected, snap);
      if (effectsBlock) return omit(row, code, effectsBlock);
      const observed = Object.fromEntries(
        Object.keys(expected).map((k) => [k, after.fields[k]])
      );
      painted.set(code, { date: snap.date, fields: observed });
      visuals2.paint(code, Object.keys(expected), "green", FILL_HIGHLIGHT_MS);
      await api2.post("/v1/mango/rows/presented", {
        operation_id: operation.operation_id,
        revision: operation.revision,
        client_id: clientId,
        presented_fields: observed
      });
      central2.assert(snap);
      operations.delete(row.row_key);
      requestIds.delete(row.row_key);
      return true;
    }
    async function process(row, code, snap) {
      central2.assert(snap);
      const stored = snap.persisted.get(code), visible = central2.find(code);
      if (!stored || !visible)
        return omit(row, code, { motivo: "fila_no_verificada" });
      const ownedKeys = names(row);
      if (!ownedKeys.length)
        return omit(row, code, { motivo: "sin_campos_administrados" });
      const verificationBlock = rowBlock(
        code,
        ownedKeys,
        snap,
        stored.procesado ? "ack" : "blue"
      );
      if (verificationBlock) return omit(row, code, verificationBlock);
      verified.add(row.lottery_id);
      if (stored.procesado && visible.processed === true) {
        visuals2.clear(code);
        if (row.proc_state === "processed") return;
        const owned2 = ownedKeys;
        if (!owned2.length || owned2.every((k) => !clean(stored[k]))) return;
        const observed = Object.fromEntries(
          owned2.map((k) => [k, clean(stored[k])])
        );
        const signature = JSON.stringify([snap.date, row.lottery_id, observed]);
        if (acknowledged.has(signature)) return;
        const own = painted.get(code);
        const fromMango = own?.date === snap.date && equalFields(own.fields, observed, Object.keys(own.fields));
        central2.assert(snap);
        await api2.post("/v1/mango/rows/ack", {
          lottery_id: row.lottery_id,
          draw_date: snap.date,
          observed_fields: observed,
          processed_origin: fromMango ? "userscript" : "manual",
          client_id: clientId,
          client_request_id: uid("proc")
        });
        central2.assert(snap);
        acknowledged.add(signature);
        operations.delete(row.row_key);
        return;
      }
      if (row.proc_state === "processed") {
        visuals2.clear(code);
        mismatches.push(row.lottery_id);
        verified.delete(row.lottery_id);
        return;
      }
      if (stored.procesado || visible.processed !== false)
        return omit(row, code, { motivo: "fila_bloqueada" });
      const pending = operations.get(row.row_key);
      if (pending) {
        let fresh = true;
        try {
          assertReservation(row, pending);
        } catch {
          fresh = false;
          operations.delete(row.row_key);
          requestIds.delete(row.row_key);
        }
        if (fresh) {
          await present(row, code, snap, pending);
          return;
        }
      }
      const owned = names(row);
      const expected = row.expected_fields || {};
      if (!validExpected(expected)) {
        if (!Object.keys(expected).length && (row.components || []).some((c) => c.state === "awaiting_result"))
          return;
        return omit(row, code, { motivo: "sin_campos_disponibles" });
      }
      const block = fillBlock(code, expected, snap);
      if (block) return omit(row, code, block);
      if (equalFields(visible.fields, expected, Object.keys(expected))) return;
      const before = { ...visible.fields };
      const requestId = requestIds.get(row.row_key) || uid("paint");
      requestIds.set(row.row_key, requestId);
      const response = await api2.post("/v1/mango/rows/reconcile", {
        lottery_id: row.lottery_id,
        draw_date: snap.date,
        proc_state: "pending",
        revision: row.revision,
        observed_fields: Object.fromEntries(owned.map((k) => [k, before[k]])),
        client_id: clientId,
        client_request_id: requestId
      });
      rememberReconcile(row, code, snap, response);
      central2.assert(snap);
      const now = central2.find(code);
      if (!now || !equalFields(before, now.fields) || central2.isDirty?.(code))
        return omit(row, code, { motivo: "fila_cambio_durante_reserva" });
      if (!response.should_paint || response.action !== "paint_fields") {
        requestIds.delete(row.row_key);
        return omit(row, code, { motivo: "servicio_no_autoriza" });
      }
      operations.set(row.row_key, response);
      await present(row, code, snap, response);
    }
    async function cycle(rows, snap) {
      errors = [];
      mismatches = [];
      omitted = [];
      matched = 0;
      verified.clear();
      matchedCodes.clear();
      if (lastDate !== snap.date) {
        operations.clear();
        acknowledged.clear();
        painted.clear();
        requestIds.clear();
        reconciliations.clear();
        lastDate = snap.date;
      }
      if (lastEpoch !== snap.epoch) {
        operations.clear();
        requestIds.clear();
        lastEpoch = snap.epoch;
      }
      central2.assert(snap);
      const matches = matchingRows(rows, snap);
      const matchedRows = new Set(matches.map((x) => x.row));
      for (const x of matches) matchedCodes.add(x.visible.code);
      for (const row of rows.filter((r) => r.draw_date === snap.date))
        if (!matchedRows.has(row))
          omit(row, null, { motivo: "sin_coincidencia_unica" });
      updateWaiting(matches, snap);
      for (const x of matches) {
        matched++;
        try {
          await process(x.row, x.visible.code, snap);
        } catch (e) {
          verified.delete(x.row.lottery_id);
          errors.push({ lottery: x.row.lottery_id, error: e.message });
          if ([
            "operation_expired",
            "reservation_clock_unavailable",
            "operation_unavailable",
            "stale_revision",
            "client_lock_lost",
            "write_not_retained"
          ].includes(e.message)) {
            operations.delete(x.row.row_key);
            requestIds.delete(x.row.row_key);
          }
          if (e.message === "context_changed" || e.status === 401) break;
        }
      }
    }
    return {
      cycle,
      syncVisuals,
      nativeIncidences: (snap) => {
        const sameContext = lastDate === snap.date && lastEpoch === snap.epoch;
        const list = (snap.incidences || []).filter(
          (x) => !sameContext || !matchedCodes.has(x.codigo)
        );
        return {
          incidencias_tabla_total: list.length,
          incidencias_tabla: list.slice(0, 20).map((x) => ({ ...x, proposito: "carga", campos: [...x.campos] }))
        };
      },
      diagnostics: () => ({
        matched,
        filas_verificadas: verified.size,
        mismatches: [...mismatches],
        errors: [...errors],
        omitidas: omitted.map((x) => ({
          ...x,
          ...x.campos ? { campos: [...x.campos] } : {}
        })),
        conciliaciones: [...reconciliations.values()].map((x) => ({ ...x }))
      })
    };
  }

  // src/salv-sources.js
  var TINI = "https://tini.algorym.cloud";
  var APOSTEMOS = "https://ilottery.loto.sv/websales/index.php?action=drawinfo";
  var DAY = 864e5;
  var drawDate = new Intl.DateTimeFormat("es-SV", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long"
  });
  var drawClock = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/El_Salvador",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  var SALV_DRAWS = Object.freeze({
    "SALV-11AM": { name: "SALV 11AM", period: /^11 00 A ?M$/, hour: 11 },
    "SALV-9PM": { name: "SALV 9PM", period: /^0?9 00 P ?M$/, hour: 21 }
  });
  var number = (text) => {
    const value = String(text ?? "").trim();
    return /^\d{2}$/.test(value) ? value : null;
  };
  var one = (items) => items.length === 1 ? items[0] : null;
  function readTini(document2, date, draw) {
    if (!date || parseDate(date) !== date) return null;
    const header = one(document2.querySelectorAll(".results-head"));
    const heading = normalizeLabel(header?.querySelector("h2")?.textContent);
    const day = Date.parse(date + "T12:00:00Z");
    if (heading !== normalizeLabel(drawDate.format(day))) return null;
    const nav = document2.querySelector('nav[aria-label="Resultados por d\xEDa"]');
    const current = one(nav?.querySelectorAll('a[aria-current="page"]') || []);
    const currentPath = current?.getAttribute("href");
    if (currentPath !== `/resultados/${date}/` && (currentPath !== "/" || ![...nav.querySelectorAll("a")].some(
      (link) => link.getAttribute("href") === `/resultados/${new Date(day - DAY).toISOString().slice(0, 10)}/`
    )))
      return null;
    const card = one(
      [...header.nextElementSibling?.querySelectorAll("article") || []].filter(
        (item) => normalizeLabel(item.querySelector("h3")?.textContent) === "EL SALVADOR"
      )
    );
    const row = one(
      [...card?.querySelectorAll(".draw-row") || []].filter(
        (item) => draw.period.test(
          normalizeLabel(item.querySelector(".draw-time")?.textContent)
        )
      )
    );
    return number(one(row?.querySelectorAll(".ball") || [])?.textContent);
  }
  function readApostemos(script, date, draw) {
    const json = /^\s*var drawinfofull\s*=\s*'(\{[^\r\n]*\})'\s*;/.exec(
      script
    )?.[1];
    if (!json) return null;
    const data = JSON.parse(json);
    const ids = data.open_draws?.Diaria;
    const entry = Array.isArray(ids) && ids.length === 1 ? data.draw_info?.[ids[0]] : null;
    const result = entry?.last_known_result;
    if (!Number.isSafeInteger(result?.drawdate) || !draw.period.test(normalizeLabel(entry.display_strings?.es?.lastDrawPeriod)))
      return null;
    const parts = Object.fromEntries(
      drawClock.formatToParts(result.drawdate).map(({ type, value }) => [type, value])
    );
    const minute = Number(parts.hour) * 60 + Number(parts.minute);
    if (`${parts.year}-${parts.month}-${parts.day}` !== date || Math.abs(minute - draw.hour * 60) > 5)
      return null;
    return number(result.results);
  }
  function getText(request, url) {
    return new Promise((resolve, reject) => {
      const fail = () => reject(Error("fuente_no_disponible"));
      request({
        method: "GET",
        url,
        anonymous: true,
        timeout: 4500,
        headers: { "Cache-Control": "no-cache" },
        onload(response) {
          try {
            if (response.status !== 200 || typeof response.responseText !== "string" || new URL(response.finalUrl || url).origin !== new URL(url).origin)
              return fail();
            resolve(response.responseText);
          } catch {
            fail();
          }
        },
        onerror: fail,
        ontimeout: fail,
        onabort: fail
      });
    });
  }
  async function lookupSalv({
    request,
    parseHtml,
    date,
    code,
    onSource,
    guard
  }) {
    const draw = SALV_DRAWS[code];
    if (!Object.hasOwn(SALV_DRAWS, code) || !date || parseDate(date) !== date)
      return null;
    const sources = [
      {
        name: "Tini Tiempos",
        url: `${TINI}/resultados/${date}/?t=${Date.now()}`,
        read: (body) => readTini(parseHtml(body), date, draw)
      },
      {
        name: "Apostemos",
        url: APOSTEMOS,
        read: (body) => readApostemos(body, date, draw)
      }
    ];
    for (const source of sources) {
      guard();
      onSource(source.name);
      let value;
      try {
        value = source.read(await getText(request, source.url));
      } catch {
      }
      guard();
      if (value !== null && value !== void 0)
        return { value, source: source.name };
    }
    return null;
  }

  // src/salv-buttons.js
  function createSalvButtons(central2, doc, { request, parseHtml, onFilled }) {
    const buttons = /* @__PURE__ */ new Map();
    const pending = /* @__PURE__ */ new Set();
    const feedback = /* @__PURE__ */ new Map();
    function display(code, message, tone = "", value = null) {
      feedback.set(code, {
        message,
        tone,
        value,
        date: central2.view().selectedDate
      });
      sync();
    }
    async function fillRow(code) {
      if (pending.has(code)) return;
      const snap = central2.snapshot();
      if (!snap) {
        display(code, central2.message, "warning");
        return;
      }
      const guard = () => {
        central2.assert(snap);
        if (central2.rowBlock(code, ["primera"], snap))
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
          onSource: (source) => display(code, `Consultando ${source}\u2026`)
        });
        if (!result) {
          display(code, "Sin resultado verificado para este sorteo.", "warning");
          return;
        }
        const expected = { primera: result.value };
        const filled = await central2.fill(code, expected, snap);
        if (filled) {
          central2.assert(snap);
          onFilled(code, snap);
        }
        display(
          code,
          filled ? `Llenado \xB7 ${result.source}` : "Revisa la fila antes de volver a intentar.",
          filled ? "success" : "warning",
          filled ? result.value : null
        );
      } catch (error) {
        display(
          code,
          error.message === "context_changed" ? "Cambi\xF3 la tabla. Pulsa Buscar y vuelve a intentar." : "La fila cambi\xF3 o tiene una edici\xF3n pendiente.",
          "warning"
        );
      } finally {
        pending.delete(code);
        sync();
      }
    }
    function sync() {
      const { active, selectedDate } = central2.view();
      for (const [code, draw] of Object.entries(SALV_DRAWS)) {
        const row = active ? central2.find(code) : null;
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
          button.title = `Llenar ${draw.name} \xB7 Tini Tiempos / Apostemos`;
          button.addEventListener("click", () => void fillRow(code));
          const status = doc.createElement("span");
          status.setAttribute("role", "status");
          container.append(button, status);
          row.lotteryCell.append(container);
          ui = { container, button, status };
          buttons.set(code, ui);
        }
        const processing = pending.has(code);
        const busy2 = String(processing);
        if (ui.button.getAttribute("aria-busy") !== busy2)
          ui.button.setAttribute("aria-busy", busy2);
        const disabled = processing || row.processed !== false;
        if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
        let state = feedback.get(code);
        if (state && (state.date !== selectedDate || state.value !== null && state.value !== row.fields.primera)) {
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
      }
    };
  }

  // src/main.js
  var VERSION = "0.1.13";
  var KEYS = {
    token: "mango_react_token",
    client: "mango_react_client",
    paused: "mango_react_paused"
  };
  var token = () => String(GM_getValue(KEYS.token, "")).trim();
  var client = GM_getValue(KEYS.client, "");
  if (!client) {
    client = uid("mango-react-pc");
    GM_setValue(KEYS.client, client);
  }
  var paused = !!GM_getValue(KEYS.paused, false);
  var busy = false;
  var lastApiAt = 0;
  var delay = 5e3;
  var cache = null;
  var lastError = null;
  var auth = "sin comprobar";
  var lastCheck = null;
  var retryAt = 0;
  var wake = null;
  var central = createCentralAdapter(document, window, () => {
    if (!wake)
      wake = setTimeout(() => {
        wake = null;
        void tick();
      }, 200);
  });
  var visuals = createVisuals(central);
  var salvButtons = createSalvButtons(central, document, {
    request: GM_xmlhttpRequest,
    parseHtml: (html) => new DOMParser().parseFromString(html, "text/html"),
    onFilled(code, snap) {
      visuals.setContext(snap);
      visuals.paint(code, ["primera"], "green", FILL_HIGHLIGHT_MS);
    }
  });
  var api = createApi({
    getToken: token,
    request: (options) => GM_xmlhttpRequest(options),
    onUnauthorized: () => {
      auth = "rechazado";
      cache = null;
      central.invalidate("Token rechazado; configura el token y pulsa Buscar.");
    }
  });
  var delivery = createDelivery({ central, api, clientId: client, visuals });
  var observing = typeof unsafeWindow !== "undefined" && typeof exportFunction === "function" && installNativeObserver(
    unsafeWindow,
    (fn, target) => exportFunction(fn, target),
    central.onNative
  );
  if (!observing)
    lastError = "No se pudo instalar el observador. Usa Firefox y Tampermonkey actualizado.";
  function install() {
    installStyle(document);
  }
  if (document.documentElement) install();
  else document.addEventListener("DOMContentLoaded", install, { once: true });
  async function poll(snap) {
    const startedAt = Date.now();
    const version = await api.get(
      `/v1/mango/version?date=${snap.date}&ts=${Date.now()}`
    );
    central.assert(snap);
    if (version.ok !== true || version.date !== snap.date || !Number.isInteger(version.revision) || version.revision < 0)
      throw Error("unsupported_version_contract");
    if (!cache || cache.date !== snap.date || cache.revision !== version.revision || Date.now() - cache.at >= 15e3) {
      const response = await api.get(
        `/v1/mango/rows?date=${snap.date}&client_id=${encodeURIComponent(client)}&revision=${version.revision}`,
        true
      );
      central.assert(snap);
      if (response.contract_version !== "1.0" || response.date !== snap.date || !Array.isArray(response.rows))
        throw Error("unsupported_rows_contract");
      cache = {
        date: snap.date,
        revision: version.revision,
        rows: response.rows,
        at: startedAt
      };
      auth = "v\xE1lido";
    }
    cache.epoch = snap.epoch;
    await delivery.cycle(cache.rows, snap);
    central.assert(snap);
    lastCheck = (/* @__PURE__ */ new Date()).toISOString();
    retryAt = 0;
    delay = nextDelay(cache.rows, central.hasImminentDraw(snap));
    const d = delivery.diagnostics();
    lastError = d.errors.length ? d.errors.map((x) => `${x.lottery}: ${x.error}`).join("; ") : d.mismatches.length ? "API procesado / Central pendiente: " + d.mismatches.join(", ") : null;
    if (delay === 12e4 && !salvButtons.busy) central.refreshIfSafe(snap);
  }
  async function tick() {
    salvButtons.sync();
    if (!observing) return;
    const snap = central.snapshot();
    visuals.setContext(snap);
    if (!snap) {
      visuals.clearAll();
      return;
    }
    if (paused || !token()) {
      visuals.syncBlue([]);
      if (!paused)
        lastError = "Configura el token desde el men\xFA de Tampermonkey.";
      return;
    }
    if (cache?.date === snap.date && cache.epoch === snap.epoch)
      delivery.syncVisuals(cache.rows, snap);
    else visuals.syncBlue([]);
    if (Date.now() < retryAt) return;
    delay = nextDelay(cache?.rows || [], central.hasImminentDraw(snap));
    if (busy || Date.now() - lastApiAt < delay) return;
    busy = true;
    lastApiAt = Date.now();
    try {
      if (navigator.locks?.request) {
        await navigator.locks.request(
          "mango-react-" + client,
          { ifAvailable: true },
          async (lock) => {
            if (lock) await poll(snap);
          }
        );
      } else await poll(snap);
    } catch (e) {
      if (e.message !== "context_changed") {
        lastError = e.message;
        delay = 3e4;
        retryAt = Date.now() + 3e4;
      }
    } finally {
      busy = false;
    }
  }
  function diagnostic() {
    const snap = central.snapshot(), stats = delivery.diagnostics();
    return {
      version: VERSION,
      observador: observing,
      pausado: paused,
      token_configurado: !!token(),
      token_estado: auth,
      cliente: client,
      contexto: central.message,
      fecha_verificada: snap?.date || null,
      servidor: snap?.server || null,
      ultima_consulta: lastCheck,
      intervalo_segundos: delay / 1e3,
      filas_api: cache?.rows.length || 0,
      ...stats,
      filas_verificadas: snap && cache?.epoch === snap.epoch ? stats.filas_verificadas : 0,
      ...snap ? delivery.nativeIncidences(snap) : { incidencias_tabla: [], incidencias_tabla_total: 0 },
      ultimo_error: lastError
    };
  }
  function reset(reason) {
    cache = null;
    lastApiAt = 0;
    retryAt = 0;
    delay = 5e3;
    visuals.clearAll();
    central.invalidate(reason);
    delivery = createDelivery({ central, api, clientId: client, visuals });
  }
  GM_registerMenuCommand("Mango React \xB7 Configurar token", async () => {
    const entered = window.prompt(
      "Token de entrega Mango (se guarda \xFAnicamente en Tampermonkey):",
      ""
    );
    if (entered === null) return;
    GM_setValue(KEYS.token, entered.trim());
    auth = "sin comprobar";
    reset("Token actualizado. Pulsa Buscar en Central.");
    try {
      if (entered.trim()) {
        const result = await api.get("/v1/mango/auth-check", true);
        auth = result.ok === true && result.authenticated === true ? "v\xE1lido" : "rechazado";
      }
    } catch (e) {
      auth = e.status === 401 ? "rechazado" : "error de conexi\xF3n";
      lastError = e.message;
    }
    window.alert(
      `Mango React: token ${auth}. Pulsa Buscar en Central para continuar.`
    );
  });
  GM_registerMenuCommand("Mango React \xB7 Pausar/reanudar", () => {
    paused = !paused;
    GM_setValue(KEYS.paused, paused);
    reset(paused ? "Mango pausado." : "Mango reanudado. Pulsa Buscar.");
    window.alert(
      paused ? "Mango React pausado." : "Mango React reanudado. Pulsa Buscar en Central."
    );
  });
  GM_registerMenuCommand(
    "Mango React \xB7 Diagn\xF3stico",
    () => window.alert(JSON.stringify(diagnostic(), null, 2))
  );
  GM_registerMenuCommand("Mango React \xB7 Regenerar identificador de PC", () => {
    client = uid("mango-react-pc");
    GM_setValue(KEYS.client, client);
    reset("Identificador actualizado. Pulsa Buscar.");
    window.alert(
      "Identificador de Mango React actualizado. Pulsa Buscar en Central."
    );
  });
  if (typeof GM_addValueChangeListener === "function")
    for (const key of Object.values(KEYS))
      GM_addValueChangeListener(key, (_name, _old, _new, remote) => {
        if (remote) {
          paused = !!GM_getValue(KEYS.paused, false);
          client = GM_getValue(KEYS.client, client);
          auth = "sin comprobar";
          reset("Cambi\xF3 la configuraci\xF3n en otra pesta\xF1a. Pulsa Buscar.");
        }
      });
  setInterval(() => {
    void tick();
  }, 1e3);
  void tick();
})();
