import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ORIGIN = "https://likelikelikeit.github.io", KEY = "fake+key/=";
const db = (id, title, extra = "") => `<db><mt20id>${id}</mt20id><prfnm>${title}</prfnm><prfpdfrom>2025.04.26</prfpdfrom><prfpdto>2025.04.27</prfpdto><fcltynm>블루스퀘어</fcltynm><poster>http://www.kopis.or.kr/upload/pfmPoster/${id}.gif</poster><genrenm>대중음악</genrenm>${extra}</db>`;
let calls, answer;
beforeEach(() => {
  calls = [];
  answer = () => `<?xml version="1.0"?><dbs>${db("PF100001", "가수 &lt;첫 공연&gt; &amp;amp; &#39;봄&#39;")}</dbs>`;
  globalThis.fetch = async (url) => { const u = new URL(url); calls.push(u); return new Response(answer(u)); };
});
const get = (path, headers = {}, method = "GET") => worker.fetch(new Request("https://x.dev" + path, { method, headers: { Origin: ORIGIN, "X-Kopis-Key": KEY, ...headers } }), { MCP_KEY: "m" });

test("날짜로 대중음악 공연 목록", async () => {
  const r = await get("/kopis?day=2025-04-27");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual((await r.json()).items, [{ id: "PF100001", title: "가수 <첫 공연> &amp; '봄'", from: "2025-04-26", to: "2025-04-27", venue: "블루스퀘어", genre: "대중음악", poster: "https://kopis.or.kr/upload/pfmPoster/PF100001.gif" }]);
  assert.equal(calls.length, 1);
  const p = calls[0].searchParams;
  assert.deepEqual([calls[0].hostname, p.get("service"), p.get("stdate"), p.get("eddate"), p.get("shcate")], ["kopis.or.kr", KEY, "20250427", "20250427", "CCCD"]);
});
test("100건이 차면 다음 쪽까지", async () => {
  answer = (u) => `<dbs>${Array.from({ length: u.searchParams.get("cpage") === "1" ? 100 : 3 }, (_, i) => db("PF" + (+u.searchParams.get("cpage") * 1000 + i), "공연")).join("")}</dbs>`;
  assert.equal((await (await get("/kopis?day=2025-04-27")).json()).items.length, 103);
  assert.equal(calls.length, 2);
});
test("공연명 검색은 31일씩 빈틈없이 나누고 중복을 합친다", async () => {
  const r = await get("/kopis?q=" + encodeURIComponent("가수") + "&from=2025-01-01&to=2025-03-10");
  assert.equal((await r.json()).items.length, 1);
  assert.deepEqual(calls.map(u => [u.searchParams.get("stdate"), u.searchParams.get("eddate"), u.searchParams.get("shprfnm")]), [["20250101", "20250131", "가수"], ["20250201", "20250303", "가수"], ["20250304", "20250310", "가수"]]);
});
test("잘못된 요청은 KOPIS를 부르지 않는다", async () => {
  for (const [path, headers, status] of [["/kopis", {}, 400], ["/kopis?day=2025-02-30", {}, 400], ["/kopis?q=a&from=2020-01-01&to=2025-01-01", {}, 400], ["/kopis?q=a&from=2025-02-01&to=2025-01-01", {}, 400],
    ["/kopis?day=2025-04-27", { "X-Kopis-Key": "" }, 403], ["/kopis?day=2025-04-27", { Origin: "https://evil.example" }, 403]]) assert.equal((await get(path, headers)).status, status, path);
  assert.equal(calls.length, 0);
  assert.equal((await get("/kopis", {}, "OPTIONS")).status, 204);
  assert.equal((await get("/kopis", {}, "POST")).status, 405);
});
test("키 오류와 장애를 구분하고 키를 응답에 남기지 않는다", async () => {
  answer = () => "<dbs><db><returncode>02</returncode><errmsg>SERVICE KEY IS NOT REGISTERED ERROR</errmsg></db></dbs>";
  let r = await get("/kopis?day=2025-04-27");
  assert.equal(r.status, 403); assert.deepEqual(await r.json(), { error: "kopis_key" });
  answer = () => "<html>점검</html>";
  r = await get("/kopis?day=2025-04-27");
  assert.equal(r.status, 502); assert.deepEqual(await r.json(), { error: "kopis_error" });
  globalThis.fetch = async (url) => { throw new Error("fail " + url); };
  r = await get("/kopis?day=2025-04-27");
  const t = await r.text();
  assert.equal(r.status, 502); assert.ok(!t.includes("fake"));
});
test("KOPIS 밖의 포스터 주소는 버리고, 없는 공연은 빈 목록", async () => {
  answer = () => `<dbs>${db("PF100002", "공연").replace("http://www.kopis.or.kr/upload", "https://evil.example/upload")}</dbs>`;
  assert.equal((await (await get("/kopis?day=2025-04-27")).json()).items[0].poster, "");
  answer = () => "<dbs/>";
  assert.deepEqual(await (await get("/kopis?day=2025-04-27")).json(), { items: [] });
});
test("KOPIS 경로 밖은 여전히 키가 필요하다", async () => {
  for (const p of ["/api/summary", "/kopis/x", "/mcp"]) assert.equal((await get(p)).status, 401);
});
