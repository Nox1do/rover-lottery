import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const raw =
  "https://raw.githubusercontent.com/Nox1do/rover-lottery/salv-llenar-tini-apostemos/Diarias-react/";
const header = `// ==UserScript==
// @name         Diarias React
// @namespace    https://github.com/Nox1do/rover-lottery/Diarias-react
// @version      ${version}
// @description  Llena los resultados de SALV 11AM y SALV 9PM en Central.
// @match        https://central.roversport.net/*
// @connect      tini.algorym.cloud
// @connect      ilottery.loto.sv
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @sandbox      JavaScript
// @run-at       document-start
// @noframes
// @updateURL    ${raw}Diarias-React.meta.js
// @downloadURL  ${raw}Diarias-React.user.js
// ==/UserScript==
`;
const result = await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  format: "iife",
  target: "firefox128",
  loader: { ".css": "text" },
  legalComments: "none",
  write: false,
});
for (const [file, content] of [
  ["Diarias-React.meta.js", header],
  ["Diarias-React.user.js", header + "\n" + result.outputFiles[0].text],
]) {
  if (process.argv.includes("--check")) {
    if ((await readFile(file, "utf8")) !== content)
      throw Error(`Build desactualizado: ${file}`);
  } else await writeFile(file, content);
}
console.log(`Diarias React ${version}`);
