(function () {
    'use strict';
    var listing = document.getElementById('pages-list'), heading = document.getElementById('page-title');
    async function request(url) { var controller = new AbortController(); var timeout = setTimeout(function () { controller.abort(); }, 6500); try { var res = await fetch(url, { cache: 'no-store', signal: controller.signal }); var data = await res.json(); if (!res.ok || !data.success) throw new Error(data.error || '页面暂时无法加载'); return data; } finally { clearTimeout(timeout); } }
    window.sfmbPagesReady = (async function () {
        try {
            if (listing) {
                var data = await request('./api.php?action=pages'); listing.replaceChildren();
                if (!data.items.length) { var empty = document.createElement('p'); empty.className = 'empty-state'; empty.textContent = '还没有公开的独立页面。'; listing.appendChild(empty); }
                data.items.forEach(function (page) {
                    var card = document.createElement('a'); card.className = 'post-card glass page-card'; card.href = 'page.html?slug=' + encodeURIComponent(page.slug);
                    var title = document.createElement('h2'); title.textContent = page.title;
                    var meta = document.createElement('span'); meta.textContent = (page.mode === 'html' ? '独立 HTML' : '文档页面') + ' · 更新于 ' + page.updated.slice(0, 10);
                    card.append(title, meta); listing.appendChild(card);
                });
            } else if (heading) {
                var slug = new URLSearchParams(location.search).get('slug') || '';
                var result = await request('./api.php?action=page&slug=' + encodeURIComponent(slug));
                heading.textContent = result.page.title; document.title = result.page.title + ' · 梦归の小站';
                var source = './api.php?action=page-html&slug=' + encodeURIComponent(slug);
                var frame = document.getElementById('standalone-frame'); frame.src = source; frame.title = result.page.title; frame.hidden = false;
                var open = document.getElementById('page-open'); open.href = source; open.hidden = false;
                document.getElementById('page-state').textContent = '独立页面 · 更新于 ' + result.page.updated.slice(0, 10);
            }
        } catch (e) {
            if (listing) listing.textContent = '页面列表暂时无法加载，请刷新重试。';
            if (heading) { heading.textContent = '页面暂不可用'; document.getElementById('page-state').textContent = '页面未发布、不存在或网络不可用，请返回页面列表重试。'; }
        }
    })();
})();
