# 安装 dsh-local-prompt-menu

这是 dsh 的 profile bundle：装进 web 或 desktop profile 后**完全重启**宿主，输入框工具条左侧就会出现「提示词」按钮。预构建的 `lib/` 随仓库提交，从 git 安装不需要自己构建。

## 前置条件

- 可用的 dsh 运行时：源码检出（`pnpm dsh …`）或安装版 DeepSeek Harness 桌面应用，Node 24.x
- 机器能访问 github.com（从 git 安装，不经 npm registry）
- 没有运行时依赖；宿主半区已把 schemastery 与 `js-yaml` 内联进产物，不需要另外安装 `@deepseek-ai/*`

## 桌面端（安装版应用）

1. 打开 设置 → 插件 → 添加插件。
2. 填 git 地址 `https://github.com/Joe-zhouman/dsh-local-prompt-menu.git`，确认安装。
3. 装完确认插件出现在 `dsh.profile.bundles` 里（安装器默认会加，并自动启用）。包自带的 `cordis.patch.yml` 会插入 `id: local-prompt-menu` 那一行，不需要手写。
4. **完全退出应用**（含托盘里残留的进程）再重开。profile 补丁只在启动时加载。

桌面 profile 由 Electron 独占，`dsh plugin` CLI 会拒绝它；应用内插件面板是桌面端唯一入口。

## web profile（CLI）

```sh
dsh plugin --profile web add "github:Joe-zhouman/dsh-local-prompt-menu"
# 等价写法：git+https://github.com/Joe-zhouman/dsh-local-prompt-menu.git
```

然后按本机部署方式重启 web 服务（例如 `start-web.cmd`）。页面刷新不够：插件在服务启动时加载。

不用 `dsh plugin` 而手工装时，改两处再在 profile 目录跑 `pnpm install`：

```json
{
  "dependencies": { "dsh-local-prompt-menu": "github:Joe-zhouman/dsh-local-prompt-menu" },
  "dsh": { "profile": { "bundles": [ "…", "dsh-local-prompt-menu" ] } }
}
```

`bundles` 顺序决定配置层叠顺序，放在已有插件之后即可。

## 本地开发（file: 依赖）

改源码、看效果时用 `file:` 依赖，源码目录不必复制：

```sh
# profile 目录（web 或 desktop）
pnpm add "dsh-local-prompt-menu@file:/path/to/prompt-menu-plugin"
```

同时把 `dsh-local-prompt-menu` 追加到 profile `package.json` 的 `dsh.profile.bundles`。desktop profile 不接受 CLI，需在应用退出后于 profile 目录直跑 pnpm。

改完源码重新构建（仓库须在 dsh 检出内，见 README「构建」）：

```sh
pnpm run build && pnpm test
```

`file:` 依赖按 spec 判等、不比内容，所以换产物后必须重装一次，否则 profile 里跑的还是旧副本：

```sh
pnpm remove dsh-local-prompt-menu && pnpm add "dsh-local-prompt-menu@file:/path/to/prompt-menu-plugin"
```

然后完全重启宿主。

## 验证安装

1. 重启后打开任意会话：输入框工具条左侧应有 28 px 的「提示词」按钮（三条横线图标），悬停显示「提示词」。
2. 设置页左侧应有「提示词菜单」一节，标题下方是说明文字、数据文件路径和「新增一条」按钮；全新安装时列表里已经有 8 条示例，可以直接点开菜单使用。
3. 在设置页加一条提示词并保存，回到会话点按钮：浮层里应能看到它，点选后内容插到光标处。
4. 浏览器 DevTools → Network 里有 `dsh-local-prompt-menu/client.js` 请求且为 200；服务日志没有该插件的激活错误。

## 升级

- 应用内插件面板 / 重新 `dsh plugin add` 同一地址，然后完全重启。
- `file:` 依赖按上一节「删除再重装」。
- 从 0.1 升级：提示词原先在 profile 的 `cordis.patch.yml`（`config.prompts`）。0.2 读 `<DSH_HOME>/prompt-menu/prompts.yml`；文件不存在时旧配置仍作为回退显示，设置页保存一次即迁到文件，之后以文件为准（详见 README「从 0.1 升级」）。
- 全新安装（没有数据文件、也没有旧配置）首次启动会写入 8 条示例；它们就是普通条目，可以改、可以删。

## 卸载

- 桌面端：设置 → 插件，停用或移除后重启。
- web：`dsh plugin --profile web remove dsh-local-prompt-menu`，然后重启服务。
- 手工安装的：从 profile `package.json` 的 `dependencies` 与 `dsh.profile.bundles` 删掉 `dsh-local-prompt-menu`，profile 目录跑 `pnpm install`。

移除后按钮和设置分节一起消失。**提示词仍留在 `<DSH_HOME>/prompt-menu/prompts.yml`**，想连数据一起清掉就删这个文件（或整个 `prompt-menu` 目录）；patch 里只剩 `- id: local-prompt-menu` 两行，可一并删除。

## 常见问题

**装完输入框没有多按钮。** 依次确认：`dsh-local-prompt-menu` 在 `dsh.profile.bundles` 里；宿主确实**完全**重启过（桌面端关窗口不算，托盘里要退干净）；profile 的 `node_modules/dsh-local-prompt-menu/lib/index.js` 与 `lib/client.js` 存在；日志里没有该条目的激活错误。

**页面刷新后没变化。** 插件只在宿主启动时加载；web profile 要重启 `dsh web` 进程，桌面端要重开应用。

**设置页显示「读取提示词失败」。** 浏览器半区拿不到 `GET /plugins/prompt-menu/prompts` 的应答：确认宿主已完全重启、profile 的 `node_modules/dsh-local-prompt-menu/lib/` 已是 0.2 产物、日志里没有该插件路由的注册错误；刷新页面后点「重试」。

**保存后提示词丢了。** 保存是整表覆盖 `prompts.yml`：两处同时编辑时后保存的赢。保存失败时设置页会保留草稿并给出错误；文件在 `<DSH_HOME>/prompt-menu/prompts.yml`，可以直接查看。

**手改 `prompts.yml` 后菜单没变化。** 菜单每次打开都会重读文件；如果仍是旧的，先确认改的是宿主实际使用的 `DSH_HOME`，再确认 YAML 能解析——解析失败时插件记一条警告并按空列表工作，不会让宿主加载失败。

**数据文件写坏或想重置。** 文件是唯一真源：备份后写成 `[]` 即可回到空库；直接把文件删掉再重启，插件会重新写入 8 条示例。旧 `config.prompts` 若还留在 patch 里，会重新作为回退显示。

**不想要那 8 条示例。** 在设置页删掉即可；想一开始就没有，把数据文件内容改成 `[]` 并重启。

**插入位置不对或没插入。** 插入用的是打开浮层那一刻捕获的光标片段（带草稿版本号）；如果宿主判定草稿已经变化，会回退到当前选区再试一次，仍失败就不插入。此时把光标放好、重新点按钮即可。

**dsh 升级后按钮或浮层异常。** 客户端半区复刻了 dsh 的槽位、配置表单与输入动作契约（见 README「兼容性」），dsh 升级可能使它漂移。先停用插件退回原生输入框，再按 README 的契约清单核对。
