# GemLatch AI Studio Bridge

让 **Google AI Studio (`aistudio.google.com`)** 通过**官方原生 `Function calling`** 直接读写你电脑上的本地文件夹（带沙箱隔离、敏感词脱敏、写操作弹窗审批、快照回滚）。默认仅本机访问；可选择开启局域网模式，让同一可信 Wi-Fi 下的手机连接。

---

## 🍼 省流「奶人」版（零基础 3 分钟跑通）

完全不懂编程也能照着做完，总共只需要 **4 步**：

### 第 1 步：下载成品包（不用装编译环境）

1. 打开本仓库的 [Releases 页面](https://github.com/haixuene/gemlatch-AIStudio/releases/latest)，下载最新的 **Windows x86_64 ZIP** 并解压（包含 `gemlatch.exe`、一键启动脚本和油猴脚本）。

### 第 2 步：在浏览器装油猴脚本（⚠️ 直接复制粘贴，别点「导入」）

> ⚠️ **避坑提醒**：很多新版 Tampermonkey 的「实用工具 → 导入」**不识别**单个 `.user.js` 文件，直接复制源码粘贴到「添加新脚本」最省事、100% 成功！

1. 在 Chrome / Edge 扩展商店安装 **Tampermonkey（篡改猴）**。
2. 打开浏览器扩展管理页（`chrome://extensions/` 或 `edge://extensions/`）→ 点 Tampermonkey 的 **详情**：
   - 把 **网站访问权限** 改成「在所有网站上」或允许 `https://aistudio.google.com/*`；
   - 打开 **允许运行用户脚本**（老版本浏览器是打开右上角「开发者模式」）。
3. **复制油猴脚本源码**（下面三种方式任选其一，推荐方式 1）：
   - **方式 1（最省事，网页一键复制）**：直接在 GitHub 点开仓库里的 [`gemlatch-aistudio.user.js`](gemlatch-aistudio.user.js)，点代码框右上角的 **复制图标（Copy raw file）**；
   - **方式 2（成品包本地复制）**：用记事本打开解压包里的 `gemlatch-aistudio.user.js`，按 `Ctrl + A` 全选 → `Ctrl + C` 复制；
   - **方式 3（仓库内置的本地复制网页）**：如果电脑装了 Node.js，可在仓库目录运行 `npm run dev`，打开 `http://127.0.0.1:3000` 点 **「复制脚本源码（推荐）」**。
4. 点浏览器右上角油猴图标 → **添加新脚本** → 把编辑器里自带的那几行模板**全选删掉** → `Ctrl + V` 粘贴刚刚复制的源码 → 按 `Ctrl + S` 保存。

### 第 3 步：在电脑上启动本地网关

1. 双击解压目录里的 **`start-aistudio.bat`**，粘贴或拖入你想让 AI 看的项目文件夹路径；按回车可复用上次的目录。中文路径也可以直接使用。
2. 默认仅本机访问。如需手机连接，在启动菜单输入 **`l`** 开启局域网模式；连接地址会显示在终端中。手机和电脑必须连接同一可信 Wi-Fi。首次开启时若 Windows 防火墙弹窗，请只允许「专用网络」。
3. 端口默认是 **3006**。若该端口已被占用，启动器会提示并自动尝试 **3008**，之后继续查找其他可用端口；请在 AI Studio 面板中填写终端显示的实际地址。
4. 也可以在 PowerShell 手动启动（把路径换成你想让 AI 看的文件夹）：
   ```powershell
   .\gemlatch.exe --root "D:\你的文件夹" --port 3006
   ```
   > 💡 手动启动需要手机连接时，加上 `--allow-lan`；遇到端口冲突则自行换成其他空闲端口。
5. 看到网关启动成功后**不要关这个黑框**。在程序同目录会自动生成 **`secret.key`**，用记事本打开并复制里面的 43 位字符。

### 第 4 步：在 AI Studio 里连上并开聊

1. 打开 `https://aistudio.google.com/prompts/new_chat`，右下角会出现 **GemLatch AI Studio** 黑色面板（中文浏览器自动显示中文界面，点面板右上角 **`EN` / `中文`** 可随时一键切换中英文）。
2. 填好本地地址（使用启动器显示的地址；桌面通常为 `http://127.0.0.1:3006`）和 `secret.key`，点蓝色的 **连接并同步（Connect & Sync）**。看到 **`已连接 (8 个工具)`** 就连上了！
3. 点面板里的蓝色按钮 **`复制 Declarations JSON`**。
4. 在 AI Studio 页面里点 **Tools → Function calling → Edit**，把里面的默认内容全选清空，粘贴刚才复制的 JSON，点 **Save**。
5. 直接跟模型说话（比如：*“帮我看看我本地文件夹里都有什么？”*）：
   - **查文件 / 搜代码**等只读操作会自动跑完并自动点 `Send`；
   - **修改文件 / 执行命令**等写操作默认会在右下角弹窗让你点 **允许本次** 或 **拒绝**，安全可控！

### 🚑 新手常见问题一句话排雷

- **油猴点「导入」不识别 `.user.js`？** → 不要用「导入」，按第 2 步直接复制源码，在油猴里点 **「添加新脚本」→ 全选覆盖粘贴 → `Ctrl + S` 保存**。
- **右下角没出现黑色面板？** → 回去检查第 2 步的「允许运行用户脚本」和「网站访问权限」，改完刷新 AI Studio 页面。
- **启动器提示端口被占用？** → 它会自动切换到可用端口并显示新地址；把该地址填入 AI Studio 面板即可。手动运行 `gemlatch.exe` 时需要自行更换 `--port`。
- **模型弹出了 `fx ...` 卡片但没自动填？** → 先确认面板顶部显示 `Connected`，然后点面板里绿色的 **`Run Card Now`** 手动触发；如果还是没反应，展开面板底部的 **DOM Diagnostics** 点 **`Copy DOM Debug`** 提 Issue 即可。
- **想换另一个文件夹给 AI 看？** → 不用重启黑框，直接在面板里把新路径填进 `Switch` 旁边输入框点切换即可。
- **想在手机上用 AI Studio 连电脑本地文件？**
  1. 电脑端使用 **v0.6.7 或更新版本**的网关：从 [Releases](https://github.com/haixuene/gemlatch-AIStudio/releases/latest) 下载并解压 Windows 包，启动 `start-aistudio.bat` 后输入 `l` 开启**局域网手机模式**。也可在命令行运行 `.\gemlatch.exe --root "D:\你的文件夹" --port 3006 --allow-lan`。终端会显示手机连接地址；首次若弹出 Windows 防火墙，请只允许「专用网络」。
  2. 手机连同一个 Wi-Fi，在支持用户脚本的浏览器（如 iOS Safari + **Stay / Userscripts** 或 Android **Edge / Kiwi / Via + Tampermonkey**）安装随发行包提供的最新版 `gemlatch-aistudio.user.js`，然后打开 AI Studio。
  3. 手机端按钮默认悬浮在底部导航栏上方且可上下拖拽；点击后以底部抽屉完整展开。将网关地址设为启动器显示的局域网地址（如 `http://192.168.x.x:<实际端口>`），贴入 `secret.key` 并连接。
  > iOS 用户脚本管理器可能使用不同的 `Origin`。v0.6.7 起，LAN 桥接会兼容这些来源标识；连接仍要求有效的 `secret.key`，并限制在私有局域网客户端与允许的 `Host`。LAN 模式会向手机开放经密钥认证的桥接工具接口。HTTP 流量未加密；只在可信 Wi-Fi 使用，不要在公共网络开启或将端口转发到公网。

---

## ⚙️ 开发者技术文档（Programmer Reference）

### 架构概览

```text
Google AI Studio (https://aistudio.google.com)
  │  Official Tools -> Function calling (native mat-expansion-panel / ms-function-call-chunk)
  ▼
Tampermonkey Userscript (gemlatch-aistudio.user.js v0.2.6)
  │  1. Exports flattened FunctionDeclaration[] JSON (no $ref / $defs / additionalProperties)
  │  2. Detects pending official Function Call cards (Send-button & Shadow-DOM-aware traversal)
  │  3. Enforces human-in-the-loop approval for write/exec tools (built-in ZH/EN + mobile bottom sheet)
  │  4. Calls local / private-LAN /bridge/* via GM_xmlhttpRequest / GM.xmlHttpRequest (Bearer secret.key)
  │  5. Injects structured JSON response into official Function Response input & submits
  ▼
GemLatch Local Rust Gateway (http://127.0.0.1:<port>/bridge/* | optional --allow-lan)
  │  Delegates all tool execution to McpServer::guarded_call
  │  Enforces: SandboxPath · Redactor · WriteFence · Snapshot/Rollback · ExecutionGuard · TaskBus
  ▼
Local Workspace (--root)
```

### 仓库结构

```text
.
├── Cargo.toml                         # Rust 2024 (1.96+) 单二进制网关工程
├── allowlist.toml                     # scoped_exec 命令白名单、脱敏与写围栏配置
├── gemlatch-aistudio.user.js          # Google AI Studio 油猴桥接脚本 (v0.2.6，桌面+手机底部抽屉+中英切换)
├── package.json                       # 零依赖 Node >= 22 预览与单测脚本入口
├── docs/
│   └── aistudio-userscript.md         # AI Studio 桥接详细中文说明
├── scripts/
│   ├── start-aistudio.bat             # Windows 快捷启动脚本（兼容中文路径）
│   └── preview-server.mjs             # 本地预览与脚本分发页（默认端口 3000）
├── src/
│   ├── main.rs                        # 入口与路由挂载
│   ├── main/
│   │   ├── auth.rs                    # 回环校验、Origin 白名单、Bearer 常量时间鉴权
│   │   ├── bridge.rs                  # /bridge/* HTTP API 与 JSON Schema 展平
│   │   ├── server.rs                  # Axum HTTP 服务组装
│   │   └── tests.rs                   # 含 /bridge/* 鉴权与执行集成测试
│   ├── tools/                         # 8 个默认沙箱工具 + 可选扩展工具
│   ├── sandbox.rs / redactor.rs / write_fence.rs / snapshot.rs / ...
├── tests/
│   ├── aistudio_bridge_test.js        # 油猴脚本纯逻辑与真实 AI Studio DOM 回归测试
│   └── *.rs                           # Rust 核心沙箱与工具集成测试
└── .github/workflows/
    ├── build-windows.yml              # 云端编译 Windows 成品包（Node 24 Actions）
    ├── ci.yml                         # 跨平台 Rust test/fmt/clippy + Userscript 测试
    └── release.yml                    # Tag / 手动触发 Windows & Linux 双平台发布包与构建溯源证明
```

### 从源码编译与运行

要求：**Rust 1.96+（Edition 2024）**、**Node.js 22+**（仅用于运行油猴单测或预览服务）。

```bash
# 1. 编译 Release 二进制
cargo build --release

# 2. 启动本地网关（默认沙箱模式，仅开放 --root 内路径）
./target/release/gemlatch --root /path/to/repo --port 3006

# 可选高级参数：
#   --allow-lan          开启局域网手机访问（绑定 0.0.0.0，仅放行私网 RFC1918 IPv4 且强制 secret.key；MCP 与管理端点仍限本机）
#   --unrestricted-fs    放开跨目录绝对路径访问（allowlist.toml 与 secret.key 仍受保护）
#   --enable-shell-exec  启用非沙箱 OS Shell 工具（强烈建议配合面板 Write 审批）
#   --enable-delegate    启用 TaskBus 委派轮询（/bridge/tasks）

# 3. 运行测试与本地油猴复制/调试网页
cargo test      # 提交 Cargo.lock 后可使用 cargo test --locked 复现构建
npm run lint    # 校验油猴脚本与辅助脚本语法
npm run build   # 等价于 node --check + node tests/aistudio_bridge_test.js
npm run dev     # 启动本地预览页 http://127.0.0.1:3000（含一键复制脚本源码与协议自测）
```

### 支持矩阵（平台 / 浏览器 / 工具链）

| 维度 | 当前支持范围 |
| --- | --- |
| **发布二进制（Release）** | Windows `x86_64`（`.zip`）、Linux `x86_64` musl 静态二进制（`.tar.gz`） |
| **浏览器与脚本管理器** | 桌面 Chrome / Edge / Brave + Tampermonkey 5.x；移动端 iOS Safari (Stay / Userscripts) 与 Android (Edge / Kiwi + Tampermonkey) |
| **Rust 工具链** | Stable Rust `1.96+`（Edition 2024，仓库内附 `rust-toolchain.toml`） |
| **Node.js（可选）** | Node.js `22+`（零第三方依赖，仅用于脚本语法检查、单测与本地预览页） |

### `/bridge/*` 本地 HTTP 接口与安全模型

所有 `/bridge/*` 端点均经过 `authenticate_bridge` 中间件强制校验：
1. **默认仅限本机回环（可选 `--allow-lan`）**：默认只绑定 `127.0.0.1` 并拒绝非回环连接；显式传入 `--allow-lan` 后仅 `/bridge/*` 放行局域网 RFC1918 IPv4（`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`），公网与链路本地地址（`169.254.0.0/16`）仍一律拒绝；MCP 端点及 `/health`、`/local/*`、`/abort` 始终仅限本机回环；
2. **禁止反向代理转发头**：拒绝携带 `Forwarded`、`X-Forwarded-*`、`X-Real-IP` 的请求；
3. **`Host` 校验与按模式处理 `Origin`**：`Host` 默认必须为 `127.0.0.1` 或 `localhost`（开启 `--allow-lan` 时额外允许私网 IP 与单段 `<name>.local`）；非 LAN 模式下 `Origin` 仅允许缺失（`GM_xmlhttpRequest` / CLI）或精确匹配 `https://aistudio.google.com`。LAN 模式下，桥接会在校验来源为私有局域网客户端且 `Host` 合法后回显请求的 `Origin`，以兼容 iOS 用户脚本管理器并支持浏览器跨源请求；每个非预检请求仍必须通过 Bearer 密钥认证，转发头仍会拒绝，其他管理接口仍仅限回环；
4. **常量时间 Bearer 鉴权**：使用 `subtle::ConstantTimeEq` 校验 `Authorization: Bearer <secret.key>`；
5. **全链路工具防护**：`/bridge/tools/call` 直接复用 `McpServer::guarded_call`，不绕过任何沙箱、脱敏、写围栏或超时限制。

| 端点 | 方法 | 作用 |
| --- | --- | --- |
| `/bridge/health` | `GET` | 返回网关版本、当前 `--root`、安全模式、工具数量与开关状态 |
| `/bridge/tools` | `GET` | 返回完整工具定义、JSON Schema、只读注解（`readOnlyHint`）及指令 |
| `/bridge/tools/declarations` | `GET` | 导出 AI Studio 兼容的 `FunctionDeclaration[]`（自动展开 `$ref`/`$defs`、解包可空联合类型、移除 `additionalProperties`/`format` 并省略空 `parameters`） |
| `/bridge/tools/call` | `POST` | 执行指定工具（`{"name": "...", "arguments": {...}}`）并返回脱敏结果 |
| `/bridge/workspace` | `GET` / `POST` | 查询或热切换当前工作区根目录 |
| `/bridge/tasks` | `GET` | 查询当前委派任务状态（仅 `--enable-delegate` 时返回数据） |
| `/bridge/abort` | `POST` | 立即中止当前所有运行中的子进程与工具调用 |

### 卡片识别机制与 DOM 适配

- **三段式无侵入探测**：`gemlatch-aistudio.user.js` 优先从页面可见的 `Send` / `Submit` 按钮出发，跨 Shadow DOM 向上回溯至 `mat-expansion-panel` / `ms-function-call-chunk` 卡片节点，自动兼容 Angular Material 图标连字（如 `functionworkspace_snapshotdownload` 无空格拼接）、裸 `<input>`、`textarea` 与 `contenteditable` 编辑器。
- **在线诊断与热覆盖**：当 Google 更新 AI Studio 前端 DOM 时，可在面板底部展开 **DOM 诊断与选择器覆盖**（`DOM Diagnostics & Selector Overrides`）：
  - 点击 **检测页面元素**（`Probe DOM`）查看当前生成态、按钮数与卡片匹配数；
  - 点击 **复制脱敏诊断 JSON**（`Copy DOM Debug`）导出**已脱敏的结构快照**（不含 `secret.key` 与正文内容）；
  - 通过 JSON 选择器覆盖实时修正，或切换为 **Auto / Text Protocol Only (`<<<GL_CALL_{nonce}>>>`)** 兜底协议。

### 安全、贡献与变更记录

- 安全模型与漏洞上报：[SECURITY.md](SECURITY.md)
- 贡献指南与发版清单：[CONTRIBUTING.md](CONTRIBUTING.md)
- 版本变更记录：[CHANGELOG.md](CHANGELOG.md)

### License

本项目基于 **GPL-3.0-only** 开源协议发布，详见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。
