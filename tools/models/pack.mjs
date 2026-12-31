// 구운 결과를 게임 자산으로 묶는다: node pack.mjs <구운 폴더> <slice 폴더>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const [src, slice] = process.argv.slice(2), out = slice + '/fleet'
const names = ['foes', 'warden', 'elite', 'monarch', 'hive', 'twin', 'minelayer', 'aegis', 'gatekeeper', 'dock']
mkdirSync(out, { recursive: true })
const head = {}, blobs = []; let at = 0
for (const n of names) {
  const m = JSON.parse(readFileSync(`${src}/${n}.json`)), b = readFileSync(`${src}/${n}.bin`)
  for (const p of Object.values(m.parts)) p.o += at
  head[n] = m; blobs.push(b); at += b.length
  execFileSync('magick', [`${src}/${n}.png`, '-quality', n === 'foes' ? '84' : '80', '-define', 'webp:method=6', `${out}/${n}.webp`])
}
let j = Buffer.from(JSON.stringify(head)); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)])
const len = Buffer.alloc(4); len.writeUInt32LE(j.length)
writeFileSync(`${out}/fleet.bin`, Buffer.concat([len, j, ...blobs]))
