/* KOPIS(공연예술통합전산망) 공연 목록을 사이트에 전달한다.
   KOPIS가 브라우저의 직접 요청(CORS)을 받지 않아서 Worker를 거친다.
   인증키는 사이트가 요청마다 X-Kopis-Key 헤더로 보내고, 여기에는 저장하거나 남기지 않는다. */
const ORIGIN = "https://likelikelikeit.github.io";
const LIST = "https://kopis.or.kr/openApi/restful/pblprfr";
const ROWS = 100, MAX_PAGES = 4, MAX_WINDOWS = 20, WINDOW_DAYS = 31, PARALLEL = 5;

const headers = {
  "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "GET", "Access-Control-Allow-Headers": "X-Kopis-Key",
  "Access-Control-Max-Age": "86400", Vary: "Origin"
};
const reply = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers });

const DAY = 864e5;
function dayMs(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return NaN;
  const t = Date.parse(s + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? t : NaN;
}
const compact = (t) => new Date(t).toISOString().slice(0, 10).replaceAll("-", "");

const ENT = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const point = (n) => { try { return String.fromCodePoint(n); } catch (e) { return ""; } };
const text = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|amp));/gi, (_, d, h, n) => n ? ENT[n.toLowerCase()] : point(d ? +d : parseInt(h, 16)))
  .replace(/\s+/g, " ").trim();
const field = (xml, name) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml); return m ? text(m[1]) : ""; };
const date = (s) => /^\d{4}\.\d{2}\.\d{2}$/.test(s) ? s.replaceAll(".", "-") : "";
/* 포스터는 KOPIS의 이미지 주소만 받고, 사이트에서 뜨도록 https로 바꾼다 */
function posterURL(s) {
  try {
    const u = new URL(s);
    return /^(www\.)?kopis\.or\.kr$/.test(u.hostname) && u.pathname.startsWith("/upload/") ? "https://kopis.or.kr" + u.pathname : "";
  } catch (e) { return ""; }
}
class KopisError extends Error { constructor(code, status) { super(code); this.status = status; } }

export function parseList(xml) {
  const code = /<returncode>\s*(\d+)\s*<\/returncode>/i.exec(xml);
  if (code && +code[1]) throw +code[1] === 2 ? new KopisError("kopis_key", 403) : new KopisError("kopis_error", 502);
  if (!/<dbs\b[^>]*(?:\/>|>[\s\S]*<\/dbs>)/i.test(xml)) throw new KopisError("kopis_error", 502);
  return [...xml.matchAll(/<db>([\s\S]*?)<\/db>/g)].map(([, r]) => ({
    id: field(r, "mt20id"), title: field(r, "prfnm"), from: date(field(r, "prfpdfrom")), to: date(field(r, "prfpdto")),
    venue: field(r, "fcltynm"), genre: field(r, "genrenm"), poster: posterURL(field(r, "poster"))
  })).filter(x => /^PF\d+$/.test(x.id) && x.title);
}
async function page(key, params) {
  const u = new URL(LIST);
  for (const [k, v] of Object.entries({ service: key, rows: ROWS, cpage: 1, ...params })) u.searchParams.set(k, v);
  let r;
  try { r = await fetch(u, { signal: AbortSignal.timeout(12000) }); } catch (e) { throw new KopisError("kopis_unreachable", 502); }
  if (!r.ok) throw new KopisError("kopis_error", 502);
  return parseList(await r.text());
}

/* GET /kopis?day=YYYY-MM-DD             그날 열린 대중음악 공연 전부
   GET /kopis?q=공연명&from=…&to=…       공연명 검색. KOPIS가 한 번에 31일까지만 받아 기간을 나눠 묻는다 */
export async function kopis(request) {
  if (request.method === "OPTIONS") return reply(null, 204);
  if (request.method !== "GET") return reply({ error: "method_not_allowed" }, 405);
  if (request.headers.get("Origin") !== ORIGIN) return reply({ error: "forbidden" }, 403);
  const key = (request.headers.get("X-Kopis-Key") || "").trim();
  if (!key || key.length > 200) return reply({ error: "kopis_key" }, 403);
  const p = new URL(request.url).searchParams;
  const q = (p.get("q") || "").trim().slice(0, 100), day = dayMs(p.get("day"));
  const items = new Map();
  const add = (list) => { for (const x of list) items.set(x.id, x); };
  try {
    if (q) {
      const from = dayMs(p.get("from")), to = dayMs(p.get("to"));
      if (!(from <= to) || (to - from) / DAY >= MAX_WINDOWS * WINDOW_DAYS) return reply({ error: "bad_range" }, 400);
      const spans = [];
      for (let t = from; t <= to; t += WINDOW_DAYS * DAY) spans.push({ stdate: compact(t), eddate: compact(Math.min(to, t + (WINDOW_DAYS - 1) * DAY)), shprfnm: q });
      for (let i = 0; i < spans.length; i += PARALLEL) (await Promise.all(spans.slice(i, i + PARALLEL).map(s => page(key, s)))).forEach(add);
    } else if (Number.isFinite(day)) {
      for (let n = 1; n <= MAX_PAGES; n++) {
        const list = await page(key, { stdate: compact(day), eddate: compact(day), shcate: "CCCD", cpage: n });
        add(list);
        if (list.length < ROWS) break;
      }
    } else return reply({ error: "bad_request" }, 400);
  } catch (e) {
    return e instanceof KopisError ? reply({ error: e.message }, e.status) : reply({ error: "kopis_error" }, 502);
  }
  return reply({ items: [...items.values()] });
}
