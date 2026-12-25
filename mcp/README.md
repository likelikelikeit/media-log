# media-log-mcp

감상 기록(책·영화·드라마·게임·공연 및 행사)을 AI가 읽는 **읽기 전용 MCP**와, 상황판용 요약 API. Cloudflare Worker 하나로 돈다.

- 데이터: 비공개 레포 `likelikelikeit/media-data`의 `data.json` (구조는 [../DATA.md](../DATA.md), version 5)
- 서비스 간 약속(도구 이름·인자·API 모양)의 원본: 비공개 `likelikelikeit/home-system`의 `services/media-log.md`
  도구 이름·인자를 바꾸면 그 문서·CHANGELOG와 Agent Workshop 중계 목록을 같이 고쳐야 한다.
- 고치기·추가는 사이트(`index.html`)에서만 한다. 이 서버는 쓰지 않는다.

## 경로

| 경로 | 인증 | 내용 |
|---|---|---|
| `GET /health` | 없음 | `{ "ok": true }` |
| `POST /mcp` | Bearer | MCP JSON-RPC (Streamable HTTP, JSON 응답). `initialize`의 `instructions`에 데이터 해석 규칙 |
| `GET /api/items?kind=&status=&q=&offset=&limit=` | Bearer | `{total, offset, limit, items}`, 날짜순, limit 최대 200 |
| `GET /api/summary` | Bearer | `{version, concertOptions, updatedAt, total, episodes, wish, kinds, doing[], recentDone[10]}` |
| `GET /kopis?day=` 또는 `?q=&from=&to=` | `X-Kopis-Key` | 사이트의 공연 포스터 검색. KOPIS 공연 목록을 `{items:[{id,title,from,to,venue,genre,poster}]}`로 전달한다. 감상 데이터는 다루지 않고 `https://likelikelikeit.github.io`에서만 부를 수 있다. 키는 저장하지 않는다 |

인증 실패는 HTTP 401 `{ "error": "unauthorized" }`. 데이터를 못 읽으면 API는 502, MCP 도구는 `isError: true`.

## MCP 도구

| 도구 | 인자 | 결과 |
|---|---|---|
| `media_recent` | `limit` 기본 5·최대 20 | 하는 중 전부, 최근 완료·위시·에피소드 묶음 |
| `media_list` | `kind`, `status`, `sort`(date/rating/added/title), `offset`, `limit` 기본 20·최대 50 | `{total, offset, limit, items}` |
| `media_search` | `query`(필수), `kind` | 최대 30개, 에피소드에서 걸리면 `matchedEpisodes` |
| `media_get` | `id`(필수) | 감상·메모 전문, 드라마면 에피소드 전부. 에피소드 id도 받는다 |
| `media_stats` | `kind`, `year`(YYYY) | 완료 개수(종류·연도별), 평균, 분포, top 5, 하는 중·위시 수 |

결과는 `content[0].text`에 JSON 문자열로 담긴다. 항목마다 `score`(드라마는 자체 점수가 없으면 에피소드 평균)와 `scoreFrom`(`own`/`episodes`)이 붙는다. 목록 도구는 감상을 160자로 줄인다.

## 배포

```bash
cd mcp
npm install
npx wrangler login                       # 처음 한 번
npx wrangler secret put MCP_KEY          # 이미 배포된 Worker에 있으면 생략 — 시크릿은 배포해도 남는다
npx wrangler secret put GITHUB_TOKEN     # media-data Contents: Read 전용 fine-grained 토큰
npm run deploy
```

`wrangler.toml`의 이름이 이미 떠 있는 `media-log-mcp`와 같아서, 배포하면 그 Worker를 이 코드로 바꾼다. 주소(`https://media-log-mcp.<계정>.workers.dev`)와 시크릿은 그대로다.

배포 뒤 확인:

```bash
curl https://media-log-mcp.<계정>.workers.dev/health
curl -H "Authorization: Bearer $MCP_KEY" https://media-log-mcp.<계정>.workers.dev/api/summary
```

## 테스트

```bash
npm test     # GitHub 응답을 흉내 내서 도구·API·인증을 검사 (네트워크 없이)
```

## 허브 카드

기존 인증으로 `GET /api/items/:id`를 호출한다. 정상 응답은 `{ item }`이며, 항목이 삭제됐으면 `404 { code: "item_not_found" }`를 반환한다. `refresh=1`은 Worker의 읽기 캐시를 건너뛴다. 기존 목록 API에서 `card=1`은 표지를 포함하고, `artist`는 표기를 정규화해 창작자가 일치하는 기록을 찾는다. 카드 응답에는 볼트 연결 메타나 에피소드 전문이 들어가지 않는다.
