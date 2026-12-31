import * as ait from '@apps-in-toss/web-framework'
import { TossPlatform, type TossSdk } from './platform'
import { tr, installDomTranslation } from './i18n/translate'
import './fonts'
import { installMeshopt } from './meshopt'

/**
 * 앱인토스 부트 — 게임 스크립트는 __NS_DEFER 로 멈춰 있다. 번역 설치 → 플랫폼 init(safe area · 유저 키 ·
 * Storage 하이드레이션 · 가로 고정 · 뒤로가기 · 광고 프리로드, 단계별 2.5초 상한) → window.__NS_PF 주입 → __NS_GO().
 *
 * 시험 주입점: Playwright 가 addInitScript 로 `window.__TOSS_SDK__`(this-엄격 mock)를 넣으면 실제 SDK 대신 쓴다.
 * 토스 웹뷰에는 외부 스크립트 주입 수단이 없으므로 운영 영향은 없다(주입 없으면 항상 실제 SDK).
 */
declare global {
  interface Window { __TOSS_SDK__?: TossSdk; __NS_PF?: TossPlatform; __NS_GO?: () => void; __toss?: unknown; __bootT?: number; __nsDiag?: (m: string) => void; __nsDiagLive?: (m: string, hide: boolean) => void }
}

async function boot() {
  const t0 = performance.now()
  window.__nsDiag?.('boot')
  installDomTranslation()
  installMeshopt()
  const sdk: TossSdk = window.__TOSS_SDK__ ?? ait
  const pf = new TossPlatform(sdk, tr)
  try { await pf.init(); window.__nsDiag?.('init ok') } catch (e) { window.__nsDiag?.('init 실패 ' + String((e as Error)?.message ?? e)); console.warn('[toss] init 실패 — 폴백 진행', e) }
  window.__NS_PF = pf
  window.__toss = { state: () => pf.debugState(), platform: pf }
  if (typeof window.__NS_GO === 'function') {
    window.__nsDiag?.('GO'); window.__NS_GO()
    if (window.__nsDiag) { // 진단 띠가 있는 테스트 번들에서만 컨텍스트 상태를 읽는다(운영 번들은 게임 밖에서 getContext 를 부르지 않는다)
      const c = document.getElementById('c') as HTMLCanvasElement | null
      const g = (c?.getContext('webgl2') ?? c?.getContext('webgl')) as WebGLRenderingContext | null
      window.__nsDiag('GO done gl=' + (g ? (g.isContextLost() ? 'lost' : 'ok') : 'none'))
      window.__nsDiag(pf.bootLog.join(' · '))
      // 시작 화면과 일시정지에서만 보인다. 최대는 앱을 켠 뒤 게임이 낸 가장 큰 소리다.
      let peak = 0
      setInterval(() => {
        const s = pf.debugState(), a = s.audio, quiet = !['start', 'pause'].includes(pf.gameState())
        peak = Math.max(peak, pf.soundPeak())
        window.__nsDiagLive?.(`소리 음악${s.music ? '켬' : '끔'} 효과${s.sfx ? '켬' : '끔'} 장치 ${a.ctx} 멈춤 ${a.holds.join() || '없음'} 최대 ${peak.toFixed(2)}`, quiet)
      }, 250)
    }
  }
  else console.error('[toss] 게임 부트 훅(__NS_GO)이 없다 — slice/index.html 의 NS_BOOT 마커 확인')
  window.__bootT = Math.round(performance.now() - t0)
}
void boot()
