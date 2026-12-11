(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var editor;
    var input = {};
    var originalBody = '';
    var bodyChanged = false;
    var loadingContent = false;
    var uploads = 0;
    var ready = false;
    var originalSnapshot = '';
    var backedUp = false;
    Object.defineProperty(input, 'value', {
        get: function () { return bodyChanged ? editor.getMarkdown() : originalBody; },
        set: function (value) {
            loadingContent = true;
            originalBody = value || '';
            editor.commands.setContent(originalBody, { contentType: 'markdown' });
            bodyChanged = false;
            loadingContent = false;
        }
    });
    var preview = $('markdown-preview');
    var titleEl = $('post-title');
    var dateEl = $('post-date');
    var tagEl = $('post-tag');
    var publishBtn = $('btn-publish');
    var deleteBtn = $('btn-delete');

    var params = new URLSearchParams(location.search);
    var editId = params.get('edit_id');
    var isEdit = editId !== null;
    var dirty = false;
    var posts = [];

    /* ---------------- toast ---------------- */
    function toast(text, kind) {
        var el = document.createElement('div');
        el.className = 'toast ' + (kind || '');
        el.innerHTML = '<span class="bar"></span><span></span>';
        el.lastChild.textContent = text;
        $('toasts').appendChild(el);
        setTimeout(function () {
            el.classList.add('is-out');
            setTimeout(function () { el.remove(); }, 320);
        }, 2600);
    }

    /* ---------------- markdown ---------------- */
    if (window.marked) {
        marked.setOptions({ breaks: true, gfm: true });
    }

    function render() {
        if (!input.value.trim()) {
            preview.innerHTML = '<div class="preview-empty"><span><b>预览会实时显示在这里</b>在编辑区写下内容，这里查看发布后的排版。</span></div>';
            return;
        }
        if (!window.marked) { preview.textContent = input.value; return; }
        preview.innerHTML = renderMarkdown(input.value || '');
        preview.querySelectorAll('pre code').forEach(function (b) {
            if (window.hljs) { try { if (b.textContent.length <= 50000) hljs.highlightElement(b); } catch (e) { } }
        });
        preview.querySelectorAll('img').forEach(function (img) { img.loading = 'lazy'; });
    }

    function updateStats() {
        var v = editor.getText();
        var chars = v.replace(/\s/g, '').length;
        $('stat-words').textContent = chars + ' 字';
        $('stat-lines').textContent = '约 ' + Math.max(1, Math.ceil(chars / 400)) + ' 分钟';
        $('stat-state').textContent = dirty ? '待保存草稿' : (isEdit ? '已发布' : '尚未发布');
        $('stat-state').style.color = dirty ? '#fbbf24' : 'rgba(255,255,255,.66)';
    }

    function markDirty() {
        dirty = true;
        updateStats();
        saveDraft();
    }

    /* The document editor handles selection, composition and undo history. */
    if (!window.SFMBVisualEditor) {
        publishBtn.disabled = true;
        toast('编辑器加载失败，请刷新页面后重试', 'err');
        return;
    }
    editor = window.SFMBVisualEditor.create({
        element: $('visual-editor'),
        onUpdate: function () {
            if (loadingContent || !ready) return;
            if (!backedUp && originalSnapshot) {
                try { localStorage.setItem('sfmb_original:' + editId, originalSnapshot); backedUp = true; } catch (e) { toast('原文备份失败，建议先导出备份', 'err'); }
            }
            bodyChanged = true;
            markDirty();
            updateToolbar();
            if (!document.querySelector('.pane-preview').hidden) render();
        },
        onSelectionUpdate: updateToolbar,
        upload: insertImageFiles
    });

    function updateToolbar() {
        if (!editor) return;
        var names = { bold: 'bold', italic: 'italic', strike: 'strike', code: 'code', ul: 'bulletList', ol: 'orderedList', quote: 'blockquote', codeblock: 'codeBlock' };
        document.querySelectorAll('[data-md]').forEach(function (button) {
            var action = button.dataset.md;
            var active = action === 'h2' || action === 'h3'
                ? editor.isActive('heading', { level: action === 'h2' ? 2 : 3 })
                : !!names[action] && editor.isActive(names[action]);
            button.setAttribute('aria-pressed', String(active));
        });
        $('block-style').value = editor.isActive('heading') ? String(editor.getAttributes('heading').level) : 'paragraph';
        if (blockButton) blockButton.textContent = editor.isActive('heading') ? '标题 ' + editor.getAttributes('heading').level : '正文';
        $('font-size').value = editor.isActive('fontSize') ? String(editor.getAttributes('fontSize').size) : '';
        if (sizeButton) sizeButton.textContent = $('font-size').value ? $('font-size').value + ' px' : '字号';
        $('code-actions').hidden = !editor.isActive('codeBlock');
        var language = editor.getAttributes('codeBlock').language || 'plaintext';
        var languageSelect = $('code-language');
        languageSelect.value = language;
        if (!languageSelect.value) {
            var option = document.createElement('option'); option.value = language; option.textContent = language + '（原文语言）'; languageSelect.appendChild(option); languageSelect.value = language;
        }
        $('table-actions').hidden = !editor.isActive('table');
    }
    $('block-style').addEventListener('change', function () {
        var chain = editor.chain().focus();
        if (this.value === 'paragraph') chain.setParagraph().run();
        else chain.setHeading({ level: Number(this.value) }).run();
        updateToolbar();
    });
    // Native option popups cannot reliably report hover, so use ordinary buttons.
    var sizeSelect = $('font-size'), sizeWrap = document.createElement('div');
    sizeWrap.className = 'font-picker'; sizeSelect.parentElement.after(sizeWrap);
    sizeSelect.parentElement.hidden = true;
    var sizeButton = document.createElement('button'); sizeButton.type = 'button'; sizeButton.className = 'tool'; sizeButton.id = 'font-size-toggle'; sizeButton.textContent = '字号'; sizeButton.setAttribute('aria-label', '字号：选中文字后悬停预览，点击应用'); sizeButton.setAttribute('aria-expanded', 'false'); sizeButton.setAttribute('aria-controls', 'font-size-options');
    var sizeMenu = document.createElement('div'); sizeMenu.id = 'font-size-options'; sizeMenu.className = 'font-size-options'; sizeMenu.hidden = true;
    sizeWrap.append(sizeButton, sizeMenu);
    function clearSizePreview() { editor.commands.previewFontSize(null); }
    function closeSizes() { clearSizePreview(); sizeMenu.hidden = true; sizeButton.setAttribute('aria-expanded', 'false'); }
    Array.from(sizeSelect.options).forEach(function (option) {
        var button = document.createElement('button'); button.type = 'button'; button.textContent = option.textContent; button.dataset.size = option.value;
        button.addEventListener('mousedown', e => e.preventDefault());
        function preview() { editor.commands.previewFontSize(option.value ? Number(option.value) : null); }
        button.addEventListener('mouseenter', preview); button.addEventListener('focus', preview);
        button.addEventListener('mouseleave', clearSizePreview); button.addEventListener('blur', clearSizePreview);
        button.addEventListener('click', function () { closeSizes(); sizeSelect.value = option.value; sizeSelect.dispatchEvent(new Event('change')); });
        sizeMenu.appendChild(button);
    });
    sizeButton.addEventListener('mousedown', e => e.preventDefault());
    sizeButton.addEventListener('click', function () { if (!sizeMenu.hidden) closeSizes(); else { sizeMenu.hidden = false; sizeButton.setAttribute('aria-expanded', 'true'); } });
    document.addEventListener('pointerdown', function (e) { if (!sizeWrap.contains(e.target)) closeSizes(); });
    sizeWrap.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); closeSizes(); sizeButton.focus(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sizeMenu.hidden = false; sizeButton.setAttribute('aria-expanded', 'true'); var buttons = Array.from(sizeMenu.children), index = buttons.indexOf(document.activeElement); buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus(); }
    });
    sizeWrap.addEventListener('focusout', function () { setTimeout(function () { if (!sizeWrap.contains(document.activeElement)) closeSizes(); }, 0); });
    $('font-size').addEventListener('change', function () {
        var chain = editor.chain().focus();
        if (this.value) chain.setMark('fontSize', { size: Number(this.value) }).run();
        else chain.unsetMark('fontSize').run();
        updateToolbar();
    });
    var blockSelect = $('block-style'), blockWrap = document.createElement('div'); blockWrap.className = 'font-picker'; blockSelect.parentElement.after(blockWrap); blockSelect.parentElement.hidden = true;
    var blockButton = document.createElement('button'); blockButton.type = 'button'; blockButton.className = 'tool'; blockButton.id = 'block-style-toggle'; blockButton.textContent = '段落样式'; blockButton.setAttribute('aria-expanded', 'false'); blockButton.setAttribute('aria-controls', 'block-style-options');
    var blockMenu = document.createElement('div'); blockMenu.className = 'font-size-options'; blockMenu.id = 'block-style-options'; blockMenu.hidden = true; blockWrap.append(blockButton, blockMenu);
    function closeBlocks() { editor.commands.previewFormat(null); blockMenu.hidden = true; blockButton.setAttribute('aria-expanded', 'false'); }
    Array.from(blockSelect.options).forEach(function (option) {
        var button = document.createElement('button'); button.type = 'button'; button.textContent = option.textContent; button.dataset.blockPreview = option.value;
        button.addEventListener('mousedown', e => e.preventDefault());
        function preview() { editor.commands.previewFormat(option.value); }
        button.addEventListener('mouseenter', preview); button.addEventListener('focus', preview);
        button.addEventListener('mouseleave', () => editor.commands.previewFormat(null)); button.addEventListener('blur', () => editor.commands.previewFormat(null));
        button.addEventListener('click', function () { closeBlocks(); blockSelect.value = option.value; blockSelect.dispatchEvent(new Event('change')); }); blockMenu.appendChild(button);
    });
    blockButton.addEventListener('mousedown', e => e.preventDefault());
    blockButton.addEventListener('click', function () { closeSizes(); if (blockMenu.hidden) { blockMenu.hidden = false; blockButton.setAttribute('aria-expanded', 'true'); } else closeBlocks(); });
    document.addEventListener('pointerdown', e => { if (!blockWrap.contains(e.target)) closeBlocks(); });
    blockWrap.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); closeBlocks(); blockButton.focus(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); blockMenu.hidden = false; blockButton.setAttribute('aria-expanded', 'true'); var buttons = Array.from(blockMenu.children), index = buttons.indexOf(document.activeElement); buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus(); }
    });
    blockWrap.addEventListener('focusout', function () { setTimeout(function () { if (!blockWrap.contains(document.activeElement)) closeBlocks(); }, 0); });
    document.querySelectorAll('[data-md="bold"], [data-md="italic"], [data-md="strike"], [data-md="code"]').forEach(function (button) {
        button.addEventListener('mouseenter', () => { if (!editor.isActive(button.dataset.md)) editor.commands.previewFormat(button.dataset.md); });
        button.addEventListener('mouseleave', () => editor.commands.previewFormat(null));
        button.addEventListener('click', () => editor.commands.previewFormat(null));
    });
    $('code-language').addEventListener('change', function () {
        editor.chain().focus().updateAttributes('codeBlock', { language: this.value }).run();
        updateToolbar();
    });
    document.querySelectorAll('[data-md]').forEach(function (button) {
        button.addEventListener('mousedown', function (e) { e.preventDefault(); });
        button.addEventListener('click', function () {
            var action = button.dataset.md;
            var chain = editor.chain().focus();
            var commands = { paragraph: 'setParagraph', bold: 'toggleBold', italic: 'toggleItalic', strike: 'toggleStrike', code: 'toggleCode', ul: 'toggleBulletList', ol: 'toggleOrderedList', quote: 'toggleBlockquote', codeblock: 'toggleCodeBlock', hr: 'setHorizontalRule', undo: 'undo', redo: 'redo' };
            if (commands[action]) chain[commands[action]]().run();
            else if (action === 'h2' || action === 'h3') chain.toggleHeading({ level: action === 'h2' ? 2 : 3 }).run();
            else if (action === 'table') chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
            else if (action === 'link') {
                var url = prompt('输入链接地址（留空可移除链接）', editor.getAttributes('link').href || 'https://');
                if (url === null) return;
                if (!url.trim()) chain.extendMarkRange('link').unsetLink().run();
                else if (/^(https?:\/\/|mailto:)/i.test(url.trim())) {
                    chain.extendMarkRange('link').setLink({ href: url.trim() }).run();
                } else toast('请输入 http、https 或邮箱链接', 'err');
            }
            updateToolbar();
        });
    });
    document.querySelectorAll('[data-table]').forEach(function (button) {
        button.addEventListener('mousedown', function (e) { e.preventDefault(); });
        button.addEventListener('click', function () { editor.chain().focus()[button.dataset.table]().run(); });
    });
    [titleEl, dateEl, tagEl].forEach(function (field) { field.addEventListener('input', markDirty); });
    document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault(); document.querySelector('[data-md="link"]').click();
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            flushDraft();
            toast('已尝试保存到本机草稿；点击发布才会上传到网站');
        }
    });
    $('btn-preview').addEventListener('click', function () {
        var show = this.getAttribute('aria-pressed') !== 'true';
        this.setAttribute('aria-pressed', String(show));
        document.querySelector('.pane-preview').hidden = !show;
        document.querySelector('.console-main').classList.toggle('show-preview', show);
        render();
    });
    $('btn-export-original').addEventListener('click', function () {
        var url = URL.createObjectURL(new Blob([originalSnapshot], { type: 'text/markdown;charset=utf-8' }));
        var a = document.createElement('a'); a.href = url; a.download = 'original-' + editId + '.md'; a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    $('btn-export').addEventListener('click', function () {
        var raw = '# ' + titleEl.value + '\n<!-- DATE: ' + dateEl.value + ' | TAG: ' + tagEl.value + ' -->\n\n' + input.value;
        var url = URL.createObjectURL(new Blob([raw], { type: 'text/markdown;charset=utf-8' }));
        var a = document.createElement('a');
        a.href = url;
        a.download = (titleEl.value || '未命名文章').replace(/[<>:"/\\|?*]/g, '_') + '.md';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });

    /* ---------------- draft ---------------- */
    var DRAFT_KEY = 'sfmb_draft_v2';
    var draftTimer = null;

    function draftKey() { return DRAFT_KEY + ':' + (editId === null ? 'new' : editId); }
    function saveDraft() {
        clearTimeout(draftTimer);
        draftTimer = setTimeout(flushDraft, 800);
    }
    function flushDraft() {
        clearTimeout(draftTimer);
        if (!dirty || !ready) return;
        try {
            localStorage.setItem(draftKey(), JSON.stringify({
                t: titleEl.value, d: dateEl.value, g: tagEl.value,
                c: input.value, id: editId, at: Date.now()
            }));
            $('stat-state').textContent = '草稿已存本机 · 未发布';
        } catch (e) {
            $('stat-state').textContent = '草稿保存失败，请导出备份';
        }
    }
    function clearDraft() {
        clearTimeout(draftTimer);
        try { localStorage.removeItem(draftKey()); localStorage.removeItem(DRAFT_KEY); } catch (e) { }
    }

    function restoreDraft() {
        var raw;
        try { raw = localStorage.getItem(draftKey()) || localStorage.getItem(DRAFT_KEY); } catch (e) { return false; }
        if (!raw) return false;
        var d;
        try { d = JSON.parse(raw); } catch (e) { return false; }
        if (!d || d.id !== editId || typeof d.c !== 'string') return false;
        titleEl.value = d.t || '';
        dateEl.value = d.d || '';
        tagEl.value = d.g || '';
        input.value = d.c;
        toast('已恢复上次未发布的内容');
        return true;
    }

    /* ---------------- image upload ---------------- */
    async function uploadImage(file) {
        var token = sessionStorage.getItem(window.sfmbSessionKey || 'sfmb_sid');
        if (!token) { toast('未检测到授权，请重新登录', 'err'); return null; }
        var fd = new FormData();
        fd.append('sid', token);
        fd.append('action', 'upload');
        fd.append('image', file);
        try {
            var res = await fetch('./api.php', { method: 'POST', body: fd });
            var data = await res.json();
            if (res.ok && data.url) return data.url;
            toast(data.error || '图片上传失败', 'err');
        } catch (e) {
            toast('网络错误，图片上传失败', 'err');
        }
        return null;
    }

    async function insertImageFiles(files) {
        if (!ready) return;
        // Sequential insertion keeps multiple pasted images in their original order.
        for (var file of files) {
            uploads++;
            publishBtn.disabled = true;
            toast('图片上传中…');
            try {
                var url = await uploadImage(file);
                if (url) {
                    editor.chain().focus().setImage({ src: url, alt: file.name || '图片' }).run();
                    toast('图片已插入', 'ok');
                }
            } finally {
                uploads--;
                publishBtn.disabled = uploads > 0;
            }
        }
    }
    $('btn-image').addEventListener('mousedown', function (e) { e.preventDefault(); });
    $('btn-image').addEventListener('click', function () { $('file-input').click(); });
    $('file-input').multiple = true;
    $('file-input').addEventListener('change', function () {
        insertImageFiles(Array.from(this.files || []));
        this.value = '';
    });

    /* ---------------- drawer ---------------- */
    function openDrawer() {
        $('drawer').classList.add('is-open');
        $('drawer').setAttribute('aria-hidden', 'false');
        $('scrim').classList.add('is-on');
    }
    function closeDrawer() {
        $('drawer').classList.remove('is-open');
        $('drawer').setAttribute('aria-hidden', 'true');
        $('scrim').classList.remove('is-on');
    }
    $('btn-drawer').addEventListener('click', async function () {
        await loadList();
        openDrawer();
    });
    $('btn-drawer-close').addEventListener('click', closeDrawer);
    $('scrim').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

    var drawerTab = 'posts';

    document.querySelectorAll('.drawer-tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
            drawerTab = tab.dataset.tab;
            document.querySelectorAll('.drawer-tab').forEach(function (t) {
                t.classList.toggle('is-on', t === tab);
            });
            loadList();
        });
    });

    async function apiCall(fields) {
        var fd = new FormData();
        fd.append('sid', sessionStorage.getItem(window.sfmbSessionKey || 'sfmb_sid') || '');
        Object.keys(fields).forEach(function (k) { fd.append(k, fields[k]); });
        var res = await fetch('./api.php', { method: 'POST', body: fd });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
    }

    function emptyNote(html) {
        var d = document.createElement('div');
        d.className = 'drawer-empty';
        d.textContent = html;
        return d;
    }

    /*
     * 评论管理里的一行。
     * 内容、昵称全是用户输入，所以**一律用 textContent 塞**，不拼 HTML。
     */
    function commentRow(it) {
        var box = document.createElement('div');
        box.className = 'drawer-cmt'
            + (it.status === 'pending' ? ' is-pending' : '')
            + (it.status === 'spam' ? ' is-spam' : '');

        var head = document.createElement('div');
        head.className = 'dc-head';

        if (it.status !== 'approved') {
            var badge = document.createElement('span');
            badge.className = 'dc-badge';
            badge.textContent = it.status === 'pending' ? '待审' : '垃圾';
            head.appendChild(badge);
        }

        var who = document.createElement('b');
        who.textContent = it.name;
        head.appendChild(who);

        var meta = document.createElement('span');
        meta.className = 'dc-meta';
        meta.textContent = '#' + it.post + ' ' + it.postTitle + ' · ' +
            new Date(it.ts * 1000).toLocaleString('zh-CN');
        head.appendChild(meta);
        box.appendChild(head);

        var text = document.createElement('p');
        text.className = 'dc-text';
        text.textContent = it.text;
        box.appendChild(text);

        var acts = document.createElement('div');
        acts.className = 'dc-acts';

        if (it.status !== 'approved') {
            var ok = document.createElement('button');
            ok.type = 'button';
            ok.className = 'ok';
            ok.textContent = '通过';
            ok.addEventListener('click', async function () {
                try {
                    await apiCall({ action: 'comment-status', post: it.post, id: it.id, status: 'approved' });
                    toast('已通过', 'ok');
                    loadList();
                } catch (e) { toast('操作失败：' + e.message, 'err'); }
            });
            acts.appendChild(ok);
        } else {
            var back = document.createElement('button');
            back.type = 'button';
            back.textContent = '撤下';
            back.addEventListener('click', async function () {
                try {
                    await apiCall({ action: 'comment-status', post: it.post, id: it.id, status: 'pending' });
                    toast('已撤下，等审核', 'ok');
                    loadList();
                } catch (e) { toast('操作失败：' + e.message, 'err'); }
            });
            acts.appendChild(back);
        }

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'del';
        del.textContent = '删除';
        del.addEventListener('click', async function () {
            if (!confirm('删除这条评论？\n\n' + it.name + '：' + it.text.slice(0, 60))) return;
            try {
                await apiCall({ action: 'comment-delete', post: it.post, id: it.id });
                toast('已删除', 'ok');
                loadList();
            } catch (e) { toast('删除失败：' + e.message, 'err'); }
        });
        acts.appendChild(del);

        box.appendChild(acts);
        return box;
    }

    async function loadList() {
        var list = $('drawer-list');
        list.innerHTML = drawerTab === 'trash' ? '<div class="drawer-empty">读取回收站…</div>'
            : drawerTab === 'comments' ? '<div class="drawer-empty">读取评论…</div>'
                : '';

        /* ---------------- 评论管理 ---------------- */
        if (drawerTab === 'comments') {
            var cdata;
            try {
                cdata = await apiCall({ action: 'comments-admin' });
            } catch (e) {
                list.innerHTML = '';
                list.appendChild(emptyNote('读取评论失败：' + e.message));
                return;
            }
            list.innerHTML = '';
            if (!cdata.items.length) {
                list.appendChild(emptyNote('还没有任何评论。'));
                return;
            }
            if (cdata.pending) {
                var tip = document.createElement('div');
                tip.className = 'drawer-empty';
                tip.textContent = '有 ' + cdata.pending + ' 条评论等着你点通过。';
                list.appendChild(tip);
            }
            cdata.items.forEach(function (it) { list.appendChild(commentRow(it)); });
            return;
        }

        if (drawerTab === 'trash') {
            var data;
            try {
                data = await apiCall({ action: 'trash' });
            } catch (e) {
                list.innerHTML = '';
                list.appendChild(emptyNote('读取回收站失败：' + e.message));
                return;
            }
            list.innerHTML = '';
            if (!data.items.length) {
                list.appendChild(emptyNote('回收站是空的。删除的文章会先放到这里，不会立刻消失。'));
                return;
            }
            data.items.forEach(function (it) {
                var row = document.createElement('div');
                row.className = 'drawer-item';
                row.innerHTML = '<span class="idx"></span><span class="nm"></span><span class="acts"></span>';
                row.children[0].textContent = '#' + it.id;
                row.children[1].textContent = it.title + (it.deletedAt ? '  ·  ' + it.deletedAt : '');

                var acts = row.children[2];

                var bRestore = document.createElement('button');
                bRestore.type = 'button';
                bRestore.className = 'restore';
                bRestore.textContent = '恢复';
                bRestore.addEventListener('click', async function () {
                    if (!confirm('把「' + it.title + '」恢复到文章列表？')) return;
                    try {
                        await apiCall({ action: 'restore', id: it.id });
                        toast('已恢复', 'ok');
                        loadList();
                    } catch (e) {
                        toast('恢复失败：' + e.message, 'err');
                    }
                });
                acts.appendChild(bRestore);

                var bPurge = document.createElement('button');
                bPurge.type = 'button';
                bPurge.className = 'purge';
                bPurge.textContent = '彻底删除';
                bPurge.addEventListener('click', async function () {
                    if (!confirm('彻底删除「' + it.title + '」？\n\n这次是真的从 default.md 里移除，无法再恢复。\n其它文章编号和链接保持不变。')) return;
                    try {
                        await apiCall({ action: 'trash-purge', id: it.id });
                        toast('已彻底删除', 'ok');
                        loadList();
                    } catch (e) {
                        toast('删除失败：' + e.message, 'err');
                    }
                });
                acts.appendChild(bPurge);

                list.appendChild(row);
            });
            return;
        }

        list.innerHTML = '';
        posts = (await getAdminPosts()).filter(function (p) { return !p.deleted; });
        if (!posts.length) {
            list.appendChild(emptyNote('还没有任何文章。'));
            return;
        }
        posts.forEach(function (p) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'drawer-item' + (String(p.id) === String(editId) ? ' is-current' : '');
            b.innerHTML = '<span class="idx"></span><span class="nm"></span><span class="dt"></span>';
            b.children[0].textContent = '#' + p.id;
            b.children[1].textContent = p.title;
            b.children[2].textContent = p.date;
            b.addEventListener('click', function () {
                if (dirty && !confirm('当前修改还没保存，确定切换吗？')) return;
                location.href = 'console.html?edit_id=' + p.id;
            });
            list.appendChild(b);
        });
    }

    /* ---------------- publish / delete ---------------- */
    async function publish() {
        if (!ready || publishBtn.disabled || uploads) return;
        var title = titleEl.value.trim();
        var date = dateEl.value;
        var tag = tagEl.value.trim();
        var content = input.value;

        if (/---POST---/.test(title + tag + content)) { toast('正文含有文章分隔符，请删除连续的 ---POST--- 后重试', 'err'); return; }
        if (/[\r\n]|-->/.test(tag)) { toast('标签中不能含有换行或 HTML 注释结束标记', 'err'); return; }
        if (!title || !content.trim()) { toast('标题和内容不能为空', 'err'); return; }
        if (!date) { date = localDate(); dateEl.value = date; }

        var token = sessionStorage.getItem(window.sfmbSessionKey || 'sfmb_sid');
        if (!token) { toast('授权已失效，请重新登录', 'err'); setTimeout(function () { location.href = 'login.html'; }, 900); return; }

        var raw = '# ' + title + '\n<!-- DATE: ' + date + ' | TAG: ' + (tag || 'Blog') + ' -->\n\n' + content.trim();
        var fd = new FormData();
        fd.append('sid', token);
        fd.append('content', raw);
        fd.append('action', isEdit ? 'edit' : 'add');
        if (isEdit) fd.append('id', editId);

        publishBtn.disabled = true;
        editor.setEditable(false);
        [titleEl, dateEl, tagEl].forEach(function (el) { el.disabled = true; });
        publishBtn.textContent = '提交中…';

        try {
            var res = await fetch('./api.php', { method: 'POST', body: fd });
            var data = await res.json().catch(function () { return {}; });
            if (res.ok && data.success) {
                dirty = false;
                clearDraft();
                toast(isEdit ? '已保存修改' : '发布成功', 'ok');
                setTimeout(function () {
                    location.href = isEdit ? 'post.html?id=' + editId : 'index.html';
                }, 700);
                return;
            }
            toast(data.error || '操作失败，请检查密钥权限', 'err');
        } catch (e) {
            toast('网络错误，提交失败', 'err');
        }

        editor.setEditable(true);
        [titleEl, dateEl, tagEl].forEach(function (el) { el.disabled = false; });
        publishBtn.disabled = false;
        publishBtn.textContent = isEdit ? '保存修改' : '发 布';
    }

    publishBtn.addEventListener('click', publish);

    deleteBtn.addEventListener('click', async function () {
        if (!confirm('确定删除这篇文章吗？\n\n它只是被打上删除标记、不再对外显示，原文还留在 default.md 里，可以随时恢复。\n其它文章的编号不会变，已经分享出去的链接不受影响。')) return;
        var token = sessionStorage.getItem(window.sfmbSessionKey || 'sfmb_sid');
        if (!token) { toast('授权已失效', 'err'); return; }
        var fd = new FormData();
        fd.append('sid', token);
        fd.append('action', 'delete');
        fd.append('id', editId);
        try {
            var res = await fetch('./api.php', { method: 'POST', body: fd });
            var data = await res.json().catch(function () { return {}; });
            if (res.ok && data.success) {
                dirty = false;
                clearDraft();
                toast('已删除', 'ok');
                setTimeout(function () { location.href = 'index.html'; }, 600);
            } else {
                toast(data.error || '删除失败', 'err');
            }
        } catch (e) { toast('网络错误', 'err'); }
    });

    $('btn-reset').addEventListener('click', function () {
        if (dirty && !confirm('当前修改还没保存，确定新建吗？')) return;
        location.href = 'console.html';
    });

    $('btn-logout').addEventListener('click', async function () {
        if (dirty && !confirm('还有未保存的修改，确定退出吗？')) return;
        try { await apiCall({ action: 'logout' }); } catch (e) { }
        try {
            sessionStorage.removeItem(window.sfmbSessionKey || 'sfmb_sid');
            sessionStorage.removeItem('sfmb_sid_exp');
            clearDraft();
        } catch (e) { }
        dirty = false;
        location.href = 'index.html';
    });

    window.addEventListener('beforeunload', function (e) {
        flushDraft();
        if (dirty || uploads) { e.preventDefault(); e.returnValue = ''; }
    });

    document.addEventListener('visibilitychange', function () { if (document.hidden) flushDraft(); });
    function localDate() {
        var now = new Date();
        return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    }

    /* ---------------- boot ---------------- */
    (async function boot() {
        if (!sessionStorage.getItem(window.sfmbSessionKey || 'sfmb_sid')) {
            location.replace('login.html');
            return;
        }

        if (isEdit) {
            try {
                var all = await getAdminPosts();
                var post = all.find(function (p) { return String(p.id) === String(editId); });
                if (!post) { toast('找不到这篇文章', 'err'); return; }
                document.title = '编辑 · ' + post.title;
                titleEl.value = post.title;
                dateEl.value = post.date;
                tagEl.value = post.tags.join(', ');
                originalSnapshot = '# ' + post.title + '\n<!-- DATE: ' + post.date + ' | TAG: ' + post.tags.join(', ') + ' -->\n\n' + post.body;
                input.value = post.body;
                if (/<\/?(?:details|summary|div|span|iframe|figure|mark|sub|sup|dl|dt|dd|input)\b/i.test(post.body.replace(/<span\s+data-font-size="(?:12|14|16|18|20|24|28|32|36|48)"\s*>|<\/span>/gi, ''))) {
                    $('legacy-warning').hidden = false;
                }
                deleteBtn.hidden = post.deleted;
                if (post.deleted) toast('这篇已经在回收站里了，先恢复再编辑', 'err');
            } catch (e) {
                toast('加载失败：' + e.message + '，请重新登录', 'err');
                setTimeout(function () { location.href = 'login.html'; }, 1500);
                return;
            }
        } else {
            dateEl.value = localDate();
            document.title = '新建文章 · 控制台';
        }

        var restored = restoreDraft();
        ready = true;
        updateToolbar();
        publishBtn.textContent = isEdit ? '保存修改' : '发 布';
        render();
        dirty = !!restored;
        updateStats();
    })();
})();
