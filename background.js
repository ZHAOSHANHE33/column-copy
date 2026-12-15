// ColumnCopy 后台：兜底注入。
// 部分 Chromium 发行版对「加载已解压」扩展的声明式 content_scripts 注入不稳定，
// 这里在页面加载完成时再用 chrome.scripting 主动注入一次（content.js 自带防重复守卫）。
'use strict';

const HTTP_URL = /^https?:\/\//i;

async function injectTab(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['content.js'] });
  } catch (_) {
    // 受限页面（chrome://、扩展商店、PDF 查看器等）无法注入，忽略即可
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab && typeof tab.url === 'string' && HTTP_URL.test(tab.url)) {
    injectTab(tabId);
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    for (const tab of tabs) {
      if (tab.id != null) injectTab(tab.id);
    }
  } catch (_) { /* ignore */ }
});
