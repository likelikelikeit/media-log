// node --test test/  — GitHub 응답을 흉내 내서 Worker를 직접 부른다.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker, { _internal } from "../src/index.js";

const env = { MCP_KEY: "k".repeat(32), GITHUB_TOKEN: "gh-test", DATA_REPO: "o/r" };
const AUTH = { Authorization: "Bearer " + env.MCP_KEY };
const DATA = {
  version: 3, updatedAt: 1760000000000,
  items: [
    { id: "m1", kind: "movie", status: "done", title: "인터스텔라", creator: "크리스토퍼 놀란", year: "2014", rating: 9.5, review: "우주".repeat(200), date: "2014", where: ["극장"], added: 1700000000000, updated: 1700000000000 },
    { id: "m2", kind: "drama", status: "done", title: "블랙 미러", creator: "Charlie Brooker", rating: null, review: "", date: "2026-10-01", where: ["넷플릭스"], added: 1750000000000 },
    { id: "m3", kind: "book", status: "doing", title: "총, 균, 쇠", creator: "재레드 다이아몬드", started: "2026-09", added: 1755000000000 },
    { id: "m4", kind: "book", status: "wish", title: "이처럼 사소한 것들", rating: null, where: ["도서관 및 학교"], memo: "친구 추천", added: 1760000000000 },
    { id: "m5", kind: "book", status: "done", title: "소년이 온다", creator: "한강", rating: 9, review: "오래 남았다", date: "2026-09-21", added: 1758000000000 }
  ],
  episodes: [
    { id: "e1", itemId: "m2", season: 3, no: 1, title: "추락", rating: 9, review: "평점 사회", date: "2026-09-30", added: 1, updated: 2 },
    { id: "e2", itemId: "m2", season: 3, no: 4, title: "샌 주니페로", rating: 8, date: "2026-10-01", added: 1, updated: 3 },
    { id: "e3", itemId: "gone", season: 1, no: 1, title: "고아" }
  ]
};
let calls;
beforeEach(() => {
  _internal.resetCache();
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), auth: init.headers.Authorization, accept: init.headers.Accept });
    return new Response(JSON.stringify(DATA), { status: 200 });
  };
});
const req = (path, init) => worker.fetch(new Request("https://x.dev" + path, init), env);
const rpc = async (method, params, id = 1) => {
  const r = await req("/mcp", { method: "POST", headers: { ...AUTH, "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
  return r.json();
};
const call = async (name, args) => {
  const r = await rpc("tools/call", { name, arguments: args });
  const c = r.result.content[0].text;
  return r.result.isError ? { error: c } : JSON.parse(c);
};

test("health는 인증 없이", async () => {
  const r = await req("/health");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
});
test("인증 실패는 401 {error: unauthorized}", async () => {
  for (const p of ["/mcp", "/api/items", "/api/summary"]) {
    const r = await req(p, { headers: { Authorization: "Bearer wrong" } });
    assert.equal(r.status, 401);
    assert.deepEqual(await r.json(), { error: "unauthorized" });
  }
});
test("initialize: instructions와 버전", async () => {
  const r = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.equal(r.result.protocolVersion, "2025-06-18");
  assert.equal(r.result.serverInfo.name, "media-log-mcp");
  assert.match(r.result.instructions, /읽기 전용/);
  const r2 = await rpc("initialize", { protocolVersion: "1999-01-01" });
  assert.ok(["2025-06-18", "2025-03-26", "2024-11-05"].includes(r2.result.protocolVersion));
});
test("notifications는 202", async () => {
  const r = await req("/mcp", { method: "POST", headers: AUTH, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  assert.equal(r.status, 202);
});
test("tools/list: 약속한 다섯 도구 이름", async () => {
  const r = await rpc("tools/list", {});
  assert.deepEqual(r.result.tools.map(t => t.name), ["media_recent", "media_list", "media_search", "media_get", "media_stats"]);
});
test("GitHub에서 raw로, 토큰으로 읽고 캐시한다", async () => {
  await call("media_list", {}); await call("media_list", {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.github.com/repos/o/r/contents/data.json?ref=main");
  assert.equal(calls[0].auth, "Bearer gh-test");
  assert.equal(calls[0].accept, "application/vnd.github.raw+json");
});
test("media_list: 날짜순, 페이지, 상한 50", async () => {
  const r = await call("media_list", { limit: 99 });
  assert.equal(r.total, 5); assert.equal(r.limit, 50);
  assert.deepEqual(r.items.map(x => x.id), ["m2", "m5", "m4", "m3", "m1"]);
  const p = await call("media_list", { status: "done", sort: "rating", offset: 1, limit: 1 });
  assert.equal(p.total, 3); assert.deepEqual(p.items.map(x => x.id), ["m5"]);
});
test("드라마 점수는 에피소드 평균, 출처 표시", async () => {
  const r = await call("media_list", { kind: "drama" });
  assert.equal(r.items[0].rating, null);
  assert.equal(r.items[0].score, 8.5); assert.equal(r.items[0].scoreFrom, "episodes");
  assert.equal(r.items[0].episodeCount, 2);
});
test("목록의 감상은 줄이고 get은 전문", async () => {
  const l = await call("media_list", { kind: "movie" });
  assert.ok(l.items[0].review.length <= 161);
  const g = await call("media_get", { id: "m1" });
  assert.equal(g.item.review.length, 400);
});
test("부분 날짜는 그대로, recordYear는 입력된 날짜만 사용", async () => {
  const g = await call("media_get", { id: "m1" });
  assert.equal(g.item.date, "2014"); assert.equal(g.item.recordYear, "2014");
  const w = await call("media_get", { id: "m4" });
  assert.equal(w.item.recordYear, null);
});
test("media_get: 드라마는 에피소드 전부, 에피소드 id도 받음", async () => {
  const g = await call("media_get", { id: "m2" });
  assert.deepEqual(g.item.episodes.map(e => e.label), ["S3E1", "S3E4"]);
  const e = await call("media_get", { id: "e2" });
  assert.equal(e.episode.title, "샌 주니페로"); assert.equal(e.episode.itemTitle, "블랙 미러");
  const no = await call("media_get", { id: "nope" });
  assert.match(no.error, /없습니다/);
});
test("고아 에피소드는 버린다", async () => {
  const s = await (await req("/api/summary", { headers: AUTH })).json();
  assert.equal(s.episodes, 2);
});
test("media_search: 에피소드 제목도 찾고 표시", async () => {
  const r = await call("media_search", { query: "주니페로" });
  assert.equal(r.total, 1); assert.equal(r.items[0].id, "m2");
  assert.equal(r.items[0].matchedEpisodes[0].title, "샌 주니페로");
  const k = await call("media_search", { query: "한강", kind: "book" });
  assert.deepEqual(k.items.map(x => x.id), ["m5"]);
  assert.match((await call("media_search", { query: " " })).error, /비어/);
});
test("media_recent: 묶음별", async () => {
  const r = await call("media_recent", { limit: 2 });
  assert.deepEqual(r.doing.map(x => x.id), ["m3"]);
  assert.deepEqual(r.recentDone.map(x => x.id), ["m2", "m5"]);
  assert.deepEqual(r.recentWish.map(x => x.id), ["m4"]);
  assert.deepEqual(r.recentEpisodes.map(e => e.title), ["샌 주니페로", "추락"]);
  assert.equal(r.recentEpisodes[0].itemTitle, "블랙 미러");
});
test("media_stats: 위시는 평균에서 빼고 연도 거르기", async () => {
  const s = await call("media_stats", {});
  assert.equal(s.done, 3); assert.equal(s.rated, 3);
  assert.equal(s.averageScore, 9);  // (9.5 + 8.5 + 9) / 3
  assert.deepEqual(s.doneByYear, { "2014": 1, "2026": 2 });
  assert.equal(s.wish, 1); assert.equal(s.doing, 1);
  const y = await call("media_stats", { year: "2026", kind: "book" });
  assert.equal(y.done, 1); assert.equal(y.top[0].title, "소년이 온다");
  assert.match((await call("media_stats", { year: "26" })).error, /YYYY/);
});
test("잘못된 enum은 isError", async () => {
  assert.match((await call("media_list", { kind: "music" })).error, /kind/);
});
test("API: /api/items 상한 200·q, /api/summary 모양", async () => {
  const i = await (await req("/api/items?limit=999&q=놀란", { headers: AUTH })).json();
  assert.equal(i.limit, 200); assert.equal(i.total, 1);
  const s = await (await req("/api/summary", { headers: AUTH })).json();
  for (const k of ["version", "episodes", "total", "doing", "recentDone", "wish", "kinds"]) assert.ok(k in s, k);
  assert.equal(s.total, 5); assert.equal(s.wish, 1);
  assert.deepEqual(s.kinds, { book: 3, movie: 1, drama: 1, game: 0, concert: 0 });
  assert.ok(Array.isArray(s.doing) && Array.isArray(s.recentDone));
});
test("GitHub 실패는 도구 isError / API 502", async () => {
  globalThis.fetch = async () => new Response("{}", { status: 401 });
  assert.match((await call("media_list", {})).error, /GITHUB_TOKEN/);
  _internal.resetCache();
  const r = await req("/api/summary", { headers: AUTH });
  assert.equal(r.status, 502);
});
test("모르는 메서드와 도구", async () => {
  assert.equal((await rpc("foo/bar", {})).error.code, -32601);
  assert.equal((await rpc("tools/call", { name: "music_top" })).error.code, -32602);
});

test("콘서트 조회·검색·정보 보존, 미평가·연도 모름", async () => {
  const data = structuredClone(DATA);
  data.version = 4;
  data.items.push({id:"c1",kind:"concert",status:"done",title:"Test concert",creator:"Test artist",date:"",rating:null,eventType:"팬미팅",schedule:"2026. 5. 1 ~ 2",attendance:"양일",ticketVendor:"티켓링크",eventLink:"https://example.com/show",sourceUrl:"https://example.com/source",added:Date.now()});
  globalThis.fetch = async () => new Response(JSON.stringify(data));
  const result = await call("media_list", {kind:"concert"});
  assert.equal(result.total,1);
  assert.equal(result.items[0].recordYear,null);
  assert.equal(result.items[0].score,null);
  assert.equal(result.items[0].concert.attendance,"양일");
  assert.equal((await call("media_search",{query:"티켓링크",kind:"concert"})).total,1);
  assert.equal((await call("media_stats",{kind:"concert"})).doneByYear.unknown,1);
});
test("게임 기록 연도는 시작일, 없는 연도는 추정하지 않는다", async () => {
  const data = structuredClone(DATA);
  data.items.push({id:"g1",kind:"game",status:"done",title:"Game",started:"2020",date:"2026",added:Date.now()});
  globalThis.fetch = async () => new Response(JSON.stringify(data));
  assert.equal((await call("media_get",{id:"g1"})).item.recordYear,"2020");
  assert.equal((await call("media_get",{id:"m3"})).item.recordYear,null);
});

test("콘서트 개체 참조·옵션 보존, 콘서트는 점수 계산에서 제외", async () => {
  const data = structuredClone(DATA);
  data.version = 5;
  data.concertOptions = {artists:[{id:"a1",name:"Artist"}],venues:[{id:"v1",name:"Venue"}],ticketVendors:[{id:"t1",name:"Vendor"}]};
  data.items.push({id:"c2",kind:"concert",status:"done",title:"Concert",creator:"Artist",where:["Venue"],ticketVendor:"Vendor",artistId:"a1",venueIds:["v1"],ticketVendorId:"t1",rating:9,date:"2024"});
  globalThis.fetch = async () => new Response(JSON.stringify(data));
  const r = (await call("media_get",{id:"c2"})).item;
  assert.equal(r.score,null); assert.equal(r.rating,null);
  assert.equal(r.concert.artistId,"a1"); assert.deepEqual(r.concert.venueIds,["v1"]);
  assert.equal((await call("media_stats",{kind:"concert"})).rated,0);
  const summary = await (await req("/api/summary",{headers:AUTH})).json();
  assert.deepEqual(summary.concertOptions,data.concertOptions);
});


test("카드 조회는 삭제된 항목을 구분하고 원문 연결·에피소드를 내보내지 않는다", async () => {
  DATA.items[0].cover = "https://images.example/cover.png";
  DATA.items[0].hubRefs = [{path:"가짜 볼트.md"}];
  const res = await req("/api/items/m1", {headers:AUTH});
  assert.equal(res.status, 200);
  const {item} = await res.json();
  assert.equal(item.cover, DATA.items[0].cover);
  assert.equal(item.hubRefs, undefined);
  assert.equal(item.episodes, undefined);
  const del = await req("/api/items/m_deleted", {headers:AUTH});
  assert.equal(del.status, 404);
  assert.equal((await del.json()).code, "item_not_found");
});

test("인증은 Bearer 스킴 접두사가 필수다", async () => {
  const raw = await req("/api/items", { headers: { Authorization: env.MCP_KEY } });
  assert.equal(raw.status, 401);
  const basic = await req("/api/items", { headers: { Authorization: "Basic " + env.MCP_KEY } });
  assert.equal(basic.status, 401);
  const lower = await req("/api/items", { headers: { Authorization: "bearer " + env.MCP_KEY } });
  assert.equal(lower.status, 200);
});

test("JSON-RPC: id 없는 잘못된 요청·빈 배치 -32600, id:null 정상 응답", async () => {
  const post = (body) => req("/mcp", {
    method: "POST",
    headers: { ...AUTH, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  // id 없는 잘못된 요청은 알림으로 무시하지 않고 -32600을 반환
  const badNoId = await post({ foo: "bar" });
  assert.equal(badNoId.status, 200);
  assert.deepEqual(await badNoId.json(), { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } });

  // jsonrpc 버전 불일치 + id 있음
  const badVer = await post({ jsonrpc: "1.0", id: 7, method: "ping" });
  assert.deepEqual(await badVer.json(), { jsonrpc: "2.0", id: 7, error: { code: -32600, message: "Invalid Request" } });

  // id: null은 알림이 아니라 유효한 요청으로 응답
  const nullId = await post({ jsonrpc: "2.0", id: null, method: "ping" });
  assert.equal(nullId.status, 200);
  assert.deepEqual(await nullId.json(), { jsonrpc: "2.0", id: null, result: {} });

  // 빈 배치 []는 -32600
  const emptyBatch = await post([]);
  assert.equal(emptyBatch.status, 200);
  assert.deepEqual(await emptyBatch.json(), { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } });

  // 배치에 원시값·잘못된 요청이 섞여도 -32600 반환
  const badBatch = await post([1, { jsonrpc: "2.0", method: "notifications/initialized" }]);
  assert.equal(badBatch.status, 200);
  assert.deepEqual(await badBatch.json(), [{ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }]);
});

test("artist 필터는 공백·구두점만 있으면 무시하고 akey와 같은 구두점 규칙을 쓴다", async () => {
  const data = structuredClone(DATA);
  data.items.push(
    { id: "c_punct", kind: "concert", status: "done", title: "Live", creator: 'The "Hello: World!?"', date: "2026-01-01", added: 1761000000000 }
  );
  globalThis.fetch = async () => new Response(JSON.stringify(data));

  // 공백·구두점만 있는 artist 파라미터는 필터를 걸지 않음
  const blank = await (await req("/api/items?artist=%20%20%20", { headers: AUTH })).json();
  assert.equal(blank.total, data.items.length);
  const punctOnly = await (await req("/api/items?artist=!!!", { headers: AUTH })).json();
  assert.equal(punctOnly.total, data.items.length);

  // " : ! ? 구두점 정규화 일치
  const matched = await (await req("/api/items?artist=" + encodeURIComponent("hello world"), { headers: AUTH })).json();
  assert.deepEqual(matched.items.map(x => x.id), ["c_punct"]);
});

test("GitHub가 끊기거나 JSON이 깨지면 한글로 알린다", async () => {
  globalThis.fetch = async () => { throw new TypeError("network fail"); };
  let r = await req("/api/summary", { headers: AUTH });
  assert.equal(r.status, 502); assert.match((await r.json()).error, /연결하지 못했습니다/);
  globalThis.fetch = async () => new Response("<html>");
  r = await req("/api/summary", { headers: AUTH });
  assert.equal(r.status, 502); assert.match((await r.json()).error, /읽지 못했습니다/);
});

test("영화·드라마의 옛 doing은 사이트처럼 완료로 본다", () => {
  const d = _internal.prepare({ items: ["movie", "drama", "book", "game"].map(kind => ({ id: kind, kind, title: "x", status: "doing" })) });
  assert.deepEqual(d.items.map(x => x.status), ["done", "done", "doing", "doing"]);
});
