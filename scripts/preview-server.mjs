import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function getScriptVersion() {
  try {
    const code = readText('gemlatch-aistudio.user.js');
    const m = code.match(/\/\/\s*@version\s+([^\s]+)/);
    return m ? m[1] : '0.2.2';
  } catch {
    return '0.2.2';
  }
}

function renderIndexHtml() {
  const version = getScriptVersion();
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GemLatch AI Studio Bridge</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #0b1120;
      color: #e2e8f0;
      line-height: 1.55;
    }
    .wrap {
      max-width: 920px;
      margin: 0 auto;
      padding: 32px 20px 56px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 26px;
      letter-spacing: -0.02em;
    }
    .sub {
      color: #94a3b8;
      margin: 0 0 24px;
      font-size: 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .card {
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 10px;
      padding: 18px;
    }
    .card h2 {
      margin: 0 0 10px;
      font-size: 15px;
      color: #f8fafc;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 12px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 6px;
      border: 1px solid #334155;
      background: #1e293b;
      color: #f8fafc;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }
    .btn:hover { background: #334155; }
    .btn.primary { background: #2563eb; border-color: #3b82f6; }
    .btn.primary:hover { background: #1d4ed8; }
    pre {
      margin: 8px 0 0;
      padding: 12px;
      background: #020617;
      border: 1px solid #1e293b;
      border-radius: 6px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: #cbd5e1;
      white-space: pre-wrap;
      word-break: break-word;
    }
    textarea {
      width: 100%;
      min-height: 120px;
      background: #020617;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 6px;
      padding: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      resize: vertical;
    }
    .status {
      margin-top: 8px;
      font-size: 12px;
      color: #38bdf8;
      min-height: 18px;
    }
    .list {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      color: #cbd5e1;
    }
    .list li { margin-bottom: 6px; }
    code {
      background: #1e293b;
      padding: 1px 5px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>GemLatch AI Studio Bridge</h1>
    <p class="sub">本地 Rust MCP 网关（<code>/bridge/*</code>）+ Google AI Studio 官方 Function Calling 油猴桥接（<code>gemlatch-aistudio.user.js v${version}</code>）</p>

    <div class="grid">
      <div class="card">
        <h2>1. 获取油猴脚本（推荐直接复制源码）</h2>
        <p style="margin:0;font-size:13px;color:#94a3b8;">⚠️ 不要用油猴的「实用工具 → 导入」（部分版本不认单文件）。请点下方 <b>复制脚本源码</b> → 在 Tampermonkey 点 <b>添加新脚本</b> → 全选清空模板并粘贴 → <code>Ctrl + S</code> 保存，然后打开 <code>https://aistudio.google.com/prompts/new_chat</code>。</p>
        <div class="actions">
          <button class="btn primary" id="copy-script-btn" type="button">复制脚本源码（推荐）</button>
          <a class="btn" href="/gemlatch-aistudio.user.js" download="gemlatch-aistudio.user.js">下载 .user.js</a>
          <a class="btn" href="/docs/aistudio-userscript.md" target="_blank" rel="noreferrer">查看中文文档</a>
        </div>
        <div class="status" id="copy-status"></div>
      </div>

      <div class="card">
        <h2>2. 本地启动 GemLatch 网关</h2>
        <p style="margin:0;font-size:13px;color:#94a3b8;">在解压目录或编译后目录运行网关（自动生成 <code>secret.key</code>；端口冲突可改 <code>--port 3008</code>）：</p>
        <pre># Windows（Actions 下载的成品包）
.\\gemlatch.exe --root "D:\\你的文件夹" --port 3006

# Linux / macOS（源码编译）
cargo build --release &amp;&amp; ./target/release/gemlatch --root /path/to/repo --port 3006</pre>
      </div>
    </div>

    <div class="card" style="margin-bottom:20px;">
      <h2>3. 兜底文本协议解析器自测（<code>&lt;&lt;&lt;GL_CALL_{nonce}&gt;&gt;&gt;</code>）</h2>
      <p style="margin:0 0 8px;font-size:13px;color:#94a3b8;">默认推荐走官方 <b>Function calling</b> 卡片模式；如需兜底文本模式，可在此测试定界符提取（Nonce：<code>a1b2c3d4e5f60708</code>）：</p>
      <textarea id="sample-reply">先检查当前仓库结构：
&lt;&lt;&lt;GL_CALL_a1b2c3d4e5f60708&gt;&gt;&gt;
{"tool": "workspace_snapshot", "arguments": {"max_depth": 2}}
&lt;&lt;&lt;END_GL_CALL_a1b2c3d4e5f60708&gt;&gt;&gt;</textarea>
      <div class="actions">
        <button class="btn primary" id="parse-btn" type="button">解析工具调用块</button>
      </div>
      <pre id="parse-output"></pre>
    </div>

    <div class="card">
      <h2>新增本地桥接端点（全部需 Bearer <code>secret.key</code> + 本机回环）</h2>
      <ul class="list">
        <li><code>GET /bridge/health</code> — 网关状态、工作区路径、工具数量与模式开关</li>
        <li><code>GET /bridge/tools</code> — 完整工具清单、JSON Schema 与只读风险标注</li>
        <li><code>GET /bridge/tools/declarations</code> — 导出 AI Studio 官方 <code>FunctionDeclaration[]</code> JSON（自动展平 <code>$ref</code>）</li>
        <li><code>POST /bridge/tools/call</code> — 复用 <code>McpServer::guarded_call</code> 执行工具并脱敏返回</li>
        <li><code>GET / POST /bridge/workspace</code> — 查看或热切换当前工作区</li>
        <li><code>GET /bridge/tasks</code> — 轮询委派任务总线（<code>--enable-delegate</code>）</li>
        <li><code>POST /bridge/abort</code> — 立即中止所有运行中的工具进程</li>
      </ul>
    </div>
  </div>

  <script>
    (function () {
      const copyBtn = document.getElementById('copy-script-btn');
      const copyStatus = document.getElementById('copy-status');
      const parseBtn = document.getElementById('parse-btn');
      const sampleReply = document.getElementById('sample-reply');
      const parseOutput = document.getElementById('parse-output');

      copyBtn.addEventListener('click', async () => {
        try {
          const resp = await fetch('/gemlatch-aistudio.user.js');
          const text = await resp.text();
          await navigator.clipboard.writeText(text);
          copyStatus.textContent = '已复制 gemlatch-aistudio.user.js 到剪贴板（' + text.length + ' 字符）';
        } catch (err) {
          copyStatus.textContent = '复制失败，请使用下载按钮：' + (err.message || err);
        }
      });

      function parsePreview(text, nonce) {
        const calls = [];
        const errors = [];
        const re = new RegExp('<<<GL_CALL_' + nonce + '>>>([\\\\s\\\\S]*?)<<<END_GL_CALL_' + nonce + '>>>', 'g');
        let m;
        while ((m = re.exec(text)) !== null) {
          const body = m[1].trim().replace(/^\`\`\`(?:json)?\\s*\\n([\\s\\S]*?)\\n\`\`\`$/i, '$1').trim();
          try {
            const obj = JSON.parse(body);
            calls.push({ tool: obj.tool || obj.name, arguments: obj.arguments || {} });
          } catch (e) {
            errors.push(e.message || String(e));
          }
        }
        return { calls, errors };
      }

      function runParse() {
        const res = parsePreview(sampleReply.value, 'a1b2c3d4e5f60708');
        parseOutput.textContent = JSON.stringify(res, null, 2);
      }

      parseBtn.addEventListener('click', runParse);
      runParse();
    })();
  </script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok', service: 'gemlatch-aistudio-preview' }));
    return;
  }

  if (url.pathname === '/gemlatch-aistudio.user.js') {
    try {
      const code = readText('gemlatch-aistudio.user.js');
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(code);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
    return;
  }

  if (url.pathname === '/docs/aistudio-userscript.md') {
    try {
      const doc = readText('docs/aistudio-userscript.md');
      res.writeHead(200, {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(doc);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
    return;
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(renderIndexHtml());
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, HOST, () => {
  console.log(`GemLatch AI Studio preview server listening on http://${HOST}:${PORT}`);
});
