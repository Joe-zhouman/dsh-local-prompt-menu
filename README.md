# dsh-local-prompt-menu

给 DeepSeek Harness（dsh）的输入框加一个可搜索的常备提示词库。

输入框工具条左侧多一个「提示词」按钮；点开是带搜索的浮层，选中一条就把内容插入到按下按钮前的光标位置（有选区时整段替换选区）。提示词存在 **`<DSH_HOME>/prompt-menu/prompts.yml`** 这个文件里，设置页里增删改；不再写进 profile 的 `cordis.patch.yml`。

| 项 | 值 |
|---|---|
| 类型 | dsh profile bundle（host + web client） |
| 包名 / 版本 | `dsh-local-prompt-menu` 0.2.0 |
| 运行时依赖 | 无（宿主半区把 `@deepseek-ai/schemastery` 与 `js-yaml` 内联进产物） |
| 预构建产物 | `lib/index.js`（host，ESM）与 `lib/client.js`（浏览器 CJS factory）随仓库提交，从 git 安装即可用 |
| 数据文件 | `<DSH_HOME>/prompt-menu/prompts.yml`（清单见「配置」） |
| 配置落点 | profile `cordis.patch.yml` 里只剩 `- id: local-prompt-menu` 一行，不再带提示词 |
| 兼容性 | 按 dsh 0.2.2 的客户端契约实现（见「兼容性」） |

安装步骤见 [INSTALL.md](INSTALL.md)；本文件是功能、配置与开发说明。

## 它做什么

| 位置 | 行为 |
|---|---|
| 输入框工具条左侧 | 28 px 圆形「提示词」按钮，图标是三条横线，和旁边工具按钮同高 |
| 点开 | 宽 340 px 的浮层锚定在按钮上方，视口边缘自动收窄；顶部是搜索框，下面按文件里的顺序列出提示词 |
| 选中一条 | 插入到打开浮层时捕获的光标位置；浮层关闭，焦点交还输入框 |
| 搜索 | 标题与内容一起匹配，不区分大小写；`↑` `↓` 在结果间移动，回车选中当前聚焦项（没有聚焦项时选第一条） |
| 设置 → 提示词菜单 | 增删改提示词：标题 + 内容，可随时保存；内容为空的行不写入。下面同时显示数据文件路径 |
| 空库 / 无匹配 | 浮层里直接提示「到设置里添加」或「没有匹配的提示词」，不弹错误 |
| 全新安装 | 首次启动把示例库写入数据文件，菜单开箱即有内容，之后可改可删 |

标题只影响菜单里显示的名字；标题留空时显示内容的首行（截断到 48 字）。

## 配置

提示词是插件自己的数据，存在文件里；profile 配置里只有那一行注册条目。

| 项 | 值 |
|---|---|
| 文件 | `<DSH_HOME>/prompt-menu/prompts.yml`；`DSH_HOME` 未设时是 `~/.dsh/prompt-menu/prompts.yml` |
| 格式 | 一个 YAML 列表，列表顺序就是菜单顺序；每条只有 `title`（可空）与 `text`（必填） |
| 写入者 | 设置页（浏览器半区经插件自己的 HTTP 路由整表保存）、手工编辑、任意脚本 |
| 生效时机 | 菜单每次打开时重读文件；外部编辑器改完，重新点开按钮就能看到，不用重启宿主 |
| 上限 | 500 条；单条 `text` 64 KiB；整个文件 2 MiB |

```yaml
- title: 代码审查
  text: 请审查这段代码，重点看边界条件与错误处理。
- title: 翻译成中文
  text: |-
    把下面的内容翻译成中文，保留原有格式。
```

仓库里带了一份[示例提示词库](examples/prompts.yml)（作者的常用提示词，覆盖需求澄清、证据核验、流程核对、重构审计等），它也是全新安装时写入的初始内容：文件不存在、且没有旧 `config.prompts` 时，首次启动会把它们写成普通条目——可以改、可以删，不是只读覆盖层。已有文件不会被改动；把文件删掉后重启会重新写入示例，想要空库就把文件内容写成 `[]`。只想要其中几条时，把条目追加到自己的文件里即可。

文件不存在时列表为空；写入（保存）会原子替换整个文件。宿主半区只在内存里缓存这份列表（按文件 mtime/size 判断是否过期），没有别的持久化。

### 从 0.1 升级（提示词原先写在 profile 配置里）

0.1 把提示词写在 profile 的 `cordis.patch.yml` 的 `config.prompts`。0.2 起：

- 文件不存在、而旧 `config.prompts` 里还有提示词时，它会作为**回退**显示，设置页会提示「当前列表来自旧配置」。
- 在设置页保存一次，整表写进 `prompts.yml`，从此外部文件是唯一真源；patch 里的 `config.prompts` 可以删掉，不删也不再生效。
- 想手工搬家：把旧列表照上面的格式抄进 `prompts.yml`，再删掉 patch 里那一行的 `config` 块。

## 仓库结构

| 文件 | 作用 |
|---|---|
| `index.mjs` | 宿主半区入口：解析数据目录、创建 store、注册插件路由 |
| `src/store.mjs` | 提示词文件的读写：校验、YAML 往返、原子写、按 mtime/size 缓存、旧 Config 回退 |
| `src/seed.mjs` | 全新安装时把示例库写进数据文件 |
| `src/seed-data.mjs` | 由 `scripts/build-seed.mjs` 从 `examples/prompts.yml` 生成，不要手改 |
| `scripts/build-seed.mjs` | 从 `examples/prompts.yml` 重新生成 `src/seed-data.mjs`（构建时自动跑） |
| `src/routes.mjs` | 唯一路由 `GET/POST /plugins/prompt-menu/prompts`；每个请求先过 loopback 校验 |
| `src/guard.mjs` | 路由的信任规则：只接受 loopback Host（与 `dsh-soul-presets` 同一套规则，各自保留） |
| `src/contract.mjs` | 宿主与浏览器半区共用的路由路径 |
| `src/client-state.mjs` | 浏览器半区的取数 store：解码响应、`refresh`、整表 `save` |
| `src/client.js` | 浏览器半区：工具条按钮、搜索浮层、设置页编辑器、样式 |
| `src/settings.mjs` | schemastery 配置：只剩旧 `prompts` 回退字段 |
| `lib/` | 预构建产物，profile 实际加载的就是这两个文件 |
| `examples/prompts.yml` | 示例提示词库，也是全新安装写入的初始内容 |
| `test/` | 产物冒烟（`smoke.mjs`）、store / 路由 / 客户端 store / 示例库 / 宿主半区的单元与集成测试 |
| `cordis.patch.yml` | bundle 自带的补丁：把 `id: local-prompt-menu` 插进 profile 配置树 |
| `tsdown.config.mjs` | 双 pass 构建配置（host ESM + client CJS factory） |

宿主半区现在做三件事：定位数据目录、缓存并读写 `prompts.yml`、对外提供读/写路由。浏览器半区不碰文件系统，它把列表整表 POST 给宿主；设置页和浮层共用同一份内存快照。

浏览器半区不打包 `react` / `react-dom` / `@deepseek-ai/dsh-client-ui-primitives`：这些由 dsh 的模块表提供，内联会得到第二份 React 实例，样式也对不上。

## 构建（改源码时）

仓库必须放在 dsh 检出内：构建脚本取 `../../node_modules/tsdown`，`devDependencies` 里的 `@deepseek-ai/schemastery` 指向 `../../vendor/schemastery`（这个包只随 dsh 检出分发）。放在 dsh 检出下的任意位置即可。

```sh
pnpm install          # 只为构建装依赖
pnpm run build        # tsdown 双 pass → lib/index.js、lib/client.js、lib/client.js.map
pnpm test             # 产物冒烟 + 单元测试
```

`lib/` 与 `src/` 必须同一次提交：profile 装好后只运行 `lib/`，不读 `src/`。改完源码记得重跑构建；`file:` 依赖按 spec 判等、不比内容，换产物后还要重装（见 INSTALL.md「本地开发」）。

`js-yaml` 是宿主半区唯一的运行时依赖，构建时内联进 `lib/index.js`，profile 的 `node_modules` 因此不需要解析它。

Node 版本跟 dsh 一致（24.x）。如果构建在受限会话里被拒写，先确认 `lib/` 目录可写。

## 兼容性

客户端半区依赖的 dsh 客户端面（不是公开稳定 API，dsh 升级可能漂移）：

- 槽位：`conversation.input.left`（工具条按钮，注入 `inputActions`、`sessionId`）、`settings.section`（设置页分节）
- 服务：`ctx.slots`、`ctx.locale`、`ctx.effect`（宿主半区另需 `ctx.webServer`）
- 输入动作：`inputActions.captureInsertion()` 返回的片段（带草稿版本号）与 `inputActions.insertText(text, span)`
- 组件：`@deepseek-ai/dsh-client-ui-primitives` 的 `Button`、`Input`、`MenuItemButton`、`MenuSurface`

当前按 dsh 0.2.2（0.2.2-rc.5）实现并在该版本验证。dsh 大版本升级后如果按钮消失、浮层不出现或插入位置错乱，先停用插件退回原生输入框，再按 INSTALL.md 的常见问题逐项核对。

## 已知限制

- 浮层始终挂在按钮上：滚动页面或者滚动浮层自己的列表都不会关掉它（每次滚动重新测量按钮位置）；窗口缩放会直接关掉。
- 选中提示词后把焦点还给输入框（`conversation.input.for(actx).focus()`）；拿不到会话作用域时焦点停在按钮上，再点一下输入框即可。
- 弹层里的搜索框在 `role="menu"` 容器内，屏幕阅读器对「菜单里的文本框」支持一般。
- 同一 `DSH_HOME` 下的所有 profile 共用一份 `prompts.yml`；换机器时拷这个文件即可。
- 设置页保存是整表覆盖：两处同时编辑同一个文件时，后保存的赢；手工编辑时保留 dsh 的菜单顺序即可。
- 文件被外部程序改坏（YAML 解析失败）时，插件记一条警告并按空列表工作，不会让宿主加载失败；修好文件再点开菜单即恢复。

## 许可

[MIT](LICENSE)。
