(function (root) {
  'use strict';
  const metrics = {
    voltage: { label: 'Battery voltage', unit: 'V', color: '#8be8bd', decimals: 2 },
    current: { label: 'Charging current', unit: 'A', color: '#9fc5ff', decimals: 2 },
    power: { label: 'Solar power', unit: 'W', color: '#ffcf76', decimals: 0 },
    yield: { label: 'Daily yield', unit: 'Wh', color: '#ecaaec', decimals: 0 },
    load: { label: 'External load', unit: 'A', color: '#ff9e93', decimals: 2 },
    rssi: { label: 'Bluetooth signal', unit: 'dBm', color: '#a8b3c9', decimals: 0 }
  };
  function number(s) {
    if (s === undefined || s.trim() === '') return null;
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  }
  function parse(text) {
    const rows = [], lines = text.split(/\r?\n/);
    let skipped = 0;
    for (const line of lines) {
      if (!line.trim()) continue;
      // Some historic records have NUL padding before otherwise valid rows.
      const f = line.replace(/^\0+/, '').split(',');
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d{4}$/.test(f[0]) || (f.length !== 4 && f.length !== 12)) { skipped++; continue; }
      const time = Date.parse(f[0].replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
      if (!Number.isFinite(time)) { skipped++; continue; }
      const old = f.length === 4;
      const row = { time, date: f[0].slice(0, 10), voltage: number(f[old ? 1 : 5]), current: number(f[old ? 2 : 4]), yield: number(f[old ? 3 : 11]), power: old ? null : number(f[10]), load: old ? null : number(f[8]), rssi: old ? null : number(f[3]), state: old ? '' : f[6], error: old ? '' : f[7] };
      if (row.voltage === null && row.current === null && row.yield === null && row.power === null) { skipped++; continue; }
      rows.push(row);
    }
    rows.sort((a, b) => a.time - b.time);
    for (let i = 1; i < rows.length; i++) rows[i].gapBefore = rows[i].time - rows[i - 1].time > 20 * 60000;
    return { rows, skipped };
  }
  // Preserve spikes and troughs rather than simply taking every nth sample.
  function downsample(rows, metric, start, end, pixels) {
    const buckets = new Map(), gaps = [];
    let previous = null;
    for (const r of rows) {
      if (r.time < start || r.time > end || r[metric] === null) continue;
      if (previous && (r.gapBefore || r.time - previous.time > 20 * 60000)) gaps.push(previous, r);
      const x = Math.min(pixels - 1, Math.max(0, Math.floor((r.time - start) / (end - start || 1) * pixels)));
      let b = buckets.get(x);
      if (!b) { b = { first: r, last: r, min: r, max: r }; buckets.set(x, b); }
      b.last = r;
      if (r[metric] < b.min[metric]) b.min = r;
      if (r[metric] > b.max[metric]) b.max = r;
      previous = r;
    }
    const result = [];
    for (const b of buckets.values()) {
      const unique = [...new Set([b.first, b.min, b.max, b.last])].sort((a, b) => a.time - b.time);
      result.push(...unique);
    }
    return [...new Set([...result, ...gaps])].sort((a, b) => a.time - b.time);
  }
  const api = { metrics, parse, downsample };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SolarData = api;
})(typeof window !== 'undefined' ? window : globalThis);
