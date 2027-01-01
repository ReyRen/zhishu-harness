# overlay

[English](README.md) | 中文

本目录存放二次开发增量。每个子目录是独立插件。启动 Web profile（包括桌面的 Web 运行时）时，`apps/cli` 会在官方组合包之后加载其中的 `cordis.patch.yml`。无 Web 的 headless 和 SDK profile 不加载这些插件。`hide-official-account` 对所有 Web profile 生效，关掉官方账号菜单，左下角回到设置齿轮。`platform-account` 只在 profile `desktop` 上加载。除非官方界面没有对应 slot，否则不要改 `packages/` 中的源码。

```text
overlay/
├── brand/                 Sidebar brand and new-conversation mark
│   ├── cordis.patch.yml   Disable the official brand row and insert this plugin
│   ├── package.json       Declare dsh.client
│   ├── index.js           Host: serve images
│   ├── client.js          Browser: occupy the sidebar and hero brand slots
│   └── assets/            logo.png, logo-mark.png, zhishu-hero.webp, zhishu-hero-loop.webp, zhishu.gif
├── hide-official-account/ Every Web profile: disable the official DeepSeek account menu so the settings gear returns
│   └── cordis.patch.yml   Disable ui-settings-account only
├── hide-product-onboarding/ Every Web profile: skip the preview notice and the API-key dialog
│   ├── cordis.patch.yml   credentialOnboarding: false, and insert this plugin
│   ├── package.json       Declare dsh.client
│   ├── index.js           Host row so the client bundle loads
│   └── client.js          Browser: occupy welcome-notice and complete it immediately
├── platform-account/      Desktop only: platform user on the conversation sidebar. Settings and sign-out live in that menu
├── reply-language/        Final answer language for Web and Desktop conversations
├── running-status/        Running mark, “Thinking”, conversation scrollbar
│   ├── cordis.patch.yml   Insert this plugin
│   ├── package.json       Declare dsh.client
│   ├── index.js           Host row so the client bundle loads
│   └── client.js          Browser: replace the running status and hide the extra bar
├── dsh-market/            Preinstalled plugin market (insert only)
│   └── cordis.patch.yml   Insert `dshmarket` with restart disabled
├── meow-memory/           Preinstalled memory with persistent DSH-home state
│   └── cordis.patch.yml   Insert `meow-memory` with homeDir: dsh-storage
├── weknora/               Built-in retrieval and question answering for every Web profile
│   └── cordis.patch.yml   Insert `@wxg-prc-cpg/dsh-weknora`
└── workbenches/           Workbench host: switcher, local list, session ownership, conversation frame
    ├── cordis.patch.yml   Insert this plugin
    ├── package.json       Declare dsh.client
    ├── index.js           Host: state file and ownership
    └── client.js          Browser: market, switcher, and frame
```

`dsh-market` 里没有市场实现。私有仓库根目录和 Desktop Host 分别为源码/容器与桌面安装包锁定 `dshmarket@1.66.22`。两个装配环境各自提供选定的 Cordis、Schemastery 和 DSH peer 依赖。公开 CLI 包不携带平台专用插件依赖。市场不写入用户 profile。如果用户之后又在插件页安装了同名包，启动时会跳过这条插入，避免 Cordis id `dsh-market` 注册两次。

私有构建通过补丁把 DSH `0.4.1-alpha.1` 加入市场插件的设置依赖兼容范围。CLI 安装测试会核对三个预装插件与当前运行版本的兼容性。后续增加兼容版本前，需要重新验证设置功能。

`meow-memory` 为所有 Web profile 加载两个私有装配环境中锁定的同一版本。平台 Web 和 Desktop 使用私有 Host 清单建立官方安装包表，其中包括这些插件及其共享的核心依赖。全局状态使用 DSH-home 存储，项目数据库留在各工作区中。overlay 的标准 `package.json` 组合包声明允许 profile 自行安装的组合包替代默认插入，不会重复注册。市场 overlay 也使用同样的声明。它不写入私有源目录。持久化位置和离线验证见[容器记忆说明](../docker/README.zh.md#default-memory)。

[WeKnora overlay](weknora/README.zh.md) 向所有 Web 和 Desktop 对话提供知识库工具，无需用户安装。它使用的后端凭证与浏览器 SSO 分开配置。

[答复语言插件](reply-language/README.zh.md) 提醒模型，即使检索到的资料是英文，也用简体中文回答中文问题。用户明确指定的其他语言、翻译目标和输出格式优先。这条规则也适用于聊天预设，并保留用户消息与模型输出原文。

构建后，若本地模型服务在 `http://127.0.0.1:LOCAL_PORT/v1/chat/completions` 接受免密请求，可运行 `node docker/smoke-reply-language.mjs LOCAL_PORT MODEL` 验收真实模型。这项可选检查发送三条固定测试问题，每次最多输出 128 个 token，分别验证中文提问、明确要求英文作答和依据英文资料用中文回答。检查不读取用户对话或凭据。Docker 构建仍使用离线检查。

新增能力时可沿用此目录结构，不要把补丁写进官方的 `cordis.patch.yml`。官方界面如何区分插件，以及无外网部署时应把插件放在哪里，见 [plugin-secondary-development.md](./plugin-secondary-development.md)。桌面壳登录、工作空间、Windows 打包，以及网页和桌面的会话落在哪，见 [desktop-secondary-development.md](./desktop-secondary-development.md)。在官方 Harness 内增加工作台时的概念和边界，见 [workbench-concept.md](./workbench-concept.md)。

自定义工作台框架在首次打开时才挂载业务面板，使画布编辑器能在可见尺寸下初始化。已经打开过的面板会在切换时保持挂载，保留其本地状态。

工作台创建工作区时使用组合的 `directory.browser` 工厂：远程 Web 打开目录浏览器，Desktop 使用原生选择器。取消对话框或切换导航会结束请求，不创建 Workspace 或 Session；选择器迟到的结果会被忽略。
