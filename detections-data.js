(function (root) {
  'use strict';
  const IMAGE_BASE = 'https://raw.githubusercontent.com/fiu-seagrass/tower_data/main/raw_images/';

  function normalizeCatalog(raw) {
    if (raw?.schema_version !== 1 || !Array.isArray(raw.frames) || !Array.isArray(raw.classes))
      throw new Error('Unsupported or invalid detection catalog.');
    const classes = new Map(raw.classes.filter(item => Number.isInteger(item.id) && item.id >= 0 && typeof item.label === 'string')
      .map(item => [item.id, { id: item.id, label: item.label }]));
    const seen = new Set();
    const frames = [];
    for (const row of raw.frames) {
      if (!Array.isArray(row) || row.length !== 5) continue;
      const [filename, time, width, height, boxes] = row;
      if (typeof filename !== 'string' || !/^tower_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.jpg$/i.test(filename) || seen.has(filename)
          || typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(time)
          || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || !Array.isArray(boxes)) continue;
      const detections = [];
      for (const box of boxes) {
        if (!Array.isArray(box) || box.length !== 6 || !box.every(Number.isFinite)) continue;
        const [id, confidence, x, y, w, h] = box;
        if (!classes.has(id) || confidence < 0 || confidence > 1 || x < 0 || y < 0 || w <= 0 || h <= 0 || x >= width || y >= height) continue;
        detections.push({ id, label: classes.get(id).label, confidence, box: [x, y, Math.min(w, width - x), Math.min(h, height - y)] });
      }
      if (!detections.length) continue;
      seen.add(filename);
      const archiveCommit = /^[a-f0-9]{40}$/.test(raw.public_archive_commit) ? raw.public_archive_commit : 'main';
      frames.push({ filename, time, date: time.slice(0, 10), width, height, detections, archiveCommit });
    }
    frames.sort((a, b) => b.time.localeCompare(a.time) || b.filename.localeCompare(a.filename));
    return { revision: raw.revision, frames, classes: [...classes.values()].sort((a, b) => a.label.localeCompare(b.label)) };
  }

  function inRange(frame, filters) {
    return (!filters.from || frame.date >= filters.from) && (!filters.to || frame.date <= filters.to);
  }

  function visibleDetections(frame, filters, allCategories = false) {
    return frame.detections.filter(item => item.confidence >= filters.confidence
      && (allCategories || filters.category === '' || item.id === Number(filters.category)));
  }

  function matchingFrames(frames, filters) {
    return frames.filter(frame => inRange(frame, filters) && visibleDetections(frame, filters).length);
  }

  function histogram(frames, filters) {
    const stats = new Map();
    for (const frame of frames) {
      if (!inRange(frame, filters)) continue;
      const seen = new Set();
      for (const item of frame.detections) {
        if (item.confidence < filters.confidence) continue;
        if (!stats.has(item.id)) stats.set(item.id, { id: item.id, label: item.label, frames: 0, objects: 0 });
        const stat = stats.get(item.id);
        stat.objects++;
        if (!seen.has(item.id)) { stat.frames++; seen.add(item.id); }
      }
    }
    return [...stats.values()];
  }

  function imageURL(frame) {
    return IMAGE_BASE.replace('/main/', `/${frame.archiveCommit || 'main'}/`) + encodeURIComponent(frame.filename);
  }
  function colorFor(id) {
    return ({ 14: '#77e0b5', 8: '#8db6ff', 0: '#ffbd85' })[id] || `hsl(${(id * 53 + 22) % 360} 65% 72%)`;
  }

  const api = { normalizeCatalog, matchingFrames, visibleDetections, histogram, imageURL, colorFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FIUDetectionsData = api;
})(typeof window !== 'undefined' ? window : globalThis);
