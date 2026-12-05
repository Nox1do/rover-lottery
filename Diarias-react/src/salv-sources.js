import { normalizeLabel, parseDate } from "../../Mango-react/src/helpers.js";

const TINI = "https://tini.algorym.cloud";
const APOSTEMOS = "https://ilottery.loto.sv/websales/index.php?action=drawinfo";
const DAY = 86_400_000;
const drawDate = new Intl.DateTimeFormat("es-SV", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});
const drawClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/El_Salvador",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const SALV_DRAWS = Object.freeze({
  "SALV-11AM": { name: "SALV 11AM", period: /^11 00 A ?M$/, hour: 11 },
  "SALV-9PM": { name: "SALV 9PM", period: /^0?9 00 P ?M$/, hour: 21 },
});

const number = (text) => {
  const value = String(text ?? "").trim();
  return /^\d{2}$/.test(value) ? value : null;
};
const one = (items) => (items.length === 1 ? items[0] : null);

export function readTini(document, date, draw) {
  if (!date || parseDate(date) !== date) return null;
  const header = one(document.querySelectorAll(".results-head"));
  const heading = normalizeLabel(header?.querySelector("h2")?.textContent);
  const day = Date.parse(date + "T12:00:00Z");
  if (heading !== normalizeLabel(drawDate.format(day))) return null;

  const nav = document.querySelector('nav[aria-label="Resultados por día"]');
  const current = one(nav?.querySelectorAll('a[aria-current="page"]') || []);
  const currentPath = current?.getAttribute("href");
  if (
    currentPath !== `/resultados/${date}/` &&
    (currentPath !== "/" ||
      ![...nav.querySelectorAll("a")].some(
        (link) =>
          link.getAttribute("href") ===
          `/resultados/${new Date(day - DAY).toISOString().slice(0, 10)}/`,
      ))
  )
    return null;

  const card = one(
    [...(header.nextElementSibling?.querySelectorAll("article") || [])].filter(
      (item) =>
        normalizeLabel(item.querySelector("h3")?.textContent) === "EL SALVADOR",
    ),
  );
  const row = one(
    [...(card?.querySelectorAll(".draw-row") || [])].filter((item) =>
      draw.period.test(
        normalizeLabel(item.querySelector(".draw-time")?.textContent),
      ),
    ),
  );
  return number(one(row?.querySelectorAll(".ball") || [])?.textContent);
}

export function readApostemos(script, date, draw) {
  const json = /^\s*var drawinfofull\s*=\s*'(\{[^\r\n]*\})'\s*;/.exec(
    script,
  )?.[1];
  if (!json) return null;
  const data = JSON.parse(json);
  const ids = data.open_draws?.Diaria;
  const entry =
    Array.isArray(ids) && ids.length === 1 ? data.draw_info?.[ids[0]] : null;
  const result = entry?.last_known_result;
  if (
    !Number.isSafeInteger(result?.drawdate) ||
    !draw.period.test(normalizeLabel(entry.display_strings?.es?.lastDrawPeriod))
  )
    return null;
  const parts = Object.fromEntries(
    drawClock
      .formatToParts(result.drawdate)
      .map(({ type, value }) => [type, value]),
  );
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  if (
    `${parts.year}-${parts.month}-${parts.day}` !== date ||
    Math.abs(minute - draw.hour * 60) > 5
  )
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
          if (
            response.status !== 200 ||
            typeof response.responseText !== "string" ||
            new URL(response.finalUrl || url).origin !== new URL(url).origin
          )
            return fail();
          resolve(response.responseText);
        } catch {
          fail();
        }
      },
      onerror: fail,
      ontimeout: fail,
      onabort: fail,
    });
  });
}

export async function lookupSalv({
  request,
  parseHtml,
  date,
  code,
  onSource,
  guard,
}) {
  const draw = SALV_DRAWS[code];
  if (!Object.hasOwn(SALV_DRAWS, code) || !date || parseDate(date) !== date)
    return null;
  const sources = [
    {
      name: "Tini Tiempos",
      url: `${TINI}/resultados/${date}/?t=${Date.now()}`,
      read: (body) => readTini(parseHtml(body), date, draw),
    },
    {
      name: "Apostemos",
      url: APOSTEMOS,
      read: (body) => readApostemos(body, date, draw),
    },
  ];
  for (const source of sources) {
    guard();
    onSource(source.name);
    let value;
    try {
      value = source.read(await getText(request, source.url));
    } catch {
      // A failed or unrecognizable upstream response has no verified result.
    }
    guard();
    if (value !== null && value !== undefined)
      return { value, source: source.name };
  }
  return null;
}
