'use strict';

const DEFAULTS = { enabled: true, trigger: 'Ctrl+Alt' };

const enabledEl = document.getElementById('enabled');
const triggerEl = document.getElementById('trigger');
const statusEl = document.getElementById('status');
const injectBtn = document.getElementById('injectBtn');
const injectMsg = document.getElementById('injectMsg');

let statusTimer = 0;

function flashStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => statusEl.classList.remove('show'), 1200);
}

function storageGet(defaults) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get(defaults, (res) => {
        if (chrome.runtime && chrome.runtime.lastError) return resolve({ ...defaults });
        resolve({ ...defaults, ...(res || {}) });
      });
    } catch (_) {
      resolve({ ...defaults });
    }
  });
}

function storageSet(values) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.set(values, () => resolve(!(chrome.runtime && chrome.runtime.lastError)));
    } catch (_) {
      resolve(false);
    }
  });
}

async function init() {
  const cfg = await storageGet(DEFAULTS);
  enabledEl.checked = cfg.enabled !== false;
  triggerEl.value = ['Ctrl+Alt', 'Ctrl', 'Alt', 'Ctrl+Shift', 'MiddleButton'].includes(cfg.trigger)
    ? cfg.trigger
    : 'Ctrl+Alt';
}

async function save() {
  const ok = await storageSet({
    enabled: enabledEl.checked,
    trigger: triggerEl.value,
  });
  flashStatus(ok ? '已保存 ✓' : '保存失败');
}

// 手动给当前标签页注入 content.js（兜底：部分 Chromium 发行版对已解压扩展的自动注入不生效）
async function injectActive() {
  injectBtn.disabled = true;
  injectMsg.classList.remove('ok', 'err');
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || tab.id == null) throw new Error('找不到当前标签页');
    if (!chrome.scripting || !chrome.scripting.executeScript) throw new Error('当前浏览器未开放 scripting 接口，无法手动注入');

    // 始终向所有 frame 注入一次：content.js 自带 ready 守卫，已初始化的 frame 会直接跳过。
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['content.js'] });
    injectMsg.textContent = '已注入当前页面 ✓（含内嵌 iframe）回到页面按住触发键拖动即可';
    injectMsg.classList.add('ok');
  } catch (err) {
    const raw = String((err && err.message) || err || '');
    // 不靠 tab.url 预判（部分浏览器在弹窗里拿不到 url 字段），直接按真实报错给出人话提示
    const restricted = /Cannot access|chrome:\/\/|edge:\/\/|tabbit:\/\/|chrome-extension:\/\/|extensions|Missing host permission|not allowed|permission/i.test(raw);
    injectMsg.textContent = restricted
      ? '无法注入当前页面：请切到普通 http/https 网页（如后台页）再点；浏览器内置页、扩展页、PDF 查看器不支持'
      : '注入失败：' + raw;
    injectMsg.classList.add('err');
  } finally {
    injectBtn.disabled = false;
  }
}

enabledEl.addEventListener('change', save);
triggerEl.addEventListener('change', save);
injectBtn.addEventListener('click', injectActive);
init();
