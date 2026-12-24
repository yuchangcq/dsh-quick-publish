// Local-only checks. Never load the target package, run its scripts or send files.
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { resolve, join, relative, isAbsolute, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const ignore = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.cache', '.pytest_cache', 'coverage'])
const privateFile = /^(?:\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|_netrc|id_(?:rsa|ecdsa|ed25519).*|credentials?\.json|secrets?\.(?:json|ya?ml)|.*\.(?:key|pem|pfx|p12|kdbx|log|sqlite3?|db))$/i
const image = /\.(?:jpg|jpeg|png|webp|gif|ico|woff2?)$/i
const compressed = /\.(?:zip|tgz|tar|gz|7z|rar)$/i
const riskPatterns = [
  ['credential', /(?:gh[pousr]_|github_pat_|npm_|sk-(?:proj-)?)[\w-]{20,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
  ['embedded-auth', /https?:\/\/[^\s/]+:[^\s/]+@|(?:^|[?&])(?:access_token|token|api_key|signature)=[^\s&]{8,}/i],
  ['literal-secret', /(?:^|[\s{,"'])((?:api[-_]?key|token|authToken|password|client[-_]?secret|authorization))["']?\s*[:=]\s*["']?(?:Bearer\s+)?[a-zA-Z0-9+_.\/-]{8,}/im],
  ['private-location', /(?:[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]|\/(?:Users|home)\/[^\s/]+\/|file:\/\/|https?:\/\/(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|[^/\s]+\.(?:internal|corp|lan)(?:[:/]|$)))/i],
  ['personal-email', /[\w.+-]+@(?!example\.(?:com|org|net)\b|users\.noreply\.github\.com\b)[\w.-]+\.[a-z]{2,}/i],
]
const safePath = p => typeof p === 'string' && p.length > 0 && !/[\\:\x00-\x1f]/.test(p) && !isAbsolute(p) && !p.split('/').some(x => !x || x === '.' || x === '..')
const normalize = p => typeof p === 'string' ? p.replace(/^\.\//, '') : ''
function readJson(path) {
  const st = lstatSync(path)
  if (!st.isFile() || st.size > 4 * 1024 * 1024) throw Error('input-size-or-type')
  try { return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) } catch { throw Error('invalid-json') }
}
function collect(root, report) {
  const files = new Set(), texts = new Map()
  if (!lstatSync(root).isDirectory()) throw Error('root-must-be-directory-not-link')
  let total = 0, count = 0
  function visit(dir, depth) {
    if (depth > 20) throw Error('too-deep')
    for (const item of readdirSync(dir, {withFileTypes:true})) {
      if (++count > 4000) throw Error('too-many-files')
      const p = join(dir, item.name), rel = relative(root, p).replaceAll('\\','/')
      if (ignore.has(item.name)) { report.skipped.add(item.name); continue }
      if (riskPatterns.some(([,re])=>re.test(rel))) { report.block('sensitive-path',rel); continue }
      if (!safePath(rel) || item.isSymbolicLink()) { report.block('link-or-unsafe-path',rel); continue }
      if (privateFile.test(item.name) && !/^\.env\.(?:example|template|sample)$/i.test(item.name)) { report.block('sensitive-file',rel); continue }
      if (item.isDirectory()) { visit(p,depth+1); continue }
      if (!item.isFile()) { report.block('special-file',rel); continue }
      if (compressed.test(rel)) { report.note('exclude-archive',rel); continue }
      const size = lstatSync(p).size
      if (image.test(rel)) { report.note('review-media',rel); files.add(rel); continue }
      if (size > 4*1024*1024 || (total += size) > 32*1024*1024) { report.block('scan-size-limit',rel); continue }
      const data = readFileSync(p)
      if (data.includes(0) || !isUtf8Text(data)) { report.block('unreviewed-binary',rel); continue }
      const body = data.toString('utf8').replace(/^\uFEFF/, '')
      for (const [code, pattern] of riskPatterns) if (pattern.test(body)) report.block(code,rel)
      files.add(rel)
      if (['SKILL.md','package.json','server.json','README.md','LICENSE','LICENSE.md'].includes(rel) || /\.ya?ml$/i.test(rel)) texts.set(rel,body)
    }
  }
  visit(root,0)
  return {files,texts}
}
function isUtf8Text(data) { try { new TextDecoder('utf-8',{fatal:true}).decode(data); return true } catch { return false } }
function parse(text, name, block) {
  if (text === undefined) return {}
  try { const value = JSON.parse(text); if (value && typeof value==='object' && !Array.isArray(value)) return value } catch {}
  block('invalid-json',name); return {}
}
function targets(obj) {
  if (typeof obj === 'string') return [obj]
  return obj && typeof obj==='object' ? Object.values(obj).flatMap(targets) : []
}
export function check(root, kind='auto', packList) {
  const risks = [], review = [], skipped = new Set()
  const issue = list => (code, file='') => {
    const label = file && riskPatterns.some(([,re])=>re.test(file)) ? '[redacted]' : file
    list.push({code,...(label?{file:label}:{})})
  }
  const block=issue(risks), note=issue(review)
  const {files,texts}=collect(resolve(root),{block,note,skipped})
  const pkg = parse(texts.get('package.json'),'package.json',block)
  const manifest = parse(texts.get('server.json'),'server.json',block)
  const patch = normalize(pkg.dsh?.bundle?.patch)
  const isBundle = Boolean(patch)
  const isMcp = texts.has('server.json') || Boolean(pkg.dependencies?.['@modelcontextprotocol/sdk']) || Boolean(texts.get(patch)?.includes('dsh-mcp-client'))
  if (kind === 'auto') kind = isMcp ? 'mcp' : pkg.dsh ? 'plugin' : files.has('SKILL.md') ? 'skill' : 'unknown'
  if (!['plugin','skill','mcp'].includes(kind)) block('identify-target')
  if (kind === 'plugin' && !isBundle || pkg.dsh && !isBundle) block('missing-dsh-bundle-patch','package.json')
  const required = new Set()
  function requireFile(input,code='missing-entry') {
    const p=normalize(input)
    if (!safePath(p) || !files.has(p)) return block(code, safePath(p)?p:'')
    required.add(p)
  }
  if (!texts.get('README.md')?.trim()) block('readme-required')
  else if (isBundle && !/dsh plugin (?:--profile [^\s]+ )?add /.test(texts.get('README.md'))) note('add-install-command','README.md')
  if (!texts.get('LICENSE')?.trim() && !texts.get('LICENSE.md')?.trim()) block('license-review')
  if (kind === 'skill' || files.has('SKILL.md')) {
    requireFile('SKILL.md','skill-required')
    const front=/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(texts.get('SKILL.md')||'')
    if (!front || !/^name:\s*[a-z0-9]+(?:-[a-z0-9]+)*[ \t]*$/m.test(front[1]) || !/^description:[ \t]+\S/m.test(front[1]) || !front[2].trim()) block('skill-frontmatter','SKILL.md')
    note('verify-skill-discovery-and-resources')
  }
  if (kind === 'mcp') {
    if (!isMcp) note('confirm-mcp-transport')
    if (!isBundle && !files.has('package.json') && !files.has('server.json') && !files.has('pyproject.toml')) block('missing-mcp-project')
    if (texts.has('server.json') && (!manifest.name || !manifest.version)) block('mcp-manifest-incomplete','server.json')
    note('verify-tool-list-and-safe-smoke')
  }
  if (files.has('package.json') || isBundle) {
    requireFile('package.json')
    if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(pkg.name??'') || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(pkg.version??'')) block('bad-package-name-or-version')
    if (pkg.private || (typeof pkg.name === 'string' && pkg.name.startsWith('@local/'))) block('local-or-private-package')
    if (!pkg.repository || !pkg.license || pkg.license === 'UNLICENSED') block('missing-public-metadata')
    if (pkg.publishConfig?.registry && !/^https:\/\/registry\.npmjs\.org\/?$/.test(pkg.publishConfig.registry)) block('non-public-registry')
    if (['preinstall','install','postinstall','prepare','prepublishOnly','prepack','postpack','publish','postpublish'].some(k=>pkg.scripts?.[k])) note('review-lifecycle-scripts','package.json')
    if (!Array.isArray(pkg.files) || !pkg.files.length) note('prefer-file-allowlist','package.json')
    if (pkg.main) requireFile(pkg.main)
    for (const target of [...targets(pkg.bin), ...targets(pkg.exports)]) {
      if (target.includes('*')) { note('check-wildcard-exports','package.json'); continue }
      requireFile(target)
    }
    if (!packList) note('verify-actual-npm-pack-list')
  }
  if (isBundle) {
    requireFile(patch,'invalid-bundle-patch')
    if (!texts.get(patch)?.trim()) block('unreadable-or-empty-patch')
    if (!pkg.engines?.dsh) block('missing-dsh-range')
    if (pkg.dsh.client && !pkg.exports?.['./client']) block('missing-client-export')
    if (!pkg.icon && !pkg.exports?.['./icon']) note('review-icon')
    if (pkg.icon) requireFile(pkg.icon)
    for (const lang of ['zh','en']) if (files.has('locale/'+lang+'.json')) required.add('locale/'+lang+'.json'); else note('review-locales')
    note('verify-patch-rows-and-real-host')
  }
  if (packList) {
    const list = readJson(packList)
    if (!Array.isArray(list) || list.length!==1 || list[0]?.name!==pkg.name || list[0]?.version!==pkg.version || !Array.isArray(list[0]?.files)) block('pack-metadata-mismatch')
    else {
      const packed = new Set(list[0].files.map(f=>f?.path))
      for (const p of packed) if (!safePath(p) || !files.has(p)) block('unreviewed-pack-file',safePath(p)?p:'')
      for (const p of required) if (!packed.has(p)) block('missing-in-pack',p)
    }
  }
  for (const code of ['review-history-and-exclusions','review-license-and-ownership','review-external-links-and-privacy']) note(code)
  const optional=new Set(['add-install-command','prefer-file-allowlist','review-icon','review-locales'])
  const must=review.filter(row=>!optional.has(row.code)), tips=review.filter(row=>optional.has(row.code))
  return {kind, dshBundle:isBundle, scanned:files.size, skipped:[...skipped], result:risks.length?'STOP':'REVIEW',
    risks:risks.slice(0,60), totalRisks:risks.length, mustReview:must.slice(0,60), totalMustReview:must.length,
    suggestions:tips.slice(0,30), totalSuggestions:tips.length, authorized:false}
}

// Generate drafts only from a local checklist. A checklist is never permission to submit.
const need = (ok,code) => { if (!ok) throw Error(code) }
function instant(value) {
  need(typeof value==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value),'need-utc-timestamp')
  const n=Date.parse(value)
  need(Number.isFinite(n) && new Date(n).toISOString().slice(0,19)===value.slice(0,19),'invalid-time')
  return n
}
export function catalog(input, now=Date.now()) {
  const {repo, createdAt, category, en, zh, status, tagAsset} = input
  need(typeof repo==='string' && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(repo),'root-repository-required')
  need(input.public===true && input.dshBundle===true && input.tested===true && input.hasTopic===true && input.rulesReviewed===true,'check-public-bundle-tests-topic-and-rules')
  need(['workflow','tools','skill','ui','dev','model','session','memory','theme','notify','fun'].includes(category),'check-category')
  need([en,zh].every(x=>typeof x==='string' && x.trim()===x && x.length>1 && x.length<=500 && !/[\x00-\x1f\x7f]/.test(x) && !riskPatterns.some(([,re])=>re.test(x))) && en.endsWith('.') && zh.endsWith('。'),'check-descriptions')
  const [owner,name]=repo.split('/'), url='https://github.com/'+repo
  const created=instant(createdAt)
  need(Number.isFinite(now) && now>=created,'check-clock')
  const next=created+86400000
  const gate=channel=>{
    const current=status?.[channel]
    if (current!=='absent') return ['listed','open','merged','queued'].includes(current)?'SKIP_EXISTING':'CHECK_FIRST'
    return channel==='awesome' && now<next?'WAIT_24H':'DRAFT_ONLY'
  }
  const awesome={action:gate('awesome'), earliestUTC:new Date(next).toISOString()}
  const store1024={action:gate('store1024')}
  if (tagAsset!==undefined) need(typeof tagAsset==='string' && tagAsset.startsWith(url+'/releases/download/') && /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.tgz$/.test(tagAsset.slice((url+'/releases/download/').length)), 'bad-release-url')
  if (awesome.action==='DRAFT_ONLY') {
    awesome.path='data/plugins/'+owner+'__'+name+'.yml'
    awesome.body=['url: '+url,'name: '+repo,'category: '+category,'description:',
      '  en: '+JSON.stringify(en),'  zh: '+JSON.stringify(zh), ...(tagAsset?['tarball: '+tagAsset]:[]),''].join('\n')
  }
  if (store1024.action==='DRAFT_ONLY') {
    store1024.path='catalog/plugins/'+repo.toLowerCase().split('/').map(s=>s.replace(/[^a-z0-9]+/g,'-')).join('--')+'.json'
    store1024.body=JSON.stringify({'$schema':'../schema/plugin.schema.json',id:repo,name,repository:url,category,description:{en,zh},added:new Date(now).toISOString().slice(0,10)},null,2)+'\n'
  }
  return {authorized:false,awesome,store1024,dshso:{action:gate('dshso'),url:'https://www.dsh.so/submit/',repository:url}}
}

export function sha256(path) {
  const stat=lstatSync(path)
  need(stat.isFile() && /\.(?:tgz|zip)$/i.test(basename(path)) && stat.size<=128*1024*1024, 'check-archive')
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [command,arg,option,extra,...tail]=process.argv.slice(2)
  try {
    need(arg && !tail.length,'invalid-arguments')
    let result
    if (command==='check') result=check(arg,option,extra)
    else if (command==='catalog' && !option) result=catalog(readJson(arg))
    else if (command==='hash' && !extra) {
      result={sha256:sha256(arg)}
      if (option) { result.identical=result.sha256===sha256(option); if (!result.identical) process.exitCode=2 }
    } else throw Error('invalid-command')
    if (result.result==='STOP') process.exitCode=2
    else if (result.result==='REVIEW' && result.totalMustReview>0) process.exitCode=3
    console.log(JSON.stringify(result,null,2))
  } catch(error) {
    console.error(JSON.stringify({result:'STOP',reason:/^[a-z0-9-]+$/.test(error.message)?error.message:'unreadable-input'}))
    process.exitCode=2
  }
}
