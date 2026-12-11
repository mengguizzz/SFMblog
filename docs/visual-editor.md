# 可视化写作台升级（2026-12-11）

基于 main 的 693804ed985de148754108626dbc4ad9e77f8333，工作分支 improve/visual-editor。

## 使用

打开 console.html 并登录。直接输入正文，选中文字后使用工具栏设置标题、加粗、斜体、删除线、代码、列表、引用、链接、表格和图片。表格选中后底部支持增删行列。工具栏支持撤销和重做。Ctrl+S 保存本机草稿，不会发布。点击“发布/保存修改”才会调用现有 PHP API。

草稿按文章编号保存于浏览器 localStorage，800ms 防抖；切到后台和离开页面时刷新草稿。不会在服务端生成草稿；清除浏览器数据会删除本机草稿。可随时点击“导出备份”。不应在多设备同时编辑同一篇文章，目前服务端没有冲突检测。

编辑器与 Markdown 解析资源均随仓库提供，写作台不依赖外部 CDN。前台沿用原配置。Tiptap 是 MIT 开源编辑器，部署不需要账户或云服务。Node.js 仅用于开发时重新构建，部署仍只需 PHP。

## 旧文与限制

文章仍存于 blogs/default.md。只打开旧文或修改标题、日期、标签，提交时保留正文原文；修改正文后会重新序列化 Markdown。普通标题、段落、加粗、链接、图片、列表、引用、代码块和表格已做浏览器验证。

复杂 HTML、折叠区、自定义样式等不保证往返无损；含部分特殊 HTML 的旧文会显示提示和“下载原文”按钮。首次修改正文时尝试另存一份原文到本机 sfmb_original:<id>，不能代替服务器备份。修改这类文章前请下载原文并核对阅读预览。

插图会调用原有登录态上传接口。异步上传期间阻止发布；失败会提示，不插入虚假成功内容。图片按上传完成时的光标位置插入。尚未在真实 PHP 服务器验证上传和登录过期处理。

## 验证

本地 Chrome 自动化已覆盖中文文本、加粗、标题、表格增行、草稿刷新恢复、阅读预览、新建发布请求、旧文只改标签时保留原文、图片上传失败与成功、390px 手机布局和浏览器异常。API 使用测试桩，不会连接线上写入接口。自动化输入不等于真实中文输入法组合输入测试。

npm audit：0 项漏洞；npm run build:editor、node --check 和 git diff --check 通过。当前主机未安装 PHP，未做 PHP 服务端端到端验收。原 PHP API 未修改。

## 构建与部署

重新构建：npm ci，然后 npm run build:editor。js/visual-editor.js 是可部署的编译产物；editor/visual-editor.js 是源码。依赖版本锁定在 package-lock.json。

升级前备份现网代码、blogs/、comments/、src/images/ 和 config.php。覆盖本次改动的 console.html、css/editor.css、js/console.js、js/visual-editor.js、js/blog.js 以及 js/vendor/ 目录；无需覆盖现网文章、评论、图片和密钥。先在测试环境使用 PHP 验证登录、旧文、新建、保存、上传、删除恢复，再上线。回滚时恢复旧版代码即可，编辑器没有修改数据库格式。

本地预览使用 D:\SFMblog-Improve-20261210\work\preview-server.cjs，运行 node 后访问 http://127.0.0.1:8766/console.html?edit_id=0。此服务仅监听本机，API 代理到 8767 端口的真实 PHP。数据保存在 D:\SFMblog-Improve-20261210\work\php-preview，与仓库示例及线上数据隔离。本机浏览器草稿仍会保留。

## 后续建议

1. 已通过保留永久删除编号占位解决后续链接和评论改号问题。
2. 服务端草稿与编辑冲突检测，支持多设备继续写作。
3. 降低前台外部 CDN 依赖，并检查真实手机阅读性能。
4. 站点标题等改成统一配置，避免演示站名称和实际站点混用。

## 第二版：字号、代码语言与加载优化

编辑器新增段落样式（正文、标题一至标题四）和选区字号（12–48px）。字号使用固定集合的 span[data-font-size] 保存，安全渲染器只允许固定值，不放开任意 style。标准 Markdown 继续可读，字号属于兼容的行内 HTML 扩展。编辑、草稿恢复、阅读预览及前台文章页共用该字号规则。

代码块新增语言选择，支持纯文本、JavaScript、TypeScript、Python、Shell/Bash、PowerShell、C、C++、Java、Kotlin、Rust、Go、PHP、JSON、YAML、INI、HTML/XML、CSS、SQL、Dockerfile、Diff。编辑区采用 Lowlight/Highlight.js 实时高亮；阅读页与预览页使用同一组语法及配色。语言名称随 fenced code 保存。单个代码块超过 50,000 字符时保留内容并跳过高亮，防止长代码阻塞界面。原文未在列表中的语言名称不会被静默覆盖。

前台在主要脚本、样式及当前页内容准备完毕后退出加载动画。列表失败显示重试提示，文章网络失败显示可重试状态；用户可点“先浏览页面”，加载遮罩最长 8 秒，JavaScript 禁用时不隐藏页面，减少动态效果偏好下关闭旋转。下方图片仍懒加载，不等待评论、访问统计或看板娘；这些是非关键内容。上下篇导航与正文并行请求，导航的慢响应不阻塞正文。文章列表并发读取合并为一个请求。公开读取含 6.5 秒超时（含响应正文接收）。

前台的 Markdown、代码高亮脚本已本地化。公共脚本/CSS 使用 .min 文件，编辑器脚本仅写作台下载。npm run build 同时生成 .gz/.br 文件和 docs/asset-sizes.json，并生成第三方许可通知。线上服务器需要协商 Content-Encoding；仅上传 .gz/.br 不会自动启用压缩。install.sh 新生成的 Nginx 配置默认加入 gzip；已有站点请参考 docs/nginx-performance.conf 合并，并执行 nginx -t 后再 reload。HTML 及时重验证，带版本号静态资源缓存七天，API 保持 no-store。不需要也不建议缓存管理员接口。

升级需新增或覆盖 HTML 页面、js/blog.min.js、js/console.min.js、js/visual-editor.js、js/highlight.min.js、js/vendor/marked.min.js、css/style.min.css、css/editor.min.css、css/highlight.min.css，及相应 .gz/.br 文件；保留带版权信息的许可证文件。源文件同样随仓库保留。本站文章、评论、上传图片及 config.php 不能用仓库示例覆盖。

自动化：npm ci、npm run build、npm test。浏览器默认使用本机 Chrome（Windows 标准路径），可通过 CHROME_PATH 指定；无本机 Chrome 时先 npx playwright install chromium。测试使用本机临时端口和模拟 API，不能替代真实 PHP/Nginx 验收。截图在忽略的 test-results/ 中。测试包含字号与代码语言刷新往返、阅读页高亮、安全过滤、上传成功/失败、旧文章原文保护、手机横向溢出、慢网动画、跳过加载、网络失败、主脚本失效超时、无 JavaScript 的静态可读性。

性能数字是本地构建文件大小及预压缩大小，不代表已经测量线上延迟或真实访客 Core Web Vitals。当前没有更改线上网站或 GitHub 远程分支。

第三版已加入真实 PHP 接口与浏览器集成测试（`npm run test:php`），覆盖独立页面、沙箱边界、鉴权、搜索、上传和稳定文章编号。生产 Nginx 配置仍需在服务器上单独验证。

## 悬停预览与 GitHub Pages 演示

文章写作台的字号、段落样式菜单支持悬停和键盘焦点临时预览，移开、Esc 或点击外部恢复；点击才应用。加粗、斜体、删除线和行内代码按钮在选中文字后也提供悬停预览。已经应用的文字格式不额外预览反向移除。临时显示使用 ProseMirror decorations，不修改文档、草稿或撤销历史。插入点没有选中文字时，字号和行内格式没有可预览的文本，点击仍然设置后续输入格式。

GitHub Pages 从 main 自动构建。`js/pages-demo.js` 仅在 github.io 主机上启用，以固定示例内容模拟公开读取和搜索，并拒绝写入；允许在写作台试排版和本机草稿。它不是鉴权机制，也不连接生产站文章。PHP 主机与本地预览不启用这个适配器。Pages 的 `_config.yml` 排除数据、PHP 和开发目录，避免把它们当作静态下载文件发布。仓库本身仍为公开源码，不得提交密钥或私有内容。执行 `npm run test:pages` 验证静态演示。
