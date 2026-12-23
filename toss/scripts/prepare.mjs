// 앱인토스 빌드 입력 생성 — ../slice/index.html(포털판, 단일 소스)을 읽어 toss/index.html 을 만든다.
//  1) 포털 전용 영역(<!--@portal{-->…<!--@portal}--> · //@portal{ … //@portal}) 제거 — CrazyGames SDK·Supabase·OG 메타
//  2) lang=ko · 제목 · 한글 폰트 폴백을 폰트 스택에 삽입(CSS·캔버스 공용 문자열)
//  3) 게임 부트 지연(__NS_DEFER) + 플랫폼 모듈(src/main.ts) 주입
//  4) 기체 GLB 6종과 호위기를 WebP 텍스처로 재압축해 public/ 에 배치(파일명 유지 — 게임 코드가 상대경로 'ship.glb' 로 읽는다)
//  5) 한국어 사전에 쓰인 글자만 남긴 Pretendard 서브셋(woff2) 생성
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, copyFileSync, cpSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import subsetFont from 'subset-font'
import woff2 from 'wawoff2'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SLICE = resolve(ROOT, '..', 'slice')
const log = (...a) => console.log('[prepare]', ...a)

// ── 1~3. HTML ────────────────────────────────────────────────────────────────────────
let html = readFileSync(join(SLICE, 'index.html'), 'utf8')

function strip(re, label, expect) {
  const n = (html.match(re) || []).length
  if (n !== expect) throw new Error(`${label}: 영역 ${n}개(기대 ${expect}) — slice/index.html 마커를 확인`)
  html = html.replace(re, '')
}
strip(/<!--@portal\{-->[\s\S]*?<!--@portal\}-->\n?/g, 'HTML 포털 영역', 3)
strip(/^\/\/@portal\{\n[\s\S]*?^\/\/@portal\}\n/gm, 'JS 포털 영역', 2)

function rep(from, to, label, min = 1) {
  const n = html.split(from).length - 1
  if (n < min) throw new Error(`${label}: 대상 없음`)
  html = html.split(from).join(to)
  return n
}
rep('<html lang="en">', '<html lang="ko">', 'lang')
rep('<title>Nova Surge 2.0</title>', '<title>노바 서지</title>', 'title')
// 한글 글리프: 각 스택에 NSKR(서브셋 Pretendard)을 끼운다. 워드마크(Arial Black)는 라틴 그대로, 한글만 NSKRB.
// 모노 스택은 NSKR 을 맨 앞에 — 한글이 섞인 문장에서 모노 공백(0.6em)이 벌어지지 않게. 숫자 폭은 tabular-nums(toss.css)로 고정.
const f1 = rep('ui-monospace,Menlo,monospace', 'NSKR,ui-monospace,Menlo,monospace', 'mono 스택')
const f2 = rep("'Arial Black',sans-serif", "'Arial Black',NSKRB,sans-serif", 'Arial Black 스택')
const f3 = rep("font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", "font-family:system-ui,-apple-system,'Segoe UI',Roboto,NSKR,sans-serif", 'body 스택')
log(`폰트 스택 치환: mono ${f1} · black ${f2} · body ${f3}`)

// 게임 스크립트 직전에 부트 지연 플래그, <head> 끝에 플랫폼 모듈·CSS
rep('<script>\n(function NS_BOOT(){', '<script>window.__NS_DEFER=1</script>\n<script>\n(function NS_BOOT(){', '게임 부트 마커')
rep('</head>', '<link rel="stylesheet" href="/src/toss.css">\n<script type="module" src="/src/main.ts"></script>\n</head>', 'head 끝')

// 남은 포털 흔적은 주석뿐이다(코드는 위 영역 제거로 사라짐) — 해당 줄 주석을 잘라낸다. 코드 안에서 발견되면 실패.
html = html.split('\n').map(line => {
  const m = line.match(/crazygames|supabase|poki/i)
  if (!m) return line
  const cut = Math.max(line.lastIndexOf(' // ', m.index), line.startsWith('//') ? 0 : -1)
  if (cut < 0) throw new Error(`주석이 아닌 곳에 포털 흔적: ${line.slice(0, 120)}`)
  return line.slice(0, cut)
}).join('\n')
for (const bad of ['crazygames', 'supabase', 'poki', 'sh-binx.github.io']) {
  if (html.toLowerCase().includes(bad)) throw new Error(`제거 후에도 '${bad}' 가 남았다`)
}
writeFileSync(join(ROOT, 'index.html'), html)
log('index.html', (html.length / 1024).toFixed(0) + 'KB')

// 공통 UI 자산도 빌드 입력에 포함한다. CSS는 Vite가 번들링하고 상대 키아트를 함께 해시 처리한다.
for (const name of ['polish.css', 'keyart.webp']) copyFileSync(join(SLICE, name), join(ROOT, name))

// ── 4. GLB(WebP 텍스처) ──────────────────────────────────────────────────────────────
// 메시는 UV 분할 정점 때문에 simplify 가 거의 줄지 않아(실측 146k→124k) 단순화 대신 텍스처 WebP(PNG 1.24MB→~70KB) +
// 메시 meshopt 압축(정점 품질 유지, 5.2MB→1.9MB)을 쓴다.
mkdirSync(join(ROOT, 'public'), { recursive: true })
copyFileSync(join(SLICE, 'sfx.mp3'), join(ROOT, 'public', 'sfx.mp3')) // 효과음 묶음
rmSync(join(ROOT, 'public', 'sfx.wav'), { force: true }) // 예전 묶음이 앱에 같이 실리지 않게 한다
cpSync(join(SLICE, 'fleet'), join(ROOT, 'public', 'fleet'), { recursive: true }) // 기체 모델·아이콘(게임 코드가 상대경로로 읽는다)
for (const n of ['title', 'combat', 'boss']) copyFileSync(join(SLICE, `bgm-${n}.mp3`), join(ROOT, 'public', `bgm-${n}.mp3`)) // 배경 음악 루프(게임 코드가 상대경로로 읽는다)
const gt = join(ROOT, 'node_modules', '.bin', 'gltf-transform')
const ships = JSON.parse(readFileSync(join(ROOT, 'scripts', 'ships.json')))
const fileHash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
for (const n of ['ship', 'ship-B', 'ship-C', 'ship-D', 'ship-E', 'ship-F', 'ship-wing']) {
  const src = join(SLICE, `${n}.glb`), out = join(ROOT, 'public', `${n}.glb`)
  const expected = ships[n + '.glb']
  if (fileHash(src) !== expected.source) throw Error('기체 원본 변경, 변환본과 함께 확인 필요 ' + n)
  if (existsSync(out) && fileHash(out) === expected.packed) continue
  const tmp = join(ROOT, 'public', `${n}.webp.tmp.glb`)
  execFileSync(gt, ['webp', src, tmp, '--quality', '88'], { stdio: 'ignore' })
  execFileSync(gt, ['meshopt', tmp, out, '--level', 'medium'], { stdio: 'ignore' }) // EXT_meshopt_compression — main.ts 가 디코더 연결
  rmSync(tmp)
  if (fileHash(out) !== expected.packed) throw Error('기체 변환 결과 불일치 ' + n)
  log(`${n}.glb ${(statSync(src).size / 1e6).toFixed(2)}MB → ${(statSync(out).size / 1e6).toFixed(2)}MB`)
}

// ── 5. 폰트 서브셋 ───────────────────────────────────────────────────────────────────
const ko = JSON.parse(readFileSync(join(ROOT, 'src', 'i18n', 'ko.json'), 'utf8'))
const extra = readFileSync(join(ROOT, 'src', 'ui.ts'), 'utf8') // 오버레이 한국어 문구
const chars = new Set()
const addText = t => { for (const c of t) chars.add(c) }
addText(JSON.stringify(ko)); addText(extra)
for (let c = 0x20; c < 0x7f; c++) chars.add(String.fromCharCode(c))
addText('◆▶◀▸✦⚠·—×←→✓⬢…−+%')
const text = [...chars].join('')
mkdirSync(join(ROOT, 'src', 'assets'), { recursive: true })
const PRET = join(ROOT, 'node_modules', 'pretendard', 'dist', 'web', 'static', 'woff2')
for (const [w, file] of [['800', 'Pretendard-ExtraBold.woff2'], ['900', 'Pretendard-Black.woff2']]) {
  // 원본의 저작권 정보는 유지하고 파생판의 이름만 바꾼 뒤 HarfBuzz로 다시 조립한다.
  const font = Buffer.from(await woff2.decompress(readFileSync(join(PRET, file))))
  const from = Buffer.from('Pretendard', 'utf16le').swap16()
  const to = Buffer.from('NovaHangul', 'utf16le').swap16()
  let renamed = 0
  for (let n = 0; n < font.readUInt16BE(4); n++) {
    const entry = 12 + 16 * n
    if (font.toString('ascii', entry, entry + 4) !== 'name') continue
    const offset = font.readUInt32BE(entry + 8)
    const table = font.subarray(offset, offset + font.readUInt32BE(entry + 12))
    for (let i = 0; i < table.readUInt16BE(2); i++) {
      const record = 6 + 12 * i
      if (![1, 3, 4, 6, 16, 21].includes(table.readUInt16BE(record + 6))) continue
      const start = table.readUInt16BE(4) + table.readUInt16BE(record + 10)
      const field = table.subarray(start, start + table.readUInt16BE(record + 8))
      const pos = field.indexOf(from)
      if (pos !== -1) {
        to.copy(field, pos)
        renamed++
      }
    }
  }
  if (!renamed) throw Error('한글 서브셋 이름 확인 필요')
  const buf = await subsetFont(font, text, { targetFormat: 'woff2', preserveNameIds: [13, 14] })
  if (Buffer.from(await woff2.decompress(buf)).includes(from)) throw Error('서브셋에 원본 이름 잔존')
  writeFileSync(join(ROOT, 'src', 'assets', `nskr-${w}.woff2`), buf)
  log(`폰트 nskr-${w}.woff2 ${(buf.length / 1024).toFixed(1)}KB (${chars.size}자)`)
}
const lic = join(ROOT, 'node_modules', 'pretendard', 'dist', 'LICENSE.txt')
copyFileSync(lic, join(ROOT, 'public', 'Pretendard-OFL.txt')) // OFL: 폰트와 함께 라이선스 배포
copyFileSync(join(ROOT, 'node_modules', 'meshoptimizer', 'LICENSE.md'), join(ROOT, 'public', 'Meshoptimizer-MIT.txt'))
