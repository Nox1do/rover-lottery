import { parseDate } from "../../Mango-react/src/helpers.js";

const RESULTS = "/api/loteria/resultadosLoteria2";
const MAX_REQUEST_TEXT = 16_384;
const MAX_RESPONSE_TEXT = 4_000_000;
const safeOwn = (v, key) => Object.prototype.hasOwnProperty.call(v, key);

function jsonDates(text) {
  const body = JSON.parse(text);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      (text.match(/"fecha"\s*:/g)?.length ?? 0) > 1) throw new Error("request_shape");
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
  // Use the standard date multimap, without serializing other entries.
  const tag = Object.prototype.toString.call(body);
  if ((tag === "[object FormData]" || tag === "[object URLSearchParams]") &&
      typeof body.getAll === "function") return body.getAll("fecha");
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
      // Firefox can expose no Request.body getter while clone().text() is
      // supported. Clone before live fetch; never read the original Request.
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
  } catch { return null; }
}

// A second observer only for historical comparisons; the legacy Central
// observer still receives the same original Request arguments and response.
export function installTennesseeHistoricalFetch(page, exportToPage, history) {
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
          ticket = history.reserve({ method, serverId: headers.get("X-Servidor") ?? "" });
          if (ticket) dateMatch = requestDate(input, options, url, headers)
            .then((date) => history.requestDate(ticket, date), () => history.requestDate(ticket, null));
        }
      }
    } catch { /* No authorization obtained; leave the native call alone. */ }

    const fail = () => {
      if (dateMatch) void dateMatch.then((ok) => { if (ok) history.result(ticket, null, true); }).catch(() => {});
    };
    let promise;
    try { promise = Reflect.apply(original, this, arguments); }
    catch (error) { fail(); throw error; }
    if (ticket && dateMatch) {
      try {
        promise.then(exportToPage((response) => {
          try {
            if (!response.ok) { fail(); return; }
            // Do not accept a redirected HTML/login or unscoped result.
            const target = new URL(response.url, page.location.href);
            if (target.origin !== new URL(page.location.href).origin || target.pathname !== RESULTS) {
              fail(); return;
            }
            const copy = response.clone();
            void dateMatch.then(async (ok) => {
              if (!ok) return;
              try {
                const text = await copy.text();
                if (text.length > MAX_RESPONSE_TEXT) throw new Error("response_too_large");
                history.result(ticket, JSON.parse(text));
              } catch { history.result(ticket, null, true); }
            }).catch(() => {});
          } catch { fail(); }
        }, page), exportToPage(fail, page));
      } catch { fail(); }
    }
    return promise;
  }

  try {
    page.fetch = exportToPage(observe, page);
    return page.fetch !== original;
  } catch { return false; }
}
