(() => {
  var charts = document.querySelectorAll('.viz-chart');
  function cv(n, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || fb; }

  var LAYER_ORDER = ['Perception', 'Cognition', 'Planning', 'Action and Interaction', 'Agentic', 'Other Related Works'];
  var LAYER_ID = { 'Perception': 'perception', 'Cognition': 'cognition', 'Planning': 'planning', 'Action and Interaction': 'action', 'Agentic': 'agentic', 'Other Related Works': 'orw' };
  var DISP2FULL = { 'Action': 'Action and Interaction', 'Other': 'Other Related Works' };
  var DISP = { 'Perception': 1, 'Cognition': 1, 'Planning': 1, 'Action': 1, 'Agentic': 1, 'Other': 1 };

  var PRE = ['preprint', 'rxiv', 'authorea', 'ssrn', 'working paper', 'technical report'];
  var JRNL = ['Journal', 'Transactions', ' Letters', 'RA-L', 'IoT-J', 'TIFS', 'TMM', 'TPAMI', 'TIP', 'TKDE', 'TNNLS', 'Access', 'Artificial Intelligence (', 'Pattern Recognition', 'Neurocomputing', 'PNAS', '(AIJ)', 'Sensors', 'Aerospace', 'Microwave', 'Global Position', 'Magazine', 'Computing Surveys', 'Machine Learning (', 'Remote Sensing', 'GPS Solutions', 'IEEE Network', 'Nature', 'Autonomous Robots', 'Digital Communications', 'Cyborg', 'Foundations and Trends', 'Science', 'Computers', 'Review'];
  var CONF = ['CVPR', 'ICLR', 'NeurIPS', 'ICML', 'AAAI', 'IJCAI', 'ICCV', 'ECCV', 'IROS', 'ICRA', 'CoRL', 'RSS', 'Robotics', 'MM', 'ACL', 'EMNLP', 'NAACL', 'ICASSP', 'CCS', 'S&P', 'USENIX', 'NDSS', 'EuroS&P', 'Conference', 'Workshop', 'Symposium', 'Proc', 'WACV', 'VehicleSec', 'CyberSA', 'Decision', 'SenSys', 'MobiCom', 'SIGCOMM', 'INFOCOM', 'KDD', 'WWW', 'SIGGRAPH', 'CHI', 'UAI', 'AISTATS', 'COLM', 'BMVC', 'ACCV', 'ITSC', 'ACSAC', 'IV', 'DSN', 'WiSec', 'TrustCom', 'NAVITEC', 'ICTAI', 'AIHCIR', 'SPW', 'HotMobile', 'ML4CS', 'WOOT', 'ICCA', 'HPCC', 'ESORICS', 'SECON', 'WF-IoT', 'GNSS', 'DEF CON', 'ISSRE', 'AAMAS', 'ACC', 'ICSE', 'Big Data', 'Disruptive Technologies', 'SPIE', 'ION', 'DEFCON'];
  function has(v, arr) { return arr.some((part) => v.includes(part)); }
  function vtype(v) {
    v = (v || '').trim(); if (!v) return 'Unknown';
    if (v.indexOf('arXiv') === 0 || v.indexOf('http') === 0 || has(v.toLowerCase(), PRE)) return 'Preprint';
    if (has(v, JRNL)) return 'Journal';
    if (has(v, CONF)) return 'Conference';
    return 'Unknown';
  }
  var TCOL = { 'Conference': '#3B82F6', 'Preprint': '#A78BFA', 'Journal': '#2DD4BF', 'Unknown': '#64748B' };

  function colors() {
    return {
      text: cv('--text', '#E8EAF2'), muted: cv('--text-muted', '#98A0B5'),
      border: cv('--border', '#424246'), card: cv('--bg-card', '#212529'), accent: cv('--accent', '#3B82F6'),
      L: { 'Perception': cv('--c-perception', '#60A5FA'), 'Cognition': cv('--c-cognition', '#A78BFA'), 'Planning': cv('--c-planning', '#F59E0B'), 'Action and Interaction': cv('--c-action', '#2DD4BF'), 'Agentic': cv('--c-agentic', '#F472B6'), 'Other Related Works': '#64748B' }
    };
  }
  function gotoPapers() { var el = document.getElementById('papers'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }
  function filterLayer(name) { var p = document.querySelector(`.pill[data-layer="${LAYER_ID[name]}"]`); if (p) { p.click(); gotoPapers(); } }
  function filterText(t) { var s = document.getElementById('paperSearch'); if (s) { s.value = t; s.dispatchEvent(new Event('input', { bubbles: true })); gotoPapers(); } }
  function axis(c, extra) {
    var base = { axisLine: { lineStyle: { color: c.border } }, axisLabel: { color: c.muted }, splitLine: { lineStyle: { color: 'rgba(127,127,127,0.12)' } } };
    for (var k in extra) base[k] = extra[k];
    return base;
  }

  function options(data) {
    var c = colors();
    var result = {};

    var yc = {}; data.forEach((p) => { var y = parseInt(p.year, 10); if (y >= 2017) yc[y] = (yc[y] || 0) + 1; });
    var ys = Object.keys(yc).sort();
    result['vz-year'] = {
      grid: { left: 44, right: 20, top: 18, bottom: 28 }, tooltip: { trigger: 'axis' },
      xAxis: axis(c, { type: 'category', data: ys, boundaryGap: false }), yAxis: axis(c, { type: 'value' }),
      series: [{ type: 'line', smooth: true, symbol: 'circle', symbolSize: 7, data: ys.map((y) => yc[y]),
        lineStyle: { width: 3, color: c.accent }, itemStyle: { color: c.accent },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: c.accent }, { offset: 1, color: 'rgba(59,130,246,0.02)' }]) } }]
    };

    var tax = {}; LAYER_ORDER.forEach((l) => { tax[l] = {}; });
    data.forEach((p) => { if (tax[p.layer]) { const s = p.subcat || '?'; tax[p.layer][s] = (tax[p.layer][s] || 0) + 1; } });
    var sun = LAYER_ORDER.map((l) => ({ name: l.replace('Action and Interaction', 'Action').replace('Other Related Works', 'Other'), itemStyle: { color: c.L[l] },
        children: Object.keys(tax[l]).map((s) => ({ name: s, value: tax[l][s] })) }));
    result['vz-sun'] = {
      tooltip: { formatter: (p) => `${p.name}: ${p.value || ''}` },
      series: [{ type: 'sunburst', radius: ['10%', '95%'], data: sun, label: { color: '#fff', fontSize: 10, minAngle: 10 },
        itemStyle: { borderColor: c.card, borderWidth: 2 }, emphasis: { focus: 'ancestor' },
        levels: [{}, { r0: '10%', r: '52%', label: { rotate: 'radial' } }, { r0: '52%', r: '90%', label: { align: 'right', fontSize: 9 } }] }]
    };

    var vt = { Conference: 0, Preprint: 0, Journal: 0, Unknown: 0 }; data.forEach((p) => { vt[vtype(p.venue)]++; });
    result['vz-donut'] = {
      tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' }, legend: { bottom: 0, textStyle: { color: c.muted } },
      series: [{ type: 'pie', radius: ['45%', '72%'], center: ['50%', '44%'],
        data: ['Conference', 'Preprint', 'Journal', 'Unknown'].map((k) => ({ name: k, value: vt[k], itemStyle: { color: TCOL[k] } })),
        label: { color: c.text, formatter: '{b}\n{c}' }, itemStyle: { borderColor: c.card, borderWidth: 2 } }]
    };

    var vc = {}; data.forEach((p) => { var v = (p.venue || '').trim(); if (v && v.indexOf('arXiv') !== 0) vc[v] = (vc[v] || 0) + 1; });
    var top = Object.keys(vc).map((v) => [v, vc[v]]).sort((a, b) => a[1] - b[1]).slice(-16);
    result['vz-bar'] = {
      grid: { left: 180, right: 30, top: 8, bottom: 24 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: axis(c, { type: 'value' }),
      yAxis: { type: 'category', data: top.map((t) => t[0]), axisLabel: { color: c.text, fontSize: 11 }, axisLine: { lineStyle: { color: c.border } } },
      series: [{ type: 'bar', barWidth: '64%', data: top.map((t) => ({ value: t[1], itemStyle: { color: TCOL[vtype(t[0])], borderRadius: [0, 4, 4, 0] } })) }]
    };
    return result;
  }

  function connect(data) {
    var spec = options(data);
    var resize = new ResizeObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.contentRect.width || !entry.contentRect.height) return;
        var el = entry.target;
        var inst = echarts.getInstanceByDom(el);
        if (inst) {
          inst.resize();
          return;
        }
        inst = echarts.init(el);
        inst.setOption(spec[el.id]);
        if (el.id === 'vz-sun') inst.on('click', (p) => {
          const layer = (p.treePathInfo || []).find((item) => DISP[item.name]);
          if (layer) filterLayer(DISP2FULL[layer.name] || layer.name);
        });
        if (el.id === 'vz-bar') inst.on('click', (p) => { if (p.name) filterText(p.name); });
      });
    });
    charts.forEach((el) => { resize.observe(el); });
    new MutationObserver(() => {
      spec = options(data);
      charts.forEach((el) => {
        var inst = echarts.getInstanceByDom(el);
        if (inst) inst.setOption(spec[el.id], true);
      });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  var near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    var library = new Promise((resolve, reject) => {
      var script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
    var data = fetch('papers.json').then((response) => response.json());
    Promise.all([library, data]).then((results) => { connect(results[1]); }).catch(() => {});
  }, { rootMargin: '500px' });
  charts.forEach((el) => { near.observe(el); });
})();
