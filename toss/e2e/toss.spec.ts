import { test, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

// 앱인토스 빌드(dist/) e2e — 폰 가로(844×390, 터치) + this-엄격 SDK mock(e2e/mock-sdk.js) + safe area 인셋 모의.
const MOCK = fileURLToPath(new URL('./mock-sdk.js', import.meta.url))
const URL_ = () => process.env.TOSS_URL! + '?dev'
const INSETS = { top: 0, left: 47, right: 47, bottom: 21 }

type Errs = string[]
async function open(page: Page, opts: { mockCfg?: object; mock?: boolean } = {}): Promise<{ errs: Errs; bootMs: number }> {
  const errs: Errs = []
  page.on('pageerror', e => errs.push('pageerror: ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errs.push('console.error: ' + m.text()) })
  if (opts.mock !== false) {
    await page.addInitScript(cfg => { (window as any).__MOCK_CFG__ = cfg }, { insets: INSETS, ...(opts.mockCfg ?? {}) })
    await page.addInitScript({ path: MOCK })
  }
  const t0 = Date.now()
  await page.goto(URL_())
  await expect(page.locator('#playBtn')).toBeVisible()
  await page.waitForFunction(() => (window as any).__bootT != null && typeof (window as any).__begin === 'function')
  const bootMs = Date.now() - t0
  return { errs, bootMs }
}
const st = (page: Page) => page.evaluate(() => (window as any).__slice.state)
const pf = (page: Page) => page.evaluate(() => (window as any).__toss.state())
const mock = <T>(page: Page, expr: string) => page.evaluate(expr) as Promise<T>

/** 한국어 스캔: #ui 전체 텍스트 노드(숨김 포함) + 오버레이. 영문 단어 = 실패(브랜드·약어 허용 목록 제외). 보이는 요소 넘침도 검사. */
async function koScan(page: Page, label: string) {
  const r = await page.evaluate(() => {
    const ALLOW = /^(NOVA|SURGE|LV\d*|L\d+|W\d+|HP|XP|[EHN])$/
    const bad: string[] = []
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement
      if (!p || p.closest('script,style')) continue
      for (const word of (n.textContent || '').match(/[A-Za-z]{2,}[A-Za-z0-9]*/g) || []) if (!ALLOW.test(word)) bad.push(`${word} ← "${(n.textContent || '').trim().slice(0, 60)}"`)
    }
    const over: string[] = []
    const vw = innerWidth, vh = innerHeight
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('#ui *, .ait-snd, .ait-card *'))) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue
      if (!el.childNodes.length || ![...el.childNodes].some(c => c.nodeType === 3 && c.textContent!.trim())) continue
      const rc = el.getBoundingClientRect()
      if (rc.width === 0) continue
      if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== 'visible') over.push(`넘침 ${el.className || el.id}: ${el.textContent!.trim().slice(0, 30)}`)
      if (rc.right > vw + 1 || rc.left < -1 || (rc.bottom > vh + 1 && !el.closest('#feats'))) over.push(`화면밖 ${el.className || el.id}: ${el.textContent!.trim().slice(0, 30)}`)
    }
    return { bad: [...new Set(bad)], over }
  })
  expect(r.bad, `${label}: 미번역 영문`).toEqual([])
  expect(r.over, `${label}: 넘침/화면 밖`).toEqual([])
}

/** 토스 내비게이션 바(우상단 더보기·X) 영역에 게임 조작 요소가 없어야 한다. */
async function navZoneClear(page: Page, label: string) {
  const hits = await page.evaluate(() => {
    const zone = { l: innerWidth - 130, t: 0, r: innerWidth, b: 52 }
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('button, .btn, .play, .hbtn, .dchip, .card, .wchip, #pauseBtn, #sbtn, .pcard, .hnav button, .ait-snd'))) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || !el.offsetParent) continue
      const r = el.getBoundingClientRect()
      if (r.width && r.right > zone.l && r.left < zone.r && r.top < zone.b && r.bottom > zone.t) out.push((el.id || el.className) + ` @${Math.round(r.left)},${Math.round(r.top)}`)
    }
    return out
  })
  expect(hits, `${label}: 우상단 토스 X 영역 침범`).toEqual([])
}

test('부트 · 가로 고정 · 식별키 저장소 · safe area · 첫 화면 10초 이내 · 콘솔 에러 0', async ({ page }) => {
  const { errs, bootMs } = await open(page)
  const s = await pf(page)
  console.log(`[boot] 첫 화면까지 ${bootMs}ms · 플랫폼 init ${await page.evaluate(() => (window as any).__bootT)}ms`)
  expect(bootMs).toBeLessThan(10_000)
  expect(await mock(page, 'window.__mock.orientation')).toBe('landscape')
  expect(s.userKey).toBe('mockUserHash01')
  expect(s.storageOk).toBe(true)
  await expect.poll(async () => (await pf(page)).ads).toEqual({ interstitial: 'loaded', rewarded: 'loaded' }) // 부트 직후 사전 로드
  const ui = await page.locator('#ui').boundingBox()
  expect(ui!.x).toBe(INSETS.left)
  expect(844 - (ui!.x + ui!.width)).toBe(INSETS.right)
  expect(390 - (ui!.y + ui!.height)).toBe(INSETS.bottom)
  await expect(page.locator('.ait-modal, .ait-notice')).toHaveCount(0) // 진입 즉시 모달·바텀시트 없음
  await koScan(page, '타이틀')
  await navZoneClear(page, '타이틀')
  expect(await mock(page, 'window.__mock.violations')).toEqual([])
  expect(errs).toEqual([])
})

test('한 판 플레이 — 레벨업 카드 · 보스 · 크레이트 보너스(보상형) · 사망 · 부활(보상형) · 한국어 스캔', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn')
  expect((await st(page)).ST).toBe('play')
  await page.evaluate(() => (window as any).__ai(3))
  await expect.poll(async () => (await st(page)).kills, { timeout: 20_000 }).toBeGreaterThan(0) // 개전 소강(1.8s) 뒤 첫 격추
  await page.waitForTimeout(4000)
  const s1 = await st(page)
  console.log(`[run] t=${s1.t}s: kills ${s1.kills} · fps ${s1.fps} · hp ${s1.hp}`)
  await koScan(page, '인게임 HUD'); await navZoneClear(page, '인게임 HUD')

  await page.evaluate(() => (window as any).__test.addXP())
  await expect(page.locator('#modal')).toHaveClass(/on/)
  await expect(page.locator('#modal h2')).toHaveText('레벨 업')
  await koScan(page, '레벨업 카드')
  await page.locator('#cards .card').first().click()
  await expect(page.locator('#modal')).not.toHaveClass(/on/)

  await page.evaluate(() => (window as any).__test.spawn('warden', 0))
  await expect(page.locator('#ebar')).toBeVisible()
  await expect(page.locator('#ebar span')).toHaveText('워든 / Ⅰ')
  await koScan(page, '보스'); await navZoneClear(page, '보스')
  expect(await page.evaluate(() => (window as any).__test.killBoss())).toBe(true)

  // 크레이트 → 기본 픽 → 보너스 프롬프트 → 보상형(보상 지급)
  // 시작 60초 전에는 광고를 제안하지 않는다(2026-11-26 UI 1차) — 기본 픽만 주고 바로 전투로
  await page.evaluate(() => (window as any).__test.grab())
  while (await page.locator('#modal.on').count()) { await page.locator('#cards .card').first().click(); await page.waitForTimeout(80) }
  await expect(page.locator('#reward')).not.toHaveClass(/on/)
  await page.evaluate(() => (window as any).__test.setT(61))
  await page.evaluate(() => (window as any).__test.grab())
  while (await page.locator('#modal.on').count()) { await page.locator('#cards .card').first().click(); await page.waitForTimeout(80) }
  await expect(page.locator('#reward')).toHaveClass(/on/)
  { // 거절 버튼은 광고 버튼과 같은 크기
    const [ad, skip] = await page.locator('#rwAd,#rwCont').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.width, r.height] }))
    expect(Math.abs(ad![0]! - skip![0]!)).toBeLessThan(1); expect(Math.abs(ad![1]! - skip![1]!)).toBeLessThan(1)
  }
  await koScan(page, '보너스 프롬프트')
  await page.click('#rwAd')
  await expect.poll(() => mock(page, 'window.__mock.adShows.length')).toBe(1)
  expect(await mock(page, 'window.__mock.adShows[0].id')).toBe('ait-ad-test-rewarded-id')
  expect((await pf(page)).audio.holds).toContain('ad') // 광고 중 오디오 정지
  await expect(page.locator('#modal')).toHaveClass(/on/) // 보상 = BONUS 픽
  await expect(page.locator('#modal h2')).toHaveText('보너스')
  expect((await pf(page)).audio.holds).toEqual([])
  await page.locator('#cards .card').first().click()

  // 사망 → 부활(보상형)
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#over')).not.toHaveClass(/off/)
  await koScan(page, '게임 오버'); await navZoneClear(page, '게임 오버')
  expect((await mock(page, 'window.__mock.scores')) as string[]).toHaveLength(0) // 개발 검수 점수는 게임센터에 제출하지 않음
  await page.click('#reviveAd')
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  const s2 = await st(page)
  expect(s2.hp).toBeGreaterThan(0)
  expect(await mock(page, 'window.__mock.adShows.length')).toBe(2)
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#reviveAd')).toBeHidden() // 부활은 판당 1회
  expect(await mock(page, 'window.__mock.violations')).toEqual([])
  expect(errs).toEqual([])
})

test('보상형 — 끝까지 안 보면(skip) · 표시 실패(fail) 보상 없음 · ×2 샐비지는 보상 시에만', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn')
  await page.evaluate(() => (window as any).__test.setSalv(0))
  await page.waitForTimeout(500)
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#over')).not.toHaveClass(/off/)
  await expect(page.locator('#retryBtn')).toBeFocused()
  await page.keyboard.press('Tab') // 화면에 놓인 순서대로 다시 시작 다음은 부활이다
  await expect(page.locator('#reviveAd')).toBeFocused()
  for (const mode of ['skip', 'fail']) {
    await page.evaluate(m => { (window as any).__mock.adMode = m }, mode)
    await page.keyboard.press('Enter')
    await expect(page.locator('#aitToast')).toHaveText(mode === 'skip'
      ? '광고를 끝까지 보면 보상을 받을 수 있어요' : '광고를 재생하지 못했어요. 잠시 후 다시 시도해 주세요')
    await expect(page.locator('#reviveAd')).toBeFocused()
    await expect.poll(async () => (await pf(page)).ads.rewarded).toBe('loaded')
    expect((await st(page)).ST).toBe('over') // 부활 안 됨
    await expect(page.locator('#reviveAd')).toBeVisible()
  }
  // ×2 샐비지: 이번 판 획득분이 있을 때만 버튼 노출 — 획득분을 만들고 다시 사망
  await page.evaluate(() => { (window as any).__mock.adMode = 'reward' })
  await page.click('#reviveAd')
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  await page.evaluate(() => (window as any).__test.setT(19.6)) // 웨이브 경계 직전 → 웨이브 틱으로 salvRun 누적
  await expect.poll(async () => (await st(page)).salvRun).toBeGreaterThan(0)
  await page.evaluate(() => (window as any).__die())
  const before = (await st(page)).metaSalv
  await expect(page.locator('#salvAd')).toBeVisible()
  {
    const earned = await page.evaluate(() => (window as any).__slice.state.metaSalv)
    await page.evaluate(() => { (window as any).__mock.adMode = 'skip' })
    await page.locator('#salvAd').press('Enter')
    await expect(page.locator('#aitToast')).toHaveText('광고를 끝까지 보면 보상을 받을 수 있어요')
    await expect(page.locator('#salvAd')).toBeFocused()
    await expect.poll(async () => (await pf(page)).ads.rewarded).toBe('loaded')
    expect((await st(page)).metaSalv).toBe(earned) // 보상 없음
    await page.evaluate(() => { (window as any).__mock.adMode = 'reward' })
    await page.keyboard.press('Space')
    await expect(page.locator('#salvAd')).toBeHidden()
    await expect(page.locator('#retryBtn')).toBeFocused()
    expect((await st(page)).metaSalv).toBeGreaterThan(before)
  }
  expect(await mock(page, 'window.__mock.violations')).toEqual([])
  expect(errs).toEqual([])
})

test('전면형 — 부트 후 180초 전엔 없음 · 이후 다시 시작에서 사전 고지 → 광고 → 새 판 · 연속 차단', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn'); await page.waitForTimeout(300)
  await page.evaluate(() => (window as any).__die())
  await page.click('#retryBtn')
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  expect(await mock(page, 'window.__mock.adShows.length')).toBe(0) // 쿨다운(부트 기준)
  await page.evaluate(() => { const o = Date.now.bind(Date); Date.now = () => o() + 200_000 }) // 시계 +200초
  await page.evaluate(() => (window as any).__die())
  await page.click('#retryBtn')
  await expect(page.locator('#aitAdNotice')).toBeVisible()
  await expect(page.locator('#aitAdNotice')).toContainText('잠시 후 광고가 재생돼요')
  expect(await mock(page, 'window.__mock.adShows.length')).toBe(0) // 고지 먼저
  await expect.poll(() => mock(page, 'window.__mock.adShows.length')).toBe(1)
  expect(await mock(page, 'window.__mock.adShows[0].id')).toBe('ait-ad-test-interstitial-id')
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  await page.evaluate(() => (window as any).__die())
  await page.click('#retryBtn')
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  expect(await mock(page, 'window.__mock.adShows.length')).toBe(1) // 연속 차단
  expect(errs).toEqual([])
})

test('안드로이드 뒤로가기 → 종료 확인 모달 → 계속 / 종료(Screen.close)', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn'); await page.waitForTimeout(500)
  await page.evaluate(() => (window as any).__mock.back())
  await expect(page.locator('#aitExit')).toBeVisible()
  await expect(page.locator('#aitExit')).toContainText('게임을 종료할까요?')
  expect((await st(page)).ST).toBe('pause') // 모달 뒤에서 게임 정지
  await koScan(page, '종료 모달')
  await page.evaluate(() => (window as any).__mock.back()) // 모달 위 뒤로가기 = 계속하기
  await expect(page.locator('#aitExit')).toHaveCount(0)
  expect((await st(page)).ST).toBe('pause')
  await page.evaluate(() => (window as any).__mock.back())
  await page.getByRole('button', { name: '계속하기' }).last().click()
  await expect(page.locator('#aitExit')).toHaveCount(0)
  await page.evaluate(() => (window as any).__mock.back())
  await page.getByRole('button', { name: '종료하기' }).click()
  await expect.poll(() => mock(page, 'window.__mock.closed')).toBe(true)
  expect(errs).toEqual([])
})

test('항로·기체 화면의 뒤로가기는 종료 창 대신 앞 화면으로 돌아간다', async ({ page }) => {
  const { errs } = await open(page)
  for (const [button, screen] of [['#routeBtn', '#route'], ['#hangarBtn', '#hangar']]) {
    await page.click(button!)
    await expect(page.locator(screen!)).toBeVisible()
    await page.evaluate(() => (window as any).__mock.back())
    await expect(page.locator('#aitExit')).toHaveCount(0)
    await expect(page.locator('#start')).toBeVisible()
    expect((await st(page)).ST).toBe('start')
  }
  await page.evaluate(() => (window as any).__mock.back())
  await expect(page.locator('#aitExit')).toBeVisible()
  expect(errs).toEqual([])
})

test('항로 화면의 관문 그림이 묶음에서도 모두 뜬다', async ({ page }) => {
  // 미리보기 서버는 없는 파일에도 200 으로 첫 화면을 돌려준다. 상태 코드가 아니라 받은 것의 종류로 가린다.
  const got: string[] = [], lost: string[] = []
  page.on('response', r => { if (/\/fleet\/.*\.webp/.test(r.url())) (/^image\//.test(r.headers()['content-type'] ?? '') ? got : lost).push(new URL(r.url()).pathname) })
  await open(page)
  await page.click('#routeBtn')
  await expect(page.locator('#route')).toBeVisible()
  for (const n of ['warden', 'elite', 'monarch', 'hive', 'minelayer', 'twin', 'aegis', 'gatekeeper', 'door'])
    await expect.poll(() => [...got, ...lost].some(u => u.endsWith(`/hero-${n}.webp`)), { message: n }).toBe(true)
  expect(lost).toEqual([])
})

test('백그라운드 → 오디오 즉시 정지 · 게임 일시정지 / 복귀 → 재생 · 사운드 토글 저장', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn'); await page.waitForTimeout(600)
  expect(await page.evaluate(() => (window as any).__NS_PF && (window as any).__toss.state().audio.ctx)).toBe('running')
  const setHidden = (h: boolean) => page.evaluate(v => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') })
    document.dispatchEvent(new Event('visibilitychange'))
  }, h)
  await setHidden(true)
  await expect.poll(async () => (await pf(page)).audio.ctx).toBe('suspended')
  expect((await st(page)).ST).toBe('pause')
  await setHidden(false)
  await expect.poll(async () => (await pf(page)).audio.ctx).toBe('running')

  await page.click('#resumeBtn').catch(() => {})
  await page.click('#pauseBtn')
  await expect(page.locator('#aitSnd')).toBeVisible()
  await koScan(page, '일시정지')
  // 음악만 끄면 효과음은 남는다(전체 음소거 아님) · 둘 다 끄면 전체 음소거
  await page.click('#aitMus')
  expect((await pf(page)).audio.sysMuted).toBe(false)
  expect(await page.evaluate(() => (window as any).__test.auState())).toMatchObject({ musOff: true, sfxOff: false })
  await expect(page.locator('#aitMus')).toContainText('음악 꺼짐'); await expect(page.locator('#aitSfx')).toContainText('효과음 켜짐')
  await page.click('#aitSfx')
  expect((await pf(page)).audio.sysMuted).toBe(true)
  await expect(page.locator('#aitSfx')).toContainText('효과음 꺼짐')
  const store = await mock<Record<string, string>>(page, 'window.__mock.store()')
  expect(store['u:mockUserHash01:ns2_mus']).toBe('0'); expect(store['u:mockUserHash01:ns2_sfx']).toBe('0'); expect(store['u:mockUserHash01:ns2_snd']).toBe('0')
  await page.reload()
  await page.waitForFunction(() => (window as any).__bootT != null)
  await expect(page.locator('#aitMus')).toContainText('음악 꺼짐'); await expect(page.locator('#aitSfx')).toContainText('효과음 꺼짐')
  expect(errs).toEqual([])
})

test('기록 유지 — 토스 Storage(유저 키 단위)에서 복원 · 계정 바뀌면 미러 비움 · 리더보드 열기', async ({ page }) => {
  const { errs } = await open(page)
  await page.evaluate(() => (window as any).__test.setSalv(12345))
  await expect.poll(async () => JSON.parse((await mock<Record<string, string>>(page, 'window.__mock.store()'))['u:mockUserHash01:ns2_meta'] || '{}').salv).toBe(12345)
  await page.evaluate(() => { for (const k of ['ns2_meta', 'ns2_best', 'ns2_name', 'ns2_snd']) localStorage.removeItem(k) }) // 웹뷰 localStorage 유실 가정
  await page.reload()
  await page.waitForFunction(() => (window as any).__bootT != null)
  await expect(page.locator('#startBalV')).toHaveText('◆ 12,345')
  await page.click('#hangarBtn')
  await page.waitForFunction(()=>(window as any).__hangar.state().ready);
  await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await page.screenshot({path:'/tmp/nova-toss-hangar.png'});
  console.log('[hangar]',await page.locator('.hwrap').boundingBox());
  await koScan(page, '기체 화면 A'); await navZoneClear(page, '기체 화면')
  for (const _ of [1, 2]) { await page.click('#hNext'); await page.waitForTimeout(250); await koScan(page, '기체 화면 B/C') }
  await page.click('#hBack')
  await page.click('#lbBtn')
  expect(await mock(page, 'window.__mock.lbOpened')).toBe(1)
  await expect(page.locator('#lb')).toHaveClass(/off/) // 자체(외부) 리더보드 화면은 쓰지 않는다
  expect(errs).toEqual([])
})

test('캔버스 문구(배너·수치) 번역 — 게임이 만드는 문자열 전수', async ({ page }) => {
  await open(page)
  const res = await page.evaluate(() => {
    const t = (window as any).__NS_PF.t as (s: string) => string
    const boss = ['WARDEN', 'DREAD CROWN', 'MONARCH', 'HIVE MOTHER', 'TWIN VIPERS', 'MINELAYER', 'AEGIS RING', 'GATEKEEPER']
    const zones = ['DEEP SPACE', 'MARS ORBIT', 'ION NEBULA', 'RED GIANT', 'WORMHOLE', 'SHATTER BELT', 'PALE DWARF', 'LAST GATE']
    const W = ['PULSE', 'SPREAD', 'LASER', 'RAIL']
    const evo = ['TWIN STREAM', 'PIERCING ROUNDS', 'WIDE ARC', 'BACK SPREAD', 'CHARGE LANCE', 'CHAIN ARC', 'WIDE BEAM', 'SPLIT BEAM']
    const s: string[] = ['Core', 'Warp', 'Intercept', 'Hold here', 'Dodge', 'Cargo', 'Cargo lost', 'Shield or cargo — dodge two strikes',
      'Shield +1', 'Outside beam', 'PARRY', 'Dive', 'Convoy relay', 'Fly through one gate to claim supplies',
      'Escort the convoy through eight gates', 'Convoy cleared the gate', '◆ WAVE 1', '◆ WAVE 17', 'stay sharp',
      'Follow the arrows out of the beam', 'Dodge the dive, then counter',
      'Strike just after the warp', 'Shoot down the new drones first',
      'Dodge bursts from alternating sides', 'Shoot the mines before they burst',
      'Break the rotating shields', 'Fly through the gap in the wall',
      'Enemy fire — slip between shots', 'Enemy fire — use SURGE before impact',
      'GRAZE', 'safe', 'AEGIS SHIELDS DOWN', 'WINGMAN DOWN — VIPER ENRAGED', 'GATEKEEPER — FINAL PHASE', 'WARDEN — OVERLOAD', 'DREAD CROWN — FRENZY', 'MONARCH — MIRAGE', 'HIVE MOTHER — BROOD FRENZY', 'MINELAYER — BROADSIDE',
      '✦ REPAIR', '✦ MAGNET', '✦ BOMB', '✦ BARRIER', '✦ SEEKER', 'Hold foes ahead to lock on', 'Locked on', 'Full lock', '✦ SECOND WIND', 'CRIT', 'BLOCK',
      'CHAFF wings — both flanks', 'SCOUT line & WEAVER', 'SPLITTER & BOMBER', 'WEAVER — evasive fliers', 'SPLITTER — splits on death', 'LANCER pincer attack', 'high-density swarm', 'TURRET emplacements', 'CRAB flankers', 'WORM chains', 'LAMPREY — curving shots',
      '✦ RAPID FIRE · LV3', '✦ OVERCHARGE · LV2 ×2', '✦ Emergency Repair', '✦ PULSE +1 · LV4', 'Joined fleet — VOID RAY', 'EVOLVE — VULCAN STORM']
    for (const b of boss) s.push('⚠ ' + b, '⚠ ' + b + ' ++', b + ' DOWN')
    for (const z of zones) s.push('▸ ENTERING ' + z)
    s.push(...(window as any).__test.routeWords(), 'Gate 4 · RED GIANT', 'Fly gate 4', 'From gate 4', 'Clear gate 3 to open this route.', 'Breaches 2 · Hull 64%',
      'Beyond gate 8', 'Still open', 'Shut', 'Fly to the door', 'From the door', 'Eight keepers, one after another', 'Watches held', 'Each new watch', 'Door',
      'Take one burden for the rest of this flight', 'Salvage +25%', 'WATCH 3', 'WATCH 12', '▸ WATCH 1 OF 8', '▸ WATCH 9', 'Watch 2 held', 'Watch 2 · THE DOOR', 'Borrows from MONARCH', 'Borrows from HIVE MOTHER · AEGIS RING',
      '8 WATCHES HELD · WAVE 80', 'THE DOOR IS SHUT', 'THANK YOU, KEEPER', 'YOU ARE ON THE FAR SIDE', '— fly as long as you like', 'THE GATE WILL NOT CLOSE', '— hold the door for eight watches',
      'Daily contract done ◆ +500', '✦ Halfway home ◆ +400', 'Fly contract', 'Back tomorrow', 'Done today', 'Unknown keeper', 'Locked', 'LANTERN', 'RED GIANT', 'LAST GATE')
    for (const w of W) s.push('▸ ' + w + ' · LV3')
    W.forEach((w, i) => s.push('✦ ' + w + ' EVOLVED — ' + evo[i * 2], '✦ ' + w + ' EVOLVED — ' + evo[i * 2 + 1]))
    const ALLOW = /^(NOVA|SURGE|LV\d*|HP)$/
    return s.map(x => [x, t(x)]).filter(([, y]) => (y!.match(/[A-Za-z]{2,}/g) || []).some(w => !ALLOW.test(w)))
  })
  expect(res).toEqual([])
})

test('SDK 없는 일반 브라우저(브리지 부재)에서도 10초 안에 로컬 폴백으로 부팅 · 페이지 에러 0', async ({ page }) => {
  const { errs, bootMs } = await open(page, { mock: false })
  console.log(`[no-bridge boot] ${bootMs}ms`)
  expect(bootMs).toBeLessThan(10_000)
  await page.click('#playBtn')
  await page.waitForTimeout(1500)
  expect((await st(page)).ST).toBe('play')
  await page.evaluate(() => (window as any).__die())
  await page.click('#reviveAd') // 광고 불가 환경 — 안내 후 보상 없음
  await expect(page.locator('#aitToast')).toHaveText('이 환경에서는 광고를 볼 수 없어요')
  expect((await st(page)).ST).toBe('over')
  expect(errs.filter(e => e.startsWith('pageerror'))).toEqual([])
})

test('가로 결과 화면은 모든 보상 버튼이 보여도 겹치지 않는다', async ({ page }) => {
  await open(page)
  await page.click('#playBtn')
  await page.evaluate(() => (window as any).__test.setT(19.6))
  await expect.poll(async () => (await st(page)).salvRun).toBeGreaterThan(0)
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#over')).not.toHaveClass(/off/)
  await expect(page.locator('#salvAd')).toBeVisible()
  await koScan(page,'최종 결과')
  const boxes = await page.locator('#over h1,#overStats,#reviveAd,#salvAd,#retryBtn,#hgBtn2,#lbBtn2').evaluateAll(els => els.map(el=>{const r=el.getBoundingClientRect();return {id:el.id||'heading',x:r.x,y:r.y,right:r.right,bottom:r.bottom}}))
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
    const a=boxes[i]!,b=boxes[j]!
    expect(a.x<b.right&&a.right>b.x&&a.y<b.bottom&&a.bottom>b.y,`${a.id} / ${b.id} 겹침`).toBe(false)
  }
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))})
  await page.screenshot({path:'/tmp/nova-toss-results.png'})
  for (const width of [667, 740, 932]) {
    await page.setViewportSize({width,height:375})
    const layout=await page.evaluate(()=>{
      const stats=document.querySelector('#overStats')!.getBoundingClientRect()
      const btns=['reviveAd','salvAd','retryBtn'].map(id=>document.getElementById(id)!.getBoundingClientRect())
      const half=['hgBtn2','lbBtn2'].map(id=>document.getElementById(id)!.getBoundingClientRect())
      return {gap:Math.min(...btns.map(r=>r.left))-stats.right,widths:btns.map(r=>r.width),bottom:Math.max(stats.bottom,...btns.map(r=>r.bottom),...half.map(r=>r.bottom)),height:innerHeight,
        halfSpan:half[1]!.right-half[0]!.left,halfH:Math.min(...half.map(r=>r.height)),full:btns[2]!.width}
    })
    expect(Math.abs(layout.halfSpan-layout.full)).toBeLessThan(1) // 기체 강화 · 랭킹 두 칸이 주 버튼 폭과 맞는다
    expect(layout.halfH).toBeGreaterThanOrEqual(44)
    expect(layout.gap).toBeGreaterThanOrEqual(36)
    expect(Math.max(...layout.widths)-Math.min(...layout.widths)).toBeLessThan(1)
    expect(layout.bottom).toBeLessThanOrEqual(layout.height-21)
    await page.screenshot({path:`/tmp/nova-toss-results-${width}.png`})
  }


})

test('전체 한글 화면 가로 폭별 시각 검수 자료', async ({ page }) => {
  await open(page)
  async function capture(name: string) {
    for (const width of [667,844,932]) {
      await page.setViewportSize({width,height:390})
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))})
      await koScan(page,`${name}-${width}`)
      await page.screenshot({path:`/tmp/nova-audit-${name}-${width}.png`})
    }
  }
  await capture('start')
  await page.click('#routeBtn')
  await capture('route')
  await navZoneClear(page, '항로 화면')
  await page.click('#gTrack .gate:nth-child(8)')
  await capture('route-locked')
  await page.click('#gTrack .door')
  await capture('route-door')
  await page.click('[data-tab=feats]')
  await capture('honors')
  await page.click('[data-tab=daily]')
  await capture('daily')
  await page.click('#rBack')
  await page.click('#hangarBtn')
  await page.waitForFunction(()=>(window as any).__hangar.state().ready)
  await capture('hangar')
  await page.click('#hBack')
  await page.click('#playBtn')
  await page.click('#pauseBtn')
  await capture('pause')
  await page.click('#resumeBtn')
  await page.evaluate(()=>(window as any).__test.addXP())
  await expect(page.locator('#modal')).toHaveClass(/on/)
  await capture('growth')
})

// WKWebView의 회전 완료 뒤 window.resize 통지가 누락되어도 실제 표시 영역을 채워야 한다.
test('세로 진입 뒤 resize 통지 누락 · 가로 전장 전체 폭과 렌더 버퍼 복구', async ({ page }) => {
  await page.setViewportSize({width:390,height:844})
  await page.addInitScript(() => {
    window.addEventListener('resize', e => e.stopImmediatePropagation(), true)
  })
  const { errs } = await open(page)
  await page.setViewportSize({width:844,height:390})
  await expect.poll(() => page.evaluate(() => {
    const c=document.querySelector<HTMLCanvasElement>('#c')!
    const r=c.getBoundingClientRect()
    return {width:r.width,height:r.height,bufferW:c.width,bufferH:c.height}
  })).toEqual({width:844,height:390,bufferW:1688,bufferH:780})
  await page.click('#playBtn')
  await expect(page.locator('#pauseBtn')).toBeVisible()
  await page.screenshot({path:'/tmp/nova-toss-rotation-recovery.png'})
  expect(errs).toEqual([])
})

test('3차-A — 초반 사수 등장 · 웨이브 특집 편대 · 방어선 표시 · 보스전 누수 절반 · 난이도별 탄속·피해', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn')
  const T = () => page.evaluate(() => (window as any).__test)
  await T()
  // 15초 안에 사수가 한 번은 나온다(격추돼도 기록되도록 스폰을 센다)
  const seen = await page.evaluate(() => { const w = window as any; w.__ai(3); let seen = false
    for (let i = 0; i < 30 && !seen; i++) { w.__fast(0.5, 25); seen = w.__test.foeTypes().includes('scout')
      const b = document.querySelector('#modal button') as HTMLElement | null; if (b && w.__slice.state.ST === 'levelup') b.click() }
    return { seen, t: w.__fast(0).t } })
  expect(seen.seen, `사수 등장(${seen.t}초)`).toBe(true); expect(seen.t).toBeLessThanOrEqual(15)
  // 웨이브 특집: 3 = 사수 횡대, 8 = 크랩 2 + 방패병
  const feat = await page.evaluate(() => { const w = window as any, c = (t: string) => w.__test.foeTypes().filter((x: string) => x === t).length
    const s0 = c('scout'); w.__test.feature(3); const s1 = c('scout'); w.__test.feature(8)
    return { scouts: s1 - s0, crab: c('crab'), shielded: c('shielded') } })
  expect(feat.scouts).toBeGreaterThanOrEqual(2); expect(feat.crab).toBe(2); expect(feat.shielded).toBeGreaterThanOrEqual(1)
  // 방어선: 플레이 중 항상 보이고, 적이 선에 다가오면 밝아진다
  await page.waitForTimeout(400)
  const idle = await page.evaluate(() => (window as any).__test.lineOp())
  expect(idle).toBeGreaterThan(0.1)
  // 난이도 계수
  const diff = await page.evaluate(() => (window as any).__test.diffK())
  expect(diff.eb).toBe(1); expect(diff.ed).toBe(1)
  // 보스전 중 놓친 적 피해는 평소의 절반
  const leak = await page.evaluate(() => (window as any).__test.leakDmg())
  expect(leak.boss).toBeLessThanOrEqual(Math.ceil(leak.normal / 2)); expect(leak.normal).toBeGreaterThan(0)
  expect(errs, errs.join(' | ')).toHaveLength(0)
})

test('3차-B — 카드 재뽑기 · 필드 아이템 4종 · 방어막 · 진화 · 불사조 · 한국어', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn')
  const T = <R>(fn: string) => page.evaluate(fn) as Promise<R>
  // 카드 3장 + 재뽑기 2회
  await T('__test.offerNow()')
  await expect(page.locator('#cards .card')).toHaveCount(3)
  await expect(page.locator('#rerollBtn')).toHaveText('다시 뽑기 · 2회 남음')
  expect(await T<number>("(()=>{const s=new Set(__test.cardIcons());return s.size})()"), '카드 아이콘이 서로 다름').toBe(await T<number>('__test.cardIcons().length'))
  await koScan(page, '강화 카드')
  await page.click('#rerollBtn'); await page.click('#rerollBtn')
  await expect(page.locator('#rerollBtn')).toBeDisabled()
  await expect(page.locator('#cards .card')).toHaveCount(3)
  await page.locator('#cards .card').first().click()
  expect((await st(page)).ST).toBe('play')
  // 방어막 아이템 → 피격 1회 무효
  const px = async () => (await page.evaluate(() => (window as any).__snap())).px as number
  await page.evaluate(x => (window as any).__test.drop('barrier', x, 4.2), await px())
  await expect.poll(() => T<any>('__test.b3().barrier')).toBe(1)
  const hp0 = await T<number>('__test.hp()')
  // 직전에 실제 피격이 있었으면 무적 시간 동안 피격이 무시된다 — 방어막이 소모될 때까지 다시 건다
  await expect.poll(async () => { await T('__test.hurtNow(30)'); return T<number>('__test.b3().barrier') }).toBe(0)
  expect(await T<number>('__test.hp()')).toBe(hp0)
  // 수리 아이템
  await T('__test.setHp(40)')
  await page.evaluate(x => (window as any).__test.drop('heal', x, 4.2), await px())
  await expect.poll(() => T<number>('__test.hp()')).toBeGreaterThanOrEqual(64)
  // 폭탄: 적탄 소거 + 화면 안 적 피해
  await T("(()=>{for(let i=0;i<6;i++)__test.spawnAt('drone',-5+i*2,-8)})()")
  const n0 = await T<number>('__test.foeCount()')
  await page.evaluate(x => (window as any).__test.drop('bomb', x, 4.2), await px())
  await expect.poll(() => T<number>('__test.foeCount()')).toBeLessThan(n0 - 3)
  // 자석
  await page.evaluate(x => (window as any).__test.drop('magnet', x, 4.2), await px())
  await expect.poll(() => T<boolean>('__test.b3().mag')).toBe(true)
  // 진화: PULSE 6 + 속사 3 → 벌컨 스톰
  await T("(()=>{__test.setWeapon('pulse',6);__test.setWeapon('rapid',3);__test.evoCheck()})()")
  expect(await T<string[]>('__test.b3().evo')).toContain('vulcan')
  // 불사조: 치명 피해를 한 번 버틴다
  await T('(()=>{__test.setPhoenix();__test.hurtNow(9999)})()')
  const s2 = await st(page); expect(s2.ST).toBe('play'); expect(s2.hp).toBeGreaterThan(0)
  // 그 뒤의 치명 피해는 격추(도중에 주운 방어막이 한 번 막을 수 있어 최대 3번까지 가한다)
  for (let i = 0; i < 3 && (await st(page)).ST === 'play'; i++) await T('__test.hurtNow(9999)')
  expect((await st(page)).ST).toBe('over'); expect(await T<number>('__test.b3().phoenix')).toBe(2)
  expect(errs, errs.join(' | ')).toHaveLength(0)
})

test('탐색기 — 앞의 적을 하나씩 겨눠 네 칸이 차면 유도탄 네 발이 나간다', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn')
  const T = <R>(fn: string) => page.evaluate(fn) as Promise<R>
  // 줍기 전에는 아무 표시도 없고, 앞이 비어 있으면 겨눠지지 않는다
  expect(await T<any>('__test.seek()')).toBeNull()
  await T('(()=>{__test.setT(20);__test.setHp(9999);__test.drop("seeker",__snap().px,4.2)})()')
  await expect.poll(() => T<any>('__test.seek()')).not.toBeNull()
  await T('(()=>{for(const [t,x,z] of [["shielded",-1.5,-10],["shielded",1.5,-12],["bomber",0,-15],["shielded",0,-18]])__test.spawnAt(t,x,z)})()')
  const seen = await T<any[]>(`new Promise(done=>{const o=[],t0=performance.now();(function f(){__test.setHp(9999);const q=__test.seek();if(q)o.push([q.marks,q.lock>0,q.firing,q.flying,q.locks]);
    if(q&&q.fired&&!q.flying||performance.now()-t0>15000)done(o);else requestAnimationFrame(f)})()})`)
  const filled = [...new Set(seen.map(q => q[0]))]
  for (const n of [0, 1, 2, 3, 4]) expect(filled, '칸이 하나씩 찬다').toContain(n)
  const lock = seen.findIndex(q => q[1]), shot = seen.findIndex(q => q[3] > 0)
  expect(lock, '다 겨눈 뒤').toBeGreaterThan(0)
  expect(shot, '신호가 울린 다음에 발사').toBeGreaterThan(lock)
  expect(seen.slice(0, lock).every(q => q[3] === 0 && q[4] === 0), '겨누는 동안에는 나가지 않는다').toBe(true)
  expect(Math.max(...seen.map(q => q[3])), '네 발').toBe(4)
  expect(seen.at(-1)![4]).toBeGreaterThanOrEqual(1)
  // 다시 시작하면 남지 않는다
  await T('__begin()')
  expect(await T<any>('__test.seek()')).toBeNull()
  expect(errs, errs.join(' | ')).toHaveLength(0)
})

test('3차-C — 보스 5종 2단계 전환 · 단계별 탄 패턴 · 페이지 에러 0', async ({ page }) => {
  const { errs } = await open(page)
  await page.click('#playBtn')
  const T = <R>(fn: string) => page.evaluate(fn) as Promise<R>
  await T('__ai(3)')
  for (const type of ['warden', 'elite', 'monarch', 'hive', 'minelayer']) {
    await T(`(()=>{__test.setHp(9999);__test.spawnBoss('${type}')})()`)
    // 입장 → 호버까지 고속 진행(강화 창이 뜨면 닫는다)
    const adv = (secs: number) => page.evaluate(secs => { const w = window as any; let left = secs
      while (left > 0) { w.__test.setHp(9999); const r = w.__fast(Math.min(.5, left), 25); left -= .5
        if (r.ST === 'levelup') (document.querySelector('#cards .card') as HTMLElement).click()
        else if (r.ST === 'reward') (document.getElementById('rwCont') as HTMLElement).click() } }, secs)
    await adv(6)
    const b1 = await T<any>('__test.boss()')
    expect(b1, type + ' 생존').not.toBeNull(); expect(b1.p2 === 0 || b1.hp <= b1.max * .5, type + ' 체력 절반 전에는 1단계').toBe(true) // 자동 조종 화력이 6초 안에 절반을 깎는 경우는 허용
    await T('__test.bossHp(.45)')
    let b2: any = null // 돌진·점멸 중인 보스는 다음 대기 단계에서 전환한다(최대 5초)
    for (let i = 0; i < 10; i++) { await adv(.5); b2 = await T<any>('__test.boss()'); if (b2 && b2.p2) break }
    expect(b2 && b2.p2, type + ' 2단계 전환').toBe(1)
    let maxEb = 0 // 2단계에서 탄을 쏘는지: 8초 동안 0.5초마다 본 최댓값(연사 사이 빈 순간에 걸리지 않게)
    for (let i = 0; i < 16; i++) { await adv(.5); maxEb = Math.max(maxEb, await T<number>('__test.ebCount()')) }
    expect(maxEb, type + ' 2단계 탄').toBeGreaterThan(0)
  }
  expect(errs, errs.join(' | ')).toHaveLength(0)
})

test('소리 — 음악 모드 전환 · 효과음 전 종이 들리고 넘치지 않음 · 동시 발음 폭주에도 클리핑 0 · 음소거', async ({ page }) => {
  const { errs } = await open(page)
  const T = <R>(fn: string) => page.evaluate(fn) as Promise<R>
  await page.click('#playBtn'); await page.waitForTimeout(900)
  const a = await T<{ ctx: string; mode: string; on: boolean }>('__test.auState()')
  expect(a.ctx).toBe('running'); expect(a.mode).toBe('play'); expect(a.on).toBe(true)
  // 배경 음악 파일 3곡이 풀리고(루프 끝이 파일 길이 안), 전투 곡이 재생된다
  await expect.poll(async () => (await T<{ bgm: string }>('__test.auState()')).bgm.split(',').length, { timeout: 20000 }).toBe(3)
  for (const e of (await T<{ bgm: string }>('__test.auState()')).bgm.split(',')) { const [k, st, tail] = e.split(':'); expect(+st, k + ' 루프 시작').toBeLessThan(0.03); expect(+tail, k + ' 루프 끝이 파일 안').toBeGreaterThan(-0.0015) }
  await expect.poll(async () => (await T<{ track: string }>('__test.auState()')).track).toBe('play')
  await expect.poll(async () => (await T<{ smp: boolean }>('__test.auState()')).smp, { timeout: 15000 }).toBe(true) // 제작 효과음 묶음 로드
  // 실제 전투의 자동 사격이 오프라인 렌더와 샘플 카운터에 끼어들지 않도록 한다.
  await page.click('#pauseBtn')
  const names = await T<string[]>('__test.auNames()')
  expect(names.length, '효과음 종류').toBeGreaterThanOrEqual(30)
  const n0 = (await T<{ smpN: number }>('__test.auState()')).smpN
  const each = await T<[string, number, number][]>(`(async()=>{const o=[];for(const n of __test.auNames()){const r=await __test.auRender({secs:3.2,sfx:[n==='epic'?[n,.1]:[n,.1,4,0]]});o.push([n,r.peakDb,r.clip])}return o})()`)
  expect((await T<{ smpN: number }>('__test.auState()')).smpN - n0, '제작 효과음이 실제로 재생된 종 수').toBeGreaterThanOrEqual(30)
  console.log('[sfx 피크dB] ' + each.map(e => e[0] + ' ' + e[1]).join(' · '))
  for (const [n, pk, clip] of each) { expect(pk, n + ' 들림').toBeGreaterThan(-40); expect(pk, n + ' 과대').toBeLessThan(-1.5); expect(clip, n + ' 클리핑').toBe(0) }
  for (const cue of [['_streak', .1, 3, 0], ['_sweep', .1, -1]]) {
    const audio = await page.evaluate(c => (window as any).__test.auRender({secs: 2, sfx: [c]}), cue)
    expect(audio.clip).toBe(0)
    expect(audio.peakDb).toBeGreaterThan(-40)
    expect(audio.peakDb).toBeLessThan(-1.5)
  }
  // 예전 묶음이 캐시에 남아 새 전환음이 전부 합성 폴백으로 바뀌어도 총 발음 수 검사는 통과한다.
  for (const cue of ['wave', 'mine', 'hatch', 'boss', 'bossP2', 'best']) {
    const played = await page.evaluate(async name => {
      const engine = (window as any).__test
      const before = engine.auState().smpN
      await engine.auRender({secs: 3, sfx: [[name, .1]]})
      return engine.auState().smpN - before
    }, cue)
    expect(played, cue + ' 전환음 파일 재생').toBe(1)
  }
  // 파일을 못 읽은 경우의 합성음 폴백도 전 종이 들린다
  await T('__test.auNoSmp(true)')
  const fb = await T<[string, number, number][]>(`(async()=>{const o=[];for(const n of __test.auNames()){const r=await __test.auRender({secs:3.2,sfx:[n==='epic'?[n,.1]:[n,.1,4,0]]});o.push([n,r.peakDb,r.clip])}return o})()`)
  for (const [n, pk, clip] of fb) { expect(pk, n + ' 합성 폴백 들림').toBeGreaterThan(-40); expect(clip, n + ' 합성 폴백 클리핑').toBe(0) }
  await T('__test.auNoSmp(false)')
  const storm = await T<{ peakDb: number; clip: number; rmsDb: number }>(`(()=>{const st=[];for(let t=.2;t<3.6;t+=.04){st.push(['kill',t,6,0]);st.push(['hit',t+.01,0,false]);st.push(['shot',t+.02,0]);st.push(['xp',t+.03,5])}st.push(['bomb',1],['surge',1.8],['hurt',2.4],['bossDown',2.6]);return __test.auRender({secs:5,bgm:{k:'boss'},sfx:st})})()`)
  expect(storm.clip, '폭주 클리핑').toBe(0); expect(storm.peakDb).toBeLessThan(-0.5)
  for (const m of ['menu', 'play', 'boss', 'over']) {
    const r = await T<{ rmsDb: number; peakDb: number }>(`__test.auRender({secs:8,bgm:{k:'${m==='over'?'menu':m}'}})`)
    expect(r.rmsDb, m + ' 음악이 들림').toBeGreaterThan(-45); expect(r.peakDb, m + ' 음악 과대').toBeLessThan(-3)
  }
  await page.click('#resumeBtn')
  await T(`__test.spawnBoss('warden')`)
  await expect.poll(async () => (await T<{ mode: string }>('__test.auState()')).mode).toBe('boss')
  await expect.poll(async () => (await T<{ track: string }>('__test.auState()')).track).toBe('boss')
  await page.click('#pauseBtn'); await page.click('#aitMus'); await page.click('#aitSfx')
  await expect.poll(async () => (await T<{ on: boolean }>('__test.auState()')).on).toBe(false)
  await page.click('#aitMus'); await page.click('#aitSfx')
  expect(errs).toEqual([])
})

// 2026-11-27 실기기(아이폰 토스 앱)에서 게임을 여러 번 다시 열자 WebGL 컨텍스트가 처음부터 손실된 채로 와서
// three 렌더러 생성이 예외로 끝나고 제목 화면 버튼이 죽었다. 손실을 흉내 내 자동 복구(다시 열기)를 고정한다.
test('WebGL 컨텍스트가 손실된 채 시작해도 다시 열어 정상 부트한다', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('nsGlReload')) return // 다시 연 뒤에는 정상 컨텍스트
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const g = (orig as any).call(this, type, ...rest)
      if (g && this.id === 'c' && /webgl/.test(type)) { g.isContextLost = () => true; g.getShaderPrecisionFormat = () => null } // 실기기와 같게: 손실된 컨텍스트는 정밀도 조회도 null
      return g
    } as any
  })
  const { errs } = await open(page)
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('nsGlReload')), { timeout: 8000 }).toBe('1')
  await expect.poll(async () => { try { return await page.evaluate(() => (window as any).__slice ? (window as any).__slice.state.ST : null) } catch { return null } }, { timeout: 15000 }).toBe('start')
  await page.locator('#playBtn').click()
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  expect(errs, errs.join('\n')).toEqual([])
})

test('실행 중 WebGL 컨텍스트 손실 → 판을 멈추고, 복구되면 이어서 · 안 돌아오면 다시 연다', async ({ page }) => {
  await open(page)
  await page.locator('#playBtn').click()
  await expect.poll(async () => (await st(page)).ST).toBe('play')
  await page.evaluate(() => { const g = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2') as WebGL2RenderingContext; (window as any).__lose = g.getExtension('WEBGL_lose_context'); (window as any).__lose.loseContext() })
  await expect.poll(async () => (await st(page)).ST).toBe('pause')
  await page.evaluate(() => (window as any).__lose.restoreContext())
  await page.waitForTimeout(3200) // 복구됐으면 다시 열지 않는다
  expect(await page.evaluate(() => sessionStorage.getItem('nsGlReload'))).toBeNull()
  expect((await st(page)).ST).toBe('pause')
  await page.locator('#resumeBtn').click() // 복구 뒤 이어서: 판이 다시 흐른다
  const t1 = (await st(page)).t
  await expect.poll(async () => (await st(page)).t, { timeout: 8000 }).toBeGreaterThan(t1)
  await page.evaluate(() => (window as any).__lose.loseContext()) // 이번엔 복구 없음 → 2.5초 뒤 정산하고 다시 열기
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('nsGlReload')).catch(() => null), { timeout: 8000 }).toBe('1')
})

test('WebGL 컨텍스트가 끝내 돌아오지 않으면 안내와 다시 불러오기 버튼을 한국어로 보여 준다', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const g = (orig as any).call(this, type, ...rest)
      if (g && this.id === 'c' && /webgl/.test(type)) { g.isContextLost = () => true; g.getShaderPrecisionFormat = () => null } // 실기기와 같게: 손실된 컨텍스트는 정밀도 조회도 null
      return g
    } as any
  })
  await page.addInitScript(cfg => { (window as any).__MOCK_CFG__ = cfg }, { insets: INSETS })
  await page.addInitScript({ path: MOCK })
  await page.goto(URL_())
  await expect(page.locator('#glfail')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#glfail')).toContainText('화면을 불러오지 못했어요.')
  await expect(page.locator('#glfail')).toContainText('같은 문제가 계속되면 토스 앱을 완전히 닫았다가 다시 열어 주세요.')
  await expect(page.locator('#glfail button')).toHaveText('다시 불러오기')
  const box = await page.locator('#glfail button').boundingBox()
  expect(box!.height).toBeGreaterThanOrEqual(44)
})

test('sessionStorage 를 못 쓰는 환경에서는 다시 열지 않고 바로 안내한다(무한 새로고침 방지)', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as any).__loads = ((window as any).__loads || 0) + 1
    const set0 = Storage.prototype.setItem
    Storage.prototype.setItem = function (this: Storage, k: string, v: string) { if (this === sessionStorage) throw new DOMException('denied', 'SecurityError'); return set0.call(this, k, v) }
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const g = (orig as any).call(this, type, ...rest)
      if (g && this.id === 'c' && /webgl/.test(type)) { g.isContextLost = () => true; g.getShaderPrecisionFormat = () => null }
      return g
    } as any
  })
  await page.addInitScript(cfg => { (window as any).__MOCK_CFG__ = cfg }, { insets: INSETS })
  await page.addInitScript({ path: MOCK })
  let navs = 0
  page.on('framenavigated', f => { if (f === page.mainFrame()) navs++ })
  await page.goto(URL_())
  await expect(page.locator('#glfail')).toBeVisible({ timeout: 15000 })
  await page.waitForTimeout(3000)
  expect(navs, '다시 열기 없이 첫 로드에서 안내').toBe(1)
})

test('기체 화면의 그래픽 컨텍스트만 실패하면 게임은 두고 제목으로 돌아가 한국어로 알린다', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (this.id === 'hcv' && /webgl/.test(type)) return null
      return (orig as any).call(this, type, ...rest)
    } as any
  })
  await open(page)
  await page.locator('#hangarBtn').click()
  await expect.poll(async () => (await st(page)).ST).toBe('start')
  await expect(page.locator('#start')).toBeVisible()
  await expect(page.locator('body')).toContainText('기체 화면을 열지 못했어요. 다시 눌러 주세요.')
  expect(await page.evaluate(() => sessionStorage.getItem('nsGlReload'))).toBeNull()
  await page.locator('#playBtn').click()
  await expect.poll(async () => (await st(page)).ST).toBe('play')
})

test('스침과 서지 터치 안내는 소리 설정과 무관하게 보이고 안전 영역 안에 남는다', async ({page}) => {
  const {errs} = await open(page)
  await page.click('#playBtn')
  const cue = page.locator('#surgeCue')
  for (const mute of [false,true]) {
    if (mute) {
      await page.click('#pauseBtn')
      await page.click('#aitMus')
      await page.click('#aitSfx')
      await page.click('#resumeBtn')
    }
    expect((await pf(page)).audio.sysMuted).toBe(mute)
    await page.evaluate(() => {
      const t = (window as any).__test
      t.setSurge(0)
      t.passAt(1)
    })
    await expect(cue).toHaveText('스침 +6%')
    await page.evaluate(() => (window as any).__test.setSurge(100))
    await expect(cue).toHaveText('눌러서 발동')
    for (const [width,height] of [[667,375],[932,430],[844,390]]) {
      await page.setViewportSize({width,height})
      await koScan(page, '서지 충전 ' + width)
      const r = await cue.boundingBox()
      expect(r!.x + r!.width).toBeLessThanOrEqual(width - INSETS.right)
      expect(r!.y + r!.height).toBeLessThan((await page.locator('#sbtn').boundingBox())!.y)
      expect(r!.y).toBeGreaterThan((await page.locator('#wtag').boundingBox())!.y + 16)
    }
    await page.tap('#sbtn')
    await expect(cue).toHaveText(/^감속 [12]\.\d초$/)
    await koScan(page, '서지 발동')
    await expect(cue).toHaveText('')
  }
  expect(errs).toEqual([])
})

test('보급과 보너스 광고가 이어져도 서지 시간을 보존한다',async({page})=>{
  const {errs}=await open(page)
  await page.click('#playBtn')
  const left=()=>page.evaluate(()=>(window as any).__test.surgeState().ms)
  await page.evaluate(()=>{
    const w=window as any
    w.__test.setT(61)
    w.__test.setSurge(100)
    w.__surge()
    w.__test.grab()
  })
  const start=await left()
  await page.locator('#cards .card').first().click()
  await expect(page.locator('#reward')).toHaveClass(/on/)
  await page.click('#rwAd')
  await expect(page.locator('#modal h2')).toHaveText('보너스')
  expect(await left()).toBeGreaterThan(start-50)
  await page.locator('#cards .card').first().click()
  expect(await left()).toBeGreaterThan(0)
  expect(errs).toEqual([])
})

test('41웨이브부터 불침번과 남은 시간, 진행 막대가 오른쪽 안전 영역 안에 함께 보인다', async ({page}) => {
  const {errs} = await open(page)
  for (const wave of [41,121,45]) {
    if (wave!==41) await page.reload()
    await page.click('#playBtn')
    await page.waitForFunction(()=>(window as any).__slice.state.ST==='play')
    await page.evaluate(w => (window as any).__test.setT((w-1)*20+.1),wave)
    await expect(page.locator('#wtag')).toHaveText('웨이브 '+wave)
    await expect(page.locator('#wlap')).toHaveText('불침번 '+Math.ceil((wave-40)/5))
    for (const [width,height] of [[667,375],[880,411],[932,430]]) {
      await page.setViewportSize({width,height})
      const tag=await page.locator('#wtag').boundingBox()
      const lap=await page.locator('#wlap').boundingBox()
      const timer=await page.locator('#wrem').boundingBox()
      const bar=await page.locator('#sideR .wave').boundingBox()
      expect(tag!.x+tag!.width).toBeLessThanOrEqual(width-INSETS.right)
      expect(lap!.x+lap!.width).toBeLessThanOrEqual(tag!.x)
      expect(bar!.width).toBeGreaterThan(30)
      expect(bar!.x+bar!.width).toBeLessThanOrEqual(timer!.x)
      expect(timer!.x+timer!.width).toBeLessThanOrEqual(width-INSETS.right)
    }
  }
  expect(errs).toEqual([])
})

for (const outage of ['read', 'write']) {
  test('저장 복구 ' + outage + ' 실패 중 기체 구입·강화 후 재접속', async ({ page }) => {
    const { errs } = await open(page)
    const reload = async () => {
      await page.reload()
      await page.waitForFunction(() => (window as any).__bootT != null)
    }
    const state = () => page.evaluate(() => (window as any).__hangar.state())
    const synced = () => page.evaluate(() => JSON.parse((window as any).__mock.store()['u:mockUserHash01:ns2_meta'] || '{}').salv)
    await page.evaluate(() => (window as any).__test.setSalv(6400))
    await expect.poll(synced).toBe(6400)
    if (outage === 'read') {
      await page.evaluate(() => sessionStorage.setItem('offline', '1'))
      await reload()
    } else {
      await page.evaluate(() => {
        ;(window as any).__TOSS_SDK__.Storage.setItem = async () => { throw new Error('기록 중단') }
      })
    }
    await page.click('#hangarBtn')
    await page.waitForFunction(() => (window as any).__hangar.state().ready)
    await page.click('#hNext')
    await page.waitForFunction(() => (window as any).__hangar.state().ready)
    await page.click('#hBuy')
    await page.click('[data-up=hull]')
    await page.click('#hSel')
    const after = { sel: 'B', salv: 0, up: { B: { hull: 1 } } }
    expect(await state()).toMatchObject(after)
    expect(await synced()).toBe(6400)
    await page.evaluate(() => sessionStorage.removeItem('offline'))
    await reload()
    expect(await state()).toMatchObject(after)
    await expect.poll(synced).toBe(0)
    await reload()
    expect(await state()).toMatchObject(after)
    expect(errs).toEqual([])
  })
}

for (const branch of ['device', 'account']) {
  test('계정과 기기의 별도 진행을 섞지 않고 선택해 복구 ' + branch, async ({ page }) => {
    const { errs } = await open(page)
    await page.evaluate(async () => {
      const w = window as any
      const pf = w.__NS_PF
      w.__test.setSalv(1100)
      await pf.flushAll()
      const store = w.__TOSS_SDK__.Storage
      const set = store.setItem.bind(store)
      store.setItem = async () => { throw Error('오프라인') }
      w.__test.setSalv(2200)
      await pf.flushAll()
      const key = 'u:mockUserHash01:ns2_meta'
      const fleet = JSON.parse(await store.getItem(key))
      await set(key, JSON.stringify({...fleet, salv: 3300}))
      sessionStorage.setItem('pilot2', '1')
    })
    await page.reload()
    await expect(page.locator('#startBalV')).toHaveText('◆ 0', {timeout:4000})
    await page.evaluate(() => sessionStorage.removeItem('pilot2'))
    await page.setViewportSize({width:568,height:320})
    await page.reload()
    const ui = page.locator('#aitFleetChoice')
    await expect(ui.locator('[data-fleet=device]')).toContainText('2,200')
    await expect(ui.locator('[data-fleet=account]')).toContainText('3,300')
    await expect(ui.locator('.ait-card')).toBeInViewport({ratio:1})
    if (process.env.NOVA_SHOTS) await page.screenshot({path:process.env.NOVA_SHOTS+'/choose-'+branch+'.png'})
    await ui.locator('[data-fleet='+branch+']').click()
    const salv = branch==='device'?2200:3300
    await expect.poll(() => page.evaluate(() => JSON.parse((window as any).__mock.store()['u:mockUserHash01:ns2_meta']).salv)).toBe(salv)
    await page.reload()
    await page.waitForFunction(() => (window as any).__bootT != null)
    expect(await page.evaluate(() => (window as any).__hangar.state().salv)).toBe(salv)
    expect(errs).toEqual([])
  })
}

test('먼저 보낸 저장의 응답이 늦어도 마지막 잔액 복구, 최고점은 큰 쪽 유지', async ({ page }) => {
  const { errs } = await open(page)
  await page.evaluate(async () => {
    const w = window as any, pf = w.__NS_PF, storage = w.__TOSS_SDK__.Storage
    w.__test.setSalv(500)
    pf.persist('ns2_best', '3400')
    await pf.flushAll()
    const write = storage.setItem.bind(storage)
    let finish!: () => void
    const wait = new Promise<void>(resolve => { finish = resolve })
    storage.setItem = async (k: string, v: string) => {
      if (JSON.parse(v).salv !== 700) throw new Error('연결 중단')
      await wait
      return write(k, v)
    }
    w.__test.setSalv(700)
    await Promise.resolve()
    w.__test.setSalv(800)
    pf.persist('ns2_best', '3500')
    finish()
    await pf.flushAll()
    await write('u:mockUserHash01:ns2_best', '3600')
  })
  await page.reload()
  await page.waitForFunction(() => (window as any).__bootT != null, null, {timeout:4000})
  expect(await page.evaluate(() => [(window as any).__hangar.state().salv, localStorage.getItem('ns2_best')])).toEqual([800, '3600'])
  expect(errs).toEqual([])
})

test('일시정지와 앱 종료창 사이에서 키 입력이 뒤로 새지 않는다',async ({page})=>{
  const {errs}=await open(page)
  await page.click('#playBtn')
  await page.click('#pauseBtn')
  await page.evaluate(()=>(window as any).__mock.back())
  await expect(page.locator('#aitExit')).toBeVisible()
  await page.keyboard.press('Escape')
  expect((await st(page)).ST).toBe('pause')
  await expect(page.locator('#aitExit')).toHaveCount(0)
  await expect(page.locator('#resumeBtn')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('#aitSfx')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  expect((await st(page)).ST).toBe('play')
  expect(errs).toEqual([])
})

test('무음 보스 진입 8종과 격추 원인별 대응, 재출격 초기화',async ({page})=>{
  await page.setViewportSize({width:568,height:320})
  const {errs}=await open(page,{mockCfg:{insets:{left:0,right:0,top:0,bottom:0}}})
  for(const id of ['playBtn','pauseBtn','aitMus','aitSfx','resumeBtn']) await page.tap('#'+id)
  expect((await pf(page)).audio.sysMuted).toBe(true)
  const tactics=[
    ['warden','화살표를 따라 광선을 피하세요'],['elite','돌진을 피한 뒤 반격하세요'],
    ['monarch','순간 이동 직후를 노리세요'],['hive','갓 나온 드론부터 격추하세요'],
    ['twin','양쪽에서 번갈아 쏘는 탄을 피하세요'],['minelayer','기뢰가 터지기 전에 파괴하세요'],
    ['aegis','회전하는 방패를 부수세요'],['gatekeeper','탄막의 빈틈으로 이동하세요'],
  ]
  // 공략 한 줄이 등장 화면 안에 잘리지 않고 온전히 보이는 순간이 있어야 한다.
  const shown=(hint:string)=>page.evaluate(hint=>{
    const p=document.querySelector('#bossIn p') as HTMLElement
    const range=document.createRange();range.selectNodeContents(p)
    const r=range.getBoundingClientRect(),name=document.querySelector('#bossIn strong')!.getBoundingClientRect()
    let alpha=1
    for(let e:HTMLElement|null=p;e;e=e.parentElement)alpha*=+getComputedStyle(e).opacity
    return p.textContent===hint&&alpha>.8&&r.left>=0&&r.right<=innerWidth&&r.top>=name.bottom-2&&r.bottom<=innerHeight&&p.scrollWidth<=p.clientWidth+1
  },hint)
  for(const [i,[kind,hint]] of tactics.entries()){
    await page.evaluate(i=>{
      const w=window as any
      w.__begin()
      w.__test.setT((i*5+4)*20)
    },i)
    await expect.poll(async()=>[await mock(page,'__test.boss()?.type'),await shown(hint)],{intervals:[60]}).toEqual([kind,true])
    if(!i){
      // 무작위 잔챙이가 광선보다 먼저 부딪힌 판은 광선 격추를 본 것이 아니므로 다시 한다.
      for(let turn=0;turn<4;turn++){
        if(turn)await page.evaluate(()=>{const w=window as any;w.__begin();w.__test.setT(80)})
        await expect.poll(()=>mock(page,'__test.boss()?.phase'),{timeout:9000}).toBe('charge') // 등장 화면이 전장을 늦춘 만큼 뒤에 온다
        await expect.poll(()=>mock(page,'__test.boss()?.phase'),{timeout:6000,intervals:[40]}).toBe('beam')
        await mock(page,'__test.setHp(8)')
        await expect.poll(()=>st(page).then(s=>s.ST),{timeout:14000}).toBe('over')
        if((await st(page)).lastDmg!=='ram')break
      }
      expect((await st(page)).lastDmg).toBe('beam')
      await expect(page.locator('.result-cause')).toHaveText('광선 피격 · 빛나는 구역에서 벗어나세요')
      await page.tap('#retryBtn')
      expect(await st(page)).toMatchObject({ST:'play',wave:1,lastDmg:null})
    }
  }
  for(const charge of [0,100]){
    await page.evaluate(charge=>{
      const w=window as any
      w.__begin()
      w.__test.setHp(1)
      w.__test.setSurge(charge)
      w.__test.passAt(0)
    },charge)
    await expect(page.locator('.result-cause')).toHaveText(charge?'적탄 피격 · 맞기 전에 서지를 쓰세요':'적탄 피격 · 탄 사이로 피하세요')
    expect((await st(page)).lastDmg).toBe('shot')
    expect(await page.locator('.result-cause').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
    await page.tap('#retryBtn')
    expect(await st(page)).toMatchObject({ST:'play',wave:1,lastDmg:null,surge:0})
  }
  expect(errs).toEqual([])
})

test('배경음악 음량은 효과음과 분리하고 소리를 다시 켜면 이전 값으로 돌아간다',async ({page})=>{
  const {errs}=await open(page)
  const slider=page.locator('#musicVolume')
  const gain=()=>page.evaluate(()=>(window as any).__test.auState().musicGain)
  const pause=async()=>{
    await page.tap('#playBtn')
    await page.tap('#pauseBtn')
    await expect(slider).toBeVisible()
  }
  await pause()
  await expect(page.getByRole('slider',{name:'배경음악 음량'})).toHaveValue('70')
  await koScan(page,'음량 조절')
  for(const [width,height] of [[568,320],[844,390]]){
    await page.setViewportSize({width,height})
    await expect.poll(()=>slider.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.left>=0&&r.right<=innerWidth&&r.height>=44&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el
    })).toBe(true)
    if(process.env.NOVA_MIX_SHOTS)await page.screenshot({path:process.env.NOVA_MIX_SHOTS+'/toss-'+width+'.png'})
  }
  const rect=(await slider.boundingBox())!
  await page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2)
  await expect(slider).toHaveValue('50')
  await expect.poll(gain,{intervals:[50,100,150]}).toBeCloseTo(.85*.5,2)
  await expect.poll(gain).toBeCloseTo(.85*.5*.55,2)
  await slider.press('Home')
  await expect(page.locator('#aitMus')).toHaveAttribute('aria-pressed','false')
  await expect(page.locator('#aitSfx')).toHaveAttribute('aria-pressed','true')
  await expect.poll(gain).toBeLessThan(.001)
  await page.tap('#aitMus')
  await expect(slider).toHaveValue('50')
  await page.tap('#aitSfx')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('55')
  await expect(page.locator('#aitSfx')).toHaveAttribute('aria-pressed','false')
  await slider.press('Escape')
  expect((await st(page)).ST).toBe('play')
  await expect.poll(gain).toBeCloseTo(.85*.55,2)
  await expect.poll(async()=> (await mock<Record<string,string>>(page,'window.__mock.store()'))['u:mockUserHash01:ns2_music_level']).toBe('55')
  await page.reload()
  await pause()
  await expect(slider).toHaveValue('55')
  await page.tap('#aitMus')
  await expect(slider).toHaveValue('0')
  expect((await pf(page)).audio.sysMuted).toBe(true)
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  expect((await pf(page)).audio.sysMuted).toBe(false)
  await expect(page.locator('#aitSfx')).toHaveAttribute('aria-pressed','false')
  expect(errs).toEqual([])
})
