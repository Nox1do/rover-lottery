import { createCentralAdapter } from "../../Mango-react/src/central.js";
import { installNativeObserver } from "../../Mango-react/src/native.js";
import { createSalvButtons } from "./salv-buttons.js";
import { createTennesseeButtons } from "./tennessee-buttons.js";
import { createTennesseeLookup } from "./tennessee-source.js";
import { createTennesseeHistory } from "./tennessee-history.js";
import { installTennesseeHistoricalFetch } from "./tennessee-history-fetch.js";
import style from "./style.css";

const central = createCentralAdapter(document, window, centralChanged);
const history = createTennesseeHistory(central, document, centralChanged);
const buttons = createSalvButtons(central, document, {
  request: GM_xmlhttpRequest,
  parseHtml: (html) => new DOMParser().parseFromString(html, "text/html"),
});
const tennessee = createTennesseeButtons(
  central,
  document,
  createTennesseeLookup({
    request: GM_xmlhttpRequest,
    parseDOM: (source, type) => new DOMParser().parseFromString(source, type),
  }),
  history,
);
let scheduled = false;
const observing =
  typeof unsafeWindow !== "undefined" &&
  typeof exportFunction === "function" &&
  installNativeObserver(
    unsafeWindow,
    (fn, target) => exportFunction(fn, target),
    (event) => {
      history.onLegacy(event);
      central.onNative(event);
    },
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
  sheet.textContent = style;
  (document.head || document.documentElement).append(sheet);
  window.addEventListener("popstate", scheduleRender);
  scheduleRender();
}

if (document.body) start();
else document.addEventListener("DOMContentLoaded", start, { once: true });
