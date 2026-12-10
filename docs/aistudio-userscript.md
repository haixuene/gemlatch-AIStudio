# Google AI Studio 油猴桥接指南（GemLatch Bridge）

通过本方案，你可以直接在 **Google AI Studio (`https://aistudio.google.com`)** 中调用本地 GemLatch 沙箱工具（读文件、搜代码、精确补丁、受控命令执行、快照回滚、任务总线委派），**无需 Cloudflare Tunnel / ngrok 公网隧道，也不依赖 Gemini Web 开发者模式**。

## 架构概览

```text
Google AI Studio 页面（https://aistudio.google.com）
  ↕ Tampermonkey 油猴脚本（gemlatch-aistudio.user.js）
  ↕ GM_xmlhttpRequest + Authorization: Bearer <secret.key>
本地 GemLatch 网关（http://127.0.0.1:3006/bridge/*）
  ↕ 复用全部核心能力：SandboxPath / Redactor / WriteFence / Snapshot / ExecutionGuard / TaskBus
本地代码仓库
```

## 快速开始（小号实测流程）

### 1. 编译并启动本地 GemLatch 网关

```bash
cargo build --release
```

启动网关（默认安全模式，仅开放读写与 allowlist 预设命令，不开放任意 shell）：

```bash
./target/release/gemlatch --root /path/to/your/repo --port 3006
```

如需测试任务总线（供 Claude Code / Cursor 通过 `gemlatch task submit` 向 AI Studio 自动派发任务），加上 `--enable-delegate`：

```bash
./target/release/gemlatch --root /path/to/your/repo --port 3006 --enable-delegate
```

启动后，在二进制同级目录（或 `--key-file` 指定路径）会生成 43 位随机密钥文件 `secret.key`。

### 2. 安装油猴脚本

1. 在浏览器中安装 **Tampermonkey** 扩展（建议在你的测试小号 Chrome Profile 中安装）。
2. 打开 Tampermonkey 面板 -> 新建脚本 -> 将仓库根目录的 `gemlatch-aistudio.user.js` 全文粘贴进去并保存。
3. 打开 `https://aistudio.google.com/prompts/new_chat`。

### 3. 连接网关并注入协议提示词

1. 页面右下角会出现 **GemLatch AI Studio** 悬浮控制面板。
2. 确认 Gateway URL 为 `http://127.0.0.1:3006`，将本地 `secret.key` 中的 43 位密钥粘贴到密钥输入框中，点击 **Connect & Sync**。
3. 连接成功后，展开 AI Studio 顶部的 **System Instructions** 输入框，点击面板里的 **Inject System Prompt**（若输入框未展开，脚本会自动复制到剪贴板，手动粘贴即可）。
4. 建议先点一下最下方折叠栏中的 **Probe DOM**，确认 `prompt=OK | run=OK`。如果 Google 更新了 AI Studio 前端 DOM 结构，可直接在折叠栏里修改 JSON 选择器覆盖并保存，无需改代码。

### 4. 开始使用

- **模式一（直接对话式 Coding Agent）**：直接在 AI Studio 里提问（例如：“先检查这个仓库结构并帮我修复某处 bug”）。模型输出带本次会话随机 `nonce` 的 `<<<GL_CALL_{nonce}>>>` 块后：
  - 只读工具（`workspace_snapshot`、`code_outline`、`code_search`、`batch_read`、`git_diff`）自动执行并把结果回填给模型；
  - 写入/执行类工具（`safe_patch`、`scoped_exec`、`shell_exec`、`rollback_last`）默认在面板内弹出审批卡片（**Allow Once / Allow Writes (Session) / Deny**），点击确认后才真正执行。
- **模式二（Delegate 任务总线自动领单）**：启动网关时开启 `--enable-delegate`，并在面板勾选 **Poll Delegate TaskBus**。随后在终端或主 Agent 运行 `gemlatch task submit`，油猴脚本检测到 `Pending` 任务后会自动向 AI Studio 派单并驱动完整工具循环直到 `report_task_done`。

## 本地桥接接口一览

所有 `/bridge/*` 接口均强制要求回环地址访问、禁止代理转发头、校验 `Host` 与 `Origin` 白名单（仅允许无 Origin 或精确 `https://aistudio.google.com`），并使用常量时间校验 `Authorization: Bearer <secret.key>`：

| 端点 | 方法 | 说明 |
| --- | --- | --- |
| `/bridge/health` | `GET` | 查询网关版本、当前工作区、安全模式与启用的功能开关 |
| `/bridge/tools` | `GET` | 获取当前启用的工具清单（含 JSON Schema 与只读注解）及系统指令 |
| `/bridge/tools/call` | `POST` | 执行指定工具（复用 `McpServer::guarded_call` 全链路超时、脱敏与隔离保护） |
| `/bridge/workspace` | `GET` / `POST` | 查看或热切换当前工作区根目录 |
| `/bridge/tasks` | `GET` | 查询当前委派任务状态（仅 `--enable-delegate` 时可用） |
| `/bridge/abort` | `POST` | 中止所有正在执行中的工具进程 |
