import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const inject = ['skills', 'systemPrompt']
const skillName = 'dsh-quick-publish'
const file = fileURLToPath(new URL('./SKILL.md', import.meta.url))
const base = fileURLToPath(new URL('./', import.meta.url))

// This fixed, non-exclusive section is removed together with the skill by Cordis.
// It neither watches files nor runs any publishing commands.
const offer = [
  '仅主助手在当前对话交付新建且验收通过的 DSH 技能、插件或 MCP 时，若未讨论发布，在末尾问一次“需要快速发布吗？先做本地预检，确认范围后再上传。”不阻塞交付。',
  '普通使用、安装第三方能力、未验收、仅本地、已拒绝、已询问或无人值守时不问。',
  '用户同意快速发布或请求预检时，若可用先加载 dsh-quick-publish。只答“好”仅授权所提预检；未明确同意对象与渠道不得上传或投稿。',
].join('')

export function apply(ctx) {
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const match = /^---\nname: ([a-z0-9-]+)\ndescription: ([^\n]+)\n---\n([\s\S]+)$/.exec(text)
  if (!match || match[1] !== skillName || !match[3].trim()) throw Error('Invalid quick-publish skill header or body')
  ctx.skills.register({
    name: skillName, description: match[2], content: match[3].trim(),
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'runtime', path: file, resourceBase: {kind: 'directory', path: base},
  })
  ctx.systemPrompt.section({name: 'dsh-quick-publish:offer', order: 9000, text: offer, interpolate: false,
    retirement: '本机快速上架的交付询问提示已停用。'})
}
