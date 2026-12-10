(() => {
  var btn = document.getElementById('backToTop');
  if (!btn) return;
  var threshold = 420;
  function sync() {
    if (window.scrollY > threshold) btn.classList.add('is-visible');
    else btn.classList.remove('is-visible');
  }
  window.addEventListener('scroll', sync, { passive: true });
  sync();
  btn.addEventListener('click', () => {
    var reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  });
})();

(() => {
  var html = document.documentElement;
  var btn = document.getElementById('themeToggle');
  var iconSun = document.getElementById('iconSun');
  var iconMoon = document.getElementById('iconMoon');
  var KEY = 'aeas-theme';

  function applyTheme(theme) {
    if (theme === 'light') {
      html.classList.remove('dark');
      if (iconSun) iconSun.style.display = '';
      if (iconMoon) iconMoon.style.display = 'none';
    } else {
      html.classList.add('dark');
      if (iconSun) iconSun.style.display = 'none';
      if (iconMoon) iconMoon.style.display = '';
    }
  }

  var stored = localStorage.getItem(KEY);
  if (stored === 'light' || stored === 'dark') {
    applyTheme(stored);
  } else {
    const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
    applyTheme(prefersLight ? 'light' : 'dark');
  }

  if (btn) {
    btn.addEventListener('click', () => {
      var next = html.classList.contains('dark') ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem(KEY, next);
    });
  }
})();

(() => {
  var input = document.getElementById('paperSearch');
  var statsEl = document.getElementById('searchStats');
  var pills = document.querySelectorAll('.pill[data-layer]');
  var layerBlocks = document.querySelectorAll('.layer-block[id]');
  var allItems = document.querySelectorAll('#papers .paper-list li');

  var TOTAL = allItems.length;
  var activeLayer = 'all';
  var query = '';
  var debounceTimer = null;

  function norm(s) { return (s || '').toLowerCase(); }

  function apply() {
    var visible = 0;
    var q = norm(query);
    layerBlocks.forEach((block) => {
      var layerKey = (block.id || '').replace('layer-', '');
      var layerActive = (activeLayer === 'all' || activeLayer === layerKey);
      if (!layerActive) {
        block.classList.add('layer-hidden');
        return;
      }
      block.classList.remove('layer-hidden');
      var items = block.querySelectorAll('.paper-list li');
      var blockMatches = 0;
      items.forEach((li) => {
        var text = norm(li.textContent);
        var match = (q === '' || text.indexOf(q) !== -1);
        if (match) { li.classList.remove('hidden'); blockMatches++; visible++; }
        else { li.classList.add('hidden'); }
      });
      if (q !== '' && activeLayer === 'all') {
        if (blockMatches === 0) block.classList.add('layer-hidden');
        else block.removeAttribute('open');
      }
      if (q !== '' && blockMatches > 0 && activeLayer === 'all') {
        block.setAttribute('open', '');
      }
    });
    if (statsEl) {
      if (q === '' && activeLayer === 'all') {
        statsEl.textContent = `${TOTAL} papers`;
      } else {
        statsEl.textContent = `${visible} / ${TOTAL} papers`;
      }
    }
  }

  if (input) {
    input.addEventListener('input', (e) => {
      query = e.target.value;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(apply, 220);
    });
  }
  pills.forEach((p) => {
    p.addEventListener('click', () => {
      pills.forEach((q) => { q.classList.remove('active'); q.setAttribute('aria-selected', 'false'); });
      p.classList.add('active');
      p.setAttribute('aria-selected', 'true');
      activeLayer = p.dataset.layer || 'all';
      if (activeLayer !== 'all') {
        const target = document.getElementById(`layer-${activeLayer}`);
        if (target) target.setAttribute('open', '');
      }
      apply();
    });
  });

  if (statsEl) statsEl.textContent = `${TOTAL} papers`;
})();

(() => {
  var btn = document.getElementById('copyBibBtn');
  var pre = document.getElementById('bibText');
  if (!btn || !pre) return;
  btn.addEventListener('click', () => {
    var txt = pre.textContent;
    if (!navigator.clipboard) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (_e) {}
      document.body.removeChild(ta);
      flash();
      return;
    }
    navigator.clipboard.writeText(txt).then(flash).catch(() => { flash(); });
  });
  function flash() {
    var orig = btn.textContent;
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove('copied');
    }, 1600);
  }
})();

(() => {
  if (typeof IntersectionObserver === 'undefined') {
    document.querySelectorAll('.reveal').forEach((el) => { el.classList.add('revealed'); });
    return;
  }
  var io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  document.querySelectorAll('.reveal').forEach((el) => { io.observe(el); });
})();

(() => {
  var sel = document.getElementById('paperSort');
  if (!sel) return;
  var lists = document.querySelectorAll('#papers .paper-list');
  lists.forEach((ul) => {
    Array.prototype.slice.call(ul.children).forEach((li, i) => { li.dataset.ord = i; });
  });
  function liTitle(li) { var a = li.querySelector('a'); return a ? a.textContent.toLowerCase() : ''; }
  function liDate(li) {
    var m = li.textContent.match(/\b(\d{2})(\d{2})\.\d{4,5}\b/);
    if (m) return (2000 + +m[1]) * 100 + (+m[2]);
    var y = li.textContent.match(/\b(19|20)\d{2}\b/);
    return y ? (+y[0]) * 100 : 0;
  }
  function cmp(key) {
    return (a, b) => {
      if (key === 'title') return liTitle(a).localeCompare(liTitle(b));
      if (key === 'date-asc') return liDate(a) - liDate(b);
      if (key === 'date-desc') return liDate(b) - liDate(a);
      return (+a.dataset.ord) - (+b.dataset.ord);
    };
  }
  sel.addEventListener('change', function () {
    var c = cmp(this.value);
    lists.forEach((ul) => {
      Array.prototype.slice.call(ul.children).sort(c).forEach((li) => { ul.appendChild(li); });
    });
  });
})();

(() => {
  var btn = document.getElementById('toggleAll');
  if (!btn) return;
  var blocks = document.querySelectorAll('#papers details.layer-block, #papers details.cat-block');
  function anyOpen() { return Array.prototype.some.call(blocks, (d) => d.open); }
  function sync() { btn.textContent = anyOpen() ? 'Collapse all' : 'Expand all'; }
  btn.addEventListener('click', () => {
    var open = !anyOpen();
    blocks.forEach((d) => { d.open = open; });
    sync();
  });
  sync();
})();

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('load', () => { if (!location.hash) window.scrollTo(0, 0); });

var VISITOR_BASELINE = 65;
var VISITOR_PV_FLOOR = 226;

var API_BASE = 'https://embodied-ai-safety-api.zhengx-thu.workers.dev';

(() => {
  var numEl = document.getElementById('visitorNum');
  var itemEl = document.getElementById('visitorStat');
  if (!numEl || !itemEl) return;
  function paint(total) { numEl.textContent = Number(total).toLocaleString('en-US'); itemEl.removeAttribute('hidden'); }

  if (API_BASE) {
    const TKEY = 'aeas-visitor-total';
    const tc = parseInt(localStorage.getItem(TKEY), 10);
    paint(Number.isNaN(tc) ? (VISITOR_BASELINE + VISITOR_PV_FLOOR) : tc);
    fetch(`${API_BASE}/api/views`, { method: 'POST' })
      .then((r) => r.json())
      .then((d) => {
        if (d && typeof d.views !== 'undefined') {
          try { localStorage.setItem(TKEY, String(d.views)); } catch (_e) {}
          paint(d.views);
        }
      })
      .catch(() => {});
    return;
  }

  var CACHE_KEY = 'aeas-visitor-pv';
  function show(pv) { paint(VISITOR_BASELINE + pv); }
  var cached = parseInt(localStorage.getItem(CACHE_KEY), 10);
  show(Number.isNaN(cached) ? VISITOR_PV_FLOOR : cached);
  var cb = `BusuanziCallback_${window.performance ? Math.floor(performance.now() * 1000) : '0'}`;
  var done = false;
  window[cb] = (data) => {
    done = true;
    if (data && typeof data.site_pv !== 'undefined') {
      try { localStorage.setItem(CACHE_KEY, String(data.site_pv)); } catch (_e) {}
      show(data.site_pv);
    }
    cleanup();
  };
  var s = document.createElement('script');
  s.src = `https://busuanzi.ibruce.info/busuanzi?jsonpCallback=${cb}`;
  s.onerror = cleanup;
  function cleanup() {
    if (s?.parentNode) s.parentNode.removeChild(s);
    try { delete window[cb]; } catch (_e) { window[cb] = undefined; }
  }
  setTimeout(() => { if (!done) cleanup(); }, 8000);
  document.body.appendChild(s);
})();

(() => {
  if (!API_BASE) return;
  var CLIENT_ID = (() => {
    var k = 'aeas-client-id', v = localStorage.getItem(k);
    if (!v) {
      v = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : (String(Date.now()) + Math.random().toString(36).slice(2));
      try { localStorage.setItem(k, v); } catch (_e) {}
    }
    return v;
  })();
  var VOTED_KEY = 'aeas-voted';
  var voted = new Set();
  try { JSON.parse(localStorage.getItem(VOTED_KEY) || '[]').forEach((x) => { voted.add(x); }); } catch (_e) {}
  function persist() { try { localStorage.setItem(VOTED_KEY, JSON.stringify(Array.prototype.slice.call(voted))); } catch (_e) {} }
  function slug(t) { return (t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90); }

  var rows = [];
  document.querySelectorAll('#papers .paper-list li').forEach((li) => {
    var a = li.querySelector('a'); if (!a) return;
    var pid = slug(a.textContent); if (!pid) return;
    var wrap = document.createElement('span'); wrap.className = 'paper-main';
    while (li.firstChild) wrap.appendChild(li.firstChild);
    li.appendChild(wrap);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'vote-btn'; btn.dataset.n = '0';
    btn.setAttribute('aria-label', 'Upvote this paper'); btn.title = 'Upvote';
    if (voted.has(pid)) btn.classList.add('voted');
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cast(pid, btn); });
    li.appendChild(btn);
    rows.push({ pid: pid, btn: btn });
  });
  if (!rows.length) return;
  document.body.classList.add('voting-on');

  fetch(`${API_BASE}/api/votes`)
    .then((r) => r.json())
    .then((d) => {
      var counts = (d?.counts) || {};
      rows.forEach((row) => { row.btn.dataset.n = String(counts[row.pid] || 0); });
    })
    .catch(() => {});

  function cast(pid, btn) {
    btn.disabled = true;
    fetch(`${API_BASE}/api/vote`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ paperId: pid, clientId: CLIENT_ID })
    })
      .then((r) => r.json())
      .then((d) => {
        if (d && typeof d.count !== 'undefined') {
          btn.dataset.n = String(d.count);
          if (d.voted) { btn.classList.add('voted'); voted.add(pid); }
          else { btn.classList.remove('voted'); voted.delete(pid); }
          persist();
        }
      })
      .catch(() => {})
      .then(() => { btn.disabled = false; });
  }
})();
