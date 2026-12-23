import { DC } from "./dc-source.js";
import { parseDate } from "../../Mango-react/src/helpers.js";

const ORIGIN = "https://www.youtube.com";
const CHANNEL = "UCjZL1HBaSxyhUs4ASqfuRrQ";
const PLAYLIST = "PLB3Zvld5S8iHIjRB3ZJSVmV-oDnGxghAx";
const PLAYLIST_TITLE = "Cash 3 & Cash 4 Drawings";
const PLAYLIST_TIMEOUT = 6_000;
const ATOM = "http://www.w3.org/2005/Atom";
const MRSS = "http://search.yahoo.com/mrss/";
const YT_NS = "http://www.youtube.com/xml/schemas/2015";
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const SOURCE = "Tennessee Lottery · YouTube";
const POSITIVE_TTL = 75_000;
const MAX_RESULTS = 12;
const MAX_BODY = 8 * 1024 * 1024;

export const TENNESSEE_DRAWS = Object.freeze([
  { turn: "Morning", codes: ["TN-AM", "TN-MORNING"] },
  { turn: "Midday", codes: ["TN-MD"] },
  { turn: "Evening", codes: ["TN-EVEN"] },
]);

function drawingTitle(title) {
  const m = /^\s*Tennessee Lottery (Morning|Midday|Evening)_C3_C4(?:_WB)?\s+(\d{2}\/\d{2}\/\d{4})\s*$/i.exec(title ?? "");
  return m && { turn: m[1].toLowerCase(), date: parseDate(m[2]) };
}

const TN = {
  channel: CHANNEL, source: SOURCE, draws: TENNESSEE_DRAWS,
  parseTitle: drawingTitle, parseResults: readResults, playlist: PLAYLIST,
};

export const VIDEO_DRAWS = [
  ...TN.draws.map(draw => ({ ...draw, provider: TN, name: "Tennessee " + draw.turn })),
  ...DC.draws.map(draw => ({ ...draw, provider: DC, name: "Washington D.C " + draw.turn })),
];

function sameDraw(provider, title, date, turn) {
  const parsed = provider.parseTitle(title);
  return parsed?.date === date && parsed.turn.toLowerCase() === turn.toLowerCase();
}

// YouTube mobile emits a quoted JS string containing JSON (\x7b\x22...).
// Decode only a literal's permitted escapes, then JSON.parse the data; do not
// evaluate the page, script, or expressions. Object assignments remain valid.
function quotedObject(text, start) {
  const quote = text[start], parts = [];
  const simple = { "\\": "\\", "/": "/", '"': '"', "'": "'", n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
  let part = start + 1;
  for (let i = part; i < text.length; i++) {
    const c = text[i];
    if (c === quote) {
      parts.push(text.slice(part, i));
      const tail = text.slice(i + 1, i + 33).trimStart();
      if (!tail.startsWith(";") && !tail.startsWith("</script")) return null;
      try { const parsed = JSON.parse(parts.join("")); return parsed && !Array.isArray(parsed) && typeof parsed === "object" ? parsed : null; }
      catch { return null; }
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
    "(?:\\b(?:var|let|const)\\s+" + variable +
    "|\\bwindow\\s*\\[\\s*['\"]" + variable + "['\"]\\s*\\]" +
    "|\\bwindow\\." + variable + ")\\s*=\\s*[{'\"]",
  ).exec(html);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  if (html[start] !== "{") return quotedObject(html, start);
  let depth = 0, inside = false, escape = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inside) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') inside = false;
    } else if (c === '"') inside = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); }
      catch { return null; }
    }
  }
  return null;
}

function youtubeText(value) {
  if (typeof value === "string") return value;
  return value?.simpleText ?? value?.content ??
    (Array.isArray(value?.runs) ? value.runs.map((r) => r?.text ?? "").join("") : "");
}

function readVideos(data, provider, playlist = false) {
  const pending = data ? [data] : [];
  const videos = [];
  const renderers = playlist
    ? ["playlistVideoRenderer"]
    : ["videoRenderer", "gridVideoRenderer", "compactVideoRenderer"];
  const insert = (id, title) => {
    const text = youtubeText(title);
    if (VIDEO_ID.test(id ?? "") && provider.parseTitle(text))
      videos.push({ id, title: text });
  };
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== "object") continue;
    for (const key of renderers) {
      const v = node[key];
      if (v) insert(v.videoId, v.title);
    }
    const v = node.lockupViewModel;
    if (v && (!playlist || v.contentType === "LOCKUP_CONTENT_TYPE_VIDEO"))
      insert(
        v.contentId ?? v.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId,
        v.metadata?.lockupMetadataViewModel?.title,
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
  const titles = [data?.metadata?.playlistMetadataRenderer?.title, header?.pageTitle].filter(Boolean);
  if (!titles.length || titles.some(t => t !== PLAYLIST_TITLE)) return null;
  const ownerIds = new Set();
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
  // Mobile pageHeader identifies the playlist author in its avatar-stack
  // header (not in a video row or sidebar, which might belong to someone else).
  for (const row of header?.content?.pageHeaderViewModel?.metadata?.contentMetadataViewModel?.metadataRows ?? []) {
    for (const part of row.metadataParts ?? []) {
      const id = part.avatarStack?.avatarStackViewModel?.rendererContext?.commandContext
        ?.onTap?.innertubeCommand?.browseEndpoint?.browseId;
      if (id) ownerIds.add(id);
    }
  }
  if (ownerIds.size !== 1 || !ownerIds.has(CHANNEL)) return null;
  const contents = data.contents?.twoColumnBrowseResultsRenderer ??
    data.contents?.singleColumnBrowseResultsRenderer;
  const tabs = contents?.tabs;
  if (!Array.isArray(tabs)) return null;
  const current = tabs.filter((entry) => entry?.tabRenderer?.selected === true);
  const scope = current.length === 1 ? current : tabs.length === 1 ? tabs : [];
  return scope.length ? readVideos(scope.map((entry) => entry?.tabRenderer?.content), TN, true) : null;
}


function readResults(description) {
  if (typeof description !== "string") return null;
  // Both labelled sequences must be complete, unique, and decimal. The
  // trailing digit of each is Wild Ball; keep the remaining digits as text.
  if (
    (description.match(/\bCash3_WildBall\b/gi)?.length ?? 0) !== 1 ||
    (description.match(/\bCash4_WildBall\b/gi)?.length ?? 0) !== 1
  ) return null;
  const p3 = /\bCash3_WildBall\s*\((\d)\)\s*\((\d)\)\s*\((\d)\)\s*\(\d\)(?!\s*\()/i.exec(description);
  const p4 = /\bCash4_WildBall\s*\((\d)\)\s*\((\d)\)\s*\((\d)\)\s*\((\d)\)\s*\(\d\)(?!\s*\()/i.exec(description);
  return p3 && p4
    ? { pick3: p3.slice(1).join(""), pick4: p4.slice(1).join("") }
    : null;
}

function readWatch(html, videoId, date, turn, parseDOM, provider) {
  const details = assignedObject(html, "ytInitialPlayerResponse")?.videoDetails;
  if (!details) return undefined; // Page was unreadable, not an absent draw.
  if (details.channelId !== provider.channel || details.videoId !== videoId ||
    !sameDraw(provider, details.title, date, turn)) return null;
  const description = details.shortDescription?.trim() ||
    parseDOM(html, "text/html").querySelector('meta[name="description"]')?.getAttribute("content");
  return provider.parseResults(description);
}

function readFeed(xml, parseDOM, channel) {
  const root = parseDOM(xml, "application/xml").documentElement;
  if (root?.namespaceURI !== ATOM || root.localName !== "feed") return null;
  const child = (el, ns, name) => {
    const nodes = [...el.children].filter(node => node.namespaceURI === ns && node.localName === name);
    return nodes.length === 1 ? nodes[0].textContent.trim() : null;
  };
  const channelId = child(root, YT_NS, "channelId");
  if (channelId !== channel && channelId !== channel.slice(2)) return null;
  return [...root.children].filter(e => e.namespaceURI === ATOM && e.localName === "entry")
    .filter(entry => child(entry, YT_NS, "channelId") === channel)
    .map(entry => ({
      id: child(entry, YT_NS, "videoId"), atomId: child(entry, ATOM, "id"),
      title: child(entry, ATOM, "title"),
      description: entry.getElementsByTagNameNS(MRSS, "description")[0]?.textContent ??
        child(entry, ATOM, "summary") ?? child(entry, ATOM, "content"),
    }))
    .filter(e => VIDEO_ID.test(e.id ?? "") && (!e.atomId || e.atomId === "yt:video:" + e.id));
}

// Validate the final URL as well as the fixed, known URL requested. An Android
// redirect may change www to m, never the route, channel, playlist or video.
function sameResource(original, final) {
  if (![ORIGIN, "https://m.youtube.com"].includes(final.origin) || final.username || final.password ||
      final.pathname !== original.pathname) return false;
  const key = { "/watch": "v", "/playlist": "list", "/feeds/videos.xml": "channel_id" }[original.pathname];
  if (!key) return [TN, DC].some(p => original.pathname === "/channel/" + p.channel + "/videos");
  const values = final.searchParams.getAll(key);
  return values.length === 1 && values[0] === original.searchParams.get(key);
}


function requestText(request, url, timeout = 15_000) {
  return new Promise((resolve) => {
    request({
      method: "GET", url: url.href, timeout, anonymous: true,
      headers: {
        "Accept-Language": "en-US,en;q=0.9",
        "Cache-Control": "no-cache, no-store, max-age=0",
        Pragma: "no-cache",
      },
      onload: (response) => {
        try {
          const final = new URL(response.finalUrl || url);
          if (response.status !== 200) return resolve(null);
          const body = response.responseText;
          resolve(sameResource(url, final) && typeof body === "string" && body.length <= MAX_BODY ? body : "");
        } catch { resolve(""); }
      },
      onerror: () => resolve(null),
      ontimeout: () => resolve(null),
      onabort: () => resolve(null),
    });
  });
}

export function createTennesseeLookup(options) {
  return createLookup(options, TN);
}

export function createVideoLookup(options) {
  const sources = new Map([TN, DC].map(provider => [provider, createLookup(options, provider)]));
  return (date, draw) => sources.get(draw.provider)(date, draw.turn);
}

function createLookup({ request, parseDOM, now = Date.now }, provider) {
  const pending = new Map(), positives = new Map(), videoRequests = new Map();
  let catalogue, playlist, rss;
  const get = (path, parameters, timeout) =>
    requestText(request, new URL(path + "?" + new URLSearchParams(parameters), ORIGIN), timeout);
  const indexed = async (body, parse) => {
    try {
      const text = await body;
      if (text == null) return { state: "unavailable", items: [] };
      const items = text && parse(text);
      return Array.isArray(items) ? { state: "ok", items } : { state: "unreadable", items: [] };
    } catch { return { state: "unreadable", items: [] }; }
  };
  const list = () => catalogue ??= indexed(get("/channel/" + provider.channel + "/videos", {
    hl: "en", persist_hl: "1", _: now(),
  }), html => readCatalogue(html, provider));
  const curated = () => playlist ??= indexed(get("/playlist", {
    list: provider.playlist, hl: "en", _: now(),
  }, PLAYLIST_TIMEOUT), readPlaylist);
  const feed = () => rss ??= indexed(get("/feeds/videos.xml", {
    channel_id: provider.channel, t: now(),
  }), xml => readFeed(xml, parseDOM, provider.channel));


  function watch(id) {
    if (!videoRequests.has(id))
      videoRequests.set(id, get("/watch", { v: id, hl: "en", _: now() }).catch(() => null));
    return videoRequests.get(id);
  }

  async function pickCatalog({ items: videos, state }, date, turn) {
    const ids = new Set(videos
      .filter((v) => sameDraw(provider, v.title, date, turn)).map((v) => v.id));
    if (ids.size !== 1) return { ids, state, result: null };
    const [id] = ids;
    const body = await watch(id);
    let result;
    try { if (body) result = readWatch(body, id, date, turn, parseDOM, provider); } catch { /* unusable response */ }
    return { ids, state, result, unreadWatch: body == null ? "unavailable" : result === undefined ? "unreadable" : null };
  }

  async function lookup(date, turn) {
    // Start both catalogs and each matching video as soon as its catalog
    // arrives. Keep only one watch request even if both nominate the same ID.
    const [main, extra] = await Promise.all([
      list().then((items) => pickCatalog(items, date, turn)),
      provider.playlist
        ? curated().then((items) => pickCatalog(items, date, turn))
        : { ids: new Set(), state: "unavailable" },
    ]);
    if (main.ids.size > 1 || extra.ids.size > 1) return null;
    if (main.result && extra.result &&
      (main.result.pick3 !== extra.result.pick3 || main.result.pick4 !== extra.result.pick4))
      return { conflict: true, source: provider.source };
    if (main.result) return { ...main.result, source: provider.source, via: "video" };
    if (extra.result) return { ...extra.result, source: provider.source, via: "playlist" };

    const fallback = await feed();
    const states = [main.state, extra.state, fallback.state];
    if (!states.includes("ok"))
      return { issue: states.every(state => state === "unavailable") ? "unavailable" : "unreadable" };
    const entries = fallback.items.filter((v) => sameDraw(provider, v.title, date, turn));
    const listed = new Set([...main.ids, ...(extra.ids.size === 1 ? extra.ids : [])]);
    if (listed.size && entries.some((v) => !listed.has(v.id))) return null;
    if (entries.length !== 1) {
      const issue = main.unreadWatch || extra.unreadWatch;
      return entries.length === 0 && issue ? { issue } : null;
    }
    const result = provider.parseResults(entries[0].description);
    return result ? { ...result, source: provider.source, via: "RSS" } : null;
  }

  return (date, turn) => {
    if (typeof date !== "string" || parseDate(date) !== date ||
      !provider.draws.some((d) => d.turn === turn)) return Promise.resolve(null);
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
        catalogue = playlist = rss = undefined;
        videoRequests.clear();
      }
    });
    pending.set(key, work);
    return work;
  };
}
