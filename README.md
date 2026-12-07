# dsh-local-prompt-menu

给 DeepSeek Harness（dsh）的输入框加一个可搜索的常备提示词库。

输入框工具条左侧多一个「提示词」按钮；点开是带搜索的浮层，选中一条就把内容插入到按下按钮前的光标位置（有选区时整段替换选区）。提示词本身在 **设置 → 提示词菜单** 里增删改，保存写进当前 profile 的 `cordis.patch.yml`。

| 项 | 值 |
|---|---|
| 类型 | dsh profile bundle（host + web client） |
| 包名 / 版本 | `dsh-local-prompt-menu` 0.1.0 |
| 运行时依赖 | 无（宿主半区把 `@deepseek-ai/schemastery` 内联进产物） |
| 预构建产物 | `lib/index.js`（host，ESM）与 `lib/client.js`（浏览器 CJS factory）随仓库提交，从 git 安装即可用 |
| 配置落点 | `<DSH_HOME>/profiles/<profile>/cordis.patch.yml` 里 `- id: local-prompt-menu` 行的 `config.prompts` |
| 兼容性 | 按 dsh 0.2.2 的客户端契约实现（见「兼容性」） |

安装步骤见 [INSTALL.md](INSTALL.md)；本文件是功能、配置与开发说明。

## 它做什么

| 位置 | 行为 |
|---|---|
| 输入框工具条左侧 | 28 px 圆形「提示词」按钮，图标是三条横线，和旁边工具按钮同高 |
| 点开 | 宽 340 px 的浮层锚定在按钮上方，视口边缘自动收窄；顶部是搜索框，下面按存储顺序列出提示词 |
| 选中一条 | 插入到打开浮层时捕获的光标位置；浮层关闭，焦点交还输入框 |
| 搜索 | 标题与内容一起匹配，不区分大小写；`↑` `↓` 在结果间移动，回车选中当前聚焦项（没有聚焦项时选第一条） |
| 设置 → 提示词菜单 | 增删改提示词：标题 + 内容，可随时保存；内容为空的行不写入 |
| 空库 / 无匹配 | 浮层里直接提示「到设置里添加」或「没有匹配的提示词」，不弹错误 |

标题只影响菜单里显示的名字；标题留空时显示内容的首行（截断到 48 字）。

## 配置

提示词列表就是插件条目自己的 `Config`，没有另开存储：

- 设置页通过 `ctx.configForms` 读写 `local-prompt-menu` 这一条目，保存时**整表覆盖** `prompts`，不做逐条 merge。
- 持久化由 dsh 的 Loader 负责：保存后写入当前 profile 的 `cordis.patch.yml`，同时热更新到已打开的客户端，不需要重载页面。
- 想手改也行，直接在 profile 的 `cordis.patch.yml` 里写同名行：

```yaml
- id: local-prompt-menu
  name: dsh-local-prompt-menu
  config:
    prompts:
      - title: 代码审查
        text: 请审查这段代码，重点看边界条件与错误处理。
      - title: 翻译成中文
        text: 把下面的内容翻译成中文，保留原有格式。
```

字段只有两个：`title`（菜单显示名，可空）与 `text`（要插入的内容，必填）。整条 `prompts` 表被声明为 volatile，改动即时生效。

## 仓库结构

| 文件 | 作用 |
|---|---|
| `index.mjs` | 宿主半区入口：只声明 `Config`（提示词表），`apply()` 是空的——没有宿主侧行为 |
| `src/settings.mjs` | schemastery 配置：`prompts: { title, text }[]`，整表 volatile |
| `src/client.js` | 浏览器半区：工具条按钮、搜索浮层、设置页编辑器、样式 |
| `lib/` | 预构建产物，profile 实际加载的就是这两个文件 |
| `test/smoke.mjs` | 产物冒烟：加载 `lib/`，校验宿主 Config 与客户端两个注册面 |
| `cordis.patch.yml` | bundle 自带的补丁：把 `id: local-prompt-menu` 插进 profile 配置树 |
| `tsdown.config.mjs` | 双 pass 构建配置（host ESM + client CJS factory） |

宿主半区为什么存在：dsh 的 bundle 需要一个包入口，浏览器半区的配置表单也要有一个宿主 `Config` 可投影。所以宿主只剩一张表，真正干活的都在客户端。

浏览器半区不打包 `react` / `react-dom` / `@deepseek-ai/dsh-client-ui-primitives`：这些由 dsh 的模块表提供，内联会得到第二份 React 实例，样式也对不上。

## 构建（改源码时）

仓库必须放在 dsh 检出内：构建脚本取 `../../node_modules/tsdown`，`devDependencies` 里的 `@deepseek-ai/schemastery` 指向 `../../vendor/schemastery`（这个包只随 dsh 检出分发）。放在 `.local-deploy/` 或 dsh 检出下的任意位置即可。

```sh
pnpm install          # 只为构建装依赖
pnpm run build        # tsdown 双 pass → lib/index.js、lib/client.js、lib/client.js.map
pnpm test             # 产物冒烟
```

`lib/` 与 `src/` 必须同一次提交：profile 装好后只运行 `lib/`，不读 `src/`。改完源码记得重跑构建；`file:` 依赖按 spec 判等、不比内容，换产物后还要重装（见 INSTALL.md「本地开发」）。

Node 版本跟 dsh 一致（24.x）。如果构建在受限会话里被拒写，先确认 `lib/` 目录可写。

## 兼容性

客户端半区依赖的 dsh 客户端面（不是公开稳定 API，dsh 升级可能漂移）：

- 槽位：`conversation.input.left`（工具条按钮，注入 `inputActions`、`sessionId`）、`settings.section`（设置页分节）
- 服务：`ctx.slots`、`ctx.configForms`、`ctx.locale`、`ctx.effect`
- 输入动作：`inputActions.captureInsertion()` 返回的片段（带草稿版本号）与 `inputActions.insertText(text, span)`
- 组件：`@deepseek-ai/dsh-client-ui-primitives` 的 `Button`、`Input`、`MenuItemButton`、`MenuSurface`

当前按 dsh 0.2.2（0.2.2-rc.5）实现并在该版本验证。dsh 大版本升级后如果按钮消失、浮层不出现或插入位置错乱，先停用插件退回原生输入框，再按 INSTALL.md 的常见问题逐项核对。

## 已知限制

- 浮层锚定在打开时的按钮位置：窗口滚动或缩放会直接关掉它，而不是跟着走。
- 选中提示词后把焦点还给输入框（`conversation.input.for(actx).focus()`）；拿不到会话作用域时焦点停在按钮上，再点一下输入框即可。
- 弹层里的搜索框在 `role="menu"` 容器内，屏幕阅读器对「菜单里的文本框」支持一般。
- 提示词存在 profile 配置里，因此只属于那个 profile；换 profile 或换机器要自己搬 `config.prompts`。
- 设置页保存是整表覆盖：两个页面同时编辑同一个 profile 时，后保存的赢。

## 许可

[MIT](LICENSE)。
