/* ═══════════════════════════════════════════════════════════════════════════
   JEWEL PRESS — Studio Controller
   • Direct tap-on-poster editing + optional visual edit guides
   • 1-finger drag + 2-finger pinch-to-zoom portrait gestures (Pointer Events)
   • Apple-fluid spring bottom sheet on mobile (velocity handoff, projection,
     interruptibility, rubber-banding, reduced-motion fallback)
   • Undo/Redo stack (⌘Z / ⇧⌘Z), non-destructive backdrop remover,
     one-tap Genre Presets, Saved Writers library, Native Share + 2× PNG export
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

(function () {
  const STORAGE_KEY = 'jewel_press_studio_v6';
  const SAVED_KEY = 'jewel_press_authors_v2';
  const $ = (id) => document.getElementById(id);

  const canvas = $('posterCanvas');
  const posterShell = $('posterShell');
  const zoneRing = $('zoneRing');
  const zonePill = $('zonePill');
  const appRoot = $('appRoot');
  const inspector = $('inspector');
  const sheetHandle = $('sheetHandle');

  /* ── App State ── */
  const state = {
    template: 'submissions',
    subTab: 'sub-head',
    authTab: 'auth-photo',
    sub: { ...window.JP_SUB_DEFAULTS },
    author: { ...window.JP_AUTH_DEFAULTS },
  };

  /* ── Assets (embedded taint-free + uploaded portrait with raw original for non-destructive bg trim) ── */
  const assets = {
    logo: null,
    books: null,
    author: null,
  };
  let defaultAuthorImg = null;
  let rawUserImg = null;       // untouched uploaded image
  let processedUserImg = null; // after non-destructive backdrop trim

  let lastLayout = { zones: [], portraitRect: null };
  let showGuides = false;
  let rafId = null;

  /* ── Undo / Redo History ── */
  const undoStack = [];
  const redoStack = [];
  let historyTimer = null;

  function snapshot() {
    return JSON.stringify({
      template: state.template,
      sub: state.sub,
      author: { ...state.author, photoDataUrl: state.author.photoDataUrl ? '__KEEP__' : null },
    });
  }

  function pushHistory(immediate = false) {
    const commit = () => {
      const snap = snapshot();
      if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
      undoStack.push(snap);
      if (undoStack.length > 35) undoStack.shift();
      redoStack.length = 0;
      updateHistoryBtns();
    };
    clearTimeout(historyTimer);
    if (immediate) commit();
    else historyTimer = setTimeout(commit, 320);
  }

  function restoreSnapshot(snapStr) {
    try {
      const parsed = JSON.parse(snapStr);
      const keepPhoto = state.author.photoDataUrl;
      state.template = parsed.template;
      state.sub = { ...window.JP_SUB_DEFAULTS, ...parsed.sub };
      state.author = {
        ...window.JP_AUTH_DEFAULTS,
        ...parsed.author,
        photoDataUrl: parsed.author.photoDataUrl === '__KEEP__' ? keepPhoto : parsed.author.photoDataUrl,
      };
      if (rawUserImg) applyBackdropThreshold(state.author.bgThreshold, false);
      syncUI();
      saveState();
      scheduleRender();
    } catch (_) {}
  }

  function undo() {
    if (undoStack.length <= 1) return;
    const cur = undoStack.pop();
    redoStack.push(cur);
    restoreSnapshot(undoStack[undoStack.length - 1]);
    updateHistoryBtns();
    toast('Undid change');
  }

  function redo() {
    if (!redoStack.length) return;
    const next = redoStack.pop();
    undoStack.push(next);
    restoreSnapshot(next);
    updateHistoryBtns();
    toast('Redid change');
  }

  function updateHistoryBtns() {
    $('undoBtn').disabled = undoStack.length <= 1;
    $('redoBtn').disabled = redoStack.length === 0;
  }

  /* ── Toast Feedback ── */
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }

  /* ── Image Loader ── */
  function loadImage(url, cb) {
    if (!url) return;
    const img = new Image();
    img.onload = () => cb(img);
    img.src = url;
  }

  loadImage(window.JLM_LOGO_DATA_URL, (img) => { assets.logo = img; scheduleRender(); });
  loadImage(window.JLM_BOOKS_DATA_URL, (img) => { assets.books = img; scheduleRender(); });
  loadImage(window.JLM_AUTHOR_DATA_URL, (img) => {
    defaultAuthorImg = img;
    if (!rawUserImg) assets.author = img;
    updatePhotoCard();
    scheduleRender();
  });

  /* ── Persistence ── */
  function saveState() {
    try {
      const copy = {
        template: state.template,
        sub: state.sub,
        author: { ...state.author },
      };
      if (copy.author.photoDataUrl && copy.author.photoDataUrl.length > 900_000) {
        copy.author.photoDataUrl = null;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
    } catch (_) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.template === 'author' || saved.template === 'submissions') {
        state.template = saved.template;
      }
      if (saved.sub) state.sub = { ...window.JP_SUB_DEFAULTS, ...saved.sub };
      if (saved.author) state.author = { ...window.JP_AUTH_DEFAULTS, ...saved.author };
    } catch (_) {}
  }

  /* ── Render Scheduler ── */
  function renderNow() {
    assets.author = processedUserImg || rawUserImg || defaultAuthorImg;
    lastLayout = window.renderJewelPoster(canvas, state, assets);
    syncGuidesOverlay();
  }

  function scheduleRender() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderNow();
      $('stageHint').textContent = state.template === 'author'
        ? 'Tap text to edit · Drag or pinch portrait'
        : 'Tap any section of the poster to edit';
    });
  }

  function syncGuidesOverlay() {
    posterShell.querySelectorAll('.guide-box').forEach((n) => n.remove());
    if (!showGuides) return;
    lastLayout.zones.forEach((z) => {
      const box = document.createElement('div');
      box.className = 'guide-box';
      box.style.left = `${(z.x / window.JP_W) * 100}%`;
      box.style.top = `${(z.y / window.JP_H) * 100}%`;
      box.style.width = `${(z.w / window.JP_W) * 100}%`;
      box.style.height = `${(z.h / window.JP_H) * 100}%`;
      posterShell.appendChild(box);
    });
  }

  /* ── Non-destructive Backdrop Trimmer (flood-fill from perimeter corners with feathered edge) ── */
  function applyBackdropThreshold(threshold, triggerRender = true) {
    if (!rawUserImg) {
      processedUserImg = null;
      if (triggerRender) scheduleRender();
      return;
    }
    if (!threshold || threshold <= 0) {
      processedUserImg = rawUserImg;
      if (triggerRender) scheduleRender();
      return;
    }

    const w = rawUserImg.naturalWidth;
    const h = rawUserImg.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.drawImage(rawUserImg, 0, 0);
    const imd = g.getImageData(0, 0, w, h);
    const d = imd.data;

    const sample = (x, y) => {
      const i = (y * w + x) * 4;
      return [d[i], d[i + 1], d[i + 2]];
    };
    const seeds = [
      sample(2, 2),
      sample(w - 3, 2),
      sample(Math.floor(w / 2), 2),
      sample(2, Math.floor(h * 0.25)),
      sample(w - 3, Math.floor(h * 0.25)),
    ];

    const visited = new Uint8Array(w * h);
    const removed = new Uint8Array(w * h);
    const stack = [
      [0, 0], [w - 1, 0], [Math.floor(w / 2), 0],
      [0, Math.floor(h * 0.25)], [w - 1, Math.floor(h * 0.25)],
    ];

    const soft = threshold + 16;
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const idx = y * w + x;
      if (visited[idx]) continue;
      visited[idx] = 1;
      const i = idx * 4;
      const r = d[i], gg = d[i + 1], b = d[i + 2];
      let minDist = 999;
      for (let s = 0; s < seeds.length; s++) {
        const dist = Math.hypot(r - seeds[s][0], gg - seeds[s][1], b - seeds[s][2]);
        if (dist < minDist) minDist = dist;
      }
      if (minDist <= threshold) {
        d[i + 3] = 0;
        removed[idx] = 1;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      } else if (minDist <= soft) {
        const t = (minDist - threshold) / (soft - threshold);
        d[i + 3] = Math.round(d[i + 3] * t);
      }
    }

    g.putImageData(imd, 0, 0);
    const url = c.toDataURL('image/png');
    loadImage(url, (img) => {
      processedUserImg = img;
      if (triggerRender) scheduleRender();
    });
  }

  /* ── Upload Photo ── */
  function updatePhotoCard() {
    const thumb = $('photoThumb');
    const hasCustom = !!rawUserImg;
    const src = hasCustom ? state.author.photoDataUrl : window.JLM_AUTHOR_DATA_URL;
    if (src) {
      thumb.innerHTML = `<img src="${src}" alt="Author portrait thumbnail" />`;
    } else {
      thumb.innerHTML = '';
    }
    $('photoTitle').textContent = hasCustom ? 'Uploaded portrait' : 'Sample cutout active';
    $('photoSub').textContent = hasCustom
      ? 'Drag or pinch on poster to position'
      : 'Tap Upload to swap with any author photo';

    $('bgThreshold').disabled = !hasCustom;
    $('bgThreshVal').textContent = !hasCustom
      ? 'Sample PNG'
      : state.author.bgThreshold > 0
        ? `${state.author.bgThreshold}%`
        : 'Off';
    $('bgHelper').textContent = hasCustom
      ? 'Slide to trim a plain wall, or choose Torn / Arch / Circle above for textured backgrounds.'
      : 'Upload a photo to trim a plain background, or pick Torn / Arch / Circle above for busy scenes.';
  }

  function handlePhotoFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      toast('Choose a PNG, JPG, or WebP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      loadImage(ev.target.result, (tmp) => {
        const maxDim = 1100;
        let w = tmp.naturalWidth;
        let h = tmp.naturalHeight;
        if (w > maxDim || h > maxDim) {
          const s = maxDim / Math.max(w, h);
          w = Math.round(w * s);
          h = Math.round(h * s);
        }
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        off.getContext('2d').drawImage(tmp, 0, 0, w, h);

        // Detect if uploaded image already has meaningful transparency
        const px = off.getContext('2d').getImageData(0, 0, w, h).data;
        let hasAlpha = false;
        for (let i = 3; i < px.length; i += 64) {
          if (px[i] < 240) { hasAlpha = true; break; }
        }

        const dataUrl = off.toDataURL('image/png');
        state.author.photoDataUrl = dataUrl;
        state.author.zoom = 1;
        state.author.offsetX = 0;
        state.author.offsetY = 0;
        state.author.bgThreshold = 0;
        // If opaque photo, default smoothly to Torn zine sticker so it immediately looks clean!
        state.author.shape = hasAlpha ? 'cutout' : 'torn';
        state.template = 'author';
        state.authTab = 'auth-photo';

        loadImage(dataUrl, (loaded) => {
          rawUserImg = loaded;
          processedUserImg = loaded;
          syncUI();
          saveState();
          pushHistory(true);
          scheduleRender();
          if (isMobile()) sheet.snapTo('half');
          toast(hasAlpha ? 'Cutout placed. Drag or pinch to frame.' : 'Photo framed as Torn sticker. Switch style anytime.');
        });
      });
    };
    reader.readAsDataURL(file);
  }

  /* ── Active Tab & UI Sync ── */
  function setActiveTab(tabId) {
    if (state.template === 'author') state.authTab = tabId;
    else state.subTab = tabId;

    document.querySelectorAll('.itab').forEach((btn) => {
      const on = btn.dataset.tab === tabId;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `panel-${tabId}`);
    });
    $('inspectorBody').scrollTop = 0;
  }

  function detectActiveGenrePreset() {
    const a = state.author;
    for (const [key, p] of Object.entries(window.JP_GENRE_PRESETS)) {
      if ((a.stamp || '').toUpperCase() === p.stamp) return key;
    }
    return null;
  }

  function syncUI() {
    const isAuth = state.template === 'author';
    document.querySelectorAll('[data-template]').forEach((b) => {
      const on = b.dataset.template === state.template;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on);
    });

    $('subTabs').classList.toggle('hidden', isAuth);
    $('authTabs').classList.toggle('hidden', !isAuth);
    setActiveTab(isAuth ? state.authTab : state.subTab);

    // Submissions fields
    $('sMain1').value = state.sub.main1;
    $('sMain2').value = state.sub.main2;
    $('sStamp').value = state.sub.stamp;
    $('sAcceptHead').value = state.sub.acceptHead;
    $('sAcceptList').value = state.sub.acceptList;
    $('sGuideHead').value = state.sub.guideHead;
    $('sGuideList').value = state.sub.guideList;
    $('sEmail').value = state.sub.email;
    $('sLimits').value = state.sub.limits;
    $('sSubHead').value = state.sub.subHead;
    $('sSubVal').value = state.sub.subVal;
    $('sFooter').value = state.sub.footer;

    // Author fields
    $('aName').value = state.author.name;
    $('aTitle').value = state.author.title;
    $('aStamp').value = state.author.stamp;
    $('aHandle').value = state.author.handle;
    $('aColumn').value = state.author.column;
    $('aSpotlight').value = state.author.spotlight;
    $('aCta').value = state.author.cta;
    $('aRole').value = state.author.role;
    $('aColName').value = state.author.colName;

    $('photoZoom').value = state.author.zoom;
    $('zoomVal').textContent = `${Number(state.author.zoom).toFixed(2)}×`;
    $('outlineWidth').value = state.author.outlineWidth;
    $('outlineVal').textContent = `${state.author.outlineWidth} px`;
    $('bgThreshold').value = state.author.bgThreshold || 0;

    document.querySelectorAll('[data-filter]').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === state.author.filter);
    });
    document.querySelectorAll('[data-shape]').forEach((b) => {
      b.classList.toggle('active', b.dataset.shape === (state.author.shape || 'cutout'));
    });
    document.querySelectorAll('[data-titlefont]').forEach((b) => {
      b.classList.toggle('active', b.dataset.titlefont === (state.author.titleFont || 'sans'));
    });

    const activePreset = detectActiveGenrePreset();
    document.querySelectorAll('[data-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === activePreset);
    });

    updatePhotoCard();
  }

  function bindInput(id, setter) {
    $(id).addEventListener('input', (e) => {
      setter(e.target.value);
      saveState();
      pushHistory(false);
      scheduleRender();
    });
  }

  /* ── Jump-to-Field from Direct Canvas Tap ── */
  function focusZone(zone) {
    if (!zone) return;
    setActiveTab(zone.tab);
    if (isMobile() && sheet.currentDetent() === 'compact') {
      sheet.snapTo('half');
    }
    const target = $(zone.id);
    if (!target) return;
    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (zone.isPortrait) {
        target.classList.remove('field-flash');
        void target.offsetWidth;
        target.classList.add('field-flash');
      } else {
        target.focus({ preventScroll: true });
        if (typeof target.select === 'function' && !isMobile()) target.select();
        target.classList.remove('field-flash');
        void target.offsetWidth;
        target.classList.add('field-flash');
      }
    });
  }

  /* ── Saved Writers Library ── */
  function getSaved() {
    try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); } catch (_) { return []; }
  }
  function setSaved(list) {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); } catch (_) { toast('Storage full — delete an older writer.'); }
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderSavedList() {
    const list = getSaved();
    $('savedCount').textContent = String(list.length);
    const el = $('savedList');
    if (!list.length) {
      el.innerHTML = `
        <div class="empty-state">
          <strong>No saved cards yet</strong>
          <p>Save a writer card to switch back to their name, title, and portrait later in one tap.</p>
        </div>`;
      return;
    }
    el.innerHTML = '';
    list.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'saved-row';
      const initials = (item.name || 'J').split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase();
      const av = item.thumb
        ? `<img class="saved-av" src="${item.thumb}" alt="" />`
        : `<div class="saved-av">${initials}</div>`;
      row.innerHTML = `
        <button type="button" class="saved-main">
          ${av}
          <span class="saved-info">
            <strong>${esc(item.name || 'Untitled')}</strong>
            <span>${esc(item.title || '')}</span>
          </span>
        </button>
        <button type="button" class="saved-del" aria-label="Remove ${esc(item.name || 'writer')}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
        </button>`;
      row.querySelector('.saved-main').addEventListener('click', () => {
        state.author = { ...window.JP_AUTH_DEFAULTS, ...item.data };
        state.template = 'author';
        if (state.author.photoDataUrl) {
          loadImage(state.author.photoDataUrl, (i) => {
            rawUserImg = i;
            applyBackdropThreshold(state.author.bgThreshold, true);
            syncUI();
            saveState();
            pushHistory(true);
          });
        } else {
          rawUserImg = null;
          processedUserImg = null;
          syncUI();
          saveState();
          pushHistory(true);
          scheduleRender();
        }
        toast(`Loaded ${item.name || 'writer'}`);
      });
      row.querySelector('.saved-del').addEventListener('click', () => {
        setSaved(getSaved().filter((_, i) => i !== idx));
        renderSavedList();
        toast('Removed saved card');
      });
      el.appendChild(row);
    });
  }

  function saveCurrentAuthor() {
    const img = assets.author;
    let thumb = null;
    if (img) {
      const c = document.createElement('canvas');
      c.width = 80;
      c.height = 80;
      const g = c.getContext('2d');
      const sc = Math.max(80 / img.naturalWidth, 80 / img.naturalHeight);
      g.drawImage(img, (80 - img.naturalWidth * sc) / 2, 0, img.naturalWidth * sc, img.naturalHeight * sc);
      thumb = c.toDataURL('image/jpeg', 0.72);
    }
    const snap = { ...state.author };
    if (snap.photoDataUrl && snap.photoDataUrl.length > 350_000) snap.photoDataUrl = null;
    const list = getSaved();
    list.unshift({ name: state.author.name, title: state.author.title, thumb, data: snap });
    setSaved(list.slice(0, 12));
    renderSavedList();
    toast(`Saved ${state.author.name || 'writer'}`);
  }

  /* ── Export & Native Mobile Share ── */
  function slug(s) {
    return String(s || 'poster').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'poster';
  }

  function buildFilename() {
    return state.template === 'author'
      ? `jewel-author-${slug(state.author.name)}-${slug(state.author.title)}.png`
      : 'jewel-literary-call-for-submissions.png';
  }

  function canNativeShareFile() {
    if (!navigator.canShare || !navigator.share) return false;
    try {
      const f = new File([new Uint8Array([0])], 'test.png', { type: 'image/png' });
      return navigator.canShare({ files: [f] });
    } catch (_) {
      return false;
    }
  }

  async function exportPoster() {
    renderNow();
    const filename = buildFilename();
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) return toast('Could not generate PNG.');

    // On mobile phones supporting native Web Share with files, open the Share Sheet directly!
    if (isMobile() && canNativeShareFile()) {
      try {
        const file = new File([blob], filename, { type: 'image/png' });
        await navigator.share({ files: [file], title: 'Jewel Literary Magazine Poster' });
        toast('Poster ready to share');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // Fallback to direct download if share fails
      }
    }

    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    toast('Exported 2160 × 2700 PNG');
  }

  async function copyPoster() {
    renderNow();
    try {
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      toast('Copied 2160 × 2700 PNG');
    } catch (_) {
      toast('Clipboard copy unavailable — use Export PNG');
    }
  }

  /* ── Canvas Hit-Testing, Hover Highlight, 1-Finger Drag & 2-Finger Pinch ── */
  function toLogical(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * window.JP_W,
      y: ((clientY - r.top) / r.height) * window.JP_H,
    };
  }

  function findZoneAt(pt) {
    for (let i = 0; i < lastLayout.zones.length; i++) {
      const z = lastLayout.zones[i];
      if (pt.x >= z.x && pt.x <= z.x + z.w && pt.y >= z.y && pt.y <= z.y + z.h) {
        return z;
      }
    }
    return null;
  }

  function showZoneRing(z) {
    if (!z) {
      zoneRing.classList.remove('visible');
      return;
    }
    zoneRing.style.left = `${(z.x / window.JP_W) * 100}%`;
    zoneRing.style.top = `${(z.y / window.JP_H) * 100}%`;
    zoneRing.style.width = `${(z.w / window.JP_W) * 100}%`;
    zoneRing.style.height = `${(z.h / window.JP_H) * 100}%`;
    zonePill.textContent = z.label;
    // Flip label inside top edge if near top of poster
    zonePill.style.top = z.y < 110 ? '6px' : '-26px';
    zonePill.style.left = z.x > 740 ? 'auto' : '0';
    zonePill.style.right = z.x > 740 ? '0' : 'auto';
    zoneRing.classList.add('visible');
  }

  function setupCanvasGestures() {
    const pointers = new Map();
    let downPt = null;
    let draggingPortrait = false;
    let moved = false;
    let startOx = 0, startOy = 0;
    let pinchStartDist = 0, pinchStartZoom = 1;

    canvas.addEventListener('pointermove', (e) => {
      if (pointers.size === 0 && e.pointerType === 'mouse') {
        const z = findZoneAt(toLogical(e.clientX, e.clientY));
        showZoneRing(z);
        return;
      }
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2-finger pinch-to-zoom on Author Feature!
      if (pointers.size === 2 && state.template === 'author') {
        const [p1, p2] = Array.from(pointers.values());
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (pinchStartDist > 0) {
          const next = Math.max(0.7, Math.min(2.4, pinchStartZoom * (dist / pinchStartDist)));
          state.author.zoom = Math.round(next * 100) / 100;
          $('photoZoom').value = state.author.zoom;
          $('zoomVal').textContent = `${state.author.zoom.toFixed(2)}×`;
          moved = true;
          scheduleRender();
        }
        return;
      }

      if (draggingPortrait && downPt) {
        const dx = e.clientX - downPt.x;
        const dy = e.clientY - downPt.y;
        if (Math.hypot(dx, dy) > 6) moved = true;
        if (moved) {
          showZoneRing(null);
          const rect = canvas.getBoundingClientRect();
          const scale = window.JP_W / (rect.width || 1);
          state.author.offsetX = Math.max(-1.6, Math.min(1.6, startOx + (dx * scale) / 260));
          state.author.offsetY = Math.max(-1.6, Math.min(1.6, startOy + (dy * scale) / 260));
          scheduleRender();
        }
      }
    });

    canvas.addEventListener('pointerleave', () => {
      if (pointers.size === 0) showZoneRing(null);
    });

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;

      if (pointers.size === 2 && state.template === 'author') {
        const [p1, p2] = Array.from(pointers.values());
        pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        pinchStartZoom = state.author.zoom || 1;
        draggingPortrait = false;
        showZoneRing(null);
        return;
      }

      downPt = { x: e.clientX, y: e.clientY };
      const pt = toLogical(e.clientX, e.clientY);
      const z = findZoneAt(pt);

      if (state.template === 'author' && (!z || z.isPortrait)) {
        draggingPortrait = true;
        startOx = state.author.offsetX || 0;
        startOy = state.author.offsetY || 0;
        canvas.classList.add('dragging');
      } else {
        draggingPortrait = false;
      }
    });

    const release = (e) => {
      const wasSingle = pointers.size === 1;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchStartDist = 0;

      if (draggingPortrait) {
        draggingPortrait = false;
        canvas.classList.remove('dragging');
        if (moved) {
          saveState();
          pushHistory(true);
        }
      }

      // Crisp tap (minimal movement) -> jump directly to that poster zone's editor input!
      if (wasSingle && !moved && downPt) {
        const z = findZoneAt(toLogical(e.clientX, e.clientY));
        if (z) {
          showZoneRing(z);
          focusZone(z);
          setTimeout(() => showZoneRing(null), 650);
        }
      }
      if (pointers.size === 0) downPt = null;
    };

    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    canvas.addEventListener('wheel', (e) => {
      if (state.template !== 'author') return;
      e.preventDefault();
      const next = Math.max(0.7, Math.min(2.4, (state.author.zoom || 1) + (e.deltaY < 0 ? 0.05 : -0.05)));
      state.author.zoom = Math.round(next * 100) / 100;
      $('photoZoom').value = state.author.zoom;
      $('zoomVal').textContent = `${state.author.zoom.toFixed(2)}×`;
      saveState();
      pushHistory(false);
      scheduleRender();
    }, { passive: false });

    // File drag-and-drop anywhere on stage
    const stage = $('dropStage');
    ['dragenter', 'dragover'].forEach((t) => stage.addEventListener(t, (e) => {
      e.preventDefault();
      stage.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach((t) => stage.addEventListener(t, (e) => {
      e.preventDefault();
      if (t === 'drop' || !stage.contains(e.relatedTarget)) stage.classList.remove('dragover');
    }));
    stage.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handlePhotoFile(file);
    });
  }

  /* ═════════════════════════════════════════════════════════════════════════
     APPLE-FLUID MOBILE BOTTOM SHEET (Spring physics, velocity handoff,
     momentum projection, interruptibility, rubber-banding, reduced motion)
     ═════════════════════════════════════════════════════════════════════════ */
  const isMobile = () => window.matchMedia('(max-width: 899px)').matches;
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sheet = (function createSheetController() {
    let y = 0;            // current translateY px (0 = expanded, positive = lower)
    let vel = 0;          // px/s
    let targetY = 0;
    let springRaf = null;
    let detent = 'half';
    let dragging = false;
    let startClientY = 0;
    let startSheetY = 0;
    const hist = [];

    function sheetHeight() {
      return inspector.getBoundingClientRect().height || window.innerHeight * 0.82;
    }

    function detents() {
      const h = sheetHeight();
      return {
        expanded: 0,
        half: Math.round(h * 0.48),
        compact: Math.max(0, Math.round(h - 82)),
      };
    }

    function applyTransform(val) {
      y = val;
      inspector.style.transform = `translate3d(0, ${val.toFixed(1)}px, 0)`;
    }

    function rubberband(overshoot, dim) {
      const c = 0.52;
      return (overshoot * dim * c) / (dim + c * Math.abs(overshoot));
    }

    function project(v, decel = 0.994) {
      return (v / 1000) * decel / (1 - decel);
    }

    function stopSpring() {
      if (springRaf) {
        cancelAnimationFrame(springRaf);
        springRaf = null;
      }
    }

    function animateTo(destY, initVel = 0) {
      stopSpring();
      targetY = destY;
      if (prefersReducedMotion()) {
        vel = 0;
        applyTransform(destY);
        return;
      }
      // Critically-damped by default; mild natural settle when flicked with momentum
      const response = 0.32;
      const dampingRatio = Math.abs(initVel) > 280 ? 0.86 : 1.0;
      const omega = (2 * Math.PI) / response;
      const stiffness = omega * omega;
      const damping = 2 * dampingRatio * omega;
      vel = initVel;
      let lastT = performance.now();

      const tick = (now) => {
        const dt = Math.min(0.032, (now - lastT) / 1000);
        lastT = now;
        const disp = y - targetY;
        const accel = -stiffness * disp - damping * vel;
        vel += accel * dt;
        const nextY = y + vel * dt;
        applyTransform(nextY);
        if (Math.abs(nextY - targetY) < 0.45 && Math.abs(vel) < 6) {
          applyTransform(targetY);
          vel = 0;
          springRaf = null;
          return;
        }
        springRaf = requestAnimationFrame(tick);
      };
      springRaf = requestAnimationFrame(tick);
    }

    function snapTo(name, initVel = 0) {
      if (!isMobile()) {
        inspector.style.transform = '';
        appRoot.classList.remove('sheet-compact');
        return;
      }
      const d = detents();
      detent = name in d ? name : 'half';
      appRoot.classList.toggle('sheet-compact', detent === 'compact');
      animateTo(d[detent], initVel);
    }

    function onDragStart(e) {
      if (!isMobile()) return;
      stopSpring(); // Interruptible at any instant!
      dragging = true;
      startClientY = e.clientY;
      startSheetY = y;
      hist.length = 0;
      hist.push({ y: e.clientY, t: performance.now() });
      e.currentTarget.setPointerCapture(e.pointerId);
    }

    function onDragMove(e) {
      if (!dragging) return;
      const d = detents();
      const raw = startSheetY + (e.clientY - startClientY);
      const h = sheetHeight();
      let clamped = raw;
      if (raw < d.expanded) clamped = d.expanded + rubberband(raw - d.expanded, h);
      else if (raw > d.compact) clamped = d.compact + rubberband(raw - d.compact, h);
      applyTransform(clamped);

      const now = performance.now();
      hist.push({ y: e.clientY, t: now });
      while (hist.length > 5 && now - hist[0].t > 90) hist.shift();
    }

    function onDragEnd() {
      if (!dragging) return;
      dragging = false;
      let releaseV = 0;
      if (hist.length >= 2) {
        const first = hist[0];
        const last = hist[hist.length - 1];
        const dt = (last.t - first.t) / 1000;
        if (dt > 0.005) releaseV = (last.y - first.y) / dt;
      }
      // Tap without drag toggles between half & compact
      if (Math.abs(y - startSheetY) < 6 && Math.abs(releaseV) < 80) {
        snapTo(detent === 'half' ? 'expanded' : detent === 'expanded' ? 'compact' : 'half');
        return;
      }
      const projected = y + project(releaseV);
      const d = detents();
      const entries = Object.entries(d);
      let best = entries[0][0];
      let bestDist = Infinity;
      entries.forEach(([name, pos]) => {
        const dist = Math.abs(projected - pos);
        if (dist < bestDist) { bestDist = dist; best = name; }
      });
      snapTo(best, releaseV);
    }

    sheetHandle.addEventListener('pointerdown', onDragStart);
    sheetHandle.addEventListener('pointermove', onDragMove);
    sheetHandle.addEventListener('pointerup', onDragEnd);
    sheetHandle.addEventListener('pointercancel', onDragEnd);
    sheetHandle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        snapTo(detent === 'compact' ? 'half' : detent === 'half' ? 'expanded' : 'compact');
      }
    });

    window.addEventListener('resize', () => {
      if (isMobile()) {
        const d = detents();
        applyTransform(d[detent]);
      } else {
        stopSpring();
        inspector.style.transform = '';
        appRoot.classList.remove('sheet-compact');
      }
    });

    return {
      snapTo,
      currentDetent: () => detent,
      init() {
        if (isMobile()) {
          const d = detents();
          detent = 'half';
          applyTransform(d.half);
        }
      },
    };
  })();

  /* ── Boot & Event Wiring ── */
  function init() {
    loadState();

    // Compact button label on mobile (Share when Web Share API is available, else Export)
    if (isMobile()) {
      $('exportLabel').textContent = canNativeShareFile() ? 'Share' : 'Export';
    }

    // Template switcher
    document.querySelectorAll('[data-template]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.template === btn.dataset.template) return;
        state.template = btn.dataset.template;
        syncUI();
        saveState();
        pushHistory(true);
        scheduleRender();
      });
    });

    // Inspector category tabs
    document.querySelectorAll('.itab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        const alreadyActive = btn.classList.contains('active');
        if (isMobile()) {
          if (alreadyActive && sheet.currentDetent() !== 'compact') {
            sheet.snapTo('compact');
            return;
          }
          if (sheet.currentDetent() === 'compact') {
            sheet.snapTo('half');
          }
        }
        setActiveTab(target);
      });
    });

    // Submissions bindings
    bindInput('sMain1', (v) => { state.sub.main1 = v; });
    bindInput('sMain2', (v) => { state.sub.main2 = v; });
    bindInput('sStamp', (v) => { state.sub.stamp = v; });
    bindInput('sAcceptHead', (v) => { state.sub.acceptHead = v; });
    bindInput('sAcceptList', (v) => { state.sub.acceptList = v; });
    bindInput('sGuideHead', (v) => { state.sub.guideHead = v; });
    bindInput('sGuideList', (v) => { state.sub.guideList = v; });
    bindInput('sEmail', (v) => { state.sub.email = v; });
    bindInput('sLimits', (v) => { state.sub.limits = v; });
    bindInput('sSubHead', (v) => { state.sub.subHead = v; });
    bindInput('sSubVal', (v) => { state.sub.subVal = v; });
    bindInput('sFooter', (v) => { state.sub.footer = v; });

    $('resetSubBtn').addEventListener('click', () => {
      state.sub = { ...window.JP_SUB_DEFAULTS };
      syncUI();
      saveState();
      pushHistory(true);
      scheduleRender();
      toast('Reset to default guidelines');
    });

    // Author text bindings
    bindInput('aName', (v) => { state.author.name = v; });
    bindInput('aTitle', (v) => { state.author.title = v; });
    bindInput('aStamp', (v) => { state.author.stamp = v; });
    bindInput('aHandle', (v) => { state.author.handle = v; });
    bindInput('aColumn', (v) => { state.author.column = v; });
    bindInput('aSpotlight', (v) => { state.author.spotlight = v; });
    bindInput('aCta', (v) => { state.author.cta = v; });
    bindInput('aRole', (v) => { state.author.role = v; });
    bindInput('aColName', (v) => { state.author.colName = v; });

    document.querySelectorAll('[data-titlefont]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.author.titleFont = btn.dataset.titlefont;
        syncUI();
        saveState();
        pushHistory(true);
        scheduleRender();
      });
    });

    // One-tap Genre Presets
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = window.JP_GENRE_PRESETS[btn.dataset.preset];
        if (!p) return;
        state.author.column = p.column;
        state.author.stamp = p.stamp;
        state.author.spotlight = p.spotlight;
        state.author.role = p.role;
        state.author.colName = p.colName;
        syncUI();
        saveState();
        pushHistory(true);
        scheduleRender();
        toast(`Applied ${p.label} preset`);
      });
    });

    // Portrait controls
    const pd = $('photoDrop');
    pd.addEventListener('click', () => $('photoInput').click());
    pd.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('photoInput').click(); }
    });
    $('photoInput').addEventListener('change', (e) => {
      if (e.target.files?.[0]) handlePhotoFile(e.target.files[0]);
      e.target.value = '';
    });

    document.querySelectorAll('[data-shape]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.author.shape = btn.dataset.shape;
        syncUI();
        saveState();
        pushHistory(true);
        scheduleRender();
      });
    });

    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.author.filter = btn.dataset.filter;
        syncUI();
        saveState();
        pushHistory(true);
        scheduleRender();
      });
    });

    $('photoZoom').addEventListener('input', (e) => {
      state.author.zoom = parseFloat(e.target.value);
      $('zoomVal').textContent = `${state.author.zoom.toFixed(2)}×`;
      saveState();
      pushHistory(false);
      scheduleRender();
    });

    $('outlineWidth').addEventListener('input', (e) => {
      state.author.outlineWidth = parseInt(e.target.value, 10);
      $('outlineVal').textContent = `${state.author.outlineWidth} px`;
      saveState();
      pushHistory(false);
      scheduleRender();
    });

    let bgDebounce = null;
    $('bgThreshold').addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      state.author.bgThreshold = val;
      $('bgThreshVal').textContent = val > 0 ? `${val}%` : 'Off';
      if (val > 0 && state.author.shape !== 'cutout') {
        state.author.shape = 'cutout';
        document.querySelectorAll('[data-shape]').forEach((b) => {
          b.classList.toggle('active', b.dataset.shape === 'cutout');
        });
      }
      clearTimeout(bgDebounce);
      bgDebounce = setTimeout(() => {
        applyBackdropThreshold(val, true);
        saveState();
        pushHistory(false);
      }, 45);
    });

    $('resetPhotoBtn').addEventListener('click', () => {
      state.author.zoom = 1;
      state.author.offsetX = 0;
      state.author.offsetY = 0;
      syncUI();
      saveState();
      pushHistory(true);
      scheduleRender();
    });

    $('centerPhotoBtn').addEventListener('click', () => {
      state.author.offsetX = 0;
      state.author.offsetY = 0;
      saveState();
      pushHistory(true);
      scheduleRender();
      toast('Centered portrait');
    });

    $('useSampleBtn').addEventListener('click', () => {
      rawUserImg = null;
      processedUserImg = null;
      state.author.photoDataUrl = null;
      state.author.shape = 'cutout';
      state.author.bgThreshold = 0;
      state.author.zoom = 1;
      state.author.offsetX = 0;
      state.author.offsetY = 0;
      syncUI();
      saveState();
      pushHistory(true);
      scheduleRender();
      toast('Restored sample cutout');
    });

    $('clearAuthorBtn').addEventListener('click', () => {
      state.author.name = '';
      state.author.title = '';
      syncUI();
      saveState();
      pushHistory(true);
      scheduleRender();
      $('aName').focus();
    });

    $('saveAuthorBtn').addEventListener('click', saveCurrentAuthor);

    // Guides toggle
    $('guideToggleBtn').addEventListener('click', () => {
      showGuides = !showGuides;
      $('guideToggleBtn').setAttribute('aria-pressed', showGuides);
      posterShell.classList.toggle('show-guides', showGuides);
      syncGuidesOverlay();
    });

    // History & Export
    $('undoBtn').addEventListener('click', undo);
    $('redoBtn').addEventListener('click', redo);
    $('exportBtn').addEventListener('click', exportPoster);
    $('copyBtn').addEventListener('click', copyPoster);

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'e') {
        e.preventDefault();
        exportPoster();
      } else if (k === 'z' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    });

    // Exact 4:5 poster-shell sizing (zero letterbox bars or Safari flex-aspect quirks)
    const stageInner = document.querySelector('.canvas-stage-inner');
    const fitPosterShell = () => {
      if (!stageInner) return;
      const rect = stageInner.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const ratio = window.JP_W / window.JP_H; // 0.8
      let w = rect.width;
      let h = w / ratio;
      if (h > rect.height) {
        h = rect.height;
        w = h * ratio;
      }
      posterShell.style.width = `${Math.floor(w)}px`;
      posterShell.style.height = `${Math.floor(h)}px`;
    };
    if (window.ResizeObserver && stageInner) {
      new ResizeObserver(fitPosterShell).observe(stageInner);
    }
    window.addEventListener('resize', fitPosterShell);
    fitPosterShell();

    setupCanvasGestures();

    if (state.author.photoDataUrl) {
      loadImage(state.author.photoDataUrl, (i) => {
        rawUserImg = i;
        applyBackdropThreshold(state.author.bgThreshold || 0, true);
        updatePhotoCard();
      });
    }

    syncUI();
    renderSavedList();
    sheet.init();
    pushHistory(true);
    scheduleRender();
    if (document.fonts && document.fonts.load) {
      Promise.all([
        document.fonts.load('900 96px "Montserrat"'),
        document.fonts.load('800 96px "Playfair Display"'),
        document.fonts.load('700 96px "Oswald"'),
      ]).then(() => scheduleRender()).catch(() => {});
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => scheduleRender());
    }
  }

  init();
})();
