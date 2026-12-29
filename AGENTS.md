# NOVA ACE — 현행판 (3D · Three.js)

**이 레포가 NOVA ACE 의 유일한 현행 소스다.** 2026-12-26 이름을 바꿨다. 보이는 이름만 바꾸고 저장 키(`ns2_*`), 이용 집계 키와 토스 appName(`nova-surge`), 산출물 이름, 저장소·공개 주소는 이용자 기록과 옛 링크가 이어지도록 그대로 둔다. 필살기 이름 SURGE도 그대로다. 가로 화면 3D 오토파이어 서바이버(graze → SURGE).

> ⚠️ 2D Phaser 세로 슈팅판은 **폐기**됐다(2026-07 3D 재구축으로 대체). 그 코드는 `~/dev/_archive/nova-surge-2d`
> (원격 sh-binx/nova-surge 의 `archive/*` 브랜치·태그)에 보관만 한다. **거기서 작업·자산·로고를 가져오지 말 것** —
> 2026-09-27 앱인토스 이식이 2D판으로 잘못 진행돼 되돌렸다.

## 구조

- `slice/index.html` — **게임 전체(편집 대상)**. 단일 HTML: CrazyGames SDK 스크립트 → Three.js r128 인라인(한 줄) →
  GLTFLoader 인라인 → 게임 코드(약 3926행부터). 빌드 단계 없음 — 이 파일을 직접 고친다.
- `slice/ship*.glb` — 기체 3종 메시 · `slice/og.png` — 링크 미리보기
- `index.html` — 루트 → `./slice/` 리다이렉트
- 배포 = **`git push`** (GitHub Pages: https://undefined-labs.dev/play/nova-ace)

## 앱인토스(Apps in Toss) 빌드 — `toss/`

같은 `slice/index.html` 을 입력으로 `nova-surge.ait` 를 만든다(게임 소스는 하나).
- `cd toss && npm ci && npm run build:toss` → `scripts/prepare.mjs`(포털 영역 제거·한글 폰트·GLB 압축) → vite → 번들 스캔 → `ait build`
  → `out/nova-surge.test.ait` + 영수증 JSON. **QR·테스트용 — 광고는 테스트 ID(`ait-ad-test-*`) 고정.**
- **출시 번들은 `npm run build:toss:release`** 뿐이다(`vite build --mode release` → `toss/.env.release` 의 운영 광고 ID →
  `out/nova-surge.release.ait`). 스캔이 채널마다 반대쪽 ID 가 섞이면 실패시킨다. 운영 ID 로 테스트 광고를 부르면 제재 대상 —
  출시 번들로 e2e·QR 테스트를 하지 않는다. 업로드는 `npm run deploy:toss:test|release`(경로 지정 — 루트 `.ait` 없음).
- 소스의 이음새: `<!--@portal{-->…<!--@portal}-->`·`//@portal{ … //@portal}` 영역(CrazyGames SDK·Supabase·OG)은 토스 번들에서 빠진다.
  게임 코드의 `PF`(= `window.__NS_PF`)가 있으면 광고·저장·리더보드·번역을 토스 플랫폼으로 보낸다 — 포털에선 `PF=null` 이라 기존 동작 그대로.
  **이 마커를 지우거나 옮기면 `prepare.mjs` 가 실패한다**(의도된 안전장치).
- 한국어는 표시 계층 번역(`toss/src/i18n/ko.json`) — 새 영문 문구를 추가하면 사전에도 넣고 `npm run e2e` 의 한국어 스캔으로 확인.
- 검증: `npm run e2e`(toss: 폰 가로 844×390 + this-엄격 SDK mock / portal: 포털판 회귀, Supabase 스텁)
- 콘솔·심의 제출 자료는 `store/`(gitignore — 사업자 정보 포함, 커밋 금지).

## 원스토어 빌드 — `toss/`

토스판과 같은 화면에 연결부(`toss/src/onestore.ts`)만 바꿔 물린다. 한국어판이고 광고와 순위표가 없으며, 원스토어 앱이 확인된 뒤에만 게임을 켠다.
- `cd toss && npm run build:onestore` → `dist/onestore/`(저장소에는 넣지 않는다). 검증은 `node scripts/verify-onestore-webkit.mjs`.
- 휴대폰에서 해 보기: `node scripts/play-onestore-on-phone.mjs <폴더> --serial <기기>`. 앱은 흉내 낸다.
- 올리는 곳의 보안 정책 `script-src`에 `'wasm-unsafe-eval'`과 `https://h5sdk.onestore.net`이 있어야 한다. 앞의 것은 기체 모형의 압축을 푸는 데 쓴다.
- 상점 그림은 `press/onestore/`. 대표 그림은 `node tools/covers/feature.mjs press/onestore/feature-1024x578.jpg`, 스크린샷 여섯 장은 `node tools/covers/store.mjs press/onestore/ko`, 영상 재료는 `node tools/covers/film.mjs <장면> land <폴더> --ko`로 찍는다.
- 카메라를 따로 움직인 장면은 `node tools/covers/shoot.mjs <장면 파일.mjs> <장면> <폴더>`로 한 장씩 찍는다. 그 시각에 난 효과음도 함께 나온다.
- 홍보 영상의 실사 장면은 블렌더로 만든다. `tools/film/real.py`가 게임과 같은 모양에 실제 재질을 입히고(예고편에만 나오는 화물선과 관문은 `convoy.py`), `tools/film/film.py`가 장면을 찍는다. 하나가 15GB쯤 쓰니 메모리 여유를 보고 많아도 네 개까지만 함께 돌린다.
  - 이야기: 선단과 첫 관문(opening) → 호위(escort) → 습격(ambush) → 돌진(dive) → 스침(graze) → 실제 플레이 → 보스 넷(b1~b4) → 모으기(face, stand) → 서지(burst) → 무너짐(breakup) → 관문 통과(through) → 귀환(home). 진짜 지구는 마지막 둘에만 나오고, 그 앞은 관문마다 다른 별(`WORLD`)이다. stand와 burst는 같은 적과 탄(`swarm`)을 써서 이어진다.
  - 모델 폴더에 `earth.jpg`가 있어야 한다: 나사 Worldview 스냅샷의 `VIIRS_NOAA20_CorrectedReflectance_TrueColor`를 90도 조각 여덟 장으로 받아 16384×8192로 잇는다. 태평양 날짜 경계에 이음선이 있으니 화면에 걸리지 않게 `turn`으로 돌린다.
  - 플레이 장면·자막·소리·이어 붙이기는 `tools/film/edit/`: `node tools/covers/shoot.mjs tools/film/edit/play.mjs <장면> <폴더> --size 2560x1440`, `titles.mjs`(글꼴 Archivo·Pretendard, 둘 다 OFL), `sound.py`(film.py가 장면마다 남기는 폭발 기록 json으로 시각을 맞춘다), `cut.py`.
- 게임 화면이나 문구를 고치면 토스판과 함께 이 판도 다시 만들고 시험한다.

## 로컬 실행

포트 대역 **3030–3034** (`PORTS.md`). `sh scripts/serve.sh` — 대역에서 빈 첫 포트로 정적 서버.

## 브랜드 자산

로고·커버는 **게임 타이틀 화면(3D 기체 + 네온 워드마크)** 기준. 2D 픽셀 키아트(`promo/keyart-a.png` 등 2D 레포 자산)는 구버전이다.

## 규약

- 작업 전 `git status`, `git add` 는 스코프 지정만.
- 이 레포는 **공개**다 — 내부 사정·고객 정보를 커밋하지 않는다.
