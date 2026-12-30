/* ═══════════════════════════════════════════════════════════════════════════
   JEWEL PRESS — Torn-Paper Collage Renderer (2160 × 2700 @ 2× PNG)
   Preserves exact zine collage craft for both Call for Submissions and
   Author Feature posters, adds portrait sticker mask styles (Cutout,
   Torn Paper, Arch, Circle), and exposes logical hit zones for direct
   tap-on-poster editing.
   ═══════════════════════════════════════════════════════════════════════════ */

'use strict';

window.JP_W = 1080;
window.JP_H = 1350;
window.JP_DPR = 2;

window.JP_SUB_DEFAULTS = {
  acceptHead: 'WHAT WE ACCEPT:',
  acceptList: 'POETRY\nFICTION\nNONFICTION',
  main1: 'CALL FOR',
  main2: 'SUBMISSIONS',
  stamp: 'OPEN',
  guideHead: 'GUIDELINES:',
  guideList: 'Brief cover letter\nWord count (prose) or\npoem count\nShort author bio & headshot',
  email: 'jewelliterarymagazine@gmail.com',
  limits: 'MAX 3 POEMS\nMAX 4,000 WORDS (PROSE)',
  subHead: 'SUBJECT:',
  subVal: '“Genre + Submission”',
  footer: '@JewelLitMag',
};

window.JP_AUTH_DEFAULTS = {
  column: 'READ',
  title: 'SCALE THEORY',
  titleFont: 'sans',
  stamp: 'POEM',
  spotlight: '',
  cta: '',
  role: 'FEATURED POET',
  name: 'JOSHUA UMAHI',
  colName: '',
  handle: '@JewelLitMag',
  filter: 'bw',
  shape: 'cutout',
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  outlineWidth: 12,
  bgThreshold: 0,
  photoDataUrl: null,
};

window.JP_GENRE_PRESETS = {
  poetry: {
    label: 'Poetry',
    column: 'READ',
    stamp: 'POEM',
    spotlight: '',
    role: 'FEATURED POET',
    colName: '',
  },
  fiction: {
    label: 'Fiction',
    column: 'READ',
    stamp: 'STORY',
    spotlight: '',
    role: 'FEATURED WRITER',
    colName: '',
  },
  nonfiction: {
    label: 'Nonfiction',
    column: 'READ',
    stamp: 'ESSAY',
    spotlight: '',
    role: 'FEATURED ESSAYIST',
    colName: '',
  },
  interview: {
    label: 'Interview',
    column: 'READ',
    stamp: 'Q&A',
    spotlight: '',
    role: 'FEATURED GUEST',
    colName: '',
  },
};

(function () {
  const W = window.JP_W;
  const H = window.JP_H;
  const DPR = window.JP_DPR;

  const FONT_COND = '"Oswald", "Anton", "Arial Narrow", sans-serif';
  const FONT_DISP = '"Oswald", "Bebas Neue", "Anton", sans-serif';
  const FONT_SERIF = '"Playfair Display", Georgia, serif';
  const FONT_SANS = '"Montserrat", system-ui, sans-serif';

  function makeRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  let _grain = null;
  function getGrain() {
    if (_grain) return _grain;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    const d = g.createImageData(256, 256);
    const rand = makeRand(91827);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = rand() > 0.5 ? 255 : 0;
      d.data[i] = v;
      d.data[i + 1] = v;
      d.data[i + 2] = v;
      d.data[i + 3] = Math.floor(rand() * 255);
    }
    g.putImageData(d, 0, 0);
    _grain = c;
    return c;
  }

  function drawHalftoneZone(ctx, cx, cy, rx, ry, angleDeg, seed, maxR = 4.1, spacing = 12.5, alpha = 0.52) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.fillStyle = `rgba(38, 44, 52, ${alpha})`;
    const rand = makeRand(seed);
    for (let y = -ry; y <= ry; y += spacing) {
      const rowOff = (Math.round(y / spacing) % 2) * (spacing * 0.5);
      for (let x = -rx; x <= rx; x += spacing) {
        const px = x + rowOff;
        const d = Math.hypot(px / rx, y / ry);
        if (d > 1.02) continue;
        const falloff = Math.max(0, 1 - d * d);
        const r = maxR * (0.28 + 0.72 * falloff) * (0.85 + rand() * 0.25);
        if (r < 0.7) continue;
        ctx.beginPath();
        ctx.arc(px, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function traceTornEdge(ctx, pts, rand, jitter = 7, step = 11, moveToFirst = true) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const segs = Math.max(2, Math.round(dist / step));
      const nx = -(y1 - y0) / (dist || 1);
      const ny = (x1 - x0) / (dist || 1);
      for (let k = i === 0 ? 0 : 1; k <= segs; k++) {
        const t = k / segs;
        const j = k === 0 || k === segs ? 0 : (rand() - 0.5) * 2 * jitter;
        const px = x0 + (x1 - x0) * t + nx * j;
        const py = y0 + (y1 - y0) * t + ny * j;
        if (moveToFirst && i === 0 && k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
  }

  function drawTornStrip(ctx, x, y, w, h, fill, angleDeg, seed, jitter = 5.4, shadow = true) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((angleDeg * Math.PI) / 180);
    const hw = w / 2;
    const hh = h / 2;

    const buildPath = (rFn) => {
      ctx.beginPath();
      traceTornEdge(ctx, [[-hw, -hh], [hw, -hh]], rFn, jitter * 0.78, 12, true);
      traceTornEdge(ctx, [[hw, -hh], [hw, hh]], rFn, jitter * 0.88, 10, false);
      traceTornEdge(ctx, [[hw, hh], [-hw, hh]], rFn, jitter * 0.88, 12, false);
      traceTornEdge(ctx, [[-hw, hh], [-hw, -hh]], rFn, jitter * 0.88, 10, false);
      ctx.closePath();
    };

    if (shadow) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      buildPath(makeRand(seed));
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    } else {
      buildPath(makeRand(seed));
      ctx.fillStyle = fill;
      ctx.fill();
    }

    ctx.save();
    buildPath(makeRand(seed));
    ctx.clip();
    ctx.globalAlpha = 0.055;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(-hw - 20, -hh - 20, w + 40, h + 40);
    ctx.restore();
    ctx.restore();
  }

  function drawSmoothArrow(ctx, x0, y0, cx1, cy1, cx2, cy2, x1, y1, color = '#FFFFFF', lw = 6.2) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const ang = Math.atan2(y1 - cy2, x1 - cx2);
    const headLen = 22;
    const spread = 0.56;

    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x1 - headLen * Math.cos(ang - spread), y1 - headLen * Math.sin(ang - spread));
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1 - headLen * Math.cos(ang + spread), y1 - headLen * Math.sin(ang + spread));
    ctx.stroke();
    ctx.restore();
  }

  function drawIGIcon(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = r * 0.22;
    const x = cx - r, y = cy - r, s = r * 2, rad = r * 0.54;
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + s - rad, y);
    ctx.quadraticCurveTo(x + s, y, x + s, y + rad);
    ctx.lineTo(x + s, y + s - rad);
    ctx.quadraticCurveTo(x + s, y + s, x + s - rad, y + s);
    ctx.lineTo(x + rad, y + s);
    ctx.quadraticCurveTo(x, y + s, x, y + s - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx + r * 0.5, cy - r * 0.5, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFBIcon(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    const x = cx - r, y = cy - r, s = r * 2, rad = r * 0.44;
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + s - rad, y);
    ctx.quadraticCurveTo(x + s, y, x + s, y + rad);
    ctx.lineTo(x + s, y + s - rad);
    ctx.quadraticCurveTo(x + s, y + s, x + s - rad, y + s);
    ctx.lineTo(x + rad, y + s);
    ctx.quadraticCurveTo(x, y + s, x, y + s - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0670B2';
    ctx.font = `900 ${Math.round(r * 1.95)}px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('f', cx + r * 0.14, cy + r * 0.92);
    ctx.restore();
  }

  function drawXIcon(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.86, cy - r * 0.86);
    ctx.lineTo(cx - r * 0.36, cy - r * 0.86);
    ctx.lineTo(cx + r * 0.86, cy + r * 0.86);
    ctx.lineTo(cx + r * 0.36, cy + r * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = r * 0.24;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.72, cy - r * 0.76);
    ctx.lineTo(cx - r * 0.72, cy + r * 0.76);
    ctx.stroke();
    ctx.restore();
  }

  function drawSocialRow(ctx, cx, cy, handle, color, iconR = 13, fontSz = 26) {
    ctx.save();
    const gap = iconR * 0.78;
    const iconsW = iconR * 6 + gap * 2;
    const textGap = 14;
    let sz = fontSz;
    ctx.font = `800 ${sz}px ${FONT_SANS}`;
    let tw = ctx.measureText(handle).width;
    while (sz > 16 && iconsW + textGap + tw > 316) {
      sz -= 1;
      ctx.font = `800 ${sz}px ${FONT_SANS}`;
      tw = ctx.measureText(handle).width;
    }
    const totalW = iconsW + textGap + tw;
    let x = cx - totalW / 2;
    drawIGIcon(ctx, x + iconR, cy, iconR, color);
    x += iconR * 2 + gap;
    drawFBIcon(ctx, x + iconR, cy, iconR, color);
    x += iconR * 2 + gap;
    drawXIcon(ctx, x + iconR, cy, iconR * 0.94, color);
    x += iconR * 2 + textGap;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(handle, x, cy + 1);
    ctx.restore();
  }

  function drawStraightArrow(ctx, x, y, len, color, lw = 4.6) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.moveTo(x + len - 11, y - 10);
    ctx.lineTo(x + len, y);
    ctx.lineTo(x + len - 11, y + 10);
    ctx.stroke();
    ctx.restore();
  }

  function drawDistressedText(ctx, text, x, y, font, fill, seed = 404, maxW = null, stretchY = 1) {
    ctx.save();
    ctx.font = font;
    const rawW = ctx.measureText(text).width || 1;
    let scaleX = 1;
    if (maxW && rawW > maxW) scaleX = maxW / rawW;

    const off = document.createElement('canvas');
    const tw = Math.ceil(rawW * scaleX) + 48;
    const th = Math.ceil(360 * Math.max(1, stretchY));
    off.width = tw * 2;
    off.height = th * 2;
    const og = off.getContext('2d');
    og.scale(2, 2);
    og.translate(tw / 2, th / 2);
    og.scale(scaleX, stretchY);
    og.font = font;
    og.textAlign = 'center';
    og.textBaseline = 'middle';
    og.fillStyle = fill;
    og.fillText(text, 0, 0);

    og.globalCompositeOperation = 'destination-out';
    const rand = makeRand(seed);
    const speckCount = Math.round(620 * Math.min(2, tw / 500 + 0.5));
    for (let i = 0; i < speckCount; i++) {
      const sx = (rand() - 0.5) * tw;
      const sy = (rand() - 0.5) * th * 0.72;
      const sr = 0.4 + rand() * 1.1;
      og.globalAlpha = 0.14 + rand() * 0.34;
      og.beginPath();
      og.arc(sx, sy, sr, 0, Math.PI * 2);
      og.fill();
    }
    ctx.drawImage(off, x - tw / 2, y - th / 2, tw, th);
    ctx.restore();
  }

  function drawOrangeStamp(ctx, cx, cy, r, label, angleDeg = -11, textColor = '#F7DFB8', scaleX = 0.84, scaleY = 1.08) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
    ctx.shadowBlur = 13;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ED7425';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    const og = ctx.createRadialGradient(-r * 0.28, -r * 0.3, 10, 0, 0, r * 1.15);
    og.addColorStop(0, '#FA8B3C');
    og.addColorStop(0.66, '#EC7223');
    og.addColorStop(1, '#CE5612');
    ctx.fillStyle = og;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    ctx.strokeStyle = 'rgba(255, 240, 215, 0.28)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.08;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.scale(scaleX, scaleY);
    const text = String(label || 'OPEN').toUpperCase();
    let sz = Math.round(r * 0.98);
    ctx.font = `700 ${sz}px ${FONT_DISP}`;
    while (sz > 28 && ctx.measureText(text).width > r * 1.92) {
      sz -= 3;
      ctx.font = `700 ${sz}px ${FONT_DISP}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.fillText(text, 0, 2);
    ctx.restore();

    const rand = makeRand(8812);
    ctx.fillStyle = 'rgba(255, 244, 224, 0.24)';
    for (let i = 0; i < 90; i++) {
      ctx.beginPath();
      ctx.arc((rand() - 0.5) * r * 1.9, (rand() - 0.5) * r * 1.9, 0.5 + rand() * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  }

  function drawCollageBackdrop(ctx, logoImg) {
    ctx.fillStyle = '#ECECE8';
    ctx.fillRect(0, 0, W, H);

    drawHalftoneZone(ctx, 130, 740, 260, 250, -18, 101, 4.1, 13, 0.52);
    drawHalftoneZone(ctx, 960, 680, 260, 240, 14, 102, 4.0, 13, 0.52);
    drawHalftoneZone(ctx, 485, 240, 115, 110, 8, 103, 3.6, 12, 0.45);
    drawHalftoneZone(ctx, 730, 820, 220, 110, -8, 104, 3.2, 12, 0.35);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(580, 0);
    traceTornEdge(ctx, [[580, 0], [546, 56], [492, 126], [428, 222], [385, 326], [238, 396], [82, 444], [0, 486]], makeRand(301), 9, 13, false);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#0670B2';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.055;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(0, 0, 620, 520);
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#F5F4F0';
    ctx.lineWidth = 7;
    ctx.beginPath();
    traceTornEdge(ctx, [[580, 0], [546, 56], [492, 126], [428, 222], [385, 326]], makeRand(302), 7, 13, true);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(576, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 566);
    traceTornEdge(ctx, [[W, 566], [964, 594], [872, 540], [740, 466], [568, 390], [430, 318], [462, 160], [576, 0]], makeRand(401), 10, 14, false);
    ctx.closePath();
    ctx.fillStyle = '#0D1C2C';
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(420, 0, 680, 620);
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    traceTornEdge(ctx, [[468, 174], [520, 200], [510, 276], [420, 286], [430, 210], [468, 174]], makeRand(409), 5, 11, true);
    ctx.closePath();
    ctx.fillStyle = '#ECECE8';
    ctx.fill();
    ctx.clip();
    drawHalftoneZone(ctx, 476, 240, 90, 90, 8, 108, 3.6, 11.5, 0.52);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 1038);
    traceTornEdge(ctx, [
      [0, 1038], [130, 1004], [250, 996], [368, 938], [500, 948],
      [618, 910], [774, 894], [866, 868], [978, 862], [W, 886],
    ], makeRand(501), 11, 14, false);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = '#E8C21F';
    ctx.fill();
    ctx.save();
    ctx.clip();
    const yg = ctx.createLinearGradient(0, 860, 0, H);
    yg.addColorStop(0, '#ECC92A');
    yg.addColorStop(1, '#DCB417');
    ctx.fillStyle = yg;
    ctx.fillRect(0, 840, W, H - 840);
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(0, 840, W, H - 840);
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#F2F2EF';
    ctx.beginPath();
    traceTornEdge(ctx, [[752, 858], [868, 804], [976, 818], [W, 838], [W, 886], [964, 860], [858, 868], [752, 896]], makeRand(509), 7, 13, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (logoImg) {
      const lh = 132;
      const lw = lh * (logoImg.naturalWidth / logoImg.naturalHeight);
      ctx.drawImage(logoImg, 646, 98, lw, lh);
    }
  }

  function drawNotebookShell(ctx, innerDrawFn) {
    ctx.save();
    ctx.translate(548, 578);
    ctx.rotate((2.4 * Math.PI) / 180);

    const nw = 824;
    const nh = 550;
    const x0 = -nw / 2;
    const y0 = -nh / 2;

    const buildSheet = () => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + nw, y0);
      ctx.lineTo(x0 + nw, y0 + nh - 10);
      const botPts = [
        [x0 + nw, y0 + nh - 2],
        [x0 + nw * 0.90, y0 + nh - 68],
        [x0 + nw * 0.72, y0 + nh - 92],
        [x0 + nw * 0.50, y0 + nh - 104],
        [x0 + nw * 0.28, y0 + nh - 118],
        [x0 + nw * 0.10, y0 + nh - 106],
        [x0, y0 + nh - 94],
      ];
      traceTornEdge(ctx, botPts, makeRand(2026), 7.5, 13, false);
      ctx.closePath();
    };

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;
    buildSheet();
    ctx.fillStyle = '#F2F3F0';
    ctx.fill();
    ctx.restore();

    ctx.save();
    buildSheet();
    ctx.clip();

    const pg = ctx.createLinearGradient(0, y0, 0, y0 + nh);
    pg.addColorStop(0, '#E9EEED');
    pg.addColorStop(0.25, '#F5F5F2');
    pg.addColorStop(1, '#E6EAE8');
    ctx.fillStyle = pg;
    ctx.fillRect(x0, y0, nw, nh);

    ctx.strokeStyle = 'rgba(130, 146, 160, 0.25)';
    ctx.lineWidth = 1.6;
    for (let ly = y0 + 78; ly < y0 + nh; ly += 42) {
      ctx.beginPath();
      ctx.moveTo(x0, ly);
      ctx.lineTo(x0 + nw, ly);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.045;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(x0, y0, nw, nh);
    ctx.globalAlpha = 1;

    const holes = 16;
    const startHx = x0 + 26;
    const stepH = (nw - 52) / (holes - 1);
    for (let i = 0; i < holes; i++) {
      const hx = startHx + i * stepH;
      const holeColor = i < 6 ? '#056CAE' : i === 6 ? '#DBDEDC' : '#0D1926';
      ctx.fillStyle = holeColor;
      ctx.fillRect(hx - 6.5, y0, 13, 30);
      ctx.fillRect(hx - 12, y0 + 26, 24, 24);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(hx - 12, y0 + 26, 24, 3);
    }

    innerDrawFn(ctx, { x0, y0, nw, nh }, 'inside');
    ctx.restore();

    innerDrawFn(ctx, { x0, y0, nw, nh }, 'overlay');
    ctx.restore();
  }

  /* ── Portrait Sticker Drawer (supports Cutout, Torn Paper, Arch, Circle!) ── */
  function traceStickerShape(ctx, shape, x, y, w, h, seed = 777) {
    ctx.beginPath();
    if (shape === 'circle') {
      const r = Math.min(w, h) / 2;
      ctx.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2);
    } else if (shape === 'arch') {
      const r = w / 2;
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, y + r);
      ctx.arc(x + r, y + r, r, Math.PI, 0, false);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
    } else {
      // Torn paper polaroid silhouette
      const rand = makeRand(seed);
      traceTornEdge(ctx, [[x, y], [x + w, y]], rand, 6, 14, true);
      traceTornEdge(ctx, [[x + w, y], [x + w, y + h]], rand, 6, 14, false);
      traceTornEdge(ctx, [[x + w, y + h], [x, y + h]], rand, 6, 14, false);
      traceTornEdge(ctx, [[x, y + h], [x, y]], rand, 6, 14, false);
      ctx.closePath();
    }
  }

  function applyToneFilter(ctx, filter) {
    if (filter === 'bw') ctx.filter = 'grayscale(100%) contrast(1.12) brightness(1.03)';
    else if (filter === 'warm') ctx.filter = 'sepia(28%) contrast(1.08) saturate(1.05)';
    else ctx.filter = 'contrast(1.04) saturate(1.05)';
  }

  function drawAuthorPortrait(ctx, img, a, hasLeftStrips = false) {
    const shape = a.shape || 'cutout';
    const outlinePx = a.outlineWidth ?? 12;
    const zoom = a.zoom || 1;
    const ox = a.offsetX || 0;
    const oy = a.offsetY || 0;
    // Shift portrait cleanly left-of-center when left strips are hidden so right-side strips never cut across the photo!
    const centerX = hasLeftStrips ? W * 0.495 : W * 0.325;

    if (shape === 'cutout') {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const scale = ((hasLeftStrips ? 700 : 680) / ih) * zoom;
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (hasLeftStrips ? W * 0.495 : W * 0.345) - dw / 2 + ox * 260;
      const dy = H + 4 - dh + oy * 260;

      if (outlinePx > 0) {
        const pad = Math.ceil(outlinePx + 24);
        const off = document.createElement('canvas');
        off.width = Math.ceil(dw + pad * 2);
        off.height = Math.ceil(dh + pad * 2);
        const og = off.getContext('2d');

        const sil = document.createElement('canvas');
        sil.width = off.width;
        sil.height = off.height;
        const sg = sil.getContext('2d');
        sg.drawImage(img, pad, pad, dw, dh);
        sg.globalCompositeOperation = 'source-in';
        sg.fillStyle = '#FFFFFF';
        sg.fillRect(0, 0, sil.width, sil.height);

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        const steps = 20;
        for (let i = 0; i < steps; i++) {
          const ang = (i / steps) * Math.PI * 2;
          og.drawImage(sil, Math.cos(ang) * outlinePx, Math.sin(ang) * outlinePx);
        }
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          og.drawImage(sil, Math.cos(ang) * (outlinePx * 0.55), Math.sin(ang) * (outlinePx * 0.55));
        }
        og.drawImage(sil, 0, 0);
        ctx.drawImage(off, dx - pad, dy - pad);
        ctx.restore();
      }

      ctx.save();
      applyToneFilter(ctx, a.filter || 'bw');
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
      return { x: dx, y: dy, w: dw, h: dh };
    }

    // Shaped sticker frames (Torn Paper / Arch / Circle) — lets ANY regular photo look great!
    const fw = shape === 'circle' ? (hasLeftStrips ? 540 : 492) : (hasLeftStrips ? 510 : 464);
    const fh = shape === 'circle' ? (hasLeftStrips ? 540 : 492) : (hasLeftStrips ? 620 : 570);
    const fx = centerX - fw / 2;
    const fy = shape === 'circle' ? (hasLeftStrips ? 688 : 746) : (hasLeftStrips ? 668 : 706);
    const pad = Math.max(8, outlinePx + 4);

    ctx.save();
    ctx.translate(fx + fw / 2, fy + fh / 2);
    if (shape === 'torn') ctx.rotate((-1.4 * Math.PI) / 180);
    ctx.translate(-(fx + fw / 2), -(fy + fh / 2));

    // White die-cut backing
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    traceStickerShape(ctx, shape, fx - pad, fy - pad, fw + pad * 2, fh + pad * 2, 778);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Clipped photo inside shape
    ctx.save();
    traceStickerShape(ctx, shape, fx, fy, fw, fh, 777);
    ctx.clip();
    ctx.fillStyle = '#D8DCE0';
    ctx.fillRect(fx, fy, fw, fh);

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const cover = Math.max(fw / iw, fh / ih) * zoom;
    const dw = iw * cover;
    const dh = ih * cover;
    const dx = fx + (fw - dw) / 2 + ox * 240;
    const dy = fy + (fh - dh) * 0.22 + oy * 240;
    applyToneFilter(ctx, a.filter || 'bw');
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    ctx.restore();

    return { x: fx, y: fy, w: fw, h: fh };
  }

  /* ── Render Call for Submissions ── */
  function renderSubmissions(ctx, s, assets) {
    drawCollageBackdrop(ctx, assets.logo);

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 28px ${FONT_SANS}`;
    ctx.fillText(s.acceptHead || 'WHAT WE ACCEPT:', 96, 94);
    const acceptItems = String(s.acceptList || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 4);
    ctx.font = `700 26px ${FONT_SANS}`;
    acceptItems.forEach((item, i) => {
      const ay = 132 + i * 31;
      ctx.beginPath();
      ctx.arc(106, ay + 13, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(item, 124, ay);
    });
    ctx.restore();

    drawSmoothArrow(ctx, 164, 236, 178, 286, 250, 224, 278, 278, '#FFFFFF', 6.5);

    drawNotebookShell(ctx, (c, { y0 }, pass) => {
      if (pass === 'inside') {
        drawDistressedText(c, (s.main1 || 'CALL FOR').toUpperCase(), -96, y0 + 188, `700 162px ${FONT_COND}`, '#0B0D0F', 111, 460);
        drawDistressedText(c, (s.main2 || 'SUBMISSIONS').toUpperCase(), -12, y0 + 350, `700 166px ${FONT_COND}`, '#0B0D0F', 222, 690);
      } else {
        drawOrangeStamp(c, 248, y0 + 206, 98, s.stamp || 'OPEN', -11, '#F7DFB8', 0.84, 1.08);
      }
    });

    if (assets.books) {
      const bx = 224, by = 736, bw = 648;
      const bh = bw * (assets.books.naturalHeight / assets.books.naturalWidth);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(assets.books, bx, by, bw, bh);
      ctx.restore();
    }

    drawTornStrip(ctx, 84, 976, 378, 186, '#FAF1C7', -1.8, 701, 5.5, true);
    ctx.save();
    ctx.translate(84 + 378 / 2, 976 + 186 / 2);
    ctx.rotate((-1.8 * Math.PI) / 180);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#111417';
    ctx.font = `800 24px ${FONT_SANS}`;
    ctx.fillText(s.guideHead || 'GUIDELINES:', -162, -64);
    const gLines = String(s.guideList || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 5);
    ctx.font = `600 20.5px ${FONT_SANS}`;
    let gy = -28;
    gLines.forEach((ln) => {
      const isCont = /^poem\s+/i.test(ln);
      if (!isCont) {
        ctx.beginPath();
        ctx.arc(-154, gy + 11, 3.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillText(ln, -138, gy);
      gy += 27;
    });
    ctx.restore();

    drawTornStrip(ctx, 86, 1180, 412, 92, '#EE7527', -0.8, 702, 5.2, true);
    ctx.save();
    ctx.translate(86 + 412 / 2, 1180 + 92 / 2);
    ctx.rotate((-0.8 * Math.PI) / 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let emSz = 22.5;
    ctx.font = `700 ${emSz}px ${FONT_SANS}`;
    while (emSz > 14 && ctx.measureText(s.email || '').width > 372) {
      emSz -= 0.5;
      ctx.font = `700 ${emSz}px ${FONT_SANS}`;
    }
    ctx.fillStyle = '#FAF2D8';
    ctx.fillText(s.email || 'jewelliterarymagazine@gmail.com', 0, 2);
    ctx.restore();

    const rx = 640, rw = 358;
    drawTornStrip(ctx, rx, 982, rw, 94, '#FAF1C7', -0.6, 801, 5.2, true);
    ctx.save();
    ctx.translate(rx + rw / 2, 982 + 94 / 2);
    ctx.rotate((-0.6 * Math.PI) / 180);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111417';
    const limLines = String(s.limits || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 2);
    limLines.forEach((ln, i) => {
      let sz = 22;
      ctx.font = `800 ${sz}px ${FONT_SANS}`;
      while (sz > 14 && ctx.measureText(ln).width > rw - 38) {
        sz -= 0.5;
        ctx.font = `800 ${sz}px ${FONT_SANS}`;
      }
      ctx.fillText(ln, -rw / 2 + 20, limLines.length === 1 ? 0 : i === 0 ? -15 : 16);
    });
    ctx.restore();

    drawTornStrip(ctx, rx, 1084, rw, 94, '#0D1C2C', -0.4, 802, 5.2, true);
    ctx.save();
    ctx.translate(rx + rw / 2, 1084 + 94 / 2);
    ctx.rotate((-0.4 * Math.PI) / 180);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E8C228';
    ctx.font = `800 23px ${FONT_SANS}`;
    ctx.fillText(s.subHead || 'SUBJECT:', -rw / 2 + 22, -16);
    ctx.fillStyle = '#FAF6E8';
    let svSz = 22;
    ctx.font = `700 ${svSz}px ${FONT_SANS}`;
    while (svSz > 14 && ctx.measureText(s.subVal || '').width > rw - 42) {
      svSz -= 0.5;
      ctx.font = `700 ${svSz}px ${FONT_SANS}`;
    }
    ctx.fillText(s.subVal || '“Genre + Submission”', -rw / 2 + 22, 17);
    ctx.restore();

    drawTornStrip(ctx, rx, 1184, rw, 94, '#0670B2', -0.3, 803, 5.2, true);
    ctx.save();
    ctx.translate(rx + rw / 2, 1184 + 94 / 2);
    ctx.rotate((-0.3 * Math.PI) / 180);
    drawSocialRow(ctx, 0, 2, (s.footer || '@JewelLitMag').replace(/\s*\n\s*/g, ' ').trim(), '#FAF6E8', 13.5, 25);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.03;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    return {
      zones: [
        { id: 'sAcceptList', tab: 'sub-head', label: 'Edit genres', x: 78, y: 78, w: 330, h: 164 },
        { id: 'sStamp', tab: 'sub-head', label: 'Edit stamp', x: 690, y: 400, w: 215, h: 215 },
        { id: 'sMain1', tab: 'sub-head', label: 'Edit headline', x: 155, y: 360, w: 540, h: 350 },
        { id: 'sGuideList', tab: 'sub-guide', label: 'Edit guidelines', x: 78, y: 970, w: 392, h: 196 },
        { id: 'sEmail', tab: 'sub-guide', label: 'Edit email', x: 80, y: 1175, w: 424, h: 102 },
        { id: 'sLimits', tab: 'sub-strips', label: 'Edit limits', x: 634, y: 976, w: 370, h: 104 },
        { id: 'sSubVal', tab: 'sub-strips', label: 'Edit subject', x: 634, y: 1080, w: 370, h: 102 },
        { id: 'sFooter', tab: 'sub-strips', label: 'Edit handle', x: 634, y: 1180, w: 370, h: 102 },
      ],
      portraitRect: null,
    };
  }

  /* ── Render Author Feature ── */
  function wrapTitleLines(ctx, text, maxW) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return ['SCALE THEORY'];
    const lines = [];
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = cur + ' ' + words[i];
      if (ctx.measureText(test).width <= maxW) cur = test;
      else { lines.push(cur); cur = words[i]; }
    }
    lines.push(cur);
    return lines;
  }

  function renderAuthor(ctx, a, assets) {
    drawCollageBackdrop(ctx, assets.logo);

    // Top-left label dynamically tucked cleanly right above the arrow (works for "READ" or 2-3 lines!)
    const cLines = String(a.column || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 3);
    const arrowStartY = 204;
    let colTopY = 128;
    if (cLines.length) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#FFFFFF';
      const cSz = cLines.length === 1 ? 42 : 31;
      const cLead = cLines.length === 1 ? 46 : 36;
      ctx.font = `800 ${cSz}px ${FONT_SANS}`;
      const blockH = cLines.length * cLead;
      colTopY = arrowStartY - 14 - blockH;
      cLines.forEach((ln, i) => ctx.fillText(ln, cLines.length === 1 ? 112 : 98, colTopY + i * cLead));
      ctx.restore();
    }

    // Slightly longer, smoother downward-right arrow hugging closer to "READ"
    drawSmoothArrow(ctx, 162, arrowStartY, 178, 266, 250, 206, 286, 276, '#FFFFFF', 6.5);

    drawNotebookShell(ctx, (c, { y0, nh }, pass) => {
      if (pass === 'inside') {
        const rawTitle = String(a.title || 'SCALE THEORY').trim();
        const mode = a.titleFont || 'sans';
        const isUpper = mode !== 'serif';
        const title = isUpper ? rawTitle.toUpperCase() : rawTitle;
        const maxW = 706;

        const fontSpec = (sz) => {
          if (mode === 'serif') return `800 ${sz}px ${FONT_SERIF}`;
          if (mode === 'condensed') return `700 ${sz}px ${FONT_COND}`;
          return `900 ${sz}px ${FONT_SANS}`;
        };
        const stretchY = mode === 'condensed' ? 1.08 : 1.0;

        // Pick largest crisp readable size fitting cleanly between spiral punches and portrait head!
        let sz = mode === 'condensed' ? 176 : mode === 'serif' ? 120 : 114;
        let lines = [];
        c.font = fontSpec(sz);
        lines = wrapTitleLines(c, title, maxW);
        while (sz > 50 && (lines.length > 3 || lines.some(l => c.measureText(l).width > maxW))) {
          sz -= 4;
          c.font = fontSpec(sz);
          lines = wrapTitleLines(c, title, maxW);
        }
        // Keep 3-line titles cleanly clear of both the top notebook punches and bottom head
        if (lines.length >= 3 && sz > (mode === 'condensed' ? 106 : 84)) {
          sz = mode === 'condensed' ? 106 : 84;
        }
        // Keep a nice balanced 2-line split for 2-word titles like "SCALE THEORY" in sans/serif
        if (lines.length === 1 && title.split(/\s+/).length === 2 && mode !== 'condensed') {
          const w = title.split(/\s+/);
          const trySz = Math.min(mode === 'serif' ? 124 : 118, sz + 22);
          c.font = fontSpec(trySz);
          if (w.every(part => c.measureText(part).width <= maxW)) {
            sz = trySz;
            lines = w;
          }
        }

        const lead = Math.round(sz * (mode === 'condensed' ? 1.00 : 1.04));
        const centerBase = lines.length >= 3 ? y0 + 216 : lines.length === 2 ? y0 + 216 : y0 + 222;
        const firstY = centerBase - ((lines.length - 1) * lead) / 2;
        lines.forEach((ln, i) => {
          drawDistressedText(c, ln, -4, firstY + i * lead, fontSpec(sz), '#0B0D0F', 515 + i * 101, maxW + 10, stretchY);
        });
      } else {
        drawOrangeStamp(c, 288, y0 + nh - 122, 62, a.stamp || 'POEM', -11, '#0D1C2C', 0.72, 1.24);
      }
    });

    const spLines = String(a.spotlight || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 2);
    const cta = String(a.cta || '').trim().toUpperCase();
    const hasLeftStrips = spLines.length > 0 || cta.length > 0;

    let portraitRect = null;
    if (assets.author) {
      portraitRect = drawAuthorPortrait(ctx, assets.author, a, hasLeftStrips);
    }

    // Bottom-left cream strip (hidden automatically when left blank!)
    if (spLines.length) {
      drawTornStrip(ctx, 76, 1084, 316, 112, '#FAF1C7', -0.8, 901, 5.2, true);
      ctx.save();
      ctx.translate(76 + 316 / 2, 1084 + 112 / 2);
      ctx.rotate((-0.8 * Math.PI) / 180);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0D1C2C';
      ctx.font = `800 32px ${FONT_SANS}`;
      spLines.forEach((ln, i) => ctx.fillText(ln, -128, spLines.length === 1 ? 0 : i === 0 ? -18 : 18));
      ctx.restore();
    }

    // Bottom-left orange CTA button (hidden automatically when left blank!)
    if (cta) {
      drawTornStrip(ctx, 80, 1196, 326, 80, '#EE7527', -0.6, 902, 5.2, true);
      ctx.save();
      ctx.translate(80 + 326 / 2, 1196 + 80 / 2);
      ctx.rotate((-0.6 * Math.PI) / 180);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 30px ${FONT_SANS}`;
      const cw = ctx.measureText(cta).width;
      const startX = -((cw + 44) / 2);
      ctx.fillText(cta, startX, 2);
      drawStraightArrow(ctx, startX + cw + 14, 1, 28, '#FFFFFF', 4.6);
      ctx.restore();
    }

    const rx = hasLeftStrips ? 626 : 646;
    const rw = hasLeftStrips ? 376 : 366;
    const roleStr = String(a.role || '').trim().toUpperCase();
    if (roleStr) {
      drawTornStrip(ctx, rx, 1006, rw, 80, '#FAF1C7', -0.6, 911, 5.0, true);
      ctx.save();
      ctx.translate(rx + rw / 2, 1006 + 80 / 2);
      ctx.rotate((-0.6 * Math.PI) / 180);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0D1C2C';
      let rSz = 29;
      ctx.font = `800 ${rSz}px ${FONT_SANS}`;
      while (rSz > 18 && ctx.measureText(roleStr).width > rw - 38) {
        rSz -= 1;
        ctx.font = `800 ${rSz}px ${FONT_SANS}`;
      }
      ctx.fillText(roleStr, 0, 2);
      ctx.restore();
    }

    drawTornStrip(ctx, rx, 1084, rw, 104, '#0D1C2C', -0.4, 912, 5.2, true);
    ctx.save();
    ctx.translate(rx + rw / 2, 1084 + 104 / 2);
    ctx.rotate((-0.4 * Math.PI) / 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#E8C228';
    const nStr = (a.name || 'JOSHUA UMAHI').toUpperCase();
    let nSz = 36;
    ctx.font = `800 ${nSz}px ${FONT_SANS}`;
    while (nSz > 18 && ctx.measureText(nStr).width > rw - 42) {
      nSz -= 1;
      ctx.font = `800 ${nSz}px ${FONT_SANS}`;
    }
    ctx.fillText(nStr, 0, 2);
    ctx.restore();

    // Bottom-right blue strip: centers social handle cleanly when column line is removed!
    const colStr = String(a.colName || '').trim().toUpperCase();
    drawTornStrip(ctx, rx, 1188, rw, 94, '#0670B2', -0.3, 913, 5.2, true);
    ctx.save();
    ctx.translate(rx + rw / 2, 1188 + 94 / 2);
    ctx.rotate((-0.3 * Math.PI) / 180);
    if (colStr) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FAF6E8';
      ctx.font = `800 26px ${FONT_SANS}`;
      ctx.fillText(colStr, 0, -17);
      drawSocialRow(ctx, 0, 17, a.handle || '@JewelLitMag', '#F5F7FA', 11.5, 23);
    } else {
      drawSocialRow(ctx, 0, 1, a.handle || '@JewelLitMag', '#FAF6E8', 13.5, 25);
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.03;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const pz = portraitRect || { x: hasLeftStrips ? 350 : 120, y: 690, w: 460, h: 490 };
    const zones = [
      { id: 'aColumn', tab: 'auth-text', label: 'Edit label', x: 84, y: Math.max(60, colTopY - 12), w: 230, h: 120 },
      { id: 'aStamp', tab: 'auth-text', label: 'Edit stamp', x: 760, y: 660, w: 150, h: 150 },
      { id: 'aTitle', tab: 'auth-text', label: 'Edit title', x: 150, y: 360, w: 740, h: 300 },
      { id: 'aRole', tab: 'auth-strips', label: 'Edit role', x: rx - 4, y: 1002, w: rw + 10, h: 84 },
      { id: 'aName', tab: 'auth-text', label: 'Edit writer name', x: rx - 4, y: 1084, w: rw + 10, h: 104 },
      { id: 'aHandle', tab: 'auth-strips', label: 'Edit handle', x: rx - 4, y: 1188, w: rw + 10, h: 98 },
      { id: 'photoDrop', tab: 'auth-photo', label: 'Drag or tap portrait', x: pz.x, y: pz.y, w: Math.min(pz.w, rx - pz.x), h: pz.h, isPortrait: true },
    ];
    if (spLines.length) zones.push({ id: 'aSpotlight', tab: 'auth-strips', label: 'Edit spotlight', x: 72, y: 1080, w: 326, h: 118 });
    if (cta) zones.push({ id: 'aCta', tab: 'auth-strips', label: 'Edit button', x: 76, y: 1194, w: 336, h: 86 });

    return { zones, portraitRect };
  }

  window.renderJewelPoster = function renderJewelPoster(canvas, state, assets) {
    if (canvas.width !== W * DPR || canvas.height !== H * DPR) {
      canvas.width = W * DPR;
      canvas.height = H * DPR;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (state.template === 'author') {
      return renderAuthor(ctx, state.author, assets);
    }
    return renderSubmissions(ctx, state.sub, assets);
  };
})();
