// dist는 다음 채널을 빌드하면 바뀐다. 실제 업로드할 AIT와 그 채널의 영수증을 대조한다.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'
import { TOSS_APP_NAME } from '../src/config.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url))
export const sha = buf => createHash('sha256').update(buf).digest('hex')
const bundle = channel => {
  assert(['test', 'release'].includes(channel), '검사할 채널은 test 또는 release')
  return 'out/' + TOSS_APP_NAME + '.' + channel
}

// 빌드와 영수증이 동시에 잘못되어도 실제로 연결된 첫 화면 그림과 한글 글꼴을 검사한다.
// 다른 채널의 dist나 다시 생성한 임시 파일을 읽지 않는다.
export function verifyStartAssets(data) {
  const text = path => Buffer.from(data(path)).toString('utf8')
  const links = text('index.html').match(/<link\b[^>]*>/gi) ?? []
  const sheets = links.filter(link => /\brel=["']stylesheet["']/i.test(link))
  const root = new URL('https://bundle.invalid/app/')
  const local = (path, base) => {
    assert(path, '화면 파일 경로 누락')
    const url = new URL(path, base)
    assert(url.href.startsWith(root.href), '패키지 밖의 화면 파일')
    return url.pathname.slice(root.pathname.length)
  }
  const expected = sha(read('../slice/keyart.webp'))
  const images = new Set(), fonts = new Set()
  for (const link of sheets) {
    const path = local(link.match(/\bhref=["']([^"']+)["']/i)?.[1], root)
    const css = text(path), base = new URL(path, root)
    const start = (css.match(/#start\s*\{[^}]*\}/g) ?? []).join('\n')
    for (const [, ref] of start.matchAll(/url\(\s*["']?([^"'()\s]*\bkeyart(?:-[\w-]+)?\.webp)["']?\s*\)/g)) {
      const image = local(ref, base)
      if (!images.has(image)) assert.equal(sha(data(image)), expected, '첫 화면 그림이 포털 원본과 다름')
      images.add(image)
    }
    for (const face of css.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
      const family = face.match(/font-family:\s*["']?(NSKRB?)\b/)?.[1]
      if (!family) continue
      const file = local(face.match(/url\(\s*["']?([^"'()\s]+)/)?.[1], base)
      const weight = family === 'NSKR' ? '800' : '900'
      assert(file.endsWith('.woff2') && file.split('/').pop().startsWith('nskr-' + weight + '-'), '한글 글꼴 연결 오류 ' + family)
      assert.equal(Buffer.from(data(file)).toString('ascii', 0, 4), 'wOF2', '한글 글꼴 형식 오류')
      fonts.add(family)
    }
  }
  assert(fonts.has('NSKR') && fonts.has('NSKRB'), '한글 글꼴 선언 누락')
  assert(images.size > 0, '첫 화면 그림 연결 누락')
}

export function verifyAit(bytes, receipt, channel) {
  assert.equal(receipt.ait.file, bundle(channel) + '.ait', '채널별 파일 경로 불일치')
  assert.equal(receipt.channel, channel, '영수증 채널 불일치')
  assert(bytes.length === receipt.ait.bytes && sha(bytes) === receipt.ait.sha256, 'AIT가 영수증과 다름')
  // AIT 앞뒤에는 ZIP에 속하지 않는 데이터가 있다. 헤더 길이는 빌드마다 달라질 수 있다.
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  assert(end >= 0 && end + 22 <= bytes.length, 'AIT에서 ZIP 끝을 찾을 수 없음')
  const start = end - bytes.readUInt32LE(end + 12) - bytes.readUInt32LE(end + 16)
  assert(start >= 0 && bytes.readUInt32LE(start) === 0x04034b50, 'AIT 내부 ZIP 위치 오류')
  const seen = new Set()
  const files = unzipSync(bytes.subarray(start, end + 22), { filter({ name }) {
    if (!name.startsWith('sources/') || name.endsWith('/')) return false
    assert(!seen.has(name), 'AIT 내부 파일 중복')
    seen.add(name)
    return true
  } })
  // stamp.mjs의 파일 경로 정렬 순서로 영수증을 재구성한다.
  const paths = Object.keys(files).sort()
  assert.equal(paths.length, receipt.dist.files, '빌드 파일 개수 불일치')
  const manifest = paths.map(name => name.replace(/^sources\//, 'dist/') + '\0' + sha(files[name]) + '\n')
  assert(sha(manifest.join('')) === receipt.dist.sha256, '빌드 내용 불일치')
  const data = name => {
    const content = files['sources/' + name]
    assert(content?.length, '번들에서 누락됨 ' + name)
    return content
  }
  for (const name of ['bgm-title.mp3', 'bgm-combat.mp3', 'bgm-boss.mp3', 'sfx.mp3']) {
    assert(sha(data(name)) === sha(read('../slice/' + name)), '원본과 다른 음원 ' + name)
  }
  verifyStartAssets(data)
  const ships = JSON.parse(read('scripts/ships.json'))
  for (const name of ['ship.glb', 'ship-B.glb', 'ship-C.glb', 'ship-D.glb', 'ship-E.glb', 'ship-F.glb', 'ship-wing.glb']) {
    assert.equal(sha(read('../slice/' + name)), ships[name].source, '기체 원본 변경 ' + name)
    assert.equal(sha(data(name)), ships[name].packed, '기체 변환본 불일치 ' + name)
  }
  const notice = bytes => Buffer.from(bytes).toString().match(/<script id="third-party-notices" type="text\/plain">([\s\S]+?)<\/script>/)?.[1].trim()
  const original = notice(read('../slice/index.html'))
  assert(original?.includes('Permission is hereby granted') && notice(data('index.html')) === original, 'Three.js 고지 누락 또는 변경')
  for (const [name, path] of [['Meshoptimizer-MIT.txt', 'meshoptimizer/LICENSE.md'], ['Pretendard-OFL.txt', 'pretendard/dist/LICENSE.txt']]) {
    assert(sha(data(name)) === sha(read('node_modules/' + path)), '고지 내용 불일치 ' + name)
  }
  console.log('[AIT]', channel, paths.length, '개 파일과 첫 화면 그림, 한글 글꼴 2개, 기체 6개와 호위기, 음원 4개, 고지 3개 확인')
  return files
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const channel = process.argv[2], base = bundle(channel)
  verifyAit(read(base + '.ait'), JSON.parse(read(base + '.json')), channel)
}
