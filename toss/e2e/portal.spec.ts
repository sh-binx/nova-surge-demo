import { test, expect, type Page } from '@playwright/test'
import { watchErrors } from '../scripts/page-errors.mjs'

// 포털(CrazyGames/GitHub Pages)판 회귀 — slice/index.html 을 그대로 서빙. 앱인토스 이음새가 no-op 인지 확인한다.
// ⚠️ Supabase(라이브 리더보드)는 전부 스텁 — 테스트가 운영 점수판에 쓰지 않게.
const URL_ = () => process.env.PORTAL_URL! + '?dev'

async function open(page: Page, { blockCG = false } = {}) {
  const errs: string[] = [], sb: string[] = []
  watchErrors(page, { push: (m: string) => errs.push('pageerror: ' + m) })
  page.on('console', m => { if (m.type() === 'error') errs.push('console.error: ' + m.text()) })
  await page.route(/supabase\.co/, r => { sb.push(r.request().method() + ' ' + new URL(r.request().url()).pathname); return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }) })
  if (blockCG) await page.route(/crazygames\.com/, r => r.abort())
  await page.goto(URL_())
  await expect(page.locator('#playBtn')).toBeVisible()
  await page.waitForFunction(() => typeof (window as any).__begin === 'function')
  return { errs, sb }
}
const st = (page: Page) => page.evaluate(() => (window as any).__slice.state)

test('포털: CrazyGames SDK 로드 · 영문 UI · 이음새 no-op · 플레이→사망→재시작 · 콘솔 에러 0', async ({ page }) => {
  const { errs, sb } = await open(page)
  await page.waitForFunction(() => !!((window as any).CrazyGames && (window as any).CrazyGames.SDK), null, { timeout: 15_000 })
  const env = await page.evaluate(() => (window as any).CrazyGames.SDK.environment)
  console.log('[portal] CrazyGames SDK environment =', env)
  expect(await page.evaluate(() => [typeof (window as any).__NS_PF, typeof (window as any).__NS_GO, document.documentElement.lang])).toEqual(['undefined', 'undefined', 'en'])
  await expect(page.locator('#playBtn')).toHaveText('Begin flight')
  expect(await page.evaluate(() => /[가-힣]/.test(document.getElementById('ui')!.innerText))).toBe(false)
  await page.click('#playBtn')
  await page.evaluate(() => (window as any).__ai(3))
  await page.waitForTimeout(4000)
  expect((await st(page)).ST).toBe('play')
  await page.evaluate(() => (window as any).__test.addXP())
  await expect(page.locator('#modal h2')).toHaveText('LEVEL UP')
  await page.locator('#cards .card').first().click()
  await page.evaluate(() => { (window as any).__test.spawn('warden', 0); (window as any).__test.killBoss() }) // 점수 > 0 보장
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#over h1')).toHaveText('GAME OVER')
  expect(sb.filter(x => x.startsWith('POST'))).toHaveLength(0) // DEV 검수는 운영 점수 제출 금지
  await expect(page.locator('#lbBtn2')).toBeHidden() // 점수 저장소가 쉬는 동안 순위표를 숨긴다
  expect(sb).toHaveLength(0)
  expect(errs).toEqual([])
})

test('포털: CG SDK 차단(오프플랫폼) → 목업 광고로 부활·×2 동작(기존 동작 유지)', async ({ page }) => {
  const { errs } = await open(page, { blockCG: true })
  await page.click('#playBtn')
  await page.waitForTimeout(500)
  await page.evaluate(() => (window as any).__die())
  await page.click('#reviveAd')
  await expect(page.locator('#adplay')).toHaveClass(/on/)
  await expect(page.locator('#adTxt')).toHaveText(/AD · \d/)
  await expect.poll(async () => (await st(page)).ST, { timeout: 5000 }).toBe('play')
  expect(errs.filter(e => !/crazygames|ERR_FAILED|net::/i.test(e))).toEqual([]) // 차단한 SDK 요청 실패 로그만 허용
})

test('서지 게이지와 숫자가 실제 발동 기준에서 함께 바뀐다', async ({page}) => {
  await open(page, {blockCG:true})
  await page.click('#playBtn')
  for (const value of [0,67.8,99.99,100,0]) {
    const charge = await page.evaluate(async n => {
      ;(window as any).__test.setSurge(n)
      await new Promise(requestAnimationFrame)
      const btn = document.querySelector<HTMLElement>('#sbtn')!
      return [btn.classList.contains('full'), btn.style.getPropertyValue('--p'), btn.querySelector('#surgeCharge')?.textContent]
    }, value)
    const expected = Math.floor(value)
    expect(charge).toEqual([value === 100, String(expected), expected + '%'])
  }
})

test('일반 기기 쿼리와 dev=0에서는 측정용 도구를 열지 않는다', async ({page}) => {
  await page.route(/supabase\.co/, r => r.fulfill({status:200,body:'[]'}))
  await page.goto(process.env.PORTAL_URL! + '?device=phone&dev=0')
  await expect(page.locator('#playBtn')).toBeVisible()
  expect(await page.evaluate(() => typeof (window as any).__test)).toBe('undefined')
})

test('스침은 직격과 먼 탄을 빼고 지나간 한 발에 한 번만 준다', async ({page}) => {
  await open(page, {blockCG:true})
  await page.click('#playBtn')
  const read = () => page.evaluate(() => (window as any).__test.surgeState())
  const hp = await page.evaluate(() => {
    const t = (window as any).__test
    for (const x of [0, 1, 1.68]) t.passAt(x)
    return t.hp()
  })
  await expect(page.locator('#surgeCue')).toHaveText('GRAZE +6%')
  expect(await page.evaluate(() => (window as any).__test.hp())).toBeLessThan(hp)
  await expect.poll(() => page.evaluate(() => (window as any).__test.ebCount())).toBe(0)
  expect(await read()).toMatchObject({grazes:1,charge:6})
  await page.evaluate(() => {
    const w = window as any
    w.__begin()
    w.__test.setWeapon('edge', 1)
    w.__test.passAt(1.68)
  })
  await expect(page.locator('#surgeCue')).toHaveText('GRAZE +7%')
  expect((await read()).charge).toBeCloseTo(7.8)
})

test('스침 완충 후 키보드 발동과 정지·재뽑기·복귀, 처치로 재충전', async ({page}) => {
  await open(page, {blockCG:true})
  await page.click('#playBtn')
  const cue = page.locator('#surgeCue')
  const left = () => page.evaluate(() => (window as any).__test.surgeState().ms)
  await page.evaluate(() => {
    const t = (window as any).__test
    t.setSurge(94)
    t.passAt(1)
  })
  await expect(cue).toHaveText('Space / click')
  await page.keyboard.press('Space')
  await expect(cue).toHaveText(/^Slow time [12]\.\ds$/)
  await page.keyboard.press('Escape')
  const paused = await left()
  expect(paused).toBeGreaterThan(0)
  await page.waitForTimeout(2600)
  expect(await left()).toBe(paused)
  await page.click('#resumeBtn')
  await page.evaluate(() => (window as any).__test.offerNow())
  const choosing = await left()
  await page.click('#rerollBtn')
  await page.waitForTimeout(300)
  expect(await left()).toBe(choosing)
  await page.locator('#cards .card').first().click()
  expect(await left()).toBeGreaterThan(0)
  await expect.poll(left).toBe(0)
  await expect(cue).toHaveText('')
  await page.evaluate(() => {
    const t = (window as any).__test
    t.setSurge(99.9)
    t.spawn('warden',0)
    t.killBoss()
  })
  await expect(cue).toHaveText('Space / click')
  await page.click('#sbtn')
  expect((await st(page)).surgeFired).toBe(2)
})

test('진화 카드의 마지막 한 단계와 실제 발동 조건이 다섯 조합에서 일치한다', async ({page}) => {
  await open(page,{blockCG:true})
  await page.click('#playBtn')
  for (const [key,weapon,need,stat,level] of [
    ['vulcan','pulse',6,'rapid',3],['maelstrom','orbit',3,'power',3],
    ['hydra','homing',3,'rapid',2],['prism','spread',6,'mag',2],
    ['judgment','laser',6,'power',3]
  ] as const) {
    const result = await page.evaluate(([weapon,need,stat,level])=>{
      const w = window as any
      w.__begin()
      const t = w.__test
      t.setWeapon(weapon,need)
      t.setWeapon(stat,level-1)
      t.evoCheck()
      const before=t.b3().evo
      const hint=t.evoHint(stat,1)
      t.setWeapon(stat,level)
      t.evoCheck()
      return {before,hint,after:t.b3().evo}
    },[weapon,need,stat,level] as const)
    expect(result.before).toEqual([])
    expect(result.hint).toContain('Evolves now')
    expect(result.after).toEqual([key])
  }
})

test('키보드로 난이도를 고르고 바로 출격할 수 있다',async({page})=>{
  await open(page,{blockCG:true})
  const hard=page.locator('#diffSel .h')
  await hard.focus()
  await page.keyboard.press('Space')
  await expect(hard).toBeFocused()
  await expect(hard).toHaveAttribute('aria-pressed','true')
  await expect(page.locator('.dchip[aria-pressed=true]')).toHaveCount(1)
  await page.keyboard.press('Tab')
  await expect(page.locator('#playBtn')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(async()=>(await st(page)).ST).toBe('play')
})

test('폴더블에서 좌우 끝의 기체와 성장 카드 진화 조건을 가리지 않는다',async({page})=>{
  await open(page,{blockCG:true})
  for(const [width,height] of [[749,832],[832,749]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=> (window as any).__begin())
    for(const key of ['ArrowRight','ArrowLeft']){
      await page.keyboard.down(key)
      await expect.poll(()=>page.evaluate(key=>{
        const {x,y}=(window as any).__test.screenPos()
        const dock=document.querySelector('#sbtn')!.getBoundingClientRect()
        // 전장의 좌우 끝은 832×749에서 25%와 75%, 749×832에서 31%와 69%에 놓인다
        return (key==='ArrowLeft'?x<innerWidth*.35:x>innerWidth*.65)&&
          x>15&&x<innerWidth-15&&y+25<dock.top
      },key)).toBe(true)
      await page.keyboard.up(key)
    }
    await page.evaluate(()=> (window as any).__test.offerNow())
    for(let i=0;i<3;i++){
      const errors=await page.locator('#cards .card').evaluateAll(els=>els.filter(el=>{
        const box=el.getBoundingClientRect()
        return Array.from(el.querySelectorAll('.nm,.lv,.ds,.evo small,.rr')).some(item=>{
          const r=item.getBoundingClientRect()
          return r.left<box.left || r.right>box.right || r.top<box.top || r.bottom>box.bottom
        })
      }).map(el=>el.textContent))
      expect(errors).toEqual([])
      if(i<2)await page.click('#rerollBtn')
    }
    await page.locator('#cards .card').first().click()
  }
})

test('조선소에서 회전·구매·강화한 기체가 출격 화면에 유지된다',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await open(page,{blockCG:true})
  await expect(page.locator('#start #dock')).toHaveClass(/online/)
  await page.click('#hangarBtn')
  const ship=page.locator('#bay #hcv')
  const ready=()=>page.waitForFunction(()=>(window as any).__hangar.state().ready)
  await ready()
  for(const [width,height] of [[1280,720],[667,375],[568,320]]){
    await page.setViewportSize({width,height})
    const lines=await page.locator('#hPass .effect').evaluate(el=>{
      const range=document.createRange()
      range.selectNodeContents(el)
      return range.getClientRects().length
    })
    expect(lines).toBe(1)
  }
  const box=(await ship.boundingBox())!
  const before=await ship.screenshot()
  await page.mouse.move(box.x+box.width*.4,box.y+box.height*.5)
  await page.mouse.down()
  await page.mouse.move(box.x+box.width*.7,box.y+box.height*.5,{steps:5})
  await page.mouse.up()
  expect((await ship.screenshot()).equals(before)).toBe(false)
  await page.click('#hNext')
  await ready()
  await expect(page.locator('#hBuy')).toBeDisabled()
  await page.evaluate(()=>(window as any).__hangar.grant(6400))
  await page.click('#hBuy')
  await page.click('[data-up=hull]')
  await page.click('#hSel')
  expect(await page.evaluate(()=>(window as any).__hangar.state())).toMatchObject({sel:'B',salv:0,up:{B:{hull:1}}})
  await page.click('#hNext')
  await page.click('#hBack')
  await ready()
  await expect(page.locator('#activeHull')).toHaveText('PRISM SHARD')
  await expect(page.locator('#start #hcv')).toBeVisible()
  await page.click('#playBtn')
  await expect.poll(async()=>(await st(page)).ST).toBe('play')
})

test('호송 보급은 실제로 통과한 관문의 보상만 한 번 지급한다', async ({ page }) => {
  await open(page, { blockCG: true })
  await page.click('#playBtn')
  for (const side of [-1, 1]) {
    if (side === 1) await page.evaluate(() => (window as any).__begin())
    await page.mouse.click(640 + side * 280, 400)
    const result = await page.evaluate(() => {
      const w = window as any, t = w.__test
      w.__fast(0.5) // 관문 출현 전 목표 위치까지 이동
      t.setT(40.1)
      w.__fast(0.1)
      const initial = t.flight()
      const start = w.__slice.state.salvRun
      for (let frame = 0; frame < 420; frame++) t.relayStep(1 / 60)
      return { initial, final: t.flight(), gain: w.__slice.state.salvRun - start }
    })
    expect(result.initial.relay).toBeLessThan(0)
    expect(result.final.relay).toBeUndefined()
    expect(result.final.route).toBe(side < 0 ? 'shield' : 'salvage')
    expect(result.final.shield - result.initial.shield).toBe(side < 0 ? 1 : 0)
    expect(result.gain).toBe(side < 0 ? 0 : 60)
  }
})

test('다섯 연쇄 격추가 첫 보상을 주고 직격 시 연쇄가 끊긴다', async ({ page }) => {
  await open(page, { blockCG: true })
  await page.click('#playBtn')
  const result = await page.evaluate(() => {
    const w = window as any, t = w.__test
    for (let i = 0; i < 5; i++) t.spawnAt('chaff', 0, -1 - i * 0.7)
    t.setSurge(100)
    w.__surge()
    // 서지 중 전장 0.35초는 조작 시간 1초다. 첫 보상을 받은 직후에 측정한다.
    w.__fast(0.35)
    const paid = t.flight()
    t.hurtNow(10)
    return { paid, hit: t.flight() }
  })
  expect(result.paid).toMatchObject({ combo: 5, chainPay: 3 })
  expect(result.hit.combo).toBe(0)
})

test('7웨이브 화물은 두 번 피한 뒤 한 번만 지급하고 직격 시 잃는다', async ({ page }) => {
  await open(page, { blockCG: true })
  await page.click('#playBtn')
  for (const evade of [false, true]) {
    if (evade) await page.evaluate(() => (window as any).__begin())
    await page.mouse.click(920, 400)
    await page.evaluate(() => {
      const w = window as any, t = w.__test
      w.__fast(.5)
      t.setT(120.1)
      w.__fast(.1)
      for (let frame = 0; frame < 420; frame++) t.relayStep(1 / 60)
      t.cargoStep(1.41)
    })
    const read = () => page.evaluate(() => (window as any).__test.flight())
    expect((await read()).bounty.rounds).toBe(2)
    for (const x of evade ? [360, 920] : [920]) {
      await page.mouse.click(x, 400)
      await page.evaluate(() => {
        const w = window as any, t = w.__test
        w.__fast(.4)
        t.cargoStep(1.11)
        t.cargoStep(.91)
      })
    }
    expect(await read()).toMatchObject({ route: 'cargo', bounty: null, bonusPaid: evade ? 180 : 0 })
    const again = await page.evaluate(() => {
      const w = window as any, start = w.__slice.state.salvRun
      w.__test.cargoStep(5)
      return w.__slice.state.salvRun - start
    })
    expect(again).toBe(0)
  }
})

test('6웨이브 방어 수당은 80격추부터 한 번만 정산하고 기존 함대 저장을 보존한다', async ({ page }) => {
  const up = { hull: 1, thr: 0, ars: 1, srg: 0 }
  const legacy = { salv: 4200, diff: 1, ships: { owned: ['A', 'B'], sel: 'B', up: { A: up, B: up, C: up } } }
  await page.addInitScript(m => {
    if (!localStorage.getItem('ns2_meta')) localStorage.setItem('ns2_meta', JSON.stringify(m))
  }, legacy)
  const { errs } = await open(page, { blockCG: true })
  await page.click('#playBtn')
  const runs = await page.evaluate(() => {
    const w = window as any, t = w.__test
    return [79, 80, 80].map((n, i) => {
      w.__begin()
      t.setT(100.1)
      w.__fast(.001)
      if (i === 2) {
        t.spawnAt('chaff', 7, 9)
        w.__fast(.001)
      }
      // 동시 스폰 상한을 넘지 않도록 같은 서지 범위 안에서 두 차례 출현시킨다.
      for (let i = 0; i < 40; i++) t.spawnAt('chaff', 0, -1)
      t.setSurge(100)
      w.__surge()
      w.__fast(.19)
      for (let i = 40; i < n; i++) t.spawnAt('chaff', 0, -1)
      w.__fast(.09)
      const before = w.__slice.state
      t.setT(120.1)
      w.__fast(.001)
      const paid = w.__slice.state.salvRun - before.salvRun
      w.__fast(.001)
      const amount = w.__slice.state.salvRun
      w.__die()
      return { kills: before.kills, leaks: before.leaks, paid, amount, repeat: amount - before.salvRun - paid }
    })
  })
  // 웨이브 진입 기본 지급 24에 방어 보너스 80을 더한다.
  expect(runs[0]).toMatchObject({ kills: 79, paid: 24, repeat: 0 })
  expect(runs[1]).toMatchObject({ kills: 80, paid: 104, repeat: 0 })
  expect(runs[2]).toMatchObject({ kills: 80, leaks: 1, paid: 24, repeat: 0 })
  // 재로드가 진행 중인 음악 파일 요청을 중단하지 않게 디코딩 완료를 기다린다.
  await page.waitForFunction(() => (window as any).__test.auState().bgm.split(",").length === 3)
  await page.reload()
  await page.waitForFunction(() => !!(window as any).__hangar)
  // 세 판이 이어져 임무 「100기 격추」와 「서지 3회」의 몫 300씩이 한 번만 더해진다.
  const salv = legacy.salv + runs.reduce((sum, r) => sum + r.amount, 0) + 600
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ns2_meta')!))
  expect(saved).toEqual({ ...legacy, salv, log: saved.log, orders: { rank: 0, prog: [100, 0, 3], ok: 5 }, ships: { ...legacy.ships, up: saved.ships.up, paint: saved.ships.paint } })
  expect(saved.ships.up).toMatchObject(legacy.ships.up)
  expect(new Set(Object.values(saved.ships.paint))).toEqual(new Set(['std']))
  expect(saved.log).toMatchObject({ runs: 3, kills: runs.reduce((sum, r) => sum + r.kills, 0) })
  expect(saved.route).toBeUndefined()
  expect(await page.evaluate(() => (window as any).__hangar.state())).toMatchObject({ ...legacy.ships, salv })
  expect(errs).toEqual([])
})

test('모나크의 점멸 예고는 단계가 바뀌어도 유지되고 반격 위치에서만 나선탄이 끊긴다', async ({ page }) => {
  const { errs } = await open(page, { blockCG: true })
  await page.click('#playBtn')
  for (const intercept of [false, true]) {
    const plan = await page.evaluate(() => {
      const w = window as any, t = w.__test
      w.__begin()
      t.spawnBoss('monarch')
      w.__fast(5.9)
      const first = t.boss()
      t.bossHp(.45)
      w.__fast(.05)
      return { first, next: t.boss() }
    })
    expect(plan.first.paths).toHaveLength(5)
    expect(plan.first.paths[2]).toBeCloseTo(0)
    expect(plan.next.p2).toBe(1)
    expect(plan.next.paths).toEqual(plan.first.paths)
    expect(plan.next.gap).toBe(plan.first.gap)
    for (const x of plan.next.paths) expect(Math.abs(plan.next.gap - x)).toBeGreaterThan(1.65)
    const width = page.viewportSize()!.width
    const x = intercept ? plan.next.gap : 0
    await page.mouse.click(width * (.5 + x / 20.06), 400)
    const outcome = await page.evaluate(() => {
      const w = window as any
      w.__fast(1)
      return w.__test.boss()
    })
    if (intercept) {
      expect(outcome.exposed).toBeGreaterThan(0)
      expect(outcome.spiral).toBe(0)
    } else {
      expect(outcome.exposed).toBeFalsy()
      expect(outcome.spiral).toBeGreaterThan(0)
    }
  }
  expect(errs).toEqual([])
})

test('모나크 격파 즉시 자원 전액이 확정되고 사망과 재도전 후에도 한 번만 남는다', async ({page}) => {
  const {errs} = await open(page, {blockCG:true})
  await page.click('#playBtn')
  const result = await page.evaluate(() => {
    const w = window as any, t = w.__test
    w.__begin()
    t.setT(280.1)
    w.__fast(.001)
    const start = w.__slice.state, boss = t.boss()?.type, before = t.crateCount()
    t.killBoss()
    const end = w.__slice.state
    const crates = t.crateCount() - before, repeat = t.killBoss()
    w.__die()
    const bank = w.__slice.state.metaSalv
    w.__begin()
    return { wave:start.wave, boss, gain: end.salvRun - start.salvRun - end.honorPay, honor: end.honorPay, crates, repeat,
      banked:bank-start.metaSalv-start.salvRun-end.honorPay,
      reset:w.__slice.state.salvRun, bank }
  })
  // 기본 기체, 첫 연쇄 +2%에 올림. 보급품 획득과 별개로 즉시 확정.
  expect(result).toMatchObject({ wave:15, boss:'monarch', gain:174, honor:1600, crates:1, repeat:false, banked:174, reset:0 }) // 훈장 600 + 돌파 없는 통과 명예 400 + 손상 없는 통과 명예 600
  await page.waitForFunction(() => (window as any).__test.auState().bgm.split(",").length === 3)
  await page.reload()
  await page.waitForFunction(() => !!(window as any).__hangar)
  expect(await page.evaluate(() => (window as any).__hangar.state().salv)).toBe(result.bank)
  expect(errs).toEqual([])
})

test('8개 관문 모두 격파 시 자원 강화 배율을 먼저 적용하고 한 번만 올림한다', async ({page}) => {
  const {errs} = await open(page, {blockCG:true})
  await page.click('#playBtn')
  const gates = await page.evaluate(() => {
    const w = window as any, t = w.__test
    return Array.from({length:8}, (_, index) => {
      w.__begin()
      t.setWeapon('greed', 1)
      t.setT((5 * (index + 1) - 1) * 20 + .1)
      w.__fast(.001)
      const start = w.__slice.state.salvRun, boss = t.boss()?.type
      t.killBoss()
      return [boss, w.__slice.state.salvRun - start - w.__slice.state.honorPay] // 훈장·명예 상금은 따로 센다
    })
  })
  expect(gates).toEqual([
    ['warden',184], ['elite',184], ['monarch',209], ['hive',209],
    ['twin',221], ['minelayer',221], ['aegis',233], ['gatekeeper',270],
  ])
  expect(errs).toEqual([])
})

test('공통 재료 한 장으로 두 진화가 동시에 완성되며 중복 지급되지 않는다', async ({page}) => {
  const {errs} = await open(page, {blockCG:true})
  await page.click('#playBtn')
  const result = await page.evaluate(() => {
    const w = window as any, t = w.__test
    return ['power','rapid'].map(stat => {
      w.__begin()
      const power = stat === 'power'
      t.setWeapon(power ? 'orbit' : 'homing', 3)
      t.setWeapon(power ? 'laser' : 'pulse', 6)
      t.setWeapon(stat, power ? 2 : 1)
      const hint = t.evoHint(stat, power ? 1 : 2)
      t.setWeapon(stat, 3)
      t.evoCheck()
      const earned = t.b3().evo
      const again = t.evoCheck()
      return {hint, earned, again, events:w.__metrics().evos.map((e:{k:string})=>e.k)}
    })
  })
  for(const [i, keys, names] of [
    [0,['maelstrom','judgment'],['MAELSTROM','JUDGMENT LASER']],
    [1,['vulcan','hydra'],['VULCAN STORM','HYDRA']],
  ] as const){
    expect(result[i].earned).toEqual(keys)
    expect(result[i].events).toEqual(keys)
    expect(result[i].again).toBe(false)
    for(const name of names)expect(result[i].hint).toContain(name)
  }
  expect(errs).toEqual([])
})

test('선택 후 재료 수치가 카드에 보이고 한 번 눌러 두 무기가 진화한다', async ({page})=>{
  const {errs}=await open(page,{blockCG:true})
  await page.setViewportSize({width:568,height:320})
  await page.evaluate(()=>{
    const w=window as any,t=w.__test
    w.__begin()
    t.setWeapon('orbit',3)
    t.setWeapon('laser',6)
    t.setWeapon('power',2)
    const random=Math.random
    let seed=237
    try{
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
      for(let j=0;j<100;j++){
        t.offerNow()
        if(document.querySelector('[data-upgrade="power"]')&&document.querySelector('[data-upgrade="w_pulse"]'))break
      }
    }finally{Math.random=random}
  })
  const card=page.locator('#cards [data-upgrade="power"]')
  await expect(card.locator('.unlock')).toContainText('JUDGMENT LASER')
  const pulse=page.locator('#cards [data-upgrade="w_pulse"]')
  const lv=await pulse.locator('.lv').innerText()
  await expect(pulse.locator('.recipe span')).toHaveText(['LV '+lv.split('▸ ')[1]+'/6','RAPID FIRE 0/3'])
  await card.click()
  expect(await page.evaluate(()=>(window as any).__test.b3().evo)).toEqual(['maelstrom','judgment'])
  expect(errs).toEqual([])
})

test('무기를 충분히 키우면 다음 레벨에서 짝을 제안하고 거절과 새 판을 구별한다', async ({page})=>{
  const {errs}=await open(page,{blockCG:true})
  const rows=await page.evaluate(()=>{
    const w=window as any,t=w.__test
    const rows=[]
    for(const [weapon,level,stat,target] of [
      ['pulse',6,'rapid',3], ['laser',6,'power',3], ['spread',6,'mag',2],
      ['homing',3,'rapid',2], ['orbit',3,'power',3], ['pulse',6,'rapid',3],
    ] as const){
      w.__begin()
      const roll=(reroll=false)=>{
        const random=Math.random
        try{
          Math.random=()=>.01
          if(reroll)document.getElementById('rerollBtn')!.click()
          else t.offerNow()
          return Array.from(document.querySelectorAll<HTMLElement>('#cards .card'),c=>c.dataset.upgrade)
        }finally{Math.random=random}
      }
      t.setWeapon(weapon,level-1)
      const normal=roll()
      t.setWeapon(weapon,level)
      const first=roll(), reroll=roll(true), passed=roll()
      t.setWeapon(stat,target-1)
      const last=roll()
      const unlock=!!document.querySelector('[data-upgrade="'+stat+'"] .unlock')
      document.querySelector<HTMLElement>('[data-upgrade="'+stat+'"]')?.click()
      rows.push({stat,normal,first,reroll,passed,last,unlock,evolved:t.b3().evo.length})
    }
    return rows
  })
  for(const {stat,normal,first,reroll,passed,last,unlock,evolved} of rows){
    expect(normal).not.toContain(stat)
    expect(first).toContain(stat)
    expect(new Set(first).size).toBe(3)
    expect(reroll).not.toContain(stat)
    expect(passed).not.toContain(stat)
    expect(last).toContain(stat)
    expect(unlock).toBe(true)
    expect(evolved).toBe(1)
  }
  expect(errs).toEqual([])
})

for (const ship of ['A','B','C','D','E','F']) test.describe('기체 ' + ship, () => {
  test.beforeEach(async ({page})=>{
    await page.addInitScript(selected=>{
      const up={hull:0,thr:0,ars:0,srg:0}
      const ships={owned:['A','B','C','D','E','F'],sel:selected,up:{[selected]:up}}
      localStorage.setItem('ns2_meta',JSON.stringify({salv:0,diff:1,ships}))
    },ship)
  })

  test('같은 탄도의 피격과 스침은 프레임 간격에 따라 뒤집히지 않는다', async ({page})=>{
    await page.addInitScript(()=>{
      const raf=window.requestAnimationFrame
      window.requestAnimationFrame=fn=>{
        if(fn.name!=='frame')return raf(fn)
        ;(window as any).tickGame=fn
        return 1
      }
    })
    const {errs}=await open(page,{blockCG:true})
    expect(await page.evaluate(()=>(window as any).__hangar.state().sel)).toBe(ship)
    const outcomes=await page.evaluate(()=>{
      const w=window as any,t=w.__test
      let now=performance.now()
      w.__norender=1
      const rows=[]
      for(const dt of [10,47,25,33,50])for(const offset of [-.59,.59,.6,1.499,1.501]){
        w.__begin()
        w.tickGame(now+=dt)
        const hp=t.hp()
        t.passAt(offset)
        for(let i=0;i<Math.ceil(650/dt);i++)w.tickGame(now+=dt)
        rows.push({offset,dt,hit:t.hp()<hp,...t.surgeState()})
      }
      return rows
    })
    for(const {dt,offset,hit,grazes,charge} of outcomes){
      const distance=Math.abs(offset)
      expect(charge).toBeCloseTo(grazes*6*({B:1.2,F:1.1}[ship]??1)) // 서지 충전 보정이 있는 기체
      expect({hit,grazes},dt+'ms · '+offset).toEqual({
        hit:distance<.6,grazes:distance>=.6&&distance<1.5?1:0
      })
    }
    expect(errs).toEqual([])
  })

  test('직격과 스침은 기체 반대편에 닿아도 접촉한 쪽이 더 크게 들린다', async ({page})=>{
    const {errs}=await open(page,{blockCG:true})
    await page.click('#playBtn')
    await page.waitForFunction(()=>(window as any).__test.auState().smp)
    expect(await page.evaluate(()=>(window as any).__hangar.state().sel)).toBe(ship)
    const levels=await page.evaluate(async()=>{
      const w=window as any,t=w.__test
      const rows=[]
      for(const fallback of [false,true]){
        t.auNoSmp(fallback)
        for(const sound of ['graze','hurt'])for(const sign of [-1,1]){
          const result=await t.auRender({secs:.6,wav:true,sfx:[[sound,.03,-sign*6,sign*.5]]})
          const bytes=atob(w.__wav)
          const pcm=(i:number)=>(bytes.charCodeAt(i)|(bytes.charCodeAt(i+1)<<8))<<16>>16
          let l=0,r=0
          for(let i=44;i<bytes.length;i+=4){l+=pcm(i)**2;r+=pcm(i+2)**2}
          rows.push({fallback,sound,sign,db:sign*10*Math.log10(r/l),clip:result.clip})
        }
      }
      t.auNoSmp(false)
      return rows
    })
    console.log(ship,levels.map(row=>row.db.toFixed(2)))
    for(const row of levels){
      expect(row.clip).toBe(0)
      expect(row.db,JSON.stringify(row)).toBeGreaterThan(1)
    }
    expect(errs).toEqual([])
  })
})

test('조작 전과 후에 스침 충전은 같고 진동은 조작 후에만 울린다', async ({page}) => {
  await page.addInitScript(() => {
    const calls: number[] = []
    Object.defineProperty(navigator, 'userActivation', {value:{hasBeenActive:false}})
    Object.defineProperty(navigator, 'vibrate', {value:(ms:number)=>{calls.push(ms);return true}})
    ;(window as any).vibrations=calls
  })
  const {errs}=await open(page,{blockCG:true})
  await page.evaluate(()=>document.getElementById('playBtn')!.click())
  for (const active of [false,true]) {
    await page.evaluate(active=>{
      const w=window as any
      w.navigator.userActivation.hasBeenActive=active
      w.__test.passAt(1)
    },active)
    await expect.poll(()=>page.evaluate(()=>(window as any).__test.surgeState().grazes)).toBe(active?2:1)
    expect(await page.evaluate(()=>(window as any).vibrations.filter((n:number)=>n===10))).toEqual(active?[10]:[])
  }
  expect(errs).toEqual([])
})

test('일시정지에서 메뉴 복귀 확인은 이번 정지에만 유효하다', async ({page})=>{
  await open(page,{blockCG:true})
  await page.click('#playBtn')
  const key=(k:string)=>page.keyboard.press(k)
  const quit=page.locator('#quitBtn')
  await key('Escape')
  await quit.click()
  await expect(quit).toHaveClass(/arm/)
  await key('Escape')
  await key('Escape')
  await quit.click()
  expect((await st(page)).ST).toBe('pause')
  await expect(quit).toHaveClass(/arm/)
  await quit.focus()
  await key('Enter')
  await expect(page.locator('#playBtn')).toBeFocused()
})

test('일시정지에서 Esc 길게 누르기와 키보드 초점 복귀', async ({page})=>{
  await open(page,{blockCG:true})
  await page.click('#playBtn')
  const hold=async()=>{
    await page.keyboard.down('Escape')
    await page.keyboard.down('Escape')
    await page.keyboard.up('Escape')
  }
  await page.evaluate(()=>(window as any).__test.setSurge(99.9))
  await hold()
  expect((await st(page)).ST).toBe('pause')
  await expect(page.locator('#holdCharge b')).toHaveText('99%')
  await expect(page.locator('#holdHP b')).toHaveText('100 / 100')
  await expect(page.locator('#holdWave')).toHaveText('WAVE 1')
  await expect(page.locator('#resumeBtn')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('#quitBtn')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('#resumeBtn')).toBeFocused()
  await hold()
  expect((await st(page)).ST).toBe('play')
  await expect(page.locator('#c')).toBeFocused()
  await page.keyboard.press('Space')
  expect((await st(page)).ST).toBe('play')
})

const SAVED_ROUTE = { salv: 1840, diff: 1, ships: {}, route: { open: [4, 3, 0], at: [3, 3, 0], medal: [[7, 3, 5, 0], [7, 7, 3]],
  kit: [[], [null, { l: 8, w: 'pulse', p: [4, 2, 1, 1], u: { rapid: 2, hull: 1 }, q: 0 }, null, { l: 15, w: 'pulse', p: [6, 3, 1, 1], u: { rapid: 3, power: 2, hull: 1, orbit: 2 }, q: 0 }]], day: '', days: 3 },
  log: { runs: 12, kills: 4210, got: ['gate1', 'evo1'] } }
const seed = (page: Page, meta: object) => page.addInitScript(m => { if (!localStorage.getItem('ns2_meta')) localStorage.setItem('ns2_meta', JSON.stringify(m)) }, meta)
const meta = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ns2_meta') || 'null'))

test('첫 관문을 깨면 훈장과 다음 관문이 남고, 죽은 뒤에는 거기서 무장을 이어 출격한다', async ({ page }) => {
  const { errs, sb } = await open(page, { blockCG: true })
  await expect(page.locator('#playBtn small')).toHaveText('')
  await page.click('#playBtn')
  const won = await page.evaluate(() => {
    const w = window as any, t = w.__test
    w.__fast(.1)
    t.setT(80.1); w.__fast(.05)
    const boss = w.__slice.state
    t.killBoss()
    const after = w.__slice.state
    t.setT(100.1); w.__fast(.05)
    return { boss: boss.wave, elite: boss.elite, pay: after.honorPay, from: w.__slice.state.from, wave: w.__slice.state.wave, lvl: w.__slice.state.lvl }
  })
  // 훈장 세 개 600과 첫 명예 200, 돌파 없이 통과한 명예 400, 선체 손상 없는 통과 명예 600
  expect(won).toMatchObject({ boss: 5, pay: 1800, from: 0, wave: 6 })
  expect(won.elite).toBeGreaterThan(0)
  const m = await meta(page)
  expect(m.route).toMatchObject({ open: [1, 1, 0], at: [1, 1, 0] })
  expect(m.route.medal[1][0]).toBe(7)
  expect(m.route.kit[1][1]).toMatchObject({ l: won.lvl, w: 'pulse' })
  expect(m.log.got.sort()).toEqual(['clean', 'gate1', 'solid'])
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#retryBtn small')).toHaveText('Gate 2 · MARS ORBIT')
  await expect.poll(() => sb.filter(x => x.startsWith('POST')).length).toBe(0) // 시험 주소에서는 순위를 보내지 않는다
  await page.click('#retryBtn')
  await expect.poll(async () => (await st(page)).ST, { timeout: 8000 }).toMatch(/play|levelup/)
  expect(await st(page)).toMatchObject({ from: 1, wave: 6, zone: 1, elitesKilled: 1 })
  expect(errs.filter(e => !/crazygames|ERR_FAILED|Failed to load/i.test(e))).toEqual([])
})

test('항로에서 고른 관문은 저장한 무장으로 출격하고, 그 비행은 최고 기록을 바꾸지 않는다', async ({ page }) => {
  await seed(page, SAVED_ROUTE)
  const { errs } = await open(page, { blockCG: true })
  await expect(page.locator('#playBtn small')).toHaveText('Gate 4 · RED GIANT')
  await page.click('#routeBtn')
  await expect(page.locator('#rSum')).toHaveText('NORMAL8 / 24')
  await page.click('#gTrack .gate:nth-child(5)')
  await expect(page.locator('#rGo')).toBeDisabled()
  await expect(page.locator('#gBoss')).toHaveText('Unknown keeper')
  await page.click('#gTrack .gate:nth-child(4)')
  await page.click('#rGo')
  expect(await st(page)).toMatchObject({ ST: 'play', from: 3, wave: 16, zone: 3, lvl: 15, plvs: { pulse: 6, spread: 3 }, evo: { vulcan: 1 }, weapons: { orbit: 2 }, elitesKilled: 3 })
  await expect(page.locator('#time')).toHaveText(/^0:0/)
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#overStats .result-from')).toHaveText('From gate 4')
  expect(await page.evaluate(() => localStorage.getItem('ns2_best'))).toBeNull()
  // 첫 관문을 고르면 그 뒤로는 계속 첫 관문에서 출발하고 최고 기록도 남는다.
  await page.evaluate(() => (window as any).__begin(0))
  expect(await st(page)).toMatchObject({ from: 0, wave: 1, lvl: 1 })
  await page.evaluate(() => { (window as any).__fast(6); (window as any).__die() })
  await expect(page.locator('#overStats .result-from')).toHaveCount(0)
  expect(errs.filter(e => !/crazygames|ERR_FAILED|Failed to load/i.test(e))).toEqual([])
})

test('이미 받은 훈장은 다시 주지 않고, 어려움에서 연 관문은 쉬운 난이도에도 열린다', async ({ page }) => {
  await seed(page, { salv: 0, diff: 2, ships: {} })
  await open(page, { blockCG: true })
  const run = (breaches: number) => page.evaluate(n => {
    const w = window as any, t = w.__test
    w.__begin(0); w.__fast(.1); t.setT(80.1); w.__fast(.05)
    for (let i = 0; i < n; i++) t.breach()
    t.killBoss()
    return w.__slice.state.honorPay
  }, breaches)
  expect(await run(4)).toBe(640 + 200) // 통과 + 선체, 첫 명예
  let m = await meta(page)
  expect(m.route).toMatchObject({ open: [1, 1, 1] })
  expect(m.route.medal[2][0]).toBe(5)
  expect(await run(4)).toBe(0)
  expect(await run(0)).toBe(320 + 400 + 600) // 돌파 훈장, 돌파 없는 통과와 손상 없는 통과 명예
  m = await meta(page)
  expect(m.route.medal[2][0]).toBe(7)
  expect(m.route.medal[0][0]).toBe(0)
})

test('오늘의 작전은 하루 한 번만 지급하고 규칙과 저장한 항로를 지킨다', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 4, 9))
  await seed(page, SAVED_ROUTE)
  await open(page, { blockCG: true })
  const seen = new Set<string>()
  for (let day = 4; day < 11; day++) {
    await page.clock.setFixedTime(new Date(2027, 0, day, 9))
    await page.click('#routeBtn')
    await page.click('[data-tab=daily]')
    await expect(page.locator('#rGo')).toHaveText('Fly contract')
    await page.click('#rGo')
    const r = await page.evaluate(() => {
      const w = window as any, t = w.__test, s = w.__slice.state
      t.setT(s.from * 100 + 80.1); w.__fast(.05)
      const lock = w.__slice.state.lock
      t.killBoss()
      const pay = w.__slice.state.honorPay
      w.__die()
      return { mission: s.mission, lock, primary: Object.keys(s.plvs), pay, from: s.from }
    })
    expect(r.mission).toBeTruthy(); seen.add(r.mission)
    expect(r.pay).toBeGreaterThanOrEqual(500)
    const m = await meta(page)
    expect(m.route.days).toBe(day)
    expect(m.route.medal[1]).toEqual([7, 7, 3, 0, 0, 0, 0, 0])
    expect(m.route.kit[1][3].l).toBe(15)
    await page.evaluate(() => { (window as any).__begin(0); (window as any).__test.toMenu() })
    await page.click('#routeBtn'); await page.click('[data-tab=daily]')
    await expect(page.locator('#rGo')).toHaveText('Back tomorrow'); await expect(page.locator('#rGo')).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(page.locator('#start')).toBeVisible()
  }
  expect(seen.size).toBe(7)
})

test('망가진 항로 저장은 정상 범위로 고치고 게임을 연다', async ({ page }) => {
  await seed(page, { salv: 50, diff: 1, ships: {}, route: { open: [99, -1, 'x'], at: [7, 7, 7], medal: 'no', kit: [[null, { p: 'x' }], [null, null, { p: [99, 0, 2.5], u: { rapid: 400, ghost: 3 }, l: 1e9, w: 'nope', q: 77 }]], days: 1e12 }, log: { got: [3, 'gate1'], kills: -4 } })
  const { errs } = await open(page, { blockCG: true })
  await page.click('#routeBtn')
  await expect(page.locator('#gTrack .gate')).toHaveCount(9)
  await expect(page.locator('#gTrack .gate.no')).toHaveCount(8)
  await page.click('#rGo')
  expect(await st(page)).toMatchObject({ from: 0, wave: 1, ST: 'play' })
  expect(errs.filter(e => !/crazygames|ERR_FAILED|Failed to load/i.test(e))).toEqual([])
})

test('항로 화면은 포털과 휴대폰 크기에서 넘치지 않고 글자는 12px 이상이다', async ({ page }) => {
  await seed(page, SAVED_ROUTE)
  await open(page, { blockCG: true })
  for (const [width, height] of [[1280, 720], [907, 510], [821, 462], [800, 450], [844, 390], [568, 320]]) {
    await page.setViewportSize({ width, height })
    await page.click('#routeBtn')
    for (const tab of ['gates', 'daily', 'feats']) {
      await page.click(`[data-tab=${tab}]`)
      const bad = await page.evaluate(() => {
        const out: string[] = [], root = document.querySelector('#route')!
        for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
          if (!el.offsetParent || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim())) continue
          const r = el.getBoundingClientRect(), size = parseFloat(getComputedStyle(el).fontSize)
          if (size < 12) out.push(`작은 글자 ${size} ${el.textContent}`)
          if (r.left < -1 || r.right > innerWidth + 1) out.push(`가로 넘침 ${el.textContent}`)
          if (!el.closest('#feats') && (r.top < -1 || r.bottom > innerHeight + 1)) out.push(`세로 넘침 ${el.textContent}`)
          if (el.scrollWidth > el.clientWidth + 2) out.push(`잘림 ${el.textContent}`)
        }
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect()
        if (!document.querySelector<HTMLElement>('#gateCard')!.hidden) {
          const a = document.querySelector('.gtext')!.getBoundingClientRect(), b = box('.gside')
          if (a.right > b.left + 1 && a.bottom > b.top + 1) out.push('글과 훈장 겹침')
          if (box('#rGo').height < 44) out.push('버튼 높이')
        }
        return out
      })
      expect(bad, `${width}×${height} ${tab}`).toEqual([])
    }
    await page.click('#rBack')
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#deck *, #playBtn *')].filter(el => el.offsetParent && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).display !== 'inline').map(el => el.id || el.className))
    expect(small, `${width} 첫 화면`).toEqual([])
  }
})

/* ── 임무·계급·새 기체 ── */
const quiet = (errs: string[]) => errs.filter(e => !/crazygames|ERR_FAILED|Failed to load/i.test(e))

test('임무 세 개를 끝내면 계급이 오르고, 부활하거나 다시 정산해도 몫은 한 번만 남는다', async ({ page }) => {
  await seed(page, { salv: 0, diff: 1, ships: {}, log: { runs: 3 } })
  const { errs } = await open(page, { blockCG: true })
  await expect(page.locator('#startOrders .order')).toHaveCount(3)
  await expect(page.locator('#start .hint')).toBeHidden()
  await page.click('#playBtn')
  await page.evaluate(() => { const w = window as any; w.__test.fly({ kills: 60, grazes: 10 }); w.__fast(1) })
  let o = await page.evaluate(() => (window as any).__test.orders())
  expect(o.rows.map((r: any) => r.now)).toEqual([60, 10, 0])
  await page.evaluate(() => (window as any).__die())
  await expect(page.locator('#overOrders .order.on')).toHaveCount(1)
  let m = await meta(page)
  expect(m.orders).toMatchObject({ rank: 0, ok: 2 })
  expect(m.orders.prog[0]).toBeGreaterThanOrEqual(60)
  const first = m.salv
  // 다음 비행에서 남은 둘을 채운다. 앞 비행의 60기가 이어진다.
  await page.click('#retryBtn')
  await expect.poll(async () => (await st(page)).ST, { timeout: 8000 }).toMatch(/play|levelup/)
  await page.evaluate(() => { const w = window as any; w.__test.fly({ kills: 40, surgeFired: 3 }); w.__die() })
  await expect(page.locator('#overOrders')).toHaveClass(/up/)
  await expect(page.locator('#overOrders > b')).toContainText('Flight rank 1')
  m = await meta(page)
  expect(m.orders).toEqual({ rank: 1, prog: [0, 0, 0], ok: 0 })
  const won = m.salv
  expect(won - first).toBeGreaterThanOrEqual(300 + 300 + 500)
  // 부활 뒤에 더 채워도 이번 비행에서는 다음 묶음으로 넘어가지 않는다.
  await page.click('#reviveAd')
  await expect.poll(async () => (await st(page)).ST, { timeout: 5000 }).toBe('play')
  await page.evaluate(() => { const w = window as any; w.__test.fly({ gatesRun: 5, comboMax: 99, kills: 900 }); w.__die() })
  m = await meta(page)
  expect(m.orders).toEqual({ rank: 1, prog: [0, 0, 0], ok: 0 })
  expect(quiet(errs)).toEqual([])
})

test('막힌 임무는 두 번 눌러야 자원으로 넘어가고, 마지막 하나를 넘기면 계급이 오른다', async ({ page }) => {
  await seed(page, { salv: 5000, diff: 1, ships: {}, log: { runs: 9 }, orders: { rank: 1, prog: [1, 0, 900], ok: 6 } })
  const { errs } = await open(page, { blockCG: true })
  await page.click('#startOrders')
  await expect(page.locator('#orders .order')).toHaveCount(3)
  await expect(page.locator('#rSum')).toHaveText('Done2 / 3')
  const skip = page.locator('#orders button')
  await expect(skip).toHaveCount(1)
  await skip.click()
  expect((await meta(page)).salv).toBe(5000)
  await expect(skip).toHaveText(/Skip it/)
  await skip.click()
  const m = await meta(page)
  expect(m.orders).toEqual({ rank: 2, prog: [0, 0, 0], ok: 0 })
  expect(m.salv).toBe(5000 - 450 * 4 + 900) // 넘기는 값과 1계급의 승급 몫
  await expect(page.locator('.rankCard strong')).toHaveText('2')
  expect(quiet(errs)).toEqual([])
})

test('조건으로 얻는 기체와 도색은 채우기 전에는 잠기고, 얻은 뒤에는 다시 열어도 남는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => { if (!localStorage.getItem('ns2_meta')) localStorage.setItem('ns2_meta', JSON.stringify({ salv: 12000, diff: 1, ships: { owned: ['A'], sel: 'A', up: {} }, log: { runs: 9 }, orders: { rank: 7, prog: [0, 0, 0], ok: 0 } })) })
  const { errs } = await open(page, { blockCG: true })
  await page.click('#hangarBtn')
  const at = (k: string) => page.waitForFunction(k => { const s = (window as any).__hangar.state(); return s.ready && s.cur === k }, k)
  await at('A')
  await page.click('#hPaint [data-p=acid]')
  await page.click('#hPaint [data-p=gold]') // 10계급 색은 아직 잠겨 있다
  expect((await meta(page)).ships.paint).toMatchObject({ A: 'acid' })
  await page.click('#hPrev'); await at('F')
  await expect(page.locator('#hBuy')).toBeDisabled()
  await expect(page.locator('#hBuy')).toHaveText('Reach flight rank 8 · 7 / 8')
  await page.click('#hPrev'); await at('E')
  await expect(page.locator('#hBuy')).toHaveText('Earn 12 medals on one difficulty · 0 / 12')
  await page.click('#hPrev'); await page.click('#hPrev'); await at('D')
  await page.click('#hBuy')
  expect(await page.evaluate(() => (window as any).__hangar.state())).toMatchObject({ salv: 0, owned: ['A', 'D'] })
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('ns2_meta')!); m.orders.rank = 8; localStorage.setItem('ns2_meta', JSON.stringify(m)) })
  await page.reload(); await page.waitForFunction(() => typeof (window as any).__begin === 'function')
  await expect(page.locator('#hangarBtn')).toHaveClass(/todo/)
  await page.click('#hangarBtn'); await at('A'); await page.click('#hPrev'); await at('F')
  await page.click('#hBuy'); await page.click('#hSel')
  const s = await page.evaluate(() => (window as any).__hangar.state())
  expect(s).toMatchObject({ salv: 0, sel: 'F' }); expect(s.owned.sort()).toEqual(['A', 'D', 'F'])
  expect((await meta(page)).ships.paint).toMatchObject({ A: 'acid', D: 'std', F: 'std' })
  expect(quiet(errs)).toEqual([])
})

test('새 기체 세 대의 능력은 자기 기체에서만 작동하고 새 판에서 초기화된다', async ({ page }) => {
  const own = { salv: 0, diff: 0, ships: { owned: ['A', 'B', 'C', 'D', 'E', 'F'], sel: 'A', up: {} } }
  await seed(page, own)
  await open(page, { blockCG: true })
  const run = (k: string) => page.evaluate(k => {
    const w = window as any, t = w.__test, m = JSON.parse(localStorage.getItem('ns2_meta')!)
    if (w.__hangar.state().sel !== k) { w.__hangar.pick(k) }
    w.__begin(0); w.__fast(.2)
    const line = t.biteLine(), out: any = { near: t.bite(line + .5, 10), far: t.bite(line - .5, 10), tail: t.tail(), wings: t.wings().filter((g: any) => g.on).length }
    t.fly({ tail: 40 }); out.tail40 = t.tail(); t.hurt(1); out.hit = t.tail()
    w.__begin(0); out.fresh = t.tail()
    return out
  }, k)
  expect(await run('A')).toMatchObject({ near: 10, far: 10, wings: 0, tail: 1 })
  expect(await run('D')).toMatchObject({ near: 14.5, far: 10, wings: 0 })
  await run('E'); await page.waitForTimeout(300)
  expect(await run('E')).toMatchObject({ near: 10, wings: 2 })
  expect(await run('F')).toMatchObject({ near: 10, wings: 0, tail: 1, tail40: 1.25, hit: 1.1, fresh: 1 })
})

test('예전 저장은 기체와 자원을 지키고, 망가진 임무·도색 값은 고쳐서 연다', async ({ page }) => {
  await seed(page, { salv: 777, diff: 1, ships: { owned: ['A', 'C', 'Z'], sel: 'C', up: { C: { hull: 2 } }, paint: { C: 5, A: 'nope' } }, orders: { rank: -4, prog: 'x', ok: 99 } })
  const { errs } = await open(page, { blockCG: true })
  expect(await page.evaluate(() => (window as any).__hangar.state())).toMatchObject({ salv: 777, sel: 'C', up: { C: { hull: 2 } } })
  expect(await page.evaluate(() => (window as any).__test.orders())).toMatchObject({ rank: 0 })
  await page.click('#hangarBtn')
  await expect(page.locator('#hPaint .on')).toHaveAttribute('data-p', 'std')
  await page.click('#hBack'); await page.click('#playBtn')
  expect((await st(page)).ST).toBe('play')
  expect(quiet(errs)).toEqual([])
})
