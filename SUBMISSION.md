# NOVA ACE 포털 제출 자료

**2026년 12월 26일 · 제출 후보**

소개문, 커버, 플레이 컷, 미리보기 영상은 모두 이 판이다. 아직 어느 포털에도 올리지 않았다. 심사 결과와 실제 광고·저장 동작은 올린 뒤 그 채널에서 확인해야 한다. GitHub Pages의 공개판은 개편 전 화면이라 이 자료와 섞지 않는다.

## 게임 소개

**NOVA ACE** · 싱글플레이 우주 슈팅 · 키보드, 마우스와 터치

> 총은 알아서 나갑니다. 당신은 비키고, 고르고, 터뜨리세요.

수송선 열두 척을 이끌고 여덟 관문을 지나 집으로 돌아가는 호위 비행입니다. 좌우로 움직여 탄을 피하면 무기가 자동으로 나갑니다. 탄을 아슬아슬하게 스치면 서지가 차고, 가득 차면 화면의 탄을 지우며 반격할 수 있습니다.

레벨이 오를 때마다 강화 셋 가운데 하나를 고릅니다. 무기 넷을 비행 중에 바꿔 쓰고, 짝이 맞는 강화를 모으면 무기가 진화합니다. 관문 끝에는 공격 방식이 저마다 다른 보스가 기다립니다.

기체 여섯 대, 보스 여덟, 관문 여덟, 열두 장의 명령서, 업적 31개, 날마다 바뀌는 계약이 있습니다. 모은 고철로 기체를 사고 강화해 다음 비행을 시작합니다.

## English listing

**NOVA ACE** · Single-player space shooter · Action, arcade, upgrades, bosses

> Your guns fire themselves. You dodge, choose and unleash.

Escort a convoy of twelve haulers through eight gates and bring them home. Steer left and right while your weapons fire on their own. Skim past enemy shots to charge SURGE, then release it to wipe the screen and strike back.

Pick one of three upgrades every time you level up. Swap between four weapons in flight, and collect matching upgrades to evolve them. A boss with its own attack pattern waits at the end of every gate.

Fly six ships, face eight bosses, work through twelve sets of orders, earn 31 honors and take on a new contract each day. Spend the salvage you bring back on ships and upgrades before the next flight.

**Controls** — Move with the arrow keys or A and D, or drag with the mouse or a finger. Firing is automatic. Press Space to release SURGE when it is full. Press 1 to 4 to switch weapons and Esc to pause. Play in portrait or landscape.

## 조작

|기능|키보드·마우스|화면 조작|
|---|---|---|
|이동|좌우 방향키, A와 D, 마우스로 끌기|터치로 끌기|
|사격|자동|자동|
|서지|Space|SURGE 단추|
|무기 바꾸기|1, 2, 3, 4|무기 그림|
|강화 고르기|방향키와 Enter, 클릭|카드 누르기|
|일시정지|Esc|일시정지 단추|

포털판의 화면 글자는 영어다. 한국어는 토스판에만 들어간다.

## 플레이 컷

[플레이 컷 6장](press/stills/)은 모두 1920×1080 JPG다. 첫 이미지에는 [MONARCH](press/stills/01-laser-boss.jpg)를 권한다.

|장면|보이는 것|
|---|---|
|[MONARCH](press/stills/01-laser-boss.jpg)|날개 달린 보스에게 레이저를 쏘는 순간|
|[GATEKEEPER](press/stills/02-gatekeeper.jpg)|마지막 보스와 끝까지 키운 확산탄|
|[서지](press/stills/03-surge.jpg)|탄을 지우며 퍼지는 충격파|
|[레일](press/stills/04-rail-chain.jpg)|줄지어 꿰뚫는 레일과 연쇄 표시|
|[선택 문](press/stills/05-gates.jpg)|방패와 고철 가운데 하나를 고르는 문|
|[보스 등장](press/stills/06-boss-intro.jpg)|WARDEN 경고 화면|

12월 26일 판의 영어 화면을 WebKit에서 자동 조종으로 찍었다. 장면마다 관문과 무기 단계를 정해 두었으므로 한 판을 이어 찍은 기록이나 사람의 플레이로 소개하지 않는다.

## CrazyGames용 커버와 미리보기

[공식 규격](https://docs.crazygames.com/requirements/game-covers/)에 맞췄다. 올린 뒤 포털이 다시 압축한 모습은 그때 확인한다.

|방향|커버 PNG|미리보기 MP4|
|---|---|---|
|가로|[1920×1080](press/crazygames/cover-1920x1080.png)|[1920×1080 · 16초](press/crazygames/preview-landscape.mp4)|
|세로|[800×1200](press/crazygames/cover-800x1200.png)|[1080×1620 · 16초](press/crazygames/preview-portrait.mp4)|
|정사각|[800×800](press/crazygames/cover-800x800.png)|해당 없음|

- 커버에는 게임 제목 말고 다른 글자가 없다. 만드는 코드는 `tools/covers/make.mjs`다.
- 영상은 첫 프레임이 커버이고 이어서 레일, 서지, MONARCH, 선택 문, GATEKEEPER 다섯 장면이다. 30fps, 정상 속도이며 소리 트랙과 커서, 덧붙인 글자가 없다. `tools/covers/film.mjs`로 찍고 `tools/covers/cut.sh`로 잇는다.

## 소리와 사용 권리

- 효과음 출처와 만드는 방법은 [소리 문서](docs/sound-sources-20261127.md)에 적었다.
- 배경 음악 세 곡은 Suno의 유료 구독 기간에 만들었다. 작업 공간의 원곡 여섯 개는 모두 2026-11-27 01:15~01:16(한국 시각)에 생성됐고 구독은 11월 23일에 시작했다.

## 패키지 확인

저장소 루트에서 실행한다. Node.js와 Playwright WebKit이 필요하다.

```sh
node scripts/package-portal.mjs
cd toss
node scripts/verify-portal-package-webkit.mjs
node scripts/verify-portal-ads-webkit.mjs
```

- 이번 ZIP은 36개 파일, 14,527,305바이트이며 SHA-256은 `0d5e9c63dd740b138a3d6c9abf6b5e8faa2298ed0e57a4533cca86b413951699`이다. 첫 화면까지 받는 양은 10MB다.
- 공개 주소에서만 쓰는 순위표, 이용 집계, 모의 광고는 `//@pages` 표시로 묶음에서 빠진다.
- 묶음을 800×450, 907×510과 휴대폰 가로 844×390에서 열어 기체 여섯 대, 11px보다 작은 글자 0개, 외부 요청과 오류 0건을 확인했다. 시작 단추를 한 번 누르면 바로 비행한다. 실제 포털은 플랫폼 SDK를 요청한다.

|변경 범위|검사|
|---|---|
|보상 광고 단추와 광고 오류 코드|node scripts/verify-portal-ads-webkit.mjs|
|SDK 신호와 플레이 시작·중지|node scripts/verify-portal-events-webkit.mjs|
|화면 주사율과 게임 속도|node scripts/verify-portal-pace-webkit.mjs|
|광고 앞뒤의 소리|node scripts/verify-ad-audio.mjs|
|강화 화면과 방어선|node scripts/verify-breach.mjs|

## 포털에서의 동작과 남은 판단

- 보상 광고 단추는 광고가 실제로 나오는 지면에서만 보인다. CrazyGames의 1차 공개에서는 광고가 꺼져 있고, [눌러도 소용없는 보상 단추](https://docs.crazygames.com/requirements/ads/)는 거절 사유다. 처음에는 단추를 숨겨 두고, 다시 출격할 때 부르는 중간 광고의 답을 보고 정한다. 광고가 나왔거나 잠시 재고가 없다는 답이면 단추를 보이고, 꺼져 있거나 차단됐다는 답이면 숨긴다. 이 결과는 다음 방문까지 기억한다.
- 광고가 없는 지면에서는 강화를 하나 더 권하는 화면도 띄우지 않고 바로 비행으로 돌아간다.
- 정식 공개로 넘어간 뒤 단추가 다시 나타나는지는 실제 포털에서 확인해야 한다. 로컬 검사는 모의 SDK로 했다.
- 사람이 처음 해 본 기록, 실제 휴대폰 속도와 음향은 아직 확인하지 않았다.
