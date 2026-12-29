# Gitea Browser

![Gitea Browser](assets/store/cover.png)

**English**: This Orca plugin shows the pull requests, issues and project boards of a self-hosted Gitea server. It automatically discovers your `tea` CLI login and environment variables with zero manual configuration, integrates deeply with Orca workspaces, and follows Orca's native visual design. The interface is in Simplified Chinese only.

- Automatically reuses your local `tea` CLI config (`tea login add`) or `GITEA_TOKEN_<HOST>` / `GITEA_URL` + `GITEA_TOKEN` environment variables (manual URL/token entry stays available as a collapsed fallback).
- Deep Orca integration: auto-matches the focused workspace repository, links active Orca workspaces to PRs/Issues with one-click jumping, shows a live pending-review count in the status bar, syncs Orca editor typography and theme, and smartly selects matching workspaces/repos when starting an Agent.
- Wide **Split View** (toggleable with **Table View**), narrow 2-line **Feed** in the sidebar, collapsible grouped Checks, Composer-style comments, Unified/Split **Files changed** diff viewer with file filter and UTF-8 path decoding, and read-only Project boards.

This is an unofficial plugin. Gitea and Orca do not make or endorse it.

---

非官方插件，与 Gitea 和 Orca 官方无关。

面向 Orca 深度融合的自建 Gitea 客户端：自动复用本机 `tea` CLI 登录配置（无需手动填写网址和 Token），实时关联 Orca 工作区，并在右侧边栏与主面板标签页提供原生级视觉与交互体验。

## 使用方式

点击状态栏右下角的“Gitea”（可在插件设置改到左侧或隐藏）、按 `Mod+Alt+G`，或在命令面板选择“打开 Gitea 任务”。

### 零配置自动识别账号

插件启动时自动按以下顺序发现 Gitea 登录（只读，不落盘复制 Token）：

1. 本机 `tea` CLI 配置（`tea login add --name gitea --url https://git.example.com --token <TOKEN>`）：
   - macOS：`~/Library/Application Support/tea/config.yml`
   - Linux / XDG：`$XDG_CONFIG_HOME/tea/config.yml` 或 `~/.config/tea/config.yml`
   - Windows：`%APPDATA%\tea\config.yml` 或 `~/.config/tea/config.yml`
2. 环境变量：`GITEA_TOKEN_<HOST>`（覆盖对应 `tea` 登录的 Token），或同时设置 `GITEA_URL`（`https://`）与 `GITEA_TOKEN`。
3. 折叠的手动连接入口（仍加密存储在 Orca Secrets 中，作为备用）。

检测到多个登录时，可在右上角头像菜单中一键切换。

## Orca 原生融合亮点

- **工作区自动匹配仓库**：根据当前聚焦的 Orca 工作区 Git 远程地址自动筛选对应仓库（可在插件设置关闭）。
- **实时工作区关联胶囊**：通过 `交给 Agent` 启动的工作区或匹配分支的工作区会显示实时状态胶囊（`运行中` / `待确认` / `已完成`），点击直达对应 Orca 工作区。
- **状态栏待审计数**：状态栏按钮旁动态显示待你 Review 的开放 PR 数量（`Gitea · N`，可在插件设置关闭）。
- **编辑器排版与主题同步**：代码Diff 和 Markdown 代码块自动同步 Orca 编辑器的字体、字号、行高与连字设置；支持“跟随 Orca”及 Gitea 浅色/深色外观。
- **标签页状态记忆**：主面板标签页通过 `getViewState` / `setViewState` 独立记忆视图状态。
- **智能启动 Agent**：按“已关联工作区 → 匹配仓库当前工作区 → 匹配仓库 worktree → 远程/WSL”智能排序，支持选择打开方式（默认 / Chat / Terminal）及主流 Orca Agent。

## 功能与交互

- **双模宽屏视图 + 窄栏流式视图**：宽屏默认采用左 `370px` 列表 + 右详情的 **Split View**（支持展开全宽详情或一键切换 **Table View**）；窄侧边栏自动切换为清爽的双行 **Feed**。
- **快捷分类与搜索**：内置 `进行中` / `待我审` / `我创建的` / `已合并` / `指派给我` / `已关闭` / `全部` 一键筛选条，同时支持 `is:pr is:open author:@me label:bug` 高级查询语法与筛选面板。
- **详尽 PR / Issue 详情**：
  - 顶部精简操作栏（可复制 `repo / #num`、Review、Merge / Auto merge、交给 Agent、更多操作）
  - 内联可编辑属性条（Reviewers、Assignees、Labels；多选弹窗支持显式“应用 / 取消”，`Esc` 不误保存）
  - 折叠分组 Checks 卡片（有失败或运行中时自动展开）
  - 支持斜体、删除线、代码块语言标识及一键复制的安全 Markdown 渲染（零 `innerHTML`）
  - 底部 Composer 式评论框，支持 `⌘↵` / `Ctrl+Enter` 提交与草稿记忆
- **Files changed Diff 查看器**：支持 **Unified / Split** 切换、文件名筛选、全部展开/折叠、一键复制路径及 Git 中文 UTF-8 八进制路径解码。
- **键盘导航**：`j`/`k`（或 `↑`/`↓`）切换列表、`Enter` 打开详情、`Esc` 返回、`r` 刷新、`c` 新建 Issue、`⌘F`/`Ctrl+F` 聚焦搜索。
- **Projects 看板**：只读显示仓库看板与列颜色标识，支持一键交给 Agent。

## 安全

- 只读复用 `tea` 配置和环境变量，不另行落盘保存 Token，不返回前端、不写入日志。
- 仅接受 `https://`，不跟随重定向，保持严格 TLS 校验并额外信任操作系统证书库。
- 头像由 worker 同源代理，不附带 Token，仅允许安全图片魔数（排除 SVG）。
- 外链跳转前严格校验 `http:` / `https:` / `mailto:` 协议。
- Markdown 仅构造纯文本 DOM 节点，零 `innerHTML`。
- 启动 Agent 仅通过 `execFile` 调用 Orca CLI，不经过 shell；默认提示词包含防 Prompt Injection 说明。

## 开发

零运行时 npm 依赖，无构建步骤：

```sh
orca plugin types .
orca plugin test .
orca plugin check .
orca plugin validate . --json
```

主题颜色和标志来自 [Gitea](https://github.com/go-gitea/gitea)（MIT）。布局参考 [Orca](https://github.com/stablyai/orca)（MIT）。图标来自 [Lucide](https://lucide.dev)（ISC）。

许可证：[MIT](LICENSE)。第三方许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
