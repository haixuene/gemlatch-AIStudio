# Google AI Studio 官方 Function Calling 油猴桥接指南（GemLatch Bridge）

通过本方案，你可以在 **Google AI Studio (`https://aistudio.google.com`)** 中结合**官方原生 `Tools -> Function calling`** 与本地 GemLatch 沙箱工具（读文件、搜代码、精确补丁、受控命令执行、快照回滚、任务总线委派），**无需公网隧道，也无需 Gemini Web 开发者模式**。

## 架构概览

```text
Google AI Studio 页面（官方 Tools -> Function calling 原生卡片）
  ↕ Tampermonkey / Stay 油猴脚本（gemlatch-aistudio.user.js v0.2.6，支持桌面浮窗 + 手机底部抽屉 + 中英切换）
  ↕ 自动识别原生 Function Call 卡片 → 审批 → 调本机或局域网网关 → 填入 JSON 回执并提交
本地 GemLatch 网关（http://127.0.0.1:3006/bridge/*，可选 --allow-lan 供同 Wi-Fi 手机直连）
  ↕ 复用全部核心能力：SandboxPath / Redactor / WriteFence / Snapshot / ExecutionGuard / TaskBus
本地代码仓库
```

## 快速开始（官方 Function Calling 模式）

### 1. 启动本地 GemLatch 网关

- **云端构建（推荐，无需本机装 Rust）**：从 GitHub 仓库的 **Releases** 下载最新 Windows x86_64 ZIP 并解压，双击 `start-aistudio.bat`。启动菜单支持输入 `l` 开启局域网手机连接；如果端口被占用，会自动切换并显示实际地址。
  手动运行网关时可使用：
  ```powershell
  .\gemlatch.exe --root "D:\your\project" --port 3006
  ```
  手机连接需在命令末尾添加 `--allow-lan`，并仅在可信的同一 Wi-Fi 网络使用；HTTP 未加密，不要将端口转发到公网。
- **本地自行编译**：
  ```bash
  cargo build --release
  ./target/release/gemlatch --root /path/to/your/repo --port 3006
  ```

如需测试任务总线（供主 Agent 通过 `gemlatch task submit` 向 AI Studio 自动派发任务），加上 `--enable-delegate`。启动后会生成 43 位随机密钥 `secret.key`。

### 2. 安装油猴脚本并放开扩展权限

1. 在 Chrome / Edge 安装 **Tampermonkey**，打开 `chrome://extensions/` → **Tampermonkey 详情**：
   - **网站访问权限**：设为「在所有网站上」或手动添加 `https://aistudio.google.com/*`；
   - 开启 **允许运行用户脚本**（旧版 Chrome 为右上角「开发者模式」）；
   - 如用无痕窗口测小号，同时开启「在无痕模式下启用」。
2. **安装脚本（推荐直接复制源码，避免油猴「导入」不识别单文件）**：
   - 直接打开仓库根目录的 `gemlatch-aistudio.user.js` 全选复制（或运行 `npm run dev` 在 `http://127.0.0.1:3000` 点「复制脚本源码」）；
   - 在 Tampermonkey 点 **添加新脚本** → 全选覆盖粘贴 → `Ctrl + S` 保存，然后打开 `https://aistudio.google.com/prompts/new_chat`。

### 3. 导入官方 Function Declarations（3 秒完成）

1. 在右下角 **GemLatch AI Studio** 面板填入 `secret.key`，点击 **Connect & Sync**（首次连接在油猴弹窗中点「始终允许 `127.0.0.1`」）。
2. 确认模式为 **Mode: Official Function Calling (Recommended)**，点击 **Copy Declarations JSON**（网关 `/bridge/tools/declarations` 已自动把 Rust JSON Schema 展平为 AI Studio 兼容格式，去除 `$ref` / `$defs` / `additionalProperties`）。
3. 在 AI Studio 右侧栏开启 **Tools -> Function calling**，点 **Edit**，全选粘贴刚复制的 JSON 数组并点 **Save**。
4. （可选）展开顶部的 **System Instructions**，点击面板里的 **Inject System Prompt** 注入 GemLatch 仓库规范说明。

### 4. 开始使用

- 直接在 AI Studio 提问（如：“先看看这个仓库的结构，帮我定位并修复 xxx”）。
- 模型触发官方 **Function call** 卡片后：
  - **只读工具**（`workspace_snapshot`、`code_outline`、`code_search`、`batch_read`、`git_diff`）自动执行并把结构化 JSON 填入官方 **Function response** 框后自动提交；
  - **写入/执行类工具**（`safe_patch`、`scoped_exec`、`shell_exec`、`rollback_last`）默认在面板内弹出审批卡片（**Allow Once / Allow Writes (Session) / Deny**），确认后才真正执行。
- 如需立刻手动触发当前页面上的卡片，可直接点面板里的绿色 **Run Card Now**；若 Google 调整了 AI Studio 卡片结构，可在底部折叠栏点 **Probe DOM** 或 **Copy DOM Debug** 查看/导出脱敏结构信息并微调选择器（或临时切换为 `Auto` / `Text Protocol Only` 兜底模式）。

## 手机端与局域网连接（同 Wi-Fi）

1. **电脑端开启局域网模式**：在 `start-aistudio.bat` 菜单输入 `l` 开启局域网模式，或手动运行 `gemlatch --root "D:\your\project" --port 3006 --allow-lan`。启动后终端会打印手机连接地址（若弹出 Windows 防火墙，只允许「专用网络」访问）。端口冲突时使用启动器显示的实际端口。
2. **手机浏览器安装 `v0.2.6` 脚本**：iOS Safari 可使用 **Stay** / **Userscripts**，Android 可使用 **Edge / Kiwi + Tampermonkey**。
3. **手机端交互**：默认自动收起为带状态灯的悬浮按钮并避开 AI Studio 底部 `Chat | Preview | Code` 栏（支持按住上下拖动位置）；点击后以全宽底部抽屉展开、点击遮罩即可收起。将网关地址改为电脑终端显示的局域网地址并填入 `secret.key` 即可连接。
   局域网请求使用未加密 HTTP；只在可信 Wi-Fi 使用，勿在公共网络开启，也勿将端口转发到公网。

## 本地桥接接口一览

所有 `/bridge/*` 接口默认强制要求本机回环连接（显式开启 `--allow-lan` 后仅额外放行私有局域网客户端，公网与链路本地 IP 一律拒绝；MCP 端点及 `/health`、`/local/*`、`/abort` 始终仅限本机回环）、禁止代理转发头、校验 `Host` 与 `Origin` 白名单（允许无 Origin 或精确 `https://aistudio.google.com`；局域网模式额外接受 iOS 用户脚本管理器可能使用的 opaque `Origin: null`），并使用常量时间校验 `Authorization: Bearer <secret.key>`：

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/bridge/health` | `GET` | 查询网关版本、当前工作区、安全模式与功能开关 |
| `/bridge/tools` | `GET` | 获取完整 MCP 工具清单（含只读注解）及系统指令 |
| `/bridge/tools/declarations` | `GET` | 导出展平后的 AI Studio 官方 `FunctionDeclaration[]` JSON |
| `/bridge/tools/call` | `POST` | 执行指定工具（复用 `McpServer::guarded_call` 全链路超时、脱敏与隔离保护） |
| `/bridge/workspace` | `GET` / `POST` | 查看或热切换当前工作区根目录 |
| `/bridge/tasks` | `GET` | 查询当前委派任务状态（仅 `--enable-delegate` 时可用） |
| `/bridge/abort` | `POST` | 中止所有正在执行中的工具进程 |
