# DSH 插件快速上架 · dsh-quick-publish

为 DSH 插件、技能和 MCP 提供发布前检查、制品比对和社区投稿草稿。外部发布须经用户确认。独立社区项目，非 DeepSeek 官方出品。

A permission-aware publishing skill for DeepSeek Harness. It checks local files, compares archives, and drafts community catalog entries. External actions are performed by the assistant only after confirmation.

## 安装方式

适用支持 Skills 和 System Prompt 服务的 DSH（声明 `^0.4.0-alpha.1`，测试基线 `0.4.0-alpha.1`），命令行辅助工具需要 Node.js 22.19 或更高版本。无第三方运行依赖或安装脚本。推荐从 npm 安装固定版本：

```powershell
dsh plugin --profile web add dsh-quick-publish@1.0.1
```

如果 npm 不可达，可到 [GitHub Release](https://github.com/yuchangcq/dsh-quick-publish/releases/tag/v1.0.1) 下载同版本的 `.tgz`（或从 `github:yuchangcq/dsh-quick-publish#v1.0.1` 安装），再使用本地文件：

```powershell
dsh plugin --profile web add ./dsh-quick-publish-1.0.1.tgz
```

不同网络及目录站的访问情况可能不同；公开入口不承诺中国全部运营商或所有海外网络均可无代理访问。

将 `web` 替换为实际的 profile。也可以通过插件管理器添加已解压的本地包目录。不要同时启用同名本地开发版。停用此插件会撤销技能和交付提示。

## 权限和隐私

Host 入口只读取随包技能正文并在本机注册技能和一条常驻提示；不启动服务或监听用户文件。离线助手只读取你选择的目录和制品，报告可能包含相对文件名。它不是安全审计，不能取代人工检查。助手接到发布请求后可能按已确认的范围将内容上传到第三方，登录和授权由本人完成。

## 怎么用

安装后，主助手在当前对话交付验收通过的新插件、Skill 或 MCP 时，会收到交付提示，建议询问一次：“需要快速发布吗？先做本地预检，确认范围后再上传。” 单独答“好”只授权本地预检。不监听文件，不强制弹窗，不持久保存拒绝或同意；不同会话不保证去重。用户、工具和预设限制优先。没有询问时也可以在支持技能的对话中直接说：

- “用 dsh-quick-publish 检查这个插件，只做本地预检，不上传。”
- “快速发布这个 Skill，只准备 GitHub 公开仓库方案，先列出需要我确认的信息。”
- “用 dsh-quick-publish 复查这个 MCP，禁止发布生产配置，只准备可分发示例。”
- “按刚确认的发布单执行；遇到已存在的版本和 PR 就跳过，报告收录证据。”

接受发布意向并不等于允许全部渠道。实际执行由助手通过已获准的工具完成。脚本只做离线检查与生成草稿，不能代替人工审查，也不会替用户管理登录、验证码、令牌和账号权限。

## 从自动化任务中心发布中总结的经验

| 阶段 | 当时的观察 | 后续采用的做法 |
| --- | --- | --- |
| 开发 | Host 显示 active 后，客户端仍曾因缺少 remote.schedule 注入而无法同步。 | 核对当前版本的服务声明与注入，分别测试注册、加载和真实核心流程。 |
| 测试 | 仅跑 UTC 用例漏掉了本地日期错一天；误删与筛选后隐藏选择也有风险。 | 跨时区、错误路径、并发保护、破坏性确认与独立体验复核都纳入验收。 |
| 整理 | 安装目录是链接，直接改包名会留下重复别名；父目录另有项目。 | 在独立目录准备白名单文件与正式清单，确认许可和公开范围。 |
| 发布 | 网页已登录不等于 CLI 已授权；npm 返回成功后也可能尚不可读。 | 让用户完成正常认证，核对 registry 版本及维护者，比较 GitHub 和 npm 的实际归档。 |
| 投稿 | 仓龄、首次发布、审核工作流启动失败均与插件代码正确性不同。 | 分渠道查重和回读；上游故障不反复刷 PR，达到门槛后再提交。 |
| 验收 | dsh.so 显示 Submitted 时公共索引尚无结果。 | 区分已提交、已合并、可检索和可安装；不把社区目录当官方背书。 |

## 资源与维护

- [技能正文](SKILL.md) · [打包验收](references/artifacts.md) · [发布流程](references/publish.md) · [市场指南](references/markets.md)
- [离线助手](scripts/quick-publish.mjs)：Node 22+，无第三方依赖。`node scripts/quick-publish.mjs check <项目目录> auto`，可附 npm pack 的 JSON 清单；`catalog <候选信息.json>` 仅生成草稿；`hash <文件.tgz> [第二个文件.tgz]` 计算或比对制品。退出 2 为 STOP、3 为仍有待人工签核的关键项、0 仅代表未识别到阻断；所有非零均应复核。
- 本目录运行 `npm test` 仅用临时样例；`npm pack --dry-run --ignore-scripts --json` 验证发行清单。技能及提示通过 DSH 的 skills 和 systemPrompt 服务注册，不发网络请求。
- 已验证的宿主版本为 DSH 0.4.0-alpha.1；兼容性测试在隔离上下文加载真实 Skill Registry 与 System Prompt 服务，并检查卸载清理。安装后仍需按宿主提示重组或重启 profile。
- 使用 DSH 插件管理器添加这个本地目录。在已安装插件里停用“DSH 插件快速上架”可同时停用技能和交付提示。安装为本地链接时不要移动或删除目录；其他项目的同名技能可能优先。

## 许可证

[MIT](LICENSE) © 2026 yuchangcq。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
