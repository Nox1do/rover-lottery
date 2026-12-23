// ==UserScript==
// @name         Diarias React (Tennessee · Prueba)
// @namespace    https://github.com/Nox1do/rover-lottery/Diarias-react/tennessee-preview
// @version      0.0.9-test.9
// @description  Prueba privada: SALV más Copiar para Tennessee y Washington D.C., sin procesar.
// @match        https://central.roversport.net/*
// @connect      tini.algorym.cloud
// @connect      ilottery.loto.sv
// @connect      www.youtube.com
// @connect      m.youtube.com
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @sandbox      JavaScript
// @run-at       document-start
// @noframes
// @downloadURL  none
// ==/UserScript==

(() => {
  // ../Mango-react/src/helpers.js
  var FIELD_NAMES = Object.freeze([
    "primera",
    "segunda",
    "tercera",
    "pick3",
    "pick4"
  ]);
  var trimCode = (value) => typeof value === "string" ? value.trim() : "";
  var normalizeLabel = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  var clean = (value) => /^[-—]+$/.test(String(value ?? "").trim()) ? "" : String(value ?? "").trim().toUpperCase();
  var fields = (row) => Object.fromEntries(FIELD_NAMES.map((k) => [k, clean(row?.[k])]));
  var equalFields = (a, b, keys = FIELD_NAMES) => keys.every((k) => clean(a?.[k]) === clean(b?.[k]));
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

  // ../Mango-react/src/context.js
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

  // ../Mango-react/src/dependencies.js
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
      const token = rule[key] ?? "";
      if (token === "") continue;
      if (token === "X") {
        projected[key] = "X";
        continue;
      }
      if (Object.hasOwn(copies, token)) {
        projected[key] = clean(source[copies[token]]);
        continue;
      }
      if (typeof token !== "string") return null;
      const match = /^p([34]):([1-4])-([1-4])$/.exec(token);
      if (!match) return null;
      const size = Number(match[1]), start2 = Number(match[2]), end = Number(match[3]);
      if (start2 > end || end > size) return null;
      const value = clean(source[size === 3 ? "pick3" : "pick4"]);
      projected[key] = value.length === size && /^\d+$/.test(value) ? value.slice(start2 - 1, end) : "";
    }
    return projected;
  }

  // ../Mango-react/src/row-context.js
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

  // ../Mango-react/src/polling.js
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

  // ../Mango-react/src/central.js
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
    let cache = null, activity = 0, lastRefresh = Date.now(), publishedBusy = 0, suspendedEpoch = null;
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
      if (cache?.el.isConnected) return cache;
      const matches = [...doc.querySelectorAll("#root table")].filter((t) => !t.closest('[role="dialog"]')).map((el) => ({
        el,
        headers: [...el.querySelectorAll("thead th")].map(label)
      })).filter(
        (t) => ["LOTERIA", "PROC", ...Object.values(HEADERS)].every(
          (h) => t.headers.filter((x) => x === h).length === 1
        )
      );
      if (matches.length !== 1) return null;
      cache = { ...matches[0], index: null };
      return cache;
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
          for (const token of FIELD_NAMES.map((key) => rule[key])) {
            const read = {
              "1ra": "primera",
              "2da": "segunda",
              "3ra": "tercera",
              p3: "pick3",
              p4: "pick4"
            }[token];
            if (read) sourceKeys.add(read);
            else if (typeof token === "string" && /^p[34]:/.test(token))
              sourceKeys.add(token[1] === "3" ? "pick3" : "pick4");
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
        if (records.some((r) => r.type === "childList")) cache = null;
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

  // ../Mango-react/src/native.js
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

  // src/source-tooltip.js
  var dismissActive;
  function createSourceTooltip(doc, code, { status, buttonArea, button, beforeOpen }) {
    const win = doc.defaultView;
    const tooltip = doc.createElement("span");
    tooltip.id = `diarias-react-source-${code}`;
    tooltip.className = "diarias-react-source";
    tooltip.setAttribute("role", "tooltip");
    tooltip.setAttribute("popover", "manual");
    const label2 = doc.createElement("strong");
    tooltip.append(label2);
    let listeners;
    let timer;
    function close() {
      win.clearTimeout(timer);
      listeners?.abort();
      listeners = null;
      if (dismissActive === close) dismissActive = null;
      if (tooltip.matches(":popover-open")) tooltip.hidePopover();
    }
    function place() {
      const box = status.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = tooltip;
      const right = box.right + 6;
      const maxLeft = win.innerWidth - width - 8;
      const fitsRight = right <= maxLeft;
      const left = fitsRight ? right : Math.max(8, Math.min(box.left, maxLeft));
      const above = box.top - height - 6;
      const top = fitsRight ? box.top + (box.height - height) / 2 : above >= 0 ? above : box.bottom + 6;
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    }
    function open() {
      beforeOpen();
      win.clearTimeout(timer);
      if (!label2.textContent || !tooltip.isConnected) return;
      if (!tooltip.matches(":popover-open")) {
        dismissActive?.();
        tooltip.showPopover();
        dismissActive = close;
        listeners = new AbortController();
        const { signal } = listeners;
        doc.addEventListener(
          "keydown",
          (event) => {
            if (event.key === "Escape") close();
          },
          { signal }
        );
        doc.addEventListener(
          "pointerdown",
          (event) => {
            if (!status.contains(event.target) && !buttonArea.contains(event.target) && !tooltip.contains(event.target))
              close();
          },
          { signal }
        );
        win.addEventListener("scroll", close, { capture: true, signal });
        win.addEventListener("resize", place, { signal });
      }
      place();
    }
    function deferClose() {
      win.clearTimeout(timer);
      timer = win.setTimeout(() => {
        if (!status.matches(":hover, :focus") && !buttonArea.matches(":hover, :focus-within") && !tooltip.matches(":hover"))
          close();
      }, 140);
    }
    for (const node of [status, buttonArea]) {
      node.addEventListener("pointerenter", open);
      node.addEventListener("pointerleave", deferClose);
      node.addEventListener("click", open);
    }
    for (const node of [status, button]) {
      node.addEventListener("focus", open);
      node.addEventListener("blur", deferClose);
    }
    tooltip.addEventListener("pointerenter", () => win.clearTimeout(timer));
    tooltip.addEventListener("pointerleave", deferClose);
    function setSource(source) {
      if (label2.textContent === source) return;
      label2.textContent = source;
      if (source) {
        status.setAttribute("aria-describedby", tooltip.id);
        status.setAttribute("tabindex", "0");
        button.setAttribute("aria-describedby", tooltip.id);
        if (tooltip.matches(":popover-open")) place();
      } else {
        close();
        status.removeAttribute("aria-describedby");
        status.removeAttribute("tabindex");
        button.removeAttribute("aria-describedby");
      }
    }
    return { tooltip, setSource };
  }

  // src/salv-buttons.js
  var HIGHLIGHT_MS = 2e3;
  var SOURCES_KEY = "diarias-react.sources.v1";
  function readFills(win) {
    const fills = /* @__PURE__ */ new Map();
    try {
      const saved = JSON.parse(win.sessionStorage.getItem(SOURCES_KEY));
      for (const code of Object.keys(SALV_DRAWS)) {
        const entry = saved?.[code];
        if (entry && entry.server === "PRINCIPAL" && typeof entry.date === "string" && parseDate(entry.date) === entry.date && typeof entry.value === "string" && /^\d{2}$/.test(entry.value) && ["Tini Tiempos", "Apostemos"].includes(entry.source)) {
          const { server, date, value, source } = entry;
          fills.set(code, { server, date, value, source });
        }
      }
    } catch {
    }
    return fills;
  }
  function createSalvButtons(central2, doc, { request, parseHtml }) {
    const buttons2 = /* @__PURE__ */ new Map();
    const pending = /* @__PURE__ */ new Set();
    const feedback = /* @__PURE__ */ new Map();
    const fills = readFills(doc.defaultView);
    const highlighted = /* @__PURE__ */ new Map();
    function saveFills() {
      try {
        const records = Object.fromEntries(
          [...fills].map(([code, { server, date, value, source }]) => [
            code,
            { server, date, value, source }
          ])
        );
        doc.defaultView.sessionStorage.setItem(
          SOURCES_KEY,
          JSON.stringify(records)
        );
      } catch {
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
    function display(code, message, { tone = "", title = message, verified, epoch } = {}) {
      const { selectedDate, server } = central2.view();
      feedback.set(code, {
        message,
        title,
        tone,
        date: selectedDate,
        server,
        processed: central2.find(code)?.processed,
        verified,
        epoch
      });
      sync();
    }
    async function stageCorrection(code, row, value, snap) {
      const input = row.inputs.primera;
      const nativeProcess = row.el.querySelector('button[title="Procesar"]');
      if (central2.view().readOnly || central2.hasConflict(code, snap) || !nativeProcess?.matches(":enabled") || !input.isConnected || input.matches(":disabled") || input.readOnly)
        return false;
      const win = doc.defaultView;
      const setter = Object.getOwnPropertyDescriptor(
        win.HTMLInputElement.prototype,
        "value"
      ).set;
      setter.call(input, value);
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
      await sleep(35);
      central2.assert(snap);
      const latest = central2.find(code);
      return latest?.processed === true && equalFields(latest.fields, { ...row.fields, primera: value });
    }
    async function fillRow(code) {
      if (pending.has(code)) return;
      const snap = central2.snapshot();
      if (!snap) {
        display(code, "Tabla sin verificar", {
          tone: "warning",
          title: central2.message
        });
        return;
      }
      const processed = central2.find(code)?.processed === true;
      const keys = processed ? FIELD_NAMES : ["primera"];
      const purpose = processed ? "recheck" : "fill";
      const guard = () => {
        central2.assert(snap);
        const row = central2.find(code);
        if (row?.processed !== processed || normalizeLabel(row.name) !== SALV_DRAWS[code].name || central2.rowBlock(code, keys, snap, purpose) || processed && !equalFields(row.fields, snap.persisted.get(code)))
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
          onSource: (source) => display(code, "Buscando\u2026", { title: `Buscando en ${source}` })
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
            epoch: snap.epoch
          });
          return;
        }
        const filled = processed ? await stageCorrection(code, row, result.value, snap) : await central2.fill(code, { primera: result.value }, snap);
        if (!filled) {
          display(code, "Revisa la fila", { tone: "warning" });
          return;
        }
        central2.assert(snap);
        fills.set(code, {
          ...result,
          date: snap.date,
          server: snap.server,
          epoch: snap.epoch,
          until: Date.now() + HIGHLIGHT_MS
        });
        saveFills();
        display(code, "Llenado", { tone: "success", epoch: snap.epoch });
        setTimeout(sync, HIGHLIGHT_MS);
      } catch (error) {
        display(
          code,
          error.message === "context_changed" ? "Pulsa Buscar" : "Revisa la fila",
          { tone: "warning" }
        );
      } finally {
        pending.delete(code);
        sync();
      }
    }
    function sync() {
      const { active, selectedDate, server, busy: tableBusy } = central2.view();
      const snap = active ? central2.snapshot() : null;
      for (const [code, draw] of Object.entries(SALV_DRAWS)) {
        const row = active ? central2.find(code) : null;
        const badge = row && [...row.el.querySelectorAll('[data-slot="badge"]')].find(
          (element) => element.textContent.trim() === code
        );
        let ui = buttons2.get(code);
        if (!badge || normalizeLabel(row.name) !== draw.name) {
          highlight(code);
          ui?.watchValue.disconnect();
          ui?.source.setSource("");
          ui?.host?.removeAttribute("data-diarias-react-lottery");
          ui?.container.remove();
          buttons2.delete(code);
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
          const source2 = createSourceTooltip(doc, code, {
            status,
            buttonArea,
            button,
            beforeOpen: sync
          });
          container.append(buttonArea, status, source2.tooltip);
          const watchValue = new doc.defaultView.MutationObserver(sync);
          ui = { container, button, status, source: source2, watchValue, input: null, host: null };
          buttons2.set(code, ui);
        }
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
          const confirmedDifference = !tableBusy && snap?.persisted.get(code)?.primera === row.fields.primera;
          awaitingValue = row.processed === true && row.fields.primera === "" && !confirmedDifference && !central2.isDirty(code);
          if (!tableBusy && !awaitingValue && (fill.epoch !== void 0 || confirmedDifference)) {
            fills.delete(code);
            saveFills();
          }
          fill = null;
        }
        let state = feedback.get(code);
        if (state && (state.date !== selectedDate || state.server !== server || state.processed !== row.processed || state.processed && state.epoch !== void 0 && snap && state.epoch !== snap.epoch || (state.verified ? state.verified.value !== row.fields.primera : state.tone === "success" && !fill))) {
          feedback.delete(code);
          state = null;
        }
        const message = state?.message || (row.processed ? "Procesada" : "");
        if (ui.status.textContent !== message) ui.status.textContent = message;
        const source = processing ? "" : fill?.source || (state?.verified ? `Verificado en ${state.verified.source}` : row.processed ? awaitingValue ? "Fuente sin confirmar" : "Fuente no registrada" : "");
        const title = source ? "" : state?.title || "";
        if (ui.status.title !== title) ui.status.title = title;
        const hint = source ? "" : `Llenar ${draw.name}`;
        if (ui.button.title !== hint) ui.button.title = hint;
        ui.source.setSource(source);
        const tone = state?.tone || "";
        if (ui.status.dataset.tone !== tone) ui.status.dataset.tone = tone;
        const justFilled = Boolean(
          !processing && state?.tone === "success" && !state.verified && fill && snap?.epoch === fill.epoch && Date.now() < fill.until && (row.processed || !central2.isDirty(code))
        );
        ui.button.toggleAttribute("data-diarias-react-filled", justFilled);
        highlight(code, justFilled ? row.inputs.primera : null);
      }
    }
    return { sync };
  }

  // src/dc-source.js
  var titles = /* @__PURE__ */ new Map([
    ["dc 1 midday", "Midday"],
    ["dc 2 evening", "Evening"],
    ["dc lottery night", "Night"]
  ]);
  function parseTitle(title) {
    const match = /^\s*(.*?)\s+(\d{2}\/\d{2}\/\d{4})\s*$/.exec(title ?? "");
    const turn = match && titles.get(match[1].toLowerCase());
    return turn ? { turn, date: parseDate(match[2]) } : null;
  }
  function parseResults(description) {
    if (typeof description !== "string") return null;
    const values = /* @__PURE__ */ new Map();
    for (const line of description.split(/\r?\n/)) {
      if (!/\bdc[34]\b/i.test(line)) continue;
      const match = /^\s*dc([34])\s*((?:\(\d\)\s*)+)$/i.exec(line);
      if (!match || values.has(match[1])) return null;
      const digits = match[2].replace(/\D/g, "");
      if (digits.length !== Number(match[1])) return null;
      values.set(match[1], digits);
    }
    return values.size === 2 ? { pick3: values.get("3"), pick4: values.get("4") } : null;
  }
  var DC = {
    channel: "UCbPNpsv-R67A2UG1_YNHEGg",
    source: "DC Lottery Draw \xB7 YouTube",
    draws: [
      { turn: "Midday", codes: ["DC-MD"] },
      { turn: "Evening", codes: ["DC-EVEN"] },
      { turn: "Night", codes: ["DC-NG"] }
    ],
    parseTitle,
    parseResults
  };

  // src/tennessee-source.js
  var ORIGIN = "https://www.youtube.com";
  var CHANNEL = "UCjZL1HBaSxyhUs4ASqfuRrQ";
  var PLAYLIST = "PLB3Zvld5S8iHIjRB3ZJSVmV-oDnGxghAx";
  var PLAYLIST_TITLE = "Cash 3 & Cash 4 Drawings";
  var PLAYLIST_TIMEOUT = 6e3;
  var ATOM = "http://www.w3.org/2005/Atom";
  var MRSS = "http://search.yahoo.com/mrss/";
  var YT_NS = "http://www.youtube.com/xml/schemas/2015";
  var VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  var SOURCE = "Tennessee Lottery \xB7 YouTube";
  var POSITIVE_TTL = 75e3;
  var MAX_RESULTS = 12;
  var MAX_BODY = 8 * 1024 * 1024;
  var TENNESSEE_DRAWS = Object.freeze([
    { turn: "Morning", codes: ["TN-AM", "TN-MORNING"] },
    { turn: "Midday", codes: ["TN-MD"] },
    { turn: "Evening", codes: ["TN-EVEN"] }
  ]);
  function drawingTitle(title) {
    const m = /^\s*Tennessee Lottery (Morning|Midday|Evening)_C3_C4(?:_WB)?\s+(\d{2}\/\d{2}\/\d{4})\s*$/i.exec(title ?? "");
    return m && { turn: m[1].toLowerCase(), date: parseDate(m[2]) };
  }
  var TN = {
    channel: CHANNEL,
    source: SOURCE,
    draws: TENNESSEE_DRAWS,
    parseTitle: drawingTitle,
    parseResults: readResults,
    playlist: PLAYLIST
  };
  var VIDEO_DRAWS = [
    ...TN.draws.map((draw) => ({ ...draw, provider: TN, name: "Tennessee " + draw.turn })),
    ...DC.draws.map((draw) => ({ ...draw, provider: DC, name: "Washington D.C " + draw.turn }))
  ];
  function sameDraw(provider, title, date, turn) {
    const parsed = provider.parseTitle(title);
    return parsed?.date === date && parsed.turn.toLowerCase() === turn.toLowerCase();
  }
  function quotedObject(text, start2) {
    const quote = text[start2], parts = [];
    const simple = { "\\": "\\", "/": "/", '"': '"', "'": "'", n: "\n", r: "\r", t: "	", b: "\b", f: "\f" };
    let part = start2 + 1;
    for (let i = part; i < text.length; i++) {
      const c = text[i];
      if (c === quote) {
        parts.push(text.slice(part, i));
        const tail = text.slice(i + 1, i + 33).trimStart();
        if (!tail.startsWith(";") && !tail.startsWith("<\/script")) return null;
        try {
          const parsed = JSON.parse(parts.join(""));
          return parsed && !Array.isArray(parsed) && typeof parsed === "object" ? parsed : null;
        } catch {
          return null;
        }
      }
      if (c === "\n" || c === "\r") return null;
      if (c !== "\\") continue;
      parts.push(text.slice(part, i));
      const code = text[++i];
      if (code === "x" || code === "u") {
        const len = code === "x" ? 2 : 4, hex = text.slice(i + 1, i + 1 + len);
        if (hex.length !== len || !/^[0-9a-f]+$/i.test(hex)) return null;
        parts.push(String.fromCharCode(parseInt(hex, 16)));
        i += len;
      } else if (Object.hasOwn(simple, code)) parts.push(simple[code]);
      else return null;
      part = i + 1;
    }
    return null;
  }
  function assignedObject(html, variable) {
    const m = new RegExp(
      "(?:\\b(?:var|let|const)\\s+" + variable + `|\\bwindow\\s*\\[\\s*['"]` + variable + `['"]\\s*\\]|\\bwindow\\.` + variable + `)\\s*=\\s*[{'"]`
    ).exec(html);
    if (!m) return null;
    const start2 = m.index + m[0].length - 1;
    if (html[start2] !== "{") return quotedObject(html, start2);
    let depth = 0, inside = false, escape = false;
    for (let i = start2; i < html.length; i++) {
      const c = html[i];
      if (inside) {
        if (escape) escape = false;
        else if (c === "\\") escape = true;
        else if (c === '"') inside = false;
      } else if (c === '"') inside = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        try {
          return JSON.parse(html.slice(start2, i + 1));
        } catch {
          return null;
        }
      }
    }
    return null;
  }
  function youtubeText(value) {
    if (typeof value === "string") return value;
    return value?.simpleText ?? value?.content ?? (Array.isArray(value?.runs) ? value.runs.map((r) => r?.text ?? "").join("") : "");
  }
  function readVideos(data, provider, playlist = false) {
    const pending = data ? [data] : [];
    const videos = [];
    const renderers = playlist ? ["playlistVideoRenderer"] : ["videoRenderer", "gridVideoRenderer", "compactVideoRenderer"];
    const insert = (id, title) => {
      const text = youtubeText(title);
      if (VIDEO_ID.test(id ?? "") && provider.parseTitle(text))
        videos.push({ id, title: text });
    };
    while (pending.length) {
      const node = pending.pop();
      if (!node || typeof node !== "object") continue;
      for (const key of renderers) {
        const v2 = node[key];
        if (v2) insert(v2.videoId, v2.title);
      }
      const v = node.lockupViewModel;
      if (v && (!playlist || v.contentType === "LOCKUP_CONTENT_TYPE_VIDEO"))
        insert(
          v.contentId ?? v.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId,
          v.metadata?.lockupMetadataViewModel?.title
        );
      for (const child of Object.values(node))
        if (child && typeof child === "object") pending.push(child);
    }
    return videos;
  }
  function readCatalogue(html, provider) {
    const data = assignedObject(html, "ytInitialData");
    if (!data?.contents) return null;
    const owner = data.metadata?.channelMetadataRenderer?.externalId;
    if (owner && owner !== provider.channel) return null;
    return readVideos(data.contents, provider);
  }
  function readPlaylist(html) {
    const data = assignedObject(html, "ytInitialData");
    const header = data?.header?.pageHeaderRenderer;
    const titles3 = [data?.metadata?.playlistMetadataRenderer?.title, header?.pageTitle].filter(Boolean);
    if (!titles3.length || titles3.some((t) => t !== PLAYLIST_TITLE)) return null;
    const ownerIds = /* @__PURE__ */ new Set();
    const items = data.sidebar?.playlistSidebarRenderer?.items;
    if (Array.isArray(items)) {
      for (const item of items) {
        const owner = item?.playlistSidebarSecondaryInfoRenderer?.videoOwner?.videoOwnerRenderer;
        const id = owner?.navigationEndpoint?.browseEndpoint?.browseId;
        if (id) ownerIds.add(id);
      }
    }
    const headerOwner = data.header?.playlistHeaderRenderer?.ownerEndpoint?.browseEndpoint?.browseId;
    if (headerOwner) ownerIds.add(headerOwner);
    for (const row of header?.content?.pageHeaderViewModel?.metadata?.contentMetadataViewModel?.metadataRows ?? []) {
      for (const part of row.metadataParts ?? []) {
        const id = part.avatarStack?.avatarStackViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand?.browseEndpoint?.browseId;
        if (id) ownerIds.add(id);
      }
    }
    if (ownerIds.size !== 1 || !ownerIds.has(CHANNEL)) return null;
    const contents = data.contents?.twoColumnBrowseResultsRenderer ?? data.contents?.singleColumnBrowseResultsRenderer;
    const tabs = contents?.tabs;
    if (!Array.isArray(tabs)) return null;
    const current = tabs.filter((entry) => entry?.tabRenderer?.selected === true);
    const scope = current.length === 1 ? current : tabs.length === 1 ? tabs : [];
    return scope.length ? readVideos(scope.map((entry) => entry?.tabRenderer?.content), TN, true) : null;
  }
  function readResults(description) {
    if (typeof description !== "string") return null;
    if ((description.match(/\bCash3_WildBall\b/gi)?.length ?? 0) !== 1 || (description.match(/\bCash4_WildBall\b/gi)?.length ?? 0) !== 1) return null;
    const p3 = /\bCash3_WildBall\s*\((\d)\)\s*\((\d)\)\s*\((\d)\)\s*\(\d\)(?!\s*\()/i.exec(description);
    const p4 = /\bCash4_WildBall\s*\((\d)\)\s*\((\d)\)\s*\((\d)\)\s*\((\d)\)\s*\(\d\)(?!\s*\()/i.exec(description);
    return p3 && p4 ? { pick3: p3.slice(1).join(""), pick4: p4.slice(1).join("") } : null;
  }
  function readWatch(html, videoId, date, turn, parseDOM, provider) {
    const details = assignedObject(html, "ytInitialPlayerResponse")?.videoDetails;
    if (!details) return void 0;
    if (details.channelId !== provider.channel || details.videoId !== videoId || !sameDraw(provider, details.title, date, turn)) return null;
    const description = details.shortDescription?.trim() || parseDOM(html, "text/html").querySelector('meta[name="description"]')?.getAttribute("content");
    return provider.parseResults(description);
  }
  function readFeed(xml, parseDOM, channel) {
    const root = parseDOM(xml, "application/xml").documentElement;
    if (root?.namespaceURI !== ATOM || root.localName !== "feed") return null;
    const child = (el, ns, name) => {
      const nodes = [...el.children].filter((node) => node.namespaceURI === ns && node.localName === name);
      return nodes.length === 1 ? nodes[0].textContent.trim() : null;
    };
    const channelId = child(root, YT_NS, "channelId");
    if (channelId !== channel && channelId !== channel.slice(2)) return null;
    return [...root.children].filter((e) => e.namespaceURI === ATOM && e.localName === "entry").filter((entry) => child(entry, YT_NS, "channelId") === channel).map((entry) => ({
      id: child(entry, YT_NS, "videoId"),
      atomId: child(entry, ATOM, "id"),
      title: child(entry, ATOM, "title"),
      description: entry.getElementsByTagNameNS(MRSS, "description")[0]?.textContent ?? child(entry, ATOM, "summary") ?? child(entry, ATOM, "content")
    })).filter((e) => VIDEO_ID.test(e.id ?? "") && (!e.atomId || e.atomId === "yt:video:" + e.id));
  }
  function sameResource(original, final) {
    if (![ORIGIN, "https://m.youtube.com"].includes(final.origin) || final.username || final.password || final.pathname !== original.pathname) return false;
    const key = { "/watch": "v", "/playlist": "list", "/feeds/videos.xml": "channel_id" }[original.pathname];
    if (!key) return [TN, DC].some((p) => original.pathname === "/channel/" + p.channel + "/videos");
    const values = final.searchParams.getAll(key);
    return values.length === 1 && values[0] === original.searchParams.get(key);
  }
  function requestText(request, url, timeout = 15e3) {
    return new Promise((resolve) => {
      request({
        method: "GET",
        url: url.href,
        timeout,
        anonymous: true,
        headers: {
          "Accept-Language": "en-US,en;q=0.9",
          "Cache-Control": "no-cache, no-store, max-age=0",
          Pragma: "no-cache"
        },
        onload: (response) => {
          try {
            const final = new URL(response.finalUrl || url);
            if (response.status !== 200) return resolve(null);
            const body = response.responseText;
            resolve(sameResource(url, final) && typeof body === "string" && body.length <= MAX_BODY ? body : "");
          } catch {
            resolve("");
          }
        },
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
        onabort: () => resolve(null)
      });
    });
  }
  function createVideoLookup(options) {
    const sources = new Map([TN, DC].map((provider) => [provider, createLookup(options, provider)]));
    return (date, draw) => sources.get(draw.provider)(date, draw.turn);
  }
  function createLookup({ request, parseDOM, now = Date.now }, provider) {
    const pending = /* @__PURE__ */ new Map(), positives = /* @__PURE__ */ new Map(), videoRequests = /* @__PURE__ */ new Map();
    let catalogue, playlist, rss;
    const get = (path, parameters, timeout) => requestText(request, new URL(path + "?" + new URLSearchParams(parameters), ORIGIN), timeout);
    const indexed = async (body, parse) => {
      try {
        const text = await body;
        if (text == null) return { state: "unavailable", items: [] };
        const items = text && parse(text);
        return Array.isArray(items) ? { state: "ok", items } : { state: "unreadable", items: [] };
      } catch {
        return { state: "unreadable", items: [] };
      }
    };
    const list = () => catalogue ??= indexed(get("/channel/" + provider.channel + "/videos", {
      hl: "en",
      persist_hl: "1",
      _: now()
    }), (html) => readCatalogue(html, provider));
    const curated = () => playlist ??= indexed(get("/playlist", {
      list: provider.playlist,
      hl: "en",
      _: now()
    }, PLAYLIST_TIMEOUT), readPlaylist);
    const feed = () => rss ??= indexed(get("/feeds/videos.xml", {
      channel_id: provider.channel,
      t: now()
    }), (xml) => readFeed(xml, parseDOM, provider.channel));
    function watch(id) {
      if (!videoRequests.has(id))
        videoRequests.set(id, get("/watch", { v: id, hl: "en", _: now() }).catch(() => null));
      return videoRequests.get(id);
    }
    async function pickCatalog({ items: videos, state }, date, turn) {
      const ids = new Set(videos.filter((v) => sameDraw(provider, v.title, date, turn)).map((v) => v.id));
      if (ids.size !== 1) return { ids, state, result: null };
      const [id] = ids;
      const body = await watch(id);
      let result;
      try {
        if (body) result = readWatch(body, id, date, turn, parseDOM, provider);
      } catch {
      }
      return { ids, state, result, unreadWatch: body == null ? "unavailable" : result === void 0 ? "unreadable" : null };
    }
    async function lookup(date, turn) {
      const [main, extra] = await Promise.all([
        list().then((items) => pickCatalog(items, date, turn)),
        provider.playlist ? curated().then((items) => pickCatalog(items, date, turn)) : { ids: /* @__PURE__ */ new Set(), state: "unavailable" }
      ]);
      if (main.ids.size > 1 || extra.ids.size > 1) return null;
      if (main.result && extra.result && (main.result.pick3 !== extra.result.pick3 || main.result.pick4 !== extra.result.pick4))
        return { conflict: true, source: provider.source };
      if (main.result) return { ...main.result, source: provider.source, via: "video" };
      if (extra.result) return { ...extra.result, source: provider.source, via: "playlist" };
      const fallback = await feed();
      const states = [main.state, extra.state, fallback.state];
      if (!states.includes("ok"))
        return { issue: states.every((state) => state === "unavailable") ? "unavailable" : "unreadable" };
      const entries = fallback.items.filter((v) => sameDraw(provider, v.title, date, turn));
      const listed = /* @__PURE__ */ new Set([...main.ids, ...extra.ids.size === 1 ? extra.ids : []]);
      if (listed.size && entries.some((v) => !listed.has(v.id))) return null;
      if (entries.length !== 1) {
        const issue = main.unreadWatch || extra.unreadWatch;
        return entries.length === 0 && issue ? { issue } : null;
      }
      const result = provider.parseResults(entries[0].description);
      return result ? { ...result, source: provider.source, via: "RSS" } : null;
    }
    return (date, turn) => {
      if (typeof date !== "string" || parseDate(date) !== date || !provider.draws.some((d) => d.turn === turn)) return Promise.resolve(null);
      const key = date + "|" + turn, timestamp = now();
      for (const [id, entry] of positives)
        if (entry.expires <= timestamp) positives.delete(id);
      const cached = positives.get(key);
      if (cached) return Promise.resolve(cached.result);
      if (pending.has(key)) return pending.get(key);
      const work = lookup(date, turn).then((result) => {
        if (result?.pick3 && result?.pick4) {
          Object.freeze(result);
          positives.set(key, { result, expires: now() + POSITIVE_TTL });
          if (positives.size > MAX_RESULTS) positives.delete(positives.keys().next().value);
        }
        return result;
      }).finally(() => {
        pending.delete(key);
        if (!pending.size) {
          catalogue = playlist = rss = void 0;
          videoRequests.clear();
        }
      });
      pending.set(key, work);
      return work;
    };
  }

  // src/tennessee-history.js
  var INTENT_MS = 5e3;
  var MAX_REQUESTS = 8;
  var SETTLE_MS = 100;
  var PAINT_GRACE_MS = 1500;
  var knownCodes = new Set(VIDEO_DRAWS.flatMap((d) => d.codes));
  var loading = Object.freeze({ waiting: true, message: "Cargando Central\u2026", title: "Esperando una carga verificable de la fecha seleccionada." });
  var idle = Object.freeze({ message: "Pulsa Buscar", title: "Todav\xEDa no hay una b\xFAsqueda de esta fecha." });
  var titles2 = {
    transport: "No observ\xE9 una consulta fetch compatible despu\xE9s de Buscar.",
    method: "La consulta observada no era la carga POST de resultados.",
    server: "La consulta no confirm\xF3 un servidor consistente.",
    requestDate: "No pude comprobar que la consulta pidiera la fecha seleccionada.",
    responseDate: "La respuesta no confirm\xF3 la fecha seleccionada.",
    shape: "La respuesta no tra\xEDa una tabla verificable.",
    network: "La consulta observada no devolvi\xF3 una respuesta utilizable.",
    responseWait: "La consulta observada no termin\xF3 a tiempo.",
    overflow: "Hubo demasiadas consultas para atribuir esta carga con seguridad."
  };
  var bindingAttrs = ["data-servidor-id", "data-server-id"];
  var validId = (value) => typeof value === "string" && /^[\w.-]{1,64}$/.test(value);
  var serverDiagnostic = (reason) => ({ message: "Servidor sin confirmar", title: {
    missing: "El selector de PRINCIPAL no expone un ID inequ\xEDvoco; no se verific\xF3.",
    mismatch: "El ID de la consulta no coincide con el del selector PRINCIPAL; no se verific\xF3.",
    changed: "Cambi\xF3 la identidad de PRINCIPAL durante la carga; pulsa Buscar de nuevo."
  }[reason] });
  function principalBinding(doc) {
    const controls = doc.querySelectorAll('#root button[title="Servidor cuyos datos se est\xE1n viendo"]');
    if (controls.length !== 1) return null;
    const control = controls[0], labels = control.querySelectorAll(".truncate");
    if (control.closest('[role="dialog"], [role="alertdialog"]') || labels.length !== 1 || normalizeLabel(labels[0].textContent) !== "PRINCIPAL") return null;
    const values = bindingAttrs.filter((a) => control.hasAttribute(a)).map((a) => control.getAttribute(a));
    if (!values.length || !values.every((id) => validId(id) && id === values[0])) return null;
    return { control, id: values[0] };
  }
  var failure = (reason) => ({ message: "No pude comprobar la carga", title: titles2[reason] || titles2.transport });
  var isTennesseePastDate = (date) => typeof date === "string" && parseDate(date) === date && date < todayInZone();
  function createTennesseeHistory(central2, doc, onChange) {
    let scope = null, pairedClick = null;
    let unique = 0;
    function view(base = central2.view()) {
      if (!base.active || base.form && base.search) return base;
      const candidates = [];
      for (const form of doc.querySelectorAll("#root form")) {
        if (form.closest('[role="dialog"], [role="alertdialog"]')) continue;
        const buttons2 = [...form.querySelectorAll("button")].filter((b) => normalizeLabel(b.textContent) === "BUSCAR");
        const pickers = [...form.querySelectorAll('button[aria-haspopup="dialog"]')];
        if (buttons2.length !== 1 || pickers.length !== 1) continue;
        const selectedDate = parseDate(pickers[0].textContent);
        if (!isTennesseePastDate(selectedDate)) continue;
        candidates.push({ form, search: buttons2[0], selectedDate });
      }
      if (candidates.length !== 1) return base;
      const c = candidates[0];
      return Object.create(base, Object.fromEntries(Object.entries({
        ...c,
        busy: base.busy || c.search.disabled,
        tableReady: base.rowCount > 0 && !!base.server
      }).map(([k, value]) => [k, { value }])));
    }
    function matches(current, expected) {
      return !!expected && current.active && current.form === expected.form && current.search === expected.search && current.server === "PRINCIPAL" && current.server === expected.server && current.selectedDate === expected.date && isTennesseePastDate(current.selectedDate);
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
        active.bindingIssue = "changed";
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
      if (!current.active || !current.form || !current.search || current.server !== "PRINCIPAL" || !isTennesseePastDate(current.selectedDate))
        return;
      reset();
      const currentScope = {
        id: ++unique,
        form: current.form,
        search: current.search,
        server: current.server,
        before: /* @__PURE__ */ new Map(),
        edited: /* @__PURE__ */ new WeakSet(),
        binding: principalBinding(doc),
        date: current.selectedDate,
        deadline: Date.now() + INTENT_MS,
        requests: []
      };
      for (const code of knownCodes) {
        const row = central2.find(code);
        if (row) currentScope.before.set(code, { el: row.el, name: row.name, processed: row.processed, fields: { ...row.fields } });
      }
      scope = currentScope;
      if (currentScope.binding) {
        const observer = new MutationObserver((records) => {
          if (scope !== currentScope) return;
          noteMutations(currentScope, records);
          onChange();
        });
        observer.observe(currentScope.binding.control, {
          attributes: true,
          attributeOldValue: true,
          attributeFilter: bindingAttrs
        });
        currentScope.observer = observer;
      }
      if (paired) {
        pairedClick = currentScope;
        setTimeout(() => {
          if (pairedClick === currentScope) pairedClick = null;
        }, 0);
      }
      setTimeout(() => {
        if (scope === currentScope) onChange();
      }, INTENT_MS + 30);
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
    function requestDate2(t, date) {
      if (!currentTicket(t)) return false;
      if (date !== t.active.date) {
        t.state = "ineligible";
        t.issue = "requestDate";
        onChange();
        return false;
      }
      t.state = "loading";
      t.eligible = true;
      setTimeout(() => {
        if (currentTicket(t) && t.state === "loading") onChange();
      }, 15030);
      onChange();
      return true;
    }
    function result(t, data, error = false) {
      if (!currentTicket(t) || !t.eligible || t.state !== "loading") return;
      const fail = (issue) => {
        t.state = "failed";
        t.issue = issue;
      };
      if (error) fail("network");
      else if (parseDate(data?.fecha) !== t.active.date) fail("responseDate");
      else if (!Array.isArray(data.filas)) fail("shape");
      else {
        const seen = /* @__PURE__ */ new Set();
        t.rows = /* @__PURE__ */ new Map();
        for (const row of data.filas) {
          const code = trimCode(row?.abrev);
          if (!knownCodes.has(code)) continue;
          if (seen.has(code)) {
            t.rows.delete(code);
            continue;
          }
          seen.add(code);
          if (![true, false, 0, 1].includes(row.procesado)) continue;
          t.rows.set(code, Object.freeze({
            ...fields(row),
            nombre: String(row.nombre ?? ""),
            procesado: row.procesado === true || row.procesado === 1
          }));
        }
        t.painted = /* @__PURE__ */ new Set();
        t.state = "ready";
        t.readyAt = Date.now() + SETTLE_MS;
        setTimeout(() => {
          if (currentTicket(t)) onChange();
        }, SETTLE_MS + 15);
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
        return { diagnostic: Date.now() > latest.at + 15e3 ? failure("responseWait") : loading };
      }
      if (current.busy || current.dialog || !current.tableReady || Date.now() < latest.readyAt)
        return { diagnostic: loading };
      return { proof: latest };
    }
    const snapshot = (current = view()) => inspect(current).proof ?? null;
    function diagnostic(current = view()) {
      return inspect(current).diagnostic ?? null;
    }
    function provenRow(snap, row) {
      const stored = row && snap?.rows.get(row.code);
      return stored && row.el?.isConnected && stored.procesado === row.processed && (!stored.nombre || normalizeLabel(stored.nombre) === normalizeLabel(row.name)) && equalFields(stored, row.fields, FIELD_NAMES) ? stored : null;
    }
    function notePaint(snap, row) {
      if (provenRow(snap, row)) snap.painted.add(row.code);
    }
    function paintWait(snap, row) {
      if (!row || !snap || !snap.rows.has(row.code) || snap.painted.has(row.code) || snap.active.edited.has(row.el) || snapshot() !== snap) return 0;
      const previous = snap.active.before.get(row.code);
      if (!previous || previous.el !== row.el || previous.name !== row.name || previous.processed !== row.processed || !equalFields(previous.fields, row.fields, FIELD_NAMES)) return 0;
      return Math.max(0, snap.readyAt + PAINT_GRACE_MS - Date.now());
    }
    function readRow(snap, row) {
      if (!snap || snapshot() !== snap) throw new Error("context_changed");
      const stored = provenRow(snap, row);
      if (!stored) throw new Error("row_changed");
      return stored;
    }
    function sync() {
      if (scope) generation();
    }
    function onLegacy(event) {
      if (event.kind === "publishing" && event.type === "start") {
        reset();
        onChange();
      }
    }
    return { view, generation, reserve, requestDate: requestDate2, result, snapshot, diagnostic, notePaint, paintWait, readRow, sync, onLegacy };
  }

  // src/tennessee-buttons.js
  function youtubeIssue(result) {
    if (result?.issue === "unavailable") return "YouTube no respondi\xF3";
    if (result?.issue === "unreadable") return "No pude leer YouTube";
    return "";
  }
  function createVideoButtons(central2, doc, lookup, history2) {
    const controls = /* @__PURE__ */ new Map(), pending = /* @__PURE__ */ new Set(), feedback = /* @__PURE__ */ new Map();
    const historicalPending = /* @__PURE__ */ new Map(), historicalDiagnostics = /* @__PURE__ */ new Map();
    const waitingClicks = /* @__PURE__ */ new Map();
    const highlights = /* @__PURE__ */ new Map();
    function highlight(draw, row, snap, numbers) {
      highlights.get(draw)?.clear();
      const inputs = FIELD_NAMES.map((name) => row.inputs[name]);
      for (const input of inputs) {
        input.classList.add("diarias-filled", "diarias-flash");
      }
      const timer = setTimeout(() => {
        for (const input of inputs) input.classList.remove("diarias-flash");
      }, 1e3);
      function clear() {
        clearTimeout(timer);
        for (const input of inputs) input.classList.remove("diarias-filled", "diarias-flash");
        row.el.removeEventListener("input", clear, true);
        highlights.delete(draw);
      }
      row.el.addEventListener("input", clear, true);
      highlights.set(draw, {
        clear,
        matches: (current, view) => current?.el === row.el && current.code === row.code && view.selectedDate === snap.date && view.server === snap.server && FIELD_NAMES.every((name, i) => current.inputs[name] === inputs[i] && inputs[i].value === numbers[name])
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
    function rememberClick(draw, row, generation) {
      const prior = waitingClicks.get(draw);
      if (prior?.generation === generation && prior.el === row.el && prior.code === row.code) return;
      cancelWaiting(draw);
      const waiting = { generation, code: row.code, el: row.el, until: Date.now() + 16e3 };
      waitingClicks.set(draw, waiting);
      waiting.timer = setTimeout(() => {
        if (waitingClicks.get(draw) !== waiting) return;
        cancelWaiting(draw);
        if (history2.generation() !== generation) return;
        historicalDiagnostics.delete(draw);
        show(draw, row.code, "Carga no confirmada", "No se verific\xF3 la fila a tiempo; vuelve a pulsar Buscar.", null, generation);
      }, 16e3);
    }
    function resumeIfReady(draw, row, generation, proof, diagnostic) {
      const waiting = waitingClicks.get(draw);
      if (!waiting) return;
      if (generation !== waiting.generation || waiting.code !== row?.code || waiting.el !== row?.el || !proof && !diagnostic?.waiting) return cancelWaiting(draw);
      const stop = () => {
        cancelWaiting(draw);
        show(draw, row.code, "Revisa la fila", "No se confirm\xF3 la fila solicitada; vuelve a verificarla.", proof, generation);
      };
      if (Date.now() >= waiting.until || waiting.paintUntil && Date.now() >= waiting.paintUntil || generation.edited.has(row.el) || waiting.proof && waiting.proof !== proof) return stop();
      if (!proof || waiting.scheduled) return;
      waiting.proof = proof;
      try {
        history2.readRow(proof, row);
      } catch {
        const remaining = history2.paintWait(proof, row);
        if (!remaining) return stop();
        if (!waiting.paintTimer) {
          waiting.paintUntil = Date.now() + remaining;
          waiting.paintTimer = setTimeout(sync, remaining + 5);
          waiting.paintObserver = new MutationObserver(sync);
          waiting.paintObserver.observe(row.el, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: ["value", "class", "disabled"]
          });
        }
        return;
      }
      waiting.scheduled = true;
      queueMicrotask(() => {
        waiting.scheduled = false;
        if (waitingClicks.get(draw) !== waiting) return;
        const current = select(draw, central2.rows());
        if (!current || current.code !== waiting.code || current.el !== waiting.el || history2.generation() !== generation)
          return cancelWaiting(draw);
        if (history2.snapshot() !== proof) return sync();
        cancelWaiting(draw);
        void verifyHistorical(draw, current);
      });
    }
    function select(draw, allRows) {
      const rows = allRows ? allRows.filter((row) => draw.codes.includes(row.code)) : draw.codes.map((code) => central2.find(code)).filter(Boolean);
      return rows.length === 1 && normalizeLabel(rows[0].name) === normalizeLabel(draw.name) ? rows[0] : null;
    }
    function show(draw, code, message, source = "", historicalProof = null, historicalGen = null) {
      const view = historicalGen ? history2.view() : central2.view();
      feedback.set(draw, {
        code,
        message,
        source,
        date: view.selectedDate,
        server: view.server,
        historicalProof,
        historicalGen
      });
      sync();
    }
    function historyRowMatches(proof, row) {
      try {
        history2.readRow(proof, row);
        return true;
      } catch {
        return false;
      }
    }
    async function verifyHistorical(draw, row) {
      const { code, el } = row, view = history2.view();
      const generation = history2.generation(view), snap = history2.snapshot(view);
      historicalDiagnostics.set(draw, { code, el, form: view.form, date: view.selectedDate, server: view.server });
      if (!snap || !generation) {
        if (generation && history2.diagnostic(view)?.waiting) rememberClick(draw, row, generation);
        else cancelWaiting(draw);
        feedback.delete(draw);
        sync();
        return;
      }
      if (history2.paintWait(snap, row) && !historyRowMatches(snap, row)) {
        rememberClick(draw, row, generation);
        feedback.delete(draw);
        sync();
        return;
      }
      cancelWaiting(draw);
      if (historicalPending.get(draw) === generation) return;
      const check = () => {
        if (history2.generation() !== generation) throw new Error("context_changed");
        const latest = select(draw, central2.rows());
        if (!latest || latest.code !== code || latest.el !== el)
          throw new Error("row_changed");
        return history2.readRow(snap, latest);
      };
      const report = (message, title) => {
        if (history2.generation() === generation && history2.snapshot() === snap)
          show(draw, code, message, title, snap, generation);
      };
      historicalPending.set(draw, generation);
      try {
        const saved = check();
        const complete = ({ pick3, pick4 }) => /^\d{3}$/.test(pick3) && /^\d{4}$/.test(pick4);
        if (!complete(saved)) return report("Sin n\xFAmeros guardados", "El hist\xF3rico solo verifica una pareja de Picks completa");
        report("Buscando en YouTube\u2026");
        const result = await lookup(generation.date, draw);
        const current = check();
        if (result?.conflict)
          return report("Resultados distintos", "Los videos oficiales no coinciden; no se cambi\xF3 la fila");
        if (youtubeIssue(result)) return report(youtubeIssue(result));
        if (!result || !complete(result))
          return report("Sin resultado verificable", "No pude verificar los dos Picks en YouTube.");
        const source = result.via === "video" ? result.source : result.source + " (" + result.via + ")";
        if (current.pick3 === result.pick3 && current.pick4 === result.pick4)
          return report("Coincide", source + " \xB7 Solo lectura");
        return report("Resultados distintos", "Central no coincide con " + source + "; no se cambi\xF3 la fila");
      } catch (error) {
        if (error.message !== "context_changed") report("Revisa la fila", "Los campos de la fila no coinciden con la respuesta cargada.");
      } finally {
        if (historicalPending.get(draw) === generation) historicalPending.delete(draw);
        sync();
      }
    }
    async function copy(draw) {
      if (pending.has(draw)) return;
      const row = select(draw, central2.rows());
      if (!row) return;
      if (isTennesseePastDate(history2.view().selectedDate))
        return verifyHistorical(draw, row);
      const { code, el } = row, snap = central2.snapshot(), processed = row.processed;
      if (!snap) return show(draw, code, "Pulsa Buscar");
      const sameRow = () => {
        central2.assert(snap);
        const current = select(draw, central2.rows());
        if (!current || current.code !== code || current.el !== el || current.processed !== processed)
          throw new Error("row_changed");
        return current;
      };
      const check = () => {
        const current = sameRow();
        if (central2.rowBlock(code, FIELD_NAMES, snap, processed ? "recheck" : "fill"))
          throw new Error("row_changed");
        return current;
      };
      pending.add(draw);
      try {
        check();
        show(draw, code, "Buscando\u2026");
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
          pick3,
          pick4,
          primera: pick3.slice(-2),
          segunda: pick4.slice(0, 2),
          tercera: pick4.slice(-2)
        };
        const hint = via === "video" ? source : source + " (" + via + ")";
        if (equalFields(current.fields, numbers)) return show(draw, code, "Coincide", hint);
        if (processed) return show(draw, code, "Revisa la fila", hint);
        const work = writeQueue.then(async () => {
          const latest = check();
          if (equalFields(latest.fields, numbers)) return "Coincide";
          return await central2.fill(code, { pick3, pick4 }, snap, sameRow) ? "Copiado" : "Revisa la fila";
        });
        writeQueue = work.catch(() => {
        });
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
      const view = history2.view();
      const historicalMode = isTennesseePastDate(view.selectedDate);
      if (!historicalMode) historicalDiagnostics.clear();
      const historicalGen = historicalMode ? history2.generation(view) : null;
      const historicalProof = historicalMode ? history2.snapshot(view) : null;
      const diagnostic = historicalMode ? history2.diagnostic(view) : null;
      for (const draw of VIDEO_DRAWS) {
        const row = view.active ? select(draw) : null;
        const highlightState = highlights.get(draw);
        if (highlightState && !highlightState.matches(row, view)) highlightState.clear();
        const badge = row && [...row.el.querySelectorAll('[data-slot="badge"]')].find((node) => node.textContent.trim() === row.code);
        if (historicalProof && row) history2.notePaint(historicalProof, row);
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
            if (!event.isTrusted && isTennesseePastDate(history2.view().selectedDate)) return;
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
        const titleAction = historicalMode ? "Compara los Picks guardados sin modificarlos" : "Prellena Pick 3 y Pick 4; no procesa";
        if (ui.button.textContent !== action) ui.button.textContent = action;
        const label2 = action + " " + draw.name;
        if (ui.button.getAttribute("aria-label") !== label2) ui.button.setAttribute("aria-label", label2);
        if (ui.button.title !== titleAction) ui.button.title = titleAction;
        const waiting = waitingClicks.has(draw);
        const loading2 = waiting || pending.has(draw) || historicalGen && historicalPending.get(draw) === historicalGen;
        const canWait = historicalMode && historicalGen && diagnostic?.waiting;
        const disabled = loading2 || row.processed === null || view.busy && !canWait || view.dialog || (historicalMode ? view.server !== "PRINCIPAL" : view.readOnly);
        if (ui.button.disabled !== disabled) ui.button.disabled = disabled;
        const busy = String(loading2);
        if (ui.button.getAttribute("aria-busy") !== busy) ui.button.setAttribute("aria-busy", busy);
        const last = feedback.get(draw);
        let state = last?.code === row.code && last.date === view.selectedDate && last.server === view.server && (!last.historicalProof || last.historicalProof === historicalProof) && (!last.historicalGen || last.historicalGen === historicalGen) ? last : null;
        if (state?.historicalProof && ["Coincide", "Resultados distintos"].includes(state.message)) {
          try {
            history2.readRow(state.historicalProof, row);
          } catch {
            state = null;
          }
        }
        const watched = historicalDiagnostics.get(draw);
        const sameWatch = watched?.code === row.code && watched.el === row.el && watched.form === view.form && watched.date === view.selectedDate && watched.server === view.server;
        if (watched && !sameWatch) historicalDiagnostics.delete(draw);
        const stage = sameWatch ? diagnostic : null;
        const message = historicalMode && view.server !== "PRINCIPAL" ? "Solo PRINCIPAL" : stage?.message ?? (waiting ? "Esperando la fila\u2026" : null) ?? state?.message ?? (row.processed ? "Procesada" : "");
        if (ui.status.textContent !== message) ui.status.textContent = message;
        const title = stage?.title || state?.source || "";
        if (ui.status.title !== title) ui.status.title = title;
      }
    }
    return { sync };
  }

  // src/tennessee-history-fetch.js
  var RESULTS = "/api/loteria/resultadosLoteria2";
  var MAX_REQUEST_TEXT = 16384;
  var MAX_RESPONSE_TEXT = 4e6;
  var safeOwn = (v, key) => Object.prototype.hasOwnProperty.call(v, key);
  function jsonDates(text) {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body) || (text.match(/"fecha"\s*:/g)?.length ?? 0) > 1) throw new Error("request_shape");
    return safeOwn(body, "fecha") ? [body.fecha] : [];
  }
  function bodyDates(body, contentType = "") {
    if (body == null || body === "") return [];
    if (typeof body === "string") {
      if (body.length > MAX_REQUEST_TEXT) throw new Error("request_too_large");
      if (contentType.includes("application/json") || body.trimStart().startsWith("{"))
        return jsonDates(body);
      if (contentType.includes("application/x-www-form-urlencoded") || /^fecha=/i.test(body))
        return new URLSearchParams(body).getAll("fecha");
      throw new Error("request_shape");
    }
    const tag = Object.prototype.toString.call(body);
    if ((tag === "[object FormData]" || tag === "[object URLSearchParams]") && typeof body.getAll === "function") return body.getAll("fecha");
    throw new Error("request_shape");
  }
  async function requestDate(input, options, url, headers) {
    try {
      const query = url.searchParams.getAll("fecha");
      const contentType = headers.get("Content-Type") ?? "";
      let payload;
      if (options?.body != null) payload = bodyDates(options.body, contentType);
      else if (typeof input?.url === "string" && typeof input.clone === "function") {
        const size = Number(headers.get("Content-Length")) || 0;
        if (size > MAX_REQUEST_TEXT || input.bodyUsed) return null;
        const copy = input.clone();
        if (contentType.includes("multipart/form-data") && typeof copy.formData === "function")
          payload = (await copy.formData()).getAll("fecha");
        else payload = bodyDates(await copy.text(), contentType);
      } else payload = [];
      if (query.length > 1 || payload.length > 1) return null;
      const parts = [...query, ...payload];
      if (!parts.length || parts.some((p) => typeof p !== "string")) return null;
      const normalized = parts.map((p) => parseDate(p));
      return normalized[0] && normalized.every((p) => p === normalized[0]) ? normalized[0] : null;
    } catch {
      return null;
    }
  }
  function installTennesseeHistoricalFetch(page, exportToPage, history2) {
    const original = page.fetch;
    if (typeof original !== "function") return false;
    function observe(input, options) {
      let ticket, dateMatch;
      try {
        const origin = new URL(page.location.href).origin;
        const address = typeof input === "string" ? input : input?.url ?? input?.href;
        if (typeof address === "string") {
          const url = new URL(address, page.location.href);
          if (url.origin === origin && url.pathname === RESULTS && !url.username && !url.password) {
            const method = String(options?.method ?? input?.method ?? "GET").toUpperCase();
            const headers = new Headers(options?.headers ?? input?.headers ?? {});
            ticket = history2.reserve({ method, serverId: headers.get("X-Servidor") ?? "" });
            if (ticket) dateMatch = requestDate(input, options, url, headers).then((date) => history2.requestDate(ticket, date), () => history2.requestDate(ticket, null));
          }
        }
      } catch {
      }
      const fail = () => {
        if (dateMatch) void dateMatch.then((ok) => {
          if (ok) history2.result(ticket, null, true);
        }).catch(() => {
        });
      };
      let promise;
      try {
        promise = Reflect.apply(original, this, arguments);
      } catch (error) {
        fail();
        throw error;
      }
      if (ticket && dateMatch) {
        try {
          promise.then(exportToPage((response) => {
            try {
              if (!response.ok) {
                fail();
                return;
              }
              const target = new URL(response.url, page.location.href);
              if (target.origin !== new URL(page.location.href).origin || target.pathname !== RESULTS) {
                fail();
                return;
              }
              const copy = response.clone();
              void dateMatch.then(async (ok) => {
                if (!ok) return;
                try {
                  const text = await copy.text();
                  if (text.length > MAX_RESPONSE_TEXT) throw new Error("response_too_large");
                  history2.result(ticket, JSON.parse(text));
                } catch {
                  history2.result(ticket, null, true);
                }
              }).catch(() => {
              });
            } catch {
              fail();
            }
          }, page), exportToPage(fail, page));
        } catch {
          fail();
        }
      }
      return promise;
    }
    try {
      page.fetch = exportToPage(observe, page);
      return page.fetch !== original;
    } catch {
      return false;
    }
  }

  // src/style.css
  var style_default = ':is([data-diarias-react-lottery], [data-diarias-tn-lottery]) {\n  display: grid !important;\n  grid-template-columns: max-content minmax(1.65rem, 1fr);\n  align-items: center;\n  column-gap: 6px;\n}\n\n:is([data-diarias-react-lottery], [data-diarias-tn-lottery]) > .font-medium {\n  grid-row: 1;\n  grid-column: 1 / -1;\n}\n\n:is([data-diarias-react-lottery], [data-diarias-tn-lottery]) > [data-slot="badge"] {\n  grid-area: 2 / 1;\n  margin-block-start: 0;\n}\n\n:is([data-diarias-react-lottery], [data-diarias-tn-lottery]) > .diarias-react {\n  grid-area: 2 / 2;\n  display: flex;\n  flex-wrap: nowrap;\n  align-items: center;\n  gap: 7px;\n  font-size: 0.69rem;\n}\n\n.diarias-react-button {\n  display: inline-grid;\n  flex: none;\n}\n\n.diarias-react-button:has(button:disabled[aria-describedby]) {\n  cursor: help;\n}\n\n.diarias-react-button > button:disabled[aria-describedby] {\n  pointer-events: none;\n}\n\n.diarias-react button {\n  display: inline-grid;\n  flex: none;\n  place-items: center;\n  width: 1.65rem;\n  height: 1.65rem;\n  padding: 0;\n  border: 1px solid #9dbdb7;\n  border-radius: 6px;\n  background: #eff7f5;\n  color: #25594e;\n  cursor: pointer;\n  transition:\n    background-color 130ms ease-out,\n    border-color 130ms ease-out,\n    color 130ms ease-out;\n}\n\n.diarias-react-icon {\n  position: relative;\n  box-sizing: border-box;\n  width: 11px;\n  height: 11px;\n  border: 1.5px solid currentColor;\n  border-inline-end-color: transparent;\n  border-radius: 50%;\n  transform: rotate(-32deg);\n}\n\n.diarias-react-icon::after {\n  content: "";\n  position: absolute;\n  top: -2px;\n  right: -1px;\n  width: 4px;\n  height: 4px;\n  border-right: 1.5px solid currentColor;\n  border-bottom: 1.5px solid currentColor;\n}\n\n.diarias-react button:hover:not(:disabled, [data-diarias-react-filled]) {\n  border-color: #77a79d;\n  background: #e2f1ed;\n}\n.diarias-react button:focus-visible {\n  outline: 2px solid #248574;\n  outline-offset: 2px;\n}\n.diarias-react button:disabled {\n  opacity: 0.55;\n  cursor: default;\n}\n.diarias-react button[aria-busy="true"] {\n  border-color: #81ada2;\n  background: #e4f2ee;\n  color: #1c6256;\n  cursor: progress;\n  opacity: 1;\n}\n.diarias-react button[aria-busy="true"] .diarias-react-icon {\n  width: 14px;\n  height: 14px;\n  border: 2px solid #a1c8be;\n  border-top-color: currentColor;\n  transform: none;\n  animation: diarias-react-spin 0.86s linear infinite;\n}\n\n.diarias-react button[data-diarias-react-filled] {\n  border-color: #80b39c;\n  background: #e8f5eb;\n  color: #17634f;\n}\n\n.diarias-react button[data-diarias-react-filled] .diarias-react-icon {\n  width: 10px;\n  height: 6px;\n  border: 0;\n  border-left: 2px solid;\n  border-bottom: 2px solid;\n  border-radius: 0;\n  transform: translateY(-1px) rotate(-45deg);\n}\n\n.diarias-react\n  button:is([aria-busy="true"], [data-diarias-react-filled])\n  .diarias-react-icon::after {\n  content: none;\n}\n\n@keyframes diarias-react-spin {\n  to {\n    transform: rotate(1turn);\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .diarias-react button {\n    transition: none;\n  }\n  .diarias-react button[aria-busy="true"] .diarias-react-icon {\n    animation: none;\n  }\n}\n\n.diarias-react [role="status"] {\n  min-inline-size: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.diarias-react [aria-describedby^="diarias-react-source-"] {\n  cursor: help;\n  text-decoration: underline dotted #8797aa;\n  text-underline-offset: 3px;\n}\n\n.diarias-react [aria-describedby^="diarias-react-source-"]:focus-visible {\n  outline: 2px solid #248574;\n  outline-offset: 2px;\n}\n\n.diarias-react-source {\n  position: fixed;\n  inset: auto;\n  margin: 0;\n  padding: 4px 8px;\n  border: 0;\n  border-radius: 5px;\n  background: #25364c;\n  color: #fff;\n  box-shadow: 0 2px 8px #18283929;\n  font-size: 0.72rem;\n  white-space: nowrap;\n}\n\n.diarias-react-source strong {\n  font-weight: 700;\n}\n\n.diarias-react [data-tone="success"] {\n  color: var(--diarias-ok, #17634f);\n}\n.diarias-react [data-tone="warning"] {\n  color: var(--diarias-warning, #80571c);\n}\n.dark .diarias-react {\n  --diarias-ok: #91dbc4;\n  --diarias-warning: #f4ce95;\n}\n\ninput[data-diarias-react-green] {\n  background-color: #d4edda !important;\n  border-color: #28a745 !important;\n  color: #14532d !important;\n}\n\n.diarias-tn button {\n  width: auto;\n  padding-inline: 0.4rem;\n  font: inherit;\n}\n\ninput.diarias-filled {\n  font-weight: 700 !important;\n  transition-property: box-shadow !important;\n}\ninput.diarias-filled.diarias-flash {\n  background-color: #d1fae5 !important;\n  color: #065f46 !important;\n  transition: none !important;\n}\n';

  // src/main.js
  var central = createCentralAdapter(document, window, centralChanged);
  var history = createTennesseeHistory(central, document, centralChanged);
  var buttons = createSalvButtons(central, document, {
    request: GM_xmlhttpRequest,
    parseHtml: (html) => new DOMParser().parseFromString(html, "text/html")
  });
  var tennessee = createVideoButtons(
    central,
    document,
    createVideoLookup({
      request: GM_xmlhttpRequest,
      parseDOM: (source, type) => new DOMParser().parseFromString(source, type)
    }),
    history
  );
  var scheduled = false;
  var observing = typeof unsafeWindow !== "undefined" && typeof exportFunction === "function" && installNativeObserver(
    unsafeWindow,
    (fn, target) => exportFunction(fn, target),
    (event) => {
      history.onLegacy(event);
      central.onNative(event);
    }
  );
  if (observing)
    installTennesseeHistoricalFetch(unsafeWindow, (fn, target) => exportFunction(fn, target), history);
  function centralChanged() {
    history.sync();
    scheduleRender();
  }
  function scheduleRender() {
    if (!observing || scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      buttons.sync();
      tennessee.sync();
    }, 0);
  }
  function start() {
    if (!observing) return;
    const sheet = document.createElement("style");
    sheet.textContent = style_default;
    (document.head || document.documentElement).append(sheet);
    window.addEventListener("popstate", scheduleRender);
    scheduleRender();
  }
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
