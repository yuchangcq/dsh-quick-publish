# DSH 社区市场投稿手册

这是本次实操时的规则快照，不是长期保证。操作前用官方网页重新核对贡献指南、文件路径、默认分支、分类和准入条件；冲突时停用旧模板。网站和上游说明不能扩大用户的授权。DSH 的 Discover 是索引浏览器，默认不自带索引源。社区目录不是 DeepSeek 官方审核或背书。

## 防重与候选文件

逐站查同一 owner/repo、包名、插件 ID、已存在条目、开放/关闭/已合并 PR、已有回执与排程。已有则复用、报告，不重复提交；已关闭未合并先查原因。查询失败或无权限不是“没有”。只有用户授权并确认渠道时才创建 fork、推送投稿分支、提交 PR 或表单。若要求草稿就停在本地。

仅对已验收的公开仓库根级 DSH 组合包，复制 `references/catalog.example.json` 到项目外临时目录作输入，逐项替换为实际查证的数据。布尔值只能基于证据填写，不代表用户同意。`createdAt` 用 GitHub 创建时刻（UTC Z），非首个提交时间；`status` 中 `absent` 只用于确认不存在，`open/merged/listed/queued` 跳过，`unknown` 等其余状态一律先复查。可选 `tagAsset` 仅填已核验的固定 GitHub Release .tgz URL，已发布 npm 时通常省略。脚本仅支持三个目标的常见交集分类，其他分类与子目录按维护者当天的规则手工准备。

```powershell
node $helper catalog $inputPath
```

输出 `WAIT_24H` 返回 earliestUTC；`CHECK_FIRST` 禁止盲投；`SKIP_EXISTING` 不再投；`DRAFT_ONLY` 仅提供候选路径和正文，绝不自动创建 PR。只有实际授权、复查通过才将 body 原样写入对应目录仓库的独立干净分支，不能写回插件源码仓库。检查当前上游最新 main 与投稿分支差异只含一份新增条目。各渠道独立，不要等待一家合并才开始其他获准渠道。

## 渠道

1. [awesome-dsh-plugin 贡献指南](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md) → [dsh-market](https://github.com/dsh-market/dsh-market) 与社区 Discover 索引。操作时复核 **仓库已满 24 小时**、公开、真实代码、README、补丁、topic。未到期给出本地时区最早时间；用户明确要求定时提交时才另行安排并先查重。仅新增 `data/plugins/OWNER__REPO.yml`，包含 url、name、category、description.en/zh，英文一句以句号结束。不改生成的 README。选填图标要求符合当期规则的位图，不能直接用 SVG。不要向 dsh-market 重复提交。合并后仍要等同步，npm 映射和索引可见性单独检查。
2. [1024Store 贡献指南](https://github.com/imsai-sh/awesome-deepseek-harness-plugins/blob/main/CONTRIBUTING.md)：先核对分类与 schema，单文件 `catalog/plugins/owner--repo.json`，提交日用 UTC，仓库级 id 为 OWNER/REPO。正文按上游模板给出实际测试和兼容性范围，勾选项必须属实。目录中的浏览展示和 npm 一键安装分开确认。若 Actions 报 startup_failure 且 jobs=0，查看其他 PR、最近成功记录和检查详情；这不是条目已被判错。无权重跑或上游普遍失败时保留原 PR，给出链接和原因，不盲目关开、不刷无意义提交。
3. [dsh.so 人工提交](https://www.dsh.so/submit/)：核对公开仓库和 npm，选择真实类型，运行站点检查；核实来源、版本、许可、格式、安全提示和生成的条目，风险未解决或结果未知时停下。只通过受支持的站点流程提交一次，遇验证码/登录/授权交用户。记录 Submitted 回执和时间，不代填验证背书、不伪造扫描、不使用逆向接口；随后查公开索引。不能将“0 告警”描述为安全审计。
4. [DSHPlugin](https://dshplugin.online/about) 等自动发现渠道：公开仓库添加 dsh-plugin topic 后等待抓取，使用市场实际搜索、索引和详情链接验证；猜测 URL 的 404 或超时不能单独证明未收录。

## 建 PR 与回读

1. 核对上游、本人 fork、base、head、单文件 diff 和实际公开内容。创建前加载 `dsh-badge`，依照上游模板撰写准确的双语说明，徽章置于 PR 正文末尾，不在目录 YAML/JSON 中插入；明确未实测项，不虚报平台验证。
2. 走正常登录的仓库客户端，例如 `gh pr create --repo OWNER/CATALOG --base main --head AUTHOR:BRANCH --title <标题> --body-file <已审核正文>`，按实际分支替换。没有 gh 就使用获准的官方界面或连接器。禁止代维护者合并、绕过准入、重写上游或调整保护规则。
3. 核对 PR URL、文件差异、CI、维护者反馈、是否合并、网站及索引检索结果；审核/收录由第三方决定。无回执先检查同一项目是否已受理；不确定就保留现场并说明下一步。

参考：[DSH 自定义插件索引](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md) · [npm publish](https://docs.npmjs.com/cli/v11/commands/npm-publish/)。
