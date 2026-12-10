import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { build } from "esbuild";
import { firefox } from "playwright";
import { clockSource } from "../../Mango-react/tests/time.mjs";

const script = await readFile("Diarias-React.user.js", "utf8");
const mango = await readFile(
  "../Mango-react/Mango-Rover-React.user.js",
  "utf8",
);
const fixtureSource = (
  await readFile("../Mango-react/tests/fixture.jsx", "utf8")
).replace(
  /(<div className="font-medium">\{r\.nombre\}<\/div>\s*<span data-slot="badge">\{r\.abrev\}<\/span>)/,
  '<div className="cursor-default">$1</div>',
);
const fixture = (
  await build({
    stdin: {
      contents: fixtureSource,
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

function mockUserscript({ sources, delay, withMango, holdApostemos }) {
  window.unsafeWindow = window;
  window.exportFunction = (fn) => fn;
  window.sourceRequests = [];
  if (withMango) {
    window.GM_getValue = (_key, fallback) => fallback;
    window.GM_setValue = () => {};
    window.GM_registerMenuCommand = () => {};
  }
  window.GM_xmlhttpRequest = ({ url, onload }) => {
    const host = new URL(url).host;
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
      `(${mockUserscript.toString()})(${JSON.stringify({
        sources: { "tini.algorym.cloud": html, "ilottery.loto.sv": js },
        delay,
        withMango: order.includes(mango),
        holdApostemos,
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
      const { fecha } = JSON.parse(route.request().postData());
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
  assert.match(script, /^\/\/ @name +Diarias React$/m);
  assert.match(script, /^\/\/ @version +0\.0\.8$/m);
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
