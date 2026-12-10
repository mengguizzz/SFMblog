(function () {
    'use strict';
    var root = document.documentElement;
    root.classList.add('page-loading');
    var finished = false;
    var started = Date.now();
    var timeout = setTimeout(function () { finish(true); }, 8000);
    function finish(immediate) {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        setTimeout(function () {
            root.classList.remove('page-loading');
            root.classList.add('page-ready');
            var loader = document.getElementById('site-loader');
            if (loader) {
                loader.setAttribute('aria-hidden', 'true');
                setTimeout(function () { loader.remove(); }, 250);
            }
            var main = document.getElementById('main');
            if (main) main.removeAttribute('aria-busy');
        }, immediate ? 0 : Math.max(0, 180 - (Date.now() - started)));
    }
    window.sfmbLoadingDone = finish;
    document.addEventListener('DOMContentLoaded', function () {
        var skip = document.getElementById('loader-skip');
        if (skip) skip.addEventListener('click', function () { finish(true); });
        var main = document.getElementById('main');
        if (main && !finished) main.setAttribute('aria-busy', 'true');
    });
    window.addEventListener('pageshow', function (event) { if (event.persisted) finish(true); });
})();
