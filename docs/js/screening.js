window.addEventListener('load', () => {
  var box = document.getElementById('funnelBars');
  if (!box) return;
  var STAGES = [
    { key: 'harvest',   name: 'Harvested',   c: '#93B4F7' },
    { key: 'prefilter', name: 'Prefiltered', c: '#60A5FA' },
    { key: 'scored',    name: 'LLM-judged',  c: '#3B82F6' },
    { key: 'selected',  name: 'Selected',    c: '#2563EB' }
  ];
  function fmt(n) { return (n || 0).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch])); }
  function parseDay(iso) {
    var p = (iso || '').split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  function isoDay(d) {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  function addDays(d, n) {
    var x = new Date(d.getTime());
    x.setUTCDate(x.getUTCDate() + n);
    return x;
  }
  function latestFullRun(rows) {
    for (let i = rows.length - 1; i >= 0; i--) { if (rows[i].scored > 0) return rows[i]; }
    for (let j = rows.length - 1; j >= 0; j--) { if (rows[j].harvest > 0) return rows[j]; }
    return rows[rows.length - 1] || null;
  }
  function levelOf(v, max) {
    if (!(v > 0) || !(max > 0)) return 0;
    var r = v / max;
    if (r <= 0.25) return 1;
    if (r <= 0.5) return 2;
    if (r <= 0.75) return 3;
    return 4;
  }
  function paintFunnel(day) {
    var top = day.harvest || 1;
    box.innerHTML = STAGES.map((st) => {
      var v = day[st.key] || 0, pct = 100 * v / top;
      var w = Math.max(pct, 1.4);
      var ps = pct >= 10 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`;
      return '<div class="fn-row">'
        + '<div class="fn-label">' + esc(st.name) + '</div>'
        + '<div class="fn-track"><div class="fn-bar" style="width:' + w.toFixed(2) + '%;background:' + st.c + '"></div></div>'
        + '<div class="fn-val">' + fmt(v) + '<span class="fn-pct">' + ps + '</span></div>'
        + '</div>';
    }).join('');
  }
  function calendarCell(key, row, first, last, latestDate, maxSel) {
    const inSpan = key >= first && key <= last;
    const sel = row ? (row.selected || 0) : 0;
    const lv = row ? levelOf(sel, maxSel) : 0;
    const title = inSpan
      ? (row
          ? `${key}: harvest ${fmt(row.harvest || 0)} → selected ${fmt(sel)}`
          : `${key}: no run`)
      : key;
    const cls = `cal-cell${inSpan ? (row ? ' has' : ' is-empty') : ''}${key === latestDate ? ' is-latest' : ''}`;
    const style = row && sel > 0 ? ` style="--sc-level:${lv};--sc-color:#2563EB"` : '';
    return `<div class="${cls}"${style} title="${esc(title)}"></div>`;
  }

  function paintHistory(rows, latestDate) {
    var cal = document.getElementById('screenCal');
    var bars = document.getElementById('dailyBars');
    if (!cal || !bars || !rows.length) return;
    var byDate = {};
    rows.forEach((r) => { byDate[r.date] = r; });
    var first = rows[0].date, last = rows[rows.length - 1].date;
    var maxSel = 0;
    rows.forEach((r) => { if ((r.selected || 0) > maxSel) maxSel = r.selected; });
    if (maxSel < 1) maxSel = 1;

    var start = parseDay(first);
    start = addDays(start, -start.getUTCDay());
    var end = parseDay(last);
    end = addDays(end, 6 - end.getUTCDay());
    var cells = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const key = isoDay(d);
      cells.push(calendarCell(key, byDate[key], first, last, latestDate, maxSel));
    }
    cal.innerHTML = cells.join('');

    bars.innerHTML = rows.map((r) => {
      var sel = r.selected || 0;
      var h = Math.max(2, Math.round(100 * sel / maxSel));
      var tip = r.date + ' \u00b7 selected ' + fmt(sel)
        + ' \u00b7 harvest ' + fmt(r.harvest || 0)
        + ' \u00b7 judged ' + fmt(r.scored || 0);
      var cls = `db${sel === 0 ? ' is-zero' : ''}${r.date === latestDate ? ' is-latest' : ''}`;
      return '<div class="' + cls + '" title="' + esc(tip) + '">'
        + '<span class="db-tip">' + esc(`${r.date.slice(5)} \u00b7 ${fmt(sel)} sel`) + '</span>'
        + '<div class="db-bar" style="height:' + h + '%"></div>'
        + '</div>';
    }).join('');

    var hf = document.getElementById('histFrom');
    var ht = document.getElementById('histTo');
    var hs = document.getElementById('histSub');
    if (hf) hf.textContent = first;
    if (ht) ht.textContent = last;
    if (hs) hs.textContent = `${rows.length} days \u00b7 peak selected ${fmt(maxSel)}/day`;
  }

  fetch('screening_stats.json').then((r) => r.json()).then((s) => {
    var rows = (s?.daily) || [];
    if (!rows.length) throw new Error('no data');
    var day = latestFullRun(rows);
    if (!day) throw new Error('no data');
    paintFunnel(day);
    paintHistory(rows, day.date);
    var t = s.totals || {}, sp = s.span || {};
    var cap = document.getElementById('funnelCap');
    if (cap) cap.textContent = 'latest full run ' + day.date + ': ' + fmt(day.harvest) + ' → ' + fmt(day.selected)
      + '  \u00b7  since ' + (sp.from || rows[0].date) + ': ' + (s.cycles || rows.length) + ' cycles, '
      + fmt(t.harvest || 0) + ' screened → ' + fmt(t.selected || 0) + ' selected';
  }).catch(() => {
    var sec = document.getElementById('screening'); if (sec) sec.style.display = 'none';
  });
});
