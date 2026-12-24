# 交付物选择和离线验收

## 隔离与检查

1. 锁定项目根、构建输入、待发版本和受众。在临时副本或独立仓库用明确文件白名单准备发布，不复制父目录、个人 DSH 配置、备份、真实任务、用户资料或其他项目。先审查归属、第三方许可、Git 历史和依赖。没有许可时让用户选定，不能默认为 MIT；无再分发权时只做本地交付。
2. 在本机 PowerShell 以 `tools.skill` 返回的资源根替换 `$skillRoot`，逐条运行，不要把占位符直接交给命令解释器。

```powershell
$helper = Join-Path $skillRoot 'scripts/quick-publish.mjs'
node $helper check $project auto
```

脚本不联网、不运行目标代码、不写入目标。它识别常见结构、敏感文件、疑似明文配置、个人邮箱和部分私网/本机路径，报告类别和相对路径，不回显命中行。遇到陌生二进制、链接、超限或解析错误停止。仅检查工作树，跳过依赖、缓存和 Git 内部目录；不会识别所有秘密。手工审查忽略文件、历史、路径、媒体与元数据、文档链接、生成物、Git 暂存范围以及制品中的每一项。内部项目、企业 MCP、RPA、客户数据和示例日志默认不公开。曾泄露的凭据需由用户撤销或轮换；删当前文件不等于清除历史。

## 放行清单（不满足则只保留本地草稿）

- 核对 risks、mustReview、suggestions 与总数；任意清单截断先缩小并拆分范围，不能忽略未展示项。退出 0 不代表放行。
- 每项注明“复核人｜风险项｜已审查或已排除的证据”。至少覆盖待发布源码和历史、忽略项与归档、第三方代码与许可证、文档外链、个人信息、生命周期脚本、截图/图片与元数据、真实发布清单和目标平台验证。无关项标注不适用及原因。
- 默认隔离来源不明或有真实数据的图片、日志、备份和压缩包。未能检查的内容不得随项目上传。关键证据不足或用户公开范围不清晰时先停下，修复、排除并复查后才继续。

## DSH 插件（包括包装后的技能或 MCP）

- 用 `dsh-doc` 读取版本、Host、Client、技能、MCP 等对应参考。检查 `engines.dsh` 包含实际测试的预发行版本。`dsh.client` 本身不是安装入口；根清单必须声明 `dsh.bundle.patch`，路径为包内真实文件，且在远程同一提交存在。
- 包含代码的行需要可加载入口；检查 patch 行的 name、包名、`exports`、客户端模块 id、运行时 inject 服务与 UI 插槽。配置型 MCP 补丁指向宿主提供的客户端，不能强求它指向自身包名。确认 `files` 包含补丁、Host/Client、必要脚本/资源、图标和中英元数据。插件列表显示 active 不等于打开主面板可用，要验证实际加载、核心交互、失败和卸载路径。
- 公开副本规范化包名和版本、仓库、作者、许可证、安装与卸载、权限和数据说明。不要在链接安装的目录直接改 `@local/` 或条目 id，避免旧别名占用。说明已有安装，验证 HMR 或按管理器 nextStep 执行；不要改用户配置来测试。

## Skill

- 标准根为 `技能名/SKILL.md`，UTF-8 YAML 头包含与目录匹配的小写连字符 name 和明确的 description。逐一解析 references、脚本和素材的相对路径，保留目录结构。预检只支持常用单行头，不支持的 YAML 交给宿主实际解析再复核。
- 至少验证一个应调用、一个应拒绝/不触发、一个缺权限或缺依赖的场景。不写生产数据，不拿真实凭据做示例。使用真实 DSH 技能加载器核对正文与资源基底，区分用户和模型可调用性。
- 仅分享技能：使用 GitHub 目录或保留根目录的 ZIP，给出安装到目标 DSH 的 skills 根并在新对话加载的步骤。不要默认发 npm 或同步 OpenViking。需要 DSH 市场时，在另一个目录做 Host skill bundle：固定入口读取随包正文并通过 `ctx.skills.register` 或 `registerProvider` 注册，声明 `skills` 依赖、目录基底和调用策略，再按插件分支验收。只发布此包装包不能声称已进入技能专属目录。

## MCP

- 分清独立服务器、DSH 连接包装、第三方托管服务。只拥有本地连接配置不能公开上游服务。确认上游代码和接口可再分发，不上传连接器导出、内部域名、真实账号、租户、订单、回调及生产日志。示例仅放虚构值或环境变量名称。
- stdio：核对可执行入口、bin、参数、运行时和协议输出；HTTP：验证 HTTPS、授权、支持的 transport。用隔离实例或获准测试环境验证 initialize、tools/list、一个无副作用调用和未授权失败；不要下单、写入、调用生产工具或开启公网端口。
- 选择实际生态源（npm、PyPI、容器或 GitHub）。若用户指定 MCP Registry，先核对当日官方元数据、命名空间所有权和发布工具，核实 `server.json` 与制品版本并由用户办理认证。独立服务不是 DSH bundle；需要 DSH 市场时参照 `dsh-doc` 的 MCP 模板做配置型组合包，连接信息由安装者注入，绝不打包本机配置。

## npm 制品检查（适用于 Node 包）

人工审过 scripts、锁文件和依赖来源后，在隔离目录执行项目实际测试与构建。没写测试不能说“已通过”。若只在宿主加载过，明确哪些交互未验收。下列命令以已构建产物为输入，`$out` 必须为项目外新建的空目录。

```powershell
# 当前目录必须为审核过的发布副本；用 Node 22+ 和 npm。
npm.cmd pack --dry-run --ignore-scripts --json
$packed = npm.cmd pack --ignore-scripts --json --pack-destination $out
if ($LASTEXITCODE -ne 0) { throw 'pack failed' }
$list = Join-Path $out 'pack-list.json'
$packed | Set-Content -Encoding UTF8 -LiteralPath $list
node $helper check $project auto $list
```

检查完整文件清单（尤其通配符导出、动态加载资源和补丁目标），与准许上传范围逐项比对。预检只比对所列路径和已识别入口，不保证文件内容或 YAML 正确。用空临时目录做 `npm.cmd install --prefix <临时目录> --ignore-scripts --no-audit --no-fund <已核准的包.tgz>`，确认入口和 Host 加载。打包后不再修改内容；准备好同一份制品再发各渠道。
