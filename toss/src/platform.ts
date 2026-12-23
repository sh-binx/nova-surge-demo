import type * as Ait from '@apps-in-toss/web-framework'
import {
  tossAdGroupIds, INTERSTITIAL_COOLDOWN_MS, AD_NOTICE_MS, NAV_RESERVE_PX, BOOT_STEP_TIMEOUT_MS,
} from './config'
import { chooseFleet, showToast, showAdNotice, showExitConfirm, mountSoundToggle, type ConfirmHandle, type SaveStatus } from './ui'

/**
 * 플랫폼이 쓰는 SDK 표면 — `@apps-in-toss/web-framework` 3.5.0 의 실제 export 타입에서 뽑는다.
 * (문서의 submitGameCenterLeaderBoardScore / openGameCenterLeaderboard / getUserKeyForGame 은 3.x 타입 정의상
 *  `Game.setLeaderboardScore` / `Game.openLeaderboard` / `User.getAnonymousKey` 의 @deprecated 별칭이다 — 같은 구현.)
 *
 * 호출 규칙: SDK 메서드는 **항상 소유 객체에 바인딩된 점 호출**로만 부른다(`this.sdk.Storage.getItem(k)`).
 * 메서드를 변수로 떼어 부르지 않는다 — 테스트 mock 도 this 를 검사한다.
 */
export type TossSdk = Pick<typeof Ait,
  'loadFullScreenAd' | 'showFullScreenAd' | 'Storage' | 'User' | 'SafeArea' | 'graniteEvent' | 'Screen' | 'Game' | 'Device'>

/** 게임(slice/index.html)이 PF.attach 로 넘겨주는 훅. */
export interface GameHooks {
  AU: { ac: AudioContext | null; muted: boolean; sysMuted: boolean; musOff: boolean; sfxOff: boolean }
  state(): string
  pause(): void
  resume(): void
  isPaused(): boolean
  setLevel?(raw: string): void
}

type Insets = { top: number; bottom: number; left: number; right: number }

/** 영구 저장 키 — 게임 메타(샐비지·기체·강화·난이도) · 최고 점수 · 이름 · 사운드 설정. */
export const PERSIST_KEYS = ['ns2_meta', 'ns2_best', 'ns2_name', 'ns2_snd', 'ns2_mus', 'ns2_sfx', 'ns2_music_level'] as const
const SOUND_KEYS: readonly string[] = ['ns2_snd', 'ns2_mus', 'ns2_sfx', 'ns2_music_level']
type Pending = { base: string | null; value: string | null; writing?: string | null }
const OWNER_KEY = 'ns2_toss_owner' // localStorage 미러의 주인(유저 식별키) — 같은 기기에서 토스 계정이 바뀌면 미러를 비운다

function landscapeReady(): Promise<void> {
  const wide = matchMedia('(orientation: landscape)')
  if (wide.matches) return Promise.resolve()
  return new Promise(resolve => wide.addEventListener('change', () => resolve(), { once: true }))
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms)
    p.then(v => { clearTimeout(t); resolve(v) }, e => { clearTimeout(t); reject(e) })
  })
}

/** 토스 광고 오류 번호. 옛 토스 앱은 번호 없이 `NO_AD` 문구만 보낸다. */
const AD_EMPTY = 1003, AD_BLOCKED = 1005
function adErrorCode(err: unknown): number {
  const code = Number((err as { code?: unknown } | null)?.code)
  if (Number.isFinite(code) && code) return code
  return /NO_AD/.test(String((err as { message?: unknown } | null)?.message ?? err)) ? AD_EMPTY : 0
}

/** 광고 그룹 1개의 load → loaded → show → 재로드 수명주기(그룹당 동시에 1개만 미리 로드). */
class AdSlot {
  // blocked: 광고가 제한된 지면(1005). 앱을 다시 열 때까지 요청하지 않는다.
  state: 'idle' | 'loading' | 'loaded' | 'blocked' = 'idle'
  /** 마지막 요청이 광고 없이 끝난 시각. 단추를 거듭 눌러도 요청이 몰리지 않게 한다. */
  private failedAt = -Infinity
  private unsub: (() => void) | null = null
  private retries = 0
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private static readonly RETRY_MS = [15_000, 45_000, 120_000]
  private static readonly TAP_GAP_MS = 10_000

  constructor(private readonly sdk: TossSdk, readonly adGroupId: string, private readonly supported: () => boolean, private readonly changed: () => void) {}

  load(): void {
    if (this.state !== 'idle' || !this.supported()) return
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null }
    this.state = 'loading'
    // 구독을 해제해도 도착하는 응답이 다음 요청의 상태를 바꾸지 않게 한다.
    let settled = false
    const deadline = setTimeout(() => fail(new Error('광고 준비 시간 초과')), 15_000)
    const fail = (err: unknown) => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      console.warn('[toss] 광고 로드 실패', err)
      this.state = 'idle'
      this.failedAt = performance.now()
      this.release()
      if (!this.block(err)) this.retry()
    }
    try {
      const u = this.sdk.loadFullScreenAd({
        options: { adGroupId: this.adGroupId },
        onEvent: e => {
          if (settled || e.type !== 'loaded') return
          settled = true
          clearTimeout(deadline)
          this.state = 'loaded'
          this.retries = 0
        },
        onError: fail,
      })
      // SDK가 구독 해제 함수를 반환하기 전에 동기 오류를 보낼 수도 있다.
      if ((this.state as AdSlot['state']) === 'idle' || (this.state as AdSlot['state']) === 'blocked') { try { u?.() } catch { /* no-op */ } }
      else this.unsub = typeof u === 'function' ? u : null
    } catch (e) { fail(e) }
  }
  consumeAndReload(): void { this.release(); if (this.state === 'blocked') return; this.state = 'idle'; this.load() }
  /** 사람이 단추를 눌렀을 때. 방금 실패한 광고는 잠시 두었다가 다시 부른다. */
  nudge(): void { if (performance.now() - this.failedAt >= AdSlot.TAP_GAP_MS) this.load() }
  /** 제한된 지면이면 더 요청하지 않는다. 표시 단계에서 온 오류도 같은 규칙을 쓴다. */
  block(err: unknown): boolean {
    if (adErrorCode(err) !== AD_BLOCKED) return false
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null }
    this.state = 'blocked'
    this.changed()
    return true
  }
  private release() { const u = this.unsub; this.unsub = null; try { u?.() } catch { /* no-op */ } }
  private retry() {
    if (this.retries >= AdSlot.RETRY_MS.length) return
    const wait = AdSlot.RETRY_MS[this.retries++]!
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this.load() }, wait)
  }
}

/**
 * 앱인토스 플랫폼 — 게임 소스가 `window.__NS_PF` 로 받는 객체. 모든 메서드는 실패해도 게임을 멈추지 않는다
 * (브리지가 없는 일반 브라우저에서는 SDK 가 throw → localStorage · 광고 없음으로 강등).
 */
export class TossPlatform {
  t: (s: string) => string
  private game: GameHooks | null = null
  private userKey = 'anon'
  // 읽기 실패와 빈 기록은 다르다. 조회가 끝난 항목에만 계정 쓰기를 허용한다.
  private readonly readable = new Set<string>()
  private get storageOk() { return this.readable.size === PERSIST_KEYS.length }
  private readonly chains = new Map<string, Promise<void>>()
  private readonly persisted = new Map<string, string | null>()
  private readonly ads: { interstitial: AdSlot; rewarded: AdSlot }
  private lastInterstitialAt: number
  private adShowing = false
  private adNotice: AbortController | null = null
  private exitModal: ConfirmHandle | null = null
  private exiting = false
  private readonly holds = new Set<string>()
  private hapticAt = 0
  private insets: Insets = { top: 0, bottom: 0, left: 0, right: 0 }
  private musicOn = true
  private sfxOn = true
  private get soundOn() { return this.musicOn || this.sfxOn }
  private repaintSound: (() => void) | null = null

  constructor(private readonly sdk: TossSdk, translate: (s: string) => string, private readonly opts: {
    now?: () => number; noticeMs?: number; stepTimeoutMs?: number; cooldownMs?: number
  } = {}) {
    this.t = translate
    const ids = tossAdGroupIds()
    const ok = () => this.adsSupported()
    this.ads = { interstitial: new AdSlot(sdk, ids.interstitial, ok, () => {}), rewarded: new AdSlot(sdk, ids.rewarded, ok, () => this.hideAdButtons()) }
    this.lastInterstitialAt = this.now() // 부트 직후 전면형 금지 — 첫 전면형은 부트 후 쿨다운 경과 뒤
  }
  private now() { return (this.opts.now ?? Date.now)() }
  private get stepMs() { return this.opts.stepTimeoutMs ?? BOOT_STEP_TIMEOUT_MS }

  // ── 부트(게임 시작 전) ───────────────────────────────────────────────────────────────
  async init(): Promise<void> {
    this.applyInsets(this.readInsets())
    try { this.sdk.SafeArea.subscribe({ onEvent: i => this.applyInsets(i) }) } catch (e) { console.warn('[toss] SafeArea.subscribe 실패', e) }

    const t0 = performance.now()
    const mark = (what: string) => { this.bootLog.push(`${what} ${Math.round(performance.now() - t0)}ms`) }
    const orient = this.orient('landscape').then(() => mark('방향'))

    try {
      const r = await withTimeout(this.sdk.User.getAnonymousKey(), this.stepMs)
      if (r && r.type === 'HASH' && r.hash) this.userKey = r.hash
    } catch (e) { console.warn('[toss] 유저 식별키 조회 실패 — 임시 세션으로 진행', e) }

    mark(this.userKey === 'anon' ? '계정없음' : '계정')
    // 계정 식별이 되지 않으면 기존 조종사의 저장을 지우거나 공유 키로 복사하지 않는다.
    if (this.userKey !== 'anon') await this.hydrate()
    else this.readSoundPref()
    mark(`저장 ${this.readable.size}/${PERSIST_KEYS.length}`)
    // 화면이 이미 가로면 전환 응답을 기다리지 않는다. 응답이 늦는 기기에서 시작이 2.5초씩 밀린다.
    await Promise.race([orient, landscapeReady()])
    mark('준비')

    try {
      this.sdk.graniteEvent.addEventListener('backEvent', { onEvent: () => this.onBack(), onError: e => console.warn('[toss] backEvent 오류', e) })
    } catch (e) { console.warn('[toss] backEvent 구독 실패', e) }

    document.addEventListener('visibilitychange', () => { if (document.hidden) this.onBackground(); else this.onForeground() })
    window.addEventListener('blur', () => this.adNotice?.abort())
    window.addEventListener('pagehide', () => {
      this.pageAway = true
      this.onBackground()
      void this.orient('portrait')
    })
    window.addEventListener('pageshow', () => {
      // 캐시에서 복원된 문서는 init을 다시 거치지 않는다.
      this.pageAway = false
      if (!document.hidden) this.onForeground()
    })

    this.ads.interstitial.load()
    this.ads.rewarded.load()
  }

  /** 준비 단계별 걸린 시간. 시험판의 진단 줄에서만 보여 준다. */
  readonly bootLog: string[] = []
  private scoped(k: string) { return `u:${this.userKey}:${k}` }

  // 계정별 미전송 함대가 있으면 그 사본에 이번 출격분도 이어서 기록한다.
  // 음량 등 다른 설정만 남은 경우에는 새 함대를 계정에 덮어쓰지 않는다.
  get temporarySession() {
    return !this.readable.has('ns2_meta') && this.persisted.get('ns2_meta') == null
  }
  private mirrorReady = false
  readSaved(k: string): string | null {
    if (this.persisted.has(k)) return this.persisted.get(k) ?? null
    if (!this.mirrorReady) return null
    try { return localStorage.getItem(k) } catch { return null }
  }

  writeMirror(k: string, v: string): void {
    if (!this.mirrorReady || this.temporarySession) return
    try { localStorage.setItem(k, v) } catch { /* 계정별 사본은 유지한다 */ }
  }

  // 확인 전까지는 마지막으로 읽은 값과 최종 변경값을 계정별로 남긴다.
  // 구입 직후 강화처럼 쓰기가 겹치면 먼저 보낸 값도 재접속 때 구별한다.
  private readonly pending = new Map<string, Pending>()
  private journalKey(k: string) { return 'ns2_pending_' + this.scoped(k) }

  // 기기 사본을 쓸 수 없으면 계정별로 이 탭에서만 보관한다. 앱 종료 후의 복구는 약속하지 않는다.
  private readonly unsaved = new Set<string>()
  private readPending(k: string): Pending | undefined {
    const valid = (v: unknown) => v === null || typeof v === 'string'
    for (const tab of [true, false]) {
      try {
        const storage = tab ? sessionStorage : localStorage
        const record = JSON.parse(storage.getItem(this.journalKey(k)) ?? 'null')
        if (record && valid(record.base) && valid(record.value)) {
          if (tab) this.unsaved.add(k)
          return record
        }
      } catch { /* 다음 사본 확인 */ }
    }
  }

  private journal(k: string, entry?: Pending) {
    const key = this.journalKey(k)
    if (entry) this.pending.set(k, entry)
    else this.pending.delete(k)
    let durable = !entry
    try {
      if (entry) {
        localStorage.setItem(key, JSON.stringify(entry))
        durable = true
      } else localStorage.removeItem(key)
    } catch { /* 기기 저장 차단 */ }
    if (durable) this.unsaved.delete(k)
    else this.unsaved.add(k)
    try {
      if (durable) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, JSON.stringify(entry))
    } catch {
      // 예전 잔액이 최신 값으로 복원되지 않게 한다.
      try { sessionStorage.removeItem(key) } catch { /* 메모리에서만 유지 */ }
    }
    this.exitModal?.refresh()
  }

  private saveStatus(): SaveStatus {
    if (this.temporarySession) return 'guest'
    if (this.unsaved.size) return 'unsaved'
    return this.pending.size ? 'device' : 'saved'
  }

  private async retrySave() {
    for (const k of [...this.unsaved]) {
      const entry = this.pending.get(k)
      // 응답이 없는 곳에 같은 쓰기를 중복 예약하지 않는다.
      if (entry && !this.chains.has(k)) this.persist(k, entry.value)
    }
    await this.flushAll()
  }

  private async hydrate(): Promise<void> {
    const records = await Promise.all(PERSIST_KEYS.map(async k => {
      let answer: Promise<string | null> | undefined
      try {
        answer = this.sdk.Storage.getItem(this.scoped(k))
        const value = await withTimeout(answer, this.stepMs)
        this.readable.add(k)
        return { k, remote: value ?? null }
      } catch {
        // 늦으면 도착할 때, 실패했으면 잠시 뒤 한 번 더 읽어 소리 설정을 맞춘다.
        if (SOUND_KEYS.includes(k)) {
          const again = () => new Promise(r => setTimeout(r, 1500)).then(() => this.sdk.Storage.getItem(this.scoped(k)))
          void (answer ? answer.catch(again) : again()).then(v => this.lateSound(k, v ?? null), () => {})
        }
        return { k, remote: undefined }
      }
    }))
    if (!this.storageOk) console.warn('[toss] 읽지 못한 항목은 같은 계정의 기기 기록만 사용')
    try {
      const owner = localStorage.getItem(OWNER_KEY)
      const otherPilot = owner !== null && owner !== this.userKey
      // 다른 조종사의 기기 사본은 계정 조회에 성공한 뒤에만 교체한다.
      // 조회가 끊겨도 아래에서 현재 조종사 키로 분리된 미전송 기록은 확인한다.
      if (!otherPilot || this.readable.has('ns2_meta')) {
        if (otherPilot) for (const k of PERSIST_KEYS) localStorage.removeItem(k)
        if (owner !== this.userKey) localStorage.setItem(OWNER_KEY, this.userKey)
        this.mirrorReady = true
      }
    } catch { console.warn('[toss] 기기 저장소 사용 불가') }
    for (const { k, remote } of records) {
      const change = this.readPending(k)
      const local = change ? change.value : this.readSaved(k)
      if (remote === undefined) {
        this.persisted.set(k, local)
        if (change) this.pending.set(k, change)
        continue
      }
      let chosen = remote
      if (remote === null || change) chosen = local
      if (change && remote !== null && local !== null && remote !== local) {
        if (k === 'ns2_best' && Number(remote) > Number(local)) chosen = remote
        if (k === 'ns2_meta' && remote !== change.base && remote !== change.writing) {
          if (await chooseFleet(local, remote) === 'account') chosen = remote
        }
      }
      this.persisted.set(k, remote)
      if (chosen !== null) this.writeMirror(k, chosen)
      if (chosen !== remote) this.persist(k, chosen)
      else if (change) this.journal(k)
    }
    this.readSoundPref()
  }

  /** 제한 시간을 넘겨 도착한 소리 설정. 그사이 직접 바꾼 값이 있으면 그 값을 계정에 쓴다. */
  private lateSound(k: string, remote: string | null) {
    if (this.readable.has(k)) return
    this.readable.add(k)
    const mine = this.pending.get(k)
    if (mine) { this.persist(k, mine.value); return }
    if (remote === null) return
    this.persisted.set(k, remote)
    this.writeMirror(k, remote)
    if (k === 'ns2_music_level') this.game?.setLevel?.(remote)
    this.readSoundPref()
    this.applySound()
    this.repaintSound?.()
  }

  persist(k: string, v: string | null): void {
    if (this.userKey === 'anon' || this.temporarySession || !(PERSIST_KEYS as readonly string[]).includes(k)) return
    const previous = this.persisted.get(k) ?? null
    const pending = this.pending.get(k)
    if (previous === v && !pending) return
    this.persisted.set(k, v)
    this.journal(k, pending ? { ...pending, value: v } : { base: previous, value: v })
    if (!this.readable.has(k)) {
      if (this.unsaved.has(k) && !this.exitModal?.open) showToast('변경 사항을 저장하지 못했어요.', 4200)
      return
    }
    const key = this.scoped(k)
    const next = (this.chains.get(k) ?? Promise.resolve()).then(async () => {
      const current = this.pending.get(k)
      if (!current || current.value !== v) return
      this.journal(k, { ...current, writing: v })
      try {
        if (v === null) await this.sdk.Storage.removeItem(key)
        else await this.sdk.Storage.setItem(key, v)
        const latest = this.pending.get(k)
        this.journal(k, latest && latest.value !== v ? { base: v, value: latest.value } : undefined)
      } catch {
        console.warn('[toss] Storage 쓰기 실패', k)
        if (this.unsaved.has(k) && this.pending.get(k)?.value === v && !this.exitModal?.open) {
          showToast('변경 사항을 저장하지 못했어요. 종료하기 전에 다시 저장해 주세요.', 4200)
        }
      }
    })
    this.chains.set(k, next)
    void next.then(() => {
      if (this.chains.get(k) === next) this.chains.delete(k)
    })
  }
  async flushAll(ms = 1500): Promise<void> {
    try { await withTimeout(Promise.all([...this.chains.values()]).then(() => {}), ms) } catch { /* 종료 우선 */ }
  }

  // ── 게임 연결 ────────────────────────────────────────────────────────────────────────
  attach(g: GameHooks): void {
    this.game = g
    this.applySound()
    this.repaintSound = mountSoundToggle(k => (k === 'music' ? this.musicOn : this.sfxOn), (k, on) => this.setSound(k, on))
    this.applyAudio()
  }

  private readSoundPref() {
    // 예전 단일 스위치(ns2_snd=0)로 꺼 둔 사용자는 둘 다 꺼진 상태로 이어받는다
    const legacy = this.readSaved('ns2_snd')
    // 못 읽었다고 끄면 새 이용자도 이유를 모른 채 무음으로 시작한다. 꺼 둔 기록이 있을 때만 끄고,
    // 늦게 도착한 기록은 lateSound가 반영한다.
    const enabled = (key: string) => (this.readSaved(key) ?? legacy) !== '0'
    this.musicOn = enabled('ns2_mus')
    this.sfxOn = enabled('ns2_sfx')
  }
  private silentHint = false
  setSound(k: 'music' | 'sfx', on: boolean): void {
    if (k === 'music') this.musicOn = on; else this.sfxOn = on
    // 웹 소리는 iPhone의 무음 스위치를 따르고, 앱에서는 그 상태를 읽을 수 없다.
    if (on && !this.silentHint && /iPhone|iPad/.test(navigator.userAgent)) {
      this.silentHint = true
      showToast('소리가 들리지 않으면 휴대폰의 무음 모드를 풀어 주세요.', 3200)
    }
    const target = k === 'music' ? 'ns2_mus' : 'ns2_sfx'
    const other = k === 'music' ? 'ns2_sfx' : 'ns2_mus'
    const save = (key: string, value: boolean) => {
      const v = value ? '1' : '0'
      this.writeMirror(key, v)
      this.persist(key, v)
    }
    // 단일 스위치에서 전환할 때만 반대편의 이전 선택을 분리한다. 임시 음소거는 저장하지 않는다.
    const legacy = this.readSaved('ns2_snd')
    if (this.readable.has(other) && this.readSaved(other) == null && this.readable.has('ns2_snd')) {
      save(other, legacy !== '0')
    }
    save(target, on)
    if (this.readable.has('ns2_snd')) save('ns2_snd', this.soundOn)
    this.applySound()
    this.repaintSound?.()
  }
  private applySound() { if (!this.game) return; const au = this.game.AU; au.musOff = !this.musicOn; au.sfxOff = !this.sfxOn; au.sysMuted = !this.soundOn }

  /** 오디오 홀드(백그라운드·광고·종료 모달) — 하나라도 있으면 AudioContext 를 즉시 suspend. */
  private hold(r: string) { this.holds.add(r); this.applyAudio() }
  private release(r: string) { this.holds.delete(r); this.applyAudio() }
  // 터치로 요청한 재생이 화면 이탈이나 광고 시작보다 늦게 끝날 수 있다.
  private readonly stopLatePlayback = () => {
    const ac = this.game?.AU.ac
    if (!ac || !this.holds.size || ac.state !== 'running') return
    void ac.suspend().then(() => {
      // 반대로 정지 요청이 복귀보다 늦게 끝난 경우다.
      if (!this.holds.size && this.game?.AU.ac === ac && ac.state === 'suspended') return ac.resume()
    }).catch(() => {})
  }
  private applyAudio() {
    const au = this.game?.AU
    if (!au) return
    const held = this.holds.size > 0
    au.muted = held
    const ac = au.ac
    if (!ac) return
    try {
      if (held) {
        ac.addEventListener('statechange', this.stopLatePlayback)
        this.stopLatePlayback()
      } else {
        ac.removeEventListener('statechange', this.stopLatePlayback)
        if (ac.state !== 'running') void ac.resume().catch(() => {}) // iOS interrupted 포함
      }
    } catch { /* no-op */ }
  }
  /** 진단 줄용. 게임 소리의 마지막 단계에서 잰 순간 크기. */
  private probe: AnalyserNode | null = null
  soundPeak(): number {
    const au = this.game?.AU as (GameHooks['AU'] & { comp?: AudioNode }) | undefined
    if (!au?.ac || !au.comp) return 0
    if (!this.probe) { this.probe = au.ac.createAnalyser(); this.probe.fftSize = 2048; au.comp.connect(this.probe) }
    const wave = new Float32Array(this.probe.fftSize)
    this.probe.getFloatTimeDomainData(wave)
    return wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  }
  audioState() { return { holds: [...this.holds], ctx: this.game?.AU.ac?.state ?? 'none', muted: this.game?.AU.muted, sysMuted: this.game?.AU.sysMuted } }

  // ── 생명주기 ─────────────────────────────────────────────────────────────────────────
  private onBackground() {
    if (this.game && this.game.state() === 'play') this.game.pause() // 돌아왔을 때 갑자기 맞지 않게 일시정지
    this.hold('bg')
    this.adNotice?.abort()
  }
  private pageAway = false
  private orientation: 'portrait' | 'landscape' = 'landscape'
  private async orient(type: 'portrait' | 'landscape') {
    this.orientation = type
    try {
      if (!this.sdk.Screen.setOrientation.isSupported()) return
      await withTimeout(this.sdk.Screen.setOrientation({ type }), this.stepMs)
    } catch { console.warn('[toss] 화면 방향 전환 실패') }
  }

  private onForeground() {
    if (this.pageAway) return
    if (this.orientation === 'portrait') void this.orient('landscape')
    this.release('bg')
  }

  private onBack() {
    if (this.adShowing || this.exiting) return
    if (this.exitModal?.open) { this.exitModal.close(); return }
    // 항로·기체·순위 화면에서는 앱을 끄지 않고 앞 화면으로 돌아간다.
    const prev = { route: 'rBack', hangar: 'hBack', lb: 'lbBack' }[this.game?.state() ?? '']
    if (prev) { document.getElementById(prev)?.click(); return }
    if (this.game && this.game.state() === 'play') this.game.pause()
    this.hold('exit')
    this.adNotice?.abort()
    this.exitModal = showExitConfirm(
      () => this.saveStatus(), () => this.retrySave(),
      () => { void this.exitApp() },
      () => { this.exitModal = null; this.release('exit') }, // 계속하기 → 일시정지 화면에서 이어서
    )
  }
  private async exitApp() {
    this.exiting = true
    await this.flushAll()
    try { await this.sdk.Screen.close() } catch (e) {
      console.warn('[toss] Screen.close 실패', e)
      this.exiting = false; this.exitModal = null; this.release('exit')
      showToast('지금은 종료할 수 없어요. 상단의 X 버튼으로 닫아 주세요')
    }
  }

  // ── 레이아웃 ─────────────────────────────────────────────────────────────────────────
  private readInsets(): Insets {
    try { const i = this.sdk.SafeArea.get(); if (i && typeof i.top === 'number') return i } catch (e) { console.warn('[toss] SafeArea.get 실패 — 0 인셋', e) }
    return { top: 0, bottom: 0, left: 0, right: 0 }
  }
  private applyInsets(i: Insets) {
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0)
    this.insets = { top: n(i?.top), bottom: n(i?.bottom), left: n(i?.left), right: n(i?.right) }
    const s = document.documentElement.style
    s.setProperty('--sa-t', this.insets.top + 'px')
    s.setProperty('--sa-b', this.insets.bottom + 'px')
    s.setProperty('--sa-l', this.insets.left + 'px')
    s.setProperty('--sa-r', this.insets.right + 'px')
    s.setProperty('--nav', NAV_RESERVE_PX + 'px')
  }

  // ── 광고 ─────────────────────────────────────────────────────────────────────────────
  private adsSupported(): boolean {
    try { return !!this.sdk.loadFullScreenAd.isSupported() && !!this.sdk.showFullScreenAd.isSupported() } catch { return false }
  }

  /** 광고가 제한되면 광고 단추만 거둔다. 다시 출격·결과·강화 선택은 그대로 쓴다. */
  private hideAdButtons(): void { document.documentElement.classList.toggle('no-reward-ads', this.ads.rewarded.state === 'blocked') }

  private showAd(slot: AdSlot, done: (rewarded: boolean, skipped: boolean) => void): void {
    let finished = false, rewarded = false, displayed = false
    let unsub: (() => void) | null = null
    let watchdog: ReturnType<typeof setTimeout> | null = null
    const arm = (ms: number) => { if (watchdog) clearTimeout(watchdog); watchdog = setTimeout(finish, ms) }
    const finish = (dismissed = false) => {
      if (finished) return
      finished = true
      if (watchdog) clearTimeout(watchdog)
      try { unsub?.() } catch { /* no-op */ }
      this.adShowing = false
      this.release('ad')
      slot.consumeAndReload()
      done(rewarded, dismissed && displayed && !rewarded)
      // 결과창에서 이탈하면 그때는 멈출 전투가 없다. 광고 종료로 부활·재시작한 뒤 다시 확인한다.
      if (this.holds.has('bg') && this.game?.state() === 'play') this.game.pause()
    }
    this.adShowing = true
    if (this.game && this.game.state() === 'play') this.game.pause()
    this.hold('ad')
    arm(10_000) // 표시 신호가 10초 안에 없으면 포기 — 게임 재개 우선
    try {
      const u = this.sdk.showFullScreenAd({
        options: { adGroupId: slot.adGroupId },
        onEvent: e => {
          if (finished) return
          switch (e.type) {
            case 'show': case 'impression':
              if (!displayed) { displayed = true; arm(180_000) }
              break
            case 'userEarnedReward': rewarded = true; break // 보상은 이 이벤트로만
            case 'dismissed': finish(true); break
            case 'failedToShow': finish(); break
            default: break
          }
        },
        onError: err => { console.warn('[toss] 광고 표시 실패', err); slot.block(err); finish() },
      })
      if (typeof u === 'function') { if (finished) { try { u() } catch { /* no-op */ } } else unsub = u }
    } catch (e) { console.warn('[toss] showFullScreenAd 호출 실패', e); slot.block(e); finish() }
  }

  /** 판과 판 사이(다시 시작) — 사전 고지 → 전면형. 쿨다운·미로드면 광고 없이 바로 진행. */
  midgame(then: () => void): void {
    const slot = this.ads.interstitial, now = this.now()
    if (this.adShowing || now - this.lastInterstitialAt < (this.opts.cooldownMs ?? INTERSTITIAL_COOLDOWN_MS)) { then(); return }
    if (slot.state !== 'loaded') { slot.nudge(); then(); return } // 실시간 로딩 금지
    // 고지 중 화면을 떠나면 복귀 시점과 관계없이 해당 광고는 건너뛴다.
    const notice = this.adNotice = new AbortController()
    void showAdNotice(this.opts.noticeMs ?? AD_NOTICE_MS, notice.signal).then(() => {
      this.adNotice = null
      if (notice.signal.aborted || this.holds.size || this.exiting) {
        then()
        if (this.game?.state() === 'play') this.game.pause()
        return
      }
      this.lastInterstitialAt = this.now()
      this.showAd(slot, () => then())
    })
  }

  /** 보상형(부활 · 샐비지 ×2 · 보너스 강화) — userEarnedReward 를 받았을 때만 onReward. */
  rewarded(onReward: () => void, onNope: () => void): void {
    const slot = this.ads.rewarded
    if (this.adShowing) { onNope(); return }
    if (slot.state !== 'loaded') {
      showToast(!this.adsSupported() ? '이 환경에서는 광고를 볼 수 없어요' : slot.state === 'blocked' ? '지금은 광고를 볼 수 없어요' : '광고를 준비하고 있어요. 잠시 후 다시 눌러 주세요')
      slot.nudge(); onNope(); return
    }
    this.showAd(slot, (ok, skipped) => {
      if (ok) { try { onReward() } catch (e) { console.warn('[toss] 보상 지급 예외', e) } }
      else {
        showToast(skipped ? '광고를 끝까지 보면 보상을 받을 수 있어요' : '광고를 재생하지 못했어요. 잠시 후 다시 시도해 주세요')
        onNope()
      }
    })
  }

  // ── 게임센터 리더보드 · 햅틱 ─────────────────────────────────────────────────────────
  submitScore(score: number): void {
    const s = Math.floor(score)
    if (!Number.isFinite(s) || s <= 0) return
    try {
      if (!this.sdk.Game.setLeaderboardScore.isSupported()) return
      void this.sdk.Game.setLeaderboardScore({ score: String(s) })
        .then(r => { if (r && r.statusCode !== 'SUCCESS') console.warn('[toss] 점수 제출 응답', r.statusCode) })
        .catch(e => console.warn('[toss] 점수 제출 실패', e))
    } catch (e) { console.warn('[toss] 점수 제출 호출 실패', e) }
  }
  openLeaderboard(): void {
    const fail = (e: unknown) => { console.warn('[toss] 리더보드 열기 실패', e); showToast('지금은 랭킹을 열 수 없어요. 잠시 후 다시 시도해 주세요') }
    try {
      if (!this.sdk.Game.openLeaderboard.isSupported()) { showToast('토스 앱을 업데이트하면 랭킹을 볼 수 있어요'); return }
      void this.sdk.Game.openLeaderboard().catch(fail)
    } catch (e) { fail(e) }
  }
  haptic(ms: number): void {
    const now = this.now()
    if (now - this.hapticAt < 120) return // 연타 스로틀
    this.hapticAt = now
    const type = ms >= 60 ? 'basicMedium' : ms >= 30 ? 'tickMedium' : 'tickWeak'
    try { void this.sdk.Device.triggerHaptic({ type }).catch(() => {}) } catch { /* 미지원 */ }
  }

  gameState() { return this.game?.state() ?? 'none' }
  debugState() {
    return {
      userKey: this.userKey, storageOk: this.storageOk, insets: { ...this.insets },
      ads: { interstitial: this.ads.interstitial.state, rewarded: this.ads.rewarded.state },
      adShowing: this.adShowing, exitModalOpen: !!this.exitModal?.open, sound: this.soundOn, music: this.musicOn, sfx: this.sfxOn, audio: this.audioState(),
    }
  }
}
