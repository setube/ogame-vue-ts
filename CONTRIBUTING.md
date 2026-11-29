# 贡献指南 / Contributing

欢迎提交缺陷报告、游戏体验建议、翻译、文档和代码。参与前请阅读 [行为准则](CODE_OF_CONDUCT.md)；安全漏洞请使用 [安全政策](SECURITY.md) 中的报告渠道。

## 开始之前

- 先搜索已有 [Issue](https://github.com/setube/ogame-vue-ts/issues) 和 [Pull Request](https://github.com/setube/ogame-vue-ts/pulls)，避免重复工作。较大的功能、存档格式或平衡性调整，先在 Issue 中说明目标和方案。
- 缺陷报告应包含应用版本、平台和浏览器或 Android 版本、复现步骤、预期结果与实际结果。涉及数值问题时，给出必要的建筑等级、科技、军官、舰队、资源和队列状态。
- 使用独立的测试存档或浏览器配置。日志、截图和导出存档需去除 WebDAV 地址中的敏感参数、账号、密码、令牌及个人资料。

## 本地开发

使用 `.node-version` 中指定的 Node.js 版本，以及 `package.json` 中 `packageManager` 指定的 Bun 版本，并满足 `engines` 中的运行环境要求。Android 构建还需要匹配项目配置的 JDK、Android SDK 和 Gradle 环境；Go 服务端和 Electron 构建按对应脚本准备环境。

```bash
git clone https://github.com/setube/ogame-vue-ts.git
cd ogame-vue-ts
git switch -c fix/describe-the-problem
bun install --frozen-lockfile
bun run dev
```

开发入口、端口及其他命令以 [README](README.md) 和 `package.json` 为准。依赖由 Bun 管理，提交依赖变更时同时更新 `package.json` 与 `bun.lock`，不要引入其他包管理器的锁文件。普通功能修复避免顺带升级无关依赖。

### 构建工具兼容性

TypeScript 当前保留 `~6.0.3`。`vue-tsc 3.3.14` 需要 `typescript/lib/tsc`，而 TypeScript 7.0.2 不再导出此入口，直接升级会在类型检查启动前报 `ERR_PACKAGE_PATH_NOT_EXPORTED`。Dependabot 暂缓 TypeScript 7.x 自动升级；待 Vue 工具链支持后，再解除 `.github/dependabot.yml` 中对应限制，并验证 `.vue` 文件类型检查、回归断言和完整构建。不要通过跳过 `vue-tsc`、删除 `.vue` 文件检查或关闭严格检查来合并升级。

Android 当前保留 AGP `8.13.2` 与 Gradle `8.14.8`。Gradle 9.6 起移除 AGP 8.x 使用的 Problems 内部 API 服务（如 `InternalProblems`），所以不能仅将 wrapper 升到 9.9.2。Dependabot 暂缓 Gradle `[9.6,10)` 范围，其他版本仍可提出更新；这不表示 Gradle 9.5 已在本项目验证。后续应单独评估 AGP 9 与 Gradle 的组合迁移，完成 Android 调试及发布构建验证后再解除限制。网页 CI 通过不能作为 wrapper 兼容性的依据。官方兼容性说明见 [Gradle 9 升级指南](https://docs.gradle.org/9.9.2/userguide/upgrading_version_9.html#agp_8x_incompatible)。

## 代码与项目断言

- 保持现有 Vue、TypeScript 和组件约定；优先复用 `src/logic` 中的游戏规则，让界面预览、实际执行及报告使用一致的计算。
- 修复玩家可见的最终结果。资源到账、舰队归属、任务状态、列表刷新、提示文案和存档持久化需要一起核对。
- 对行为修复添加能先复现问题、修复后通过的回归断言。使用真实游戏逻辑验证结果，避免只断言实现细节或复制待测公式。
- 涉及资源、数量和时间时，检查边界值、零值、非有限数值和容量限制；涉及行星、月球时，同时检查坐标、对象类型、所有者和母星引用。
- 概率、时钟或全局环境需要可重复控制，测试完成后恢复替换的函数与环境，并关闭定时器、服务器和浏览器。不要让测试依赖真实网络或个人存档。
- 修改玩家可见文案时更新对应语言，至少确认缺失翻译不会直接显示键名。UI 调整需要检查桌面、窄屏、深浅主题及键盘操作。

现有回归脚本位于 `scripts/`，可在 [验证记录](doc/verification) 中补充可重复的浏览器或平台测试步骤。

## 游戏存档与迁移

本项目的游戏进度存储在客户端。测试导入、重置、同步或迁移前先导出备份；不要在唯一的真实进度上调试。涉及本地存储时，注意游戏、宇宙地图和 NPC 数据分别保存，不能只验证其中一个存储键。

修改存档结构、标识符、对象归属或持久化顺序时：

1. 保留能重现问题的最小旧版存档，移除凭据和不必要的个人数据。
2. 验证旧存档在 store 初始化之前完成需要的迁移，并检查跨存储的引用。
3. 验证当前选择、行星与月球归属、舰队任务、建造及研究队列和资源都保持正确。
4. 对同一份存档重复迁移并重新加载，确认不会重复生成对象、反复改写标识符或丢失进度。
5. 涉及导入、导出或 WebDAV 时，再验证完整往返和失败路径；错误处理不得静默覆盖有效进度。

存档的客户端加密不应被当作凭据保险箱或防篡改边界。安全相关修改还应参考 [安全政策](SECURITY.md)。

## 提交前验证

在冻结锁文件的干净依赖环境中执行：

```bash
bun install --frozen-lockfile
bun run typecheck
bun run test:issues
bun run build
bun audit --audit-level=high
git diff --check
```

CI 的“质量检查”运行相同的类型检查、回归断言及高风险依赖审计，并通过 `bun run build:check` 执行构建验证。高风险和严重漏洞需要处理；中低风险发现仍应评估，但不会单独阻塞该审计检查。
如果本地配置的 npm 镜像不提供审计接口，可使用 `bun audit --audit-level=high --registry=https://registry.npmjs.org`，不要把接口失败记作审计通过。

如果改动涉及 Android、Capacitor、原生插件或移动端交互，还需执行 `bun run build:android`，并在模拟器或真实设备上验证受影响的行为：至少覆盖相关页面、系统返回键、退出确认、前后台切换，以及资源或任务状态在恢复后的正确性。涉及备份时检查 Android 导入、导出与 WebDAV 同步。仅通过网页构建不能代替原生验证。

Android 发布签名通过 Gradle 属性或同名环境变量提供：`OGAME_RELEASE_STORE_FILE`、`OGAME_RELEASE_STORE_PASSWORD`、`OGAME_RELEASE_KEY_ALIAS`、`OGAME_RELEASE_KEY_PASSWORD`。CI 从仓库 Secret `OGAME_RELEASE_KEYSTORE_BASE64` 恢复临时密钥文件，并从同名 Secrets 读取密码和别名，构建后删除临时文件。本地配置放在个人 Gradle 配置中，密钥文件不得提交。调试构建不需要发布签名，发布构建缺少必要签名配置时应明确失败。

如果无法执行某项平台检查，在 PR 中明确写出未验证的环境、原因及已完成的替代检查，不把未运行的检查记为通过。

## Pull Request 规范

- 一个 PR 聚焦一个问题或一组紧密关联的问题；标题清楚描述行为变化。
- 在说明中链接相关 Issue，解释根因、修复后的行为、影响范围及兼容性。需要关闭 Issue 时使用 GitHub 支持的关联关键字。
- 列出实际执行的命令和结果。UI 变化附桌面与窄屏截图；Android 变化注明设备或模拟器、系统版本及验证步骤。
- 存档迁移说明旧数据如何保留、怎样验证重复迁移，以及是否存在回退限制。数值平衡调整给出调整前后例子和设计理由。
- 不提交个人存档、密码、令牌、构建输出、临时日志或本地 SDK 配置；避免与目标无关的大规模格式化。
- 回应评审时说明修改和验证结果。合并策略、发布与版本号由维护者协调，不要求贡献者自行发布。

提交贡献表示你有权提供相关内容，并同意其按仓库现有 [许可证](LICENSE) 分发。
