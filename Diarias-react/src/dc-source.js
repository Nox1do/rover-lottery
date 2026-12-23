import { parseDate } from "../../Mango-react/src/helpers.js";

const titles = new Map([
  ["dc 1 midday", "Midday"],
  ["dc 2 evening", "Evening"],
  ["dc lottery night", "Night"],
]);

function parseTitle(title) {
  const match = /^\s*(.*?)\s+(\d{2}\/\d{2}\/\d{4})\s*$/.exec(title ?? "");
  const turn = match && titles.get(match[1].toLowerCase());
  return turn ? { turn, date: parseDate(match[2]) } : null;
}

function parseResults(description) {
  if (typeof description !== "string") return null;
  const values = new Map();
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

export const DC = {
  channel: "UCbPNpsv-R67A2UG1_YNHEGg",
  source: "DC Lottery Draw · YouTube",
  draws: [
    { turn: "Midday", codes: ["DC-MD"] },
    { turn: "Evening", codes: ["DC-EVEN"] },
    { turn: "Night", codes: ["DC-NG"] },
  ],
  parseTitle, parseResults,
};
