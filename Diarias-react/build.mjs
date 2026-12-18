import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";

const version = "0.0.9-test.7";
const output = "Diarias-React-Tennessee-0.0.9-test.7.user.js";
const header = `// ==UserScript==
// @name         Diarias React (Tennessee · Prueba)
// @namespace    https://github.com/Nox1do/rover-lottery/Diarias-react/tennessee-preview
// @version      ${version}
// @description  Prueba privada: SALV más Copiar para los tres sorteos de Tennessee, sin procesar.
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
const content = header + "\n" + result.outputFiles[0].text;
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")) !== content)
    throw Error("Build desactualizado: " + output);
} else await writeFile(output, content);
console.log("Diarias React · Prueba Tennessee " + version);
