# 插件市场私有源

[English](README.md) | 中文

本地或内网的插件目录和安装包。插件市场本身不在这里，它随 `zhishu-harness` 安装包启动。这里只放用户可以从市场安装的社区插件。

没有公网代理。Verdaccio 里没有的包，安装会失败，不会退回 `registry.npmjs.org`。

## 现在有什么

针对 DSH `0.4.1-alpha.1`，市场分别提供论文伴读、Dify Migrator、可视化工作流和思维导图工作台的新版本。[打包脚本](prepare-reviewed-plugins.mjs)锁定已核对的宿主版本。论文伴读使用当前的布局、工作区和侧栏插件，思维导图接入智枢工作台扩展，可视化工作流依赖的 Dify Migrator 与市场版本一致。

已有 profile 的锁文件仍可解析旧包，包括工作流 `1.4.0-zhishu.1`。宿主启动时会跳过不兼容的版本。请在插件管理器中逐个更新已安装的插件，按提示重启。打包流程不会添加版本豁免，宿主再次升级时需要重新核对兼容性。

思维导图适配版由 `prepare-mind-workbench.mjs` 根据哈希锁定的上游归档和 `patches/` 中的已审查补丁构建。仓库启动、容器准备和 Desktop 打包生成同一个独立版本，生成的归档不提交。画布保存会保留待保存的编辑、跳过内容未变的文档，并排除过期轮询造成的外部更新误报；真正的新写入仍须由用户明确重新载入画布。

Visual Workflow 由 [`prepare-visual-workflow.mjs`](prepare-visual-workflow.mjs) 根据锁定的已编译源码归档生成。已发布的插件通过兼容方法，把 GUI 和文件路由鉴权交给 Host 当前的 Connection。容器和 Desktop 打包阶段准备完整依赖及 `bge-small-zh-v1.5` 量化模型，并校验每个模型文件的 SHA-256。用户从「设置 → 插件市场」安装到自己的 profile。工作流数据保存在 `DSH_HOME/visual-workflow`，卸载插件会保留数据。私有源保留逐字节一致的 `0.11.1-zhishu.1`、`1.1.1-zhishu.1` 和 `1.3.0-zhishu.1` 归档，供已有 profile 校验锁文件。

在「设置 → 插件市场」安装 Dify Migrator 即可使用其 `scan` 和 `convert` 命令。可视化工作流也包含同一转换器。在工作流工作台选择「迁移 Dify 工具」并上传 `.difypkg` 或 ZIP，可将兼容工具和 Xinference 模型提供商转换到当前用户的工作流数据目录。转换和本地向量检索可离线运行。Linux Web 镜像在 bubblewrap 中运行转换后的 Python 工具，使用只读工具包和独立临时目录。迁移后的模型提供商在目标环境配置服务地址和凭据。

[`prepare-workflow-runtime.mjs`](prepare-workflow-runtime.mjs) 为 CPU 推理、图像库及其引用链生成独立的 `zhishu-runtime.1` 版本：保留已编译代码、平台二进制和许可证，省略下载可选 CUDA 库、检查本机编译环境或输出版本提示的安装脚本。原始包、校验信息和 pnpm 默认的未知脚本审批要求均保留；不自动放行脚本。断网烟测验证实际 CPU 嵌入、图像编码及 protobuf 编解码。

| 包 | 版本 | 来源 |
| --- | --- | --- |
| `open-sea-skin` | 1.2.6 | 社区 npm，tarball 在 `tarballs/` |
| `@zhishu/dsh-paper-reader` | 1.6.1-zhishu.1 | 插件「论文伴读」，基于上游 v1.6.0 的智枢二次打包 |
| `pdfjs-dist` | 6.3.289 | `dsh-paper-reader` 的运行时依赖 |
| `@typesafe-ai/sdk` | 0.6.0 | `dsh-paper-reader` 的运行时依赖 |
| `undici` | 8.10.2 | `dsh-paper-reader` 的运行时依赖 |
| `dsh-visual-workflow` | 1.4.0-zhishu.2 | 插件「可视化工作流」，基于[上游 1.4.0](https://github.com/etoilestar/dsh-Visual-Workflow/commit/3d350053e4b6ecf5282a6c74e6ac48765b39038c) |
| `dsh-dify-migrator` | 0.4.0-zhishu.2 | 独立安装的转换器插件，基于[上游 0.4.0](https://github.com/etoilestar/dsh-dify-migrator/commit/6d8223001e359ee22fb6d4784039352ade67b8ec) |
| `dsh-mind-workbench` | 1.0.16-zhishu.2 | 工作台「DSH 思维导图工作台」，基于上游 1.0.15 的智枢适配版 |
| `dsh-xiaohongshu-note-workbench` | 0.1.1 | 工作台「小红书笔记创作」，按公网目录指定的 GitHub commit 打包 |
| `dsh-bianqu-workbench` | 0.1.1 | 工作台「编曲工作台」，按公网目录指定的 GitHub commit 打包 |
| `@deepseek-ai/schemastery` | 3.18.2 | 多个工作台的运行时依赖 |
| `@deepseek-ai/cosmokit` | 1.8.3 | `schemastery` 的依赖 |
| `@standard-schema/spec` | 1.1.0 | `schemastery` 的依赖 |

`plugins.json` 是插件市场列表。`workbenches.json` 是工作台市场列表。`tarballs/` 里还有未单独上架的依赖包。启动时如果私有源里还没有这个版本，会把 tarball 发布进 Verdaccio。

桌面安装包和 Web 镜像还包含 [`offline-dependencies.lock.json`](offline-dependencies.lock.json) 锁定的依赖，其中包括受支持的可视化工作流依赖集合。pnpm 添加其他工作台时会检查现有 profile 的完整锁文件，因此已安装依赖也必须能从仓库读取元数据。打包阶段下载锁定的 npm 安装包，验证 SHA-512，并保留原始发布时间和签名字段。生成的安装包只放在打包缓存与产物中；运行时安装仅访问随包仓库。

工作台目录条目仍要给出 `npm` 和 `version`，`url` 保持 `https://github.com/owner/repo`。不要把宿主指到 `https://market.dshdesktop.com/index.json`：那份目录的安装包在 GitHub Release，不会从这份私有源下载。

「产品更新追踪」未上架；保留的旧归档用于兼容性拒绝验证，不绕过宿主版本检查。安装前要关掉 peer 自动安装，否则私有源里没有的 `cordis` 等 peer 会导致安装失败。`pnpm dsh:private` 已经带上这个设置。`pnpm dev:desktop` 要在同一个终端里先设置 `npm_config_auto_install_peers=false` 和 `pnpm_config_auto_install_peers=false`。

<a id="environment-variables"></a>

## 环境变量

私有源对外提供三类地址：插件列表、工作台列表、npm 安装源。对应关系如下。

| 变量 | 用途 | 本机 / 随包默认 | 何时必须显式设置 |
| --- | --- | --- | --- |
| `DSHM_REGISTRY_URL` | 插件市场列表（`plugins.json`） | 无内置私有默认；`pnpm dsh:private`、桌面安装包、容器启动脚本会写成 `http://127.0.0.1:4874/plugins.json` | Web/容器改连**独立私有源服务器**时 |
| `ZHISHU_WORKBENCH_CATALOG_URL` | 工作台市场列表（`workbenches.json`） | 未设置时宿主默认为 `http://127.0.0.1:4874/workbenches.json` | 工作台列表不在上述默认地址时（例如迁到内网其它主机） |
| `DSHM_NPM_MIRROR` | 插件与工作台共用的 npm 安装源 | 未设置时工作台安装默认为 `http://127.0.0.1:4873`；`dsh:private` / 桌面 / 容器会显式写入同一地址 | Web/容器改连**独立私有源服务器**时 |

说明：

- `DSHM_REGISTRY_URL` 和 `DSHM_NPM_MIRROR` 以 `DSH_` 开头，不能写进项目 `.env`，只能放在启动进程的环境里。`ZHISHU_WORKBENCH_CATALOG_URL` 同理，放在启动 Host / Web 的环境里。
- **桌面安装包与当前容器镜像**在进程内起 loopback 私有源（`4873` / `4874`），并已带上或依赖上述默认；**构建安装包或镜像时不必额外设置** `ZHISHU_WORKBENCH_CATALOG_URL`。桌面安装包不读构建机终端里的 `DSHM_*`。
- 私有源迁到单独服务器、由 Web 或其它 Host 去连时，三个地址都要改成那台机器的内网 URL，并继续关闭 peer 自动安装（见下一节示例）。
- 若只要让已随包启动的本机源工作，保持默认即可，无需再设工作台变量。

## 启动

在仓库根目录：

```text
pnpm market:registry
```

第一次使用前，在本目录执行 `pnpm install --ignore-workspace`。

直接从源码运行私有源前，在有网络的打包机器从仓库根目录准备 Workflow 模型及锁定依赖：

```sh
node --input-type=module -e "import {prepareVisualWorkflow} from './market-registry/prepare-visual-workflow.mjs'; import {prepareOfflineDependencies} from './market-registry/prepare-offline-dependencies.mjs'; import {prepareWorkflowRuntime} from './market-registry/prepare-workflow-runtime.mjs'; await prepareOfflineDependencies({lockPath:'market-registry/offline-dependencies.lock.json',tarballsDir:'market-registry/tarballs'}); await prepareWorkflowRuntime('market-registry/tarballs'); await prepareVisualWorkflow('market-registry/tarballs', {allowDownload:true});"
```

源码私有源启动不会下载缺失的模型，资源不完整时会明确停止。拷贝这类预备源时应保留生成的 tarball、元数据和 `tarballs/.cache/`。容器与 Desktop 打包会自动完成准备；现场使用已构建镜像或安装包，无需执行上述命令。

然后另开一个终端：

```text
pnpm dsh:private
```

这会把市场进程指到：

- 插件目录：`http://127.0.0.1:4874/plugins.json`
- 工作台目录：`http://127.0.0.1:4874/workbenches.json`
- 安装包：`http://127.0.0.1:4873`

普通 `pnpm dsh web` 仍使用公网目录。`pnpm dsh:private` 已写入上一节的本机 `DSHM_*` 地址，并关掉 pnpm 的 peer 自动安装。社区插件如果声明了宿主才有的 peer（`react`、`cordis`、若干 `@deepseek-ai/dsh-client-*`），这样就不会去私有源里找这些包。工作台列表在未设置时走宿主默认的本机 `workbenches.json`。

## 再拷一个社区插件

1. 从社区目录记下包名、版本，以及 `https://github.com/owner/repo`。`url` 必须保持这个形式，市场用它识别来源，不能改成内网地址。
2. 在能访问公网 npm 的机器上打包，把 tarball 放进 `tarballs/`：

```text
npm pack <包名>@<版本> --registry https://registry.npmjs.org/ --pack-destination market-registry/tarballs
```

3. 在 `plugins.json` 里加一条。`npm` 填包名，`url` 填上面的 GitHub 地址，`count` 改成条目数。开发时的 `pnpm market:registry` 和桌面安装包里的私有源都读这份列表。
4. 重启 `pnpm market:registry`，再重启 `pnpm dsh:private`。市场每次打开都会重新读取目录。打过的安装包要重新打包才会带上新插件。

装进用户 profile 的是 `npm` 字段指向的包。这个包如果还有自己的运行时依赖，那些依赖的 tarball 也要按同样步骤放进来。peer 不需要拷，宿主已经提供。

支持含额外 npm 依赖的插件时，将经审查的 profile 锁文件中每个注册表版本加入离线依赖锁，包括其他平台的可选包。保留精确版本和校验值；不要关闭 pnpm 供应链检查，也不要修改用户锁文件来掩盖缺包。镜像烟测会检查锁定依赖的元数据，并在禁止外网的环境中，向已包含可视化工作流依赖的 profile 添加思维导图工作台。

## 放到另一台机器

把本目录（含 `tarballs/`，不含 `node_modules/` 和 `storage/`）拷过去，安装依赖后执行 `pnpm market:registry`。

给别的机器用时，把 `verdaccio.yaml` 的 `listen` 和 `start.mjs` 里目录服务的监听地址从 `127.0.0.1` 改成 `0.0.0.0`。Web / Host 进程的环境变量写成那台私有源机器的内网地址（三个都要设）：

```text
DSHM_REGISTRY_URL=http://<内网地址>:4874/plugins.json
ZHISHU_WORKBENCH_CATALOG_URL=http://<内网地址>:4874/workbenches.json
DSHM_NPM_MIRROR=http://<内网地址>:4873
npm_config_auto_install_peers=false
pnpm_config_auto_install_peers=false
```

只对运行 Web 的机器开放 `4873` 和 `4874`。当前配置允许匿名发布，不要暴露到公网。

## 桌面安装包

`pnpm run package:desktop:win:x64:unsigned` 会把 `plugins.json`、`workbenches.json`、`tarballs/` 和 Verdaccio 放进安装包的 `resources/market-registry`。装好的程序在本机 `127.0.0.1:4873` 和 `4874` 自己启动这份源，进程内写入 `DSHM_REGISTRY_URL` / `DSHM_NPM_MIRROR`；工作台列表走宿主默认的本机 `workbenches.json`。构建与运行都**不必**再设 `ZHISHU_WORKBENCH_CATALOG_URL`。它不读构建机终端里的 `DSHM_*`。若将来要让安装包直连远程私有源，需要改桌面启动逻辑，而不是只在打包时 export 变量。

本机源的数据写在应用用户目录的 `market-registry` 里，不写进安装目录。安装包里新加的版本会在下次启动时补进去。开发时仍要另开 `pnpm market:registry`，`pnpm run dev:desktop` 不会自己启动 Verdaccio。

## 容器 Web 镜像

[容器构建](../docker/README.zh.md)根据独立冻结锁文件安装 Verdaccio，并准备相同的目录和 tarball，包括未在市场列为插件的额外依赖 tarball。在原生 Web 之前启动两个 loopback 服务，禁止发布包、关闭 peer 自动安装，并断网测试空缓存安装。启动脚本写入本机 `DSHM_REGISTRY_URL` / `DSHM_NPM_MIRROR`；工作台列表未单独设置时使用默认的 `http://127.0.0.1:4874/workbenches.json`，**构建镜像时不必**加 `ZHISHU_WORKBENCH_CATALOG_URL`。每个容器拥有各自的监听地址，不要通过平台代理暴露这些地址。已安装插件保存在用户 `DSH_HOME` 的 profile 中，临时仓库数据则从镜像重建。增加插件或修改版本需要重新构建镜像。若容器改为连接集群外的独立私有源，再按「放到另一台机器」一节设置全部三个变量。
