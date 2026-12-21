// 운영 광고를 호출하지 않고, 시험판과 제출 후보의 음악·복귀 경로를 파일에서 비교한다.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {sha, verifyAit} from './verify-ait.mjs'

function read(channel) {
  const load = ext => readFileSync(new URL('../out/nova-surge.'+channel+'.'+ext, import.meta.url))
  const bytes = load('ait')
  const files = verifyAit(bytes, JSON.parse(load('json')), channel)
  const paths = Object.keys(files).filter(path => path.endsWith('.js'))
  assert.equal(paths.length, 1, '엔트리 구성이 변경되어 재검토 필요')
  const js = paths[0], text = path => Buffer.from(files[path]).toString()
  const entry = js.slice('sources/'.length)
  let html = text('sources/index.html')
  assert(html.includes('src="./'+entry+'"'), 'HTML과 플랫폼 모듈 연결 오류')
  html = html.replace('src="./'+entry+'"', 'src="./ENTRY"')
  if (channel === 'test') {
    // 시험 전용 진단 코드는 vite.config.ts에 선언한 내용과 일치할 때만 제외한다.
    const config = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')
    const configFile = ts.createSourceFile('vite.config.ts', config, ts.ScriptTarget.Latest)
    const snippet = configFile.statements.filter(ts.isVariableStatement)
      .flatMap(stmt => [...stmt.declarationList.declarations])
      .find(d => ts.isIdentifier(d.name) && d.name.text === 'DIAG_SNIPPET')?.initializer
    assert(snippet && ts.isNoSubstitutionTemplateLiteral(snippet), '진단 코드 누락')
    const diag = '\n  <script>'+snippet.text+'</script>\n'
    assert(html.includes(diag), '시험 진단 코드 변경')
    html = html.replace(diag, '')
  }
  const source = ts.createSourceFile(js, text(js), ts.ScriptTarget.Latest, true)
  const methods = new Map()
  function visit(node) {
    if (ts.isClassLike(node) && node.members.some(m => m.name?.getText() === 'readSoundPref')) {
      assert(!methods.size, '음량 처리 객체 중복')
      for (const member of node.members) {
        if (ts.isMethodDeclaration(member)) methods.set(member.name.getText(), member.getText())
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  console.log(channel, sha(bytes).slice(0, 12))
  return {html, methods}
}

const test = read('test'), release = read('release')
assert(test.html === release.html, '두 채널의 게임 본문이 다름')
const selected = ['readSoundPref','setSound','applySound','applyAudio','hold','release',
  'onBackground','onForeground','readSaved','writeMirror','journalKey','readPending','journal','retrySave']
for (const name of selected) {
  assert(test.methods.has(name) && test.methods.get(name) === release.methods.get(name),
    name+' 차이 발생. 압축 이름 변경과 동작 변경을 구분해 확인할 것')
}
console.log('게임 본문과 플랫폼 함수', selected.length, '개 일치')
