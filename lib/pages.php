<?php
/** Administrator-authored standalone HTML, always delivered inside a sandbox. */
function page_slug(string $slug): bool
{
    return preg_match('/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/D', $slug) === 1;
}
function page_read(string $dir, string $slug): ?array
{
    if (!page_slug($slug)) return null;
    $file = $dir . '/' . $slug . '.json';
    if (!is_file($file)) return null;
    $page = json_decode((string)file_get_contents($file), true);
    return is_array($page) ? $page : null;
}
function page_meta(array $page): array
{
    return array_intersect_key($page, array_flip(['slug', 'title', 'mode', 'published', 'created', 'updated', 'revision']));
}
function page_items(string $dir, bool $admin): array
{
    $items = [];
    foreach (glob($dir . '/*.json') ?: [] as $file) {
        $page = page_read($dir, basename($file, '.json'));
        if ($page && ($admin || !empty($page['published']))) $items[] = page_meta($page);
    }
    usort($items, static fn($a, $b) => strcmp($b['updated'], $a['updated']));
    return $items;
}
function page_public(string $action, string $dir): void
{
    if ($action === 'pages') respond(['success' => true, 'items' => page_items($dir, false)]);
    $page = page_read($dir, (string)($_GET['slug'] ?? ''));
    if (!$page || empty($page['published'])) respond(['error' => 'Page not found.'], 404);
    if ($action === 'page') respond(['success' => true, 'page' => page_meta($page)]);
    // This response remains opaque-origin even if opened directly, outside our iframe.
    header('Content-Type: text/html; charset=UTF-8');
    header('X-Frame-Options: SAMEORIGIN');
    header("Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'");
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()');
    echo $page['html'];
    exit;
}
function page_admin(string $action, string $dir): void
{
    if ($action === 'pages-admin') {
        $slug = (string)($_POST['slug'] ?? '');
        if ($slug === '') respond(['success' => true, 'items' => page_items($dir, true)]);
        $page = page_read($dir, $slug);
        if (!$page) respond(['error' => 'Page not found.'], 404);
        respond(['success' => true, 'page' => $page]);
    }
    $slug = (string)($_POST['slug'] ?? '');
    if (!page_slug($slug)) respond(['error' => 'Slug must contain 1–64 lowercase letters, digits or internal hyphens.'], 400);
    if (!is_dir($dir) && !mkdir($dir, 0700, true)) respond(['error' => 'Cannot create page storage.'], 500);
    $lock = fopen($dir . '/.write.lock', 'c+');
    if (!$lock || !flock($lock, LOCK_EX)) respond(['error' => 'Cannot lock page storage.'], 503);
    register_shutdown_function(static function () use ($lock): void { flock($lock, LOCK_UN); fclose($lock); });
    $old = page_read($dir, $slug);
    if ($action === 'page-delete' && $old && !hash_equals($old['revision'] ?? $old['updated'], (string)($_POST['revision'] ?? ''))) respond(['error' => 'Page changed. Reload before deleting.'], 409);
    if ($action === 'page-delete') {
        if (!$old) respond(['error' => 'Page not found.'], 404);
        // Keep the previous version privately for recovery, never directly web-accessible.
        snapshot($dir . '/' . $slug . '.json', $dir . '/.backup');
        if (!unlink($dir . '/' . $slug . '.json')) respond(['error' => 'Could not delete page.'], 500);
        respond(['success' => true]);
    }
    $revision = (string)($_POST['revision'] ?? '');
    if ($old && ($revision === '' || !hash_equals($old['revision'] ?? $old['updated'], $revision))) {
        respond(['error' => 'This page changed or the slug is already in use. Reload before saving.'], 409);
    }
    if (!$old && $revision !== '') respond(['error' => 'This page was deleted. Reload before saving.'], 409);
    $title = trim((string)($_POST['title'] ?? ''));
    $html = (string)($_POST['html'] ?? '');
    $mode = (string)($_POST['mode'] ?? 'document');
    if ($title === '' || !mb_check_encoding($title, 'UTF-8') || mb_strlen($title) > 160 || trim($html) === '' || strlen($html) > 256 * 1024 || !mb_check_encoding($html, 'UTF-8') || !in_array($mode, ['document', 'html'], true)) {
        respond(['error' => 'Provide a title (max 160 characters) and UTF-8 content (max 256 KB).'], 400);
    }
    // Opaque version tokens avoid same-second overwrite conflicts.
    $page = ['slug' => $slug, 'title' => $title, 'mode' => $mode, 'published' => ($_POST['published'] ?? '') === '1', 'created' => $old['created'] ?? gmdate('c'), 'updated' => gmdate('c'), 'revision' => bin2hex(random_bytes(16)), 'html' => $html];
    snapshot($dir . '/' . $slug . '.json', $dir . '/.backup');
    if (!atomic_write($dir . '/' . $slug . '.json', json_encode($page, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES))) respond(['error' => 'Could not save page.'], 500);
    respond(['success' => true, 'page' => page_meta($page)]);
}
