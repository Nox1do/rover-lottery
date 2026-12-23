import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { build } from "esbuild";
import { firefox } from "playwright";
import { clockSource } from "../../Mango-react/tests/time.mjs";

const script = await readFile("Diarias-React-Tennessee-0.0.9-test.9.user.js", "utf8");
const mango = await readFile(
  "../Mango-react/Mango-Rover-React.user.js",
  "utf8",
);
const fixtureSource = (
  await readFile("../Mango-react/tests/fixture.jsx", "utf8")
).replace(
  /(<div className="font-medium">\{r\.nombre\}<\/div>\s*<span data-slot="badge">\{r\.abrev\}<\/span>)/,
  '<div className="cursor-default">$1</div>',
).replace(
  "    setValues((local) =>",
  "    const paint = () => setValues((local) =>",
).replace(
  "    previous.current = { date: data.fecha, values: incoming };",
  `    if (window.fxHoldSalvValues) window.releaseSalvValues = paint;
    else paint();
    previous.current = { date: data.fecha, values: incoming };`,
).replace(
  /const body = await fetch\("\/api\/loteria\/resultadosLoteria2", \{[\s\S]*?return r\.json\(\);\n      \}\);/,
  String.raw`const historical = date === "26 oct 2026", mode = historical ? window.fxHistoryTransport : "";
      const fecha = date === "27 oct 2026" ? "10/27/2026" : "10/26/2026";
      const endpoint = "/api/loteria/resultadosLoteria2";
      const headers = mode === "noHeader" ? {} : { "X-Servidor": server === "PRINCIPAL" ? (historical ? window.fxWireId : "1") : "2" };
      if (mode === "early") setBusy(false);
      const opts = { method: "POST", headers, body: JSON.stringify({ fecha }) };
      const loadOne = (mark) => {
        const options = mark ? { ...opts, headers: { ...headers, "X-Fixture-Sequence": mark } } : opts;
        let args = [endpoint, options];
        if (mode === "request" || mode === "requestOverride") {
          const requestOpts = mode === "requestOverride" ? { ...options, body: JSON.stringify({ fecha: "10/25/2026" }) } : options;
          args = [new Request(new URL(endpoint, location.href), requestOpts)];
          if (mode === "requestOverride") args.push({ body: options.body });
        }
        if (mode === "url") args = [new URL(endpoint, location.href), options];
        if (mode === "params") args = [endpoint, { ...options, body: new URLSearchParams({ fecha }) }];
        if (mode === "form") {
          const body = new FormData();
          body.append("fecha", fecha);
          args = [endpoint, { ...options, body }];
        }
        if (mode === "wrongQuery") args = [endpoint + "?fecha=10%2F25%2F2026", options];
        return fetch(...args).then((r) => {
          if (!r.ok) throw Error("load failed");
          return r.json();
        });
      };
      const body = mode === "double"
        ? await Promise.all([loadOne("old"), loadOne("new")]).then((items) => items[1])
        : mode === "cached" ? window.fxCachedHistory : await loadOne();
      if (mode === "lateDom" || mode === "holdDom") {
        setBusy(false);
        await new Promise((resolve) => { if (mode === "holdDom") window.fxReleaseHistoricalPaint = resolve; else setTimeout(resolve, 430); });
      }`,
).replace(
  '<button type="submit" disabled={busy}>',
  '<button type={date === "26 oct 2026" && window.fxHistoryTransport === "button" ? "button" : "submit"} disabled={busy} onClick={(e) => { if(date==="26 oct 2026" && ["click", "clickSubmit", "button"].includes(window.fxHistoryTransport)) { if(window.fxHistoryTransport!=="clickSubmit") e.preventDefault(); load(); } }}>',
).replace(
  "          load();\n        }}",
  '          if (!(date==="26 oct 2026" && window.fxHistoryTransport==="clickSubmit")) load();\n        }}',
);
const fixtureWithServerBinding = fixtureSource.replace(
  '<button title="Servidor cuyos datos se están viendo">',
  '<button title="Servidor cuyos datos se están viendo" data-servidor-id={server === "PRINCIPAL" ? window.fxPrincipalId : "2"}>',
);
const fixture = (
  await build({
    stdin: {
      contents: fixtureWithServerBinding,
      loader: "jsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
  })
).outputFiles[0].text;
const server = createServer((req, res) => {
  const js = req.url === "/fixture.js";
  res.setHeader("Content-Type", js ? "text/javascript" : "text/html");
  res.end(
    js
      ? fixture
      : `<!doctype html><html><head><style>
          tbody td:first-child { min-width: 13rem; }
          [data-slot="badge"] { display: inline-flex; margin-top: 2px; font-size: 10px; }
        </style></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>`,
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await firefox.launch({
  headless: true,
  env: { ...process.env, MOZ_DISABLE_CONTENT_SANDBOX: "1" },
  firefoxUserPrefs: {
    "security.sandbox.content.level": 0,
    "fission.autostart": false,
  },
});
after(async () => {
  await browser.close();
  server.close();
});

function tini(heading = "Martes 27 de octubre") {
  return `<nav aria-label="Resultados por día">
    <a href="/" aria-current="page">Hoy</a><a href="/resultados/2026-10-26/">Lun 26</a>
    </nav><div class="results-head"><h2>${heading}</h2></div>
    <div class="grid"><article><h3>El Salvador</h3>
    <div class="draw-row"><span class="draw-time">11:00 AM</span><span class="ball">00</span></div>
    <div class="draw-row"><span class="draw-time">6:00 PM</span><span class="ball">33</span></div>
    <div class="draw-row"><span class="draw-time">9:00 PM</span><span class="pending">Pendiente</span></div>
    </article></div>`;
}

function apostemos(at = "2026-10-28T02:58:00Z") {
  return `var drawinfofull='${JSON.stringify({
    draw_info: {
      10: {
        last_known_result: { results: "08 ", drawdate: Date.parse(at) },
        display_strings: { es: { lastDrawPeriod: "09:00 p. m." } },
      },
    },
    open_draws: { Diaria: [10] },
  })}';`;
}

function mockUserscript({ sources, delay, withMango, holdApostemos, tnResponses }) {
  window.unsafeWindow = window;
  window.exportFunction = (fn) => fn;
  window.sourceRequests = [];
  window.tnRequests = [];
  window.tnURLs = [];
  window.tnEdits = [];
  for (const type of ["input", "change", "blur"]) document.addEventListener(type, (event) => {
    const code = event.target.closest?.("tr")?.dataset.code;
    if (code?.startsWith("TN-") && (type !== "blur" || event.target.tagName === "INPUT"))
      window.tnEdits.push(type + ":" + code);
  }, true);
  if (withMango) {
    window.GM_getValue = (_key, fallback) => fallback;
    window.GM_setValue = () => {};
    window.GM_registerMenuCommand = () => {};
  }
  window.GM_xmlhttpRequest = ({ url, onload }) => {
    const parsed = new URL(url);
    const host = parsed.host;
    if (host === "www.youtube.com") {
      const key = parsed.pathname === "/watch"
        ? "/watch:" + parsed.searchParams.get("v")
        : parsed.pathname;
      window.tnRequests.push(key);
      window.tnURLs.push(url);
      const response = tnResponses[key];
      const body = typeof response === "string" ? response : response?.body;
      setTimeout(() => onload({
        status: response?.status ?? (body == null ? 503 : 200),
        responseText: body ?? "",
        finalUrl: response?.finalUrl ?? (response?.mobile ? url.replace("//www.youtube.com/", "//m.youtube.com/") : url),
      }), response?.delay ?? 75);
      return;
    }
    if (!Object.hasOwn(sources, host))
      throw Error("Solicitud inesperada " + url);
    sourceRequests.push(host);
    const reply = () =>
      onload({ status: 200, responseText: sources[host], finalUrl: url });
    if (host === "ilottery.loto.sv" && holdApostemos)
      window.releaseApostemos = reply;
    else setTimeout(reply, delay);
  };
}

async function setup(
  t,
  {
    order = [script],
    html = tini(),
    js = apostemos(),
    delay = 350,
    holdApostemos = false,
    processedDraws = {},
    tnResponses = {},
    tnRows = [],
    historicalRows = null,
    historicalNativeDate = null,
    historicalTransport = "",
    historicalPayload = null,
    principalId = "1", historicalWireId = principalId ?? "1", historicalGate = null,
  } = {},
) {
  const page = await browser.newPage();
  const errors = [];
  const publications = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/procesar"))
      publications.push(request.url());
  });
  t.after(async () => {
    try {
      assert.deepEqual(errors, []);
      assert.deepEqual(publications, []);
      assert.equal(await page.evaluate(() => window.processClicks || 0), 0);
    } finally {
      await page.close();
    }
  });
  page.setDefaultTimeout(3000);
  await page.addInitScript({
    content: [
      clockSource(),
      "window.fxHistoryTransport = " + JSON.stringify(historicalTransport) + ";",
      "window.fxPrincipalId = " + JSON.stringify(principalId) + "; window.fxWireId = " + JSON.stringify(historicalWireId) + ";",
      `(${mockUserscript.toString()})(${JSON.stringify({
        sources: { "tini.algorym.cloud": html, "ilottery.loto.sv": js },
        delay,
        withMango: order.includes(mango),
        holdApostemos,
        tnResponses,
      })});`,
      ...order,
    ].join("\n"),
  });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    let body;
    if (url.pathname.endsWith("/dependientes")) body = { reglas: [] };
    else if (url.pathname.endsWith("/revision")) body = { revisiones: [] };
    else if (url.pathname === "/api/loteria/resultadosLoteria2") {
      const request = route.request();
      const raw = request.postData() || "";
      let fecha;
      try { fecha = JSON.parse(raw).fecha; } catch {
        fecha = raw.startsWith("fecha=") ? new URLSearchParams(raw).get("fecha")
          : raw.match(/name="fecha"\r?\n\r?\n([^\r\n]+)/)?.[1];
      }
      if (!fecha) throw Error("fixture sin fecha");
      body = await page.evaluate(
        ({ date, processedDraws }) =>
          makeFixtureData(date, {
            REAL: {
              nombre: "SALV 11AM",
              abrev: "SALV-11AM",
              segunda: "X",
              tercera: "X",
              ...processedDraws["11AM"],
            },
            "NY-AM": {
              nombre: "SALV 9PM",
              abrev: "SALV-9PM",
              ...processedDraws["9PM"],
            },
            "NY-BP": { nombre: "SALV 3PM", abrev: "SALV-3PM" },
          }),
        { date: fecha, processedDraws },
      );
      let selectedRows = fecha === "10/26/2026" && historicalRows ? historicalRows : tnRows;
      const order = request.headers()["x-fixture-sequence"];
      if (order === "old") {
        selectedRows = selectedRows.map((row) => ({ ...row, pick3: "777", primera: "77" }));
        await new Promise((resolve) => setTimeout(resolve, 160));
      }
      if (fecha === "10/26/2026" && historicalGate) await historicalGate;
      if (fecha === "10/26/2026" && historicalPayload) historicalPayload(body);
      if (fecha === "10/26/2026" && historicalNativeDate) body.fecha = historicalNativeDate;
      body.filas.push(...selectedRows.map((row) => ({
        primera: "", segunda: "", tercera: "", pick3: "", pick4: "",
        procesado: false,
        ...row,
      })));
    } else throw Error("Solicitud nativa inesperada " + url);
    await route.fulfill({ json: body });
  });
  await page.goto(origin + "/loteria/resultados/ver");
  await page.getByRole("button", { name: "Buscar" }).click();
  await page.getByRole("button", { name: "Llenar SALV 11AM" }).waitFor();
  // El adaptador exige que se asiente la respuesta de Buscar antes de escribir.
  await page.waitForTimeout(220);
  return page;
}

const button = (page, draw) =>
  page.getByRole("button", { name: `Llenar SALV ${draw}` });
const rowInputs = (page, draw) =>
  page.locator(`tr[data-code="SALV-${draw}"] input`);
const status = (page, draw) =>
  page.locator(`tr[data-code="SALV-${draw}"] [role="status"]`);
const iconStyle = (control, property) =>
  control
    .locator(".diarias-react-icon")
    .evaluate((el, key) => getComputedStyle(el)[key], property);

async function assertInlineButton(page, draw) {
  const layout = await button(page, draw).evaluate((el) => {
    const group = el.closest(".diarias-react");
    const badge = group.previousElementSibling;
    const name = badge.previousElementSibling;
    const buttonBox = el.getBoundingClientRect();
    const badgeBox = badge.getBoundingClientRect();
    return {
      code: badge.textContent.trim(),
      nativeBadge: badge.dataset.slot === "badge",
      onRight: buttonBox.left >= badgeBox.right,
      sameLine:
        buttonBox.top < badgeBox.bottom && buttonBox.bottom > badgeBox.top,
      belowName: buttonBox.top >= name.getBoundingClientRect().bottom,
      insideCell:
        buttonBox.right <= el.closest("td").getBoundingClientRect().right,
    };
  });
  assert.deepEqual(layout, {
    code: `SALV-${draw}`,
    nativeBadge: true,
    onRight: true,
    sameLine: true,
    belowName: true,
    insideCell: true,
  });
}

test("el icono queda al lado del código con estado visible en una columna estrecha", async (t) => {
  const page = await setup(t, {
    js: apostemos("2026-10-27T02:58:00Z"),
    processedDraws: { "11AM": { primera: "17", procesado: true } },
  });
  await page.addStyleTag({
    content: `
      table { table-layout: fixed; width: 760px; }
      thead th:first-child { width: 200px; }
      tbody td:first-child { min-width: 0; white-space: normal; overflow: hidden; }
      td:first-child > .cursor-default { display: block; }
    `,
  });
  await page
    .locator('tr[data-code="SALV-11AM"] [role="status"]', {
      hasText: "Procesada",
    })
    .waitFor();
  assert.equal(await button(page, "11AM").isEnabled(), true);
  await page.locator('tr[data-code="SALV-11AM"] .diarias-react-button').hover();
  assert.equal(
    await page.getByRole("tooltip").textContent(),
    "Fuente no registrada",
  );
  await page.keyboard.press("Escape");
  await button(page, "9PM").click();
  await page.getByText("Sin resultado", { exact: true }).waitFor();
  await assertInlineButton(page, "11AM");
  await assertInlineButton(page, "9PM");
});

test("instalación propia, consultas prioritarias y animación por sorteo", async (t) => {
  const page = await setup(t, { holdApostemos: true });
  assert.match(script, /^\/\/ @name +Diarias React \(Tennessee · Prueba\)$/m);
  assert.match(script, /^\/\/ @version +0\.0\.9-test\.9$/m);
  assert.doesNotMatch(
    script,
    /GM_getValue|mango_react_token|loteriasrovers\.workers\.dev/,
  );
  const am = button(page, "11AM");
  const pm = button(page, "9PM");
  const highlight = page.locator(
    'tr[data-code="SALV-11AM"] input[data-diarias-react-green]',
  );
  const animation = (control) => iconStyle(control, "animationName");
  assert.equal(await button(page, "3PM").count(), 0);
  assert.equal(await am.textContent(), "");
  await assertInlineButton(page, "11AM");
  await assertInlineButton(page, "9PM");
  await am.click();
  assert.equal(await am.getAttribute("aria-busy"), "true");
  assert.equal(await status(page, "11AM").textContent(), "Buscando…");
  assert.equal(await animation(am), "diarias-react-spin");
  assert.equal(await iconStyle(am, "animationDuration"), "0.86s");
  assert.equal(await iconStyle(am, "animationTimingFunction"), "linear");
  assert.equal(await iconStyle(am, "borderTopWidth"), "2px");
  assert.equal(await iconStyle(am, "borderRadius"), "50%");
  assert.equal(await animation(pm), "none");
  await assertInlineButton(page, "11AM");
  await page.getByText("Llenado", { exact: true }).waitFor();
  await status(page, "11AM").hover();
  assert.equal(
    await page.getByRole("tooltip").locator("strong").textContent(),
    "Tini Tiempos",
  );
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("tooltip").count(), 0);
  assert.equal(await am.getAttribute("aria-busy"), "false");
  assert.notEqual(await am.getAttribute("data-diarias-react-filled"), null);
  assert.equal(await iconStyle(am, "borderBottomWidth"), "2px");
  assert.equal(await iconStyle(am, "borderTopWidth"), "0px");
  assert.deepEqual(
    await rowInputs(page, "11AM").evaluateAll((inputs) =>
      inputs.map((el) => el.value),
    ),
    ["00", "X", "X", "", ""],
  );
  assert.equal(await rowInputs(page, "9PM").first().inputValue(), "");
  assert.equal(
    await highlight.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(212, 237, 218)",
  );
  await pm.click();
  await page
    .locator('[role="status"][title="Buscando en Apostemos"]')
    .waitFor();
  assert.equal(await status(page, "9PM").textContent(), "Buscando…");
  assert.equal(await animation(pm), "diarias-react-spin");
  await page.evaluate(() => releaseApostemos());
  await status(page, "9PM").filter({ hasText: "Llenado" }).waitFor();
  await status(page, "9PM").hover();
  assert.equal(
    await page.getByRole("tooltip").locator("strong").textContent(),
    "Apostemos",
  );
  assert.equal(await rowInputs(page, "9PM").first().inputValue(), "08");
  assert.notEqual(
    await rowInputs(page, "9PM")
      .first()
      .getAttribute("data-diarias-react-green"),
    null,
  );
  assert.deepEqual(await page.evaluate(() => sourceRequests), [
    "tini.algorym.cloud",
    "tini.algorym.cloud",
    "ilottery.loto.sv",
  ]);
  await highlight.waitFor({ state: "detached" });
  assert.equal(await am.getAttribute("data-diarias-react-filled"), null);
  assert.equal(await rowInputs(page, "11AM").first().inputValue(), "00");
});

test("Procesada conserva la fuente en negrita al recargar la pestaña", async (t) => {
  const processedDraws = {};
  const page = await setup(t, { processedDraws });
  for (const draw of ["11AM", "9PM"]) {
    await button(page, draw).click();
    await status(page, draw).filter({ hasText: "Llenado" }).waitFor();
  }
  processedDraws["11AM"] = { primera: "00", procesado: true };
  processedDraws["9PM"] = { primera: "08", procesado: true };
  const search = page.getByRole("button", { name: "Buscar", exact: true });
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await search.click();
    for (const [draw, source] of [
      ["11AM", "Tini Tiempos"],
      ["9PM", "Apostemos"],
    ]) {
      const processed = status(page, draw).filter({ hasText: "Procesada" });
      await processed.waitFor();
      const control = button(page, draw);
      assert.equal(await control.isEnabled(), true);
      assert.equal((await control.getAttribute("title")) || "", "");
      const box = await control.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const tip = page.getByRole("tooltip");
      await tip.waitFor();
      assert.equal(await tip.textContent(), source);
      assert.equal(
        await tip
          .locator("strong")
          .evaluate((el) => getComputedStyle(el).fontWeight),
        "700",
      );
      await page.keyboard.press("Escape");
      assert.equal(await tip.count(), 0);
      await processed.focus();
      await tip.waitFor();
      assert.equal(await tip.textContent(), source);
      await page.keyboard.press("Escape");
    }
  }
  assert.deepEqual(await page.evaluate(() => sourceRequests), []);
  processedDraws["9PM"].primera = "09";
  await search.click();
  await rowInputs(page, "9PM")
    .first()
    .and(page.locator('input[value="09"]'))
    .waitFor();
  await page
    .locator("#diarias-react-source-SALV-9PM strong", {
      hasText: "Fuente no registrada",
    })
    .waitFor({ state: "attached" });
  await status(page, "9PM").hover();
  assert.equal(
    await page.getByRole("tooltip").textContent(),
    "Fuente no registrada",
  );
  assert.equal(await status(page, "9PM").textContent(), "Procesada");
});


test("SALV: durante el repintado al recargar no inventa ni descarta la fuente; el tooltip abierto sigue la casilla", async (t) => {
  const processedDraws = {};
  const page = await setup(t, { processedDraws });
  await button(page, "11AM").click();
  await status(page, "11AM").filter({ hasText: "Llenado" }).waitFor();
  processedDraws["11AM"] = { primera: "00", procesado: true };
  await page.addInitScript(() => { window.fxHoldSalvValues = true; });
  await page.reload();
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.waitForFunction(() => typeof window.releaseSalvValues === "function");
  await status(page, "11AM").filter({ hasText: "Procesada" }).hover();
  const tip = page.getByRole("tooltip").locator("strong");
  assert.equal(await rowInputs(page, "11AM").first().inputValue(), "");
  assert.equal(await tip.textContent(), "Fuente sin confirmar");
  await page.evaluate(() => window.releaseSalvValues());
  await tip.filter({ hasText: /^Tini Tiempos$/ }).waitFor();
  assert.equal(await rowInputs(page, "11AM").first().inputValue(), "00");
  assert.deepEqual(await page.evaluate(() => window.sourceRequests), []);
});

test("SALV: al abrir con el teclado o el puntero relee la casilla, aunque solo cambie su propiedad value", async (t) => {
  const processedDraws = { "11AM": { primera: "00", procesado: true } };
  const page = await setup(t, { processedDraws });
  await page.evaluate(() => sessionStorage.setItem("diarias-react.sources.v1",
    JSON.stringify({"SALV-11AM": {server:"PRINCIPAL", date:"2026-10-27", value:"00", source:"Tini Tiempos"}})));
  await page.reload();
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  const label = page.locator("#diarias-react-source-SALV-11AM strong");
  await label.filter({hasText:/^Tini Tiempos$/}).waitFor({state:"attached"});
  // A property-only repaint does not fire input/change or reflect an HTML attribute.
  for (const [event, value, expected] of [["focus","01","Fuente no registrada"], ["pointerenter","00","Tini Tiempos"]]) {
    const actual = await status(page,"11AM").evaluate((el, {event, value}) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el.closest("tr").querySelector("input"), value);
      if(event === "focus") el.focus(); else el.dispatchEvent(new PointerEvent(event));
      const tip = document.querySelector("#diarias-react-source-SALV-11AM");
      return tip.matches(":popover-open") ? tip.textContent : null;
    }, {event, value});
    assert.equal(actual,expected);
    await page.keyboard.press("Escape");
  }
  assert.deepEqual(await page.evaluate(() => window.sourceRequests), []);
});

test("SALV: registros de otra fecha, código, servidor o fuente desconocida nunca atribuyen el mismo número", async (t) => {
  const page = await setup(t, { processedDraws: { "11AM": { primera:"00", procesado:true }, "9PM": {primera:"00",procesado:true} } });
  for(const [code, fields] of [
    ["SALV-11AM",{date:"2026-10-26"}], ["SALV-9PM",{}],
    ["SALV-11AM",{server:"SECUNDARIO"}], ["SALV-11AM",{source:"Origen sin verificar"}],
  ]) {
    await page.evaluate(({code, fields}) => sessionStorage.setItem("diarias-react.sources.v1", JSON.stringify({
      [code]:{server:"PRINCIPAL", date:"2026-10-27",value:"00",source:"Tini Tiempos",...fields}
    })),{code, fields});
    await page.reload();
    await page.getByRole("button",{name:"Buscar", exact:true}).click();
    await status(page,"11AM").filter({hasText:"Procesada"}).hover();
    assert.equal(await page.getByRole("tooltip").locator("strong").textContent(),"Fuente no registrada");
    assert.deepEqual(await page.evaluate(()=>window.sourceRequests), []);
  }
});

test("SALV: una verificación temporal no acredita el mismo número en otro servidor", async (t) => {
  const processedDraws = { "11AM": { primera: "00", procesado: true } };
  const page = await setup(t, { processedDraws });
  await button(page,"11AM").click();
  await status(page,"11AM").filter({hasText:"Coincide"}).waitFor();
  await page.evaluate(() => window.fx.setServer("SECUNDARIO"));
  await page.locator('button[title="Servidor cuyos datos se están viendo"] .truncate').filter({hasText:"SECUNDARIO"}).waitFor();
  await status(page,"11AM").hover();
  assert.equal(await page.getByRole("tooltip").textContent(),"Fuente no registrada");
  assert.deepEqual(await page.evaluate(()=>window.sourceRequests), ["tini.algorym.cloud"]);
});

test("se puede consultar una fila procesada y preparar la corrección sin publicar", async (t) => {
  const processedDraws = {
    "11AM": { primera: "00", procesado: true },
    "9PM": { primera: "09", procesado: true },
  };
  const page = await setup(t, { processedDraws });
  await button(page, "11AM").click();
  await status(page, "11AM").filter({ hasText: "Coincide" }).waitFor();
  await status(page, "11AM").hover();
  assert.equal(
    await page.getByRole("tooltip").textContent(),
    "Verificado en Tini Tiempos",
  );
  await page.keyboard.press("Escape");
  assert.equal(await rowInputs(page, "11AM").first().inputValue(), "00");
  await button(page, "9PM").click();
  await status(page, "9PM").filter({ hasText: "Llenado" }).waitFor();
  assert.equal(await rowInputs(page, "9PM").first().inputValue(), "08");
  assert.notEqual(
    await rowInputs(page, "9PM")
      .first()
      .getAttribute("data-diarias-react-green"),
    null,
  );
  processedDraws["9PM"].primera = "08";
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await status(page, "9PM").filter({ hasText: "Procesada" }).waitFor();
  await button(page, "9PM").click();
  await status(page, "9PM").filter({ hasText: "Coincide" }).waitFor();
  assert.equal(await rowInputs(page, "9PM").first().inputValue(), "08");
});

for (const [label, order] of [
  ["Mango antes", [mango, script]],
  ["Mango después", [script, mango]],
]) {
  test(`compatible con Mango React 0.1.11 · ${label}`, async (t) => {
    const page = await setup(t, { order });
    const am = button(page, "11AM");
    assert.equal(await am.count(), 1);
    await am.click();
    await page.getByText("Llenado", { exact: true }).waitFor();
    assert.equal(await rowInputs(page, "11AM").first().inputValue(), "00");
    assert.notEqual(
      await rowInputs(page, "11AM")
        .first()
        .getAttribute("data-diarias-react-green"),
      null,
    );
    assert.equal(
      await rowInputs(page, "11AM")
        .first()
        .getAttribute("data-mango-react-visual"),
      null,
    );
  });
}

test("fecha u horario incompatible, sin relleno y con movimiento reducido", async (t) => {
  const page = await setup(t, {
    html: tini("Lunes 26 de octubre"),
    js: apostemos("2026-10-27T02:58:00Z"),
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const am = button(page, "11AM");
  await am.click();
  assert.equal(await am.getAttribute("aria-busy"), "true");
  assert.equal(await iconStyle(am, "animationName"), "none");
  assert.equal(await iconStyle(am, "borderRadius"), "50%");
  await page.getByText("Sin resultado", { exact: true }).waitFor();
  assert.equal(await rowInputs(page, "11AM").first().inputValue(), "");
  assert.equal(await page.locator("[data-diarias-react-green]").count(), 0);
});

test("cambiar de fecha durante la consulta cancela el llenado", async (t) => {
  const page = await setup(t, { delay: 600 });
  await button(page, "11AM").click();
  await page.getByText("Buscando…", { exact: true }).waitFor();
  await page.evaluate(() => fx.setDate("26 oct 2026"));
  await page.getByText("Pulsa Buscar", { exact: true }).waitFor();
  assert.equal(await rowInputs(page, "11AM").first().inputValue(), "");
  assert.equal(await page.locator("[data-diarias-react-green]").count(), 0);
});

const tnList = "/channel/UCjZL1HBaSxyhUs4ASqfuRrQ/videos";
const tnRss = "/feeds/videos.xml";
const tnRows = [
  { abrev: "TN-AM", nombre: "Tennessee Morning" },
  { abrev: "TN-MD", nombre: "Tennessee Midday" },
  { abrev: "TN-EVEN", nombre: "Tennessee Evening" },
  { abrev: "TN-OTHER", nombre: "Tennessee Evening" },
];
const tnIds = {
  Morning: "morning0123",
  Midday: "midday01234",
  Evening: "evening0123",
};
const tnTitle = (turn, date = "10/27/2026") =>
  "Tennessee Lottery " + turn + "_C3_C4_WB " + date;
const tnDescription = "Cash3_WildBall (0) (1) (2) (9)\nCash4_WildBall (0) (0) (3) (4) (8)";
const htmlData = (name, value) =>
  "<script>var " + name + " = " + JSON.stringify(value) + ";</script>";
function tnCatalog() {
  // Both current lockup and the older renderer appear; a repeated video ID
  // must not be mistaken for two competing titles.
  return htmlData("ytInitialData", {
    contents: [
      { videoRenderer: { videoId: tnIds.Morning, title: { runs: [{ text: tnTitle("Morning") }] } } },
      { gridVideoRenderer: { videoId: tnIds.Morning, title: { simpleText: tnTitle("Morning") } } },
      { lockupViewModel: {
        contentId: tnIds.Midday,
        metadata: { lockupMetadataViewModel: { title: { content: tnTitle("Midday") } } },
      } },
      { compactVideoRenderer: { videoId: tnIds.Evening, title: { simpleText: tnTitle("Evening") } } },
    ],
    irrelevant: "Text with braces } and an escaped \" quote",
  });
}
const tnWatch = (turn, shortDescription = tnDescription, title = tnTitle(turn)) =>
  htmlData("ytInitialPlayerResponse", { videoDetails: {
    videoId: tnIds[turn], channelId: "UCjZL1HBaSxyhUs4ASqfuRrQ", title, shortDescription,
  } });
const tnControl = (page, turn) =>
  page.getByRole("button", { name: "Copiar Tennessee " + turn, exact: true });
const tnValues = (page, code) =>
  page.locator('tr[data-code="' + code + '"] input')
    .evaluateAll((inputs) => inputs.map((input) => input.value));
const tnStatus = (page, code) =>
  page.locator('tr[data-code="' + code + '"] [role="status"]');

test("Tennessee: tres turnos copian al formulario correcto, con ceros y sin Wild Ball ni publicación", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    ["/watch:" + tnIds.Morning]: tnWatch("Morning"),
    ["/watch:" + tnIds.Midday]: tnWatch("Midday", "Cash3_WildBall (0) (2) (3) (9)\nCash4_WildBall (0) (1) (3) (4) (8)"),
    ["/watch:" + tnIds.Evening]: tnWatch("Evening", "") +
      '<meta name="description" content="Cash3_WildBall (0) (3) (4) (9) Cash4_WildBall (0) (2) (3) (4) (8)">',
  } });
  assert.deepEqual(await page.evaluate(() => window.tnRequests), []);
  assert.equal(await tnControl(page, "Morning").count(), 1);
  assert.equal(await tnControl(page, "Evening").count(), 1); // no button on the unrelated code
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('button[aria-label^="Copiar Tennessee"]')) b.click();
  });
  for (const code of ["TN-AM", "TN-MD", "TN-EVEN"])
    await tnStatus(page, code).filter({ hasText: "Copiado" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-AM"), ["12", "00", "34", "012", "0034"]);
  assert.deepEqual(await tnValues(page, "TN-MD"), ["23", "01", "34", "023", "0134"]);
  assert.deepEqual(await tnValues(page, "TN-EVEN"), ["34", "02", "34", "034", "0234"]);
  assert.deepEqual(await tnValues(page, "TN-OTHER"), ["", "", "", "", ""]);
  const requests = await page.evaluate(() => window.tnRequests);
  assert.equal(requests.filter((x) => x === tnList).length, 1);
  assert.equal(requests.filter((x) => x === tnPlaylist).length, 1);
  assert.equal(requests.length, 5);
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Coincide" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.tnRequests), requests);
});

test("Tennessee: cae a RSS oficial por falta de video utilizable y cruza fecha y turno del título", async (t) => {
  const xml = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/"><yt:channelId>UCjZL1HBaSxyhUs4ASqfuRrQ</yt:channelId>' +
    '<entry><yt:channelId>UCjZL1HBaSxyhUs4ASqfuRrQ</yt:channelId><yt:videoId>morning0123</yt:videoId><title>' + tnTitle("Morning", "10/26/2026") + '</title><media:group><media:description>' + tnDescription + '</media:description></media:group></entry>' +
    '<entry><yt:channelId>UCjZL1HBaSxyhUs4ASqfuRrQ</yt:channelId><yt:videoId>midday01234</yt:videoId><title>' + tnTitle("Midday") + '</title><summary>' + tnDescription + '</summary></entry>' +
    '<entry><yt:channelId>UCjZL1HBaSxyhUs4ASqfuRrQ</yt:channelId><yt:videoId>evening0123</yt:videoId><title>' + tnTitle("Evening") + '</title><media:group><media:description>Cash3_WildBall (0) (8) (7) (9) Cash4_WildBall (0) (4) (5) (6) (8)</media:description></media:group></entry></feed>';
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    ["/watch:" + tnIds.Evening]: { status: 503 },
    [tnRss]: xml,
  } });
  await tnControl(page, "Evening").click();
  await tnStatus(page, "TN-EVEN").filter({ hasText: "Copiado" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-EVEN"), ["87", "04", "56", "087", "0456"]);
  assert.deepEqual(await page.evaluate(() => window.tnRequests), [tnList, tnPlaylist, "/watch:" + tnIds.Evening, tnRss]);
});

test("Tennessee: no escribe con números parciales o fecha del video incompatible; permite reintentar", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    ["/watch:" + tnIds.Morning]: tnWatch("Morning", "Cash3_WildBall (0) (1) (2) (9)"),
    ["/watch:" + tnIds.Midday]: tnWatch("Midday", tnDescription, tnTitle("Midday", "10/26/2026")),
  } });
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Sin resultado" }).waitFor();
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Sin resultado" }).waitFor();
  await tnControl(page, "Midday").click();
  await tnStatus(page, "TN-MD").filter({ hasText: "Sin resultado" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-AM"), ["", "", "", "", ""]);
  assert.deepEqual(await tnValues(page, "TN-MD"), ["", "", "", "", ""]);
  const requests = await page.evaluate(() => window.tnRequests);
  assert.equal(requests.filter((x) => x === "/watch:" + tnIds.Morning).length, 2);
});

test("Tennessee: si cambia la fecha mientras llega YouTube no modifica Central", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    ["/watch:" + tnIds.Morning]: { body: tnWatch("Morning"), delay: 600 },
  } });
  await tnControl(page, "Morning").click();
  await page.waitForFunction(() => window.tnRequests.includes("/watch:morning0123"));
  await page.evaluate(() => fx.setDate("26 oct 2026"));
  await tnStatus(page, "TN-AM").filter({ hasText: "Pulsa Buscar" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-AM"), ["", "", "", "", ""]);
});

test("Tennessee: el alias TN-MORNING funciona solo cuando es unívoco y no llena una fila procesada distinta", async (t) => {
  const ambiguous = await setup(t, { tnRows: [
    ...tnRows, { abrev: "TN-MORNING", nombre: "Tennessee Morning" },
  ] });
  assert.equal(await tnControl(ambiguous, "Morning").count(), 0);
  const processed = await setup(t, {
    tnRows: [{ abrev: "TN-MORNING", nombre: "Tennessee Morning", procesado: true,
      primera: "11", segunda: "11", tercera: "11", pick3: "111", pick4: "1111" }],
    tnResponses: { [tnList]: tnCatalog(), ["/watch:" + tnIds.Morning]: tnWatch("Morning") },
  });
  await tnControl(processed, "Morning").click();
  await tnStatus(processed, "TN-MORNING").filter({ hasText: "Revisa la fila" }).waitFor();
  assert.deepEqual(await tnValues(processed, "TN-MORNING"), ["11", "11", "11", "111", "1111"]);
});

const tnPlaylist = "/playlist";
const tnPlaylistId = "PLB3Zvld5S8iHIjRB3ZJSVmV-oDnGxghAx";
const tnOfficialChannel = "UCjZL1HBaSxyhUs4ASqfuRrQ";
const tnPlaylistMorning = "playmorn012";
const tnPlaylistMidday = "playmday012";
function playlistCatalogue(entries, owner = tnOfficialChannel) {
  // Same contents/sidebar layout and lockup rendering observed on YouTube.
  return htmlData("ytInitialData", {
    metadata: { playlistMetadataRenderer: { title: "Cash 3 & Cash 4 Drawings" } },
    sidebar: { playlistSidebarRenderer: { items: [
      { playlistSidebarSecondaryInfoRenderer: { videoOwner: { videoOwnerRenderer: {
        navigationEndpoint: { browseEndpoint: { browseId: owner } },
      } } } },
    ] } },
    contents: { twoColumnBrowseResultsRenderer: { tabs: [
      { tabRenderer: { selected: true, content: { sectionListRenderer: { contents: [
        { itemSectionRenderer: { contents: entries.map(({ id, title }) =>
          ({ lockupViewModel: {
            contentId: id, contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
            metadata: { lockupMetadataViewModel: { title: { content: title } } },
          } })),
        } },
      ] } } } },
    ] } },
  });
}
function playlistWatch(turn, id, description = tnDescription, owner = tnOfficialChannel) {
  return htmlData("ytInitialPlayerResponse", { videoDetails: {
    videoId: id, channelId: owner, title: tnTitle(turn), shortDescription: description,
  } });
}
function morningRss() {
  return '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/"><yt:channelId>UCjZL1HBaSxyhUs4ASqfuRrQ</yt:channelId>' +
    '<entry><yt:channelId>UCjZL1HBaSxyhUs4ASqfuRrQ</yt:channelId><yt:videoId>morning0123</yt:videoId><title>' + tnTitle("Morning") +
    '</title><media:group><media:description>' + tnDescription + '</media:description></media:group></entry></feed>';
}

test("playlist: prellena desde la lista oficial aunque falle la página principal", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: { status: 503 },
    [tnPlaylist]: playlistCatalogue([
      { id: tnIds.Morning, title: tnTitle("Morning", "10/26/2026") },
      { id: tnPlaylistMorning, title: tnTitle("Morning") },
    ]),
    ["/watch:" + tnPlaylistMorning]: playlistWatch("Morning", tnPlaylistMorning),
  } });
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Copiado" }).waitFor({timeout:1500});
  assert.deepEqual(await tnValues(page, "TN-AM"), ["12", "00", "34", "012", "0034"]);
  assert.match(await tnStatus(page, "TN-AM").getAttribute("title"), /playlist/i);
  const requests = await page.evaluate(() => window.tnRequests);
  assert.deepEqual(requests, [tnList, tnPlaylist, "/watch:" + tnPlaylistMorning]);
  const urls = await page.evaluate(() => window.tnURLs);
  const url = new URL(urls.find((x) => new URL(x).pathname === tnPlaylist));
  assert.equal(url.searchParams.get("list"), tnPlaylistId);
  assert.equal(url.searchParams.has("si"), false);
});

test("playlist: un mismo ID de los dos catálogos se descarga una vez y se mantiene origen principal", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    [tnPlaylist]: playlistCatalogue([
      { id: tnIds.Morning, title: tnTitle("Morning") },
      { id: tnIds.Midday, title: tnTitle("Midday") },
    ]),
    ["/watch:" + tnIds.Morning]: tnWatch("Morning"),
    ["/watch:" + tnIds.Midday]: tnWatch("Midday"),
  } });
  await page.evaluate(() => {
    document.querySelector('button[aria-label="Copiar Tennessee Morning"]').click();
    document.querySelector('button[aria-label="Copiar Tennessee Midday"]').click();
  });
  for (const code of ["TN-AM", "TN-MD"]) {
    await tnStatus(page, code).filter({ hasText: "Copiado" }).waitFor();
    assert.doesNotMatch(await tnStatus(page, code).getAttribute("title"), /playlist|RSS/i);
  }
  const requests = await page.evaluate(() => window.tnRequests);
  assert.deepEqual(requests.slice().sort(), [
    tnList, tnPlaylist, "/watch:" + tnIds.Morning, "/watch:" + tnIds.Midday,
  ].sort());
});

test("playlist: dos videos oficiales distintos llenan solo si coinciden, si discrepan no tocan la fila", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    [tnPlaylist]: playlistCatalogue([
      { id: tnPlaylistMorning, title: tnTitle("Morning") },
      { id: tnPlaylistMidday, title: tnTitle("Midday") },
    ]),
    ["/watch:" + tnIds.Morning]: tnWatch("Morning"),
    ["/watch:" + tnIds.Midday]: tnWatch("Midday"),
    ["/watch:" + tnPlaylistMorning]: playlistWatch("Morning", tnPlaylistMorning,
      "Cash3_WildBall (9)(1)(2)(9) Cash4_WildBall (0)(0)(3)(4)(8)"),
    ["/watch:" + tnPlaylistMidday]: playlistWatch("Midday", tnPlaylistMidday),
  } });
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Resultados distintos" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-AM"), ["", "", "", "", ""]);
  await tnControl(page, "Midday").click();
  await tnStatus(page, "TN-MD").filter({ hasText: "Copiado" }).waitFor();
  assert.doesNotMatch(await tnStatus(page, "TN-MD").getAttribute("title"), /playlist/i);
  assert.deepEqual(await tnValues(page, "TN-MD"), ["12", "00", "34", "012", "0034"]);
});

test("playlist: un video ajeno o una lista sin dueño oficial no llena por sí solo", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: { status: 503 },
    [tnPlaylist]: playlistCatalogue([{ id: tnPlaylistMorning, title: tnTitle("Morning") }]),
    ["/watch:" + tnPlaylistMorning]: playlistWatch("Morning", tnPlaylistMorning, tnDescription, "UC0000000000000000000000"),
  } });
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Sin resultado" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-AM"), ["", "", "", "", ""]);
  const wrongOwner = await setup(t, { tnRows, tnResponses: {
    [tnList]: { status: 503 },
    [tnPlaylist]: playlistCatalogue([{ id: tnPlaylistMorning, title: tnTitle("Morning") }], "UC0000000000000000000000"),
    ["/watch:" + tnPlaylistMorning]: playlistWatch("Morning", tnPlaylistMorning),
    [tnRss]: morningRss(),
  } });
  await tnControl(wrongOwner, "Morning").click();
  await tnStatus(wrongOwner, "TN-AM").filter({ hasText: "Copiado" }).waitFor();
  assert.match(await tnStatus(wrongOwner, "TN-AM").getAttribute("title"), /RSS/);
  assert.deepEqual(await wrongOwner.evaluate(() => window.tnRequests), [tnList, tnPlaylist, tnRss]);
});

test("playlist: HTML malformado no bloquea el respaldo RSS oficial", async (t) => {
  const page = await setup(t, { tnRows, tnResponses: {
    [tnList]: tnCatalog(),
    [tnPlaylist]: '<script>var ytInitialData = {"metadata": {</script>',
    ["/watch:" + tnIds.Morning]: { status: 503 },
    [tnRss]: morningRss(),
  } });
  await tnControl(page, "Morning").click();
  await tnStatus(page, "TN-AM").filter({ hasText: "Copiado" }).waitFor();
  assert.match(await tnStatus(page, "TN-AM").getAttribute("title"), /RSS/);
  assert.deepEqual(await tnValues(page, "TN-AM"), ["12", "00", "34", "012", "0034"]);
  assert.deepEqual(await page.evaluate(() => window.tnRequests), [
    tnList, tnPlaylist, "/watch:" + tnIds.Morning, tnRss,
  ]);
});

const tnYesterdayDate = "10/26/2026";
const tnHistoricalIds = { Morning: "oldmorning1", Midday: "oldmidday01", Evening: "oldevening1" };
const oldRows = [
  { abrev: "TN-MORNING", nombre: "Tennessee Morning", procesado: true,
    primera: "12", segunda: "00", tercera: "34", pick3: "012", pick4: "0034" },
  { abrev: "TN-MD", nombre: "Tennessee Midday", procesado: true,
    primera: "23", segunda: "00", tercera: "34", pick3: "123", pick4: "0034" },
];
function tnLookupYesterday(delay = 0) {
  return {
    [tnList]: htmlData("ytInitialData", { contents: [
      ...Object.entries(tnHistoricalIds).map(([turn, videoId]) =>
        ({ videoRenderer: { videoId, title: { simpleText: tnTitle(turn, tnYesterdayDate) } } })),
      { videoRenderer: { videoId: tnIds.Morning, title: { simpleText: tnTitle("Morning") } } },
    ] }),
    ...Object.fromEntries(Object.entries(tnHistoricalIds).map(([turn, id]) => [
      "/watch:" + id,
      {
        delay,
        body: htmlData("ytInitialPlayerResponse", { videoDetails: {
          channelId: tnOfficialChannel, videoId: id, title: tnTitle(turn, tnYesterdayDate),
          shortDescription: tnDescription,
        } }),
      },
    ])),
  };
}
const tnHistoricalControl = (page, turn) =>
  page.getByRole("button", { name: "Verificar Tennessee " + turn, exact: true });
const tnAction = (page, turn) =>
  page.getByRole("button", { name: new RegExp("^(Copiar|Verificar) Tennessee " + turn + "$") });
async function changeToYesterday(page, search = true) {
  await page.evaluate(() => fx.setDate("26 oct 2026"));
  await page.getByRole("button", { name: "26 oct 2026", exact: true }).waitFor();
  if (search) {
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    // Preserve UI/native event ordering of existing tests.
    await page.waitForTimeout(220);
  }
}

test("histórico: Buscar permite verificar coincidencia y diferencia sin copiar ni escribir", async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday() });
  await changeToYesterday(page);
  await tnAction(page, "Morning").click();
  const morningStatus = tnStatus(page, "TN-MORNING").filter({ hasText: /^(Coincide|Pulsa Buscar)$/ });
  await morningStatus.waitFor();
  assert.equal(await morningStatus.textContent(), "Coincide");
  assert.equal(await tnHistoricalControl(page, "Morning").count(), 1);
  await tnHistoricalControl(page, "Midday").click();
  await tnStatus(page, "TN-MD").filter({ hasText: "Resultados distintos" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-MORNING"), ["12", "00", "34", "012", "0034"]);
  assert.deepEqual(await tnValues(page, "TN-MD"), ["23", "00", "34", "123", "0034"]);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
  const requests = await page.evaluate(() => tnRequests);
  assert.ok(requests.includes("/watch:" + tnHistoricalIds.Morning));
  assert.ok(!requests.includes("/watch:" + tnIds.Morning));
});

test("histórico: no consulta sin Buscar o con una fecha de respuesta distinta", async (t) => {
  const page = await setup(t, {
    tnRows: oldRows, historicalRows: oldRows,
    historicalNativeDate: "10/25/2026", tnResponses: tnLookupYesterday(),
  });
  await changeToYesterday(page, false);
  await tnHistoricalControl(page, "Morning").click();
  await tnStatus(page, "TN-MORNING").filter({ hasText: "Pulsa Buscar" }).waitFor();
  assert.deepEqual(await page.evaluate(() => tnRequests), []);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.waitForTimeout(220);
  await tnHistoricalControl(page, "Morning").click();
  const warning = tnStatus(page, "TN-MORNING").filter({ hasText: "No pude comprobar la carga" });
  await warning.waitFor();
  assert.match(await warning.getAttribute("title"), /respuesta no confirmó la fecha/i);
  assert.deepEqual(await page.evaluate(() => tnRequests), []);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

test("histórico: si cambia de fecha durante la consulta no muestra una coincidencia vieja", async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday(650) });
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  await page.waitForFunction(() => tnRequests.includes("/watch:oldmorning1"));
  await page.evaluate(() => fx.setDate("27 oct 2026"));
  // Let the abandoned yesterday response arrive after returning to today.
  await page.waitForTimeout(720);
  assert.equal(await tnStatus(page, "TN-MORNING").filter({ hasText: /Coincide|Pulsa Buscar/ }).count(), 0);
  assert.deepEqual(await tnValues(page, "TN-MORNING"), ["12", "00", "34", "012", "0034"]);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

test("histórico: un campo que cambió en pantalla deja de probar el guardado", async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday(650) });
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  await page.waitForFunction(() => tnRequests.includes("/watch:oldmorning1"));
  await page.evaluate(() => fx.values("TN-MORNING", { pick3: "333" }));
  await tnStatus(page, "TN-MORNING").filter({ hasText: "Revisa la fila" }).waitFor();
  assert.deepEqual(await tnValues(page, "TN-MORNING"), ["12", "00", "34", "333", "0034"]);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

test("histórico: permite comprobar una vista bloqueada contra edición, pero no otro servidor", async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday() });
  await page.evaluate(() => fx.setReadOnly(true));
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  await tnStatus(page, "TN-MORNING").filter({ hasText: "Coincide" }).waitFor();
  const requests = await page.evaluate(() => tnRequests);
  await page.evaluate(() => fx.setServer("SECUNDARIO"));
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.waitForTimeout(220);
  assert.equal(await tnHistoricalControl(page, "Morning").isEnabled(), false);
  assert.equal(await tnStatus(page, "TN-MORNING").filter({ hasText: "Coincide" }).count(), 0);
  assert.deepEqual(await page.evaluate(() => tnRequests), requests);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

for (const mode of ["click", "clickSubmit", "button", "request", "requestOverride", "url", "form", "params", "double", "lateDom"]) {
  test("histórico realista: Buscar " + mode + " autoriza una comparación sin edición", async (t) => {
    const ready = mode === "lateDom" ? [{ ...oldRows[0], primera: "77", pick3: "777" }, oldRows[1]] : oldRows;
    const page = await setup(t, {
      tnRows: ready, historicalRows: oldRows, historicalTransport: mode, tnResponses: tnLookupYesterday(),
    });
    await changeToYesterday(page);
    if (mode === "lateDom")
      await page.locator('tr[data-code="TN-MORNING"] input').nth(3).and(page.locator('input[value="012"]')).waitFor();
    await tnAction(page, "Morning").click();
    const result = tnStatus(page, "TN-MORNING").filter({ hasText: /^(Coincide|Pulsa Buscar|No pude comprobar la carga)$/ });
    await result.waitFor();
    const why = await result.getAttribute("title");
    const requestShape = mode === "request" && await page.evaluate(() => {
      const req = new Request(location.href, { method: "POST", body: JSON.stringify({ fecha: "10/26/2026" }) });
      return { url: typeof req.url, body: !!req.body, clone: typeof req.clone,
        used: req.bodyUsed, contentType: req.headers.get("Content-Type") };
    });
    assert.equal(await result.textContent(), "Coincide", (why || "") + " " + JSON.stringify(requestShape));
    assert.deepEqual(await tnValues(page, "TN-MORNING"), ["12", "00", "34", "012", "0034"]);
    const requests = await page.evaluate(() => tnRequests);
    assert.equal(requests.filter((x) => x === "/watch:" + tnHistoricalIds.Morning).length, 1);
    assert.ok(!requests.includes("/watch:" + tnIds.Morning));
    assert.deepEqual(await page.evaluate(() => tnEdits), []);
  });
}

for (const [mode, reason] of [["noHeader", /servidor consistente/i], ["wrongQuery", /consulta pidiera la fecha/i]]) {
  test("histórico realista: gate rechazado sin consultar YouTube (" + mode + ")", async (t) => {
    const page = await setup(t, {
      tnRows: oldRows, historicalRows: oldRows, historicalTransport: mode, tnResponses: tnLookupYesterday(),
    });
    await changeToYesterday(page);
    await tnHistoricalControl(page, "Morning").click();
    const status = tnStatus(page, "TN-MORNING").filter({ hasText: "No pude comprobar la carga" });
    await status.waitFor();
    assert.match(await status.getAttribute("title"), reason);
    assert.deepEqual(await page.evaluate(() => tnRequests), []);
    assert.deepEqual(await page.evaluate(() => tnEdits), []);
    assert.deepEqual(await tnValues(page, "TN-MORNING"), ["12", "00", "34", "012", "0034"]);
  });
}

test("histórico realista: la tabla de caché sin fetch no prueba la fecha seleccionada", async (t) => {
  const page = await setup(t, {
    tnRows: oldRows, historicalRows: oldRows, historicalTransport: "cached", tnResponses: tnLookupYesterday(),
  });
  await page.evaluate((rows) => {
    window.fxCachedHistory = { fecha: "10/26/2026", filas: rows };
  }, oldRows);
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  await tnStatus(page, "TN-MORNING").filter({ hasText: "Cargando Central" }).waitFor();
  const status = tnStatus(page, "TN-MORNING").filter({ hasText: "No pude comprobar la carga" });
  await status.waitFor({ timeout: 6500 });
  assert.match(await status.getAttribute("title"), /No observé una consulta fetch compatible/);
  assert.deepEqual(await page.evaluate(() => tnRequests), []);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

test("histórico realista: una edición posterior no conserva una coincidencia en pantalla", async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday() });
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  const match = tnStatus(page, "TN-MORNING").filter({ hasText: "Coincide" });
  await match.waitFor();
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
  await page.locator('tr[data-code="TN-MORNING"] input').nth(3).fill("333");
  await match.waitFor({ state: "hidden" });
  assert.deepEqual(await tnValues(page, "TN-MORNING"), ["33", "00", "34", "333", "0034"]);
  // The only input event is the explicit human-equivalent edit above.
  assert.deepEqual(await page.evaluate(() => tnEdits.filter((event) => event.startsWith("input:"))),
    ["input:TN-MORNING"]);
});

test("test.5: un clic temprano espera Buscar y verifica una sola vez sin otra intervención", async (t) => {
  const gate = Promise.withResolvers();
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday(),
    historicalTransport: "early", historicalGate: gate.promise, principalId: "rd-A7" });
  try {
    await changeToYesterday(page, false);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await tnHistoricalControl(page, "Morning").press("Enter");
    await tnStatus(page, "TN-MORNING").filter({ hasText: "Cargando Central" }).waitFor();
    assert.deepEqual(await page.evaluate(() => tnRequests), []);
  } finally { gate.resolve(); }
  await tnStatus(page, "TN-MORNING").filter({ hasText: "Coincide" }).waitFor();
  const requests = await page.evaluate(() => tnRequests);
  assert.equal(requests.filter((key) => key === "/watch:" + tnHistoricalIds.Morning).length, 1);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

test("test.5: al cambiar la fecha se descarta el clic que esperaba Buscar", async (t) => {
  const gate = Promise.withResolvers();
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday(),
    historicalTransport: "early", historicalGate: gate.promise });
  try {
    await changeToYesterday(page, false);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await tnHistoricalControl(page, "Morning").press("Enter");
    await tnStatus(page, "TN-MORNING").filter({ hasText: "Cargando Central" }).waitFor();
    await page.evaluate(() => fx.setDate("27 oct 2026"));
    await tnControl(page, "Morning").waitFor();
  } finally { gate.resolve(); }
  await changeToYesterday(page);
  assert.deepEqual(await page.evaluate(() => tnRequests), []);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

for (const [name, principalId, historicalWireId] of [
  ["etiqueta sola y cabecera 1", null, "1"], ["ID de otro servidor", "rd-A7", "2"],
]) test("test.5: bloquea sin certificar PRINCIPAL: " + name, async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday(),
    principalId, historicalWireId });
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  const blocked = tnStatus(page, "TN-MORNING").filter({ hasText: "Servidor sin confirmar" });
  await blocked.waitFor();
  assert.match(await blocked.getAttribute("title"), /PRINCIPAL/);
  assert.deepEqual(await page.evaluate(() => tnRequests), []);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

test("test.5: invalida prueba si cambia el ID nativo durante la consulta, aunque vuelva al anterior", async (t) => {
  const page = await setup(t, { tnRows: oldRows, historicalRows: oldRows, tnResponses: tnLookupYesterday(450),
    principalId: "rd-7" });
  await changeToYesterday(page);
  await tnHistoricalControl(page, "Morning").click();
  await page.waitForFunction(() => tnRequests.includes("/watch:oldmorning1"));
  await page.evaluate(() => {
    const control = document.querySelector('button[title="Servidor cuyos datos se están viendo"]');
    control.dataset.servidorId = "changed";
    control.dataset.servidorId = "rd-7";
  });
  await tnStatus(page, "TN-MORNING").filter({ hasText: "Servidor sin confirmar" }).waitFor();
  await page.waitForTimeout(500);
  assert.doesNotMatch(await tnStatus(page, "TN-MORNING").textContent(), /Coincide/);
  assert.deepEqual(await page.evaluate(() => tnEdits), []);
});

for (const outcome of ["pintura", "edición", "caducidad"]) {
  test("test.5 pintura tardía: tras el HTTP y antes del DOM, " + outcome, async (t) => {
    const old = [{ ...oldRows[0], primera: "77", pick3: "777" }, oldRows[1]];
    const page = await setup(t, { tnRows: old, historicalRows: oldRows, tnResponses: tnLookupYesterday(),
      historicalTransport: "holdDom", principalId: "rd-A7" });
    await changeToYesterday(page);
    await page.waitForFunction(() => !!window.fxReleaseHistoricalPaint);
    assert.equal((await tnValues(page, "TN-MORNING"))[3], "777");
    await tnHistoricalControl(page, "Morning").press("Enter");
    const status = tnStatus(page, "TN-MORNING");
    await status.filter({ hasText: "Esperando la fila" }).waitFor();
    assert.deepEqual(await page.evaluate(() => tnRequests), []);
    if (outcome === "edición") {
      await page.locator('tr[data-code="TN-MORNING"] input').nth(3).fill("666");
      await status.filter({ hasText: "Revisa la fila" }).waitFor();
    } else if (outcome === "caducidad") {
      await status.filter({ hasText: "Revisa la fila" }).waitFor();
    }
    await page.evaluate(() => window.fxReleaseHistoricalPaint());
    if (outcome === "pintura") {
      await status.filter({ hasText: "Coincide" }).waitFor({ timeout: 950 });
      assert.equal(await page.evaluate(() => tnRequests.filter(x => x === "/watch:oldmorning1").length), 1);
      assert.deepEqual(await page.evaluate(() => tnEdits), []);
    } else {
      await page.waitForTimeout(200);
      assert.deepEqual(await page.evaluate(() => tnRequests), []);
      assert.doesNotMatch(await status.textContent(), /Coincide/);
    }
  });
}

// Representative Android Firefox YouTube web payloads. Only the fields used by
// the reader are retained; no foreign service is used by a Tennessee lookup.
function ytMobile(name, data) {
  const dict = {"{":"\\x7b","}":"\\x7d",'"':"\\x22","[":"\\x5b","]":"\\x5d","'":"\\x27","=":"\\x3d","\\":"\\\\","/":"\\/"};
  const packed = JSON.stringify(data).replace(/[{}"[\]'=\\/]/g, c => dict[c]);
  return '<script>var '+name+" = '"+packed+"';</script>";
}
function mobileList() {
  return ytMobile("ytInitialData", { metadata:{channelMetadataRenderer:{externalId:tnOfficialChannel}}, contents:{singleColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,content:{richGridRenderer:{contents:[
    ...["Morning","Midday"].map(turn=>({richItemRenderer:{content:{compactVideoRenderer:{videoId:tnIds[turn],title:{runs:[{text:tnTitle(turn)}]}}}}})),
  ]}}}}]}} });
}
function mobilePlaylist(owner=tnOfficialChannel) {
  return ytMobile("ytInitialData", {header:{pageHeaderRenderer:{pageTitle:"Cash 3 & Cash 4 Drawings",content:{pageHeaderViewModel:{metadata:{contentMetadataViewModel:{metadataRows:[{metadataParts:[{avatarStack:{avatarStackViewModel:{rendererContext:{commandContext:{onTap:{innertubeCommand:{browseEndpoint:{browseId:owner}}}}}}}}]}]}}}}}},contents:{singleColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{selected:true,content:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:[{lockupViewModel:{contentId:tnPlaylistMorning,contentType:"LOCKUP_CONTENT_TYPE_VIDEO",metadata:{lockupMetadataViewModel:{title:{content:tnTitle("Morning")}}}}}]}}]}}}}]}}});
}
function mobileFeed(feedId=tnOfficialChannel.slice(2),entryId=tnOfficialChannel) {
  return morningRss().replace('<yt:channelId>'+tnOfficialChannel+'</yt:channelId>', '<yt:channelId>'+feedId+'</yt:channelId>').replace('<entry><yt:channelId>'+tnOfficialChannel+'</yt:channelId>', '<entry><id>yt:video:'+tnIds.Morning+'</id>'+(entryId?'<yt:channelId>'+entryId+'</yt:channelId>':''));
}
test("test.7: Copiar lee el canal Android con cadena hexadecimal y watch redirigido, mantiene ceros", async t=>{
  const page=await setup(t,{tnRows,tnResponses:{[tnList]:{body:mobileList(),mobile:true},["/watch:"+tnIds.Midday]:{body:'<script>var ytInitialPlayerResponse = null;</script>'+tnWatch("Midday","cash3_wildball (0)(5)(2)(7)\ncash4_wildball (5)(7)(5)(1)(5)"),mobile:true}}});
  await tnControl(page,"Midday").click();
  await tnStatus(page,"TN-MD").filter({hasText:"Copiado"}).waitFor({timeout:1800});
  assert.deepEqual(await tnValues(page,"TN-MD"),["52","57","51","052","5751"]);
  assert.deepEqual(await page.evaluate(()=>window.tnRequests),[tnList,tnPlaylist,"/watch:"+tnIds.Midday]);
  assert.match(script,/^\/\/ @connect +m\.youtube\.com$/m);
});
test("test.7: Copiar puede llegar primero solo por la playlist móvil del canal oficial",async t=>{
  const page=await setup(t,{tnRows,tnResponses:{[tnPlaylist]:{body:mobilePlaylist(),mobile:true},["/watch:"+tnPlaylistMorning]:{body:playlistWatch("Morning",tnPlaylistMorning,"cash3_wildball (8)(0)(0)(6)\ncash4_wildball (4)(3)(1)(0)(7)"),mobile:true}}});
  await tnControl(page,"Morning").click();
  await tnStatus(page,"TN-AM").filter({hasText:"Copiado"}).waitFor({timeout:1800});
  assert.deepEqual(await tnValues(page,"TN-AM"),["00","43","10","800","4310"]);
  assert.match(await tnStatus(page,"TN-AM").getAttribute("title"),/playlist/);
  assert.deepEqual(await page.evaluate(()=>window.tnRequests),[tnList,tnPlaylist,"/watch:"+tnPlaylistMorning]);
});
test("test.7: el RSS público con cabecera sin UC y entrada de canal completo funciona solo",async t=>{
  const page=await setup(t,{tnRows,tnResponses:{[tnRss]:mobileFeed()}});
  await tnControl(page,"Morning").click();
  await tnStatus(page,"TN-AM").filter({hasText:"Copiado"}).waitFor({timeout:1800});
  assert.match(await tnStatus(page,"TN-AM").getAttribute("title"),/RSS/);
  assert.deepEqual(await tnValues(page,"TN-AM"),["12","00","34","012","0034"]);
});
test("test.7: RSS rechaza cabecera ajena, entrada sin autor o ID de video contradictorio",async t=>{
  for(const xml of [mobileFeed('other'),mobileFeed(tnOfficialChannel,'UC0000000000000000000000'),mobileFeed(tnOfficialChannel,''),mobileFeed(tnOfficialChannel).replace('yt:video:'+tnIds.Morning,'yt:video:'+tnIds.Evening)]) {
    const page=await setup(t,{tnRows,tnResponses:{[tnRss]:xml}});
    await tnControl(page,"Morning").click();
    await tnStatus(page,"TN-AM").filter({hasText:/Sin resultado|leer YouTube/}).waitFor({timeout:1800});
    assert.deepEqual(await tnValues(page,"TN-AM"),["","","","",""]);
  }
});
test("test.7: si no responde YouTube lo indica, sin rellenar ni consultar otras fuentes",async t=>{
  const page=await setup(t,{tnRows});
  await tnControl(page,"Morning").click();
  await tnStatus(page,"TN-AM").filter({hasText:"YouTube no respondió"}).waitFor({timeout:1800});
  assert.deepEqual(await tnValues(page,"TN-AM"),["","","","",""]);
  assert.deepEqual(await page.evaluate(()=>window.sourceRequests),[]);
});

const dcChannel = "UCbPNpsv-R67A2UG1_YNHEGg";
const dcList = "/channel/" + dcChannel + "/videos";
const dcCases = [
  ["DC-MD", "Midday", "DC 1 Midday", "8qBoECR6wPY", "012", "0034"],
  ["DC-EVEN", "Evening", "DC 2 Evening", "mtrNvXlXVuY", "667", "8375"],
  ["DC-NG", "Night", "DC Lottery Night", "g_zZirsbTiY", "209", "2974"],
];
const dcRows = dcCases.map(([abrev, turn]) => ({ abrev, nombre: "WASHINGTON D.C " + turn.toUpperCase() }));
function dcResponses(date = "10/27/2026") {
  const contents = [], responses = {};
  const balls = digits => [...digits].map(n => "(" + n + ")").join(" ");
  for (const [, turn, prefix, videoId, p3, p4] of dcCases) {
    const title = prefix + " " + date;
    contents.push({ videoRenderer: { videoId, title: { simpleText: title } } });
    const shortDescription = turn === "Night" ? "DC3 " + balls(p3) + "\nDC4 " + balls(p4)
      : "dc3 " + balls(p3) + "\ndc4 " + balls(p4) + "\ndc5 (1) (2) (3) (4) (5)";
    responses["/watch:" + videoId] = htmlData("ytInitialPlayerResponse", {
      videoDetails: { videoId, title, channelId: dcChannel, shortDescription },
    });
  }
  responses[dcList] = htmlData("ytInitialData", { contents });
  return responses;
}

test("DC: tres filas y Tennessee simultáneos, sin confundir Washington estado", async t => {
  const page = await setup(t, {
    tnRows: [...dcRows, ...tnRows, { abrev: "WST-NG", nombre: "WASHINGTON 8PM" }],
    tnResponses: { ...dcResponses(), [tnList]: tnCatalog(), ["/watch:" + tnIds.Midday]: tnWatch("Midday") },
  });
  assert.equal(await page.locator('tr[data-code="WST-NG"] .diarias-tn').count(), 0);
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('button[aria-label^="Copiar Washington"],button[aria-label="Copiar Tennessee Midday"]')) b.click();
  });
  for (const [code, , , , p3, p4] of dcCases) {
    const status = tnStatus(page, code).filter({ hasText: "Copiado" });
    await status.waitFor();
    assert.match(await status.getAttribute("title"), /DC Lottery Draw/);
    assert.deepEqual((await tnValues(page, code)).slice(-2), [p3, p4]);
  }
  await tnStatus(page, "TN-MD").filter({ hasText: "Copiado" }).waitFor();
  assert.equal((await page.evaluate(() => window.tnRequests)).filter(x => x === dcList).length, 1);
});

test("DC: Verificar en histórico no sobrescribe los números de Night", async t => {
  const row = { ...oldRows[0], ...dcRows[2] };
  const page = await setup(t, { tnRows: dcRows, historicalRows: [row], tnResponses: dcResponses("10/26/2026") });
  await changeToYesterday(page);
  await page.getByRole("button", { name: "Verificar Washington D.C Night" }).click();
  await tnStatus(page, "DC-NG").filter({ hasText: "Resultados distintos" }).waitFor();
  assert.deepEqual(await tnValues(page, "DC-NG"), ["12", "00", "34", "012", "0034"]);
});

test("DC: RSS del canal recupera Night, conserva ceros y descarta Evening de otra fecha", async t => {
  const xml = '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">' +
    '<yt:channelId>' + dcChannel.slice(2) + '</yt:channelId>' +
    dcCases.slice(1).map(([, turn, prefix, id]) =>
      '<entry><yt:channelId>' + dcChannel + '</yt:channelId><yt:videoId>' + id + '</yt:videoId>' +
      '<title>' + prefix + (turn === "Night" ? " 10/27/2026" : " 10/26/2026") + '</title>' +
      '<summary>DC3 (0) (1) (2)\nDC4 (0) (0) (3) (4)</summary></entry>').join("") + '</feed>';
  const page = await setup(t, { tnRows: dcRows, tnResponses: { [tnRss]: xml } });
  await page.getByRole("button", { name: "Copiar Washington D.C Night" }).click();
  await tnStatus(page, "DC-NG").filter({ hasText: "Copiado" }).waitFor();
  assert.match(await tnStatus(page, "DC-NG").getAttribute("title"), /RSS/);
  assert.deepEqual((await tnValues(page, "DC-NG")).slice(-2), ["012", "0034"]);
  await page.getByRole("button", { name: "Copiar Washington D.C Evening" }).click();
  await tnStatus(page, "DC-EVEN").filter({ hasText: "Sin resultado" }).waitFor();
  assert.deepEqual(await tnValues(page, "DC-EVEN"), ["", "", "", "", ""]);
});

test("DC y Tennessee: verde temporal en las cinco casillas y negrita hasta editar", async t => {
  const page = await setup(t, {
    tnRows: [...dcRows, ...tnRows],
    tnResponses: { ...dcResponses(), [tnList]: tnCatalog(), ["/watch:" + tnIds.Midday]: tnWatch("Midday") },
  });
  for (const [code, name] of [...dcCases.map(([code, turn]) => [code, "Washington D.C " + turn]), ["TN-MD", "Tennessee Midday"]]) {
    const row = page.locator('tr[data-code="' + code + '"]');
    await page.getByRole("button", { name: "Copiar " + name }).click();
    await tnStatus(page, code).filter({ hasText: "Copiado" }).waitFor();
    assert.deepEqual(await row.locator("input").evaluateAll(inputs => inputs.map(input =>
      getComputedStyle(input).backgroundColor)), Array(5).fill("rgb(209, 250, 229)"));
  }
  await page.waitForTimeout(1100);
  assert.equal(await page.locator("input.diarias-flash").count(), 0);
  assert.equal(await page.locator("input.diarias-filled").count(), 20);
  await page.locator('tr[data-code="DC-NG"] input').last().fill("5555");
  assert.equal(await page.locator('tr[data-code="DC-NG"] input.diarias-filled').count(), 0);
  assert.equal(await page.locator("input.diarias-filled").count(), 15);
});
