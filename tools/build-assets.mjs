import { build, transform } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
const outputs = [];
for (const [entry, outfile] of [
    ['editor/visual-editor.js', 'js/visual-editor.js'],
    ['editor/highlight.js', 'js/highlight.min.js'],
    ['js/blog.js', 'js/blog.min.js'],
    ['js/console.js', 'js/console.min.js'],
    ['js/features.js', 'js/features.min.js'],
    ['js/pages.js', 'js/pages.min.js'],
    ['js/pages-admin.js', 'js/pages-admin.min.js']
]) {
    await build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', target: 'es2020', outfile, legalComments: 'linked' });
    outputs.push(outfile);
}
for (const [entries, outfile] of [
    [['css/style.css', 'css/reading.css', 'css/features.css'], 'css/style.min.css'],
    [['css/editor.css'], 'css/editor.min.css'],
    [['css/highlight.css'], 'css/highlight.min.css']
]) {
    const css = (await Promise.all(entries.map(file => fs.readFile(file, 'utf8')))).join('\n');
    const result = await transform(css, { loader: 'css', minify: true, target: 'es2020', legalComments: 'inline' });
    await fs.writeFile(outfile, result.code);
    outputs.push(outfile);
}
outputs.push('js/vendor/marked.min.js');
const report = [];
for (const file of outputs) {
    const data = await fs.readFile(file);
    const gzip = gzipSync(data, { level: 9 });
    const br = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
    await fs.writeFile(file + '.gz', gzip);
    await fs.writeFile(file + '.br', br);
    report.push({ file, bytes: data.length, gzip: gzip.length, brotli: br.length });
}
await fs.writeFile('docs/asset-sizes.json', JSON.stringify(report, null, 2) + '\n');
const lock = JSON.parse(await fs.readFile('package-lock.json', 'utf8'));
let notices = 'Third-party notices for the bundled visual editor and syntax highlighter\n\n';
for (const [dir, entry] of Object.entries(lock.packages)) {
    if (!dir || entry.dev || entry.optional) continue;
    const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'));
    notices += `\n===== ${pkg.name} ${pkg.version} (${pkg.license || 'see license below'}) =====\n`;
    for (const name of (await fs.readdir(dir)).filter(name => /^licen[cs]e|^copying/i.test(name))) {
        const file = path.join(dir, name);
        if ((await fs.stat(file)).isFile()) notices += await fs.readFile(file, 'utf8') + '\n';
    }
}
await fs.writeFile('editor/THIRD_PARTY_NOTICES.txt', notices);
console.table(report);

// Inline the small fail-safe before stylesheets so a slow main bundle cannot trap the page.
const loading = await transform(await fs.readFile('js/loading.js', 'utf8'), { minify: true, target: 'es2020' });
for (const name of ['index.html', 'post.html', 'archive.html', 'about.html', 'pages.html', 'page.html']) {
    const html = await fs.readFile(name, 'utf8');
    await fs.writeFile(name, html.replace(/<!-- loading-bootstrap:start -->[\s\S]*?<!-- loading-bootstrap:end -->/,
        '<!-- loading-bootstrap:start --><script>' + loading.code.trim() + '</script><!-- loading-bootstrap:end -->'));
}
