# overlay

English | [中文](README.zh.md)

Put secondary-development additions in this directory. Each subdirectory is an independent plugin. When a Web profile starts, including Desktop's Web runtime, `apps/cli` loads its `cordis.patch.yml` after the shipped bundles. Headless and SDK profiles do not load these Web plugins. `hide-official-account` loads for every Web profile and disables the official account menu, so the settings gear returns. `platform-account` loads only for profile `desktop`. Do not edit the official UI source under `packages/` unless it provides no matching slot.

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

`dsh-market` does not contain the market implementation. The private repository root and Desktop Host pin `dshmarket@1.66.22` for source/container and packaged Desktop installations respectively. Both assemblies provide their own selected Cordis, Schemastery and DSH peers. The public CLI package carries no platform-only plugin dependencies. The market is not written into the user profile. If a profile later installs `dshmarket` itself, startup skips this insert so the Cordis id `dsh-market` is registered once.

The private build patches the market's settings peer range to include DSH `0.4.1-alpha.1` explicitly. The CLI installation test checks all three pinned plugins against the running DSH version. Review the settings integration again before adding another version.

`meow-memory` loads the same version pinned by both private assemblies for every Web profile. Platform Web and Desktop use the private Host manifest to build the official installation package table, including these plugins and their shared core dependencies. Its global state uses DSH-home storage and its project databases stay in each Workspace. The overlay's standard `package.json` bundle declaration lets a profile's own installed bundle replace the default insert without registering it twice. The market overlay uses the same declaration. It is not added to the private catalog. See [container memory](../docker/README.md#default-memory) for persistence and offline verification.

The [WeKnora overlay](weknora/README.md) provides knowledge tools to every Web and Desktop conversation without a user installation. Its backend credential is configured separately from browser SSO.

The [reply language overlay](reply-language/README.md) asks the model to answer Chinese questions in Simplified Chinese even when retrieved documents are in English. Explicit requests for another language, translations and output formats take priority. The rule also applies to the Chat preset and leaves user messages and model output intact.

To check a real model after building, run `node docker/smoke-reply-language.mjs LOCAL_PORT MODEL` against a local server that accepts unauthenticated requests at `http://127.0.0.1:LOCAL_PORT/v1/chat/completions`. This optional check sends three synthetic questions with a limit of 128 output tokens each. It covers a Chinese question, an explicit English answer and a Chinese answer based on an English passage. It reads no user conversations or credentials. The Docker build keeps its offline checks.

Copy this directory structure for another capability. Keep its patch outside the official `cordis.patch.yml`. For how the official UI distinguishes plugins and where to put them in offline deployments, see [plugin-secondary-development.md](./plugin-secondary-development.md) (Chinese). Desktop login, workspaces, and Windows packaging are in [desktop-secondary-development.md](./desktop-secondary-development.md) (Chinese). The workbench concept and its boundaries are in [workbench-concept.md](./workbench-concept.md) (Chinese).

Custom workbench frames mount their business panel when first opened, so canvas editors initialize with visible dimensions. Once opened, the panel stays mounted across switches to preserve its local state.

Workbench workspace creation uses the composed `directory.browser` factory: remote Web opens the directory browser, and Desktop uses its native chooser. Cancelling the dialog or navigating away settles the request without creating a Workspace or Session; late picker results are ignored.
