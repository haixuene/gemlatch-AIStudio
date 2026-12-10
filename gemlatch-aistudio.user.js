// ==UserScript==
// @name         GemLatch AI Studio Bridge
// @namespace    https://github.com/gemlatch
// @version      0.1.0
// @description  Connect Google AI Studio to local GemLatch workspace tools via authenticated localhost bridge.
// @match        https://aistudio.google.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const STORAGE_KEY = 'gemlatch_aistudio_config_v1';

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
      'button[aria-label*="Stop" i]',
      'button[aria-label*="Cancel" i]',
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
  };

  const DEFAULT_CONFIG = {
    baseUrl: 'http://127.0.0.1:3006',
    secretKey: '',
    autoLoop: true,
    approvalMode: 'writes', // 'writes' | 'all' | 'auto'
    maxTurns: 15,
    maxResultChars: 60000,
    settleMs: 1400,
    delegatePolling: false,
    collapsed: false,
    selectorOverrides: {},
  };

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
      throw new Error('Gateway URL must use http:// on localhost or 127.0.0.1');
    }
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      throw new Error('Gateway URL must point strictly to 127.0.0.1 or localhost');
    }
    if (parsed.username || parsed.password) {
      throw new Error('Gateway URL must not contain embedded credentials');
    }
    return `${parsed.protocol}//${parsed.host}`;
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
    return true;
  }

  function queryFirst(root, selectorList) {
    if (!root || typeof root.querySelectorAll !== 'function') {
      return null;
    }
    for (const sel of selectorList || []) {
      let matches;
      try {
        matches = root.querySelectorAll(sel);
      } catch {
        continue;
      }
      for (const el of matches) {
        if (isElementVisible(el)) {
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

  function isGeneratingState(rootDoc, selectorOverrides) {
    const selectors = mergeSelectors(selectorOverrides);
    const stopBtn = queryFirst(rootDoc, selectors.stopButton);
    if (stopBtn && !stopBtn.disabled) {
      return true;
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
        return true;
      }
    }
    if (rootDoc && typeof rootDoc.querySelector === 'function') {
      const busy = rootDoc.querySelector('ms-chat-turn[aria-busy="true"], [data-generating="true"]');
      if (busy && isElementVisible(busy)) {
        return true;
      }
    }
    return false;
  }

  const EXPORTED_API = {
    DEFAULT_SELECTORS,
    DEFAULT_CONFIG,
    generateNonce,
    normalizeBaseUrl,
    summarizeSchema,
    classifyToolRisk,
    buildSystemPrompt,
    parseToolCalls,
    formatToolResults,
    replyFingerprint,
    mergeSelectors,
    extractTurnText,
    extractAssistantReplies,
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
        const raw = GM_getValue(STORAGE_KEY, '');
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
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest is unavailable. Ensure Tampermonkey grants it.'));
        return;
      }
      GM_xmlhttpRequest({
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
          reject(new Error('Network error reaching local GemLatch gateway'));
        },
        ontimeout() {
          reject(new Error('Request to local GemLatch gateway timed out'));
        },
      });
    });
  }

  function setNativeInputValue(el, value) {
    if (!el) {
      return false;
    }
    el.focus();
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      const proto = tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor && typeof descriptor.set === 'function') {
        descriptor.set.call(el, value);
      } else {
        el.value = value;
      }
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
      return true;
    }
    if (el.isContentEditable) {
      el.textContent = value;
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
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
      #gl-dock {
        position: fixed;
        right: 16px;
        bottom: 16px;
        z-index: 2147483000;
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 12px;
        color: #e6edf3;
      }
      #gl-dock.gl-collapsed #gl-panel { display: none; }
      #gl-dock:not(.gl-collapsed) #gl-toggle-btn { display: none; }
      #gl-toggle-btn {
        background: #111827;
        color: #e6edf3;
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 6px 10px;
        cursor: pointer;
        font-weight: 600;
        box-shadow: 0 4px 16px rgba(0,0,0,0.35);
      }
      #gl-toggle-btn:hover { background: #1e293b; }
      #gl-panel {
        width: 360px;
        max-height: 82vh;
        overflow-y: auto;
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
        border-bottom: 1px solid #1e293b;
        padding-bottom: 6px;
      }
      .gl-title {
        font-weight: 700;
        font-size: 13px;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .gl-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #64748b;
        display: inline-block;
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
    const state = {
      connected: false,
      health: null,
      toolsPayload: null,
      nonce: generateNonce(),
      statusText: 'Not connected',
      statusKind: 'idle', // 'idle' | 'ok' | 'warn' | 'err'
      busy: false,
      aborted: false,
      sessionAllowWrites: false,
      consecutiveTurns: 0,
      processedFingerprints: new Set(),
      pendingApproval: null,
      lastSeenFingerprint: null,
      lastSeenChangedAt: 0,
      lastDispatchedTaskId: null,
      lastHref: typeof location !== 'undefined' ? location.href : '',
      logs: [],
    };

    const ui = {};

    function addLog(message, kind) {
      const now = new Date();
      const ts = now.toTimeString().slice(0, 8);
      state.logs.unshift({ ts, message, kind: kind || 'info' });
      if (state.logs.length > 40) {
        state.logs.length = 40;
      }
      renderLogs();
    }

    function setStatus(text, kind) {
      state.statusText = text;
      state.statusKind = kind || 'idle';
      if (ui.statusText) {
        ui.statusText.textContent = text;
      }
      if (ui.dot) {
        ui.dot.className = `gl-dot ${kind === 'ok' || kind === 'warn' || kind === 'err' ? kind : ''}`;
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
      const box = el('div', { className: 'gl-approval' }, [
        el('div', {
          className: 'gl-label',
          style: { color: '#fbbf24' },
          text: `Approval Required (${pending.risk.toUpperCase()}): ${pending.call.tool}`,
        }),
        el('pre', {
          className: 'gl-pre',
          text: JSON.stringify(pending.call.arguments, null, 2),
        }),
        el('div', { className: 'gl-row-wrap' }, [
          el('button', {
            className: 'gl-btn success',
            text: 'Allow Once',
            onClick: () => {
              const resolver = pending.resolve;
              state.pendingApproval = null;
              renderApproval();
              resolver('allow');
            },
          }),
          el('button', {
            className: 'gl-btn primary',
            text: 'Allow Writes (Session)',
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
            text: 'Deny',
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
        setStatus(`Awaiting approval: ${call.tool}`, 'warn');
        renderApproval();
      });
    }

    async function apiFetch(path, options) {
      const base = normalizeBaseUrl(config.baseUrl);
      const key = String(config.secretKey || '').trim();
      if (!key) {
        throw new Error('Secret key is empty (paste secret.key from GemLatch)');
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
        throw new Error('Unauthorized (401): check secret.key');
      }
      if (resp.status === 403) {
        throw new Error('Forbidden (403): local bridge policy rejected the request');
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
        setStatus('Connecting...', 'warn');
        const health = await apiFetch('/bridge/health');
        const toolsPayload = await apiFetch('/bridge/tools');
        state.connected = true;
        state.health = health;
        state.toolsPayload = toolsPayload;
        if (ui.workspaceInfo) {
          ui.workspaceInfo.textContent = `${health.root} (${health.fs_mode}, ${health.tools} tools${health.shell_exec ? ', shell_exec' : ''}${health.delegate ? ', delegate' : ''})`;
        }
        if (ui.workspaceInput) {
          ui.workspaceInput.value = health.root || '';
        }
        setStatus(`Connected (${health.tools} tools)`, 'ok');
        addLog(`Connected to GemLatch v${health.version} (${health.root})`, 'ok');
      } catch (err) {
        state.connected = false;
        const msg = err && err.message ? err.message : String(err);
        setStatus(`Error: ${msg}`, 'err');
        addLog(`Connect failed: ${msg}`, 'err');
      }
    }

    async function switchWorkspace() {
      const nextRoot = ui.workspaceInput ? ui.workspaceInput.value.trim() : '';
      if (!nextRoot) {
        addLog('Workspace path cannot be empty', 'warn');
        return;
      }
      try {
        const res = await apiFetch('/bridge/workspace', {
          method: 'POST',
          body: { root: nextRoot },
        });
        addLog(`Workspace switched to ${res.root}`, 'ok');
        await connectAndSync();
      } catch (err) {
        addLog(`Switch workspace failed: ${err.message || err}`, 'err');
      }
    }

    function getPromptText() {
      if (!state.toolsPayload) {
        throw new Error('Connect to GemLatch first to load available tools');
      }
      return buildSystemPrompt(state.toolsPayload, state.nonce, {
        workspaceRoot: state.health && state.health.root,
      });
    }

    async function copySystemPrompt() {
      try {
        const prompt = getPromptText();
        await navigator.clipboard.writeText(prompt);
        addLog(`Copied System Prompt (nonce=${state.nonce})`, 'ok');
      } catch (err) {
        addLog(`Copy failed: ${err.message || err}`, 'err');
      }
    }

    async function injectSystemPrompt() {
      try {
        const prompt = getPromptText();
        const selectors = mergeSelectors(config.selectorOverrides);
        const sysInput = queryFirst(document, selectors.systemInput);
        if (sysInput && setNativeInputValue(sysInput, prompt)) {
          addLog(`Injected System Instructions (nonce=${state.nonce})`, 'ok');
          return;
        }
        await navigator.clipboard.writeText(prompt);
        addLog(
          'System Instructions box not open on page; copied prompt to clipboard (open System Instructions and paste)',
          'warn'
        );
      } catch (err) {
        addLog(`Inject failed: ${err.message || err}`, 'err');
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
        addLog(`Aborted (cancelled ${res.cancelled || 0} in-flight call(s))`, 'warn');
      } catch (err) {
        addLog(`Local loop stopped (gateway abort note: ${err.message || err})`, 'warn');
      }
      setStatus('Aborted / Idle', 'warn');
    }

    function probeDom() {
      const selectors = mergeSelectors(config.selectorOverrides);
      const promptEl = queryFirst(document, selectors.promptInput);
      const runEl = queryFirst(document, selectors.runButton);
      const stopEl = queryFirst(document, selectors.stopButton);
      const sysEl = queryFirst(document, selectors.systemInput);
      const replies = extractAssistantReplies(document, config.selectorOverrides);
      const summary = [
        `prompt=${promptEl ? 'OK' : 'MISS'}`,
        `run=${runEl ? 'OK' : 'MISS'}`,
        `stop=${stopEl ? 'ACTIVE' : 'idle'}`,
        `sys=${sysEl ? 'OK' : 'closed'}`,
        `modelTurns=${replies.length}`,
      ].join(' | ');
      addLog(`DOM Probe: ${summary}`, promptEl ? 'ok' : 'warn');
    }

    async function executeCallsForReply(reply) {
      const parsed = parseToolCalls(reply.text, state.nonce);
      if (parsed.calls.length === 0 && parsed.errors.length === 0) {
        return;
      }
      if (!state.connected || !state.toolsPayload) {
        addLog('Detected tool call block, but gateway is not connected', 'warn');
        return;
      }
      if (state.consecutiveTurns >= config.maxTurns) {
        addLog(
          `Paused auto-loop: reached max consecutive turns (${config.maxTurns}). Click "Reset Loop" to continue.`,
          'warn'
        );
        setStatus('Max turns reached (paused)', 'warn');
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

      const toolsList = state.toolsPayload.tools || [];
      for (const call of parsed.calls) {
        if (state.aborted) {
          results.push({
            tool: call.tool,
            ok: false,
            is_error: true,
            denied: true,
            error: 'Aborted by user',
          });
          continue;
        }
        const risk = classifyToolRisk(call.tool, toolsList);
        const needsApproval =
          config.approvalMode === 'all' ||
          (config.approvalMode === 'writes' && risk !== 'read' && !state.sessionAllowWrites);

        if (needsApproval) {
          const decision = await requestApproval(call, risk);
          if (decision !== 'allow') {
            addLog(`Denied ${call.tool}`, 'warn');
            results.push({
              tool: call.tool,
              ok: false,
              is_error: true,
              denied: true,
              error: 'User denied execution of this tool call.',
            });
            continue;
          }
        }

        const started = Date.now();
        setStatus(`Running ${call.tool}...`, 'warn');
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
          results.push(res);
        } catch (err) {
          const elapsed = Date.now() - started;
          const msg = err && err.message ? err.message : String(err);
          addLog(`${call.tool} failed (${elapsed}ms): ${msg}`, 'err');
          results.push({
            tool: call.tool,
            ok: false,
            is_error: true,
            error: msg,
          });
        }
      }

      state.busy = false;
      if (state.aborted) {
        return;
      }

      const formatted = formatToolResults(results, state.nonce, config.maxResultChars);
      const sent = triggerSendMessage(formatted, config.selectorOverrides);
      if (sent.ok) {
        setStatus(`Sent ${results.length} result(s) (turn ${state.consecutiveTurns}/${config.maxTurns})`, 'ok');
      } else {
        setStatus('Failed to send tool result', 'err');
        addLog(sent.error, 'err');
      }
    }

    async function pollChatDom() {
      if (typeof location !== 'undefined' && location.href !== state.lastHref) {
        state.lastHref = location.href;
        state.processedFingerprints.clear();
        state.lastSeenFingerprint = null;
        state.consecutiveTurns = 0;
        state.sessionAllowWrites = false;
      }
      if (!config.autoLoop || !state.connected || state.busy) {
        return;
      }
      if (isGeneratingState(document, config.selectorOverrides)) {
        state.lastSeenChangedAt = Date.now();
        return;
      }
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
        // Settled normal assistant reply (no tool calls) -> reset consecutive turn counter.
        state.processedFingerprints.add(latest.fingerprint);
        if (state.consecutiveTurns > 0) {
          state.consecutiveTurns = 0;
          setStatus(`Connected (${(state.health && state.health.tools) || 0} tools)`, 'ok');
        }
        return;
      }
      state.processedFingerprints.add(latest.fingerprint);
      await executeCallsForReply(latest);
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
          const kickoff = [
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

      const dock = el('div', { id: 'gl-dock', className: config.collapsed ? 'gl-collapsed' : '' });

      const toggleBtn = el('button', {
        id: 'gl-toggle-btn',
        text: 'GemLatch',
        onClick: () => {
          config.collapsed = !config.collapsed;
          saveConfig(config);
          dock.className = config.collapsed ? 'gl-collapsed' : '';
        },
      });

      ui.dot = el('span', { className: 'gl-dot' });
      ui.statusText = el('span', { className: 'gl-mono', text: state.statusText });

      const collapseBtn = el('button', {
        className: 'gl-btn',
        text: 'Minimize',
        onClick: () => {
          config.collapsed = true;
          saveConfig(config);
          dock.className = 'gl-collapsed';
        },
      });

      const urlInput = el('input', {
        className: 'gl-input',
        type: 'text',
        value: config.baseUrl,
        placeholder: 'http://127.0.0.1:3006',
        onChange: (e) => {
          config.baseUrl = e.target.value.trim();
          saveConfig(config);
        },
      });

      const keyInput = el('input', {
        className: 'gl-input',
        type: 'password',
        value: config.secretKey,
        placeholder: 'Paste 43-char secret.key',
        onChange: (e) => {
          config.secretKey = e.target.value.trim();
          saveConfig(config);
        },
      });

      ui.workspaceInfo = el('div', { className: 'gl-mono', text: 'Not connected' });
      ui.workspaceInput = el('input', {
        className: 'gl-input',
        type: 'text',
        placeholder: 'Switch workspace root path...',
      });

      ui.nonceLabel = el('span', { className: 'gl-mono', text: `nonce: ${state.nonce}` });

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

      const approvalSelect = el('select', { className: 'gl-select' }, [
        el('option', { value: 'writes', text: 'Approval: Ask on writes (Recommended)' }),
        el('option', { value: 'all', text: 'Approval: Ask on every tool call' }),
        el('option', { value: 'auto', text: 'Approval: Auto-allow all tools' }),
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

      const panel = el('div', { id: 'gl-panel' }, [
        el('div', { className: 'gl-header' }, [
          el('div', { className: 'gl-title' }, [ui.dot, 'GemLatch AI Studio']),
          collapseBtn,
        ]),
        ui.statusText,
        ui.approvalSlot,
        el('div', { className: 'gl-section' }, [
          el('div', { className: 'gl-label', text: 'Local Gateway Connection' }),
          urlInput,
          keyInput,
          el('div', { className: 'gl-row-wrap' }, [
            el('button', {
              className: 'gl-btn primary',
              text: 'Connect & Sync',
              onClick: connectAndSync,
            }),
            el('button', {
              className: 'gl-btn danger',
              text: 'Abort',
              onClick: abortAll,
            }),
            el('button', {
              className: 'gl-btn',
              text: 'Reset Loop',
              onClick: () => {
                state.consecutiveTurns = 0;
                state.aborted = false;
                state.sessionAllowWrites = false;
                addLog('Loop counter and session write grant reset', 'ok');
              },
            }),
          ]),
          ui.workspaceInfo,
          el('div', { className: 'gl-row' }, [
            ui.workspaceInput,
            el('button', {
              className: 'gl-btn',
              text: 'Switch',
              onClick: switchWorkspace,
            }),
          ]),
        ]),
        el('div', { className: 'gl-section' }, [
          el('div', { className: 'gl-row', style: { justifyContent: 'space-between' } }, [
            ui.nonceLabel,
            el('button', {
              className: 'gl-btn',
              text: 'New Nonce',
              onClick: () => {
                state.nonce = generateNonce();
                state.processedFingerprints.clear();
                state.consecutiveTurns = 0;
                ui.nonceLabel.textContent = `nonce: ${state.nonce}`;
                addLog(`Generated new session nonce ${state.nonce}`, 'ok');
              },
            }),
          ]),
          el('div', { className: 'gl-row-wrap' }, [
            el('button', {
              className: 'gl-btn primary',
              text: 'Inject System Prompt',
              onClick: injectSystemPrompt,
            }),
            el('button', {
              className: 'gl-btn',
              text: 'Copy System Prompt',
              onClick: copySystemPrompt,
            }),
          ]),
          approvalSelect,
          el('div', { className: 'gl-row', style: { justifyContent: 'space-between' } }, [
            el('label', { className: 'gl-row' }, [autoLoopToggle, 'Auto-Loop']),
            el('label', { className: 'gl-row' }, ['Max turns', maxTurnsInput]),
          ]),
          el('label', { className: 'gl-row' }, [
            delegateToggle,
            'Poll Delegate TaskBus (--enable-delegate)',
          ]),
        ]),
        el('div', { className: 'gl-section' }, [
          el('div', { className: 'gl-label', text: 'Activity Log' }),
          ui.logBox,
        ]),
        el('details', { className: 'gl-section gl-details' }, [
          el('summary', { text: 'DOM Diagnostics & Selector Overrides' }),
          el('div', { className: 'gl-row-wrap', style: { marginTop: '6px' } }, [
            el('button', { className: 'gl-btn', text: 'Probe DOM', onClick: probeDom }),
            el('button', {
              className: 'gl-btn',
              text: 'Save Selectors',
              onClick: () => {
                try {
                  const parsed = JSON.parse(selectorsArea.value || '{}');
                  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    throw new Error('Overrides must be a JSON object');
                  }
                  config.selectorOverrides = parsed;
                  saveConfig(config);
                  addLog('Saved custom DOM selector overrides', 'ok');
                } catch (err) {
                  addLog(`Invalid selector JSON: ${err.message || err}`, 'err');
                }
              },
            }),
            el('button', {
              className: 'gl-btn',
              text: 'Reset Defaults',
              onClick: () => {
                config.selectorOverrides = {};
                saveConfig(config);
                selectorsArea.value = '{}';
                addLog('Reset DOM selector overrides to defaults', 'ok');
              },
            }),
          ]),
          selectorsArea,
        ]),
      ]);

      dock.appendChild(panel);
      dock.appendChild(toggleBtn);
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
