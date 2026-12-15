// 生成 Tampermonkey / Violentmonkey 可直接安装的用户脚本：
//   node scripts/build-userscript.mjs
// 产物：userscript/ColumnCopy.user.js
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const content = readFileSync(join(root, 'content.js'), 'utf8');

const header = `// ==UserScript==
// @name         列选复制 · ColumnCopy
// @namespace    https://github.com/ZHAOSHANHE33/column-copy
// @version      ${manifest.version}
// @description  像 Firefox 一样按住 Ctrl+Alt 拖出矩形框，按列纵向复制网页文字，干净不带多余空格。表格跨列用 Tab 分隔，可直接贴进 Excel。
// @author       ZHAOSHANHE33
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

// 说明：@grant none 让脚本直接运行在页面上下文（已在 Tabbit Chromium 158 实测剪贴板可用）。
// 想换触发键：把下方 DEFAULTS 里的 trigger 改成 'Ctrl' / 'Alt' / 'Ctrl+Shift' / 'MiddleButton'。
`;

mkdirSync(join(root, 'userscript'), { recursive: true });
const out = join(root, 'userscript', 'ColumnCopy.user.js');
writeFileSync(out, header + '\n' + content, 'utf8');
console.log('wrote', out, `(${Buffer.byteLength(header + content)} bytes, v${manifest.version})`);
