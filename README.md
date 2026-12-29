# Gitea Browser

![Gitea Browser](assets/store/cover.png)

**English**: This Orca plugin shows the pull requests, issues and project boards of a self-hosted Gitea server. It opens in the right sidebar or in a main tab, and it follows the layout of Orca's Tasks page. The interface is in Simplified Chinese only.

- Click "Gitea" in the status bar, or press `Mod+Alt+G`. Then enter the server URL and a token.
- The plugin can write to Gitea: comments, reviews, merges, labels and new issues. It can also start an Orca agent. A read-only token is sufficient to browse.
- The plugin replaces Orca's "open Tasks" action. You can turn this off in the Orca settings.
- This is an early version. The write actions and the agent start have automated tests with simulated servers only. Nobody confirmed them on a real Gitea server yet.

This is an unofficial plugin. Gitea and Orca do not make or endorse it.

---

非官方插件，与 Gitea 和 Orca 官方无关。这是早期版本：写入功能和启动 agent 只用模拟服务器测试过，还没有在真正的 Gitea 上确认。

以 Orca 内置“任务”页的布局，在右侧边栏或主面板标签页处理自建 Gitea 的 PR、Issue 和 Project。

点击状态栏右下角的“Gitea”（可在插件设置改到左侧或隐藏）、按 `Ctrl+Alt+G`，或在命令面板选择“打开 Gitea 任务”。第一次使用时输入网址和 token。

插件也会取代 Orca 内置的“打开任务”动作（快捷键、命令面板和菜单），可以在 Orca 的设置中关闭。左侧导航栏的“任务”按钮不受影响，仍然打开内置页。

默认打开在右侧边栏。在插件设置的“打开方式”中可以改成主面板标签页。

Orca 的主面板标签页必须对应一个文件，所以插件会在当前工作区放置一个空文件 `Gitea 任务`，并重复使用它，不会覆盖已有的文件。在 Git repo 里，它会显示为未跟踪的文件。Orca 不会告诉插件你正在看哪个 WSL 工作区，所以此时会打开在最近使用的 WSL 工作区，而且需要自己点一下标签页。标签页名称就是文件名，上方的路径栏由 Orca 显示，插件无法隐藏。

**主题**：右上角的调色板可以切换“跟随 Orca”或 Gitea 的浅色、深色外观。要让整个 Orca 换色，请在 Orca 的外观设置中选择“Gitea Light”或“Gitea Dark”。

- **列表**：Reviewer、Checks、merge 状态、变更行数。支持 `is:pr is:open author:@me label:bug` 这类查询、筛选面板和分页。
- **详情页**：Conversation、Checks、Files changed。可以 comment、review、merge、close，以及修改 Reviewers、Assignees 和 Labels。
- **新建 Issue**，以及**开始**：在选择的 Orca 工作区启动 agent，指示内容可以先修改。
- **Projects**：只读显示单个 repo 的 board。

侧边栏和主面板是同一个界面，较窄时表格会自动变成卡片。

## 限制

- Orca 不开放插件扩展内置的“任务”页，所以这是独立的标签页。
- Gitea 只能按“我”筛选 Reviewer。Draft、Merged 等 Gitea 不支持的条件由插件自行筛选，最多检查 500 项。
- 没有 inline comment（可以阅读，但不能新增），也不显示 PR 对应的 Orca 工作区。

## 安全

- token 存储在 Orca 的加密存储区，只发送到你连接的网址。获取头像时不附带 token，而且只获取同一台服务器的图片。
- 只接受 `https://`，不跟随重定向。证书验证保持开启，并额外信任操作系统的证书库。
- 浏览只需要只读 token。写入功能需要 `repository` 和 `issue` 的写入权限，加上 `user` 的读取权限。
- Merge 和 close 会先要求确认。Merge 时会附上你看到的 commit，如果之后有人 push，Gitea 会拒绝。
- “开始”会执行 Orca 自己的命令行工具，不经过 shell。Issue 文本不会变成命令或选项。

## 开发

`src/` 在 worker 中执行：`gitea.ts` 是传输层，`tasks.ts` 是任务页的读写，`orca-cli.ts` 启动 agent。`editor/` 是任务页界面。没有构建步骤。

```sh
orca plugin types .
orca plugin test .
orca plugin check .
```

主题颜色和标志来自 [Gitea](https://github.com/go-gitea/gitea)（MIT）。布局参考 [Orca](https://github.com/stablyai/orca)（MIT）。图标来自 [Lucide](https://lucide.dev)（ISC）。

许可证：[MIT](LICENSE)。第三方许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
