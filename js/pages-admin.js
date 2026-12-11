(function () {
    'use strict';
    var $ = id => document.getElementById(id), dirty = false, loading = false, revision = '', currentMode = 'document', busy = false, activeSlug = '', previewTimer;
    var sid = sessionStorage.getItem('sfmb_sid');
    if (!sid) { location.replace('login.html'); return; }
    var editor = SFMBVisualEditor.create({ element: $('visual-editor'), onUpdate: function () { if (!loading) markDirty(); }, onSelectionUpdate: function () {}, upload: function () { status('页面编辑暂不支持直接上传，可在文章写作台上传后使用图片地址。'); } });
    function status(text) { $('page-status').textContent = text; }
    function setBusy(value) { busy = value; editor.setEditable(!value, false); document.querySelectorAll('.page-admin input, .page-admin select, .page-admin button, .page-admin textarea').forEach(el => { el.disabled = value; }); }
    function markDirty() { dirty = true; status('有未保存的修改'); clearTimeout(previewTimer); if (!$('page-preview-pane').hidden) previewTimer = setTimeout(renderPagePreview, 500); }
    async function api(fields) {
        var data = new FormData(); data.set('sid', sid); Object.entries(fields).forEach(pair => data.set(pair[0], pair[1]));
        var response = await fetch('./api.php', { method: 'POST', body: data }); var body = await response.json();
        if (!response.ok || !body.success) throw new Error(body.error || '操作失败'); return body;
    }
    function htmlEscape(text) { return text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
    function documentHTML() {
        return '<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + htmlEscape($('page-name').value || '独立页面') + '</title><style>body{margin:0;padding:36px 22px;background:#f8f6fc;color:#252032;font:16px/1.9 system-ui,sans-serif}main{max-width:850px;margin:auto}img{max-width:100%;height:auto}pre{padding:20px;background:#191625;color:#eee;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:10px}blockquote{border-left:3px solid #ab6dc5;padding-left:18px}a{color:#81479c}@media(prefers-color-scheme:dark){body{background:#17141f;color:#e7e0ed}}' + [12,14,16,18,20,24,28,32,36,48].map(size => '[data-font-size="' + size + '"]{font-size:' + size + 'px}').join('') + '</style><body><main id="page-document">' + editor.getHTML() + '</main></body></html>';
    }
    function content() { return currentMode === 'html' ? $('page-html').value : documentHTML(); }
    function mode(value) {
        currentMode = value; $('page-mode').value = value;
        $('visual-editor').hidden = value !== 'document'; $('page-document-tools').hidden = value !== 'document'; $('page-html-label').hidden = value !== 'html'; $('page-html-help').hidden = value !== 'html';
    }
    async function list() {
        try {
            var result = await api({ action: 'pages-admin' }); $('admin-pages').replaceChildren();
            result.items.forEach(page => {
                var button = document.createElement('button'); button.type = 'button'; button.textContent = page.title + (page.published ? ' · 已发布' : ' · 草稿');
                button.classList.toggle('is-current', page.slug === activeSlug); if (page.slug === activeSlug) button.setAttribute('aria-current', 'true'); button.addEventListener('click', () => load(page.slug)); $('admin-pages').appendChild(button);
            });
            if (!result.items.length) $('admin-pages').textContent = '还没有页面，点击新建开始。';
        } catch (e) { status(e.message); }
    }
    async function load(slug) {
        if (busy || (dirty && !confirm('当前页面尚未保存，仍然切换？'))) return;
        setBusy(true);
        try {
            var page = (await api({ action: 'pages-admin', slug })).page;
            loading = true; activeSlug = page.slug; mode(page.mode); $('page-name').value = page.title; $('page-slug').value = page.slug; $('page-slug').readOnly = true; $('page-published').checked = page.published; revision = page.revision || page.updated;
            $('page-html').value = page.html;
            if (page.mode === 'document') { var parsed = new DOMParser().parseFromString(page.html, 'text/html'); editor.commands.setContent((parsed.getElementById('page-document') || parsed.body).innerHTML); }
            $('page-delete').hidden = false; $('page-live').href = 'page.html?slug=' + encodeURIComponent(page.slug); $('page-live').hidden = !page.published;
            togglePagePreview(false); $('page-copy-link').hidden = !page.published; loading = false; dirty = false; list(); status(page.published ? '已发布' : '已存为服务端草稿');
        } catch (e) { loading = false; status(e.message); } finally { setBusy(false); }
    }
    function fresh() {
        if (busy || (dirty && !confirm('当前页面尚未保存，仍然新建？'))) return;
        delete $('page-slug').dataset.manual; activeSlug = ''; document.querySelectorAll('#admin-pages button').forEach(button => { button.classList.remove('is-current'); button.removeAttribute('aria-current'); });
        loading = true; editor.commands.clearContent(); $('page-name').value = ''; $('page-slug').value = ''; $('page-slug').readOnly = false; $('page-html').value = ''; $('page-published').checked = false;
        revision = ''; mode('document'); dirty = false; loading = false; $('page-delete').hidden = true; $('page-live').hidden = true; togglePagePreview(false); $('page-copy-link').hidden = true; status('尚未保存');
    }
    $('page-new').addEventListener('click', fresh);
    $('page-name').addEventListener('input', function () {
        if (!revision && !$('page-slug').dataset.manual) $('page-slug').value = this.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
        markDirty();
    });
    ['page-slug', 'page-published', 'page-html'].forEach(id => $(id).addEventListener('input', function () { if (id === 'page-slug') this.dataset.manual = '1'; markDirty(); }));
    $('page-mode').addEventListener('change', function () {
        var next = this.value;
        if (next === 'html') $('page-html').value = documentHTML();
        else {
            if (!confirm('切换到可视化文档将简化自定义 HTML、样式和脚本。继续？')) { this.value = currentMode; return; }
            var parsed = new DOMParser().parseFromString($('page-html').value, 'text/html'); editor.commands.setContent((parsed.getElementById('page-document') || parsed.body).innerHTML);
        }
        mode(next); markDirty();
    });
    document.querySelectorAll('[data-page-command]').forEach(button => {
        button.addEventListener('mousedown', e => e.preventDefault());
        button.addEventListener('click', function () { var chain = editor.chain().focus(), command = this.dataset.pageCommand; if (command === 'heading') chain.toggleHeading({ level: 2 }).run(); else if (command === 'table') chain.insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run(); else chain[command]().run(); });
    });
    function renderPagePreview() {
        if ($('page-preview-pane').hidden) return;
        $('page-admin-preview').srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'unsafe-inline\';style-src \'unsafe-inline\';img-src data: https: ' + location.origin + ';connect-src \'none\';form-action \'none\';base-uri \'none\'">' + content();
    }
    function togglePagePreview(show) {
        clearTimeout(previewTimer); $('page-preview-pane').hidden = !show; $('page-admin-preview').hidden = !show; $('page-canvas').classList.toggle('with-preview', show);
        $('page-preview-toggle').textContent = show ? '关闭预览' : '显示预览'; $('page-preview-toggle').setAttribute('aria-pressed', String(show)); if (show) renderPagePreview();
    }
    $('page-preview-toggle').addEventListener('click', function () { togglePagePreview($('page-preview-pane').hidden); });
    $('page-copy-link').addEventListener('click', async function () {
        var url = new URL($('page-live').getAttribute('href'), location.href).href;
        try { await navigator.clipboard.writeText(url); status('公开链接已复制'); } catch (e) { status('复制链接：' + url); }
    });
    $('page-export').addEventListener('click', function () { var url = URL.createObjectURL(new Blob([content()], { type: 'text/html;charset=utf-8' })); var link = document.createElement('a'); link.href = url; link.download = ($('page-slug').value.replace(/[^a-z0-9-]/g, '') || 'page') + '.html'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
    $('page-save').addEventListener('click', async function () {
        var slug = $('page-slug').value.trim();
        if (!slug) { slug = 'page-' + Date.now().toString(36); $('page-slug').value = slug; }
        if (!/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug)) { status('网址标识只能包含小写英文、数字和中间的连字符，最长 64 字符'); return; }
        if (!$('page-name').value.trim()) { status('请填写页面标题'); return; }
        var html = content(); if (new TextEncoder().encode(html).length > 256 * 1024) { status('页面内容超过 256 KB，请精简后再保存'); return; }
        if (busy) return;
        setBusy(true);
        var fields = { action: 'page-save', slug, title: $('page-name').value.trim(), mode: currentMode, html, published: $('page-published').checked ? '1' : '0', revision };
        try {
            var result = await api(fields); revision = result.page.revision || result.page.updated; $('page-slug').readOnly = true; $('page-delete').hidden = false; $('page-live').href = 'page.html?slug=' + encodeURIComponent(slug); $('page-live').hidden = !result.page.published; dirty = false;
            activeSlug = slug; $('page-copy-link').hidden = !result.page.published; status(result.page.published ? '页面已发布' : '已存为服务端草稿'); list();
        } catch (e) { status(e.message); }
        finally { setBusy(false); }
    });
    $('page-delete').addEventListener('click', async function () {
        if (busy || !confirm('删除这张独立页面？其公开链接将不再可访问。')) return;
        setBusy(true);
        try { await api({ action: 'page-delete', slug: $('page-slug').value, revision }); dirty = false; setBusy(false); fresh(); list(); } catch (e) { status(e.message); } finally { setBusy(false); }
    });
    document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); $('page-save').click(); } });
    window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    list();
})();
