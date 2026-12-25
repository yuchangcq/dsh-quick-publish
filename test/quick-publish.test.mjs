import test from 'node:test'
import assert from 'node:assert/strict'
import { check, catalog, sha256 } from '../scripts/quick-publish.mjs'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { apply, inject } from '../index.js'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const meta = {name:'dsh-demo',version:'1.0.0',license:'MIT',repository:'https://github.com/acme/dsh-demo',
  engines:{dsh:'^0.4.0-alpha.1'},exports:{'.':'./index.js','./client':'./client.js','./icon':'./icon.svg'},
  dsh:{bundle:{patch:'./cordis.patch.yml'},client:{platform:'web'}}}
const base = {'README.md':'Install with `dsh plugin --profile web add dsh-demo`.','LICENSE':'MIT License'}
const plugin={...base,'package.json':JSON.stringify(meta),'cordis.patch.yml':'- insert:\n    - id: dsh-demo\n      name: dsh-demo\n',
  'index.js':'throw Error(42)','client.js':'// packaged','icon.svg':'<svg/>'}
function fixture(t, files) {
  const tmp=mkdtempSync(join(tmpdir(),'dsh-qpub-'))
  const project=join(tmp,'sample-skill')
  t.after(()=>{assert.equal(dirname(tmp),resolve(tmpdir()));rmSync(tmp,{recursive:true,force:true})})
  for (const [path,value] of Object.entries(files)) {
    const file=join(project,path); mkdirSync(dirname(file),{recursive:true}); writeFileSync(file,value)
  }
  return project
}
test('plugin check is advisory and never executes source or lifecycle scripts',t=>{
  const root=fixture(t,{...plugin,'package.json':JSON.stringify({...meta,scripts:{install:'exit 42'}})})
  const before=readdirSync(root), out=check(root)
  assert.equal(out.result,'REVIEW');assert.equal(out.kind,'plugin');assert.equal(out.authorized,false)
  assert.ok(out.mustReview.some(x=>x.code==='review-lifecycle-scripts'));assert.deepEqual(readdirSync(root),before)
})
test('stop on local package, missing client or escaping patch',t=>{
  const root=fixture(t,{...plugin,'package.json':JSON.stringify({...meta,private:true,dsh:{client:{},bundle:{patch:'../outside'}}})})
  const out=check(root);assert.equal(out.result,'STOP')
  assert.ok(out.risks.some(x=>x.code==='local-or-private-package'));assert.ok(out.risks.some(x=>x.code==='invalid-bundle-patch'))
  writeFileSync(join(root,'package.json'),JSON.stringify({...meta,dsh:{client:{}}}))
  assert.ok(check(root).risks.some(x=>x.code==='missing-dsh-bundle-patch'))
})
test('missing or unexpected files in npm pack data block submission',t=>{
  const root=fixture(t,plugin), list=join(root,'..','pack.json')
  const save=files=>writeFileSync(list,JSON.stringify([{name:meta.name,version:meta.version,files:files.map(path=>({path}))}]))
  save(Object.keys(plugin));assert.equal(check(root,'plugin',list).result,'REVIEW')
  save([...Object.keys(plugin).filter(p=>p!=='client.js'),'secrets/key'])
  const out=check(root,'plugin',list);assert.equal(out.result,'STOP')
  assert.ok(out.risks.some(x=>x.code==='missing-in-pack'));assert.ok(out.risks.some(x=>x.code==='unreviewed-pack-file'))
})
test('standalone skill is not a DSH market bundle, invalid headers stop',t=>{
  const root=fixture(t,{...base,'SKILL.md':'---\nname: sample-skill\ndescription: Demo skill\n---\nDo a local check.'})
  const out=check(root);assert.equal(out.kind,'skill');assert.equal(out.dshBundle,false);assert.equal(out.result,'REVIEW')
  writeFileSync(join(root,'SKILL.md'),'---\nname: sample-skill\n---\nbody')
  assert.equal(check(root).result,'STOP')
})
test('standalone MCP vs connector bundle use distinct distribution routes',t=>{
  const root=fixture(t,{...base,'server.json':JSON.stringify({name:'io.example/demo',version:'1.0.0'})})
  const out=check(root);assert.equal(out.kind,'mcp');assert.equal(out.dshBundle,false);assert.equal(out.result,'REVIEW')
  const config=fixture(t,{...plugin,'cordis.patch.yml':'- insert:\n    - name: @deepseek-ai/dsh-mcp-client'})
  const mcp=check(config);assert.equal(mcp.kind,'mcp');assert.equal(mcp.dshBundle,true)
})
test('refuse sensitive files and never return the matched literal',t=>{
  const demo='npm_'+'x'.repeat(34)
  const root=fixture(t,{...plugin,'.env':'test','src/example.js':demo,'extra.json':JSON.stringify({url:'https://' + ['example','internal'].join('.') + '/api'})})
  const out=check(root);assert.equal(out.result,'STOP');assert.ok(!JSON.stringify(out).includes(demo))
  for (const risk of ['credential','sensitive-file','private-location']) assert.ok(out.risks.some(x=>x.code===risk))
})
test('links pointing outside scope are not followed',t=>{
  const root=fixture(t,plugin)
  symlinkSync(dirname(root),join(root,'other'),process.platform==='win32'?'junction':'dir')
  assert.equal(check(root).result,'STOP'); assert.ok(existsSync(join(root,'index.js')))
})
const born=Date.parse('2026-12-23T09:33:37Z')
const info={repo:'Demo/dsh-demo',createdAt:new Date(born).toISOString(),category:'workflow',en:'Plans tasks: monthly.',zh:'按月安排任务。',
  public:true,dshBundle:true,tested:true,hasTopic:true,rulesReviewed:true,status:{awesome:'absent',store1024:'absent',dshso:'absent'}}
test('unknown, queued, merged and open statuses never produce an additional entry',()=>{
  for (const state of [undefined,'failed','unknown','queued','listed','open','merged']) {
    const out=catalog({...info,status:{awesome:state,store1024:state,dshso:state}},born+86400000)
    for(const row of [out.awesome,out.store1024,out.dshso]) {
      assert.ok(['SKIP_EXISTING','CHECK_FIRST'].includes(row.action));assert.equal(row.body,undefined)
    }
  }
})
test('24h boundary only affects awesome, draft metadata is accurate',()=>{
  const early=catalog(info,born+86400000-1)
  assert.equal(early.awesome.action,'WAIT_24H');assert.equal(early.awesome.earliestUTC,'2026-12-24T09:33:37.000Z')
  assert.equal(early.awesome.body,undefined);assert.equal(early.store1024.action,'DRAFT_ONLY')
  const out=catalog(info,born+86400000)
  assert.equal(out.authorized,false);assert.equal(out.awesome.action,'DRAFT_ONLY')
  assert.equal(out.awesome.path,'data/plugins/Demo__dsh-demo.yml');assert.ok(out.awesome.body.includes(JSON.stringify(info.en)))
  assert.equal(out.store1024.path,'catalog/plugins/demo--dsh-demo.json')
  const entry=JSON.parse(out.store1024.body)
  assert.equal(entry.id,info.repo);assert.equal(entry.added,'2026-12-24');assert.equal(entry.description.zh,info.zh)
  assert.equal(out.dshso.repository,entry.repository)
})
test('catalog blocks an unreviewed target, non-bundle, URL substitution and invalid date',()=>{
  for(const field of ['public','dshBundle','hasTopic','tested','rulesReviewed']) assert.throws(()=>catalog({...info,[field]:false}))
  for (const bad of [{repo:'../b'},{createdAt:'2026-02-31T00:00:00Z'},{tagAsset:'https://example.com/a.tgz'},{en:'One.\nTwo.'}]) assert.throws(()=>catalog({...info,...bad}))
})
test('archives can be compared without loading their contents as code',t=>{
  const root=fixture(t,{'one.tgz':'sample','copy.tgz':'sample','other.tgz':'different'})
  assert.equal(sha256(join(root,'one.tgz')),sha256(join(root,'copy.tgz')))
  assert.notEqual(sha256(join(root,'one.tgz')),sha256(join(root,'other.tgz')))
})
test('media must be reviewed even if it is in the package',t=>{
  const root=fixture(t,{...plugin,'cover.png':Buffer.of(0,1,2)})
  const out=check(root);assert.equal(out.authorized,false);assert.ok(out.mustReview.some(v=>v.code==='review-media'))
})
test('detection reports do not echo suspicious file names',t=>{
  const literal='npm_'+'d'.repeat(33)
  const root=fixture(t,{...plugin,[literal+'.js']:'// sample'})
  const out=check(root);assert.equal(out.result,'STOP');assert.ok(!JSON.stringify(out).includes(literal))
})
test('host contributes exactly one accessible skill and a narrow opt-in reminder',()=>{
  const skills=[], prompts=[]
  apply({skills:{register:row=>skills.push(row)},systemPrompt:{section:row=>prompts.push(row)}})
  assert.deepEqual(inject,['skills','systemPrompt']);assert.equal(skills.length,1);assert.equal(prompts.length,1)
  const [s]=skills,[p]=prompts
  assert.equal(s.name,'dsh-quick-publish');assert.equal(s.invocation.userInvocable,true);assert.equal(s.invocation.modelInvocable,true)
  assert.ok(existsSync(s.path));assert.ok(s.content.includes('不连接账号'));assert.ok(s.content.includes('只批准 GitHub'))
  assert.equal(p.complete,undefined);assert.equal(p.interpolate,false);assert.ok(p.text.includes('未明确同意对象与渠道不得上传或投稿'));assert.ok(p.text.includes('已拒绝'))
  for (const f of ['references/artifacts.md','references/publish.md','references/markets.md','references/catalog.example.json','scripts/quick-publish.mjs']) assert.ok(existsSync(join(s.resourceBase.path,f)))
  for (const locale of ['en','zh']) assert.ok(JSON.parse(readFileSync(join(s.resourceBase.path,'locale/'+locale+'.json'),'utf8')).meta.title)
})
test('manifest targets the verified DSH baseline without changing its bundle entry points',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'))
  assert.equal(manifest.engines.dsh,'^0.4.0-alpha.1')
  assert.equal(manifest.type,'module');assert.equal(manifest.dsh.bundle.patch,'./cordis.patch.yml')
  assert.equal(manifest.exports['.'],'./index.js');assert.equal(manifest.exports['./icon'],'./icon.svg')
  assert.equal(manifest.exports['./locale/*.json'],'./locale/*.json')
  for(const f of ['index.js','cordis.patch.yml','SKILL.md','icon.svg','README.md','locale/en.json','locale/zh.json']) assert.ok(existsSync(new URL('../'+f,import.meta.url)),f)
})
test('CLI exit codes distinguish review from stop and never imply permission',t=>{
  const cli=fileURLToPath(new URL('../scripts/quick-publish.mjs',import.meta.url))
  const good=fixture(t,plugin)
  const reviewed=spawnSync(process.execPath,[cli,'check',good,'plugin'],{encoding:'utf8'})
  assert.equal(reviewed.status,3);assert.equal(JSON.parse(reviewed.stdout).authorized,false);assert.equal(JSON.parse(reviewed.stdout).totalMustReview>0,true)
  const bad=fixture(t,{...plugin,'.env':'private'})
  const blocked=spawnSync(process.execPath,[cli,'check',bad,'plugin'],{encoding:'utf8'})
  assert.equal(blocked.status,2);assert.equal(JSON.parse(blocked.stdout).result,'STOP')
})
