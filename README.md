# 列选复制 · ColumnCopy

像 Firefox 一样，在 Chromium 内核浏览器里**按住快捷键 + 拖动鼠标，框选一个矩形区域并按列纵向复制文字**的浏览器扩展。

专为「从后台表格里复制一列数据」这种场景设计：选出来的是**干净的一行一个值**，不会像某些表格工具那样塞进一堆对齐空格；跨多列时自动用制表符（Tab）分隔，可以直接贴进 Excel / WPS 按列落位。

> 当前版本 **v1.1.5** · Manifest V3 · 零依赖 · MIT · 不联网、不收集任何数据

---

## 功能

- ✅ **矩形 / 列选择**：拖出一个框，只选中框内字符，按视觉行拼接
- ✅ **表格纵向选列**：一行一个值，行首行尾空白自动裁剪，**不添加多余空格**
- ✅ **跨列复制用 Tab 分隔**：同一视觉行跨了多个 `td/th` 时用 `\t` 连接，粘进 Excel 直接分列
- ✅ **多行单元格保留视觉行**：一格里有 `<br>` 换成两行时，复制出来也是两行（与 Firefox 行为一致）
- ✅ **支持内嵌 iframe 后台**：`content_scripts` 开启 `all_frames`，后台兜底注入与弹窗手动注入也都带 `allFrames`，对「左侧菜单 + iframe 内容区」的后台同样生效
- ✅ **松开鼠标自动复制**，底部 toast 提示「已复制 N 行 · M 个字符」
- ✅ **触发方式可配置**：`Ctrl+Alt+拖动`（默认）、`Ctrl+拖动`、`Alt+拖动`、`Ctrl+Shift+拖动`、鼠标中键拖动
- ✅ **拖动时滚轮滚动**：按住触发键（含 `Ctrl`）时滚轮不会缩放页面，而是滚动鼠标下的内部滚动容器或页面本身；选区随内容延伸，滚出视口的行也会一起复制；`Esc` 取消
- ✅ **悬浮层用 Shadow DOM 隔离**，不污染页面样式、不干扰页面脚本
- ✅ 修改配置即时生效，已打开的页面无需刷新
- ✅ **双重注入兜底**：除声明式 `content_scripts` 外，后台在页面加载完成时还会用 `chrome.scripting` 主动注入一次（`allFrames`）；弹窗里另有 **「在当前页面启用列选复制」** 按钮，遇到不自动注入的 Chromium 发行版可一键手动注入所有 frame

## 安装（加载已解压的扩展程序）

1. 下载或克隆本仓库（保持文件夹里有 `manifest.json`）
2. 打开扩展管理页：
   - Edge：`edge://extensions`
   - Chrome：`chrome://extensions`
   - Tabbit：`chrome://extensions`（或浏览器菜单里的「扩展管理」）
3. 打开右上角 **开发者模式**
4. 点击 **加载已解压的扩展程序**，选择本仓库根目录（或 `column-copy` 文件夹）
5. **刷新已打开的页面**（已经打开的页面必须刷新后才会注入脚本）

> **装完没反应？按顺序排查**
> 1. 进入扩展详情，把「站点访问权限」设为 **在所有网站上**，再刷新页面；并确认没有同时启用 LineLock 等同类扩展抢占事件
> 2. 点浏览器工具栏的 **列选复制** 图标，在弹窗里点 **「在当前页面启用列选复制」**——它会向当前标签页的所有 frame（含 iframe）注入脚本并提示「已注入 ✓」。Tabbit 上如果自动注入没生效，这一步通常就能救活
> 3. 确认 **触发键和实际按的一致**：弹窗里的「触发方式」选的是什么，就按什么；默认是 `Ctrl+Alt`，如果选过「Ctrl + 左键拖动」，就只按 `Ctrl`（不要带 `Alt`）
> 4. 某些 Chromium 发行版在「加载已解压的扩展程序」后，需要**完全退出并重新打开浏览器**才稳定生效
> 5. 后台页面内容在 iframe 里时，需要 **v1.1.4 及以上**（已开启 `all_frames` / `allFrames`）

## 在受限的 Chromium 发行版里：其它用法（备选）

在 **Tabbit Browser 2.0.50（Chromium 158）** 上，扩展版（v1.1.4+）可以直接加载并跑通——关键在于 `all_frames` 的声明式注入，以及「后台 / 弹窗手动启用」的 `allFrames` 注入（如果自动注入没生效，点一次弹窗里的「在当前页面启用列选复制」即可）。

如果某些版本或环境下解压扩展始终无法注入，下面两种方式可以运行同一份 `content.js` 作为备选：

### 方式 A：Tabbit 原生「脚本妙招（Script Mode）」

1. 在目标页面打开 Tabbit 对话框，输入 `/` → **使用脚本** → 随便描述一个需求让 AI 生成一段脚本 → 点「执行」→ 点「保存」存为妙招
2. 进入该妙招的 **编辑** → 把脚本内容替换为 `content.js` 全文（纯 JS，不要带 `==UserScript==` 头）→ 保存
3. 「执行方式」选 **每次都自动运行**；「对哪些网页生效」选 **仅对部分网页生效**，填入你的后台域名（例如 `https://your-admin.example.com/*`，换成自己的网址即可）
4. 刷新页面，按住 `Ctrl+Alt` 拖动即可；想换 `Ctrl` 就改脚本开头的 `trigger: 'Ctrl+Alt'`

### 方式 B：Tampermonkey（篡改猴）用户脚本

1. 安装 **Tampermonkey**：Edge 加载项商店 <https://microsoftedge.microsoft.com/addons/detail/iikmkjmpaadaobahmlepeloendndfphd>（或 Chrome 应用商店搜 Tampermonkey）
2. 打开 `chrome://extensions` → 篡改猴「详情」→ 打开 **允许用户脚本（Allow User Scripts）**（Chromium MV3 的要求；「开发者模式」保持开启）
3. 点工具栏的篡改猴图标 → **添加新脚本**，全选删掉模板，粘贴 `userscript/ColumnCopy.user.js` 全文 → `Ctrl+S` 保存
4. 刷新目标页面，按住 `Ctrl+Alt` 拖动；想换成单 `Ctrl`：编辑脚本开头 `DEFAULTS` 里的 `trigger: 'Ctrl+Alt'` → `'Ctrl'` 后保存

> 用户脚本由 `node scripts/build-userscript.mjs` 从 `content.js` 生成，与扩展版共用同一份逻辑（`@grant none`，直接运行在页面上下文，同样会进入所有 frame）。注：Tampermonkey 5.5.1 在 Tabbit 里能安装、能保存脚本，但实测其用户脚本未执行；Chrome / Edge 正常。

## 用法

1. 按住触发键（默认 `Ctrl + Alt`；以弹窗里显示的为准），鼠标左键按下并拖动，拖出矩形框
2. 松开鼠标 → 文字写入剪贴板，页面底部提示复制了多少行 / 字符
3. 粘贴即可

| 操作 | 说明 |
|---|---|
| `Ctrl + Alt` + 左键拖动 | 默认触发方式，兼容性最好 |
| `Ctrl` + 左键拖动 | 最贴近 Firefox 的直觉，但 Chrome 里 `Ctrl+点击链接` 会开新标签，链接上可能被浏览器优先处理 |
| `Alt` + 左键拖动 | 顺手，但个别页面可能把 Alt 当快捷键 |
| `Ctrl + Shift` + 左键拖动 | 备选组合键 |
| 鼠标中键拖动 | 无组合键冲突，最稳 |
| 滚轮 | 拖动过程中滚动页面，选区自动延伸 |
| `Esc` | 取消当前选择 |
| 点击工具栏图标 | 开关插件、切换触发方式、在当前页面手动注入 |

### 输出示例

假设页面是一张商品销售表（示例数据均为虚构），选中「单价（元）」这一列：

```text
15.80
29.50
19.90
42.00
6.80
12.50
4.50
```

选中「销量」和「单价（元）」两列（跨单元格时用 `\t`）：

```text
12	15.80
8	29.50
21	19.90
6	42.00
9	6.80
14	12.50
18	4.50
```

## 工作原理

- 脚本在所有 frame 中注入（`all_frames: true`）；在捕获阶段监听 `mousedown / mousemove / mouseup`，触发键按住时 `preventDefault` 接管原生文本选择，避免页面进入线性选择 / 拖拽链接
- 拖动期间用 Shadow DOM 里的固定定位矩形绘制选区框
- 松开鼠标时用 `TreeWalker` 遍历当前 frame 的文本节点，对每个文本节点先用 Range 外接框裁剪，再用 `Range.setStart/End` 逐字符取 `getBoundingClientRect()`；**字符中心点落在矩形内**就入选
- 入选字符按垂直中心 `cy` 分行、行内按 `left` 排序拼接；同一行跨 `td/th` 时插入 `\t`；每行 `trim()`，丢弃空行
- 通过 `navigator.clipboard.writeText` 写入剪贴板，失败时回退到 `GM_setClipboard`（用户脚本环境）或隐藏 `textarea` + `execCommand('copy')`
- 每个文档用 `<html data-column-copy-ready>` 作为「已注入且初始化完成」的守卫，重复注入会直接跳过
- 拖动中滚轮由脚本接管：抑制页面缩放，滚动量优先作用于鼠标下的 `overflow` 内部容器、到边后向外层容器 / 窗口冒泡；起点按总滚动量反向偏移钉在内容上。起点在内部滚动容器里时，文字提取限定在该容器子树（不误选容器外元素），悬浮选框裁剪到容器可视区

为什么不用 `caretRangeFromPoint` / `caretPositionFromPoint`：逐字符 Range 对比例字体、空白字符、表格内边距和选区边缘更稳定，也不依赖 Chromium 各版本 caret API 的命名差异（例如 `caretRangeAtPoint` 在 Chromium 中并不存在）。

## 权限说明

| 权限 | 用途 |
|---|---|
| `storage` | 保存开关与触发方式设置 |
| `clipboardWrite` | 松开鼠标后自动把结果写入剪贴板 |
| `scripting` + `host_permissions: <all_urls>` | 兜底注入 `content.js`（后台自动注入 + 弹窗「在当前页面启用」按钮，均覆盖所有 frame） |
| `content_scripts` 匹配 `<all_urls>` + `all_frames: true` | 在主文档和同页 iframe 中注入框选逻辑；不会访问或上传页面数据 |

不包含任何网络请求、统计或远程代码。

## 兼容性

- Chromium 内核 105+（`checkVisibility` 不可用时自动跳过可见性检查）
- **Microsoft Edge（Chromium）**：解压扩展加载正常；已在一个内容区位于 iframe 内的后台表格页面实测单列复制与 iframe 注入
- **Tabbit Browser 2.0.50（Chromium 158）**：解压扩展版可直接跑通（v1.1.4+；依赖 `all_frames: true` 以及后台 / 弹窗的 `allFrames` 注入，自动注入未生效时在弹窗点一次「在当前页面启用列选复制」即可）
- 若某些环境下解压扩展始终无法注入：可用 Tabbit 原生「脚本妙招」或 Tampermonkey 用户脚本运行同一份 `content.js`（见上）
- Chrome 等 Chromium 浏览器通用
- Firefox 自带矩形选择，不需要本扩展

## 本地开发 / 调试

```bash
# 重新生成图标（零依赖，Node 18+）
node scripts/gen-icons.mjs

# 从 content.js 重新生成 Tampermonkey 用户脚本（userscript/ColumnCopy.user.js）
node scripts/build-userscript.mjs

# 体验演示页：任意静态服务器即可
npx serve .        # 或 python -m http.server 8000
# 打开 http://localhost:8000/demo/demo.html
```

`demo/demo.html` 已直接内联加载 `../content.js`，无需安装扩展就能体验全部效果（此时没有 `chrome.storage`，使用默认触发键 `Ctrl+Alt`）。

排查注入：临时给页面 `<html>` 加上 `data-column-copy-debug` 属性后，`content.js` 会写入 `data-column-copy-ready` 以及 `data-column-copy-debug-state / error / down / last` 等诊断属性，便于确认脚本是否注入、配置值、鼠标事件修饰键。

## 已知限制

- 支持同页内嵌 iframe（含跨域），但**一次框选不会跨 iframe 边界合并**，选区只作用于鼠标所在的那个文档；跨 frame 的修饰键以各 frame 自己收到的为准
- 不进入 Shadow DOM 内部文本
- Canvas / 图片 / PDF 查看器内的文字不支持
- 输入框 `input / textarea / contenteditable` 内不触发，避免干扰输入
- 虚拟滚动 / 分页表格只能复制当前已渲染（仍在 DOM 中）的行；普通 `overflow` 滚动容器内滚出视口的行在 v1.1.5+ 仍可复制
- 长文本折行按视觉行拆分（与 Firefox 一致）
- 选中后字符高亮约 0.4 秒后淡出（文字已写入剪贴板）

## License

[MIT](./LICENSE)

---

## English

**ColumnCopy** is a zero-dependency Manifest V3 extension that brings Firefox-style rectangular (column) text selection to Chromium browsers (Edge, Chrome, Tabbit, …).

Hold `Ctrl+Alt` (configurable) and drag a rectangle over text; on release the selected text is copied to the clipboard — one clean value per line for table columns, with tabs between cells when a line spans multiple columns (ready to paste into Excel), and no padding spaces. Wheel-scroll during drag to extend the selection, `Esc` to cancel. Scripts are injected into every frame, so iframe-based admin dashboards work too; this also makes the unpacked extension work on Tabbit Browser 2.0.50 (Chromium 158). For builds that still restrict unpacked-extension injection, the same `content.js` can also be run via the browser's native Script Mode or as a Tampermonkey userscript (`userscript/ColumnCopy.user.js`). Load unpacked from the repo root; no network access, no telemetry. MIT licensed.
