import assert from "node:assert/strict";
import { test } from "node:test";
import { createTennesseeLookup } from "../src/tennessee-source.js";

const channel = "UCjZL1HBaSxyhUs4ASqfuRrQ";
const catalog = "/channel/" + channel + "/videos";
const current = "2026-10-27";
const other = "2026-10-28";
const morning = "AMtoday1234";
const midday = "MDtoday1234";
const next = "AMtomor1234";
const wrong = "AMwrong1234";

const drawTitle = (turn, date) => "Tennessee Lottery " + turn + "_C3_C4_WB " + date;
const titleAM = drawTitle("Morning", "10/27/2026");
const games = [
  { id: morning, title: titleAM },
  { id: midday, title: drawTitle("Midday", "10/27/2026") },
  { id: next, title: drawTitle("Morning", "10/28/2026") },
];
const content = {
  [morning]: "Cash3_WildBall (0)(0)(0)(7)\nCash4_WildBall (0)(0)(0)(0)(6)",
  [midday]: "Cash3_WildBall (0)(1)(0)(7)\nCash4_WildBall (0)(1)(0)(0)(6)",
  [next]: "Cash3_WildBall (0)(0)(1)(7)\nCash4_WildBall (0)(0)(0)(1)(6)",
};
const response = (variable, data) =>
  "<script>window['" + variable + "'] = " + JSON.stringify(data) + ";</script>";

function setup(videos = games, descriptions = content) {
  let time = 1_000;
  const calls = [];
  const lookup = createTennesseeLookup({
    now: () => time,
    // In these cases the browser parser is not needed: public watch JSON is
    // complete, or the transport returns no RSS document (tested in Firefox).
    parseDOM: () => ({ documentElement: null, querySelector: () => null }),
    request: ({ url, onload }) => {
      const p = new URL(url), id = p.searchParams.get("v");
      calls.push([p.pathname, id, p.origin]);
      const body = p.pathname === catalog
        ? response("ytInitialData", { contents: videos.map((v) => ({
          videoRenderer: { videoId: v.id, title: { simpleText: v.title } },
        })) })
        : id && videos.some((v) => v.id === id)
          ? response("ytInitialPlayerResponse", {
            videoDetails: { videoId: id, channelId: channel, title: videos.find((v) => v.id === id).title,
              shortDescription: descriptions[id] },
          })
          : "";
      queueMicrotask(() => onload({ status: 200, finalUrl: url, responseText: body }));
    },
  });
  return { lookup, calls, advance: (ms) => { time += ms; } };
}
const picks = (result) => [result?.pick3, result?.pick4];

test("cache comparte consultas simultáneas, distingue fecha/turno y expira", async () => {
  const { lookup, calls, advance } = setup();
  const initial = await Promise.all([
    lookup(current, "Morning"), lookup(current, "Morning"),
    lookup(current, "Midday"), lookup(other, "Morning"),
  ]);
  assert.deepEqual(initial.map(picks), [
    ["000", "0000"], ["000", "0000"], ["010", "0100"], ["001", "0001"],
  ]);
  assert.deepEqual(calls.map(([path, id]) => [path, id]), [
    [catalog, null], ["/playlist", null], ["/watch", morning], ["/watch", midday], ["/watch", next],
  ]);
  assert.ok(calls.every((x) => x[2] === "https://www.youtube.com"));
  advance(10_000);
  assert.deepEqual(picks(await lookup(current, "Morning")), ["000", "0000"]);
  assert.equal(calls.length, 5);
  advance(100_000);
  assert.deepEqual(picks(await lookup(current, "Morning")), ["000", "0000"]);
  assert.equal(calls.length, 8);
});

test("dos videos distintos del turno exacto son ambiguos, sin adivinar ni consultar watch", async () => {
  const { lookup, calls } = setup([...games, { id: wrong, title: titleAM }]);
  assert.equal(await lookup(current, "Morning"), null);
  assert.deepEqual(calls.map((x) => x[0]), [catalog, "/playlist"]);
});

test("una descripción con números ambiguos no se cachea ni devuelve un Pick parcial", async () => {
  const { lookup, calls } = setup(games, {
    ...content, [morning]: content[morning] + "\nCash3_WildBall (9)(9)(9)(7)",
  });
  assert.equal(await lookup(current, "Morning"), null);
  assert.equal(await lookup(current, "Morning"), null);
  assert.deepEqual(calls.map((x) => x[0]), [
    catalog, "/playlist", "/watch", "/feeds/videos.xml",
    catalog, "/playlist", "/watch", "/feeds/videos.xml",
  ]);
  assert.equal(await lookup("2026-02-30", "Morning"), null);
  assert.equal(await lookup(current, "Night"), null);
  assert.equal(calls.length, 8);
});

test("test.7: rutas finales y titularidad del video deben coincidir para aceptar el resultado", async () => {
  const listBody = response("ytInitialData", {contents:[{compactVideoRenderer:{videoId:morning,title:{simpleText:titleAM}}}]});
  const details = {videoId:morning, channelId:channel, title:titleAM, shortDescription:content[morning]};
  for (const change of [
    {path:"list", url:"https://m.youtube.com/channel/other/videos"},
    {path:"watch", url:"https://m.youtube.com/watch?v="+wrong},
    {path:"watch", url:"https://m.youtube.com/watch?v="+morning+"&v="+wrong},
    {path:"watch", url:"http://m.youtube.com/watch?v="+morning},
    {path:"watch", url:"https://youtube.example/watch?v="+morning},
    {details:{videoId:wrong}}, {details:{channelId:undefined}}, {details:{channelId:"UC0000000000000000000000"}},
    {details:{title:drawTitle("Evening","10/27/2026")}},
  ]) {
    const reader=createTennesseeLookup({parseDOM:()=>({documentElement:null,querySelector:()=>null}),request:({url,onload})=>{
      const u=new URL(url), route=u.pathname===catalog?"list":u.pathname==="/watch"?"watch":"other";
      const body=route==="list"?listBody:route==="watch"?response("ytInitialPlayerResponse",{videoDetails:{...details,...change.details}}):"";
      onload({status:body?200:404,finalUrl:route===change.path?change.url:url,responseText:body});
    }});
    assert.equal((await reader(current,"Morning"))?.pick3,undefined,JSON.stringify(change));
  }
});
test("test.7: un índice válido sin el turno se distingue de catálogos ilegibles", async () => {
  for (const [body,expected] of [[response("ytInitialData",{contents:[]}),null], ['<p>unavailable layout</p>', "unreadable"]]) {
    const lookup=createTennesseeLookup({parseDOM:()=>({documentElement:null,querySelector:()=>null}),request:({url,onload})=>{
      onload({status:200,finalUrl:url,responseText:body});
    }});
    const result=await lookup(current,"Morning");
    if(expected) assert.equal(result?.issue,expected);
    else assert.equal(result,null);
  }
});

test("test.7: un video listado que no se puede leer no se anuncia como sorteo ausente", async () => {
  const lookup=createTennesseeLookup({parseDOM:()=>({documentElement:null,querySelector:()=>null}),request:({url,onload})=>{
    const route=new URL(url).pathname;
    const body=route===catalog ? response("ytInitialData", {contents:[{compactVideoRenderer:{videoId:morning,title:{simpleText:titleAM}}}]}) :
      route==="/watch" ? "<html>Video</html>" : "";
    onload({status:body?200:404,finalUrl:url,responseText:body});
  }});
  assert.equal((await lookup(current,"Morning"))?.issue,"unreadable");
});
