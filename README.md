# dsh-local-prompt-menu

给 DeepSeek Harness（dsh）的输入框加一个**可分类、可拖拽排序、可实时预览结果**的常备提示词库。

输入框工具条左侧多一个「提示词」按钮；点开是带搜索与分类筛选的分组浮层，选中一条就把内容插入到按下按钮前的光标位置（有选区时整段替换选区）。提示词和分类顺序存在 **`<DSH_HOME>/prompt-menu/prompts.yml`** 里，设置页里统一管理分类、拖拽排序、实时预览菜单结果与编辑条目，不再写进 profile 的 `cordis.patch.yml`。

| 项 | 值 |
|---|---|
| 类型 | dsh profile bundle（host + web client） |
| 包名 / 版本 | `dsh-local-prompt-menu` 0.4.0 |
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
| 点开浮层 | 宽 360 px 的浮层锚定在按钮上方，视口边缘自动收窄；顶部是搜索框，多于一个分组时显示分类快捷筛选条，下面按分类与顺序列出提示词 |
| 选中一条 | 插入到打开浮层时捕获的光标位置；浮层关闭，焦点交还输入框 |
| 搜索与键盘 | 标题、分类名与内容一起匹配，不区分大小写；`↑` `↓` 在结果间移动，回车选中当前项（搜索框内回车选第一条） |
| 设置 → 分类与菜单顺序 | 新建、改名、删除分类（删除分类不会删除条目，条目自动移入「未分类」）；拖动左侧 `⋮⋮` 手柄（或聚焦按 `↑` `↓` / 点上下箭头）调整分类在菜单栏中的显示顺序；支持一键将该分类下条目按标题排序 |
| 设置 → 菜单栏预览与排序结果 | 与真实输入框菜单栏同管线的实时预览卡片：拖动条目左侧 `⋮⋮` 手柄可在分类内调整顺序，也可跨分类拖放到其他分组或分类标题上（含空分类拖放区），实时看到最终排序后的菜单效果；点击编辑图标可定位到对应条目 |
| 设置 → 提示词内容编辑 | 按分类折叠管理条目，支持关键字/分类筛选、在指定分类下新增、修改标题/所属分类/正文与删除；底部吸底保存栏显示未保存状态、支持放弃修改，离开未保存页面前会先提醒 |
| 空库 / 无匹配 | 浮层里直接提示「到设置里添加」或「没有匹配的提示词」，不弹错误 |
| 全新安装 | 首次启动把带分类的示例库写入数据文件，菜单开箱即有内容，之后可改可删 |

标题只影响菜单里显示的名字；标题留空时显示内容的首行（截断到 48 字）。

## 配置

提示词和分类顺序是插件自己的数据，存在文件里；profile 配置里只有那一行注册条目。

| 项 | 值 |
|---|---|
| 文件 | `<DSH_HOME>/prompt-menu/prompts.yml`；`DSH_HOME` 未设时是 `~/.dsh/prompt-menu/prompts.yml` |
| 格式 | 支持结构化写法 `{ categories, prompts }`（带分类时自动写出）与兼容旧版的扁平列表 `[ { title, text, category? } ]` |
| 写入者 | 设置页（浏览器半区经插件自己的 HTTP 路由整库保存）、手工编辑、任意脚本 |
| 生效时机 | 菜单每次打开时重读文件；外部编辑器改完，重新点开按钮就能看到，不用重启宿主 |
| 上限 | 500 条提示词；100 个分类；单条 `text` 64 KiB；整个文件 2 MiB |

带分类的写法（`categories` 决定分类顺序，`prompts` 顺序决定同分类下的条目顺序）：

```yaml
categories:
  - 日常流程
  - 代码审查
prompts:
  - title: 交接工作
    category: 日常流程
    text: /handoff
  - title: 代码审查
    category: 代码审查
    text: 请审查这段代码，重点看边界条件与错误处理。
```

不建分类时也完全兼容旧版扁平列表（此时菜单栏不显示多余的「未分类」标题）：

```yaml
- title: 代码审查
  text: 请审查这段代码，重点看边界条件与错误处理。
- title: 翻译成中文
  text: |-
    把下面的内容翻译成中文，保留原有格式。
```

仓库里带了一份[示例提示词库](examples/prompts.yml)（20 条常用提示词，分为「日常流程」「需求与澄清」「排查与核验」「重构与治理」4 个分类），它也是全新安装时写入的初始内容：文件不存在、且没有旧 `config.prompts` 时，首次启动会把它们写成普通条目——可以改、可以删、可以重新分类与排序。已有文件不会被改动；把文件删掉后重启会重新写入示例，想要空库就把文件内容写成 `[]`。

文件不存在时列表为空；写入（保存）会原子替换整个文件。宿主半区只在内存里缓存这份库（按文件 mtime/size 判断是否过期），没有别的持久化。

### 从 0.1 升级（提示词原先写在 profile 配置里）

0.1 把提示词写在 profile 的 `cordis.patch.yml` 的 `config.prompts`。0.2 起：

- 文件不存在、而旧 `config.prompts` 里还有提示词时，它会作为**回退**显示，设置页会提示「当前列表来自旧配置」。
- 在设置页保存一次，整库写进 `prompts.yml`，从此外部文件是唯一真源；patch 里的 `config.prompts` 可以删掉，不删也不再生效。
- 0.2/0.3 的无分类 `prompts.yml` 无需迁移，升级后直接可读，在设置页新增分类并保存后自动写为带分类格式。

## 仓库结构

| 文件 | 作用 |
|---|---|
| `index.mjs` | 宿主半区入口：解析数据目录、创建 store、注册插件路由 |
| `src/pipeline.mjs` | 纯数据变换管线：分类管理、分组构建、搜索过滤、拖拽排序、按标题排序（浮层与设置页预览共用） |
| `src/store.mjs` | 提示词文件的读写：校验、扁平/分组 YAML 往返、原子写、按 mtime/size 缓存、旧 Config 回退 |
| `src/seed.mjs` | 全新安装时把示例库写进数据文件 |
| `src/seed-data.mjs` | 由 `scripts/build-seed.mjs` 从 `examples/prompts.yml` 生成，不要手改 |
| `scripts/build-seed.mjs` | 从 `examples/prompts.yml` 重新生成 `src/seed-data.mjs`（构建时自动跑） |
| `src/routes.mjs` | 唯一路由 `GET/POST /plugins/prompt-menu/prompts`；每个请求先过 loopback 校验 |
| `src/guard.mjs` | 路由的信任规则：只接受 loopback Host（与 `dsh-soul-presets` 同一套规则，各自保留） |
| `src/contract.mjs` | 宿主与浏览器半区共用的路由路径 |
| `src/client-state.mjs` | 浏览器半区的取数 store：解码响应、`refresh`、整库 `save` |
| `src/client-preview.js` | 设置页折叠容器、CommitInput 与实时菜单栏预览（含拖拽与键盘排序） |
| `src/client-settings.js` | 设置页：分类与菜单顺序、实时预览、按分类折叠的条目编辑器、吸底保存栏与离开保护 |
| `src/client.js` | 浏览器半区入口：工具条按钮、分组搜索浮层、样式与插槽注册 |
| `src/settings.mjs` | schemastery 配置：只剩旧 `prompts` 回退字段 |
| `lib/` | 预构建产物，profile 实际加载的就是这两个文件 |
| `examples/prompts.yml` | 带分类的示例提示词库，也是全新安装写入的初始内容 |
| `test/` | 产物冒烟（`smoke.mjs`）、纯管线 / store / 路由 / 客户端 store / 示例库 / 宿主半区的单元与集成测试 |
| `cordis.patch.yml` | bundle 自带的补丁：把 `id: local-prompt-menu` 插进 profile 配置树 |
| `tsdown.config.mjs` | 双 pass 构建配置（host ESM + client CJS factory） |

## 构建（改源码时）

仓库必须放在 dsh 检出内：构建脚本取 `../../node_modules/tsdown`，`devDependencies` 里的 `@deepseek-ai/schemastery` 指向 `../../vendor/schemastery`（这个包只随 dsh 检出分发）。放在 dsh 检出下的任意位置即可。

```sh
pnpm install          # 只为构建装依赖
pnpm run build        # build-seed + tsdown 双 pass → lib/index.js、lib/client.js、lib/client.js.map
pnpm test             # 产物冒烟 + 单元测试
```

`lib/` 与 `src/` 必须同一次提交：profile 装好后只运行 `lib/`，不读 `src/`。改完源码记得重跑构建；`file:` 依赖按 spec 判等、不比内容，换产物后还要重装（见 INSTALL.md「本地开发」）。

## 兼容性

客户端半区依赖的 dsh 客户端面（不是公开稳定 API，dsh 升级可能漂移）：

- 槽位：`conversation.input.left`（工具条按钮，注入 `inputActions`、`sessionId`）、`settings.section`（设置页分节）
- 服务：`ctx.slots`、`ctx.locale`、`ctx.effect`（宿主半区另需 `ctx.webServer`）
- 输入动作：`inputActions.captureInsertion()` 返回的片段（带草稿版本号）与 `inputActions.insertText(text, span)`
- 组件：`@deepseek-ai/dsh-client-ui-primitives` 的 `Button`、`Input`、`MenuItemButton`、`MenuSurface`

## 已知限制

- 浮层始终挂在按钮上：滚动页面或者滚动浮层自己的列表都不会关掉它（每次滚动重新测量按钮位置）；窗口缩放会直接关掉。
- 选中提示词后把焦点还给输入框（`conversation.input.for(actx).focus()`）；拿不到会话作用域时焦点停在按钮上，再点一下输入框即可。
- 同一 `DSH_HOME` 下的所有 profile 共用一份 `prompts.yml`；换机器时拷这个文件即可。
- 设置页保存是整库覆盖：两处同时编辑同一个文件时，后保存的赢。
- 文件被外部程序改坏（YAML 解析失败）时，插件记一条警告并按空列表工作，不会让宿主加载失败；修好文件再点开菜单即恢复。

## 许可

[MIT](LICENSE)。
