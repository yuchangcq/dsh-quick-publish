// Real-host integration check for the installed DSH. It reads the installation only:
// no profile is edited, no plugin is enabled in a profile, and no files are written.
// Desktop/PowerShell: run this file with the DSH runtime as Node, for example through
// ProcessStartInfo or a shell with ELECTRON_RUN_AS_NODE=1 and DSH_NODE_EXECUTABLE set.
// The ordinary `npm test` stays independent of any installed DSH.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)))
const installDir = process.env.DSH_INSTALL_DIR
if (!installDir) throw new Error('DSH_INSTALL_DIR is required for the host integration check')
const req = createRequire(join(installDir, 'package.json'))
const importInstalled = id => import(pathToFileURL(req.resolve(id)).href)

const appBoot = await importInstalled('@deepseek-ai/dsh-app-boot')
const runtimeVersion = appBoot.getDshRuntimeVersion()
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
assert.equal(appBoot.evaluatePluginCompatibility(manifest), undefined,
  `DSH ${runtimeVersion} must accept engines.dsh ${manifest.engines.dsh}`)
const oldVerdict = appBoot.evaluatePluginCompatibility({ ...manifest, engines: { ...manifest.engines, dsh: '^0.3.0-rc.4' } })
assert.deepEqual(oldVerdict?.requirements, { 'engines.dsh': '^0.3.0-rc.4' },
  'the evaluator must still reject the range this upgrade replaces')
console.log(`PASS DSH ${runtimeVersion} accepts engines.dsh ${manifest.engines.dsh}; previous ^0.3.0-rc.4 is unmet`)

// Parse and compose the real bundle patch with the installed app-boot implementation.
const patches = appBoot.loadOverlayPatches('quick-publish-host-check', join(root, manifest.dsh.bundle.patch))
assert.equal(patches.length, 1)
const rows = appBoot.composeEntries([patches])
assert.equal(rows.length, 1)
const [row] = rows
assert.equal(row.id, 'dsh-quick-publish-skill')
assert.equal(row.name, manifest.name)
assert.deepEqual(row.config, {})
console.log(`PASS bundle patch composes row ${row.id} -> ${row.name}`)

const { Context } = await importInstalled('@deepseek-ai/cordis')
const skillModule = await importInstalled('@deepseek-ai/dsh-skill')
const promptModule = await importInstalled('@deepseek-ai/dsh-system-prompt')
const ctx = new Context()
try {
  // Only the unrelated persistence projection that SystemPrompt awaits at init is an in-memory stub.
  // Cordis lifecycle, SkillRegistry, SystemPrompt and the plugin under test are the installed real code.
  ctx.provide('sessionProjections', { register: async () => ({ stateOf: () => ({}) }) })
  await ctx.plugin(skillModule.default)
  await ctx.plugin(promptModule.default, {})
  const plugin = await import(pathToFileURL(join(root, 'index.js')).href)
  assert.deepEqual(plugin.inject, ['skills', 'systemPrompt'])
  const fiber = await ctx.plugin(plugin, {})

  const listed = (await ctx.skills.list({ cwd: root })).filter(skill => skill.name === 'dsh-quick-publish')
  assert.equal(listed.length, 1)
  const [summary] = listed
  assert.deepEqual(summary.invocation, { modelInvocable: true, userInvocable: true })
  assert.equal(summary.source, 'runtime')
  assert.equal(summary.provider, 'runtime')
  assert.equal(summary.resourceBase.kind, 'directory')
  assert.equal(resolve(summary.resourceBase.path), root)
  assert.equal(resolve(summary.path), join(root, 'SKILL.md'))
  const definition = await ctx.skills.get('dsh-quick-publish', { cwd: root })
  const skillFile = readFileSync(join(root, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n')
  const body = /^---\nname: [a-z0-9-]+\ndescription: [^\n]+\n---\n([\s\S]+)$/.exec(skillFile)?.[1].trim()
  assert.ok(body)
  assert.equal(definition.content, body)
  for (const file of ['references/artifacts.md', 'references/publish.md', 'references/markets.md',
    'references/catalog.example.json', 'scripts/quick-publish.mjs', 'locale/en.json', 'locale/zh.json']) {
    assert.ok(existsSync(join(summary.resourceBase.path, file)), `missing skill resource ${file}`)
  }
  assert.ok(skillModule.renderSkillContent(definition).includes('<skill_content name="dsh-quick-publish">'))
  console.log('PASS installed dsh-skill exposes one model+user invocable runtime skill with readable resources')

  const assembly = await ctx.systemPrompt.assemble({})
  const sections = assembly.sections.filter(section => section.name === 'dsh-quick-publish:offer')
  assert.equal(sections.length, 1)
  const [section] = sections
  assert.equal(section.order, 9000)
  assert.equal(section.interpolate, false)
  assert.equal(section.complete, undefined)
  assert.ok(section.text.includes('未明确同意对象与渠道不得上传或投稿'))
  assert.ok(section.text.includes('已拒绝'))
  assert.ok(promptModule.renderPrompt(assembly).includes('需要快速发布吗？先做本地预检，确认范围后再上传。'))
  console.log('PASS installed dsh-system-prompt assembles one literal order-9000 offer section')

  await fiber.dispose()
  assert.equal((await ctx.skills.list({ cwd: root })).filter(skill => skill.name === 'dsh-quick-publish').length, 0)
  assert.equal((await ctx.systemPrompt.assemble({})).sections.some(section => section.name === 'dsh-quick-publish:offer'), false)
  console.log('PASS disposing the plugin removes both contributions')
} finally {
  await ctx.fiber.dispose()
}
