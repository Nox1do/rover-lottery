import { createCentralAdapter } from "../../Mango-react/src/central.js";
import { installNativeObserver } from "../../Mango-react/src/native.js";
import { createSalvButtons } from "./salv-buttons.js";
import style from "./style.css";

const central = createCentralAdapter(document, window, scheduleRender);
const buttons = createSalvButtons(central, document, {
  request: GM_xmlhttpRequest,
  parseHtml: (html) => new DOMParser().parseFromString(html, "text/html"),
});
let scheduled = false;
const observing =
  typeof unsafeWindow !== "undefined" &&
  typeof exportFunction === "function" &&
  installNativeObserver(
    unsafeWindow,
    (fn, target) => exportFunction(fn, target),
    central.onNative,
  );

function scheduleRender() {
  if (!observing || scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    buttons.sync();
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
