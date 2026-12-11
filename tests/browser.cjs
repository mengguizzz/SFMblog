const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const screenshotDir = path.join(root, 'test-results');
const originalBody = '## 原来的标题\n\n旧文 **加粗** 与 [链接](https://example.com)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```javascript\nconst value = 42;\n```';
const fixture = body => ({ id: 0, title: '测试旧文', date: '2026-12-11', dateISO: '2026-12-11', tags: ['技术'], body, summary: '可视化编辑、代码与字号测试', minutes: 1, deleted: false });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = http.createServer((req, res) => {
    const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    try {
        const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(file)];
        if (type) res.setHeader('Content-Type', type + (type.startsWith('text/') ? '; charset=utf-8' : ''));
        res.end(fs.readFileSync(file));
    } catch { res.writeHead(404); res.end(); }
});

(async () => {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const options = { headless: true };
    const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    if (fs.existsSync(chrome)) options.executablePath = chrome;
    const browser = await chromium.launch(options);
    try {
        const context = await browser.newContext({ timezoneId: 'Asia/Shanghai', viewport: { width: 1440, height: 1000 } });
        await context.addInitScript(() => sessionStorage.setItem('sfmb_sid', 'test-session'));
        let savedBody = originalBody;
        let submissions = [];
        let uploadFail = false;
        let failPublic = false;
        let listDelay = 0;
        let postDelay = 0;
        let counts = {};
        await context.route('**/*', async route => {
            const req = route.request(), url = new URL(req.url());
            if (url.origin !== base) return route.abort();
            if (url.pathname !== '/api.php') return route.continue();
            let fields = url.searchParams;
            if (req.method() === 'POST') {
                fields = await new Request(base, { method: 'POST', headers: { 'content-type': req.headers()['content-type'] }, body: req.postDataBuffer() }).formData();
            }
            const action = fields.get('action');
            counts[action] = (counts[action] || 0) + 1;
            if (failPublic && ['list', 'post'].includes(action)) return route.abort();
            if (action === 'all') return route.fulfill({ json: { success: true, items: [fixture(originalBody)] } });
            if (action === 'list') {
                await wait(listDelay);
                return route.fulfill({ json: { success: true, items: [fixture(savedBody)] } });
            }
            if (action === 'post') {
                await wait(postDelay);
                return route.fulfill({ json: { success: true, post: fixture(savedBody) } });
            }
            if (['add', 'edit'].includes(action)) {
                const content = fields.get('content');
                submissions.push({ action, content });
                savedBody = content.replace(/\r\n/g, '\n').split('\n\n').slice(1).join('\n\n');
                return route.fulfill({ json: { success: true, id: 0 } });
            }
            if (action === 'upload') return route.fulfill({ status: uploadFail ? 500 : 200, json: uploadFail ? { error: '测试上传失败' } : { url: './src/webpic-head.png' } });
            return route.fulfill({ json: { success: true, items: [], comments: [], total: 0, count: 1 } });
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => dialog.type() === 'beforeunload' ? dialog.accept() : dialog.dismiss());
        await page.goto(base + '/console.html');
        await page.waitForFunction(() => !!document.querySelector('#post-date').value);
        const doc = page.locator('.tiptap');
        await page.locator('#post-title').fill('第一篇可视化博客');
        await doc.click();
        await page.keyboard.type('直接写中文，不需要标记。');
        await page.keyboard.press('Control+a');
        const beforeHover = await doc.innerHTML();
        const draftsBefore = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
        await page.locator('#font-size-toggle').click();
        await page.locator('[data-size="24"]').hover();
        assert.equal(await doc.locator('.font-size-preview').evaluate(el => getComputedStyle(el).fontSize), '24px');
        await page.locator('#font-size-toggle').hover();
        assert.equal(await doc.innerHTML(), beforeHover);
        assert.equal(await page.evaluate(() => JSON.stringify(Object.entries(localStorage))), draftsBefore);
        await page.locator('[data-size="24"]').click();
        const committedSize = await doc.innerHTML();
        await page.locator('#font-size-toggle').click();
        await page.locator('[data-size="48"]').hover();
        assert.equal(await doc.locator('.font-size-preview').evaluate(el => getComputedStyle(el).fontSize), '48px');
        await page.locator('[data-size="48"]').focus();
        await page.keyboard.press('Escape');
        assert.equal(await doc.innerHTML(), committedSize);
        assert.equal(await page.locator('#font-size-options').isVisible(), false);
        await page.locator('[data-md="bold"]').click();
        assert.equal(await doc.locator('strong [data-font-size="24"]').innerText(), '直接写中文，不需要标记。');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        await page.locator('#font-size-toggle').click();
        await page.locator('[data-size=""]').click();
        await page.locator('#block-style-toggle').click();
        await page.locator('[data-block-preview="2"]').hover();
        assert.equal(await doc.locator('.format-preview').evaluate(el => getComputedStyle(el).fontSize), '26px');
        await page.locator('[data-block-preview="2"]').click();
        await page.keyboard.type('这是二级标题');
        assert.equal(await doc.locator('h2').innerText(), '这是二级标题');
        await page.keyboard.press('Enter');
        await page.locator('#block-style-toggle').click();
        await page.locator('[data-block-preview="paragraph"]').click();
        await page.locator('[data-md="table"]').click();
        await doc.locator('td').first().click();
        await page.locator('[data-table="addRowAfter"]').click();
        assert.equal(await doc.locator('tr').count(), 4);
        await page.keyboard.type('表格内容');
        await page.keyboard.press('Control+End');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await page.locator('[data-md="codeblock"]').click();
        await page.locator('#code-language').selectOption('javascript');
        await page.keyboard.type('const answer = 42;');
        assert.equal(await doc.locator('pre .hljs-keyword').innerText(), 'const');
        await page.locator('#code-language').selectOption('python');
        await doc.locator('pre').click();
        await page.keyboard.press('Home');
        await page.keyboard.press('Shift+End');
        await page.keyboard.type('def greet():');
        assert.equal(await doc.locator('pre .hljs-keyword').innerText(), 'def');
        await page.waitForFunction(() => document.querySelector('#stat-state').textContent.includes('草稿已存本机'));
        await page.reload();
        await page.waitForSelector('.tiptap pre code.language-python');
        assert.equal(await doc.locator('strong [data-font-size="24"]').innerText(), '直接写中文，不需要标记。');
        assert.equal(await doc.locator('pre .hljs-keyword').innerText(), 'def');
        await page.locator('#btn-preview').click();
        assert.equal(await page.locator('#markdown-preview span[data-font-size="24"]').evaluate(el => getComputedStyle(el).fontSize), '24px');
        assert.equal(await page.locator('#markdown-preview pre .hljs-keyword').innerText(), 'def');
        fs.mkdirSync(screenshotDir, { recursive: true });
        await page.screenshot({ path: path.join(screenshotDir, 'editor-desktop.png'), fullPage: true });
        await page.locator('#btn-publish').click();
        await page.waitForURL(base + '/index.html');
        assert.equal(submissions[0].action, 'add');
        assert.match(submissions[0].content, /data-font-size="24"/);
        assert.match(submissions[0].content, /```python/);
        await page.goto(base + '/post.html?id=0');
        await page.waitForFunction(() => document.documentElement.classList.contains('page-ready'));
        assert.equal(await page.locator('#post-content span[data-font-size="24"]').evaluate(el => getComputedStyle(el).fontSize), '24px');
        assert.equal(await page.locator('#post-content .code-lang').textContent(), 'python');
        assert.ok(await page.locator('#post-content pre').evaluate(el => parseFloat(getComputedStyle(el).paddingTop) >= 46));
        assert.equal(await page.locator('#post-content pre .hljs-keyword').innerText(), 'def');
        // Dangerous arbitrary styles must still be stripped; only fixed font-size tokens survive.
        const clean = await page.evaluate(() => renderMarkdown('<span data-font-size="999" style="position:fixed" onclick="alert(1)">bad</span><span data-font-size="24">ok</span><script>alert(1)</script>'));
        assert.ok(!clean.includes('onclick') && !clean.includes('style=') && !clean.includes('999') && !clean.includes('<script'));
        assert.ok(clean.includes('data-font-size="24"'));
        await page.goto(base + '/console.html?edit_id=0');
        await page.waitForFunction(() => document.querySelector('#post-title').value === '测试旧文');
        await page.locator('#post-tag').fill('只改标签');
        await page.locator('#btn-publish').click();
        await page.waitForURL(base + '/post.html?id=0');
        assert.ok(submissions.at(-1).content.replace(/\r\n/g, '\n').includes(originalBody));
        await page.goto(base + '/console.html');
        await page.waitForSelector('.tiptap');
        uploadFail = true;
        await page.locator('#file-input').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from('image') });
        await page.waitForFunction(() => document.querySelector('#toasts').textContent.includes('测试上传失败'));
        assert.equal(await doc.locator('img').count(), 0);
        assert.equal(await page.locator('#btn-publish').isDisabled(), false);
        uploadFail = false;
        await page.locator('#file-input').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from('image') });
        await page.waitForSelector('.tiptap img');
        await page.setViewportSize({ width: 390, height: 844 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.locator('#btn-preview').click();
        assert.equal(await page.locator('.pane-preview').isVisible(), true);
        await page.screenshot({ path: path.join(screenshotDir, 'editor-mobile.png'), fullPage: true });
        // Slow navigation metadata must not block reading the article.
        listDelay = 1700; postDelay = 250; counts = {};
        await page.goto(base + '/post.html?id=0');
        await page.waitForFunction(() => document.documentElement.classList.contains('page-ready'));
        assert.equal(await page.locator('#post-title').innerText(), '测试旧文');
        assert.equal(counts.list, 1);
        assert.equal(counts.post, 1);
        // Loading state while the primary request is pending, plus escape hatch.
        listDelay = 1200; postDelay = 0;
        await page.goto(base + '/index.html');
        assert.ok(await page.locator('html').evaluate(el => el.classList.contains('page-loading')));
        await page.locator('#loader-skip').click();
        await page.waitForFunction(() => !document.documentElement.classList.contains('page-loading'));
        await page.waitForSelector('#latest-posts-container .post-card');
        // Network errors release the loader and display an actionable message.
        failPublic = true;
        await page.goto(base + '/post.html?id=0');
        await page.waitForFunction(() => document.documentElement.classList.contains('page-ready'));
        assert.match(await page.locator('#post-content').innerText(), /刷新重试/);
        failPublic = false;
        await page.route('**/js/blog.min.js*', route => route.abort());
        await page.goto(base + '/index.html');
        await page.waitForFunction(() => !document.documentElement.classList.contains('page-loading'), { timeout: 10000 });
        await page.unroute('**/js/blog.min.js*');
        assert.deepEqual(errors, []);
        await context.close();
        const noJS = await browser.newContext({ javaScriptEnabled: false });
        const staticPage = await noJS.newPage();
        await staticPage.goto(base + '/index.html');
        assert.equal(await staticPage.locator('#site-loader').isVisible(), false);
        assert.equal(await staticPage.locator('h1').isVisible(), true);
        await noJS.close();
        assert.equal(await page.locator('.nav-links a[href="pages.html"]').count(), 0);
        console.log('PASS: document styles and font-size round trip, code languages and live highlighting, draft recovery, public rendering and sanitizer, table rows, legacy metadata preservation, image upload success/failure, mobile overflow, slow loading and skip, network error, script failure fallback, no-JS readability, no browser exceptions.');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());


