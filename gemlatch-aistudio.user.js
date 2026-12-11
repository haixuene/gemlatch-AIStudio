// ==UserScript==
// @name         GemLatch AI Studio Bridge
// @namespace    https://github.com/gemlatch
// @version      0.2.6
// @description  Connect Google AI Studio (Official Function Calling & text fallback) to local or private-LAN GemLatch workspace tools via authenticated bridge.
// @match        https://aistudio.google.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @connect      127.0.0.1
// @connect      localhost
// @connect      *
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const SCRIPT_VERSION = '0.2.6';
  const STORAGE_KEY = 'gemlatch_aistudio_config_v2';

  const DEFAULT_SELECTORS = {
    promptInput: [
      'ms-prompt-box textarea',
      'ms-autosize-textarea textarea',
      'textarea[aria-label*="Type something" i]',
      'textarea[aria-label*="prompt" i]',
      'footer textarea',
      '.prompt-box-container textarea',
      '[contenteditable="true"][role="textbox"]',
    ],
    runButton: [
      'ms-run-button button',
      'button[aria-label="Run" i]',
      'button[aria-label*="Run prompt" i]',
      'button.run-button',
      'button[type="submit"][aria-label*="Run" i]',
    ],
    stopButton: [
      'ms-run-button button[aria-label*="Stop" i]',
      'ms-run-button button[aria-label*="Cancel" i]',
      'button[aria-label*="Stop generating" i]',
      'button[aria-label*="Stop response" i]',
      'button[aria-label*="Stop streaming" i]',
    ],
    systemInput: [
      'ms-system-instructions textarea',
      'textarea[aria-label*="System instructions" i]',
      'textarea[placeholder*="system" i]',
    ],
    modelTurns: [
      'ms-chat-turn[data-turn-role="Model"]',
      '[data-turn-role="Model"]',
      'ms-chat-turn .model-prompt-container',
      '.chat-turn-container.model',
      'ms-chat-turn',
    ],
    thoughtContainers: [
      'ms-thought-chunk',
      '.thought-container',
      '.thinking-panel',
      '[data-thought="true"]',
    ],
    nativeFunctionCards: [
      'ms-function-call-chunk',
      'ms-call-chunk',
      '[data-testid*="function-call" i]',
      '.function-call-container',
      '.function-call-chunk',
      '.tool-call-container',
      'ms-chat-turn',
    ],
    nativeFunctionName: [
      '[data-testid*="function-name" i]',
      'mat-panel-title',
      '.mat-expansion-panel-header-title',
      'mat-expansion-panel-header',
      '.function-name',
      '.call-name',
      '.tool-name',
      'code',
      'header',
      'span',
    ],
    nativeFunctionArgs: [
      '[data-testid*="function-args" i]',
      '.function-args',
      '.call-args',
      'pre',
      'code',
    ],
    nativeResponseInput: [
      'input[placeholder*="function response" i]',
      'textarea[placeholder*="function response" i]',
      'input[aria-label*="function response" i]',
      'textarea[aria-label*="function response" i]',
      'ms-function-response-chunk input',
      'ms-function-response-chunk textarea',
      '[data-testid*="function-response" i] input',
      '[data-testid*="function-response" i] textarea',
      '.function-response-container input',
      '.function-response-container textarea',
      'input[placeholder*="response" i]',
      'textarea[placeholder*="response" i]',
      'input[aria-label*="response" i]',
      'textarea[aria-label*="response" i]',
      'textarea[placeholder*="json" i]',
      'input[type="text"]',
      'input:not([type])',
      'textarea',
      '[contenteditable="true"]',
    ],
    nativeResponseSubmit: [
      'button[aria-label*="Send" i]',
      'button[aria-label*="Submit" i]',
      'button[aria-label*="Run" i]',
      'button[type="submit"]',
      'button',
    ],
  };

  const DEFAULT_CONFIG = {
    baseUrl: 'http://127.0.0.1:3006',
    secretKey: '',
    lang: '', // '' = auto-detect from browser, or 'zh' | 'en'
    protocolMode: 'native', // 'native' | 'auto' | 'text'
    autoLoop: true,
    approvalMode: 'writes', // 'writes' | 'all' | 'auto'
    maxTurns: 15,
    maxResultChars: 60000,
    settleMs: 1200,
    delegatePolling: false,
    collapsed: null, // null = auto (collapsed on mobile <= 640px, expanded on desktop)
    fabBottom: null, // persisted vertical offset (px) for mobile floating button
    selectorOverrides: {},
  };

  const I18N = {
    zh: {
      langSwitchBtn: 'EN',
      langSwitchTitle: 'Switch to English',
      minimizeBtn: '最小化',
      statusNotConnected: '未连接',
      statusConnecting: '正在连接...',
      statusConnected: '已连接 ({count} 个工具)',
      statusError: '错误：{msg}',
      statusAborted: '已中止 / 空闲',
      statusAwaitingApproval: '等待审批：{tool}',
      statusRunningTool: '正在执行 {tool}...',
      statusMaxTurns: '已达最大连续轮数（已暂停）',
      statusSubmittedNative: '已提交 {count} 个官方回执（第 {turn}/{max} 轮）',
      statusSentText: '已发送 {count} 个工具结果（第 {turn}/{max} 轮）',
      statusSendFailed: '发送工具结果失败',
      secConnection: '网关连接（本机 / 局域网）',
      phBaseUrl: 'http://127.0.0.1:3006 或 http://192.168.x.x:3006',
      phSecretKey: '粘贴 43 位 secret.key',
      phWorkspace: '输入要切换的本地文件夹路径...',
      btnConnect: '连接并同步',
      btnAbort: '立即中止',
      btnResetLoop: '重置循环',
      btnSwitch: '切换目录',
      secProtocol: '官方 Function Calling 与协议',
      modeNative: '官方 Function Calling（推荐）',
      modeAuto: '自动（官方卡片 + 文本兜底）',
      modeText: '纯文本协议（<<<GL_CALL>>>）',
      btnCopyDecls: '复制 Declarations JSON',
      btnRunCardNow: '立即执行当前卡片',
      btnInjectSys: '注入系统提示词',
      btnCopySys: '复制系统提示词',
      btnNewNonce: '换新 Nonce',
      approvalWrites: '审批：写入/执行询问（推荐）',
      approvalAll: '审批：每次调用都弹窗询问',
      approvalAuto: '审批：全部自动放行（谨慎）',
      lblAutoLoop: '自动循环',
      lblMaxTurns: '最大轮数',
      lblDelegate: '轮询委派任务总线 (--enable-delegate)',
      secLogs: '运行日志',
      secDiagnostics: 'DOM 诊断与选择器覆盖',
      btnProbeDom: '检测页面元素',
      btnCopyDomDebug: '复制脱敏诊断 JSON',
      btnSaveSelectors: '保存自定义选择器',
      btnResetDefaults: '恢复默认',
      approvalTitle: '需要人工确认 ({risk})：{tool}',
      btnAllowOnce: '允许本次',
      btnAllowWritesSession: '本会话放行写入',
      btnDeny: '拒绝',
      riskRead: '只读',
      riskWrite: '写入/执行',
      logConnected: '已连接本地 GemLatch v{version}（{root}）',
      logConnectFailed: '连接失败：{msg}',
      logWorkspaceEmpty: '工作区路径不能为空',
      logWorkspaceSwitched: '已切换本地目录至 {root}',
      logWorkspaceFailed: '切换目录失败：{msg}',
      logCopiedDecls: '已复制 {count} 个官方 Function Declarations JSON — 请粘贴到 Tools → Function calling → Edit',
      logCopyDeclsFailed: '复制 Declarations JSON 失败：{msg}',
      logCopiedSysNative: '已复制官方 Function Calling 系统提示词',
      logCopiedSysText: '已复制文本协议系统提示词（nonce={nonce}）',
      logCopyFailed: '复制失败：{msg}',
      logInjectedSysNative: '已注入官方 Function Calling 系统提示词',
      logInjectedSysText: '已注入文本协议系统提示词（nonce={nonce}）',
      logSysBoxClosed: '页面未展开 System Instructions 输入框，已复制到剪贴板（请展开后手动粘贴）',
      logInjectFailed: '注入失败：{msg}',
      logAborted: '已中止（取消了 {count} 个执行中的工具）',
      logAbortLocalOnly: '已停止本地循环（网关提示：{msg}）',
      logSwitchedMode: '已切换协议模式为 {mode}',
      logResetLoop: '已重置循环计数、已处理缓存与本会话写入授权',
      logNewNonce: '已生成新的会话 nonce：{nonce}',
      logSavedSelectors: '已保存自定义 DOM 选择器覆盖',
      logInvalidSelectors: '选择器 JSON 格式无效：{msg}',
      logResetSelectors: '已恢复默认 DOM 选择器',
      logCopiedDomDebug: '已复制脱敏 DOM 诊断 JSON（sendBtns={sendBtns}, nativeCards={cards}）',
      logCopyDomDebugFailed: '复制 DOM 诊断失败：{msg}',
      logConnectFirst: '请先点击「连接并同步」再执行卡片',
      logBusyWait: '当前正在执行工具调用，请稍候',
      logNoCardMatched: '当前页面未匹配到待执行的官方 Function Call 卡片。请展开底部「DOM 诊断」点「复制脱敏诊断 JSON」反馈校准。',
      logManualTrigger: '手动触发：正在执行 {tools}...',
      logDetectedCard: '识别到官方卡片：{tool}',
      logFilledResponse: '已将 {tool} 结果填入 <{tag}>（{chars} 字符）',
      logFillFailed: '向 {tool} 的响应输入框填值失败',
      logClickedSend: '已自动点击 Send 提交 {count} 张卡片',
      logSendStillDisabled: '已填入结果 JSON，但 Send 按钮仍为禁用态 — 已尝试发送回车键（或请手动点 Send）',
      logDenied: '已拒绝执行 {tool}',
      logMaxTurnsPaused: '已达到最大连续轮数（{max}），自动循环已暂停。点击「重置循环」可继续。',
      logLangSwitched: '界面语言已切换为简体中文',
      errConnectFirst: '请先点击「连接并同步」加载本地工具列表',
      errSecretEmpty: '密钥为空（请粘贴本地 GemLatch 生成的 secret.key）',
      errUnauthorized: '鉴权失败 (401)：请检查 secret.key 是否正确',
      errForbidden: '请求被网关安全策略拒绝 (403)',
    },
    en: {
      langSwitchBtn: '中文',
      langSwitchTitle: '切换为简体中文',
      minimizeBtn: 'Minimize',
      statusNotConnected: 'Not connected',
      statusConnecting: 'Connecting...',
      statusConnected: 'Connected ({count} tools)',
      statusError: 'Error: {msg}',
      statusAborted: 'Aborted / Idle',
      statusAwaitingApproval: 'Awaiting approval: {tool}',
      statusRunningTool: 'Running {tool}...',
      statusMaxTurns: 'Max turns reached (paused)',
      statusSubmittedNative: 'Submitted {count} native response(s) (turn {turn}/{max})',
      statusSentText: 'Sent {count} result(s) (turn {turn}/{max})',
      statusSendFailed: 'Failed to send tool result',
      secConnection: 'Gateway Connection (Local / LAN)',
      phBaseUrl: 'http://127.0.0.1:3006 or http://192.168.x.x:3006',
      phSecretKey: 'Paste 43-char secret.key',
      phWorkspace: 'Switch workspace root path...',
      btnConnect: 'Connect & Sync',
      btnAbort: 'Abort',
      btnResetLoop: 'Reset Loop',
      btnSwitch: 'Switch',
      secProtocol: 'Official Function Calling & Protocol',
      modeNative: 'Official Function Calling (Recommended)',
      modeAuto: 'Auto (Official FC + Text Fallback)',
      modeText: 'Text Protocol Only (<<<GL_CALL>>>)',
      btnCopyDecls: 'Copy Declarations JSON',
      btnRunCardNow: 'Run Card Now',
      btnInjectSys: 'Inject System Prompt',
      btnCopySys: 'Copy System Prompt',
      btnNewNonce: 'New Nonce',
      approvalWrites: 'Approval: Ask on writes (Recommended)',
      approvalAll: 'Approval: Ask on every tool call',
      approvalAuto: 'Approval: Auto-allow all tools',
      lblAutoLoop: 'Auto-Loop',
      lblMaxTurns: 'Max turns',
      lblDelegate: 'Poll Delegate TaskBus (--enable-delegate)',
      secLogs: 'Activity Log',
      secDiagnostics: 'DOM Diagnostics & Selector Overrides',
      btnProbeDom: 'Probe DOM',
      btnCopyDomDebug: 'Copy DOM Debug',
      btnSaveSelectors: 'Save Selectors',
      btnResetDefaults: 'Reset Defaults',
      approvalTitle: 'Approval Required ({risk}): {tool}',
      btnAllowOnce: 'Allow Once',
      btnAllowWritesSession: 'Allow Writes (Session)',
      btnDeny: 'Deny',
      riskRead: 'READ',
      riskWrite: 'WRITE',
      logConnected: 'Connected to GemLatch v{version} ({root})',
      logConnectFailed: 'Connect failed: {msg}',
      logWorkspaceEmpty: 'Workspace path cannot be empty',
      logWorkspaceSwitched: 'Workspace switched to {root}',
      logWorkspaceFailed: 'Switch workspace failed: {msg}',
      logCopiedDecls: 'Copied {count} AI Studio Function Declarations JSON — paste into Tools -> Function calling -> Edit',
      logCopyDeclsFailed: 'Copy declarations failed: {msg}',
      logCopiedSysNative: 'Copied Native Function Calling System Instructions',
      logCopiedSysText: 'Copied Text-Protocol System Prompt (nonce={nonce})',
      logCopyFailed: 'Copy failed: {msg}',
      logInjectedSysNative: 'Injected Native Function Calling System Instructions',
      logInjectedSysText: 'Injected System Instructions (nonce={nonce})',
      logSysBoxClosed: 'System Instructions box not open on page; copied prompt to clipboard (open System Instructions and paste)',
      logInjectFailed: 'Inject failed: {msg}',
      logAborted: 'Aborted (cancelled {count} in-flight call(s))',
      logAbortLocalOnly: 'Local loop stopped (gateway abort note: {msg})',
      logSwitchedMode: 'Switched protocol mode to {mode}',
      logResetLoop: 'Loop counter, processed cache, and write grant reset',
      logNewNonce: 'Generated new session nonce {nonce}',
      logSavedSelectors: 'Saved custom DOM selector overrides',
      logInvalidSelectors: 'Invalid selector JSON: {msg}',
      logResetSelectors: 'Reset DOM selector overrides to defaults',
      logCopiedDomDebug: 'Copied sanitized DOM Debug JSON (sendBtns={sendBtns}, nativeCards={cards})',
      logCopyDomDebugFailed: 'Copy DOM Debug failed: {msg}',
      logConnectFirst: 'Please click "Connect & Sync" first before running a card',
      logBusyWait: 'Bridge is currently executing a tool call; please wait',
      logNoCardMatched: 'No pending official Function Call card matched on screen. Click "Copy DOM Debug" under DOM Diagnostics and share it to calibrate selectors.',
      logManualTrigger: 'Manual trigger: running {tools}...',
      logDetectedCard: 'Detected official card: {tool}',
      logFilledResponse: 'Filled {tool} response into <{tag}> ({chars} chars)',
      logFillFailed: 'Failed to fill native response box for {tool}',
      logClickedSend: 'Clicked Send for {count} official card(s)',
      logSendStillDisabled: 'Filled response JSON, but Send button remained disabled — sent Enter key (or click Send manually)',
      logDenied: 'Denied {tool}',
      logMaxTurnsPaused: 'Paused auto-loop: reached max consecutive turns ({max}). Click "Reset Loop" to continue.',
      logLangSwitched: 'Switched UI language to English',
      errConnectFirst: 'Connect to GemLatch first to load tools',
      errSecretEmpty: 'Secret key is empty (paste secret.key from GemLatch)',
      errUnauthorized: 'Unauthorized (401): check secret.key',
      errForbidden: 'Gateway security policy rejected the request (403)',
    },
  };

  function detectDefaultLang(configured) {
    if (configured === 'zh' || configured === 'en') {
      return configured;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
      if (navigator.language.toLowerCase().startsWith('zh')) {
        return 'zh';
      }
    }
    return 'en';
  }

  function translate(lang, key, params) {
    const dict = I18N[lang === 'zh' ? 'zh' : 'en'] || I18N.en;
    let template = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : (I18N.en[key] || key);
    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) {
        template = template.replace(new RegExp(`\\{${escapeRegex(k)}\\}`, 'g'), String(v));
      }
    }
    return template;
  }

  function generateNonce(randomBytesFn) {
    let bytes;
    if (typeof randomBytesFn === 'function') {
      bytes = randomBytesFn(8);
    } else if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
    } else {
      bytes = new Uint8Array(8);
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function isPrivateLanHost(hostname) {
    const host = String(hostname || '').trim().toLowerCase();
    if (!host) {
      return false;
    }
    if (host === '127.0.0.1' || host === 'localhost') {
      return true;
    }
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (ipv4) {
      const octets = ipv4.slice(1).map((n) => Number(n));
      if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        return false;
      }
      const [a, b] = octets;
      if (a === 10) {
        return true;
      }
      if (a === 172 && b >= 16 && b <= 31) {
        return true;
      }
      if (a === 192 && b === 168) {
        return true;
      }
      return false;
    }
    if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(host)) {
      return true;
    }
    return false;
  }

  function normalizeBaseUrl(raw) {
    const trimmed = String(raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) {
      throw new Error('Gateway URL is required');
    }
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Invalid Gateway URL');
    }
    if (parsed.protocol !== 'http:') {
      throw new Error('Gateway URL must use http:// on localhost or a private LAN IP');
    }
    if (!isPrivateLanHost(parsed.hostname)) {
      throw new Error(
        'Gateway URL must point strictly to 127.0.0.1, localhost, a private LAN IP (10.x / 172.16-31.x / 192.168.x), or host.local'
      );
    }
    if (parsed.username || parsed.password) {
      throw new Error('Gateway URL must not contain embedded credentials');
    }
    return `${parsed.protocol}//${parsed.host}`;
  }

  function resolveJsonPointer(root, ref) {
    if (!root || typeof ref !== 'string' || !ref.startsWith('#/')) {
      return null;
    }
    const parts = ref
      .slice(2)
      .split('/')
      .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
    let cur = root;
    for (const part of parts) {
      if (!cur || typeof cur !== 'object' || !(part in cur)) {
        return null;
      }
      cur = cur[part];
    }
    return cur;
  }

  function isNullSchema(node) {
    return (
      node &&
      typeof node === 'object' &&
      typeof node.type === 'string' &&
      node.type.toLowerCase() === 'null'
    );
  }

  function sanitizeSchemaNode(node, root, depth) {
    const level = typeof depth === 'number' ? depth : 0;
    if (level > 12 || !node || typeof node !== 'object') {
      return { type: 'string' };
    }

    if (typeof node.$ref === 'string') {
      const target = resolveJsonPointer(root, node.$ref);
      if (target) {
        const resolved = sanitizeSchemaNode(target, root, level + 1);
        if (typeof node.description === 'string' && node.description.trim() && !resolved.description) {
          resolved.description = node.description.trim();
        }
        return resolved;
      }
    }

    for (const unionKey of ['anyOf', 'oneOf']) {
      if (Array.isArray(node[unionKey])) {
        const nonNull = node[unionKey].filter((v) => !isNullSchema(v));
        if (nonNull.length > 0) {
          const allConstStrings = nonNull.every(
            (v) => v && typeof v === 'object' && typeof v.const === 'string'
          );
          if (allConstStrings) {
            const out = {
              type: 'string',
              enum: nonNull.map((v) => v.const),
            };
            if (typeof node.description === 'string' && node.description.trim()) {
              out.description = node.description.trim();
            }
            return out;
          }
          const resolved = sanitizeSchemaNode(nonNull[0], root, level + 1);
          if (typeof node.description === 'string' && node.description.trim() && !resolved.description) {
            resolved.description = node.description.trim();
          }
          return resolved;
        }
      }
    }

    let resolvedType = null;
    if (typeof node.type === 'string') {
      resolvedType = node.type.toLowerCase();
    } else if (Array.isArray(node.type)) {
      const nonNullType = node.type.find(
        (t) => typeof t === 'string' && t.toLowerCase() !== 'null'
      );
      if (nonNullType) {
        resolvedType = nonNullType.toLowerCase();
      }
    } else if (node.properties && typeof node.properties === 'object') {
      resolvedType = 'object';
    } else if (node.items) {
      resolvedType = 'array';
    } else if (Array.isArray(node.enum)) {
      resolvedType = 'string';
    }

    const schemaType = resolvedType || 'string';
    const out = { type: schemaType };

    if (typeof node.description === 'string' && node.description.trim()) {
      out.description = node.description.trim();
    }

    if (Array.isArray(node.enum)) {
      const filtered = node.enum.filter((v) => v !== null && v !== undefined);
      if (filtered.length > 0) {
        out.enum = filtered;
      }
    }

    if (schemaType === 'object') {
      const cleanProps = {};
      if (node.properties && typeof node.properties === 'object') {
        for (const [k, v] of Object.entries(node.properties)) {
          cleanProps[k] = sanitizeSchemaNode(v, root, level + 1);
        }
      }
      if (Object.keys(cleanProps).length > 0) {
        out.properties = cleanProps;
        if (Array.isArray(node.required)) {
          const validReq = node.required.filter(
            (name) => typeof name === 'string' && Object.prototype.hasOwnProperty.call(cleanProps, name)
          );
          if (validReq.length > 0) {
            out.required = validReq;
          }
        }
      }
    } else if (schemaType === 'array') {
      out.items = node.items ? sanitizeSchemaNode(node.items, root, level + 1) : { type: 'string' };
    }

    return out;
  }

  function convertToolsToAiStudioDeclarations(toolsList) {
    const list = Array.isArray(toolsList) ? toolsList : [];
    const declarations = [];
    for (const tool of list) {
      if (!tool || typeof tool.name !== 'string' || !tool.name.trim()) {
        continue;
      }
      const decl = {
        name: tool.name.trim(),
        description: String(tool.description || '').trim(),
      };
      if (tool.inputSchema && typeof tool.inputSchema === 'object') {
        const sanitized = sanitizeSchemaNode(tool.inputSchema, tool.inputSchema, 0);
        if (sanitized.properties && Object.keys(sanitized.properties).length > 0) {
          decl.parameters = sanitized;
        }
      }
      declarations.push(decl);
    }
    return declarations;
  }

  function summarizeSchema(schema) {
    if (!schema || typeof schema !== 'object') {
      return '{}';
    }
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    const required = new Set(Array.isArray(schema.required) ? schema.required : []);
    const keys = Object.keys(props);
    if (keys.length === 0) {
      return '{}';
    }
    const parts = keys.map((key) => {
      const prop = props[key] || {};
      let typeLabel = 'any';
      if (typeof prop.type === 'string') {
        typeLabel = prop.type;
      } else if (Array.isArray(prop.type)) {
        typeLabel = prop.type.filter((t) => t !== 'null').join('|') || 'any';
      } else if (Array.isArray(prop.enum)) {
        typeLabel = prop.enum.map((v) => JSON.stringify(v)).join('|');
      } else if (Array.isArray(prop.anyOf) || Array.isArray(prop.oneOf)) {
        const union = (prop.anyOf || prop.oneOf)
          .map((item) => item && item.type)
          .filter((t) => t && t !== 'null');
        if (union.length > 0) {
          typeLabel = Array.from(new Set(union)).join('|');
        }
      }
      return `${key}${required.has(key) ? '' : '?'}: ${typeLabel}`;
    });
    return `{ ${parts.join(', ')} }`;
  }

  function classifyToolRisk(toolName, toolsList) {
    const list = Array.isArray(toolsList) ? toolsList : [];
    const found = list.find((item) => item && item.name === toolName);
    if (!found) {
      return 'write';
    }
    if (found.annotations && found.annotations.readOnlyHint === true) {
      return 'read';
    }
    return 'write';
  }

  function buildNativeSystemPrompt(toolsPayload, opts) {
    const instructions =
      (toolsPayload && typeof toolsPayload.server_instructions === 'string'
        ? toolsPayload.server_instructions
        : '') || 'Local workspace tools provided by GemLatch.';
    const rootNote =
      opts && opts.workspaceRoot ? `Active local workspace root: ${opts.workspaceRoot}` : '';
    const sections = [
      'You are connected to a local workspace via GemLatch using Google AI Studio native Function Calling.',
      rootNote,
      `Gateway instructions: ${instructions}`,
      '',
      'Guidelines:',
      '1. Use the declared function calling tools directly whenever you need to inspect or modify the local repository.',
      '2. Start with workspace_snapshot or code_outline, then code_search and batch_read before editing with safe_patch.',
      '3. NEVER fabricate tool outputs and NEVER write [REDACTED...] placeholders back into files.',
      '4. If a tool response returns {"ok": false, "denied": true}, respect the user decision and ask before retrying.',
    ];
    return sections.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
  }

  function buildSystemPrompt(toolsPayload, nonce, opts) {
    const safeNonce = String(nonce || '').trim();
    if (!/^[a-f0-9]{8,64}$/i.test(safeNonce)) {
      throw new Error('Invalid session nonce');
    }
    const tools = Array.isArray(toolsPayload && toolsPayload.tools) ? toolsPayload.tools : [];
    const instructions =
      (toolsPayload && typeof toolsPayload.server_instructions === 'string'
        ? toolsPayload.server_instructions
        : '') || 'Local workspace tools provided by GemLatch.';
    const rootNote =
      opts && opts.workspaceRoot ? `Active local workspace root: ${opts.workspaceRoot}` : '';

    const toolLines = tools.map((tool) => {
      const risk = classifyToolRisk(tool.name, tools) === 'read' ? 'READ-ONLY' : 'WRITE';
      const sig = summarizeSchema(tool.inputSchema);
      const desc = String(tool.description || '').replace(/\s+/g, ' ').trim();
      return `- ${tool.name} [${risk}] args=${sig}\n  ${desc}`;
    });

    const sections = [
      'You are connected to a local workspace through the GemLatch AI Studio Bridge.',
      rootNote,
      `Gateway instructions: ${instructions}`,
      '',
      '=== TOOL CALL PROTOCOL (STRICT) ===',
      'To invoke a local tool, emit one or more blocks using this EXACT delimiter and valid JSON object:',
      `<<<GL_CALL_${safeNonce}>>>`,
      '{"tool": "workspace_snapshot", "arguments": {}}',
      `<<<END_GL_CALL_${safeNonce}>>>`,
      '',
      'Rules:',
      '1. You may emit multiple tool call blocks in a single turn if they are independent read calls.',
      `2. Whenever you emit any <<<GL_CALL_${safeNonce}>>> block, STOP immediately after the final <<<END_GL_CALL_${safeNonce}>>> block and wait for the next user message containing <<<GL_TOOL_RESULT_${safeNonce}>>>.`,
      '3. NEVER invent, guess, or fabricate tool outputs.',
      '4. NEVER write [REDACTED...] placeholders back into files via safe_patch.',
      '5. When the task is complete and no more tool calls are needed, reply normally without any tool call block.',
      '',
      '=== AVAILABLE TOOLS ===',
      toolLines.length > 0 ? toolLines.join('\n') : '(No tools loaded yet)',
    ];

    return sections.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
  }

  function stripOptionalCodeFence(raw) {
    const trimmed = String(raw || '').trim();
    const fenceMatch = trimmed.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i);
    if (fenceMatch) {
      return fenceMatch[1].trim();
    }
    return trimmed;
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function parseToolCalls(text, nonce) {
    const result = { calls: [], errors: [] };
    if (typeof text !== 'string' || !text || typeof nonce !== 'string' || !nonce) {
      return result;
    }
    const safeNonce = escapeRegex(nonce);
    const pattern = new RegExp(
      `<<<GL_CALL_${safeNonce}>>>([\\s\\S]*?)<<<END_GL_CALL_${safeNonce}>>>`,
      'g'
    );
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const rawBody = match[1];
      const cleaned = stripOptionalCodeFence(rawBody);
      if (!cleaned) {
        result.errors.push({ raw: rawBody, error: 'Empty tool call block' });
        continue;
      }
      let parsed;
      try {
        parsed = JSON.parse(cleaned);
      } catch (err) {
        result.errors.push({
          raw: cleaned,
          error: `Invalid JSON: ${err && err.message ? err.message : String(err)}`,
        });
        continue;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        result.errors.push({ raw: cleaned, error: 'Tool call payload must be a JSON object' });
        continue;
      }
      const toolName =
        typeof parsed.tool === 'string'
          ? parsed.tool.trim()
          : typeof parsed.name === 'string'
            ? parsed.name.trim()
            : '';
      if (!toolName) {
        result.errors.push({ raw: cleaned, error: 'Missing non-empty "tool" string field' });
        continue;
      }
      let args = {};
      if (parsed.arguments !== undefined && parsed.arguments !== null) {
        if (typeof parsed.arguments !== 'object' || Array.isArray(parsed.arguments)) {
          result.errors.push({ raw: cleaned, error: '"arguments" must be a JSON object' });
          continue;
        }
        args = parsed.arguments;
      }
      result.calls.push({
        tool: toolName,
        arguments: args,
        raw: cleaned,
      });
    }
    return result;
  }

  function formatSingleContentBlock(block) {
    if (!block || typeof block !== 'object') {
      return String(block || '');
    }
    if (block.type === 'text' && typeof block.text === 'string') {
      return block.text;
    }
    if (block.type === 'image') {
      const mime = block.mimeType || 'image/*';
      const approxBytes =
        typeof block.data === 'string' ? Math.floor((block.data.length * 3) / 4) : 0;
      return `[image block omitted from text prompt: mimeType=${mime}, ~${approxBytes} bytes]`;
    }
    return JSON.stringify(block);
  }

  function formatNativeFunctionResponse(result, maxTotalChars) {
    const limit = typeof maxTotalChars === 'number' && maxTotalChars > 512 ? maxTotalChars : 60000;
    const item = result && typeof result === 'object' ? result : {};
    const payload = {
      ok: Boolean(item.ok && !item.is_error && !item.denied),
      tool: item.tool || 'unknown',
    };
    if (item.denied) {
      payload.denied = true;
      payload.error = item.error || 'User declined execution of this tool call.';
      return JSON.stringify(payload);
    }
    let output = '';
    if (Array.isArray(item.content) && item.content.length > 0) {
      output = item.content.map(formatSingleContentBlock).join('\n');
    } else if (item.error) {
      payload.error = String(item.error);
      return JSON.stringify(payload);
    }
    const maxOutputLen = Math.max(256, limit - 256);
    if (output.length > maxOutputLen) {
      const suffix = `\n[bridge output truncated at ${maxOutputLen} chars; narrow your query]`;
      output = output.slice(0, Math.max(0, maxOutputLen - suffix.length)) + suffix;
      payload.truncated = true;
    }
    payload.output = output;
    if (item.is_error && !payload.error) {
      payload.error = 'Tool reported an error; inspect output.';
    }
    return JSON.stringify(payload);
  }

  function formatToolResults(results, nonce, maxTotalChars) {
    const limit = typeof maxTotalChars === 'number' && maxTotalChars > 512 ? maxTotalChars : 60000;
    const list = Array.isArray(results) ? results : [];
    const blocks = list.map((item, idx) => {
      const status = item.denied
        ? 'denied'
        : item.ok && !item.is_error
          ? 'ok'
          : 'error';
      const header = `[CALL ${idx + 1}: ${item.tool || 'unknown'} | status=${status}]`;
      let body = '';
      if (item.denied) {
        body = `[DENIED BY USER] ${item.error || 'User declined this tool call.'}`;
      } else if (Array.isArray(item.content) && item.content.length > 0) {
        body = item.content.map(formatSingleContentBlock).join('\n');
      } else if (item.error) {
        body = `[ERROR] ${item.error}`;
      } else {
        body = '(empty output)';
      }
      return `${header}\n${body}`;
    });

    let combined = blocks.join('\n\n---\n\n');
    if (combined.length > limit) {
      const suffix = `\n\n[bridge output truncated at ${limit} chars; request narrower line ranges or subpaths]`;
      combined = combined.slice(0, Math.max(0, limit - suffix.length)) + suffix;
    }

    return [
      `<<<GL_TOOL_RESULT_${nonce}>>>`,
      combined,
      `<<<END_GL_TOOL_RESULT_${nonce}>>>`,
      'Continue based strictly on the tool result above. Emit more tool calls if needed, or provide your final answer.',
    ].join('\n');
  }

  function fnv1aHash(str) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function replyFingerprint(index, text) {
    const normalized = String(text || '').trim();
    return `${index}:${normalized.length}:${fnv1aHash(normalized)}`;
  }

  function mergeSelectors(overrides) {
    const merged = {};
    const custom = overrides && typeof overrides === 'object' ? overrides : {};
    for (const key of Object.keys(DEFAULT_SELECTORS)) {
      const extra = custom[key];
      if (Array.isArray(extra) && extra.length > 0) {
        merged[key] = extra.filter((s) => typeof s === 'string' && s.trim().length > 0);
      } else if (typeof extra === 'string' && extra.trim().length > 0) {
        merged[key] = [extra.trim()];
      } else {
        merged[key] = DEFAULT_SELECTORS[key].slice();
      }
    }
    return merged;
  }

  function isElementVisible(el) {
    if (!el) {
      return false;
    }
    if (el.hidden) {
      return false;
    }
    if (typeof el.getAttribute === 'function' && el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        const style = window.getComputedStyle(el);
        if (style && (style.display === 'none' || style.visibility === 'hidden')) {
          return false;
        }
      } catch {
        // Ignore style lookup errors in synthetic DOMs.
      }
    }
    if (typeof window !== 'undefined' && typeof el.getClientRects === 'function') {
      try {
        if (el.getClientRects().length === 0) {
          return false;
        }
      } catch {
        // Ignore rect lookup errors in synthetic DOMs.
      }
    }
    return true;
  }

  function querySelectorAllDeep(root, selector) {
    if (!root || typeof root.querySelectorAll !== 'function') {
      return [];
    }
    const results = [];
    const seen = new Set();
    const visit = (scope) => {
      if (!scope || typeof scope.querySelectorAll !== 'function') {
        return;
      }
      if (scope.id === 'gl-dock') {
        return;
      }
      try {
        const matches = scope.querySelectorAll(selector);
        for (const el of matches) {
          if (!seen.has(el)) {
            seen.add(el);
            results.push(el);
          }
        }
      } catch {
        // Ignore invalid selector errors.
      }
      // Descend into open shadow roots if present (no-op on synthetic test DOMs).
      try {
        const allNodes = scope.querySelectorAll('*');
        for (const node of allNodes) {
          if (node && node.id !== 'gl-dock' && node.shadowRoot) {
            visit(node.shadowRoot);
          }
        }
      } catch {
        // Ignore wildcard query errors in minimal mock DOMs.
      }
    };
    visit(root);
    return results;
  }

  function getParentAcrossShadow(node) {
    if (!node) {
      return null;
    }
    if (node.parentElement) {
      return node.parentElement;
    }
    if (node.parentNode) {
      if (node.parentNode.host) {
        return node.parentNode.host;
      }
      return node.parentNode;
    }
    if (node.host) {
      return node.host;
    }
    return null;
  }

  function queryFirst(root, selectorList) {
    if (!root || typeof root.querySelectorAll !== 'function') {
      return null;
    }
    for (const sel of selectorList || []) {
      const matches = querySelectorAllDeep(root, sel);
      for (const el of matches) {
        if (isElementVisible(el) && !isInsideOwnDock(el)) {
          return el;
        }
      }
    }
    return null;
  }

  function isUserTurnElement(el) {
    if (!el) {
      return false;
    }
    const role = typeof el.getAttribute === 'function' ? el.getAttribute('data-turn-role') : null;
    if (role && role.toLowerCase() === 'user') {
      return true;
    }
    if (el.classList && typeof el.classList.contains === 'function') {
      if (el.classList.contains('user') || el.classList.contains('user-prompt-container')) {
        return true;
      }
    }
    if (typeof el.querySelector === 'function' && el.querySelector('.user-prompt-container')) {
      return true;
    }
    return false;
  }

  function isModelTurnElement(el) {
    if (!el || isUserTurnElement(el)) {
      return false;
    }
    const role = typeof el.getAttribute === 'function' ? el.getAttribute('data-turn-role') : null;
    if (role && role.toLowerCase() === 'model') {
      return true;
    }
    if (el.classList && typeof el.classList.contains === 'function') {
      if (el.classList.contains('model') || el.classList.contains('model-prompt-container')) {
        return true;
      }
    }
    if (typeof el.querySelector === 'function' && el.querySelector('.model-prompt-container')) {
      return true;
    }
    return false;
  }

  function extractTurnText(el, thoughtSelectors) {
    if (!el) {
      return '';
    }
    if (typeof el.cloneNode === 'function') {
      const clone = el.cloneNode(true);
      const thoughts = Array.isArray(thoughtSelectors)
        ? thoughtSelectors
        : DEFAULT_SELECTORS.thoughtContainers;
      if (typeof clone.querySelectorAll === 'function') {
        for (const sel of thoughts) {
          try {
            const nodes = clone.querySelectorAll(sel);
            for (const node of nodes) {
              if (node && typeof node.remove === 'function') {
                node.remove();
              } else if (node && node.parentNode && typeof node.parentNode.removeChild === 'function') {
                node.parentNode.removeChild(node);
              }
            }
          } catch {
            // Ignore selector errors.
          }
        }
      }
      const text = (clone.innerText !== undefined ? clone.innerText : clone.textContent) || '';
      if (text.trim()) {
        return text.trim();
      }
    }
    const fallback = (el.innerText !== undefined ? el.innerText : el.textContent) || '';
    return fallback.trim();
  }

  function extractAssistantReplies(rootDoc, selectorOverrides) {
    const selectors = mergeSelectors(selectorOverrides);
    if (!rootDoc || typeof rootDoc.querySelectorAll !== 'function') {
      return [];
    }
    let elements = [];
    for (const sel of selectors.modelTurns) {
      let found;
      try {
        found = Array.from(rootDoc.querySelectorAll(sel));
      } catch {
        continue;
      }
      const filtered = found.filter((el) => {
        if (!isElementVisible(el)) {
          return false;
        }
        if (sel === 'ms-chat-turn') {
          return isModelTurnElement(el);
        }
        return !isUserTurnElement(el);
      });
      if (filtered.length > 0) {
        elements = filtered;
        break;
      }
    }

    const replies = [];
    for (let i = 0; i < elements.length; i += 1) {
      const text = extractTurnText(elements[i], selectors.thoughtContainers);
      if (text) {
        replies.push({
          index: i,
          text,
          fingerprint: replyFingerprint(i, text),
        });
      }
    }
    return replies;
  }

  function extractJsonObjectFromText(rawText) {
    const text = String(rawText || '')
      .replace(/[\u201c\u201d]/g, '"')
      .trim();
    if (!text) {
      return null;
    }
    const stripped = stripOptionalCodeFence(text);
    if (stripped.startsWith('{') && stripped.endsWith('}')) {
      try {
        const parsed = JSON.parse(stripped);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      } catch {
        // Fall through to balanced-brace scanner.
      }
    }
    const start = stripped.indexOf('{');
    if (start === -1) {
      return null;
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < stripped.length; i += 1) {
      const ch = stripped[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const slice = stripped.slice(start, i + 1);
          try {
            const parsed = JSON.parse(slice);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              return parsed;
            }
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }

  function isInsideOwnDock(el) {
    let cur = el;
    while (cur) {
      if (cur.id === 'gl-dock') {
        return true;
      }
      cur = getParentAcrossShadow(cur);
    }
    return false;
  }

  function isEditableResponseNode(node, promptEl) {
    if (!node || node === promptEl || isInsideOwnDock(node)) {
      return false;
    }
    if (!isElementVisible(node) || node.disabled || node.readOnly) {
      return false;
    }
    if (typeof node.getAttribute === 'function') {
      if (node.getAttribute('aria-disabled') === 'true' || node.getAttribute('aria-readonly') === 'true') {
        return false;
      }
    }
    const tag = (node.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') {
      return true;
    }
    if (tag === 'INPUT') {
      const inputType = (
        (typeof node.getAttribute === 'function' ? node.getAttribute('type') : node.type) || 'text'
      )
        .trim()
        .toLowerCase();
      const nonTextTypes = new Set([
        'hidden',
        'checkbox',
        'radio',
        'file',
        'button',
        'submit',
        'reset',
        'range',
        'color',
        'image',
      ]);
      return !nonTextTypes.has(inputType);
    }
    if (
      node.isContentEditable === true ||
      (typeof node.getAttribute === 'function' &&
        (node.getAttribute('contenteditable') === 'true' ||
          node.getAttribute('contenteditable') === '' ||
          node.getAttribute('role') === 'textbox'))
    ) {
      return true;
    }
    return false;
  }

  function getButtonLabel(btn) {
    if (!btn) {
      return '';
    }
    const aria = typeof btn.getAttribute === 'function' ? btn.getAttribute('aria-label') || '' : '';
    const text = btn.textContent || '';
    return (text.trim() || aria.trim()).replace(/\s+/g, ' ').trim();
  }

  function findVisibleSendButtons(rootDoc) {
    const out = [];
    const sendRe = /^(send|submit|发送|提交)(\s+(function\s+)?response)?$/i;
    const candidates = [
      ...querySelectorAllDeep(rootDoc, 'button'),
      ...querySelectorAllDeep(rootDoc, '[role="button"]'),
    ];
    const seen = new Set();
    for (const btn of candidates) {
      if (seen.has(btn) || !isElementVisible(btn) || isInsideOwnDock(btn)) {
        continue;
      }
      seen.add(btn);
      const label = getButtonLabel(btn);
      const aria =
        typeof btn.getAttribute === 'function' ? (btn.getAttribute('aria-label') || '').trim() : '';
      if (sendRe.test(label) || sendRe.test(aria)) {
        out.push(btn);
      }
    }
    return out;
  }

  function findEditableInContainer(container, promptEl) {
    if (!container || typeof container.querySelectorAll !== 'function') {
      return null;
    }
    const selectors = [
      'input',
      'textarea',
      '[contenteditable="true"]',
      '[role="textbox"]',
      '.cm-content',
    ];
    for (const sel of selectors) {
      const nodes = querySelectorAllDeep(container, sel);
      for (const node of nodes) {
        if (isEditableResponseNode(node, promptEl)) {
          return node;
        }
      }
    }
    return null;
  }

  function findSubmitButtonInContainer(container, submitSelectors) {
    if (!container || typeof container.querySelectorAll !== 'function') {
      return null;
    }
    const positiveRe = /\b(submit|send|run|apply|confirm)\b|提交|发送|运行/i;
    const negativeRe = /\b(copy|edit|delete|remove|cancel|stop|close|expand|collapse|toggle|download)\b|复制|删除|取消|停止|下载/i;

    for (const sel of submitSelectors || DEFAULT_SELECTORS.nativeResponseSubmit) {
      let buttons;
      try {
        buttons = Array.from(container.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const btn of buttons) {
        if (!isElementVisible(btn) || isInsideOwnDock(btn)) {
          continue;
        }
        const label = (
          (typeof btn.getAttribute === 'function' ? btn.getAttribute('aria-label') : '') ||
          btn.textContent ||
          ''
        ).trim();
        if (negativeRe.test(label)) {
          continue;
        }
        // NOTE: AI Studio keeps the Send button disabled while the response input is empty,
        // so we intentionally match visible Send/Submit buttons even before filling the input.
        if (sel !== 'button' || positiveRe.test(label)) {
          return btn;
        }
      }
    }
    return null;
  }

  function findNativeResponseInput(cardEl, promptEl, inputSelectors) {
    if (!cardEl || typeof cardEl.querySelectorAll !== 'function') {
      return null;
    }
    for (const sel of inputSelectors || DEFAULT_SELECTORS.nativeResponseInput) {
      let matches;
      try {
        matches = Array.from(cardEl.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const node of matches) {
        if (node === promptEl || isInsideOwnDock(node)) {
          continue;
        }
        if (!isElementVisible(node) || node.disabled || node.readOnly) {
          continue;
        }
        return node;
      }
    }
    return null;
  }

  function extractNativeToolName(cardEl, knownToolNames, nameSelectors, thoughtSelectors) {
    const known = Array.isArray(knownToolNames)
      ? knownToolNames
          .filter((n) => typeof n === 'string' && n.trim().length > 0)
          .slice()
          .sort((a, b) => b.length - a.length)
      : [];
    if (known.length === 0 || !cardEl) {
      return null;
    }
    const knownSet = new Set(known);

    function matchTextExactOrWord(raw) {
      if (!raw) {
        return null;
      }
      if (knownSet.has(raw)) {
        return raw;
      }
      const fnCallPrefix = raw.match(/^([a-zA-Z0-9_]+)\s*\(/);
      if (fnCallPrefix && knownSet.has(fnCallPrefix[1])) {
        return fnCallPrefix[1];
      }
      for (const toolName of known) {
        const re = new RegExp(`\\b${escapeRegex(toolName)}\\b`);
        if (re.test(raw)) {
          return toolName;
        }
      }
      return null;
    }

    function matchTextSubstring(raw) {
      if (!raw) {
        return null;
      }
      // Handles Material Symbols icon ligatures concatenated directly onto the function name
      // with no whitespace in textContent (e.g. "functionworkspace_snapshotdownload").
      for (const toolName of known) {
        if (raw.includes(toolName)) {
          return toolName;
        }
      }
      return null;
    }

    if (typeof cardEl.querySelectorAll === 'function') {
      const selectors = nameSelectors || DEFAULT_SELECTORS.nativeFunctionName;
      // Pass A: exact / word-boundary match inside targeted header & leaf elements.
      for (const sel of selectors) {
        const nodes = querySelectorAllDeep(cardEl, sel);
        for (const node of nodes) {
          if (isInsideOwnDock(node)) {
            continue;
          }
          const rawText = (node.textContent || '').trim();
          const rawInner =
            typeof node.innerText === 'string' ? node.innerText.trim() : '';
          const hit = matchTextExactOrWord(rawInner) || matchTextExactOrWord(rawText);
          if (hit) {
            return hit;
          }
        }
      }
      // Pass B: substring match inside header/title elements (catches glued icon ligatures).
      for (const sel of selectors) {
        const nodes = querySelectorAllDeep(cardEl, sel);
        for (const node of nodes) {
          if (isInsideOwnDock(node)) {
            continue;
          }
          const rawText = (node.textContent || '').trim();
          const hit = matchTextSubstring(rawText);
          if (hit) {
            return hit;
          }
        }
      }
    }

    const fullText = extractTurnText(cardEl, thoughtSelectors);
    return matchTextExactOrWord(fullText) || matchTextSubstring(fullText);
  }

  function extractNativeArguments(cardEl, responseInputEl, argSelectors, thoughtSelectors) {
    if (!cardEl || typeof cardEl.querySelectorAll !== 'function') {
      return {};
    }
    for (const sel of argSelectors || DEFAULT_SELECTORS.nativeFunctionArgs) {
      let nodes;
      try {
        nodes = Array.from(cardEl.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const node of nodes) {
        if (node === responseInputEl || isInsideOwnDock(node)) {
          continue;
        }
        const parsed = extractJsonObjectFromText(node.textContent || '');
        if (parsed !== null) {
          return parsed;
        }
      }
    }
    // Fallback for syntax-highlighted Angular divs that don't use <pre>/<code>
    const cardText = extractTurnText(cardEl, thoughtSelectors);
    const fallbackParsed = extractJsonObjectFromText(cardText);
    if (fallbackParsed !== null) {
      return fallbackParsed;
    }
    return {};
  }

  function extractPendingNativeFunctionCalls(rootDoc, knownToolNames, selectorOverrides) {
    const selectors = mergeSelectors(selectorOverrides);
    if (!rootDoc || typeof rootDoc.querySelectorAll !== 'function') {
      return [];
    }
    const promptEl = queryFirst(rootDoc, selectors.promptInput);
    const seenInputs = new Set();
    const seenButtons = new Set();
    const pending = [];

    function registerCard(card, responseInputEl, explicitSubmitBtn) {
      if (!card || !responseInputEl || seenInputs.has(responseInputEl)) {
        return false;
      }
      if (!isElementVisible(card) || isUserTurnElement(card) || isInsideOwnDock(card)) {
        return false;
      }
      const toolName = extractNativeToolName(
        card,
        knownToolNames,
        selectors.nativeFunctionName,
        selectors.thoughtContainers
      );
      if (!toolName) {
        return false;
      }
      const parentCard = getParentAcrossShadow(card);
      const submitButtonEl =
        explicitSubmitBtn ||
        findSubmitButtonInContainer(card, selectors.nativeResponseSubmit) ||
        (parentCard ? findSubmitButtonInContainer(parentCard, selectors.nativeResponseSubmit) : null);
      if (!submitButtonEl || seenButtons.has(submitButtonEl)) {
        return false;
      }
      seenInputs.add(responseInputEl);
      seenButtons.add(submitButtonEl);
      const args = extractNativeArguments(
        card,
        responseInputEl,
        selectors.nativeFunctionArgs,
        selectors.thoughtContainers
      );
      const fpSeed = `${toolName}:${JSON.stringify(args)}`;
      pending.push({
        index: pending.length,
        tool: toolName,
        arguments: args,
        fingerprint: `native:${replyFingerprint(pending.length, fpSeed)}`,
        cardEl: card,
        responseInputEl,
        submitButtonEl,
      });
      return true;
    }

    // Pass 0 (Send-Button-Anchored): locate visible "Send" / "Submit" buttons (even if disabled),
    // then walk up up to 24 ancestor levels across Shadow DOM until an editable response field AND
    // a known GemLatch tool name appear inside the same enclosing card.
    const sendButtons = findVisibleSendButtons(rootDoc);
    for (const sendBtn of sendButtons) {
      if (seenButtons.has(sendBtn)) {
        continue;
      }
      let ancestor = getParentAcrossShadow(sendBtn);
      let matchedEditable = null;
      for (let depth = 0; depth < 24 && ancestor; depth += 1) {
        if (ancestor === rootDoc || ancestor.tagName === 'BODY' || ancestor.tagName === 'HTML') {
          break;
        }
        if (!matchedEditable) {
          matchedEditable = findEditableInContainer(ancestor, promptEl);
        }
        if (matchedEditable && registerCard(ancestor, matchedEditable, sendBtn)) {
          break;
        }
        ancestor = getParentAcrossShadow(ancestor);
      }
    }

    // Pass 1 (Input-Anchored): locate explicit "Enter function response" inputs directly and walk up
    // up to 24 ancestor levels across Shadow DOM to their enclosing function-call card.
    const explicitInputSelectors = selectors.nativeResponseInput.slice(0, 14);
    for (const inputSel of explicitInputSelectors) {
      const inputs = querySelectorAllDeep(rootDoc, inputSel);
      for (const inputEl of inputs) {
        if (seenInputs.has(inputEl) || !isEditableResponseNode(inputEl, promptEl)) {
          continue;
        }
        let ancestor = getParentAcrossShadow(inputEl);
        for (let depth = 0; depth < 24 && ancestor; depth += 1) {
          if (ancestor === rootDoc || ancestor.tagName === 'BODY' || ancestor.tagName === 'HTML') {
            break;
          }
          if (registerCard(ancestor, inputEl, null)) {
            break;
          }
          ancestor = getParentAcrossShadow(ancestor);
        }
      }
    }

    // Pass 2 (Top-Down): check explicit card container selectors for any remaining cards.
    if (pending.length === 0) {
      for (const sel of selectors.nativeFunctionCards) {
        const cards = querySelectorAllDeep(rootDoc, sel);
        for (let i = 0; i < cards.length; i += 1) {
          const card = cards[i];
          if (!isElementVisible(card) || isUserTurnElement(card) || isInsideOwnDock(card)) {
            continue;
          }
          const responseInputEl =
            findNativeResponseInput(card, promptEl, selectors.nativeResponseInput) ||
            findEditableInContainer(card, promptEl);
          if (responseInputEl) {
            registerCard(card, responseInputEl, null);
          }
        }
        if (pending.length > 0) {
          break;
        }
      }
    }

    return pending;
  }

  function getGeneratingReason(rootDoc, selectorOverrides) {
    const selectors = mergeSelectors(selectorOverrides);
    const stopBtn = queryFirst(rootDoc, selectors.stopButton);
    if (stopBtn && !stopBtn.disabled) {
      const label = getButtonLabel(stopBtn) || (stopBtn.getAttribute && stopBtn.getAttribute('aria-label')) || 'stop';
      return `stopButton(${label})`;
    }
    const runBtn = queryFirst(rootDoc, selectors.runButton);
    if (runBtn) {
      const label = (
        (typeof runBtn.getAttribute === 'function' ? runBtn.getAttribute('aria-label') : '') ||
        runBtn.textContent ||
        ''
      )
        .trim()
        .toLowerCase();
      if (label.includes('stop') || label.includes('cancel') || label.includes('停止')) {
        return `runButton(${label})`;
      }
    }
    if (rootDoc && typeof rootDoc.querySelector === 'function') {
      const busy = rootDoc.querySelector('ms-chat-turn[aria-busy="true"], [data-generating="true"]');
      if (busy && isElementVisible(busy)) {
        return 'busyTurn';
      }
    }
    return null;
  }

  function isGeneratingState(rootDoc, selectorOverrides) {
    return Boolean(getGeneratingReason(rootDoc, selectorOverrides));
  }

  const EXPORTED_API = {
    SCRIPT_VERSION,
    DEFAULT_SELECTORS,
    DEFAULT_CONFIG,
    I18N,
    detectDefaultLang,
    translate,
    generateNonce,
    isPrivateLanHost,
    normalizeBaseUrl,
    sanitizeSchemaNode,
    convertToolsToAiStudioDeclarations,
    summarizeSchema,
    classifyToolRisk,
    buildNativeSystemPrompt,
    buildSystemPrompt,
    parseToolCalls,
    formatNativeFunctionResponse,
    formatToolResults,
    replyFingerprint,
    mergeSelectors,
    extractTurnText,
    extractAssistantReplies,
    extractJsonObjectFromText,
    extractPendingNativeFunctionCalls,
    getGeneratingReason,
    isGeneratingState,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EXPORTED_API;
    return;
  }

  // ==================== Browser Userscript Runtime ====================

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  function loadConfig() {
    try {
      if (typeof GM_getValue === 'function') {
        const raw = GM_getValue(STORAGE_KEY, '') || GM_getValue('gemlatch_aistudio_config_v1', '');
        if (raw) {
          const parsed = JSON.parse(raw);
          return Object.assign({}, DEFAULT_CONFIG, parsed);
        }
      }
    } catch {
      // Fall back to defaults.
    }
    return Object.assign({}, DEFAULT_CONFIG);
  }

  function saveConfig(cfg) {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, JSON.stringify(cfg));
      }
    } catch {
      // Ignore storage failures.
    }
  }

  function gmRequest({ method, url, headers, body, timeoutMs }) {
    return new Promise((resolve, reject) => {
      const requestFn =
        typeof GM_xmlhttpRequest === 'function'
          ? GM_xmlhttpRequest
          : typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function'
            ? GM.xmlHttpRequest.bind(GM)
            : null;
      if (!requestFn) {
        reject(new Error('GM_xmlhttpRequest is unavailable. Ensure Tampermonkey/Stay grants it.'));
        return;
      }
      const isNarrowViewport = typeof window !== 'undefined' && window.innerWidth <= 640;
      const isLoopbackUrl = /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(String(url || ''));
      requestFn({
        method: method || 'GET',
        url,
        headers: headers || {},
        data: body !== undefined ? body : undefined,
        timeout: timeoutMs || 310000,
        onload(resp) {
          let json = null;
          try {
            json = resp.responseText ? JSON.parse(resp.responseText) : null;
          } catch {
            json = null;
          }
          resolve({
            status: resp.status,
            text: resp.responseText || '',
            json,
          });
        },
        onerror() {
          const hint =
            isNarrowViewport && isLoopbackUrl
              ? ' (Mobile: use your PC LAN IP like http://192.168.x.x:3006 and start gemlatch with --allow-lan)'
              : '';
          reject(new Error(`Network error reaching GemLatch gateway${hint}`));
        },
        ontimeout() {
          reject(new Error('Request to GemLatch gateway timed out'));
        },
      });
    });
  }

  function setNativeInputValue(el, value) {
    if (!el) {
      return false;
    }
    if (typeof el.focus === 'function') {
      el.focus();
    }
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor && typeof descriptor.set === 'function') {
        descriptor.set.call(el, value);
      } else {
        el.value = value;
      }
      if (typeof InputEvent === 'function') {
        el.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            cancelable: true,
            inputType: 'insertText',
            data: value,
          })
        );
      } else {
        el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      }
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
      if (typeof KeyboardEvent === 'function') {
        el.dispatchEvent(new KeyboardEvent('keyup', { key: '}', bubbles: true, cancelable: true }));
      }
      return true;
    }
    if (
      el.isContentEditable ||
      (typeof el.getAttribute === 'function' &&
        (el.getAttribute('contenteditable') === 'true' ||
          el.getAttribute('role') === 'textbox'))
    ) {
      try {
        const sel = window.getSelection && window.getSelection();
        if (sel && document.createRange) {
          const range = document.createRange();
          range.selectNodeContents(el);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        if (typeof document.execCommand === 'function') {
          document.execCommand('insertText', false, value);
        }
      } catch {
        // Fallback below if execCommand is unavailable.
      }
      if ((el.textContent || '').trim() !== String(value).trim()) {
        el.textContent = value;
        if (typeof InputEvent === 'function') {
          el.dispatchEvent(
            new InputEvent('input', {
              bubbles: true,
              cancelable: true,
              inputType: 'insertText',
              data: value,
            })
          );
        } else {
          el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
        }
      }
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
      return true;
    }
    return false;
  }

  function triggerSendMessage(text, selectorOverrides) {
    const selectors = mergeSelectors(selectorOverrides);
    const input = queryFirst(document, selectors.promptInput);
    if (!input) {
      return { ok: false, error: 'Prompt input element not found (use Probe DOM to inspect selectors)' };
    }
    if (!setNativeInputValue(input, text)) {
      return { ok: false, error: 'Failed to set text on prompt input element' };
    }
    setTimeout(() => {
      const runBtn = queryFirst(document, selectors.runButton);
      if (runBtn && !runBtn.disabled) {
        runBtn.click();
        return;
      }
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    }, 180);
    return { ok: true };
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'className') {
          node.className = v;
        } else if (k === 'text') {
          node.textContent = v;
        } else if (k === 'style' && typeof v === 'object') {
          Object.assign(node.style, v);
        } else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v !== undefined && v !== null) {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child !== null && child !== undefined) {
          node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
        }
      }
    }
    return node;
  }

  function injectStyles() {
    const css = `
      #gl-backdrop {
        display: none;
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.52);
        z-index: 2147482999;
        backdrop-filter: blur(2px);
      }
      #gl-dock {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483000;
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 12px;
        color: #e6edf3;
        box-sizing: border-box;
      }
      #gl-dock *, #gl-dock *::before, #gl-dock *::after {
        box-sizing: border-box;
      }
      #gl-dock.gl-collapsed #gl-panel { display: none; }
      #gl-dock:not(.gl-collapsed) #gl-toggle-btn { display: none; }
      #gl-toggle-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #111827;
        color: #e6edf3;
        border: 1px solid #334155;
        border-radius: 999px;
        padding: 7px 12px;
        cursor: pointer;
        font-size: 12px;
        font-weight: 700;
        box-shadow: 0 4px 16px rgba(0,0,0,0.35);
        touch-action: none;
        user-select: none;
      }
      #gl-toggle-btn:hover { background: #1e293b; }
      .gl-sheet-handle {
        display: none;
        width: 38px;
        height: 4px;
        border-radius: 999px;
        background: #475569;
        margin: 0 auto 4px;
        flex-shrink: 0;
      }
      #gl-panel {
        width: 370px;
        max-width: calc(100vw - 24px);
        max-height: 84vh;
        overflow-y: auto;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        background: #0f172a;
        border: 1px solid #334155;
        border-radius: 8px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
      }
      .gl-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        border-bottom: 1px solid #1e293b;
        padding-bottom: 6px;
      }
      .gl-title {
        font-weight: 700;
        font-size: 13px;
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .gl-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #64748b;
        display: inline-block;
        flex-shrink: 0;
      }
      .gl-dot.ok { background: #22c55e; }
      .gl-dot.warn { background: #f59e0b; }
      .gl-dot.err { background: #ef4444; }
      .gl-section {
        background: #111c33;
        border: 1px solid #1e293b;
        border-radius: 6px;
        padding: 8px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .gl-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .gl-row-wrap {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .gl-label {
        color: #94a3b8;
        font-size: 11px;
        font-weight: 600;
      }
      .gl-input, .gl-select, .gl-textarea {
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
        background: #0b1220;
        color: #e6edf3;
        border: 1px solid #334155;
        border-radius: 4px;
        padding: 5px 7px;
        font-size: 12px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
      .gl-textarea { min-height: 64px; resize: vertical; }
      .gl-btn {
        background: #1e293b;
        color: #e6edf3;
        border: 1px solid #334155;
        border-radius: 4px;
        padding: 5px 8px;
        cursor: pointer;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .gl-btn:hover { background: #334155; }
      .gl-btn.primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
      .gl-btn.primary:hover { background: #1d4ed8; }
      .gl-btn.danger { background: #991b1b; border-color: #dc2626; color: #fff; }
      .gl-btn.danger:hover { background: #b91c1c; }
      .gl-btn.success { background: #166534; border-color: #22c55e; color: #fff; }
      .gl-btn.success:hover { background: #15803d; }
      .gl-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
        color: #cbd5e1;
        word-break: break-all;
      }
      .gl-approval {
        background: #23180b;
        border: 1px solid #d97706;
        border-radius: 6px;
        padding: 8px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .gl-pre {
        margin: 0;
        padding: 6px;
        background: #0b1220;
        border: 1px solid #334155;
        border-radius: 4px;
        max-height: 150px;
        overflow: auto;
        white-space: pre-wrap;
        word-break: break-word;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
      }
      .gl-log {
        max-height: 140px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 11px;
      }
      .gl-log-entry {
        padding: 3px 5px;
        border-radius: 3px;
        background: #0b1220;
        border-left: 3px solid #475569;
      }
      .gl-log-entry.ok { border-left-color: #22c55e; }
      .gl-log-entry.err { border-left-color: #ef4444; }
      .gl-log-entry.warn { border-left-color: #f59e0b; }
      .gl-details summary {
        cursor: pointer;
        color: #94a3b8;
        font-weight: 600;
        font-size: 11px;
        user-select: none;
      }
      @media (max-width: 640px) {
        #gl-backdrop.gl-open {
          display: block;
        }
        #gl-dock.gl-collapsed {
          right: 10px;
          left: auto;
          bottom: var(--gl-fab-bottom, 240px);
          width: auto;
        }
        #gl-dock:not(.gl-collapsed) {
          left: 0;
          right: 0;
          bottom: 0;
          width: 100%;
        }
        #gl-toggle-btn {
          padding: 8px 12px;
          font-size: 13px;
          box-shadow: 0 6px 20px rgba(0,0,0,0.45);
        }
        .gl-sheet-handle {
          display: block;
        }
        #gl-panel {
          width: 100%;
          max-width: 100%;
          max-height: 78dvh;
          border-radius: 16px 16px 0 0;
          border-left: none;
          border-right: none;
          border-bottom: none;
          padding: 10px 14px calc(18px + env(safe-area-inset-bottom, 0px));
          gap: 10px;
        }
        .gl-section {
          padding: 10px;
          gap: 8px;
          border-radius: 8px;
        }
        .gl-title {
          font-size: 14px;
        }
        .gl-label, .gl-details summary {
          font-size: 12px;
        }
        .gl-input, .gl-select, .gl-textarea {
          font-size: 16px;
          min-height: 40px;
          padding: 7px 10px;
          border-radius: 6px;
        }
        .gl-btn {
          min-height: 36px;
          padding: 7px 11px;
          font-size: 13px;
          border-radius: 6px;
        }
        .gl-mono, .gl-log, .gl-pre {
          font-size: 12px;
        }
      }
    `;
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(css);
    } else {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.appendChild(style);
    }
  }

  function createController() {
    const config = loadConfig();
    const initialLang = detectDefaultLang(config.lang);
    config.lang = initialLang;
    const state = {
      lang: initialLang,
      connected: false,
      health: null,
      toolsPayload: null,
      declarations: null,
      nonce: generateNonce(),
      statusKey: 'statusNotConnected',
      statusParams: null,
      statusText: translate(initialLang, 'statusNotConnected'),
      statusKind: 'idle',
      busy: false,
      aborted: false,
      sessionAllowWrites: false,
      consecutiveTurns: 0,
      processedFingerprints: new Set(),
      pendingApproval: null,
      lastSeenFingerprint: null,
      lastSeenChangedAt: 0,
      lastSeenNativeKey: null,
      lastSeenNativeAt: 0,
      lastNativeSubmittedAt: 0,
      lastDispatchedTaskId: null,
      lastHref: typeof location !== 'undefined' ? location.href : '',
      logs: [],
    };

    const ui = {};

    function t(key, params) {
      return translate(state.lang, key, params);
    }

    function addLog(message, kind) {
      const now = new Date();
      const ts = now.toTimeString().slice(0, 8);
      state.logs.unshift({ ts, message, kind: kind || 'info' });
      if (state.logs.length > 40) {
        state.logs.length = 40;
      }
      renderLogs();
    }

    function setStatusKey(key, kind, params) {
      state.statusKey = key;
      state.statusParams = params || null;
      setStatus(t(key, params), kind);
    }

    function setStatus(text, kind) {
      state.statusText = text;
      state.statusKind = kind || 'idle';
      if (ui.statusText) {
        ui.statusText.textContent = text;
      }
      const dotClass = `gl-dot ${kind === 'ok' || kind === 'warn' || kind === 'err' ? kind : ''}`;
      if (ui.dot) {
        ui.dot.className = dotClass;
      }
      if (ui.fabDot) {
        ui.fabDot.className = dotClass;
      }
    }

    function renderLogs() {
      if (!ui.logBox) {
        return;
      }
      ui.logBox.textContent = '';
      for (const item of state.logs) {
        const cls =
          item.kind === 'ok'
            ? 'gl-log-entry ok'
            : item.kind === 'err'
              ? 'gl-log-entry err'
              : item.kind === 'warn'
                ? 'gl-log-entry warn'
                : 'gl-log-entry';
        ui.logBox.appendChild(el('div', { className: cls, text: `[${item.ts}] ${item.message}` }));
      }
    }

    function renderApproval() {
      if (!ui.approvalSlot) {
        return;
      }
      ui.approvalSlot.textContent = '';
      const pending = state.pendingApproval;
      if (!pending) {
        return;
      }
      const riskLabel = pending.risk === 'read' ? t('riskRead') : t('riskWrite');
      const box = el('div', { className: 'gl-approval' }, [
        el('div', {
          className: 'gl-label',
          style: { color: '#fbbf24' },
          text: t('approvalTitle', { risk: riskLabel, tool: pending.call.tool }),
        }),
        el('pre', {
          className: 'gl-pre',
          text: JSON.stringify(pending.call.arguments, null, 2),
        }),
        el('div', { className: 'gl-row-wrap' }, [
          el('button', {
            className: 'gl-btn success',
            text: t('btnAllowOnce'),
            onClick: () => {
              const resolver = pending.resolve;
              state.pendingApproval = null;
              renderApproval();
              resolver('allow');
            },
          }),
          el('button', {
            className: 'gl-btn primary',
            text: t('btnAllowWritesSession'),
            onClick: () => {
              state.sessionAllowWrites = true;
              const resolver = pending.resolve;
              state.pendingApproval = null;
              renderApproval();
              resolver('allow');
            },
          }),
          el('button', {
            className: 'gl-btn danger',
            text: t('btnDeny'),
            onClick: () => {
              const resolver = pending.resolve;
              state.pendingApproval = null;
              renderApproval();
              resolver('deny');
            },
          }),
        ]),
      ]);
      ui.approvalSlot.appendChild(box);
    }

    function requestApproval(call, risk) {
      return new Promise((resolve) => {
        state.pendingApproval = { call, risk, resolve };
        setStatusKey('statusAwaitingApproval', 'warn', { tool: call.tool });
        renderApproval();
      });
    }

    async function apiFetch(path, options) {
      const base = normalizeBaseUrl(config.baseUrl);
      const key = String(config.secretKey || '').trim();
      if (!key) {
        throw new Error(t('errSecretEmpty'));
      }
      const method = (options && options.method) || 'GET';
      const headers = {
        Authorization: `Bearer ${key}`,
      };
      let body;
      if (options && options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(options.body);
      }
      const resp = await gmRequest({
        method,
        url: `${base}${path}`,
        headers,
        body,
      });
      if (resp.status === 401) {
        throw new Error(t('errUnauthorized'));
      }
      if (resp.status === 403) {
        const reason =
          resp.json && typeof resp.json.reason === 'string' ? ` (${resp.json.reason})` : '';
        throw new Error(`${t('errForbidden')}${reason}`);
      }
      if (resp.status >= 400) {
        const msg =
          (resp.json && (resp.json.message || resp.json.error)) ||
          resp.text ||
          `HTTP ${resp.status}`;
        throw new Error(String(msg));
      }
      return resp.json;
    }

    async function connectAndSync() {
      try {
        setStatusKey('statusConnecting', 'warn');
        const health = await apiFetch('/bridge/health');
        const toolsPayload = await apiFetch('/bridge/tools');
        let declarations = null;
        try {
          const declPayload = await apiFetch('/bridge/tools/declarations');
          if (declPayload && Array.isArray(declPayload.declarations)) {
            declarations = declPayload.declarations;
          }
        } catch {
          declarations = convertToolsToAiStudioDeclarations(toolsPayload.tools);
        }
        state.connected = true;
        state.health = health;
        state.toolsPayload = toolsPayload;
        state.declarations = declarations || convertToolsToAiStudioDeclarations(toolsPayload.tools);
        if (ui.workspaceInfo) {
          ui.workspaceInfo.textContent = `${health.root} (${health.fs_mode}, ${health.tools} tools${health.shell_exec ? ', shell_exec' : ''}${health.delegate ? ', delegate' : ''})`;
        }
        if (ui.workspaceInput) {
          ui.workspaceInput.value = health.root || '';
        }
        setStatusKey('statusConnected', 'ok', { count: health.tools });
        addLog(t('logConnected', { version: health.version, root: health.root }), 'ok');
      } catch (err) {
        state.connected = false;
        const msg = err && err.message ? err.message : String(err);
        setStatusKey('statusError', 'err', { msg });
        addLog(t('logConnectFailed', { msg }), 'err');
      }
    }

    async function switchWorkspace() {
      const nextRoot = ui.workspaceInput ? ui.workspaceInput.value.trim() : '';
      if (!nextRoot) {
        addLog(t('logWorkspaceEmpty'), 'warn');
        return;
      }
      try {
        const res = await apiFetch('/bridge/workspace', {
          method: 'POST',
          body: { root: nextRoot },
        });
        addLog(t('logWorkspaceSwitched', { root: res.root }), 'ok');
        await connectAndSync();
      } catch (err) {
        addLog(t('logWorkspaceFailed', { msg: err.message || err }), 'err');
      }
    }

    async function copyFunctionDeclarations() {
      try {
        if (!state.toolsPayload) {
          throw new Error(t('errConnectFirst'));
        }
        const decls =
          state.declarations || convertToolsToAiStudioDeclarations(state.toolsPayload.tools);
        const text = JSON.stringify(decls, null, 2);
        await navigator.clipboard.writeText(text);
        addLog(t('logCopiedDecls', { count: decls.length }), 'ok');
      } catch (err) {
        addLog(t('logCopyDeclsFailed', { msg: err.message || err }), 'err');
      }
    }

    function getPromptText() {
      if (!state.toolsPayload) {
        throw new Error(t('errConnectFirst'));
      }
      const opts = { workspaceRoot: state.health && state.health.root };
      if (config.protocolMode === 'native') {
        return buildNativeSystemPrompt(state.toolsPayload, opts);
      }
      return buildSystemPrompt(state.toolsPayload, state.nonce, opts);
    }

    async function copySystemPrompt() {
      try {
        const prompt = getPromptText();
        await navigator.clipboard.writeText(prompt);
        addLog(
          config.protocolMode === 'native'
            ? t('logCopiedSysNative')
            : t('logCopiedSysText', { nonce: state.nonce }),
          'ok'
        );
      } catch (err) {
        addLog(t('logCopyFailed', { msg: err.message || err }), 'err');
      }
    }

    async function injectSystemPrompt() {
      try {
        const prompt = getPromptText();
        const selectors = mergeSelectors(config.selectorOverrides);
        const sysInput = queryFirst(document, selectors.systemInput);
        if (sysInput && setNativeInputValue(sysInput, prompt)) {
          addLog(
            config.protocolMode === 'native'
              ? t('logInjectedSysNative')
              : t('logInjectedSysText', { nonce: state.nonce }),
            'ok'
          );
          return;
        }
        await navigator.clipboard.writeText(prompt);
        addLog(t('logSysBoxClosed'), 'warn');
      } catch (err) {
        addLog(t('logInjectFailed', { msg: err.message || err }), 'err');
      }
    }

    async function abortAll() {
      state.aborted = true;
      state.consecutiveTurns = 0;
      if (state.pendingApproval) {
        const resolver = state.pendingApproval.resolve;
        state.pendingApproval = null;
        renderApproval();
        resolver('deny');
      }
      try {
        const res = await apiFetch('/bridge/abort', { method: 'POST', body: {} });
        addLog(t('logAborted', { count: res.cancelled || 0 }), 'warn');
      } catch (err) {
        addLog(t('logAbortLocalOnly', { msg: err.message || err }), 'warn');
      }
      setStatusKey('statusAborted', 'warn');
    }

    function knownToolNames() {
      if (!state.toolsPayload || !Array.isArray(state.toolsPayload.tools)) {
        return [];
      }
      return state.toolsPayload.tools.map((t) => t.name).filter(Boolean);
    }

    function describeNodeShape(node) {
      if (!node) {
        return null;
      }
      const tag = (node.tagName || '').toLowerCase();
      const cls =
        typeof node.className === 'string'
          ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 4).join('.')
          : '';
      const role = typeof node.getAttribute === 'function' ? node.getAttribute('role') : null;
      const aria = typeof node.getAttribute === 'function' ? node.getAttribute('aria-label') : null;
      const ph = typeof node.getAttribute === 'function' ? node.getAttribute('placeholder') : null;
      const ce = typeof node.getAttribute === 'function' ? node.getAttribute('contenteditable') : null;
      return {
        tag: cls ? `${tag}.${cls}` : tag,
        role: role || undefined,
        aria: aria ? aria.slice(0, 60) : undefined,
        placeholder: ph ? ph.slice(0, 60) : undefined,
        contenteditable: ce !== null ? ce : undefined,
        disabled: Boolean(node.disabled) || (node.getAttribute && node.getAttribute('aria-disabled') === 'true') || undefined,
      };
    }

    function buildDomDebugSnapshot() {
      const selectors = mergeSelectors(config.selectorOverrides);
      const genReason = getGeneratingReason(document, config.selectorOverrides);
      const sendButtons = findVisibleSendButtons(document);
      const tools = knownToolNames();
      const nativePending = extractPendingNativeFunctionCalls(document, tools, config.selectorOverrides);
      const promptEl = queryFirst(document, selectors.promptInput);
      const runEl = queryFirst(document, selectors.runButton);

      const sendReports = sendButtons.slice(0, 6).map((btn) => {
        const chain = [];
        let cur = btn;
        for (let depth = 0; depth < 14 && cur; depth += 1) {
          if (cur === document || cur.tagName === 'BODY' || cur.tagName === 'HTML') {
            break;
          }
          const editable = depth > 0 ? findEditableInContainer(cur, promptEl) : null;
          const tool =
            depth > 0
              ? extractNativeToolName(
                  cur,
                  tools,
                  selectors.nativeFunctionName,
                  selectors.thoughtContainers
                )
              : null;
          const headerNode =
            depth >= 5 && typeof cur.querySelector === 'function'
              ? cur.querySelector('mat-expansion-panel-header, mat-panel-title')
              : null;
          chain.push({
            depth,
            node: describeNodeShape(cur),
            hasEditable: editable ? describeNodeShape(editable) : null,
            matchedTool: tool || null,
            headerSample: headerNode
              ? String(headerNode.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)
              : undefined,
          });
          cur = getParentAcrossShadow(cur);
        }
        return {
          label: getButtonLabel(btn).slice(0, 40),
          button: describeNodeShape(btn),
          ancestors: chain,
        };
      });

      const visibleEditables = [
        ...querySelectorAllDeep(document, 'input'),
        ...querySelectorAllDeep(document, 'textarea'),
        ...querySelectorAllDeep(document, '[contenteditable="true"]'),
        ...querySelectorAllDeep(document, '[role="textbox"]'),
      ]
        .filter((n) => isEditableResponseNode(n, promptEl))
        .slice(0, 10)
        .map((n) => describeNodeShape(n));

      return {
        scriptVersion: SCRIPT_VERSION,
        protocolMode: config.protocolMode,
        connected: state.connected,
        toolsLoaded: tools,
        generating: genReason || false,
        promptFound: Boolean(promptEl),
        runFound: Boolean(runEl),
        sendButtonsCount: sendButtons.length,
        nativeCardsCount: nativePending.length,
        nativeCards: nativePending.map((c) => ({
          tool: c.tool,
          arguments: c.arguments,
          input: describeNodeShape(c.responseInputEl),
          submit: describeNodeShape(c.submitButtonEl),
        })),
        sendReports,
        visibleEditables,
      };
    }

    function probeDom() {
      const selectors = mergeSelectors(config.selectorOverrides);
      const promptEl = queryFirst(document, selectors.promptInput);
      const runEl = queryFirst(document, selectors.runButton);
      const genReason = getGeneratingReason(document, config.selectorOverrides);
      const sendButtons = findVisibleSendButtons(document);
      const tools = knownToolNames();
      const nativePending = extractPendingNativeFunctionCalls(
        document,
        tools,
        config.selectorOverrides
      );
      const cardNames = nativePending.map((c) => c.tool).join(',');
      const summary = [
        `v${SCRIPT_VERSION}`,
        `gen=${genReason ? `BUSY(${genReason})` : 'idle'}`,
        `tools=${tools.length}`,
        `sendBtns=${sendButtons.length}`,
        `nativeCards=${nativePending.length}${cardNames ? `(${cardNames})` : ''}`,
        `prompt=${promptEl ? 'OK' : 'MISS'}`,
        `run=${runEl ? 'OK' : 'MISS'}`,
      ].join(' | ');
      addLog(`DOM Probe: ${summary}`, nativePending.length > 0 ? 'ok' : 'warn');
    }

    async function copyDomDebug() {
      try {
        const snapshot = buildDomDebugSnapshot();
        await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
        addLog(
          t('logCopiedDomDebug', {
            sendBtns: snapshot.sendButtonsCount,
            cards: snapshot.nativeCardsCount,
          }),
          'ok'
        );
      } catch (err) {
        addLog(t('logCopyDomDebugFailed', { msg: err.message || err }), 'err');
      }
    }

    async function runPendingCardNow() {
      if (!state.connected || !state.toolsPayload) {
        addLog(t('logConnectFirst'), 'warn');
        return;
      }
      if (state.busy) {
        addLog(t('logBusyWait'), 'warn');
        return;
      }
      const pending = extractPendingNativeFunctionCalls(
        document,
        knownToolNames(),
        config.selectorOverrides
      );
      if (pending.length === 0) {
        probeDom();
        addLog(t('logNoCardMatched'), 'warn');
        return;
      }
      addLog(
        t('logManualTrigger', { tools: pending.map((p) => p.tool).join(', ') }),
        'ok'
      );
      await executeNativePendingCalls(pending);
    }

    async function runSingleToolCall(call) {
      if (state.aborted) {
        return {
          tool: call.tool,
          ok: false,
          is_error: true,
          denied: true,
          error: 'Aborted by user',
        };
      }
      const toolsList = (state.toolsPayload && state.toolsPayload.tools) || [];
      const risk = classifyToolRisk(call.tool, toolsList);
      const needsApproval =
        config.approvalMode === 'all' ||
        (config.approvalMode === 'writes' && risk !== 'read' && !state.sessionAllowWrites);

      if (needsApproval) {
        const decision = await requestApproval(call, risk);
        if (decision !== 'allow') {
          addLog(t('logDenied', { tool: call.tool }), 'warn');
          return {
            tool: call.tool,
            ok: false,
            is_error: true,
            denied: true,
            error: 'User denied execution of this tool call.',
          };
        }
      }

      const started = Date.now();
      setStatusKey('statusRunningTool', 'warn', { tool: call.tool });
      try {
        const res = await apiFetch('/bridge/tools/call', {
          method: 'POST',
          body: {
            name: call.tool,
            arguments: call.arguments,
          },
        });
        const elapsed = Date.now() - started;
        addLog(
          `${call.tool} (${elapsed}ms) ${res.is_error ? 'ERR' : 'OK'}`,
          res.is_error ? 'err' : 'ok'
        );
        return res;
      } catch (err) {
        const elapsed = Date.now() - started;
        const msg = err && err.message ? err.message : String(err);
        addLog(`${call.tool} failed (${elapsed}ms): ${msg}`, 'err');
        return {
          tool: call.tool,
          ok: false,
          is_error: true,
          error: msg,
        };
      }
    }

    async function executeNativePendingCalls(pendingCalls) {
      if (!pendingCalls || pendingCalls.length === 0) {
        return;
      }
      if (state.consecutiveTurns >= config.maxTurns) {
        addLog(t('logMaxTurnsPaused', { max: config.maxTurns }), 'warn');
        setStatusKey('statusMaxTurns', 'warn');
        return;
      }

      state.busy = true;
      state.aborted = false;
      state.consecutiveTurns += 1;

      const submitTargets = [];
      let filledCount = 0;

      for (const item of pendingCalls) {
        state.processedFingerprints.add(item.fingerprint);
        addLog(t('logDetectedCard', { tool: item.tool }), 'ok');
        const result = await runSingleToolCall({
          tool: item.tool,
          arguments: item.arguments,
        });
        if (state.aborted) {
          break;
        }
        const jsonResponse = formatNativeFunctionResponse(result, config.maxResultChars);
        if (setNativeInputValue(item.responseInputEl, jsonResponse)) {
          filledCount += 1;
          addLog(
            t('logFilledResponse', {
              tool: item.tool,
              tag: (item.responseInputEl.tagName || 'field').toLowerCase(),
              chars: jsonResponse.length,
            }),
            'ok'
          );
          if (item.submitButtonEl) {
            submitTargets.push({ btn: item.submitButtonEl, input: item.responseInputEl });
          }
        } else {
          addLog(t('logFillFailed', { tool: item.tool }), 'err');
        }
      }

      state.busy = false;
      if (state.aborted || filledCount === 0) {
        return;
      }

      const uniqueBtns = new Map();
      for (const target of submitTargets) {
        if (!uniqueBtns.has(target.btn)) {
          uniqueBtns.set(target.btn, target.input);
        }
      }

      let attempts = 0;
      const trySubmit = () => {
        attempts += 1;
        let clicked = 0;
        let stillDisabled = false;
        for (const [btn] of uniqueBtns.entries()) {
          const isDisabled =
            !btn ||
            btn.disabled ||
            (typeof btn.getAttribute === 'function' &&
              btn.getAttribute('aria-disabled') === 'true');
          if (!isDisabled) {
            btn.click();
            clicked += 1;
          } else {
            stillDisabled = true;
          }
        }
        if (stillDisabled && attempts < 15) {
          setTimeout(trySubmit, 100);
          return;
        }
        if (clicked > 0) {
          addLog(t('logClickedSend', { count: clicked }), 'ok');
        } else {
          for (const [, inputEl] of uniqueBtns.entries()) {
            if (inputEl) {
              inputEl.dispatchEvent(
                new KeyboardEvent('keydown', {
                  key: 'Enter',
                  code: 'Enter',
                  bubbles: true,
                  cancelable: true,
                })
              );
            }
          }
          addLog(t('logSendStillDisabled'), 'warn');
        }
        state.lastNativeSubmittedAt = Date.now();
        setStatusKey('statusSubmittedNative', 'ok', {
          count: filledCount,
          turn: state.consecutiveTurns,
          max: config.maxTurns,
        });
      };
      setTimeout(trySubmit, 160);
    }

    async function executeCallsForReply(reply) {
      const parsed = parseToolCalls(reply.text, state.nonce);
      if (parsed.calls.length === 0 && parsed.errors.length === 0) {
        return;
      }
      if (!state.connected || !state.toolsPayload) {
        addLog(t('logConnectFirst'), 'warn');
        return;
      }
      if (state.consecutiveTurns >= config.maxTurns) {
        addLog(t('logMaxTurnsPaused', { max: config.maxTurns }), 'warn');
        setStatusKey('statusMaxTurns', 'warn');
        return;
      }

      state.busy = true;
      state.aborted = false;
      state.consecutiveTurns += 1;
      const results = [];

      for (const parseErr of parsed.errors) {
        results.push({
          tool: 'protocol_parser',
          ok: false,
          is_error: true,
          error: parseErr.error,
        });
        addLog(`Parse error: ${parseErr.error}`, 'err');
      }

      for (const call of parsed.calls) {
        results.push(await runSingleToolCall(call));
      }

      state.busy = false;
      if (state.aborted) {
        return;
      }

      const formatted = formatToolResults(results, state.nonce, config.maxResultChars);
      const sent = triggerSendMessage(formatted, config.selectorOverrides);
      if (sent.ok) {
        setStatusKey('statusSentText', 'ok', {
          count: results.length,
          turn: state.consecutiveTurns,
          max: config.maxTurns,
        });
      } else {
        setStatusKey('statusSendFailed', 'err');
        addLog(sent.error, 'err');
      }
    }

    async function pollChatDom() {
      if (typeof location !== 'undefined' && location.href !== state.lastHref) {
        state.lastHref = location.href;
        state.processedFingerprints.clear();
        state.lastSeenFingerprint = null;
        state.lastSeenNativeKey = null;
        state.consecutiveTurns = 0;
        state.sessionAllowWrites = false;
      }
      if (!config.autoLoop || !state.connected || state.busy) {
        return;
      }
      if (isGeneratingState(document, config.selectorOverrides)) {
        state.lastSeenChangedAt = Date.now();
        state.lastSeenNativeAt = Date.now();
        return;
      }

      // 1. Official AI Studio Native Function Calling Cards
      if (config.protocolMode === 'native' || config.protocolMode === 'auto') {
        const pendingNative = extractPendingNativeFunctionCalls(
          document,
          knownToolNames(),
          config.selectorOverrides
        ).filter((item) => !state.processedFingerprints.has(item.fingerprint));

        if (pendingNative.length > 0) {
          const batchKey = pendingNative.map((p) => p.fingerprint).join('|');
          const now = Date.now();
          if (state.lastSeenNativeKey !== batchKey) {
            state.lastSeenNativeKey = batchKey;
            state.lastSeenNativeAt = now;
            return;
          }
          if (now - state.lastSeenNativeAt < config.settleMs) {
            return;
          }
          await executeNativePendingCalls(pendingNative);
          return;
        }
        if (
          state.consecutiveTurns > 0 &&
          state.lastNativeSubmittedAt > 0 &&
          Date.now() - state.lastNativeSubmittedAt > 5000
        ) {
          state.consecutiveTurns = 0;
          state.lastNativeSubmittedAt = 0;
          setStatusKey('statusConnected', 'ok', { count: (state.health && state.health.tools) || 0 });
        }
      }

      // 2. Text-Protocol Fallback (<<<GL_CALL_{nonce}>>>)
      if (config.protocolMode === 'text' || config.protocolMode === 'auto') {
        const replies = extractAssistantReplies(document, config.selectorOverrides);
        if (replies.length === 0) {
          return;
        }
        const latest = replies[replies.length - 1];
        if (state.processedFingerprints.has(latest.fingerprint)) {
          return;
        }
        const now = Date.now();
        if (state.lastSeenFingerprint !== latest.fingerprint) {
          state.lastSeenFingerprint = latest.fingerprint;
          state.lastSeenChangedAt = now;
          return;
        }
        if (now - state.lastSeenChangedAt < config.settleMs) {
          return;
        }
        const parsed = parseToolCalls(latest.text, state.nonce);
        if (parsed.calls.length === 0 && parsed.errors.length === 0) {
          state.processedFingerprints.add(latest.fingerprint);
          if (state.consecutiveTurns > 0) {
            state.consecutiveTurns = 0;
            setStatusKey('statusConnected', 'ok', { count: (state.health && state.health.tools) || 0 });
          }
          return;
        }
        state.processedFingerprints.add(latest.fingerprint);
        await executeCallsForReply(latest);
      }
    }

    async function pollDelegateTasks() {
      if (!config.delegatePolling || !state.connected || state.busy) {
        return;
      }
      if (!state.health || !state.health.delegate) {
        return;
      }
      if (isGeneratingState(document, config.selectorOverrides)) {
        return;
      }
      try {
        const data = await apiFetch('/bridge/tasks');
        const latest = data && data.latest;
        if (!latest || !latest.task_id) {
          return;
        }
        if (latest.status === 'Pending' && state.lastDispatchedTaskId !== latest.task_id) {
          state.lastDispatchedTaskId = latest.task_id;
          state.consecutiveTurns = 0;
          const kickoff =
            config.protocolMode === 'native'
              ? `A new delegated task (${latest.task_id}) is pending on GemLatch TaskBus. Call the get_pending_task function with {"task_id": ${JSON.stringify(latest.task_id)}}, execute the task, and finish by calling report_task_done.`
              : [
                  `A new delegated task (${latest.task_id}) is pending on the local GemLatch TaskBus.`,
                  `Call get_pending_task with {"task_id": ${JSON.stringify(latest.task_id)}} using the <<<GL_CALL_${state.nonce}>>> protocol, execute the task, and finish by calling report_task_done.`,
                ].join('\n');
          const sent = triggerSendMessage(kickoff, config.selectorOverrides);
          if (sent.ok) {
            addLog(`Dispatched pending delegate task ${latest.task_id}`, 'ok');
          } else {
            addLog(`Failed to dispatch task ${latest.task_id}: ${sent.error}`, 'err');
          }
        }
      } catch {
        // Ignore transient polling errors.
      }
    }

    function mountUi() {
      if (document.getElementById('gl-dock')) {
        return;
      }
      injectStyles();

      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 640;
      const initialCollapsed =
        typeof config.collapsed === 'boolean' ? config.collapsed : isMobileViewport;
      config.collapsed = initialCollapsed;

      const backdrop = el('div', {
        id: 'gl-backdrop',
        className: initialCollapsed ? '' : 'gl-open',
        onClick: () => {
          setCollapsed(true);
        },
      });

      const dock = el('div', { id: 'gl-dock', className: initialCollapsed ? 'gl-collapsed' : '' });
      if (typeof config.fabBottom === 'number' && Number.isFinite(config.fabBottom)) {
        const clamped = Math.max(84, Math.min(config.fabBottom, Math.max(180, window.innerHeight - 96)));
        dock.style.setProperty('--gl-fab-bottom', `${Math.round(clamped)}px`);
      }

      function setCollapsed(nextCollapsed) {
        config.collapsed = Boolean(nextCollapsed);
        saveConfig(config);
        dock.className = config.collapsed ? 'gl-collapsed' : '';
        backdrop.className = config.collapsed ? '' : 'gl-open';
      }

      ui.fabDot = el('span', { className: 'gl-dot' });
      let dragState = null;
      let suppressNextClick = false;
      const toggleBtn = el('button', {
        id: 'gl-toggle-btn',
        type: 'button',
        onClick: () => {
          if (suppressNextClick) {
            suppressNextClick = false;
            return;
          }
          setCollapsed(!config.collapsed);
        },
      }, [ui.fabDot, 'GemLatch']);

      toggleBtn.addEventListener('pointerdown', (e) => {
        if (typeof window === 'undefined' || window.innerWidth > 640) {
          return;
        }
        const rect = dock.getBoundingClientRect();
        dragState = {
          pointerId: e.pointerId,
          startY: e.clientY,
          startBottom: window.innerHeight - rect.bottom,
          moved: false,
        };
        if (typeof toggleBtn.setPointerCapture === 'function') {
          try {
            toggleBtn.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic events.
          }
        }
      });

      toggleBtn.addEventListener('pointermove', (e) => {
        if (!dragState || e.pointerId !== dragState.pointerId) {
          return;
        }
        const dy = e.clientY - dragState.startY;
        if (!dragState.moved && Math.abs(dy) >= 6) {
          dragState.moved = true;
        }
        if (dragState.moved) {
          const maxBottom = Math.max(180, window.innerHeight - 96);
          const nextBottom = Math.max(84, Math.min(dragState.startBottom - dy, maxBottom));
          dock.style.setProperty('--gl-fab-bottom', `${Math.round(nextBottom)}px`);
          config.fabBottom = Math.round(nextBottom);
        }
      });

      const finishDrag = (e) => {
        if (!dragState || e.pointerId !== dragState.pointerId) {
          return;
        }
        if (dragState.moved) {
          suppressNextClick = true;
          saveConfig(config);
        }
        dragState = null;
      };
      toggleBtn.addEventListener('pointerup', finishDrag);
      toggleBtn.addEventListener('pointercancel', finishDrag);

      ui.dot = el('span', { className: 'gl-dot' });
      ui.statusText = el('span', { className: 'gl-mono', text: state.statusText });

      const langBtn = el('button', {
        className: 'gl-btn',
        text: t('langSwitchBtn'),
        title: t('langSwitchTitle'),
        onClick: () => {
          state.lang = state.lang === 'zh' ? 'en' : 'zh';
          config.lang = state.lang;
          saveConfig(config);
          applyLanguage();
          addLog(t('logLangSwitched'), 'ok');
        },
      });

      const collapseBtn = el('button', {
        className: 'gl-btn',
        text: t('minimizeBtn'),
        onClick: () => {
          setCollapsed(true);
        },
      });

      const urlInput = el('input', {
        className: 'gl-input',
        type: 'url',
        inputmode: 'url',
        autocapitalize: 'off',
        autocorrect: 'off',
        spellcheck: 'false',
        value: config.baseUrl,
        placeholder: t('phBaseUrl'),
        onChange: (e) => {
          config.baseUrl = e.target.value.trim();
          saveConfig(config);
        },
      });

      const keyInput = el('input', {
        className: 'gl-input',
        type: 'password',
        value: config.secretKey,
        placeholder: t('phSecretKey'),
        onChange: (e) => {
          config.secretKey = e.target.value.trim();
          saveConfig(config);
        },
      });

      ui.workspaceInfo = el('div', { className: 'gl-mono', text: t('statusNotConnected') });
      ui.workspaceInput = el('input', {
        className: 'gl-input',
        type: 'text',
        placeholder: t('phWorkspace'),
      });

      ui.nonceLabel = el('span', { className: 'gl-mono', text: `nonce: ${state.nonce}` });

      const modeOptNative = el('option', { value: 'native', text: t('modeNative') });
      const modeOptAuto = el('option', { value: 'auto', text: t('modeAuto') });
      const modeOptText = el('option', { value: 'text', text: t('modeText') });
      const modeSelect = el('select', { className: 'gl-select' }, [
        modeOptNative,
        modeOptAuto,
        modeOptText,
      ]);
      modeSelect.value = config.protocolMode;
      modeSelect.addEventListener('change', () => {
        config.protocolMode = modeSelect.value;
        saveConfig(config);
        addLog(t('logSwitchedMode', { mode: config.protocolMode }), 'ok');
      });

      const autoLoopToggle = el('input', { type: 'checkbox' });
      autoLoopToggle.checked = Boolean(config.autoLoop);
      autoLoopToggle.addEventListener('change', () => {
        config.autoLoop = autoLoopToggle.checked;
        saveConfig(config);
      });

      const delegateToggle = el('input', { type: 'checkbox' });
      delegateToggle.checked = Boolean(config.delegatePolling);
      delegateToggle.addEventListener('change', () => {
        config.delegatePolling = delegateToggle.checked;
        saveConfig(config);
      });

      const appOptWrites = el('option', { value: 'writes', text: t('approvalWrites') });
      const appOptAll = el('option', { value: 'all', text: t('approvalAll') });
      const appOptAuto = el('option', { value: 'auto', text: t('approvalAuto') });
      const approvalSelect = el('select', { className: 'gl-select' }, [
        appOptWrites,
        appOptAll,
        appOptAuto,
      ]);
      approvalSelect.value = config.approvalMode;
      approvalSelect.addEventListener('change', () => {
        config.approvalMode = approvalSelect.value;
        saveConfig(config);
      });

      const maxTurnsInput = el('input', {
        className: 'gl-input',
        type: 'number',
        min: '1',
        max: '100',
        value: String(config.maxTurns),
        style: { width: '68px' },
        onChange: (e) => {
          const parsed = Number.parseInt(e.target.value, 10);
          if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100) {
            config.maxTurns = parsed;
            saveConfig(config);
          }
        },
      });

      const selectorsArea = el('textarea', {
        className: 'gl-textarea',
        text: JSON.stringify(config.selectorOverrides || {}, null, 2),
      });

      ui.approvalSlot = el('div');
      ui.logBox = el('div', { className: 'gl-log' });

      const secConnLabel = el('div', { className: 'gl-label', text: t('secConnection') });
      const btnConnect = el('button', {
        className: 'gl-btn primary',
        text: t('btnConnect'),
        onClick: connectAndSync,
      });
      const btnAbort = el('button', {
        className: 'gl-btn danger',
        text: t('btnAbort'),
        onClick: abortAll,
      });
      const btnResetLoop = el('button', {
        className: 'gl-btn',
        text: t('btnResetLoop'),
        onClick: () => {
          state.consecutiveTurns = 0;
          state.aborted = false;
          state.sessionAllowWrites = false;
          state.processedFingerprints.clear();
          addLog(t('logResetLoop'), 'ok');
        },
      });
      const btnSwitch = el('button', {
        className: 'gl-btn',
        text: t('btnSwitch'),
        onClick: switchWorkspace,
      });

      const secProtoLabel = el('div', { className: 'gl-label', text: t('secProtocol') });
      const btnCopyDecls = el('button', {
        className: 'gl-btn primary',
        text: t('btnCopyDecls'),
        onClick: copyFunctionDeclarations,
      });
      const btnRunCardNow = el('button', {
        className: 'gl-btn success',
        text: t('btnRunCardNow'),
        onClick: runPendingCardNow,
      });
      const btnInjectSys = el('button', {
        className: 'gl-btn',
        text: t('btnInjectSys'),
        onClick: injectSystemPrompt,
      });
      const btnCopySys = el('button', {
        className: 'gl-btn',
        text: t('btnCopySys'),
        onClick: copySystemPrompt,
      });
      const btnNewNonce = el('button', {
        className: 'gl-btn',
        text: t('btnNewNonce'),
        onClick: () => {
          state.nonce = generateNonce();
          state.processedFingerprints.clear();
          state.consecutiveTurns = 0;
          ui.nonceLabel.textContent = `nonce: ${state.nonce}`;
          addLog(t('logNewNonce', { nonce: state.nonce }), 'ok');
        },
      });

      const autoLoopSpan = el('span', { text: t('lblAutoLoop') });
      const maxTurnsSpan = el('span', { text: t('lblMaxTurns') });
      const delegateSpan = el('span', { text: t('lblDelegate') });
      const secLogsLabel = el('div', { className: 'gl-label', text: t('secLogs') });
      const diagSummary = el('summary', { text: t('secDiagnostics') });
      const btnProbeDom = el('button', { className: 'gl-btn', text: t('btnProbeDom'), onClick: probeDom });
      const btnCopyDomDebug = el('button', {
        className: 'gl-btn primary',
        text: t('btnCopyDomDebug'),
        onClick: copyDomDebug,
      });
      const btnSaveSelectors = el('button', {
        className: 'gl-btn',
        text: t('btnSaveSelectors'),
        onClick: () => {
          try {
            const parsed = JSON.parse(selectorsArea.value || '{}');
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              throw new Error('Overrides must be a JSON object');
            }
            config.selectorOverrides = parsed;
            saveConfig(config);
            addLog(t('logSavedSelectors'), 'ok');
          } catch (err) {
            addLog(t('logInvalidSelectors', { msg: err.message || err }), 'err');
          }
        },
      });
      const btnResetDefaults = el('button', {
        className: 'gl-btn',
        text: t('btnResetDefaults'),
        onClick: () => {
          config.selectorOverrides = {};
          saveConfig(config);
          selectorsArea.value = '{}';
          addLog(t('logResetSelectors'), 'ok');
        },
      });

      function applyLanguage() {
        langBtn.textContent = t('langSwitchBtn');
        langBtn.setAttribute('title', t('langSwitchTitle'));
        collapseBtn.textContent = t('minimizeBtn');
        secConnLabel.textContent = t('secConnection');
        urlInput.setAttribute('placeholder', t('phBaseUrl'));
        keyInput.setAttribute('placeholder', t('phSecretKey'));
        ui.workspaceInput.setAttribute('placeholder', t('phWorkspace'));
        btnConnect.textContent = t('btnConnect');
        btnAbort.textContent = t('btnAbort');
        btnResetLoop.textContent = t('btnResetLoop');
        btnSwitch.textContent = t('btnSwitch');
        secProtoLabel.textContent = t('secProtocol');
        modeOptNative.textContent = t('modeNative');
        modeOptAuto.textContent = t('modeAuto');
        modeOptText.textContent = t('modeText');
        btnCopyDecls.textContent = t('btnCopyDecls');
        btnRunCardNow.textContent = t('btnRunCardNow');
        btnInjectSys.textContent = t('btnInjectSys');
        btnCopySys.textContent = t('btnCopySys');
        btnNewNonce.textContent = t('btnNewNonce');
        appOptWrites.textContent = t('approvalWrites');
        appOptAll.textContent = t('approvalAll');
        appOptAuto.textContent = t('approvalAuto');
        autoLoopSpan.textContent = t('lblAutoLoop');
        maxTurnsSpan.textContent = t('lblMaxTurns');
        delegateSpan.textContent = t('lblDelegate');
        secLogsLabel.textContent = t('secLogs');
        diagSummary.textContent = t('secDiagnostics');
        btnProbeDom.textContent = t('btnProbeDom');
        btnCopyDomDebug.textContent = t('btnCopyDomDebug');
        btnSaveSelectors.textContent = t('btnSaveSelectors');
        btnResetDefaults.textContent = t('btnResetDefaults');
        if (!state.connected && ui.workspaceInfo) {
          ui.workspaceInfo.textContent = t('statusNotConnected');
        }
        if (state.statusKey) {
          setStatus(t(state.statusKey, state.statusParams), state.statusKind);
        }
        renderApproval();
      }

      const panel = el('div', { id: 'gl-panel' }, [
        el('div', { className: 'gl-sheet-handle' }),
        el('div', { className: 'gl-header' }, [
          el('div', { className: 'gl-title' }, [ui.dot, `GemLatch AI Studio v${SCRIPT_VERSION}`]),
          el('div', { className: 'gl-row' }, [langBtn, collapseBtn]),
        ]),
        ui.statusText,
        ui.approvalSlot,
        el('div', { className: 'gl-section' }, [
          secConnLabel,
          urlInput,
          keyInput,
          el('div', { className: 'gl-row-wrap' }, [btnConnect, btnAbort, btnResetLoop]),
          ui.workspaceInfo,
          el('div', { className: 'gl-row' }, [ui.workspaceInput, btnSwitch]),
        ]),
        el('div', { className: 'gl-section' }, [
          secProtoLabel,
          modeSelect,
          el('div', { className: 'gl-row-wrap' }, [
            btnCopyDecls,
            btnRunCardNow,
            btnInjectSys,
            btnCopySys,
          ]),
          el('div', { className: 'gl-row', style: { justifyContent: 'space-between' } }, [
            ui.nonceLabel,
            btnNewNonce,
          ]),
          approvalSelect,
          el('div', { className: 'gl-row', style: { justifyContent: 'space-between' } }, [
            el('label', { className: 'gl-row' }, [autoLoopToggle, autoLoopSpan]),
            el('label', { className: 'gl-row' }, [maxTurnsSpan, maxTurnsInput]),
          ]),
          el('label', { className: 'gl-row' }, [delegateToggle, delegateSpan]),
        ]),
        el('div', { className: 'gl-section' }, [secLogsLabel, ui.logBox]),
        el('details', { className: 'gl-section gl-details' }, [
          diagSummary,
          el('div', { className: 'gl-row-wrap', style: { marginTop: '6px' } }, [
            btnProbeDom,
            btnCopyDomDebug,
            btnSaveSelectors,
            btnResetDefaults,
          ]),
          selectorsArea,
        ]),
      ]);

      dock.appendChild(panel);
      dock.appendChild(toggleBtn);
      document.body.appendChild(backdrop);
      document.body.appendChild(dock);

      if (config.secretKey) {
        connectAndSync();
      }
    }

    mountUi();
    setInterval(() => {
      pollChatDom();
    }, 650);
    setInterval(() => {
      pollDelegateTasks();
    }, 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createController, { once: true });
  } else {
    createController();
  }
})();
