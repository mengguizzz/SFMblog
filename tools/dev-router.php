<?php
/** Local PHP preview only; private storage and source directories stay inaccessible. */
$path = rawurldecode((string)(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/'));
if (str_contains($path, "\0") || preg_match('~(?:^|/)(?:\.[^/]*|blogs|comments|lib|tools|tests|editor|node_modules)(?:/|$)~i', $path) || preg_match('~(?:^|/)(?:config(?:\.example)?\.php|package(?:-lock)?\.json)$~i', $path)) {
    http_response_code(403); exit('Forbidden');
}
$root = realpath($_SERVER['DOCUMENT_ROOT']);
$file = realpath($root . ($path === '/' ? '/index.html' : $path));
if (!$file || strncasecmp($file, $root . DIRECTORY_SEPARATOR, strlen($root) + 1) !== 0 || !is_file($file)) { http_response_code(404); exit('Not found'); }
if (strtolower(pathinfo($file, PATHINFO_EXTENSION)) === 'php' && basename($file) !== 'api.php') { http_response_code(403); exit('Forbidden'); }
return false;
