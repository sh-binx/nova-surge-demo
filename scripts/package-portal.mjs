// 포털 제출 묶음을 만든다: dist/portal/ 과 dist/nova-ace-submission.zip
// 공개 주소에서만 쓰는 것(링크 미리보기 메타, 이용 집계, 순위표 주소)은 빼고, 기체 모형은 앱판과 같은 압축본을 넣는다.
// 사용: node scripts/package-portal.mjs   (먼저 toss 에서 node scripts/prepare.mjs 를 한 번 돌려 압축본을 만들어 둔다)
import {createHash} from 'node:crypto'
import {cpSync,copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('..',import.meta.url)),slice=join(root,'slice'),toss=join(root,'toss')
const out=join(root,'dist'),stage=join(out,'portal'),zip=join(out,'nova-ace-submission.zip')
rmSync(stage,{recursive:true,force:true});rmSync(zip,{force:true});mkdirSync(stage,{recursive:true})

let html=readFileSync(join(slice,'index.html'),'utf8')
const cut=(re,n,what)=>{const found=(html.match(re)||[]).length;if(found!==n)throw Error(`${what}: ${found}곳(기대 ${n})`);html=html.replace(re,'')}
cut(/^\/\/@pages\{\n[\s\S]*?^\/\/@pages\}\n/gm,4,'공개 주소 전용 코드')
cut(/<meta (?:property="og:|name="twitter:)[^>]*>\n?/g,13,'링크 미리보기 메타')
// 압축한 모형을 푸는 코드(meshoptimizer, MIT)를 로더에 미리 물린다
const decoder=readFileSync(join(toss,'node_modules/meshoptimizer/meshopt_decoder.cjs'),'utf8')
const game='<script>\n(function NS_BOOT(){'
if(html.split(game).length!==2)throw Error('게임 시작 위치를 찾지 못함')
html=html.replace(game,()=>`<script>${decoder}\n;{const L=THREE.GLTFLoader,W=function(m){const l=new L(m);l.setMeshoptDecoder(MeshoptDecoder);return l};W.prototype=L.prototype;THREE.GLTFLoader=W}</script>\n${game}`)
const license=readFileSync(join(toss,'node_modules/meshoptimizer/LICENSE.md'),'utf8').trim()
html=html.replace('</script>\n<title>',()=>`\n\nmeshoptimizer\n${license}\n</script>\n<title>`)
for(const bad of ['undefined-labs','sh-binx','supabase.co','play-stats','og.png','undefined studio'])if(html.includes(bad))throw Error(`묶음에 '${bad}' 가 남았다`)
writeFileSync(join(stage,'index.html'),html)

for(const f of ['polish.css','keyart.webp','sfx.mp3','bgm-title.mp3','bgm-combat.mp3','bgm-boss.mp3'])copyFileSync(join(slice,f),join(stage,f))
cpSync(join(slice,'fleet'),join(stage,'fleet'),{recursive:true})
const hash=f=>createHash('sha256').update(readFileSync(f)).digest('hex')
for(const [name,want] of Object.entries(JSON.parse(readFileSync(join(toss,'scripts/ships.json'))))){
 const packed=join(toss,'public',name)
 if(hash(join(slice,name))!==want.source||!existsSync(packed)||hash(packed)!==want.packed)throw Error(`${name}: 압축본이 원본과 맞지 않는다. toss 에서 prepare.mjs 를 다시 돌린다`)
 copyFileSync(packed,join(stage,name))
}
execFileSync('zip',['-q','-X','-r',zip,'.'],{cwd:stage})
const files=readdirSync(stage,{recursive:true}).filter(f=>statSync(join(stage,f)).isFile())
console.log(`${files.length}개 파일, 압축 ${(statSync(zip).size/1048576).toFixed(1)}MB, SHA-256 ${hash(zip)}`)
