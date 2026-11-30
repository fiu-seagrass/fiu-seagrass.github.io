(function () {
  'use strict';
  const SOURCE = 'https://raw.githubusercontent.com/fiu-seagrass/tower_data/main/raw_images/log.txt';
  const { metrics, parse, downsample } = window.SolarData;
  const $ = id => document.getElementById(id);
  const canvas = $('chart'), wrap = $('chartWrap'), ctx = canvas.getContext('2d');
  const fmtDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });
  const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  let rows = [], metric = 'voltage', start = 0, end = 0, selected = [], drag = null, hover = null;
  const pad = { left: 64, right: 20, top: 20, bottom: 36 };
  function label(n) { return new Intl.NumberFormat('en-US', { maximumFractionDigits: metrics[metric].decimals, minimumFractionDigits: metrics[metric].decimals }).format(n); }
  function lower(time) { let l = 0, r = rows.length; while (l < r) { const m = (l + r) >> 1; if (rows[m].time < time) l = m + 1; else r = m; } return l; }
  function updateDates() {
    const a = rows[Math.min(lower(start), rows.length - 1)];
    const b = rows[Math.max(0, Math.min(lower(end + 1) - 1, rows.length - 1))];
    if (a && b) { $('from').value = a.date; $('to').value = b.date; }
  }
  function selectPreset(days, button) {
    if (!rows.length) return;
    end = rows[rows.length - 1].time;
    start = days === 'all' ? rows[0].time : Math.max(rows[0].time, end - Number(days) * 86400000);
    if (start === end) start = end - 86400000;
    document.querySelectorAll('.presets button').forEach(b => b.classList.toggle('active', b === button));
    updateDates(); render();
  }
  function setRange(a, b) {
    start = Math.max(rows[0].time, a); end = Math.min(rows[rows.length - 1].time, b);
    if (end <= start) end = start + 60000;
    document.querySelectorAll('.presets button').forEach(b => b.classList.remove('active'));
    updateDates(); hover = null; $('tip').hidden = true; render();
  }
  function render() {
    if (!rows.length) return;
    selected = rows.slice(lower(start), lower(end + 1)).filter(r => r[metric] !== null);
    $('empty').hidden = selected.length > 0;
    $('count').textContent = selected.length.toLocaleString();
    let min = Infinity, max = -Infinity, sum = 0;
    for (const r of selected) { const v = r[metric]; min = Math.min(min, v); max = Math.max(max, v); sum += v; }
    $('min').textContent = selected.length ? `${label(min)} ${metrics[metric].unit}` : '—';
    $('max').textContent = selected.length ? `${label(max)} ${metrics[metric].unit}` : '—';
    $('avg').textContent = selected.length ? `${label(sum / selected.length)} ${metrics[metric].unit}` : '—';
    $('summary').textContent = selected.length ? `Latest in view  ·  ${label(selected[selected.length - 1][metric])} ${metrics[metric].unit}` : 'No measurements';
    $('rangeLabel').textContent = `${fmtDate.format(start)} — ${fmtDate.format(end)}`;
    draw(min, max);
  }
  function draw(min, max) {
    const width = wrap.clientWidth, height = wrap.clientHeight, ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, width, height);
    const w = Math.max(1, width - pad.left - pad.right), h = Math.max(1, height - pad.top - pad.bottom);
    if (!selected.length) return;
    const span = max - min || Math.max(Math.abs(max) * .05, 1), lo = min - span * .12, hi = max + span * .12;
    const x = t => pad.left + (t - start) / (end - start) * w;
    const y = v => pad.top + (hi - v) / (hi - lo) * h;
    ctx.font = '11px system-ui'; ctx.fillStyle = '#88a294'; ctx.strokeStyle = '#293d31'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const yy = pad.top + i * h / 4, value = hi - i * (hi - lo) / 4;
      ctx.beginPath(); ctx.moveTo(pad.left, yy); ctx.lineTo(width - pad.right, yy); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(Number(value.toPrecision(3)).toLocaleString(), pad.left - 10, yy + 4);
    }
    ctx.textAlign = 'center';
    const ticks = width < 500 ? 3 : 5;
    for (let i = 0; i < ticks; i++) {
      const t = start + (end - start) * i / (ticks - 1);
      ctx.textAlign = i === 0 ? 'left' : i === ticks - 1 ? 'right' : 'center';
      const opts = end - start <= 172800000 ? { month: 'short', day: 'numeric', hour: 'numeric', timeZone: 'America/New_York' } : { month: 'short', day: 'numeric', year: end - start > 200 * 86400000 ? '2-digit' : undefined, timeZone: 'America/New_York' };
      ctx.fillText(new Intl.DateTimeFormat('en-US', opts).format(t), x(t), height - 10);
    }
    const points = downsample(selected, metric, start, end, Math.max(1, Math.floor(w)));
    ctx.save(); ctx.beginPath(); ctx.rect(pad.left, pad.top, w, h); ctx.clip();
    ctx.strokeStyle = metrics[metric].color; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
    let prev = null;
    for (const r of points) {
      // Break long outages, but not when downsampling necessarily omits dense data.
      if (!prev || r.gapBefore || r.time - prev.time > Math.max(20 * 60000, (end - start) / w * 2)) ctx.moveTo(x(r.time), y(r[metric]));
      else ctx.lineTo(x(r.time), y(r[metric]));
      prev = r;
    }
    ctx.stroke();
    if (points.length === 1) { ctx.fillStyle = metrics[metric].color; ctx.beginPath(); ctx.arc(x(points[0].time), y(points[0][metric]), 3, 0, 2 * Math.PI); ctx.fill(); }
    if (hover) { ctx.strokeStyle = '#a9c4af80'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x(hover.time), pad.top); ctx.lineTo(x(hover.time), pad.top + h); ctx.stroke(); ctx.fillStyle = metrics[metric].color; ctx.beginPath(); ctx.arc(x(hover.time), y(hover[metric]), 4, 0, Math.PI * 2); ctx.fill(); }
    if (drag) { ctx.fillStyle = '#a2e9b630'; ctx.fillRect(Math.min(drag.x, drag.current), pad.top, Math.abs(drag.current - drag.x), h); }
    ctx.restore();
  }
  function pointerX(event) { const rect = canvas.getBoundingClientRect(); return Math.max(pad.left, Math.min(rect.width - pad.right, event.clientX - rect.left)); }
  function timeAt(x) { return start + (x - pad.left) / Math.max(1, wrap.clientWidth - pad.left - pad.right) * (end - start); }
  canvas.addEventListener('pointerdown', event => { if (!selected.length || event.pointerType === 'touch') return; drag = { x: pointerX(event), current: pointerX(event) }; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', event => {
    if (drag) { drag.current = pointerX(event); render(); return; }
    if (!selected.length) return;
    const t = timeAt(pointerX(event)); let l = 0, r = selected.length;
    while (l < r) { const m = (l + r) >> 1; if (selected[m].time < t) l = m + 1; else r = m; }
    const a = selected[Math.max(0, l - 1)], b = selected[Math.min(selected.length - 1, l)];
    hover = Math.abs(a.time - t) <= Math.abs(b.time - t) ? a : b;
    const tip = $('tip'); tip.replaceChildren();
    const strong = document.createElement('strong'); strong.textContent = `${label(hover[metric])} ${metrics[metric].unit}`;
    const detail = document.createElement('span'); detail.textContent = fmtTime.format(hover.time);
    tip.append(strong, detail); tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(wrap.clientWidth - tip.offsetWidth, pointerX(event) + 12))}px`;
    tip.style.top = '12px'; render();
  });
  canvas.addEventListener('pointerup', event => { if (!drag) return; const a = Math.min(drag.x, drag.current), b = Math.max(drag.x, drag.current); drag = null; if (b - a > 8) setRange(timeAt(a), timeAt(b)); else render(); });
  canvas.addEventListener('pointercancel', () => { drag = null; render(); });
  canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; $('tip').hidden = true; render(); } });
  canvas.addEventListener('wheel', event => {
    if (!selected.length) return;
    event.preventDefault(); const anchor = timeAt(pointerX(event)), factor = event.deltaY < 0 ? .7 : 1.4;
    const left = (anchor - start) * factor, right = (end - anchor) * factor;
    if (left + right < 120000) return;
    setRange(anchor - left, anchor + right);
  }, { passive: false });
  for (const [key, meta] of Object.entries(metrics)) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = meta.label; b.classList.toggle('active', key === metric); b.setAttribute('aria-pressed', key === metric ? 'true' : 'false');
    b.addEventListener('click', () => { metric = key; document.querySelectorAll('#metrics button').forEach(el => { el.classList.toggle('active', el === b); el.setAttribute('aria-pressed', el === b ? 'true' : 'false'); }); $('graphKicker').textContent = meta.label.toUpperCase(); $('graphTitle').replaceChildren(document.createTextNode(meta.label + ' ')); const unit = document.createElement('span'); unit.textContent = meta.unit; $('graphTitle').append(unit); hover = null; $('tip').hidden = true; render(); });
    $('metrics').append(b);
  }
  document.querySelectorAll('.presets button').forEach(b => b.addEventListener('click', () => selectPreset(b.dataset.days, b)));
  $('apply').addEventListener('click', () => {
    const from = $('from').value, to = $('to').value;
    if (!from || !to || from > to) { $('status').textContent = 'Choose a valid date range, with the start before the end.'; $('status').classList.add('error'); return; }
    const filtered = rows.filter(r => r.date >= from && r.date <= to);
    if (!filtered.length) { $('status').textContent = 'No readings found on those dates. Try a wider range.'; $('status').classList.add('error'); return; }
    $('status').classList.remove('error'); $('status').textContent = 'Showing the selected dates · archive updates daily.';
    setRange(filtered[0].time, filtered[filtered.length - 1].time);
  });
  window.addEventListener('resize', () => render());
  fetch(SOURCE).then(response => { if (!response.ok) throw new Error(`GitHub returned ${response.status}`); return response.text(); }).then(text => {
    const result = parse(text); rows = result.rows;
    if (!rows.length) throw new Error('No valid readings were found in the public log.');
    $('coverage').textContent = `${fmtDate.format(rows[0].time)} — ${fmtDate.format(rows[rows.length - 1].time)} · ${rows.length.toLocaleString()} READINGS`;
    $('status').textContent = `Latest archived reading: ${fmtTime.format(rows[rows.length - 1].time)} · updated daily, not live`;
    if (result.skipped) $('skipped').textContent = `${result.skipped.toLocaleString()} malformed or unsupported rows skipped.`;
    $('from').min = $('to').min = rows[0].date; $('from').max = $('to').max = rows[rows.length - 1].date;
    selectPreset('7', document.querySelector('[data-days="7"]'));
  }).catch(error => { $('status').classList.add('error'); $('status').textContent = `Could not load the solar archive: ${error.message}. Please try again later.`; $('coverage').textContent = 'ARCHIVE UNAVAILABLE'; });
})();
