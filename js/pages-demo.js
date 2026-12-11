/* GitHub Pages is a read-only demonstration, never a production API fallback. */
(function () {
    'use strict';
    if (!location.hostname.endsWith('.github.io')) return;
    var nativeFetch = window.fetch.bind(window);
    var post = { id: 0, title: '欢迎体验可视化博客', date: '2026-12-11', dateISO: '2026-12-11', tags: ['演示', '写作'], summary: '像写文档一样写文章，支持字号悬停预览、代码高亮、搜索和手机目录。', minutes: 1, deleted: false,
        body: '## 像写文档一样写博客\n\n这是 GitHub Pages 的公开示例内容。你的线上文章、登录信息和草稿不会被加载到这里。\n\n### 字号与格式预览\n\n打开文章写作台，选中文字，再把鼠标放在字号、标题样式或加粗按钮上。移开恢复，点击应用。\n\n<span data-font-size="24">这是 24 px 的字号示例。</span>\n\n### 代码高亮\n\n```javascript\nconst greeting = "你好，梦归";\nconsole.log(greeting);\n```\n\n### 阅读与搜索\n\n点击导航搜索或按 Ctrl/Cmd+K，搜索“代码”或“字号”。手机上也可以展开目录。' };
    sessionStorage.setItem('sfmb_sid', 'github-pages-demo');
    window.fetch = async function (input, init) {
        var url = new URL(typeof input === 'string' ? input : input.url, location.href);
        if (url.origin !== location.origin || !url.pathname.endsWith('/api.php')) return nativeFetch(input, init);
        var fields = init && init.body instanceof FormData ? init.body : url.searchParams;
        var action = fields.get('action'), data = { success: true }, status = 200;
        if (action === 'list' || action === 'all') data.items = [post];
        else if (action === 'post' && fields.get('id') === '0') data.post = post;
        else if (action === 'search') {
            var q = (fields.get('q') || '').trim().toLowerCase(), terms = q.split(/\s+/);
            data.items = q && terms.every(term => (post.title + post.tags.join(' ') + post.body).toLowerCase().includes(term)) ? [post] : [];
            data.total = data.items.length; data.page = 1;
        } else if (action === 'pages' || action === 'pages-admin' || action === 'comments' || action === 'comments-admin' || action === 'trash') data.items = [];
        else if (action === 'counter' || action === 'peek') data.count = 0;
        else { status = 403; data = { success: false, error: 'GitHub Pages 为只读演示，请在本地预览或 PHP 网站中保存和发布。' }; }
        return new Response(JSON.stringify(data), { status: status, headers: { 'Content-Type': 'application/json' } });
    };
    document.addEventListener('DOMContentLoaded', function () {
        var banner = document.createElement('div'); banner.style.cssText = 'padding:10px 16px;background:#594526;color:#ffe1a2;text-align:center;font:14px/1.6 system-ui;flex-shrink:0';
        banner.appendChild(document.createTextNode('GitHub Pages 只读演示 · 使用示例数据 · 保存与发布需要 PHP 服务 '));
        var link = document.createElement('a'); link.href = 'console.html?edit_id=0'; link.textContent = '体验写作台'; link.style.color = '#fff'; banner.appendChild(link); document.body.prepend(banner);
    });
})();
