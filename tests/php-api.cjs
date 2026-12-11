const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const testBase = path.resolve(process.env.SFMB_TEST_WORK || path.join(root, 'test-results'));
fs.mkdirSync(testBase, { recursive: true });
const fixtureRoot = fs.mkdtempSync(path.join(testBase, 'php-api-'));
const php = process.env.PHP_BIN || 'php';
const phpArgs = process.env.PHP_EXT_DIR ? ['-n', '-d', 'extension_dir=' + process.env.PHP_EXT_DIR, '-d', 'extension=mbstring', '-d', 'extension=fileinfo'] : [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let server;
let serverLog = '';
let browser;
(async () => {
    fs.mkdirSync(path.join(fixtureRoot, 'blogs'));
    fs.mkdirSync(path.join(fixtureRoot, 'comments'));
    fs.mkdirSync(path.join(fixtureRoot, 'lib'));
    fs.copyFileSync(path.join(root, 'api.php'), path.join(fixtureRoot, 'api.php'));
    fs.copyFileSync(path.join(root, 'lib/pages.php'), path.join(fixtureRoot, 'lib/pages.php'));
    // Serve the real front end against the isolated PHP storage for integration tests.
    for (const file of fs.readdirSync(root).filter(file => file.endsWith('.html'))) fs.copyFileSync(path.join(root, file), path.join(fixtureRoot, file));
    for (const dir of ['js', 'css', 'src']) fs.cpSync(path.join(root, dir), path.join(fixtureRoot, dir), { recursive: true });
    const password = 'local-integration-test-only';
    const hash = execFileSync(php, [...phpArgs, '-r', 'echo password_hash("local-integration-test-only", PASSWORD_BCRYPT);'], { encoding: 'utf8' });
    fs.writeFileSync(path.join(fixtureRoot, 'config.php'), "<?php\n$EXPECTED_HASH = '" + hash.trim() + "';\n");
    const original = '# 第一篇\n<!-- DATE: 2026-12-11 | TAG: 内核, Linux -->\n\n<span data-font-size="24">中文内容和字体</span>\n\n## 仅出现在正文的标题\n\n```js\nconsole.log("search-code-needle");\n```\n\n### 第二个小节\n\n第二段内容\n\n---POST---\n\n# 第二篇\n<!-- DATE: 2026-12-10 | TAG: 网络 -->\n\n网络内容';
    fs.writeFileSync(path.join(fixtureRoot, 'blogs/default.md'), original);
    fs.writeFileSync(path.join(fixtureRoot, 'blogs/counter.txt'), '0');
    fs.writeFileSync(path.join(fixtureRoot, 'comments/1.json'), JSON.stringify({ items: [{ id: 'existing-comment', name: 'reader', text: 'belongs-to-second-post', status: 'approved', ts: Math.floor(Date.now()/1000), parent: null }] }));
    const port = await new Promise(resolve => { const temp = net.createServer(); temp.listen(0, '127.0.0.1', () => { const port = temp.address().port; temp.close(() => resolve(port)); }); });
    const base = `http://127.0.0.1:${port}`;
    server = spawn(php, [...phpArgs, '-d', 'display_errors=0', '-S', '127.0.0.1:' + port, '-t', fixtureRoot, path.join(root, 'tools/dev-router.php')], { cwd: fixtureRoot, stdio: ['ignore', 'pipe', 'pipe'] });
    server.stderr.on('data', chunk => { serverLog = (serverLog + chunk.toString()).slice(-5000); });
    server.on('error', error => { serverLog += error.message; });
    async function call(action, fields = {}, options = {}) {
        const isGet = options.method === 'GET';
        const params = new URLSearchParams({ action, ...fields });
        const response = await fetch(base + '/api.php' + (isGet ? '?' + params : ''), isGet ? { headers: options.headers } : { method: options.method || 'POST', body: params, headers: options.headers });
        const text = await response.text();
        let data; try { data = JSON.parse(text); } catch { data = text; }
        return { status: response.status, data, headers: response.headers };
    }
    let ready = false;
    for (let i = 0; i < 50; i++) { try { const r = await call('list', {}, { method: 'GET' }); if (r.status === 200) { ready = true; break; } } catch {} await delay(100); }
    assert.ok(ready, 'PHP server unavailable: ' + serverLog);
    const login = await call('login', { password }); assert.equal(login.status, 200); const sid = login.data.sid; assert.match(sid, /^[a-f0-9]{64}$/);
    assert.equal((await call('all', { sid: 'invalid' })).status, 403);
    for (const action of ['all', 'add', 'edit', 'delete', 'restore', 'trash-purge', 'page-save', 'page-delete', 'pages-admin', 'comments-admin', 'upload']) {
        assert.equal((await call(action, { id: 0, slug: 'unauthorized', content: '# injected', html: '<script>alert(1)</script>' })).status, 403, action + ' without session');
    }
    assert.equal(fs.readFileSync(path.join(fixtureRoot, 'blogs/default.md'), 'utf8'), original);

    assert.equal((await call('add', {}, { method: 'GET' })).status, 405);
    assert.equal((await call('edit', { sid, id: 0, content: 'x' }, { headers: { Origin: 'https://attacker.invalid', 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await call('edit', { sid, id: 0, content: 'x' }, { headers: { Origin: 'null' } })).status, 403);
    assert.equal((await call('all', { sid }, { headers: { Origin: base, 'Sec-Fetch-Site': 'same-origin' } })).status, 200);
    const listing = await call('list', {}, { method: 'GET' });
    assert.ok(!listing.data.items[0].summary.includes('<span') && !listing.data.items[0].summary.includes('data-font-size'));
    for (const query of ['中文内容', '正文的标题', 'search-code-needle', 'Linux']) {
        const result = await call('search', { q: query }, { method: 'GET' }); assert.equal(result.status, 200); assert.equal(result.data.total, 1, query);
    }
    assert.equal((await call('search', { q: '中文内容 不存在' }, { method: 'GET' })).data.total, 0);
    assert.equal((await call('search', { q: 'a'.repeat(81) }, { method: 'GET' })).status, 400);
    assert.equal((await call('post', { id: '0x10' }, { method: 'GET' })).status, 404);
    assert.equal((await call('add', { sid, content: '# bad\n---POST---\n# injected' })).status, 400);
    assert.equal((await call('add', { sid, content: 'x'.repeat(1024*1024 + 1) })).status, 400);
    // MIME, extension and dimensions are checked on a real PHP upload request.
    async function upload(name, content, type) {
        const data = new FormData(); data.set('action', 'upload'); data.set('sid', sid); data.set('image', new Blob([content], { type }), name);
        const response = await fetch(base + '/api.php', { method: 'POST', body: data }); return { status: response.status, data: await response.json() };
    }
    assert.equal((await upload('shell.php', '<?php echo 1;', 'application/x-php')).status, 400);
    assert.equal((await upload('fake.png', '<?php echo 1;', 'image/png')).status, 400);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==', 'base64');
    const image = await upload('image.jpg', png, 'image/png'); assert.equal(image.status, 200); assert.match(image.data.url, /\.png$/);
    assert.equal((await fetch(base + '/blogs/default.md')).status, 403);
    assert.equal((await fetch(base + '/config.php')).status, 403);
    assert.equal((await fetch(base + '/lib/pages.php')).status, 403);
    assert.equal((await fetch(base + '/.git/config')).status, 403);
    const invalidPage = await call('page-save', { sid, slug: '../escape', title: 'bad', html: 'x' }); assert.equal(invalidPage.status, 400);
    const draft = await call('page-save', { sid, slug: 'sandbox-demo', title: '独立页面测试', mode: 'html', html: '<h1 id="result">inline script pending</h1><script>document.querySelector("h1").textContent="inline-script-ran";try{parent.sessionStorage.getItem("sfmb_sid");document.body.dataset.parent="exposed"}catch(e){document.body.dataset.parent="blocked"}fetch("/api.php?action=peek").then(()=>document.body.dataset.network="allowed").catch(()=>document.body.dataset.network="blocked");</script>', published: '0' });
    assert.equal(draft.status, 200); const revision = draft.data.page.revision;
    assert.equal((await call('pages', {}, { method: 'GET' })).data.items.length, 0);
    assert.equal((await call('page-html', { slug: 'sandbox-demo' }, { method: 'GET' })).status, 404);
    const full = (await call('pages-admin', { sid, slug: 'sandbox-demo' })).data.page;
    assert.equal((await call('page-save', { sid, slug: 'sandbox-demo', title: 'overwrite', html: 'x' })).status, 409);
    const publish = await call('page-save', { sid, slug: full.slug, revision, title: full.title, mode: full.mode, html: full.html, published: '1' }); assert.equal(publish.status, 200);
    assert.equal((await call('page-save', { sid, slug: full.slug, revision, title: 'stale', html: 'x' })).status, 409);
    assert.equal((await call('pages', {}, { method: 'GET' })).data.items.length, 1);
    const publicHTML = await call('page-html', { slug: full.slug }, { method: 'GET' }); assert.equal(publicHTML.status, 200); assert.match(publicHTML.headers.get('content-security-policy'), /sandbox allow-scripts/); assert.match(publicHTML.headers.get('content-security-policy'), /connect-src 'none'/);
    assert.equal(publicHTML.headers.get('x-frame-options'), 'SAMEORIGIN');
    const options = { headless: true }; const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'; if (fs.existsSync(chrome)) options.executablePath = chrome;
    browser = await chromium.launch(options); const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(token => { try { sessionStorage.setItem('sfmb_sid', token); } catch (_) {} }, sid);
    const page = await context.newPage(); const errors = []; page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(base + '/page.html?slug=sandbox-demo');
    await page.waitForSelector('#standalone-frame'); const frame = page.frameLocator('#standalone-frame');
    await frame.locator('#result').waitFor(); assert.equal(await frame.locator('#result').innerText(), 'inline-script-ran');
    assert.equal(await frame.locator('body').getAttribute('data-parent'), 'blocked');
    await page.waitForTimeout(100); assert.equal(await frame.locator('body').getAttribute('data-network'), 'blocked');
    await page.goto(base + '/api.php?action=page-html&slug=sandbox-demo'); await page.waitForSelector('#result');
    assert.equal(await page.locator('body').getAttribute('data-parent'), 'blocked');
    await page.goto(base + '/index.html'); await page.waitForFunction(() => document.documentElement.classList.contains('page-ready'));
    await page.locator('[data-open-search]').click(); await page.locator('#site-search').fill('中文内容');
    await page.waitForSelector('.search-result'); assert.equal(await page.locator('.search-result strong').innerText(), '第一篇');
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.search-dialog').isVisible(), false);
    await page.goto(base + '/archive.html?tag=' + encodeURIComponent('网络')); await page.waitForFunction(() => document.documentElement.classList.contains('page-ready'));
    assert.equal(await page.locator('.timeline-item').count(), 1); assert.match(await page.locator('.timeline-item').innerText(), /第二篇/);
    await page.goto(base + '/post.html?id=0'); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(350);
    await page.waitForSelector('.mobile-toc'); assert.equal(await page.locator('.mobile-toc').isVisible(), true);
    await page.goto(base + '/pages-admin.html'); await page.waitForSelector('.tiptap');
    await page.locator('.page-settings summary').click();
    await page.locator('#page-name').fill('可视化独立页面'); await page.locator('#page-slug').fill('visual-page'); await page.locator('.tiptap').click(); await page.keyboard.type('直接输入页面正文');
    await page.locator('#page-preview-toggle').click(); await page.frameLocator('#page-admin-preview').locator('main').waitFor();
    assert.match(await page.frameLocator('#page-admin-preview').locator('main').innerText(), /直接输入页面正文/);
    await page.locator('.tiptap').click(); await page.keyboard.press('End'); await page.keyboard.type('实时更新');
    await page.waitForTimeout(700); assert.match(await page.frameLocator('#page-admin-preview').locator('main').innerText(), /实时更新/);
    await page.locator('#page-save').click();
    await page.waitForFunction(() => document.querySelector('#page-status').textContent.includes('服务端草稿'));
    assert.equal((await call('page', { slug: 'visual-page' }, { method: 'GET' })).status, 404);
    await page.locator('#page-published').check(); await page.locator('#page-save').click(); await page.waitForFunction(() => document.querySelector('#page-status').textContent === '页面已发布');
    const docPage = (await call('pages-admin', { sid, slug: 'visual-page' })).data.page; assert.match(docPage.html, /直接输入页面正文/);
    assert.equal((await call('page-delete', { sid, slug: 'visual-page', revision: 'stale' })).status, 409);
    assert.equal((await call('page-delete', { sid, slug: 'visual-page', revision: docPage.revision })).status, 200);
    await page.goto(base + '/pages.html'); await page.waitForSelector('.page-card'); assert.equal(await page.locator('.page-card').count(), 1);
    assert.deepEqual(errors, []);
    await browser.close(); browser = null;
    // Deleting the first article never renumbers the second or reassigns its comments.
    assert.equal((await call('delete', { sid, id: 0 })).status, 200);
    assert.equal((await call('search', { q: '中文内容' }, { method: 'GET' })).data.total, 0);
    assert.equal((await call('trash-purge', { sid, id: 0 })).status, 200);
    assert.equal((await call('post', { id: 0 }, { method: 'GET' })).status, 404);
    assert.equal((await call('post', { id: 1 }, { method: 'GET' })).data.post.title, '第二篇');
    assert.equal((await call('comments', { id: 1 }, { method: 'GET' })).data.items[0].text, 'belongs-to-second-post');
    const third = await call('add', { sid, content: '# 第三篇\n<!-- DATE: 2026-12-11 | TAG: 测试 -->\n\nnew article' }); assert.equal(third.status, 200); assert.ok(third.data.id > 1);
    assert.equal((await call('delete', { sid, id: third.data.id })).status, 200);
    assert.equal((await call('trash-purge', { sid })).status, 200);
    assert.equal((await call('post', { id: 1 }, { method: 'GET' })).data.post.title, '第二篇');
    for (let i = 0; i < 8; i++) assert.equal((await call('login', { password: 'wrong' })).status, 403);
    const throttled = await call('login', { password: 'wrong' }); assert.equal(throttled.status, 429); assert.ok(Number(throttled.headers.get('retry-after')) > 0);
    await call('logout', { sid }); assert.equal((await call('all', { sid })).status, 403);
    console.log('PASS: real PHP authentication, method/origin boundaries, reserved separators, size/MIME validation, Chinese/code/heading search, private storage, draft visibility, slug traversal, version conflicts, sandboxed inline JavaScript and blocked parent/network access, real search/filter/mobile TOC/page editor, stable purge/comment pairing, login throttling and logout.');
    console.log('Isolated test fixture: ' + fixtureRoot);
})().catch(error => { console.error(error); console.error(serverLog); process.exitCode = 1; }).finally(async () => { if (browser) await browser.close(); if (server) server.kill(); });
