# data.json 구조

감상 기록 페이지(`index.html`)가 읽고 쓰는 데이터 파일 설명. MCP 같은 다른 도구가 이 파일을 읽을 때 기준으로 삼는다.
구조를 바꾸면 `version`을 올리고 이 문서도 같이 고친다.

- 위치: 비공개 레포 `likelikelikeit/media-data`, 브랜치 `main`, 파일 `data.json`
- 읽기: GitHub Contents API `GET /repos/likelikelikeit/media-data/contents/data.json` → `content`(base64, UTF-8)를 풀어 JSON으로 읽는다. 응답의 `sha`는 쓸 때 필요하다.
- 지금 버전: **5**

## 최상위

```jsonc
{
  "version": 5,
  "updatedAt": 1760600000000,   // 마지막 저장 시각(ms). 기기끼리 누가 더 최신인지 이 값으로 가린다
  "settings": { "theme": "auto", "look": "gallery", "icons": "duotone", "evCard": "poster", "winLook": "split", "worker": "https://…" },
  "concertOptions": { "artists": [], "venues": [], "ticketVendors": [] },
  "items": [ /* 작품 */ ],
  "episodes": [ /* 드라마 에피소드 */ ]
}
```

## items — 작품 하나

| 필드 | 형식 | 뜻 |
|---|---|---|
| `id` | 문자열 | 바뀌지 않는 고유 id (`m…`) |
| `kind` | `book` · `movie` · `drama` · `game` · `concert` | 종류 |
| `status` | `wish` · `doing` · `done` | 위시 → 완료. `doing`(하는 중)은 예전에 넣은 도서·게임에만 남아 있고 새로 만들지 않는다 |
| `title` | 문자열 | 제목 (비어 있지 않음) |
| `creator` | 문자열 | 도서는 저자, 영화·드라마는 감독(드라마는 만든 사람일 수 있음), 게임은 개발사 |
| `year` | 문자열 | 작품 연도 (`"2014"`, 비어 있을 수 있음) |
| `cover` | 문자열(URL) | 표지·포스터. 비어 있으면 앱이 제목으로 표지를 그린다 |
| `rating` | 숫자 \| `null` | 0.5–10, 0.5 단위 |
| `review` | 문자열 | 감상. 한 줄부터 아주 긴 글까지 (줄바꿈 포함). 마크다운을 쓸 수 있으며 적힌 원문 그대로 저장한다 (`memo`, 에피소드 `review`도 같다) |
| `started` | 날짜 문자열 | 시작한 날 |
| `date` | 날짜 문자열 | 다 읽은/본/끝낸 날 (`status: done`일 때 주로 있음) |
| `where` | 문자열 배열 | 위시면 어디서 볼 수 있는지, 아니면 본/읽은 곳·플랫폼 |
| `memo` | 문자열 | 위시 메모 (누가 추천했는지 등) |
| `tmdbId` | 숫자 \| `null` | TMDB 번호 (드라마를 자동 완성으로 골랐을 때) |
| `added` | 숫자(ms) | 처음 추가한 때 |
| `updated` | 숫자(ms) | 이 작품을 마지막으로 고친 때 |

`where`에 자주 오는 값: 도서 `서점` `밀리의서재` `도서관 및 학교` `기타` / 영화·드라마 `넷플릭스` `극장` `TV` `유료 대여 및 구매` `기타` / 게임 `스팀` `모바일`. 직접 입력한 값도 올 수 있다.

## 공연 및 행사 (`kind: concert`, version 5)

- `kind: concert`, `status: done`만 쓴다. 콘서트에는 위시리스트가 없다.
- `title`: 공연명, `creator`: 아티스트, `where`: 공연장 또는 온라인 서비스.
- `date`: 첫 관람일. 여러 회차를 보았으면 `attendance`에 전체 관람 회차를 그대로 적는다.
- `eventType`: 콘서트·팬 콘서트·팬미팅·기타, `schedule`: 공연 기간·시간 원문.
- `attendance`: 양일, 특정 날짜 등 관람 회차 원문, `ticketVendor`: 예매처.
- `eventLink`: 공연 정보 URL, `sourceUrl`: 가져온 Notion 원본 URL. 모두 문자열, 없으면 빈 문자열.
- `memo`: 온라인 시청 등 비고, `review`: 감상. 콘서트에는 점수 시스템이 없으며 `rating`은 항상 `null`이다.
- `images`(선택): `{ path, w, h, added }` 배열. 사진 파일은 같은 비공개 저장소의 `images/*.jpg`에 있고(긴 변 2048px 이하 JPEG) `path`는 저장소 기준 경로다. 파일은 기록보다 조금 늦게 올라올 수 있고, 기록에서 삭제해도 파일은 남는다.
- v3 → v4는 기존 기록을 그대로 보존하고 새 종류·문자열 필드를 추가한다.
- v4 → v5는 `concertOptions`를 만들고 기존 아티스트·공연장·예매처를 `{id, name}` 개체로 등록한다. 콘서트의 `artistId`, `venueIds`(배열), `ticketVendorId`가 각 개체를 참조한다.
- `creator`, `where`, `ticketVendor` 이름 필드는 호환용으로 함께 보존한다. 장소의 과거 명칭은 현재 옵션 이름으로 통일한다.
- 콘서트 옵션은 추가·상세 화면에서 등록·선택할 수 있고 JSON 내보내기에 함께 들어간다. CSV는 사용한 이름을 보존하며, 가져올 때 개체를 다시 연결한다.
- MCP/API는 콘서트 정보 6개 필드를 `concert` 객체로 반환한다. `doneByYear.unknown`은 연도 모름 개수다.

## episodes — 드라마 에피소드 한 편

블랙 미러 같은 옴니버스물을 한 편씩 기록할 때만 생긴다. 작품 안에 넣지 않고 따로 둔다.

| 필드 | 형식 | 뜻 |
|---|---|---|
| `id` | 문자열 | 고유 id (`e…`) |
| `itemId` | 문자열 | 어느 드라마의 에피소드인지 (`items[].id`) |
| `season` | 숫자 \| `null` | 시즌 |
| `no` | 숫자 \| `null` | 몇 화 |
| `title` | 문자열 | 에피소드 제목 (비어 있을 수 있음) |
| `rating` | 숫자 \| `null` | 0.5–10, 0.5 단위 |
| `review` | 문자열 | 감상 |
| `date` | 날짜 문자열 | 본 날 |
| `added`, `updated` | 숫자(ms) | 추가한 때, 마지막으로 고친 때 |

## 규칙

- **날짜 문자열:** `YYYY-MM-DD`, 모르면 `YYYY-MM` 또는 `YYYY`, 없으면 `""`. 예: 인터스텔라를 2014년에 봤는데 언제인지 모르면 `"2014"`.
- **어느 해의 기록인가:** 게임은 `started`, 다른 종류는 `date`의 연도. 기준 날짜가 없으면 연도 모름이며 MCP/API `recordYear`는 `null`이다. 추가한 해로 추정하지 않는다.
- **드라마 점수:** 드라마의 `rating`이 `null`이고 점수 매긴 에피소드가 있으면, 화면에는 에피소드 점수 평균(소수 첫째 자리)을 보여 준다. 정렬과 평균도 이 값으로 한다.
- **평균·통계:** 점수가 `null`인 것은 뺀다. 위시(`wish`)는 아직 안 본 것이라 기록 통계에 넣지 않는다.

## 쓰는 도구를 만들 때

- **읽기만:** 읽기만 하는 도구는 위 규칙만 지키면 된다.
- **`version` 확인:** 파일의 `version`이 도구가 아는 것보다 크면 쓰지 않는다. 모르는 필드는 지우지 말고 그대로 둔다.
- **sha로 쓰기:** 쓸 때는 읽을 때 받은 `sha`를 함께 보낸다. 409/422가 오면 다시 읽고 합친다.
- **`updatedAt` 올리기:** 쓸 때는 최상위 `updatedAt`을 지금 시각(ms)으로 올린다. 그래야 앱이 저장소 쪽이 더 새롭다는 걸 안다. 고친 작품·에피소드의 `updated`도 올린다.
- **id 형식:** 새 작품 id는 `m` + 아무 고유 문자열, 에피소드는 `e` + 고유 문자열이면 된다.
- **토큰과 키:** GitHub 토큰과 검색 키는 이 파일에 없다. 각 기기 브라우저 localStorage에만 있다.

### 허브 문서 연결

항목의 선택 필드 `hubRefs`는 `{ path, title, folder?, docKind?, updatedAt?, importedAt?, highlights? }`의 배열이다. 연결한 문서 또는 선택한 발췌의 출처를 기억한다. 서버에서 찾은 백링크·미리보기는 화면에서만 표시한다. 사용자가 선택해 가져온 문단은 기존 감상 또는 메모 필드에 저장한다.

`highlights`는 연결한 일기에서 형진이 표시한 글이다: `[{ p, start, text }]`. `text`는 일기에 적힌 그대로이고, `p`(문단 번호)와 `start`(문단 안 위치)는 다시 찾을 때 쓰는 힌트다. 일기가 바뀌면 화면이 `text`로 자리를 다시 찾는다. 하이라이트하지 않은 일기 내용은 저장하지 않는다. 선택 필드라서 `version`은 그대로다.
