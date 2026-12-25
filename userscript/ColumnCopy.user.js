// ==UserScript==
// @name         列选复制 · ColumnCopy
// @namespace    https://github.com/ZHAOSHANHE33/column-copy
// @version      1.1.5
// @description  像 Firefox 一样按住 Ctrl+Alt 拖出矩形框，按列纵向复制网页文字，干净不带多余空格。表格跨列用 Tab 分隔，可直接贴进 Excel。
// @author       ZHAOSHANHE33
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

// 说明：@grant none 让脚本直接运行在页面上下文（已在 Tabbit Chromium 158 实测剪贴板可用）。
// 想换触发键：把下方 DEFAULTS 里的 trigger 改成 'Ctrl' / 'Alt' / 'Ctrl+Shift' / 'MiddleButton'。

(() => {
  'use strict';

  // data-column-copy-ready 同时充当「已注入且初始化完成」的守卫，避免重复注入。
  const READY_ATTR = 'data-column-copy-ready';
  if (document.documentElement && document.documentElement.hasAttribute(READY_ATTR)) return;

  // 仅当页面 <html data-column-copy-debug> 时写入诊断属性，供排查页使用，正常页面零开销。
  function dbg(key, value) {
    try {
      const de = document.documentElement;
      if (!de || !de.hasAttribute('data-column-copy-debug')) return;
      de.setAttribute('data-column-copy-debug-' + key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (_) { /* ignore */ }
  }

  const DEFAULTS = Object.freeze({ enabled: true, trigger: 'Ctrl+Alt' });
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'OPTION', 'SELECT']);

  let config = { ...DEFAULTS };
  let selecting = false;
  let startClientX = 0;
  let startClientY = 0;
  let startScrollX = 0;
  let startScrollY = 0;
  // 拖动开始后滚动过的元素 → 其起始 scrollTop/Left（含页面内部的 overflow 滚动容器）
  let trackedScroll = new Map();
  // 起点所在的内部滚动容器：提取文字时限定在其 DOM 子树内（滚动出视口的历史行仍算，
  // 但容器外恰好被逻辑选区覆盖的页面元素不算）
  let selectionScope = null;
  let curX = 0;
  let curY = 0;
  let rafId = 0;

  let host = null;
  let shadow = null;
  let boxEl = null;
  let flashEl = null;
  let toastEl = null;
  let toastTimer = 0;
  let flashTimer = 0;

  // ---------------------------------------------------------------- 配置

  function loadConfig() {
    // 用户脚本环境（Tampermonkey / Violentmonkey 等授予了 GM_* 时）优先读 GM 存储
    try {
      if (typeof GM_getValue === 'function') {
        const savedTrigger = GM_getValue('trigger', '');
        if (savedTrigger) config.trigger = savedTrigger;
        const savedEnabled = GM_getValue('enabled', true);
        if (typeof savedEnabled === 'boolean') config.enabled = savedEnabled;
        return;
      }
    } catch (_) { /* ignore */ }
    try {
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      chrome.storage.local.get(DEFAULTS, (res) => {
        try {
          if (chrome.runtime && chrome.runtime.lastError) return;
          if (res) config = { ...DEFAULTS, ...res };
        } catch (_) { /* ignore */ }
      });
      if (chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area && area !== 'local') return;
          for (const key of Object.keys(changes)) {
            if (changes[key] && changes[key].newValue !== undefined) {
              config[key] = changes[key].newValue;
            }
          }
        });
      }
    } catch (_) { /* 配置读取失败时使用默认值，不影响功能 */ }
  }

  // ---------------------------------------------------------------- 悬浮 UI

  function ensureUi() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'column-copy-host';
    host.style.cssText =
      'all: initial; position: fixed; left: 0; top: 0; width: 0; height: 0; ' +
      'z-index: 2147483647; pointer-events: none;';
    shadow = host.attachShadow({ mode: 'open' });

    flashEl = document.createElement('div');
    flashEl.style.cssText = 'position: fixed; left: 0; top: 0; width: 0; height: 0; pointer-events: none;';

    boxEl = document.createElement('div');
    boxEl.style.cssText =
      'position: fixed; display: none; box-sizing: border-box; pointer-events: none; ' +
      'border: 1.5px solid rgba(11, 99, 206, 0.95); background: rgba(11, 99, 206, 0.10); ' +
      'border-radius: 2px;';

    toastEl = document.createElement('div');
    toastEl.style.cssText =
      'position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%) translateY(8px); ' +
      'padding: 8px 14px; border-radius: 8px; background: rgba(17, 24, 39, 0.92); color: #fff; ' +
      'font: 13px/1.4 -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; ' +
      'letter-spacing: .2px; opacity: 0; transition: opacity .18s ease, transform .18s ease; ' +
      'pointer-events: none; white-space: nowrap; box-shadow: 0 6px 20px rgba(0, 0, 0, .25);';

    shadow.append(flashEl, boxEl, toastEl);
    (document.documentElement || document.body).appendChild(host);
  }

  function showToast(message, ok = true) {
    ensureUi();
    toastEl.textContent = message;
    toastEl.style.background = ok ? 'rgba(17, 24, 39, 0.92)' : 'rgba(185, 38, 28, 0.95)';
    toastEl.style.opacity = '1';
    toastEl.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.style.opacity = '0';
      toastEl.style.transform = 'translateX(-50%) translateY(8px)';
    }, 1600);
  }

  function flashItems(items) {
    if (!items.length) return;
    ensureUi();
    flashEl.textContent = '';
    const frag = document.createDocumentFragment();
    // 大选区时抽样绘制，避免瞬间创建上千个节点。
    const maxBoxes = 2500;
    const step = items.length > maxBoxes ? Math.ceil(items.length / maxBoxes) : 1;
    for (let i = 0; i < items.length; i += step) {
      const it = items[i];
      const d = document.createElement('div');
      d.style.cssText =
        `position: fixed; left: ${it.left}px; top: ${it.top}px; width: ${it.right - it.left}px; ` +
        `height: ${it.bottom - it.top}px; background: rgba(38, 132, 255, 0.30); border-radius: 2px;`;
      frag.appendChild(d);
    }
    flashEl.appendChild(frag);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      if (flashEl) flashEl.textContent = '';
    }, 420);
  }

  // ---------------------------------------------------------------- 选区框

  // 查找滚动容器（页面内部的 overflow:auto/scroll 元素）
  function isScrollableEl(el) {
    if (!(el instanceof Element)) return false;
    if (el === document.documentElement || el === document.body) return false;
    const cs = getComputedStyle(el);
    const canY = /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
    const canX = /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
    return canY || canX;
  }

  function nextScrollableAncestor(el) {
    let p = el ? el.parentElement : null;
    while (p && p !== document.documentElement && p !== document.body) {
      if (isScrollableEl(p)) return p;
      p = p.parentElement;
    }
    return null;
  }

  function findScrollParent(target, x, y) {
    let el = target instanceof Element ? target : null;
    if (!el) {
      const hit = document.elementFromPoint(x, y);
      el = hit instanceof Element ? hit : null;
    }
    while (el && el !== document.documentElement && el !== document.body) {
      if (isScrollableEl(el)) return el;
      el = el.parentElement;
    }
    return null;
  }

  // 按下鼠标时，记下鼠标所在滚动容器链的起始滚动位置
  function rememberScrollBaselines(target) {
    trackedScroll = new Map();
    let el = target instanceof Element ? target : null;
    while (el && el !== document.documentElement && el !== document.body) {
      if (isScrollableEl(el)) trackedScroll.set(el, { top: el.scrollTop, left: el.scrollLeft });
      el = el.parentElement;
    }
  }

  // 页面窗口 + 所有被滚动容器自起始以来的总滚动量：用来把起点“钉”在内容上
  function scrollShift() {
    let dx = window.scrollX - startScrollX;
    let dy = window.scrollY - startScrollY;
    for (const [el, base] of trackedScroll) {
      if (!el.isConnected) continue;
      dx += el.scrollLeft - base.left;
      dy += el.scrollTop - base.top;
    }
    return { dx, dy };
  }

  function currentRect() {
    const shift = scrollShift();
    const sx = startClientX - shift.dx;
    const sy = startClientY - shift.dy;
    return {
      left: Math.min(sx, curX),
      top: Math.min(sy, curY),
      right: Math.max(sx, curX),
      bottom: Math.max(sy, curY),
    };
  }

  // 内部滚动容器在视口中的可视区域（用于裁剪绘制出来的选区框）
  function selectionClipRect() {
    if (!selectionScope || !selectionScope.isConnected) return null;
    const r = selectionScope.getBoundingClientRect();
    const left = r.left + selectionScope.clientLeft;
    const top = r.top + selectionScope.clientTop;
    return {
      left,
      top,
      right: Math.min(r.right, left + selectionScope.clientWidth),
      bottom: Math.min(r.bottom, top + selectionScope.clientHeight),
    };
  }

  function clipToScope(r) {
    const c = selectionClipRect();
    if (!c) return r;
    return {
      left: Math.max(r.left, c.left),
      top: Math.max(r.top, c.top),
      right: Math.min(r.right, c.right),
      bottom: Math.min(r.bottom, c.bottom),
    };
  }

  function drawBox() {
    ensureUi();
    const r = clipToScope(currentRect());
    if (r.right <= r.left || r.bottom <= r.top) {
      boxEl.style.display = 'none';
      return;
    }
    boxEl.style.display = 'block';
    boxEl.style.left = `${r.left}px`;
    boxEl.style.top = `${r.top}px`;
    boxEl.style.width = `${Math.max(1, r.right - r.left)}px`;
    boxEl.style.height = `${Math.max(1, r.bottom - r.top)}px`;
  }

  function scheduleBox() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (selecting) drawBox();
    });
  }

  function stopSelecting() {
    selecting = false;
    if (boxEl) boxEl.style.display = 'none';
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
  }

  // ---------------------------------------------------------------- 触发判断

  function triggerHeld(e) {
    switch (config.trigger) {
      case 'Ctrl':
        return e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
      case 'Alt':
        return e.altKey && !e.ctrlKey;
      case 'Ctrl+Shift':
        return e.ctrlKey && e.shiftKey;
      case 'MiddleButton':
        return true;
      case 'Ctrl+Alt':
      default:
        return e.ctrlKey && e.altKey;
    }
  }

  function isEditableTarget(target) {
    if (!(target instanceof Element)) return false;
    return !!target.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'
    );
  }

  // ---------------------------------------------------------------- 文本提取

  /**
   * 提取矩形内所有字符的屏幕坐标，按视觉行合并成文本。
   * 坐标均为视口坐标（client 坐标），与 getBoundingClientRect 一致。
   */
  function extractRect(rect) {
    const minX = rect.left;
    const maxX = rect.right;
    const minY = rect.top;
    const maxY = rect.bottom;
    // 起点在内部滚动容器里时，只从该容器的子树中提取：
    // 滚出容器视口的历史行仍然保留，容器外被逻辑选区覆盖的元素不会误选。
    const root = (selectionScope && selectionScope.isConnected)
      ? selectionScope
      : (document.body || document.documentElement);
    const items = [];
    if (!root) return { text: '', lines: 0, chars: 0, items };

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let node;

    while ((node = walker.nextNode())) {
      const text = node.nodeValue;
      if (!text) continue;

      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName)) continue;

      // 用文本节点自身的 Range 外接框做快速裁剪（兼容 display: contents、inline 跨行等）。
      range.selectNodeContents(node);
      const nr = range.getBoundingClientRect();
      if ((nr.width === 0 && nr.height === 0)) continue;
      if (nr.right < minX || nr.left > maxX || nr.bottom < minY || nr.top > maxY) continue;

      if (typeof parent.checkVisibility === 'function') {
        let visible = true;
        try {
          visible = parent.checkVisibility({ checkVisibilityCSS: true });
        } catch (_) { /* ignore */ }
        if (!visible) continue;
      }

      const cell = parent.closest('td, th');
      const len = text.length;

      for (let i = 0; i < len; i++) {
        const code = text.charCodeAt(i);
        if (code === 10 || code === 13) continue; // 换行符不参与字符定位

        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue; // 被折叠的空白、不可见字符等

        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        if (cx < minX || cx > maxX || cy < minY || cy > maxY) continue;

        items.push({
          ch: text.charAt(i),
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          cy,
          cell,
        });
      }
    }

    if (!items.length) return { text: '', lines: 0, chars: 0, items };

    // 按垂直位置排序后分行：同一视觉行的字符中心 y 基本相同。
    items.sort((a, b) => (a.cy - b.cy) || (a.left - b.left) || (a.top - b.top));

    const lines = [];
    for (const it of items) {
      const h = Math.max(1, it.bottom - it.top);
      const line = lines.length ? lines[lines.length - 1] : null;
      const tol = Math.max(3, Math.min(h, line ? line.h : h) * 0.45);
      if (!line || Math.abs(it.cy - line.cy) > tol) {
        lines.push({ cy: it.cy, top: it.top, bottom: it.bottom, h, items: [it] });
      } else {
        line.top = Math.min(line.top, it.top);
        line.bottom = Math.max(line.bottom, it.bottom);
        line.h = Math.max(line.h, h);
        line.items.push(it);
      }
    }

    const out = [];
    let charCount = 0;

    for (const line of lines) {
      line.items.sort((a, b) => a.left - b.left);
      let s = '';
      let prevCell = null;

      for (const it of line.items) {
        const cell = it.cell || null;
        // 同一视觉行跨了多个表格单元格时，用制表符分隔（贴进 Excel 自动分列）。
        if (cell && prevCell && cell !== prevCell) s += '\t';
        s += it.ch;
        if (cell) prevCell = cell;
        if (it.ch.trim()) charCount++;
      }

      s = s.replace(/^[\s\u00a0]+|[\s\u00a0]+$/g, '');
      if (s) out.push(s);
    }

    return { text: out.join('\n'), lines: out.length, chars: charCount, items };
  }

  // ---------------------------------------------------------------- 剪贴板

  async function copyText(text) {
    try {
      if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(text, 'text');
        return true;
      }
    } catch (_) { /* 走下方剪贴板 API */ }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* 走降级方案 */ }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position: fixed; left: -9999px; top: 0; opacity: 0;';
      (document.body || document.documentElement).appendChild(ta);
      ta.focus();
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (_) { /* ignore */ }
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  // ---------------------------------------------------------------- 事件

  function onMouseDown(e) {
    dbg('down', {
      enabled: config.enabled,
      trigger: config.trigger,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      button: e.button,
      target: e.target && e.target.tagName,
    });
    if (!config.enabled || selecting) return;

    const middleMode = config.trigger === 'MiddleButton';
    if (middleMode) {
      if (e.button !== 1) return;
    } else {
      if (e.button !== 0) return;
      if (!triggerHeld(e)) return;
      if (isEditableTarget(e.target)) return;
    }

    // 阻止页面原生的文本选择 / 链接拖拽 / 中键自动滚动，并阻止页面自己的拖拽逻辑。
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();

    selecting = true;
    startClientX = curX = e.clientX;
    startClientY = curY = e.clientY;
    startScrollX = window.scrollX;
    startScrollY = window.scrollY;
    rememberScrollBaselines(e.target);
    selectionScope = findScrollParent(e.target, e.clientX, e.clientY);
    ensureUi();
    clearTimeout(flashTimer);
    flashEl.textContent = '';
    drawBox();
  }

  function onMouseMove(e) {
    if (!selecting) return;
    e.preventDefault();
    e.stopPropagation();
    curX = e.clientX;
    curY = e.clientY;
    scheduleBox();
  }

  function onMouseUp(e) {
    if (!selecting) return;
    e.preventDefault();
    e.stopPropagation();

    curX = e.clientX;
    curY = e.clientY;
    const rect = currentRect();
    stopSelecting();

    if (rect.right - rect.left < 3 || rect.bottom - rect.top < 3) return;

    let result;
    try {
      result = extractRect(rect);
    } catch (err) {
      console.warn('[ColumnCopy] extract failed:', err);
      return;
    }

    if (!result.text) {
      showToast('没有选中文字，换个位置再拖一次', false);
      return;
    }

    flashItems(result.items);

    copyText(result.text).then((ok) => {
      if (ok) {
        showToast(`已复制 ${result.lines} 行 · ${result.chars} 个字符`);
      } else {
        showToast('复制失败：浏览器拒绝了剪贴板写入', false);
      }
    });
  }

  function onKeyDown(e) {
    if (selecting && (e.key === 'Escape' || e.key === 'Esc')) {
      e.preventDefault();
      e.stopPropagation();
      stopSelecting();
    }
  }

  function onScroll() {
    if (selecting) scheduleBox();
  }

  function onWheel(e) {
    if (!selecting) return;

    // 拖动期间滚轮统一由我们接管：
    // 1) 阻止浏览器默认行为（尤其 Ctrl+滚轮触发的页面缩放），
    // 2) 手动滚动鼠标下的内部滚动容器，滚到边界后继续向外层容器 / 窗口冒泡，
    // 3) 选区起点按滚动量反向偏移，框选范围就能覆盖滚动前的内容。
    e.preventDefault();
    e.stopPropagation();

    let remX = e.deltaX;
    let remY = e.deltaY;
    if (e.deltaMode === 1) {
      // 按行滚动（Firefox / 部分鼠标驱动）
      remX *= 20;
      remY *= 20;
    } else if (e.deltaMode === 2) {
      // 按页滚动
      remX *= window.innerHeight;
      remY *= window.innerHeight;
    }

    let el = findScrollParent(e.target, curX, curY);
    while (el && (remX !== 0 || remY !== 0)) {
      if (!trackedScroll.has(el)) {
        trackedScroll.set(el, { top: el.scrollTop, left: el.scrollLeft });
      }
      const beforeTop = el.scrollTop;
      const beforeLeft = el.scrollLeft;

      if (remY !== 0 && el.scrollHeight > el.clientHeight + 1) {
        el.scrollTop = beforeTop + remY;
        remY -= el.scrollTop - beforeTop; // 实际滚动了多少就从剩余量里扣掉
      }
      if (remX !== 0 && el.scrollWidth > el.clientWidth + 1) {
        el.scrollLeft = beforeLeft + remX;
        remX -= el.scrollLeft - beforeLeft;
      }
      el = nextScrollableAncestor(el);
    }

    if (remX !== 0 || remY !== 0) {
      window.scrollBy(remX, remY);
    }

    scheduleBox();
  }

  function init() {
    const de = document.documentElement;
    if (!de || de.hasAttribute(READY_ATTR)) return;
    try {
      loadConfig();
      document.addEventListener('mousedown', onMouseDown, true);
      document.addEventListener('mousemove', onMouseMove, { capture: true, passive: false });
      document.addEventListener('mouseup', onMouseUp, { capture: true, passive: false });
      document.addEventListener('keydown', onKeyDown, true);
      document.addEventListener('scroll', onScroll, { capture: true, passive: true });
      window.addEventListener('scroll', onScroll, true);
      document.addEventListener('wheel', onWheel, { capture: true, passive: false });
      window.addEventListener('blur', () => {
        if (selecting) stopSelecting();
      });
      de.setAttribute(READY_ATTR, '1');
      dbg('state', { ready: true, enabled: config.enabled, trigger: config.trigger });
    } catch (err) {
      dbg('error', String((err && err.message) || err));
      console.error('[ColumnCopy] init failed:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
