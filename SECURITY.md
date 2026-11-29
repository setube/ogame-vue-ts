# 安全政策 / Security Policy

## 支持版本

本项目仅对 [GitHub Releases](https://github.com/setube/ogame-vue-ts/releases/latest) 中的最新正式稳定版本提供安全修复。旧版本、预发布版本和自行修改的构建不提供单独的安全维护分支。报告时请注明具体版本；如果问题只在旧版本出现，请同时说明升级到最新稳定版后的结果。

## 私下报告漏洞

请优先通过本仓库的 [GitHub 私密漏洞报告入口](https://github.com/setube/ogame-vue-ts/security/advisories/new) 提交，或在仓库安全页面的 **Advisories → Report a vulnerability** 中发起报告。该入口取决于仓库是否启用了 private vulnerability reporting，操作方式可参考 [GitHub 官方说明](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)。

如果私密报告入口不可用，请通过 [维护者资料页](https://github.com/setube) 已公开提供的联系方式请求建立私密沟通；若没有可用渠道，可创建一个 [Issue](https://github.com/setube/ogame-vue-ts/issues/new)，仅说明“希望私下报告安全问题，请提供联系渠道”。公开请求中不要包含漏洞细节、利用代码、凭据、受影响用户信息或完整存档。不要为了报告问题而公开创建包含利用细节的 PR。

本项目不在本文件中公布专用安全邮箱。普通游戏缺陷和功能建议使用公开 Issue；行为违规请参阅 [行为准则](CODE_OF_CONDUCT.md)。

## 报告应包含的信息

- 受影响的版本、发布渠道、平台，以及必要的浏览器、Android 或 Electron 版本。
- 问题类型、攻击前提、影响范围和预期安全边界。
- 在你控制的测试环境中可重复的步骤，以及尽量精简的证明材料。
- 如果涉及存档、导入导出、WebDAV、页面内容或本地服务，说明数据流和触发入口。使用脱敏测试数据，不提供真实账号、密码、令牌或他人的游戏进度。
- 已知的缓解措施或修复思路；如已在其他渠道报告，也请说明以便协调。

## 处理与披露

维护者会评估报告、在需要时请求补充信息，并通过报告渠道协调修复、验证和披露。请在问题处理期间保持沟通，避免在维护者有机会评估和提供修复前公开可利用细节。修复发布时，可与报告者协商公开说明及署名；未经同意不主动公布报告者的个人联系方式。

项目由社区维护，处理时间取决于问题严重程度和维护资源。此政策不构成固定响应时间或漏洞赏金承诺。

## 自动安全检查

仓库使用以下检查互补覆盖源码、构建依赖和发布镜像：

| 检查 | 覆盖范围 | 结果位置 |
| --- | --- | --- |
| CodeQL 默认设置 | JavaScript/TypeScript、Go、Java/Kotlin、GitHub Actions | Security → Code scanning |
| zizmor | GitHub Actions 工作流的权限、凭据及不可信输入使用 | Code scanning，分类 `zizmor` |
| Trivy 文件系统扫描 | `bun.lock` 中的直接和传递依赖，包含开发依赖 | Code scanning，分类 `trivy-fs` |
| Trivy 镜像扫描 | 发布前验证的 `linux/amd64` Nginx 镜像系统依赖 | Code scanning，分类 `trivy-image` |

`.github/workflows/security.yml` 在 Pull Request、推送到 `main`、每周计划和手动触发时运行。镜像扫描在 Docker 发布工作流中运行；它目前覆盖验证用的 amd64 镜像，不构成对 arm64 镜像的独立扫描。保留 CodeQL 默认设置，不要同时新增重复的 CodeQL 初始化和分析工作流。

zizmor 上传完整报告，并根据同一报告阻止高危工作流发现通过。Trivy 上传全部严重程度的发现，并对 HIGH/CRITICAL 单独设置失败阈值；中低危问题仍会显示在报告中。高危依赖会使安全检查失败，高危系统依赖会阻止 Docker 镜像发布。扫描失败时应检查具体步骤日志，不能将缺少报告视为检查通过。

本地可通过官方 npm registry 核对 Bun 锁定依赖，避免镜像 registry 未提供审计接口导致误判：

```sh
bun audit --audit-level=low --registry=https://registry.npmjs.org
bun audit --audit-level=high --registry=https://registry.npmjs.org
```

Dependabot、CodeQL、Bun 审计和镜像扫描的覆盖范围不同；某个列表为零不代表其他检查也没有发现。优先采用满足上游依赖范围的安全升级；若修复需要跨主版本，应验证兼容性后升级，不能仅为消除告警强制覆盖传递依赖版本。

疑似误报需核实实际入口、调用路径及回归测试，再逐条记录原因。例如 DedicatedWorker 私有消息通道不同于 Window 跨源消息，不能为了满足 Window 的规则而直接比较 Worker 消息的 `origin`。这类处置不应关闭整条规则，也不能替代消息内容验证；新增跨窗口转发或公开端口时需重新检查通信边界。

## 研究与数据处理边界

请仅在你拥有或已获授权的环境中验证问题，并使用单独的测试存档、WebDAV 目录和测试账号。不要尝试访问他人的数据、扩大影响、消耗第三方服务资源，或以破坏性操作证明问题。发现意外获取的敏感信息时，应停止进一步访问，并通过私密渠道说明情况。

游戏存档位于客户端；应用能够读取的加密密钥不提供独立于客户端的保密或防篡改保证。不要在游戏存档、截图、Issue 或测试样例中保存服务端密钥或长期凭据。仅修改本人本地资源、舰队或分数通常属于本地数据修改；如果该行为同时能读取凭据、执行非预期代码或影响其他用户及服务，请按安全问题报告。
