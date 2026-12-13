// deploy-boot.js — shared boot for deployed Ampleforth documents.
//
// Each deployed page is lean:
//   <body data-ampleforth-doc="Name">
//     <div id="ampleforth-ssr"> ...crawlable static prose... </div>
//     <script src="deploy-boot.js"></script>
//
// This script reads the document name, removes the static fallback once the
// live UI mounts, and boots the document viewer on Eurasia
// (EURASIA_WEB_PUBLISHING_DESIGN_2026-11-23.md, section 2.2): it loads the
// libraries, then runs viewer/base.eus on eurasia_web.wasm through
// eurasia.mjs. The URL is left alone: the viewer reads the name from
// data-ampleforth-doc, or from ?docName= on a page without one
// (eurasia-viewer.html). ?interpret runs without the compiler, and Save Image
// keeps the image in the browser, to be offered at the next load
// (?image=<name> opens one).
//
// Eurasia's files are fetched relative to this script, so a page in a
// subdirectory that loads ../deploy-boot.js finds the runtime beside it.
//
// psoup booted here too, with ?psoup, until psoup was retired (2026-12-12,
// newspeak/PSOUP_RETIREMENT_PLAN_2026-12-11.md); ?psoup and
// data-ampleforth-runtime are now ignored.
(function () {
  var script = document.currentScript;
  var base = new URL('.', script ? script.src : window.location.href);
  var here = new URL(window.location);

  var ssr = document.getElementById('ampleforth-ssr');
  if (ssr) {
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType === 1 && n.id !== 'ampleforth-ssr' && n.id !== 'eurasia-images' && n.tagName !== 'SCRIPT' && n.tagName !== 'LINK') {
            obs.disconnect();
            requestAnimationFrame(function () { if (ssr && ssr.parentNode) ssr.parentNode.removeChild(ssr); });
            return;
          }
        }
      }
    });
    obs.observe(document.body, { childList: true });
  }

  function at(path) { return new URL(path, base).href; }

  // Appends the scripts one after the other, each after the previous has
  // loaded, then calls done.
  function loadScripts(srcs, done) {
    (function next(i) {
      if (i >= srcs.length) { done(); return; }
      var s = document.createElement('script');
      s.src = at(srcs[i]);
      s.async = false;
      s.onload = function () { next(i + 1); };
      s.onerror = function () { fail('cannot load ' + srcs[i]); };
      document.body.appendChild(s);
    })(0);
  }

  function fail(message) {
    console.error('deploy-boot:', message);
    var p = document.createElement('p');
    p.textContent = 'The live document could not start: ' + message;
    document.body.appendChild(p);
  }

  // Eurasia. The libraries are the ones eurasia/web/libs holds; every one must
  // be loaded before the VM, which starts the viewer as soon as it runs.
  var EURASIA_LIBRARIES = [
    'vendor/buffer-6.0.3.bundle.min.js',
    'CodeMirror/lib/codemirror.js',
    'CodeMirror/addon/display/autorefresh.js',
    'jszip.min.js',
    'vendor/isomorphic-git-1.38.4.umd.min.js',
    'vendor/lightning-fs-4.6.2.min.js',
    'vendor/isomorphic-git-1.38.4-http-web.umd.js',
    'vendor/diff_match_patch-2019-07.js',
    'custom-post.js'
  ];

  function bootEurasia() {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = at('CodeMirror/lib/codemirror.css');
    document.head.appendChild(css);
    loadScripts(EURASIA_LIBRARIES, function () {
      window.Buffer = window.buffer.Buffer;
      function bytes(path) {
        return fetch(at(path)).then(function (r) {
          if (!r.ok) throw new Error('cannot fetch ' + path + ': ' + r.status);
          return r.arrayBuffer();
        }).then(function (b) { return new Uint8Array(b); });
      }
      // A method is compiled at its 1000th activation or loop iteration: a
      // page's start-up runs most of its code a few times, and compiling
      // all of that costs more than interpreting it (at 1, a page took up
      // to five times as long to go live). Loop iterations count, so a
      // method called once that loops a lot still compiles mid-loop.
      // ?jit=n compiles at the nth instead; ?interpret never does.
      var jit = here.searchParams.has('interpret') ? 0
        : Number(here.searchParams.get('jit') || 1000);
      // Saved images (eurasia's images.mjs): Save Image keeps the running
      // image in the browser, and the page offers the saved ones, or a fresh
      // start on its own document, the next time it loads; ?image=<name>
      // opens one directly.
      var images = import(at('images.mjs'))
        .then(function (m) { return m.imageStore('eurasia-document-images'); })
        .catch(function (e) { console.warn('deploy-boot: images are not kept:', e.message); return null; });
      var start = images.then(function (store) {
        if (!store) return null;
        if (here.searchParams.has('image')) return store.read(here.searchParams.get('image'));
        return store.list().then(function (saved) {
          return saved.length > 0 ? store.choose(saved, 'Start fresh') : null;
        });
      }).catch(function (e) {
        console.warn('deploy-boot: no saved images:', e.message);
        return null;
      }).then(function (saved) { return saved || bytes('viewer/base.eus'); });
      Promise.all([import(at('eurasia.mjs')), bytes('eurasia_web.wasm'), start, images])
        .then(function (parts) {
          var store = parts[3];
          return parts[0].run(parts[1], parts[2], {
            print: function (line) { console.log(line); },
            jit: jit,
            onSaveImage: store && function (name, image) {
              store.store(name, image).catch(function (e) {
                console.error('deploy-boot: the image was not saved:', e);
                alert('The image ' + name + ' was not saved: ' + e.message);
              });
            }
          });
        })
        .then(function (result) {
          if (result.status === 'exited') console.log('eurasia: exited ' + result.code);
        })
        .catch(function (e) { fail(e.message); });
    });
  }

  bootEurasia();
})();
