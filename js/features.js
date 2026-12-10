(function () {
    'use strict';
    function make(tag, cls, text) { var el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; }
    var search = document.createElement('dialog');
    search.className = 'search-dialog';
    search.setAttribute('aria-labelledby', 'search-title');
    search.innerHTML = '<div class="search-head"><h2 id="search-title">搜索文章</h2><button type="button" class="search-close" aria-label="关闭搜索">×</button></div><label class="search-label" for="site-search">标题、标签或正文关键词</label><input id="site-search" type="search" maxlength="80" placeholder="例如：内核、Linux、恢复…" autocomplete="off"><p class="search-status" role="status" aria-live="polite">输入关键词开始搜索</p><div class="search-results"></div><div class="search-pager"><button type="button" data-page="-1">上一页</button><span></span><button type="button" data-page="1">下一页</button></div><div class="search-hint">Ctrl / ⌘ + K 打开 · Esc 关闭 · Tab 选择结果</div>';
    document.body.appendChild(search);
    var field = search.querySelector('input'), results = search.querySelector('.search-results'), status = search.querySelector('.search-status'), pager = search.querySelector('.search-pager');
    var currentPage = 1, total = 0, controller, timer, opener;
    function open() { opener = document.activeElement; search.showModal(); field.focus(); }
    document.querySelectorAll('[data-open-search]').forEach(function (button) { button.addEventListener('click', open); });
    search.querySelector('.search-close').addEventListener('click', function () { search.close(); });
    search.addEventListener('click', function (e) { if (e.target === search) { var rect = search.getBoundingClientRect(); if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) search.close(); } });
    search.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); search.close(); } });
    search.addEventListener('close', function () { if (opener) opener.focus(); if (controller) controller.abort(); });
    document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.target.closest('input, textarea, select, [contenteditable="true"]')) { e.preventDefault(); if (!search.open) open(); else field.focus(); }
    });
    async function run() {
        if (controller) controller.abort();
        controller = new AbortController(); var active = controller;
        var query = field.value.trim(); results.replaceChildren(); pager.hidden = true;
        if (!query) { status.textContent = '输入关键词开始搜索'; return; }
        status.textContent = '正在搜索…';
        var timeout = setTimeout(function () { active.abort(); }, 6500);
        try {
            var response = await fetch('./api.php?action=search&q=' + encodeURIComponent(query) + '&page=' + currentPage, { signal: active.signal, cache: 'no-store' });
            var data = await response.json();
            if (!response.ok || !data.success) throw new Error('搜索暂时不可用，请稍后重试');
            if (active !== controller || !search.open) return;
            total = data.total;
            status.textContent = total ? '找到 ' + total + ' 篇文章' : '没有找到匹配文章，试试更短的关键词';
            data.items.forEach(function (post) {
                var link = make('a', 'search-result'); link.href = 'post.html?id=' + post.id;
                link.appendChild(make('strong', '', post.title));
                link.appendChild(make('span', 'search-result-meta', post.date + ' · ' + post.tags.join(' / ')));
                link.appendChild(make('p', '', post.summary)); results.appendChild(link);
            });
            pager.hidden = total <= 20;
            pager.querySelector('span').textContent = currentPage + ' / ' + Math.ceil(total / 20);
            pager.querySelector('[data-page="-1"]').disabled = currentPage <= 1;
            pager.querySelector('[data-page="1"]').disabled = currentPage * 20 >= total;
        } catch (e) { if (active === controller && search.open) status.textContent = '搜索暂时不可用，请重试'; }
        finally { clearTimeout(timeout); }
    }
    field.addEventListener('input', function () { currentPage = 1; if (controller) controller.abort(); clearTimeout(timer); timer = setTimeout(run, 250); });
    field.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); run(); } });
    pager.querySelectorAll('button').forEach(function (button) { button.addEventListener('click', function () { currentPage += Number(button.dataset.page); run(); }); });

    // Mobile TOC uses a separate copy, preserving the desktop scroll spy.
    var toc = document.getElementById('toc');
    if (toc) {
        var mobile = make('details', 'mobile-toc'); mobile.appendChild(make('summary', '', '本文目录'));
        var list = make('nav', ''); list.setAttribute('aria-label', '手机文章目录'); mobile.appendChild(list);
        var article = document.querySelector('.article'); article.before(mobile); mobile.hidden = true;
        function update() {
            var links = toc.querySelectorAll('a'); list.replaceChildren();
            links.forEach(function (link) { var copy = link.cloneNode(true); copy.addEventListener('click', function () { mobile.open = false; }); list.appendChild(copy); });
            mobile.hidden = links.length === 0;
        }
        new MutationObserver(update).observe(toc, { childList: true, subtree: true }); update();
    }
    var controls = document.getElementById('archive-controls');
    if (controls && window.getAllPosts) {
        getAllPosts().then(function (posts) {
            var tags = [...new Set(posts.flatMap(function (post) { return post.tags; }))].sort();
            var years = [...new Set(posts.map(function (post) { return (post.dateISO || post.date).slice(0, 4); }))].filter(Boolean).sort().reverse();
            [['tag', tags], ['year', years]].forEach(function (pair) {
                var select = controls.elements[pair[0]];
                pair[1].forEach(function (value) { var option = make('option', '', value); option.value = value; select.appendChild(option); });
                select.value = new URLSearchParams(location.search).get(pair[0]) || '';
            });
        });
        controls.elements.q.value = new URLSearchParams(location.search).get('q') || '';
        function filter() {
            var url = new URL(location.href);
            ['q', 'tag', 'year'].forEach(function (key) { var value = controls.elements[key].value.trim(); if (value) url.searchParams.set(key, value); else url.searchParams.delete(key); });
            history.replaceState(null, '', url);
            if (window.sfmbRenderArchive) window.sfmbRenderArchive().then(function () { if (window.sfmbObserveReveal) window.sfmbObserveReveal(); });
        }
        controls.addEventListener('submit', function (e) { e.preventDefault(); filter(); });
        controls.addEventListener('change', filter);
        var filterTimer; controls.elements.q.addEventListener('input', function () { clearTimeout(filterTimer); filterTimer = setTimeout(filter, 250); });
        controls.querySelector('[type="reset"]').addEventListener('click', function () { setTimeout(filter, 0); });
    }
})();
