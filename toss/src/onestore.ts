/**
 * 원스토어 앱 연결부 — 토스판과 같은 화면(index.html)에 이 파일을 대신 물려 dist/onestore/ 를 만든다(vite.onestore.config.ts).
 * 규격: https://onestore-dev.gitbook.io/dev/tools/web-sdk (H5 Game SDK v1.2.0)
 * 순서: createSDK → 리스너 등록 → initializeAsync → setLoadingProgress → startGameAsync. 어기면 앱의 로딩 화면이 걷히지 않는다.
 * 게임은 __NS_DEFER 로 멈춰 있다. 앱이 확인된 뒤에만 켜므로 앱 밖에서 주소를 열면 안내만 나온다.
 * 광고와 순위표는 없다. 광고 지면을 받으면 midgame 과 rewarded 를 채우고 no-reward-ads 를 뗀다.
 */
import type { GameHooks } from './platform'
import { tr, installDomTranslation } from './i18n/translate'
import { mountSoundToggle, type SoundKind } from './ui'
import { installMeshopt } from './meshopt'
import './fonts'
import './onestore.css'

interface AppInfo {
  err?: string
  ringerSilent?: boolean
  safeArea?: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>
}
interface AppSdk {
  on(event: 'pause' | 'resume' | 'exit', run: (e?: { reason?: string; ringerSilent?: boolean }) => void): void
  onBackPressed(run: () => boolean): void
  initializeAsync(): Promise<AppInfo>
  setLoadingProgress(percent: number): void
  startGameAsync(): Promise<unknown>
}

const SDK_URL = 'https://h5sdk.onestore.net/lib/v1.2.0/onestore-h5-sdk.min.js'
const SWITCH = { music: 'ns2_mus', sfx: 'ns2_sfx' } as const

class OneStorePlatform {
  readonly t = tr
  readonly temporarySession = false
  private game: GameHooks | null = null
  /** 소리를 멈춰 둔 까닭. 하나라도 있으면 판과 소리가 멈춰 있어야 한다. */
  private readonly holds = new Set<string>()
  /** 휴대폰이 무음이라 앱이 끈 소리. 저장하지 않고, 직접 켜거나 무음이 풀리면 되돌린다. */
  private readonly quiet = new Set<SoundKind>()
  private repaint = () => {}

  // ── 저장: 이 기기에만 남긴다. 저장소가 막힌 기기에서는 창을 닫을 때까지만 기억한다. ──
  private readonly memory = new Map<string, string>()
  readSaved(k: string): string | null {
    const kept = this.memory.get(k)
    if (kept !== undefined) return kept
    try { return localStorage.getItem(k) } catch { return null }
  }
  writeMirror(k: string, v: string): void {
    this.memory.set(k, v)
    try { localStorage.setItem(k, v) } catch { console.warn('[onestore] 기기에 저장하지 못했습니다', k) }
  }
  persist(): void {}
  flushAll(): Promise<void> { return Promise.resolve() }

  // ── 소리 ──
  private on(k: SoundKind) { return this.readSaved(SWITCH[k]) !== '0' && !this.quiet.has(k) }
  setSound(k: SoundKind, on: boolean): void {
    this.quiet.delete(k)
    this.writeMirror(SWITCH[k], on ? '1' : '0')
    this.applySound()
  }
  setRinger(silent: unknown): void {
    if (typeof silent !== 'boolean') return
    if (silent) { this.quiet.add('music'); this.quiet.add('sfx') } else this.quiet.clear()
    this.applySound()
  }
  private applySound() {
    const au = this.game?.AU
    if (au) { au.musOff = !this.on('music'); au.sfxOff = !this.on('sfx'); au.sysMuted = au.musOff && au.sfxOff }
    this.repaint()
  }

  // ── 멈춤과 복귀: 돌아와도 이용자가 이어하기를 누를 때까지 일시정지 화면에 둔다. ──
  hold(why: string): void {
    this.holds.add(why)
    if (this.game?.state() === 'play') this.game.pause()
    this.applyAudio()
  }
  release(why: string): void { this.holds.delete(why); this.applyAudio() }
  private readonly applyAudio = () => {
    const au = this.game?.AU, ac = au?.ac
    if (!au) return
    au.muted = this.holds.size > 0
    if (!ac) return
    ac.onstatechange = this.applyAudio // 늦게 끝난 재생이나 정지가 지금 상태를 뒤집지 않게 한다
    if (au.muted && ac.state === 'running') void ac.suspend().catch(() => {})
    else if (!au.muted && ac.state === 'suspended' && navigator.userActivation?.hasBeenActive !== false) void ac.resume().catch(() => {})
  }

  /** 휴대폰의 뒤로 가기. 앞 화면으로 돌아가거나 판을 멈췄으면 true, 나머지는 앱의 종료 확인에 맡긴다. */
  back(): boolean {
    const state = this.game?.state() ?? ''
    const prev = { route: 'rBack', hangar: 'hBack' }[state]
    if (prev) { document.getElementById(prev)?.click(); return true }
    if (state !== 'play') return false
    this.game!.pause()
    return true
  }

  attach(game: GameHooks): void {
    this.game = game
    this.repaint = mountSoundToggle(k => this.on(k), (k, on) => this.setSound(k, on))
    this.applySound()
    if (this.holds.size) this.hold([...this.holds][0]!)
  }

  midgame(then: () => void): void { then() }
  rewarded(_reward: () => void, nope: () => void): void { nope() }
  submitScore(): void {}
  openLeaderboard(): void {}
  debugState() { return { adShowing: false, holds: [...this.holds], music: this.on('music'), sfx: this.on('sfx') } }
}

/** 앱이 아니거나 연결하지 못했을 때 게임 대신 보여 주는 안내. */
function closed(retry: boolean) {
  const ko = /^ko/i.test(navigator.language), gate = document.getElementById('appOnly')!
  const add = (tag: string, text: string) => gate.appendChild(Object.assign(document.createElement(tag), { textContent: text }))
  add('b', retry ? (ko ? '게임을 열지 못했습니다' : 'The game could not open') : (ko ? '원스토어 앱에서 플레이해 주세요' : 'Play in the ONE store app'))
  add('p', retry ? (ko ? '인터넷 연결을 확인한 뒤 다시 열어 주세요.' : 'Check your connection and try again.')
    : (ko ? '원스토어 앱에서 노바 에이스를 찾아 실행하면 바로 시작할 수 있습니다.' : 'Find NOVA ACE in the ONE store app and start playing right away.'))
  if (retry) add('button', ko ? '다시 열기' : 'Try again').onclick = () => location.reload()
}

const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))

async function boot() {
  const root = document.documentElement, ui = document.getElementById('ui')!
  root.classList.add('no-reward-ads')
  // 앱이 확인될 때까지 덮는다. 앱 안에서는 앱의 로딩 화면이 이 위를 가린다.
  const gate = Object.assign(document.createElement('div'), { id: 'appOnly' })
  document.body.append(gate)
  ui.inert = true

  const pf = new OneStorePlatform()
  let sdk: AppSdk, info: AppInfo
  try {
    sdk = ((await import(/* @vite-ignore */ SDK_URL)) as { createSDK(): AppSdk }).createSDK()
    sdk.on('pause', () => pf.hold('app'))
    sdk.on('resume', e => { pf.setRinger(e?.ringerSilent); pf.release('app') })
    sdk.on('exit', () => pf.hold('exit')) // 기록은 얻는 순간마다 저장한다
    sdk.onBackPressed(() => pf.back())
    info = await sdk.initializeAsync()
  } catch (e) { console.warn('[onestore] 연결 실패', e); closed(true); return }
  if (info.err) { closed(false); return } // 앱 밖에서 주소를 직접 연 경우

  sdk.setLoadingProgress(60)
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const px = Number(info.safeArea?.[side])
    root.style.setProperty('--sa-' + side[0], (px > 0 ? Math.min(80, px) : 0) + 'px')
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pf.hold('hidden'); else pf.release('hidden') })
  pf.setRinger(info.ringerSilent)

  // 등록할 때 가로로 정하지만, 세로로 뜨는 기기에서는 돌려 달라고 알리고 멈춘다. 펼친 폴더블은 그대로 한다.
  const turn = Object.assign(document.createElement('div'), { id: 'turnPhone', innerHTML: '휴대폰을 가로로 돌려 주세요<small>노바 에이스는 가로 화면으로 플레이합니다.</small>' })
  turn.setAttribute('role', 'status')
  document.body.append(turn)
  const tall = matchMedia('(pointer:coarse) and (max-aspect-ratio:17/20)')
  const turned = () => { if (tall.matches) pf.hold('turn'); else pf.release('turn') }
  tall.addEventListener('change', turned)

  installDomTranslation()
  installMeshopt()
  const w = window as unknown as { __NS_PF: OneStorePlatform; __NS_GO(): void }
  w.__NS_PF = pf
  w.__NS_GO()
  turned()
  ui.inert = false
  gate.remove()

  // 첫 장면을 그린 뒤 앱의 로딩 화면을 걷는다. 로딩 화면에 가려 그리기가 미뤄지는 기기에서는 기다리지 않는다.
  await Promise.race([new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))), wait(2000)])
  sdk.setLoadingProgress(100)
  for (let left = 3; left--;) {
    try { await sdk.startGameAsync(); return } catch (e) { console.warn('[onestore] 시작 실패', e); await wait(500) }
  }
}
void boot()
