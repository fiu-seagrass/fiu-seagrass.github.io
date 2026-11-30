(() => {
  'use strict';
  const data = window.FIUDetectionsData;
  const ids = ['Refresh', 'Progress', 'Controls', 'Category', 'Confidence', 'ConfidenceValue', 'From', 'To', 'Metric', 'Reset',
    'Histogram', 'HistogramCaption', 'Empty', 'Browser', 'FrameTime', 'Original', 'ImageShell', 'Image', 'Overlay', 'ImageStatus',
    'Previous', 'Next', 'Position', 'ShowBoxes', 'ShowAll', 'Predictions', 'Filename', 'MatchCount', 'FrameList', 'PagePrevious', 'PageNext', 'PagePosition', 'DataNote'];
  const el = Object.fromEntries(ids.map(id => [id, document.getElementById('detection' + id)]));
  const PAGE_SIZE = 12;
  let catalog = null, manifest = null, matches = [], cursor = 0, page = 0, loading = false, imageSequence = 0, pageKey = '';
  const number = value => Number(value || 0).toLocaleString();
  const filters = () => ({ category: el.Category.value, confidence: Number(el.Confidence.value) / 100, from: el.From.value, to: el.To.value });
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const timestamp = frame => frame.time.replace('T', ' ');
  const showOverlay = visible => el.Overlay.toggleAttribute('hidden', !visible);

  function showProgress(info) {
    const progress = info.progress;
    const complete = progress.status === 'completed';
    el.Progress.textContent = `${number(progress.labeled_images)} / ${number(progress.total_images)} photos analyzed` +
      ` · ${number(progress.published_labeled_images)} available in the public archive` +
      ` · ${complete ? 'Analysis complete' : progress.status === 'running' ? 'Analysis in progress' : 'Partial analysis'}`;
    el.Progress.classList.remove('error');
    el.DataNote.textContent = `${info.model.name} · exported ${new Date(info.generated_at).toLocaleString()} · ` +
      `${number(progress.frames_with_detections)} frames with predictions at the model’s ${Math.round(info.model.confidence_threshold * 100)}% minimum. ` +
      'Only public original frames are listed. Results refresh automatically as new snapshots are published.';
  }

  function drawHistogram(stats) {
    const metric = el.Metric.value;
    const sorted = [...stats].sort((a, b) => b[metric] - a[metric] || a.label.localeCompare(b.label));
    const maximum = Math.max(1, ...sorted.map(item => item[metric]));
    const fragment = document.createDocumentFragment();
    for (const item of sorted) {
      const button = element('button', 'detection-bar');
      button.type = 'button';
      button.dataset.category = item.id;
      button.style.setProperty('--detection-color', data.colorFor(item.id));
      button.setAttribute('aria-pressed', String(el.Category.value === String(item.id)));
      button.setAttribute('aria-label', `${item.label}: ${number(item[metric])} ${metric === 'frames' ? 'frames' : 'object detections'}`);
      button.title = `${number(item.frames)} frames · ${number(item.objects)} object detections`;
      const track = element('span', 'detection-bar-track');
      const fill = element('span', 'detection-bar-fill');
      fill.style.width = (item[metric] / maximum * 100) + '%';
      track.append(fill);
      button.append(element('span', 'detection-bar-label', item.label), track, element('span', 'detection-bar-count', number(item[metric])));
      button.addEventListener('click', () => { el.Category.value = String(item.id); applyFilters(); });
      fragment.append(button);
    }
    el.Histogram.replaceChildren(fragment);
    el.HistogramCaption.textContent = `${metric === 'frames' ? 'Frames containing each category' : 'Individual boxes across all frames'} · at least ${el.Confidence.value}% confidence · click a bar to filter`;
  }

  function updateCategories(stats) {
    const selected = el.Category.value;
    const counts = new Map(stats.map(item => [item.id, item.frames]));
    const options = [new Option('All detections', '')];
    for (const item of catalog.classes) options.push(new Option(`${item.label} (${number(counts.get(item.id))} frames)`, String(item.id)));
    el.Category.replaceChildren(...options);
    el.Category.value = [...el.Category.options].some(option => option.value === selected) ? selected : '';
  }

  function applyFilters(preserve = false) {
    if (!catalog) return;
    const previous = preserve && matches[cursor]?.filename;
    const selected = filters();
    el.ConfidenceValue.textContent = `${el.Confidence.value}%`;
    const stats = data.histogram(catalog.frames, selected);
    updateCategories(stats);
    drawHistogram(stats);
    matches = data.matchingFrames(catalog.frames, filters());
    cursor = Math.max(0, previous ? matches.findIndex(frame => frame.filename === previous) : 0);
    page = Math.floor(cursor / PAGE_SIZE);
    pageKey = '';
    el.MatchCount.textContent = number(matches.length);
    el.Empty.hidden = Boolean(matches.length);
    el.Browser.hidden = !matches.length;
    if (selected.from && selected.to && selected.from > selected.to)
      el.Empty.textContent = 'The start date must be before the end date.';
    else el.Empty.textContent = 'No detections match these filters. Try a lower confidence or a wider date range.';
    if (!matches.length) {
      imageSequence++;
      el.Image.removeAttribute('src');
      el.Image.hidden = true;
      showOverlay(false);
      el.Overlay.replaceChildren();
      el.FrameList.replaceChildren();
      return;
    }
    renderFrameList();
    showFrame(cursor);
  }

  function renderFrameList() {
    const key = `${catalog.revision}/${el.Category.value}/${el.Confidence.value}/${el.From.value}/${el.To.value}/${page}`;
    if (key !== pageKey) {
      pageKey = key;
      const fragment = document.createDocumentFragment();
      matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).forEach((frame, offset) => {
        const index = page * PAGE_SIZE + offset;
        const button = element('button', 'detection-frame-item');
        button.type = 'button';
        button.dataset.index = index;
        const image = new Image();
        image.loading = 'lazy'; image.decoding = 'async'; image.alt = '';
        image.width = 76; image.height = 43; image.src = data.imageURL(frame);
        image.onerror = () => { image.hidden = true; };
        const info = element('span');
        const detections = data.visibleDetections(frame, filters());
        const counts = new Map();
        detections.forEach(item => counts.set(item.label, (counts.get(item.label) || 0) + 1));
        info.append(element('strong', '', timestamp(frame)), element('small', '', [...counts].map(([name, count]) => `${name} ×${count}`).join(' · ')));
        button.append(image, info);
        button.addEventListener('click', () => showFrame(index));
        fragment.append(button);
      });
      el.FrameList.replaceChildren(fragment);
      el.FrameList.scrollTop = 0;
    }
    for (const button of el.FrameList.querySelectorAll('button')) button.setAttribute('aria-current', String(Number(button.dataset.index) === cursor));
    const pages = Math.ceil(matches.length / PAGE_SIZE);
    el.PagePosition.textContent = `Page ${page + 1} / ${number(pages)}`;
    el.PagePrevious.disabled = page === 0;
    el.PageNext.disabled = page >= pages - 1;
  }

  function showFrame(index) {
    if (!matches.length) return;
    cursor = Math.max(0, Math.min(matches.length - 1, index));
    page = Math.floor(cursor / PAGE_SIZE);
    const frame = matches[cursor];
    const sequence = ++imageSequence;
    el.FrameTime.textContent = timestamp(frame) + ' · Eastern time';
    el.Filename.textContent = `${frame.filename} · ${frame.width} × ${frame.height} · coordinates refer to the original image`;
    el.Original.href = data.imageURL(frame);
    el.Position.textContent = `${number(cursor + 1)} / ${number(matches.length)}`;
    el.Previous.disabled = cursor === 0;
    el.Next.disabled = cursor === matches.length - 1;
    el.ImageShell.style.aspectRatio = `${frame.width} / ${frame.height}`;
    el.ImageShell.setAttribute('aria-busy', 'true');
    el.ImageStatus.hidden = false;
    el.ImageStatus.textContent = 'Loading original frame…';
    el.Image.hidden = true;
    showOverlay(false);
    el.Overlay.replaceChildren();
    const image = new Image();
    image.id = 'detectionImage';
    image.decoding = 'async';
    image.hidden = true;
    el.Image.replaceWith(image);
    el.Image = image;
    el.Image.onload = () => {
      if (sequence !== imageSequence) return;
      el.ImageShell.setAttribute('aria-busy', 'false');
      el.ImageStatus.hidden = true;
      el.Image.hidden = false;
      drawOverlay();
    };
    el.Image.onerror = () => {
      if (sequence !== imageSequence) return;
      el.ImageShell.setAttribute('aria-busy', 'false');
      el.ImageStatus.textContent = 'This original frame could not load. Try another frame or refresh results.';
      el.ImageStatus.hidden = false;
      el.Image.hidden = true;
      showOverlay(false);
    };
    el.Image.alt = `Tower camera at ${timestamp(frame)}`;
    el.Image.src = data.imageURL(frame);
    renderFrameList();
    renderPredictions();
  }

  function renderPredictions() {
    const frame = matches[cursor];
    if (!frame) return;
    const detections = data.visibleDetections(frame, filters(), el.ShowAll.checked);
    const fragment = document.createDocumentFragment();
    for (const item of detections) {
      const badge = element('span', 'detection-prediction', `${item.label} ${Math.round(item.confidence * 100)}%`);
      badge.style.setProperty('--detection-color', data.colorFor(item.id));
      badge.title = `Box: ${item.box.map(value => value.toFixed(1)).join(', ')} (x, y, width, height in pixels)`;
      fragment.append(badge);
    }
    el.Predictions.replaceChildren(fragment);
  }

  function drawOverlay() {
    const frame = matches[cursor];
    el.Overlay.replaceChildren();
    if (!frame || el.Image.hidden || !el.ShowBoxes.checked) { showOverlay(false); return; }
    const svg = (tag, attributes) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      return node;
    };
    const detections = data.visibleDetections(frame, filters(), el.ShowAll.checked);
    el.Overlay.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
    el.Overlay.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    el.Overlay.setAttribute('aria-label', `${detections.length} detection boxes, with labels and confidence scores`);
    const scale = frame.width / Math.max(1, el.Image.getBoundingClientRect().width);
    for (const item of detections) {
      const [x, y, width, height] = item.box;
      const color = data.colorFor(item.id);
      const group = svg('g', { 'data-label': item.label });
      group.append(svg('rect', { x, y, width, height, fill: 'none', stroke: color, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
      const caption = `${item.label} ${Math.round(item.confidence * 100)}%`;
      const labelWidth = Math.min(frame.width, (caption.length * 7.5 + 12) * scale);
      const labelHeight = 22 * scale;
      const labelX = Math.max(0, Math.min(x, frame.width - labelWidth));
      const labelY = Math.max(0, Math.min(y >= labelHeight ? y - labelHeight : y, frame.height - labelHeight));
      group.append(svg('rect', { x: labelX, y: labelY, width: labelWidth, height: labelHeight, fill: '#050505', 'fill-opacity': 0.88 }));
      const text = svg('text', { x: labelX + 5 * scale, y: labelY + 15.5 * scale, fill: color, 'font-size': 13 * scale, 'font-family': 'system-ui, sans-serif', 'font-weight': 600 });
      text.textContent = caption;
      group.append(text);
      el.Overlay.append(group);
    }
    showOverlay(true);
  }

  async function refresh(manual = false) {
    if (loading) return;
    loading = true;
    el.Refresh.disabled = true;
    el.Refresh.textContent = 'Refreshing…';
    try {
      const url = new URL('./detections/manifest.json', location.href);
      url.searchParams.set('check', Math.floor(Date.now() / 60000));
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Detection snapshot unavailable (${response.status}).`);
      const info = await response.json();
      if (info.schema_version !== 1 || typeof info.revision !== 'string' || !info.progress || !info.model)
        throw new Error('Invalid detection snapshot.');
      if (catalog?.revision !== info.revision) {
        const catalogURL = new URL('./detections/catalog.json', location.href);
        catalogURL.searchParams.set('revision', info.revision);
        const result = await fetch(catalogURL);
        if (!result.ok) throw new Error(`Detection data unavailable (${result.status}).`);
        const next = data.normalizeCatalog(await result.json());
        if (next.revision !== info.revision) throw new Error('A newer snapshot is being deployed. Refresh results in a moment.');
        catalog = next;
        el.Controls.disabled = false;
        const dates = catalog.frames.map(frame => frame.date);
        if (dates.length) {
          el.From.min = el.To.min = dates.at(-1);
          el.From.max = el.To.max = dates[0];
        }
        applyFilters(true);
      }
      manifest = info;
      showProgress(info);
      if (manual) el.Refresh.title = 'Latest published snapshot loaded.';
    } catch (error) {
      el.Progress.classList.add('error');
      el.Progress.textContent = catalog ? `Keeping the last loaded results. ${error.message}` : error.message + ' The timelapse is still available above.';
    } finally {
      loading = false;
      el.Refresh.disabled = false;
      el.Refresh.textContent = 'Refresh results';
    }
  }

  for (const control of [el.Category, el.From, el.To]) control.addEventListener('change', () => applyFilters());
  el.Confidence.addEventListener('input', () => applyFilters());
  el.Metric.addEventListener('change', () => { if (catalog) drawHistogram(data.histogram(catalog.frames, filters())); });
  el.Reset.addEventListener('click', () => { el.Category.value = ''; el.Confidence.value = '50'; el.From.value = el.To.value = ''; applyFilters(); });
  el.Previous.addEventListener('click', () => showFrame(cursor - 1));
  el.Next.addEventListener('click', () => showFrame(cursor + 1));
  el.PagePrevious.addEventListener('click', () => showFrame((page - 1) * PAGE_SIZE));
  el.PageNext.addEventListener('click', () => showFrame((page + 1) * PAGE_SIZE));
  el.ShowBoxes.addEventListener('change', drawOverlay);
  el.ShowAll.addEventListener('change', () => { renderPredictions(); drawOverlay(); });
  el.Refresh.addEventListener('click', () => refresh(true));
  new ResizeObserver(() => requestAnimationFrame(drawOverlay)).observe(el.ImageShell);
  setInterval(() => { if (!document.hidden && manifest?.progress.status !== 'completed') refresh(); }, 60000);
  refresh();
})();
