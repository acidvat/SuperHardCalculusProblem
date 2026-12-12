/* ---------- OPTIONAL CONFIG ----------
   Leave blank to auto-detect from the URL this page is loaded from.
   Or set manually, or pass ?user=...&repo=...&ref=... in the URL. */
const CONFIG = { user: "", repo: "", ref: "" };

/* Shown at the bottom of the Files panel so you can tell which copy of viewer.js is running.
   style.css carries the same number (--ver) and the viewer warns if the two don't match. */
const VERSION = "v3";
const VERSION_NOTE = "v3";

const IMG = ["png","jpg","jpeg","gif","webp","svg","ico","bmp","avif"];
const VIDEO = ["mp4","webm","ogv","mov","m4v"];
const AUDIO = ["mp3","wav","ogg","m4a","flac"];
const BINARY = ["zip","gz","tgz","tar","7z","rar","bz2","xz","exe","dll","so","dylib","bin","iso","dmg","apk","jar",
  "class","pyc","wasm","woff","woff2","ttf","otf","eot","doc","docx","xls","xlsx","ppt","pptx","psd","sqlite","db","mkv","avi"];
const HIDDEN = ["index.svg", "index.html", "viewer.js", "style.css", "files.json"];
const XHTML = "http://www.w3.org/1999/xhtml";
const SVGNS = "http://www.w3.org/2000/svg";
const MAX_TEXT = 1500000;
const GRACE_MS = 600;   // how long to wait before showing the loading screen

const $ = id => document.querySelector("#" + id);
let repo = {}, files = [], loadDone = false;

/* Build XHTML elements (innerHTML is strict XML in SVG documents, so avoid it) */
function h(tag, props = {}, ...kids) {
  const el = document.createElementNS(XHTML, tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.setAttribute("class", v);
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el[k] = v;
    else el.setAttribute(k, v);
  }
  kids.forEach(c => el.append(c));
  return el;
}
const msg = (text, error) => h("div", { class: "msg" + (error ? " error" : ""), text });
const status = text => { const m = $("repoMeta"); if (m) m.textContent = text; };
const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : n > 1024 ? Math.round(n / 1024) + " KB" : n + " B";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* Saved settings (title, favicon, panic key…). Wrapped in try/catch: storage can be blocked. */
const Store = {
  get(k, d) { try { const v = localStorage.getItem("repo-viewer:" + k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem("repo-viewer:" + k, JSON.stringify(v)); } catch (_) {} }
};

/* IndexedDB key-value store for big things (your uploaded background image) */
const KV = {
  _db: null,
  open() {
    if (!this._db) this._db = new Promise((res, rej) => {
      const r = indexedDB.open("repo-viewer-kv", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this._db;
  },
  async get(k) { const db = await this.open(); return new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); },
  async del(k) { const db = await this.open(); return new Promise((res, rej) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").delete(k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
};

/* Colour helpers for the theme */
const hex2rgb = hx => { hx = String(hx).replace("#", ""); if (hx.length === 3) hx = hx.split("").map(c => c + c).join(""); const n = parseInt(hx, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r, g, b) => "#" + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); };   // t=0 gives a, t=1 gives b
const lum = hx => { const [r, g, b] = hex2rgb(hx); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };


/* App icons (your images, shrunk to 64×64 and embedded so no extra files are needed) */
const ICONS = {
  cloak: "data:image/png;base64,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",
  key: "data:image/png;base64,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",
  gear: "data:image/png;base64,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",
  file: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAHSElEQVR42u2bS2xcZxmGn+//zzlzsxPsXKyESgVHBBTSihIQSAHVQSxgQyjqVNwk1qAuukBsELiWWgkUJARkQSVEuGyITUVXaaFt4riNSSiRkqZtSkqjpsVJlIvj+jKey/n/j8UZ48QZz+Qyk3iMP2ms8Uhz5nzved/3u5wZWImVWImVWIn/35Cr/1FFGMob8s06/BYVGfBtgYTqtWA08bhmIdBLKQIABRFBR9/VzP3nvvZguTiWKjvA3/yJW4MCRJmcljIPvCny81OgqCafseQA6O/vNzw+oO8d+cE9nSc/tC8TXLovdDE5ucXL5kiynBZk4ljl4v5tv96945XHRMSr9pulJgnRAwSyg/j8vs2/6smdevTyZUqYhBm3x30QxXR3R3Kl0vvnS/ee/PbmzVIaHMzbRx4ZcktHAsN4CAhl9r7yLB4jgaC2GfaqIjp+pVzp6jz1sLyzqeeNI79/aMtnvnNZNW9FlgYIwXwxMCJgEhI3q8SoIITjkz5enTv9+Q0TPxx5a7R/p8jAv/WfhMNTD2pfszMa7vMycOMyC+6IzgzBRAHXmfrPlvXTvzn03sjXvyKf2nsEDrbg0w6i/RgZwC8ZAACMYKdL4jJ+bH2utG/4wrOb90hm4zH14lC9repgQK2xBClTuqifPiTbnzxzo1UnaNwnSTOZYAsV0cBMpteE09/FnakeX2/PbFDUKVKAHk68f3bkqzuRZ0ZuxHCD+i6myaO5TBDn0IlJ76DYjNwT50qeuu6Oc6tnJv/xpGA/p/mh22CAKhqsAdsB+GY3c6I0p9QiBuJLGDeNGjGzZVXjptaAINLYB4JaPMU5NLcVt/UvIOlWAHALmfoabFQwEcyeQo9/CfEVxCAKXg9UAvr6YHjBW/r6/NXNWFCTVx4082FsRy+rsg4Rexdz9yACxta+Bgoi91BOPcP04YfAVVAnTnbYmJoEOIgqZo4dwaLS8hUiq4RBcJeufvWqV09RZw5B6V1UWGCaCmqI0kq6KytGJ0hnWV8++cXvQwmqRzFBqGFUKcwUe0dF9hyfqxLBnaoAN5W4OpAAsLiZw+jYjzBTL9Q1TFHo7EYUSJnJHqL9u67LJ4a0nnClN7/8LZHn9urgwzZgKYW6xIMkwFfO4889gbn0FEZjsDJv94uqJal43qFMxO66rYfH29x45EvHfnJA/dMgLrjpk2vlbkYsqg5/8Sn0/BPY8jmwJPpXd8NdughSS94qopRR0ZnMxzieEmHmxgEQm1Sdli1kKvipYTj7Y8z04eRiBzYxQW3SeCLqSWN9qev1DbJtRhUTNDai5K+78Etk/GmEGG36XsOAv4LMnkwAbnbi8+kogUXjDS/CGY4e3dbAA9QBEe7Cbsw7jzFXDVtmjaZqvNqySdn62ay69Ef+BofZtq3XB/Wvvk2KyPjvEGvABi08ubmypy2SmHiTUhPH6dPZTX94Ff6ImCFn6rXCGAuVM0jxDTAetFI1olY8WrwpS/QPtmtExJT1AAFat674ZM6cPoTEsyT8X3I7zZshmEBERTYmDUVfXmlUWBXQqRdosfLvRO4qButmMsVidvvLyauDflEAFEBCiIvI9MuIVHvy9g0vaVC6XuvetOuM9mNEpAEDTBadPQGl01V3bmcAVIkMsaz6K1qGvvm86wAQYQsvIU4btqBLPYxiKKXQaONzyUic14YAiJaISiPtLP258qeEmLiUOT8V/+xY8upQvX2AgoCJxwjKZ6sAtC/9jagjTaDF1aM9W++f1kGsyPxQYWqVPxUIKq9i3FiN+bu9wimCCXB2w/PgYd21nF5UAmFUQHDtTX9QI1hXyMbl9AP7E/33+/oAVG8Vh2lp676n6mReUqCa+9eq3t1vJ1uggcYAmBBsqM3eiN+d8pcWvOl6UUQcw9gac+j1I0CQgru5B22iBgxxhJq115W/uh4QppdB7ipqAoybzb2f+uCjRxaWv0UBEAtBahnQvzr9edNxWD7wjfHqKrw+A1QhiAQTsgwMMNn+eNP9PDgYrs32+RdlTv+aDD9tHgaML2ZwmU+MAHAxr/UBSBrA5aJ/T4RxpdTb2d49xwSQRe4Sm6tHYBOATbFs9E/UMypiKn4QW4cp8wsgmwJrloH+FUEjYrPuWVDI52kMANUbwctg+jMG62ayxULH9pHFyt/1ABggvQyuvuDJgEru6Np7d40l25/Fs/ofAGEKQwh+ObS/ocHbdcNo5ZrtT20AHkfAYTPlc4Rz3UCbt7+VDD790QOLtb/XAjCUPImyYvFoO3uAqqgJkbgYnU1v+tPfG+k/2QitI5l7TWaWEMETa9uCoDE50lpY+4qILSzc/tQEYOhiXpUhKWS/8AspzewMui904PSq7qA9nC/hswSuuKYYpz/7U9W3ZI7dDd8593WRqde/9/F05sg3KUx0ePWobw9BiEGNNZhU52Sh9Mm9nVt++9pNfz1f+9t8932LuSz4yUy/YXigvYHo6/dt8zOdlViJlViJlbjL8V9HADwIJtKrBAAAAABJRU5ErkJggg==",
  newtab: "data:image/png;base64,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"
};


/* ---------- top-bar menus (Cloaking, Panic key, Settings share these) ---------- */
function closeMenus(except) {
  document.querySelectorAll(".cloak-menu.open").forEach(m => {
    if (m !== except) { m.classList.remove("open"); m.dispatchEvent(new Event("menuclose")); }
  });
  document.querySelectorAll(".tab").forEach(t => {
    const m = t.parentNode && t.parentNode.querySelector(".cloak-menu");
    t.setAttribute("aria-expanded", m && m.classList.contains("open") ? "true" : "false");
  });
}
/* A top-bar tab with an app-style icon, plus the dropdown it opens */
function makeTab(id, label, iconSrc, menu) {
  const tab = h("button", { class: "tab", id, "aria-haspopup": "true", "aria-expanded": "false" },
    h("span", { class: "ico" }, h("img", { src: iconSrc, alt: "" })),
    h("span", { class: "tab-label", text: label }));
  tab.onclick = e => {
    e.stopPropagation();
    const open = !menu.classList.contains("open");
    closeMenus(menu);
    FilesPanel.close();
    menu.classList.toggle("open", open);
    tab.setAttribute("aria-expanded", open ? "true" : "false");
    menu.dispatchEvent(new Event(open ? "menuopen" : "menuclose"));
  };
  menu.addEventListener("click", e => e.stopPropagation());
  return h("div", { class: "tabwrap" }, tab, menu);
}


/* ======================================================================
   Loading screen + Minesweeper
   Shown only if the file buttons are not on the sidebar shortly after
   start-up. It never closes by itself: once the files are on the sidebar
   it offers a "Go to files list" button instead.
   ====================================================================== */
const Loader = (() => {
  const TITLE_WAIT  = "Files not loaded yet, play minesweeper while you wait";
  const TITLE_READY = "Files loaded";
  const TITLE_FAIL  = "Couldn’t load the files";

  const CSS = `
    .ms-overlay { position: absolute; top: 0; right: 0; bottom: 0; left: 0; z-index: 50; display: none;
      flex-direction: column; align-items: center; gap: 10px; padding: 16px 14px 12px; overflow: auto;
      background: rgba(var(--bg-rgb), .92); color: var(--text); }
    .ms-title { font-size: 18px; font-weight: 700; text-align: center; line-height: 1.3; max-width: 560px; }
    .ms-ready { display: none; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap;
      padding: 8px 12px; border-radius: 8px; border: 1px solid var(--accent); background: var(--accent-bg); font-size: 14px; }
    .tbtn.ms-go { background: var(--accent); border-color: var(--accent); color: #000; font-size: 14px; font-weight: 700; padding: 7px 16px; }
    .tbtn.ms-go:hover { color: #000; filter: brightness(1.12); }
    .ms-error { display: none; max-width: 560px; text-align: center; color: var(--danger); font-size: 13px; line-height: 1.5; }
    .ms-error > div { margin-bottom: 4px; }
    .ms-actions { display: flex; gap: 8px; justify-content: center; margin-top: 10px; }
    .ms-hint { font-size: 12px; color: var(--muted); text-align: center; }
    .ms-wrap { flex: 1; min-height: 260px; width: 100%; display: flex; justify-content: center; }
    .ms-svg { flex: 1 1 auto; min-width: 0; max-width: 560px; align-self: stretch; }
    .ms-svg text { pointer-events: none; user-select: none; -webkit-user-select: none; }
    .ms-svg .u { cursor: pointer; }
    .ms-svg .u:hover { fill: #bfe17d; }
    .ms-svg .btn { cursor: pointer; }
    .ms-svg .mi { cursor: pointer; }
    .ms-svg .mi:hover { fill: #6a9e44; }
    .ms-svg .pa:hover { fill: #f1d9bc; }
  `;

  let overlay, titleEl, readyBox, errBox;
  let mounted = false, shown = false, dismissed = false, poll = null, grace = null;

  /* Are the file buttons really on the sidebar? (checks the page itself, not just the download) */
  const filesVisible = () => document.querySelectorAll("#fileList .file-btn").length > 0;
  /* A repo with nothing else in it counts as "loaded" too */
  const sidebarReady = () => filesVisible() || (loadDone && files.length === 0);

  function mount() {
    if (mounted) return;
    mounted = true;
    const style = h("style");
    style.textContent = CSS;
    $("app").appendChild(style);

    titleEl  = h("div", { class: "ms-title", text: TITLE_WAIT });
    readyBox = h("div", { class: "ms-ready" },
      h("span", { text: "The files list is ready." }),
      h("button", { class: "tbtn ms-go", onclick: e => { e.stopPropagation(); dismiss(); }, text: "Go to files list" }));
    errBox   = h("div", { class: "ms-error" });
    const hint = h("div", { class: "ms-hint", text: "Click to dig. Right-click to flag a mine." });
    const wrap = h("div", { class: "ms-wrap" });
    overlay  = h("div", { class: "ms-overlay" }, titleEl, readyBox, errBox, hint, wrap);
    $("body").appendChild(overlay);

    try { createMinesweeper(wrap); }
    catch (e) { wrap.append(msg("Minesweeper couldn’t start: " + e.message, true)); }
  }

  function show() {
    if (dismissed) return;
    mount();
    overlay.style.display = "flex";
    shown = true;
  }

  function dismiss() {
    dismissed = true;
    clearInterval(poll); clearTimeout(grace);
    if (overlay) overlay.style.display = "none";
    FilesPanel.open();   // the list (or the error details) lives in the Files panel now
  }

  function check() {
    if (!sidebarReady()) return;
    clearInterval(poll); clearTimeout(grace);
    if (shown && !dismissed) {
      titleEl.textContent = TITLE_READY;
      errBox.style.display = "none";
      readyBox.style.display = "flex";   // offer the button; do NOT leave the game automatically
    }
  }

  function start() {
    clearInterval(poll); clearTimeout(grace);
    if (mounted) {
      titleEl.textContent = TITLE_WAIT;
      readyBox.style.display = "none";
      errBox.style.display = "none";
    }
    grace = setTimeout(() => { if (!sidebarReady()) show(); }, GRACE_MS);
    poll = setInterval(check, 400);
  }

  function fail(lines) {
    clearInterval(poll); clearTimeout(grace);
    if (dismissed) return;
    show();
    titleEl.textContent = TITLE_FAIL;
    readyBox.style.display = "none";
    errBox.replaceChildren(
      ...lines.map(t => h("div", { class: t.startsWith("$ ") ? "code" : "", text: t })),
      h("div", { class: "ms-actions" },
        h("button", { class: "tbtn", onclick: () => init(), text: "Retry" }),
        h("button", { class: "tbtn", onclick: e => { e.stopPropagation(); dismiss(); }, text: "Show details" })));
    errBox.style.display = "block";
  }

  const isOpen = () => shown && !dismissed;

  return { start, check, fail, isOpen };
})();

/* ---------- Minesweeper (embedded) ---------- */

function createMinesweeper(parent) {
  const NS = SVGNS, W = 450, H0 = 56;
  const LV = { Easy: [10, 8, 10], Medium: [18, 14, 40], Hard: [24, 20, 99] };
  const COL = ['','#1976d2','#388e3c','#d32f2f','#7b1fa2','#ff8f00','#0097a7','#424242','#9e9e9e'];
  const MC = ['#e53935','#1e88e5','#fb8c00','#8e24aa','#00acc1','#fdd835','#ec407a'];
  let lv = 'Easy', C, R, M, cs, grid, all, over, started, timer, t, flags, rev;

  function el(tag, a, p) { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); p && p.appendChild(e); return e; }
  function clear(g) { while (g.firstChild) g.removeChild(g.firstChild); }
  const nb = c => { const a = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (!i && !j) continue; const x = grid[c.r + i] && grid[c.r + i][c.c + j]; x && a.push(x); } return a; };

  /* ----- static interface ----- */
  const svg = el('svg', { viewBox: '0 0 450 416', class: 'ms-svg', 'font-family': "Roboto,'Google Sans',Arial,sans-serif" }, parent);
  const bg = el('rect', { width: 450, height: 416, fill: '#578a34' }, svg);
  el('rect', { width: 450, height: 56, fill: '#4a752c' }, svg);

  const dd = el('g', { class: 'btn' }, svg);
  el('rect', { x: 12, y: 12, width: 104, height: 32, rx: 4, fill: '#578a34' }, dd);
  const lvl = el('text', { x: 26, y: 29, fill: '#fff', 'font-size': 15, 'font-weight': 700, 'dominant-baseline': 'central' }, dd);
  lvl.textContent = 'Easy';
  el('polygon', { points: '94,26 106,26 100,33', fill: '#fff' }, dd);

  const flagIcon = el('g', { transform: 'translate(196,14)' }, svg);
  el('rect', { x: 2, y: 1, width: 3, height: 26, rx: 1, fill: '#f5f5f5' }, flagIcon);
  el('path', { d: 'M5 1 L22 9 L5 17Z', fill: '#f44336' }, flagIcon);
  const fc = el('text', { x: 228, y: 29, fill: '#fff', 'font-size': 22, 'font-weight': 700, 'dominant-baseline': 'central' }, svg);
  fc.textContent = '10';

  const clockIcon = el('g', { transform: 'translate(300,14)' }, svg);
  el('circle', { cx: 14, cy: 16, r: 10, fill: 'none', stroke: '#fff', 'stroke-width': 3 }, clockIcon);
  el('rect', { x: 11, y: 0, width: 6, height: 4, rx: 1, fill: '#fff' }, clockIcon);
  el('path', { d: 'M14 16 L14 10', stroke: '#fff', 'stroke-width': 2.5, 'stroke-linecap': 'round' }, clockIcon);
  const tm = el('text', { x: 332, y: 29, fill: '#fff', 'font-size': 22, 'font-weight': 700, 'dominant-baseline': 'central' }, svg);
  tm.textContent = '0';

  const board = el('g', { transform: 'translate(0,56)' }, svg);
  const end = el('g', { transform: 'translate(0,56)' }, svg);
  const menu = el('g', { display: 'none' }, svg);
  el('rect', { x: 12, y: 46, width: 104, height: 102, rx: 4, fill: '#4a752c' }, menu);

  /* ----- game ----- */
  function newGame() {
    [C, R, M] = LV[lv]; cs = W / C; clearInterval(timer);
    t = 0; started = false; over = false; flags = 0; rev = 0;
    const bh = R * cs, H = H0 + bh;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    bg.setAttribute('height', H);
    lvl.textContent = lv; tm.textContent = 0; fc.textContent = M;
    clear(end); clear(board);
    grid = []; all = [];
    for (let r = 0; r < R; r++) {
      grid[r] = [];
      for (let c = 0; c < C; c++) {
        const g = el('g', {}, board);
        const k = { r, c, mine: false, n: 0, open: false, flag: false };
        k.rect = el('rect', { x: c * cs, y: r * cs, width: cs + .5, height: cs + .5 }, g);
        k.content = el('g', {}, g);
        g.addEventListener('click', () => click(k));
        g.addEventListener('contextmenu', e => { e.preventDefault(); toggle(k); });
        grid[r][c] = k; all.push(k); draw(k);
      }
    }
  }

  function draw(k) {
    const odd = (k.r + k.c) % 2, x = (k.c + .5) * cs, y = (k.r + .5) * cs, g = k.content;
    clear(g);
    k.rect.setAttribute('fill', k.open ? (odd ? '#d7b899' : '#e5c29f') : (odd ? '#a2d149' : '#aad751'));
    k.rect.setAttribute('class', k.open ? '' : 'u');
    if (k.open && k.mine) {
      el('circle', { cx: x, cy: y, r: cs * .3, fill: k.mc }, g);
      el('circle', { cx: x - cs * .09, cy: y - cs * .09, r: cs * .08, fill: '#fff', 'fill-opacity': .55 }, g);
    } else if (k.open && k.n) {
      const tx = el('text', { x, y: y + cs * .03, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': cs * .6, 'font-weight': 700, fill: COL[k.n] }, g);
      tx.textContent = k.n;
    } else if (!k.open && k.flag) {
      el('rect', { x: x - cs * .14, y: y - cs * .3, width: cs * .07, height: cs * .6, rx: cs * .02, fill: '#5d4037' }, g);
      el('path', { d: `M${x - cs * .07} ${y - cs * .3} L${x + cs * .27} ${y - cs * .14} L${x - cs * .07} ${y + cs * .02}Z`, fill: '#e53935' }, g);
      el('rect', { x: x - cs * .22, y: y + cs * .27, width: cs * .28, height: cs * .06, rx: cs * .02, fill: '#5d4037' }, g);
    }
  }

  function start(c0) {
    const safe = new Set([c0, ...nb(c0)]);
    const pool = all.filter(k => !safe.has(k));
    for (let i = 0; i < M; i++) {
      const j = Math.floor(Math.random() * pool.length);
      const k = pool.splice(j, 1)[0];
      k.mine = true; k.mc = MC[Math.floor(Math.random() * MC.length)];
    }
    all.forEach(k => k.n = nb(k).filter(x => x.mine).length);
    started = true;
    timer = setInterval(() => { t = Math.min(999, t + 1); tm.textContent = t; }, 1000);
  }

  function reveal(c0) {
    const st = [c0];
    while (st.length && !over) {
      const k = st.pop();
      if (k.open || k.flag) continue;
      k.open = true; rev++; draw(k);
      if (k.mine) { lose(); return; }
      if (!k.n) nb(k).forEach(x => !x.open && !x.flag && st.push(x));
    }
  }

  function click(k) {
    closeMenu();
    if (over || k.flag) return;
    if (k.open) {
      if (k.n && nb(k).filter(x => x.flag).length === k.n) nb(k).forEach(x => !over && reveal(x));
    } else {
      if (!started) start(k);
      reveal(k);
    }
    if (!over && rev === C * R - M) win();
  }

  function toggle(k) {
    if (over || k.open) return;
    k.flag = !k.flag; flags += k.flag ? 1 : -1;
    fc.textContent = M - flags; draw(k);
  }

  function lose() {
    over = true; clearInterval(timer);
    all.forEach(k => { if (k.mine && !k.flag) { k.open = true; draw(k); } });
    setTimeout(() => finish(false), 700);
  }
  function win() {
    over = true; clearInterval(timer);
    all.forEach(k => { if (k.mine && !k.flag) { k.flag = true; draw(k); } });
    flags = M; fc.textContent = 0;
    setTimeout(() => finish(true), 500);
  }

  function finish(won) {
    const g = end, bh = R * cs, cx = W / 2, cy = bh / 2;
    el('rect', { width: W, height: bh, fill: '#000', 'fill-opacity': .35 }, g);
    el('rect', { x: cx - 125, y: cy - 85, width: 250, height: 170, rx: 10, fill: '#4a752c' }, g);
    const tx = (s, y, sz, w) => { const e = el('text', { x: cx, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': sz, 'font-weight': w, fill: '#fff' }, g); e.textContent = s; };
    tx(won ? 'You win!' : 'Game over', cy - 48, 28, 700);
    tx(won ? `Cleared in ${t} seconds` : `${lv} · ${M} mines`, cy - 12, 15, 400);
    const b = el('g', { class: 'btn' }, g);
    el('rect', { class: 'pa', x: cx - 80, y: cy + 22, width: 160, height: 42, rx: 6, fill: '#e5c29f' }, b);
    const bt = el('text', { x: cx, y: cy + 43, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 17, 'font-weight': 700, fill: '#4a752c' }, b);
    bt.textContent = 'Play again';
    b.addEventListener('click', newGame);
  }

  /* difficulty menu */
  Object.keys(LV).forEach((n, i) => {
    const g = el('g', {}, menu);
    el('rect', { class: 'mi', x: 12, y: 46 + i * 34, width: 104, height: 34, fill: '#4a752c' }, g);
    const tt = el('text', { x: 26, y: 63 + i * 34, 'dominant-baseline': 'central', 'font-size': 15, 'font-weight': 500, fill: '#fff' }, g);
    tt.textContent = n;
    g.addEventListener('click', e => { e.stopPropagation(); lv = n; closeMenu(); newGame(); });
  });
  function closeMenu() { menu.setAttribute('display', 'none'); }
  dd.addEventListener('click', e => { e.stopPropagation(); menu.setAttribute('display', menu.getAttribute('display') === 'none' ? 'inline' : 'none'); });
  svg.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('click', closeMenu);

  newGame();
}


/* ======================================================================
   Settings: theme, background, brightness, saved data
   ====================================================================== */
const THEMES = {
  matrix:  { name: "Matrix",  accent: "#00ff41", base: "#000000" },
  ocean:   { name: "Ocean",   accent: "#38bdf8", base: "#030b14" },
  violet:  { name: "Violet",  accent: "#b794ff", base: "#07040f" },
  crimson: { name: "Crimson", accent: "#ff4d6d", base: "#0f0306" },
  amber:   { name: "Amber",   accent: "#ffb000", base: "#0d0800" },
  snow:    { name: "Snow",    accent: "#0969da", base: "#f6f8fa" }
};
const DEFAULTS = {
  theme: "matrix", accent: "", base: "",
  bg: "rain",            // "rain" | "color" | "image"
  rainOver: false,       // binary rain on top of a colour / image background
  rainSpeed: 1, bgFit: "cover", bgDim: 35, bgName: "",
  brightness: 100, panelAlpha: 78,
  isolate: true,         // keep each file's saved data separate
  reopenTabs: false
};
const S = Object.assign({}, DEFAULTS, Store.get("settings", {}));
if (!THEMES[S.theme]) S.theme = "matrix";
S.rainSpeed = clamp(Number(S.rainSpeed) || 1, 0.3, 2.5);
S.bgDim = clamp(Number(S.bgDim) || 0, 0, 85);
S.brightness = clamp(Number(S.brightness) || 100, 40, 140);
S.panelAlpha = clamp(Number(S.panelAlpha) || 78, 40, 100);
const saveSettings = () => Store.set("settings", S);

let Rain = null;                      // set when the rain canvas exists
const Theme = { accent: "#00ff41", dark: true };

function applyTheme() {
  const p = THEMES[S.theme] || THEMES.matrix;
  const accent = S.accent || p.accent, base = S.base || p.base;
  const dark = lum(base) < 0.5;
  const text = dark ? mix(accent, "#ffffff", 0.8) : "#1f2328";
  const muted = mix(text, base, dark ? 0.42 : 0.4);
  const border = mix(base, accent, dark ? 0.25 : 0.3);
  const accentBg = mix(base, accent, 0.12);
  const [br, bgc, bb] = hex2rgb(base), [ar, ag, ab] = hex2rgb(accent);
  const r = document.documentElement.style;
  r.setProperty("--bg", base);
  r.setProperty("--bg-rgb", br + "," + bgc + "," + bb);
  r.setProperty("--accent", accent);
  r.setProperty("--accent-rgb", ar + "," + ag + "," + ab);
  r.setProperty("--accent-bg", accentBg);
  r.setProperty("--text", text);
  r.setProperty("--muted", muted);
  r.setProperty("--border", border);
  r.setProperty("--danger", dark ? "#ff6b6b" : "#cf222e");
  r.setProperty("--code-bg", "rgba(" + br + "," + bgc + "," + bb + ",.82)");
  r.setProperty("--panel-a", String(S.panelAlpha / 100));
  r.setProperty("--bf", S.brightness === 100 ? "none" : "brightness(" + (S.brightness / 100) + ")");
  r.colorScheme = dark ? "dark" : "light";
  Theme.accent = accent; Theme.dark = dark;
  if (Rain) Rain.setColor(accent);
}

/* ---------- background (colour / image / rain) ---------- */
let bgUrl = null;
function applyBackground() {
  const layer = $("bgLayer"), dim = $("bgDim"), rainEl = $("rain");
  if (!layer) return;
  const showImg = S.bg === "image" && !!bgUrl;
  layer.style.display = showImg ? "block" : "none";
  if (showImg) {
    layer.style.backgroundImage = 'url("' + bgUrl + '")';
    layer.style.backgroundSize = S.bgFit === "tile" ? "auto" : S.bgFit;
    layer.style.backgroundRepeat = S.bgFit === "tile" ? "repeat" : "no-repeat";
    layer.style.backgroundPosition = "center";
  }
  dim.style.display = showImg ? "block" : "none";
  dim.style.opacity = String(S.bgDim / 100);
  const rainOn = S.bg === "rain" || S.rainOver;
  rainEl.style.display = rainOn ? "block" : "none";
  if (Rain) { Rain.setEnabled(rainOn); Rain.setSpeed(S.rainSpeed); }
}
async function loadBgImage() {
  try {
    const b = await KV.get("bg");
    if (b) { if (bgUrl) URL.revokeObjectURL(bgUrl); bgUrl = URL.createObjectURL(b); }
  } catch (_) {}
  applyBackground();
}
async function setBgImage(file) {
  if (!file || !/^image\//.test(file.type)) return "Please choose an image file.";
  if (file.size > 30 * 1024 * 1024) return "That image is over 30 MB.";
  try { await KV.set("bg", file); } catch (e) { return "Couldn’t save it: " + e.message; }
  S.bg = "image"; S.bgName = file.name; saveSettings();
  await loadBgImage();
  return "";
}
async function removeBgImage() {
  try { await KV.del("bg"); } catch (_) {}
  if (bgUrl) { URL.revokeObjectURL(bgUrl); bgUrl = null; }
  S.bgName = ""; if (S.bg === "image") S.bg = "rain";
  saveSettings(); applyBackground();
}

/* ---------- binary rain ---------- */
function startRain(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const FONT = 16;
  const still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, hgt = 0, cols = 0, drops = [], last = 0;
  let color = "#00ff41", head = "#c9ffd4", speed = 1, enabled = true;
  const bit = () => (Math.random() < 0.5 ? "0" : "1");

  function resize() {
    w = canvas.clientWidth; hgt = canvas.clientHeight;
    if (!w || !hgt) return;
    canvas.width = w; canvas.height = hgt;
    cols = Math.ceil(w / FONT);
    drops = Array.from({ length: cols }, () => Math.random() * -40);
    ctx.font = FONT + "px ui-monospace, Menlo, Consolas, monospace";
    if (still && enabled) drawStill();
  }
  function drawStill() {   // reduced-motion: one quiet frame instead of animation
    ctx.clearRect(0, 0, w, hgt);
    ctx.globalAlpha = 0.16; ctx.fillStyle = color;
    for (let i = 0; i < cols * 14; i++) ctx.fillText(bit(), Math.floor(Math.random() * cols) * FONT, Math.random() * hgt);
    ctx.globalAlpha = 1;
  }
  function frame(t) {
    requestAnimationFrame(frame);
    if (!enabled || still || document.hidden || !w || t - last < 55 / speed) return;
    last = t;
    ctx.globalCompositeOperation = "destination-out";   // fades older digits into trails, keeps the canvas see-through
    ctx.fillStyle = "rgba(0,0,0,.085)";
    ctx.fillRect(0, 0, w, hgt);
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < cols; i++) {
      const y = drops[i] * FONT;
      if (y > 0) { ctx.fillStyle = Math.random() < 0.08 ? head : color; ctx.fillText(bit(), i * FONT, y); }
      if (y > hgt && Math.random() > 0.975) drops[i] = 0;
      drops[i] += 1;
    }
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize", resize);
  requestAnimationFrame(() => { resize(); requestAnimationFrame(frame); });
  return {
    setColor(c) { color = c; head = mix(c, "#ffffff", 0.75); if (still && enabled && w) drawStill(); },
    setSpeed(s) { speed = clamp(s, 0.2, 3); },
    setEnabled(b) { enabled = !!b; if (!enabled) ctx.clearRect(0, 0, w, hgt); else if (still && w) drawStill(); }
  };
}

/* ---------- saved data (the files’ own localStorage / IndexedDB) ---------- */
const SAVE_PREFIX = "rv:";
const savePrefix = () => SAVE_PREFIX + repo.user + "/" + repo.name + ":";
const nsFor = path => savePrefix() + path + "::";

const Persist = {
  can: () => !!(navigator.storage && navigator.storage.persist),
  async state() { try { return navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch (_) { return false; } },
  async request() { try { return navigator.storage.persist ? await navigator.storage.persist() : false; } catch (_) { return false; } },
  async estimate() { try { return navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (_) { return null; } }
};

async function readSaves() {
  const map = new Map(), pre = savePrefix();
  const entry = path => { let e = map.get(path); if (!e) { e = { path, keys: 0, bytes: 0, idb: [] }; map.set(path, e); } return e; };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(pre)) continue;
      const rest = k.slice(pre.length), j = rest.indexOf("::");
      if (j < 0 || rest.slice(j + 2).includes("\u0001")) continue;   // skip internal bookkeeping keys
      const e = entry(rest.slice(0, j));
      e.keys++; e.bytes += k.length + (localStorage.getItem(k) || "").length;
    }
  } catch (_) {}
  try {
    if (indexedDB.databases) for (const d of await indexedDB.databases()) {
      if (!d.name || !d.name.startsWith(pre)) continue;
      const rest = d.name.slice(pre.length), j = rest.indexOf("::");
      if (j > 0) entry(rest.slice(0, j)).idb.push(d.name);
    }
  } catch (_) {}
  return map;
}
async function clearSaves(path) {
  const ns = nsFor(path);
  try {
    const dead = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(ns)) dead.push(k); }
    dead.forEach(k => localStorage.removeItem(k));
  } catch (_) {}
  try { if (indexedDB.databases) for (const d of await indexedDB.databases()) if (d.name && d.name.startsWith(ns)) indexedDB.deleteDatabase(d.name); } catch (_) {}
}
function download(name, blob) {
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  $("app").appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportSaves() {
  const local = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(SAVE_PREFIX)) local[k] = localStorage.getItem(k); } } catch (_) {}
  const stamp = new Date().toISOString().slice(0, 10);
  download("repo-viewer-saves-" + stamp + ".json", new Blob([JSON.stringify({ app: "repo-viewer", version: 3, local }, null, 1)], { type: "application/json" }));
  return Object.keys(local).length;
}
async function importSaves(file) {
  const data = JSON.parse(await file.text());
  if (!data || data.app !== "repo-viewer" || typeof data.local !== "object") throw new Error("That isn’t a Repo Viewer backup file.");
  let n = 0;
  for (const [k, v] of Object.entries(data.local)) if (k.startsWith(SAVE_PREFIX) && typeof v === "string") { localStorage.setItem(k, v); n++; }
  return n;
}

/* ---------- the Settings menu ---------- */
const SettingsUI = (() => {
  const sync = [];
  const syncAll = () => sync.forEach(f => f());
  let menu, saveBox, persistNote, bgNote, fileInput, importInput, saveNote;

  const sec = (title, ...kids) => h("div", { class: "set-sec" }, h("div", { class: "set-title", text: title }), ...kids);
  const row = (label, ...ctrl) => h("div", { class: "set-row" }, h("span", { class: "set-label", text: label }), ...ctrl);

  function slider(label, key, min, max, step, fmt, onChange) {
    const out = h("span", { class: "set-val" });
    const inp = h("input", { type: "range", min: String(min), max: String(max), step: String(step), "aria-label": label });
    inp.addEventListener("input", () => { S[key] = Number(inp.value); out.textContent = fmt(S[key]); saveSettings(); onChange(); });
    sync.push(() => { inp.value = String(S[key]); out.textContent = fmt(S[key]); });
    const r = row(label, inp, out);
    return r;
  }
  function check(label, key, hint, onChange) {
    const inp = h("input", { type: "checkbox" });
    inp.addEventListener("change", () => { S[key] = inp.checked; saveSettings(); if (onChange) onChange(); });
    sync.push(() => { inp.checked = !!S[key]; });
    return h("label", { class: "cm-check" }, inp, h("span", {}, h("span", { text: label }), hint ? h("span", { class: "cm-hint-inline", text: hint }) : ""));
  }

  async function renderSaves() {
    if (!saveBox) return;
    const map = await readSaves();
    const rows = [...map.values()].sort((a, b) => a.path.localeCompare(b.path));
    if (!rows.length) { saveBox.replaceChildren(h("div", { class: "cm-hint", text: "No saved data from your files yet." })); return; }
    saveBox.replaceChildren(...rows.map(e => {
      const parts = [];
      if (e.keys) parts.push(e.keys + " item" + (e.keys === 1 ? "" : "s") + ", " + fmtSize(e.bytes));
      if (e.idb.length) parts.push(e.idb.length + " database" + (e.idb.length === 1 ? "" : "s"));
      const clear = h("button", { class: "tbtn", text: "Clear" });
      clear.onclick = async () => { await clearSaves(e.path); renderSaves(); };
      return h("div", { class: "save-row" }, h("div", { class: "save-name", title: e.path, text: e.path }), h("div", { class: "save-info", text: parts.join(" · ") }), clear);
    }));
  }
  async function renderPersist() {
    if (!persistNote) return;
    const ok = await Persist.state(), est = await Persist.estimate();
    const use = est && est.usage != null ? "Using " + fmtSize(est.usage) + (est.quota ? " of " + fmtSize(est.quota) : "") + ". " : "";
    persistNote.textContent = use + (Persist.can()
      ? (ok ? "Your browser has promised not to clear this site’s data on its own." : "Your browser may clear this site’s data if it runs low on space.")
      : "This browser can’t protect saved data from being cleared.");
  }

  function mount(topbar) {
    /* theme */
    const swatches = Object.keys(THEMES).map(id => {
      const t = THEMES[id];
      const b = h("button", { class: "swatch", type: "button", "data-theme": id, title: t.name },
        h("span", { class: "sw-dot", style: "background:" + t.accent + ";box-shadow:0 0 0 2px " + t.base + ",0 0 0 3px " + mix(t.base, t.accent, 0.35) }),
        h("span", { text: t.name }));
      b.onclick = () => { S.theme = id; S.accent = ""; S.base = ""; saveSettings(); applyTheme(); syncAll(); };
      return b;
    });
    const accentIn = h("input", { type: "color", class: "set-color", "aria-label": "Accent colour" });
    const baseIn = h("input", { type: "color", class: "set-color", "aria-label": "Base colour" });
    accentIn.addEventListener("input", () => { S.accent = accentIn.value; saveSettings(); applyTheme(); });
    baseIn.addEventListener("input", () => { S.base = baseIn.value; saveSettings(); applyTheme(); });
    sync.push(() => {
      const p = THEMES[S.theme];
      accentIn.value = S.accent || p.accent; baseIn.value = S.base || p.base;
      swatches.forEach(b => { const on = b.getAttribute("data-theme") === S.theme && !S.accent && !S.base; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
    });
    const themeSec = sec("Theme",
      h("div", { class: "swatches" }, ...swatches),
      row("Accent colour", accentIn), row("Base colour", baseIn));

    /* background */
    const segs = [["rain", "Binary rain"], ["color", "Plain colour"], ["image", "My image"]].map(([id, label]) => {
      const b = h("button", { class: "seg", type: "button", "data-bg": id, text: label });
      b.onclick = () => { S.bg = id; saveSettings(); applyBackground(); syncAll(); };
      return b;
    });
    fileInput = h("input", { type: "file", accept: "image/*", style: "display:none" });
    const upBtn = h("button", { class: "tbtn", text: "Upload image…" });
    const rmBtn = h("button", { class: "tbtn", text: "Remove" });
    bgNote = h("div", { class: "cm-note" });
    upBtn.onclick = () => fileInput.click();
    rmBtn.onclick = async () => { await removeBgImage(); syncAll(); };
    fileInput.addEventListener("change", async () => {
      const f = fileInput.files && fileInput.files[0]; fileInput.value = "";
      const err = await setBgImage(f);
      bgNote.className = "cm-note" + (err ? " err" : ""); bgNote.textContent = err;
      syncAll();
    });
    const fitSel = h("select", { class: "set-select", "aria-label": "Image fit" },
      h("option", { value: "cover", text: "Fill the screen" }), h("option", { value: "contain", text: "Fit inside" }), h("option", { value: "tile", text: "Tile" }));
    fitSel.addEventListener("change", () => { S.bgFit = fitSel.value; saveSettings(); applyBackground(); });
    const imgGroup = h("div", { class: "set-group" },
      h("div", { class: "pk-row" }, upBtn, rmBtn), bgNote,
      row("Image fit", fitSel),
      slider("Darken image", "bgDim", 0, 85, 5, v => v + "%", applyBackground));
    const overRow = check("Show binary rain on top", "rainOver", "", applyBackground);
    const speedRow = slider("Rain speed", "rainSpeed", 0.3, 2.5, 0.1, v => v.toFixed(1) + "×", applyBackground);
    sync.push(() => {
      segs.forEach(b => { const on = b.getAttribute("data-bg") === S.bg; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      imgGroup.style.display = S.bg === "image" ? "" : "none";
      overRow.style.display = S.bg === "rain" ? "none" : "";
      speedRow.style.display = (S.bg === "rain" || S.rainOver) ? "" : "none";
      fitSel.value = S.bgFit;
      rmBtn.style.display = bgUrl ? "" : "none";
      if (!bgNote.textContent || !bgNote.classList.contains("err")) bgNote.textContent = bgUrl ? (S.bgName ? "Using: " + S.bgName : "Using your image.") : "No image uploaded yet.";
    });
    const bgSec = sec("Background", h("div", { class: "seg-row" }, ...segs), imgGroup, overRow, speedRow);

    /* display */
    const dispSec = sec("Display",
      slider("Brightness", "brightness", 40, 140, 5, v => v + "%", applyTheme),
      slider("Panel see-through", "panelAlpha", 40, 100, 5, v => (100 - v) + "%", applyTheme));

    /* saved data */
    persistNote = h("div", { class: "cm-hint" });
    const persistBtn = h("button", { class: "tbtn", text: "Protect my data" });
    persistBtn.onclick = async () => { await Persist.request(); renderPersist(); };
    saveBox = h("div", { class: "save-list" });
    importInput = h("input", { type: "file", accept: "application/json,.json", style: "display:none" });
    saveNote = h("div", { class: "cm-note" });
    const exp = h("button", { class: "tbtn", text: "Back up…" });
    const imp = h("button", { class: "tbtn", text: "Restore…" });
    exp.onclick = () => { const n = exportSaves(); saveNote.className = "cm-note"; saveNote.textContent = "Backed up " + n + " saved item" + (n === 1 ? "" : "s") + ". Databases (IndexedDB) aren’t included in backups."; };
    imp.onclick = () => importInput.click();
    importInput.addEventListener("change", async () => {
      const f = importInput.files && importInput.files[0]; importInput.value = "";
      if (!f) return;
      try { const n = await importSaves(f); saveNote.className = "cm-note"; saveNote.textContent = "Restored " + n + " saved item" + (n === 1 ? "" : "s") + "."; renderSaves(); }
      catch (e) { saveNote.className = "cm-note err"; saveNote.textContent = e.message; }
    });
    const dataSec = sec("Saved data",
      h("div", { class: "cm-hint", text: "Anything a file saves (game progress and so on) stays in this browser after you close the tab." }),
      persistNote,
      h("div", { class: "pk-row" }, persistBtn, exp, imp),
      saveNote,
      check("Keep each file’s saved data separate", "isolate",
        "Stops two games overwriting each other’s saves. Saves made before v3 are copied over the first time a game asks for them. Applies the next time a file is opened.", null),
      saveBox, importInput);

    /* session + reset */
    const resetBtn = h("button", { class: "tbtn", text: "Reset all settings" });
    resetBtn.onclick = async () => {
      Object.assign(S, DEFAULTS); saveSettings();
      try { await KV.del("bg"); } catch (_) {}
      if (bgUrl) { URL.revokeObjectURL(bgUrl); bgUrl = null; }
      applyTheme(); applyBackground(); syncAll();
    };
    const sessSec = sec("Session",
      check("Reopen my tabs next time", "reopenTabs", "", null),
      h("div", { class: "pk-row" }, resetBtn));

    menu = h("div", { class: "cloak-menu wide scroll", id: "settingsMenu", role: "dialog", "aria-label": "Settings" },
      h("div", { class: "cm-desc", text: "Settings" }),
      themeSec, bgSec, dispSec, dataSec, sessSec,
      h("div", { class: "cm-hint ver-line", text: "Viewer " + VERSION_NOTE }), fileInput);
    menu.addEventListener("menuopen", () => { syncAll(); renderSaves(); renderPersist(); });

    topbar.querySelector(".spacer").before(makeTab("settingsTab", "Settings", ICONS.gear, menu));
    syncAll();
  }

  return { mount, syncAll };
})();


/* ======================================================================
   Cloaking: about:blank / Blob URL / data:text
   The viewer is placed inside an iframe on a page with the chosen kind of
   address. The iframe URL carries ?cloak=<type> so the viewer knows it is
   cloaked and can show the status box.
   ====================================================================== */
const Cloak = (() => {
  const TYPES = {
    about: { label: "about:blank", text: "Opens the viewer inside an about:blank page, so the address bar reads about:blank. It opens in a new tab and replaces this one." },
    blob:  { label: "Blob URL",    text: "Switches this tab to a blob: address that your browser generates on the fly." },
    data:  { label: "data:text",   text: "Switches this tab to a data:text/html address. Most browsers block this, so you may need to paste the address in yourself. Games can’t keep their saved data in this mode." }
  };
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function detect() {
    let framed = false;
    try { framed = window.top !== window.self; } catch (_) { framed = true; }
    if (!framed) return null;
    const p = new URLSearchParams(location.search).get("cloak");
    if (p && TYPES[p]) return p;
    try {   // same-origin parents can be recognised by their protocol
      const proto = window.top.location.protocol;
      if (proto === "blob:") return "blob";
      if (proto === "about:") return "about";
    } catch (_) {}
    return null;
  }

  const active = detect();
  let menu, titleInput, iconInput, noteEl, optBtns = [];

  const frameSrc = key => { const u = new URL(location.href); u.searchParams.set("cloak", key); return u.href; };
  /* Built-in favicon presets. Click one in the menu, or type "built-in: New Tab" in the favicon box. */
  const PRESET_PREFIX = "built-in: ";
  const PRESETS = {
    "New Tab": {
      title: "New Tab",   // used only when the title box is empty
      icon: ICONS.newtab
    }
  };
  const presetToken = name => PRESET_PREFIX + name;

  /* Favicon must be a full http(s) address, a data:image URL, or a built-in preset.
     "" = none, null = invalid */
  function cleanIcon(v) {
    v = String(v || "").trim();
    if (!v) return "";
    if (v.toLowerCase().startsWith(PRESET_PREFIX)) {
      const want = v.slice(PRESET_PREFIX.length).trim().toLowerCase();
      const hit = Object.keys(PRESETS).find(k => k.toLowerCase() === want);
      return hit ? PRESETS[hit].icon : null;
    }
    if (/^https?:\/\/\S+$/i.test(v) || /^data:image\/[a-z0-9.+-]+[;,]/i.test(v)) return v;
    return null;
  }
  const pageHtml = (src, title, icon) =>
    '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<title>" + esc(title) + "</title>" +
    (icon ? '<link rel="icon" href="' + esc(icon) + '">' : "") + "<style>html,body{margin:0;height:100%;background:#000}" +
    "iframe{display:block;border:0;width:100%;height:100%}</style></head><body>" +
    '<iframe src="' + esc(src) + '" allow="fullscreen; clipboard-write" allowfullscreen></iframe></body></html>';

  function setNote(text, isErr) {
    noteEl.className = "cm-note" + (isErr ? " err" : "");
    noteEl.replaceChildren(document.createTextNode(text || ""));
  }

  /* If this page is still here shortly after, the browser refused to navigate */
  function watchNavigation(onStuck) {
    let left = false;
    const mark = () => { left = true; };
    window.addEventListener("pagehide", mark, { once: true });
    window.addEventListener("beforeunload", mark, { once: true });
    setTimeout(() => { if (!left) onStuck(); }, 1200);
  }

  function openBlob(html) {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    setNote("Switching this tab to a blob: address…");
    watchNavigation(() => setNote("Your browser didn’t switch to the blob: address.", true));
    location.assign(url);
  }

  function openAbout(title, src, icon) {
    /* A page can’t turn its own tab into about:blank and fill it, so the
       blank page opens in a new tab and this tab is then closed or blanked.
       The page is built with DOM calls (not document.write), which keeps its
       address as plain about:blank. */
    const w = window.open("about:blank", "_blank");
    if (!w) { setNote("Pop-up blocked. Allow pop-ups for this site, then try again.", true); return; }
    const d = w.document;
    d.title = title;
    if (icon) {
      const lk = d.createElement("link");
      lk.setAttribute("rel", "icon");
      lk.setAttribute("href", icon);
      d.head.appendChild(lk);
    }
    const st = d.createElement("style");
    st.textContent = "html,body{margin:0;height:100%;background:#000}iframe{display:block;border:0;width:100%;height:100%}";
    d.head.appendChild(st);
    const fr = d.createElement("iframe");
    fr.setAttribute("allow", "fullscreen; clipboard-write");
    fr.setAttribute("allowfullscreen", "");
    fr.src = src;
    d.body.appendChild(fr);
    setNote("Opened in a new about:blank tab. This tab is being closed.");
    setTimeout(() => {
      try { window.close(); } catch (_) {}
      setTimeout(() => location.replace("about:blank"), 250);   // if the browser won’t close it
    }, 450);
  }

  function copyText(text, btn, input) {
    const done = () => { btn.textContent = "Copied"; setTimeout(() => { btn.textContent = "Copy"; }, 1500); };
    const old = () => { try { input.select(); if (document.execCommand("copy")) done(); } catch (_) {} };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, old);
    else old();
  }

  function dataFallback(url) {
    const input = h("input", { class: "cm-input", type: "text", readonly: "readonly", value: url, "aria-label": "data: address" });
    const copy = h("button", { class: "tbtn", text: "Copy" });
    copy.onclick = () => copyText(url, copy, input);
    noteEl.className = "cm-note";
    noteEl.replaceChildren(
      h("div", { text: "Browsers block a page from switching its own tab to a data: address, so nothing changed. Copy the address below, paste it into the address bar and press Enter." }),
      h("div", { class: "cm-copy" }, input, copy));
    copyText(url, copy, input);
  }

  function openData(html) {
    const url = "data:text/html;charset=utf-8," + encodeURIComponent(html);
    setNote("Trying the data: address…");
    watchNavigation(() => dataFallback(url));
    location.href = url;
  }

  function startCloak(key) {
    if (active) return;
    setNote("");
    const title = titleInput.value.trim() || document.title || "Repo Viewer";
    const icon = cleanIcon(iconInput.value);
    if (icon === null) { setNote("The favicon must be a full address starting with https:// (or a data:image/ URL).", true); return; }
    let src;
    try { src = frameSrc(key); }
    catch (e) { setNote("Couldn’t build the cloak page: " + e.message, true); return; }
    if (key === "about") openAbout(title, src, icon);
    else if (key === "blob") openBlob(pageHtml(src, title, icon));
    else openData(pageHtml(src, title, icon));
  }

  function mount(topbar) {
    const status = h("div", { class: "cloak-status", role: "status" },
      h("span", { class: "dot" + (active ? " on" : "") }),
      h("span", { text: active ? "Cloaking active" : "Cloaking inactive" }));
    if (active) status.append(h("span", { class: "cs-type", text: TYPES[active].label }));

    titleInput = h("input", { class: "cm-input", type: "text", maxlength: "60",
      placeholder: "Optional tab title, e.g. My Notes", "aria-label": "Tab title" });
    iconInput = h("input", { class: "cm-input", type: "text",
      placeholder: "Optional favicon URL (https://…)", "aria-label": "Favicon URL" });
    const saved = Store.get("cloak", {});
    titleInput.value = saved.title || "";
    iconInput.value = saved.icon || "";
    const persist = () => Store.set("cloak", { title: titleInput.value, icon: iconInput.value });
    titleInput.addEventListener("input", persist);

    const isPresetOn = name => iconInput.value.trim().toLowerCase() === presetToken(name).toLowerCase();
    const presetBtns = Object.keys(PRESETS).map(name => {
      const b = h("button", { class: "cm-preset", type: "button", "data-preset": name },
        h("img", { src: PRESETS[name].icon, alt: "", width: "16", height: "16" }),
        h("span", { text: name }));
      b.onclick = () => {
        const p = PRESETS[name];
        if (isPresetOn(name)) {                                   // second click turns it off again
          iconInput.value = "";
          if (titleInput.value.trim() === p.title) titleInput.value = "";
        } else {
          iconInput.value = presetToken(name);
          if (!titleInput.value.trim()) titleInput.value = p.title;   // never overwrite a title you typed
        }
        persist(); syncPresets();
      };
      return b;
    });
    const syncPresets = () => presetBtns.forEach(b => {
      const on = isPresetOn(b.getAttribute("data-preset"));
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    iconInput.addEventListener("input", () => { persist(); syncPresets(); });
    syncPresets();
    const presetRow = h("div", { class: "cm-presets" }, h("span", { text: "Favicon presets" }), ...presetBtns);
    noteEl = h("div", { class: "cm-note" });
    optBtns = Object.keys(TYPES).map(key => {
      const b = h("button", { class: "cm-opt", "data-type": key },
        h("span", { class: "cm-name", text: TYPES[key].label }),
        h("span", { class: "cm-text", text: TYPES[key].text }));
      b.onclick = () => startCloak(key);
      return b;
    });
    if (active) {
      optBtns.forEach(b => { b.disabled = true; });
      setNote("Cloaking is already active in this tab (" + TYPES[active].label + ").");
    }

    menu = h("div", { class: "cloak-menu", id: "cloakMenu", role: "dialog", "aria-label": "Cloaking" },
      h("div", { class: "cm-desc", text: "Select Cloaking" }), titleInput, iconInput, presetRow, ...optBtns, noteEl);
    topbar.append(makeTab("cloakTab", "Cloaking", ICONS.cloak, menu), h("div", { class: "spacer" }), status);
  }

  return { mount };
})();


/* ======================================================================
   Panic key
   Press the panic key: the screen turns fully white. It stays white until
   the unlock combination (keys typed in order) is entered.
   ====================================================================== */
const Panic = (() => {
  const MOD_KEYS = ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "NumLock", "ScrollLock", "OS", "Hyper", "Super"];
  const MAX_STEPS = 12;
  const isMod = e => MOD_KEYS.includes(e.key);
  const idOf = e => e.code || ("key:" + String(e.key).toLowerCase());          // physical key, falls back to the character
  const modsOf = e => (e.ctrlKey ? "C" : "") + (e.altKey ? "A" : "") + (e.shiftKey ? "S" : "") + (e.metaKey ? "M" : "");
  function labelOf(e) {
    const c = e.code || "";
    let m;
    if ((m = /^Key([A-Z])$/.exec(c))) return m[1];
    if ((m = /^Digit(\d)$/.exec(c))) return m[1];
    if (c === "Space" || e.key === " ") return "Space";
    if (c === "Backquote") return "`";
    return c || (e.key && e.key.length === 1 ? e.key.toUpperCase() : e.key);
  }
  const specOf = e => ({ c: idOf(e), m: modsOf(e), l: labelOf(e) });
  const nice = s => (s.m.includes("C") ? "Ctrl+" : "") + (s.m.includes("A") ? "Alt+" : "") +
    (s.m.includes("S") ? "Shift+" : "") + (s.m.includes("M") ? "Meta+" : "") + s.l;
  const matches = (e, s) => !!s && idOf(e) === s.c && modsOf(e) === s.m;

  let cfg = Object.assign({ key: null, unlock: [], closeFile: true }, Store.get("panic", {}));
  if (!Array.isArray(cfg.unlock)) cfg.unlock = [];
  const ready = () => !!cfg.key && cfg.unlock.length > 0;
  const save = () => Store.set("panic", cfg);

  let on = false, buffer = [], capture = null, draft = [];
  let overlay, menu, keyBtn, recBtn, chips, noteEl;

  /* ---------- the white screen ---------- */
  function setFlag(v) { try { if (v) sessionStorage.setItem("repo-viewer:panic-on", "1"); else sessionStorage.removeItem("repo-viewer:panic-on"); } catch (_) {} }

  function activate(persist = true) {
    if (on) return;
    on = true; buffer = [];
    closeMenus();
    stopCapture();
    overlay.style.display = "block";
    document.documentElement.style.background = "#fff";
    const stg = $("stage"); if (stg) stg.setAttribute("inert", "");
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {}
    try { document.querySelectorAll("video, audio").forEach(m => m.pause()); } catch (_) {}
    if (cfg.closeFile) closeAllTabs();
    try { overlay.focus(); } catch (_) {}
    if (persist) setFlag(true);
  }

  function deactivate() {
    on = false; buffer = [];
    overlay.style.display = "none";
    document.documentElement.style.background = "";
    const stg = $("stage"); if (stg) stg.removeAttribute("inert");
    setFlag(false);
  }

  /* ---------- keyboard ---------- */
  const typing = e => {
    const t = e.target, tag = ((t && t.localName) || "").toLowerCase();
    const editable = tag === "input" || tag === "textarea" || tag === "select" || !!(t && t.isContentEditable);
    return editable && !e.ctrlKey && !e.altKey && !e.metaKey && String(e.key).length === 1;   // a letter going into a text box
  };
  const swallow = e => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };

  function onKey(e) {
    if (capture && menu && !menu.classList.contains("open")) stopCapture();   // menu was closed while recording
    if (capture) { swallow(e); record(e); return; }
    if (on) {                                     // white screen: swallow everything and watch for the unlock combination
      swallow(e);
      if (isMod(e) || e.repeat) return;
      buffer.push({ c: idOf(e), m: modsOf(e) });
      const n = cfg.unlock.length;
      if (buffer.length > n) buffer.splice(0, buffer.length - n);
      if (n && buffer.length === n && buffer.every((b, i) => b.c === cfg.unlock[i].c && b.m === cfg.unlock[i].m)) deactivate();
      return;
    }
    if (!ready() || e.repeat || isMod(e) || !matches(e, cfg.key) || typing(e)) return;
    swallow(e);
    activate();
  }

  /* ---------- settings menu ---------- */
  function stopCapture() {
    if (capture === "unlock" && draft.length) { cfg.unlock = draft.slice(); save(); }
    capture = null; draft = [];
    render();
  }
  function startCapture(kind) {
    if (capture === kind) { stopCapture(); return; }
    stopCapture();
    capture = kind; draft = [];
    render();
  }
  function record(e) {
    if (isMod(e) || e.repeat) return;
    const s = specOf(e);
    if (capture === "key") { cfg.key = s; save(); capture = null; }
    else if (draft.length < MAX_STEPS) draft.push(s);
    render();
  }

  function render() {
    if (!menu) return;
    keyBtn.textContent = capture === "key" ? "Press a key…" : cfg.key ? nice(cfg.key) : "Not set. Click, then press a key";
    keyBtn.classList.toggle("rec", capture === "key");
    recBtn.textContent = capture === "unlock" ? "Done" : cfg.unlock.length ? "Re-record" : "Record";
    recBtn.classList.toggle("rec", capture === "unlock");
    const steps = capture === "unlock" ? draft : cfg.unlock;
    chips.replaceChildren(...(steps.length
      ? steps.map(s => h("span", { class: "chip", text: nice(s) }))
      : [h("span", { class: "chip empty", text: capture === "unlock" ? "Press your keys in order…" : "No keys recorded" })]));
    noteEl.className = "cm-note";
    noteEl.textContent = ready()
      ? "Panic key is on. Press " + nice(cfg.key) + " to turn the screen white. Type " + cfg.unlock.map(nice).join("  ") + " to bring it back."
      : "Set a panic key and an unlock combination to turn it on.";
  }

  function mount(topbar) {
    overlay = h("div", { id: "panicOverlay", tabindex: "-1", "aria-hidden": "true" });
    $("app").appendChild(overlay);

    keyBtn = h("button", { class: "cm-keybtn" });
    recBtn = h("button", { class: "tbtn" });
    const clearKey = h("button", { class: "tbtn", text: "Clear" });
    const clearSteps = h("button", { class: "tbtn", text: "Clear" });
    chips = h("div", { class: "pk-chips" });
    noteEl = h("div", { class: "cm-note" });
    const check = h("input", { type: "checkbox", id: "panicClose" });
    check.checked = !!cfg.closeFile;
    check.addEventListener("change", () => { cfg.closeFile = check.checked; save(); });

    keyBtn.onclick = () => startCapture("key");
    recBtn.onclick = () => startCapture("unlock");
    clearKey.onclick = () => { stopCapture(); cfg.key = null; save(); render(); };
    clearSteps.onclick = () => { capture = null; draft = []; cfg.unlock = []; save(); render(); };

    menu = h("div", { class: "cloak-menu", id: "panicMenu", role: "dialog", "aria-label": "Panic key" },
      h("div", { class: "cm-desc", text: "Panic key" }),
      h("div", { class: "cm-hint", text: "Press your panic key and the screen turns fully white. It stays white until you type your unlock combination." }),
      h("div", { class: "cm-label", text: "Panic key" }),
      h("div", { class: "pk-row" }, keyBtn, clearKey),
      h("div", { class: "cm-label", text: "Unlock combination (keys typed in order)" }),
      chips,
      h("div", { class: "pk-row" }, recBtn, clearSteps),
      h("label", { class: "cm-check", for: "panicClose" }, check,
        h("span", { text: "Close all open tabs when panic is pressed (stops their sound)" })),
      noteEl,
      h("div", { class: "cm-hint", text: "Plain letters typed into a text box won’t trigger the panic key." }));
    menu.addEventListener("menuclose", () => stopCapture());

    topbar.querySelector(".spacer").before(makeTab("panicTab", "Panic key", ICONS.key, menu));
    document.addEventListener("keydown", onKey, true);   // capture phase: runs before everything else
    render();

    let wasOn = false;
    try { wasOn = sessionStorage.getItem("repo-viewer:panic-on") === "1"; } catch (_) {}
    if (wasOn && ready()) activate(false);   // a reload doesn’t end the white screen
  }

  return { mount, attach: doc => { try { doc.addEventListener("keydown", onKey, true); } catch (_) {} } };
})();

/* Compare the version in style.css with this file's. Retries because the stylesheet can still be loading. */

/* ======================================================================
   Repo viewer
   ====================================================================== */
function detectRepo() {
  const q = new URLSearchParams(location.search);
  let user = q.get("user") || CONFIG.user;
  let name = q.get("repo") || CONFIG.repo;
  let ref  = q.get("ref")  || CONFIG.ref;
  if (!user || !name) {
    const host = location.hostname;
    const parts = location.pathname.split("/").filter(Boolean);
    if (host.endsWith("jsdelivr.net") && parts[0] === "gh") {
      user = parts[1];
      [name, ref] = (parts[2] || "").split("@");
    } else if (host.endsWith("githack.com") || host === "raw.githubusercontent.com") {
      [user, name, ref] = parts;
    } else if (host.endsWith(".github.io")) {
      user = host.split(".")[0];
      name = parts[0] || host;
    }
  }
  return { user, name, ref };
}

const encPath = p => p.split("/").map(encodeURIComponent).join("/");
const ext = p => (p.split(".").pop() || "").toLowerCase();
const jsdRoot  = () => `https://cdn.jsdelivr.net/gh/${repo.user}/${repo.name}@${repo.ref}/`;
const hackRoot = () => `https://raw.githack.com/${repo.user}/${repo.name}/${repo.ref}/`;   // right Content-Type, no 50 MB repo limit
/* repo.big = jsDelivr said the repo is over its 50 MB limit */
const fileUrl  = p => repo.big ? rawUrl(p) : jsdRoot() + encPath(p);
const liveRoot = () => repo.big ? hackRoot() : jsdRoot();   // base for pages that are rendered / opened
const rawUrl  = p => `https://raw.githubusercontent.com/${repo.user}/${repo.name}/${repo.ref}/${encPath(p)}`;

/* Try jsDelivr first, then fall back to raw.githubusercontent.com (handles stale CDN cache) */
async function fetchFile(p) {
  let last;
  for (const u of [...new Set([fileUrl(p), rawUrl(p)])]) {
    try {
      const r = await fetch(u);
      if (r.ok) return r;
      last = new Error("HTTP " + r.status);
    } catch (e) { last = e; }
  }
  throw last;
}

function media(tag, path) {
  const props = tag === "img" ? { src: fileUrl(path), alt: "" } : { src: fileUrl(path), controls: "controls" };
  const el = h(tag, props);
  let retried = false;
  el.onerror = () => {
    if (!retried) { retried = true; el.setAttribute("src", rawUrl(path)); }
    else el.replaceWith(msg("Couldn't load this file.", true));
  };
  return el;
}

/* ---------- File list ----------
   Order tried:  1) jsDelivr API   2) files.json in the repo   3) GitHub API   4) last saved list
   - jsDelivr’s API answers 403 for GitHub repos over 50 MB.
   - GitHub’s anonymous API answers 403 once ~60 requests/hour are used from one network.
   - files.json (a plain list of paths) has neither limit. */
const listCacheKey = () => "repo-viewer:list:" + repo.user + "/" + repo.name;
function cacheGet() {
  try { const o = JSON.parse(localStorage.getItem(listCacheKey()) || "null"); return o && Array.isArray(o.files) ? o : null; }
  catch (_) { return null; }
}
function cachePut(ref, list) {
  try { localStorage.setItem(listCacheKey(), JSON.stringify({ t: Date.now(), ref, files: list })); } catch (_) {}
}

async function apiFetch(url) {
  const res = await fetch(url);
  if (!res.ok) {
    let detail = "";
    try { const j = await res.clone().json(); detail = (j && (j.message || (j.error && j.error.message))) || ""; } catch (_) {}
    const e = new Error("HTTP " + res.status + (detail ? " – " + String(detail).slice(0, 140) : ""));
    e.status = res.status;
    throw e;
  }
  return res;
}

function parseManifest(data) {
  if (typeof data === "string") data = [data];
  const arr = Array.isArray(data) ? data : (data && Array.isArray(data.files) ? data.files : null);
  if (!arr) throw new Error("not a list of paths");
  return arr
    .map(x => typeof x === "string" ? { path: x, size: 0 } : { path: (x && (x.path || x.name)) || "", size: (x && x.size) || 0 })
    .map(f => ({ path: String(f.path).replace(/\\/g, "/").replace(/^\/+/, ""), size: f.size }))
    .filter(f => f.path && !f.path.endsWith("/"));
}

/* Accepts a JSON list OR plain text with one path per line, in UTF-8 or UTF-16
   (Windows PowerShell’s ">" saves UTF-16, so "git ls-files > files.json" works there too). */
async function readManifest(res) {
  const buf = new Uint8Array(await res.arrayBuffer());
  let enc = "utf-8";
  if (buf[0] === 0xFF && buf[1] === 0xFE) enc = "utf-16le";
  else if (buf[0] === 0xFE && buf[1] === 0xFF) enc = "utf-16be";
  const text = new TextDecoder(enc).decode(buf).replace(/^\uFEFF/, "");
  try { return parseManifest(JSON.parse(text)); }
  catch (e) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length && !/^[\[{"]/.test(lines[0])) return parseManifest(lines);
    const err = new Error("could not be read (" + e.message + ")");
    err.parse = true;
    throw err;
  }
}

async function fetchManifest(ref) {
  const urls = [
    `https://cdn.jsdelivr.net/gh/${repo.user}/${repo.name}@${ref}/files.json`,
    `https://raw.githubusercontent.com/${repo.user}/${repo.name}/${ref}/files.json`
  ];
  let last;
  for (const u of urls) {
    try {
      const res = await fetch(u);
      if (!res.ok) { last = new Error("HTTP " + res.status); continue; }
      return await readManifest(res);
    } catch (e) { last = e; }
  }
  throw last;
}

async function loadFileList() {
  const refs = [repo.ref, "main", "master"].filter((v, i, a) => v && a.indexOf(v) === i);
  const errors = [], hints = [];
  const done = (ref, list, via) => { repo.ref = ref; repo.via = via; if (via !== "saved") cachePut(ref, list); return list; };
  let sizeLimit = false, rateLimit = false;

  /* 1. jsDelivr API */
  for (const ref of refs) {
    try {
      status("Trying jsDelivr list @" + ref + "…");
      const res = await apiFetch(`https://data.jsdelivr.com/v1/package/gh/${repo.user}/${repo.name}@${ref}/flat`);
      const data = await res.json();
      if (!data || !Array.isArray(data.files)) throw new Error("unexpected response");
      return done(ref, data.files.map(f => ({ path: f.name.replace(/^\//, ""), size: f.size })), "jsDelivr");
    } catch (e) {
      errors.push("jsDelivr API @" + ref + ": " + e.message);
      if (e.status === 403) { sizeLimit = true; repo.big = true; break; }   // repo-wide limit, other branches won’t help
    }
  }

  /* 2. files.json in the repo */
  for (const ref of refs) {
    try {
      status("Looking for files.json @" + ref + "…");
      return done(ref, await fetchManifest(ref), "files.json");
    } catch (e) { if (e.parse) errors.push("files.json @" + ref + ": " + e.message); /* otherwise: not there, which is normal */ }
  }

  /* 3. GitHub API */
  for (const ref of refs) {
    try {
      status("Trying GitHub list @" + ref + "…");
      const res = await apiFetch(`https://api.github.com/repos/${repo.user}/${repo.name}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
      const data = await res.json();
      if (!data || !Array.isArray(data.tree)) throw new Error("unexpected response");
      return done(ref, data.tree.filter(t => t.type === "blob").map(t => ({ path: t.path, size: t.size })), "GitHub");
    } catch (e) {
      errors.push("GitHub API @" + ref + ": " + e.message);
      if (e.status === 403) { rateLimit = true; break; }
    }
  }

  /* 4. last list that worked on this device */
  const saved = cacheGet();
  if (saved) { repo.savedAt = saved.t; return done(saved.ref || refs[0], saved.files, "saved"); }

  if (sizeLimit) hints.push("jsDelivr refuses to list GitHub repos over 50 MB, which is what the jsDelivr 403 means. Files are read from raw.githubusercontent.com instead.");
  if (rateLimit) hints.push("GitHub’s anonymous API allows about 60 requests per hour per network, and that limit looks used up. Waiting about an hour also fixes it.");
  hints.push("Fix that works either way: add a files.json (a list of your file paths) to the repo root. Run this in the repo folder (works in PowerShell, cmd and bash), then commit the file:");
  hints.push("$ git -c core.quotepath=false ls-files > files.json");
  if (!sizeLimit && !rateLimit) hints.push("Also check that the repo is public and the branch name is right.");

  const err = new Error("no source worked");
  err.details = errors;
  err.hints = hints;
  throw err;
}


function icon(path) {
  const e = ext(path);
  if (IMG.includes(e)) return "🖼️";
  if (VIDEO.includes(e)) return "🎬";
  if (AUDIO.includes(e)) return "🎵";
  if (["html","htm"].includes(e)) return "🌐";
  if (["md","markdown"].includes(e)) return "📝";
  if (e === "pdf") return "📕";
  if (BINARY.includes(e)) return "📦";
  if (["js","ts","py","css","json","java","c","cpp","go","rs","sh","yml","yaml"].includes(e)) return "📜";
  return "📄";
}

function renderList(filter = "") {
  const list = $("fileList");
  const f = filter.trim().toLowerCase();
  const shown = files.filter(x => !f || x.path.toLowerCase().includes(f));
  if (!shown.length) { list.replaceChildren(msg(files.length ? "No files match your filter." : "No other files found in this repo.")); return; }

  const nodes = [];
  let lastDir = null;
  shown.forEach(file => {
    const i = file.path.lastIndexOf("/");
    const dir = i === -1 ? "" : file.path.slice(0, i);
    const base = i === -1 ? file.path : file.path.slice(i + 1);
    if (dir !== lastDir) {
      nodes.push(h("div", { class: "folder", text: dir ? "📁 " + dir : "📁 (root)" }));
      lastDir = dir;
    }
    nodes.push(h("button", {
      class: "file-btn" + (activeTab && activeTab.path === file.path ? " active" : "") + (tabForPath(file.path) ? " open" : ""),
      "data-path": file.path,
      title: file.path + (file.size ? " · " + fmtSize(file.size) : ""),
      onclick: () => openFile(file.path)
    }, h("span", { text: icon(file.path) }), h("span", { class: "name", text: base })));
  });
  list.replaceChildren(...nodes);
}


/* ======================================================================
   Open files = tabs. Each tab keeps its own page alive while you switch.
   ====================================================================== */
const tabs = [];
let activeTab = null, tabSeq = 0;
const tabForPath = p => tabs.find(t => t.path === p);

function openFile(path) {
  FilesPanel.close();
  let t = tabForPath(path);
  if (!t) t = createTab(path);
  activateTab(t);
  saveSession();
  return t;
}
function createTab(path) {
  const t = { id: ++tabSeq, path, ext: ext(path), el: h("div", { class: "tabview" }), text: "", showSource: false, canToggle: false, blobUrl: null, closed: false, cleanup: null };
  t.el.style.display = "none";
  t.el.replaceChildren(msg("Loading…"));
  $("view").appendChild(t.el);
  tabs.push(t);
  loadTab(t);
  renderTaskbar();
  return t;
}
function pauseMedia(t) { try { t.el.querySelectorAll("video, audio").forEach(m => m.pause()); } catch (_) {} }
function activateTab(t) {
  const prev = activeTab;
  if (prev && prev !== t) { prev.el.style.display = "none"; pauseMedia(prev); }
  activeTab = t;
  t.el.style.display = "block";
  const desk = $("desk"); if (desk) desk.style.display = "none";
  syncToolbar(); markFiles(); renderTaskbar();
  try { history.replaceState(null, "", "#" + encodeURIComponent(t.path)); } catch (_) {}
}
function closeTab(t) {
  if (t.closed) return;
  t.closed = true;
  const i = tabs.indexOf(t);
  if (t.blobUrl) { URL.revokeObjectURL(t.blobUrl); t.blobUrl = null; }
  if (t.cleanup) { try { t.cleanup(); } catch (_) {} }
  t.el.remove();
  tabs.splice(i, 1);
  if (activeTab === t) {
    activeTab = null;
    const next = tabs[i] || tabs[i - 1];
    if (next) activateTab(next);
    else {
      const d = $("desk"); if (d) d.style.display = "";
      syncToolbar();
      try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
    }
  }
  renderTaskbar(); markFiles(); saveSession();
}
/* Used by the panic key: closes every tab (this also stops any sound they were playing) */
function closeAllTabs() { [...tabs].forEach(closeTab); }

function syncToolbar() {
  const t = activeTab;
  const raw = $("rawLink"), live = $("liveLink"), tog = $("toggleBtn"), title = $("title");
  if (!title) return;
  if (!t) { title.textContent = "No file open"; raw.style.display = live.style.display = tog.style.display = "none"; return; }
  title.textContent = t.path;
  raw.setAttribute("href", fileUrl(t.path)); raw.style.display = "";
  const showLive = repo.big && ["html", "htm"].includes(t.ext);
  live.style.display = showLive ? "" : "none";
  if (showLive) live.setAttribute("href", liveRoot() + encPath(t.path));
  if (t.canToggle) {
    tog.style.display = "";
    tog.textContent = t.showSource ? "Show rendered" : "Show source";
    tog.onclick = () => { t.showSource = !t.showSource; drawTab(t); syncToolbar(); };
  } else tog.style.display = "none";
}
function markFiles() {
  document.querySelectorAll("#fileList .file-btn").forEach(b => {
    const p = b.getAttribute("data-path");
    b.classList.toggle("active", !!activeTab && activeTab.path === p);
    b.classList.toggle("open", !!tabForPath(p));
  });
}
function renderTaskbar() {
  const box = $("tasks");
  if (!box) return;
  box.replaceChildren(...tabs.map(t => {
    const x = h("button", { class: "task-x", title: "Close tab", "aria-label": "Close " + t.path, text: "✕" });
    x.onclick = e => { e.stopPropagation(); closeTab(t); };
    const b = h("div", { class: "task" + (t === activeTab ? " active" : ""), role: "tab", tabindex: "0", title: t.path, "aria-selected": t === activeTab ? "true" : "false" },
      h("span", { class: "task-ico", text: icon(t.path) }), h("span", { class: "task-name", text: t.path.split("/").pop() }), x);
    b.onclick = e => { e.stopPropagation(); activateTab(t); };
    b.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activateTab(t); } };
    b.onauxclick = e => { if (e.button === 1) { e.preventDefault(); closeTab(t); } };
    return b;
  }));
  const act = box.querySelector(".task.active");
  if (act) {   // keep the active tab in view without scrolling the page
    if (act.offsetLeft < box.scrollLeft) box.scrollLeft = act.offsetLeft - 4;
    else if (act.offsetLeft + act.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = act.offsetLeft + act.offsetWidth - box.clientWidth + 4;
  }
}
function saveSession() {
  if (!S.reopenTabs) return;
  Store.set("session", { paths: tabs.map(t => t.path), active: activeTab ? activeTab.path : "" });
}
function restoreSession(initial) {
  if (!S.reopenTabs) return;
  const ses = Store.get("session", null);
  if (!ses || !Array.isArray(ses.paths)) return;
  ses.paths.filter(p => files.some(f => f.path === p)).forEach(p => { if (!tabForPath(p)) createTab(p); });
  const a = tabForPath(initial) || tabForPath(ses.active) || tabs[0];
  if (a) activateTab(a);
}

/* ---------- loading what a tab shows ---------- */
async function loadTab(t) {
  const path = t.path, e = t.ext, url = fileUrl(path);
  const info = files.find(f => f.path === path);
  const put = (...nodes) => { if (!t.closed) t.el.replaceChildren(...nodes); };
  try {
    if (IMG.includes(e))   { put(media("img", path)); return; }
    if (VIDEO.includes(e)) { put(mountVideo(t)); return; }
    if (AUDIO.includes(e)) { put(media("audio", path)); return; }
    if (BINARY.includes(e)) {
      put(h("div", { class: "msg" },
        h("div", { text: "This file type can’t be previewed" + (info && info.size ? " (" + fmtSize(info.size) + ")" : "") + "." }),
        h("p", {}, h("a", { class: "tbtn", href: url, target: "_blank", rel: "noopener", text: "Open / download" }))));
      return;
    }
    const res = await fetchFile(path);
    const buf = await res.arrayBuffer();
    if (t.closed) return;
    if (e === "pdf") {
      t.blobUrl = URL.createObjectURL(new Blob([buf], { type: "application/pdf" }));
      put(h("iframe", { src: t.blobUrl, allow: "fullscreen" }));
      return;
    }
    const probe = new Uint8Array(buf, 0, Math.min(buf.byteLength, 8000));
    if (probe.includes(0)) {
      put(h("div", { class: "msg" }, h("div", { text: "This looks like a binary file." }),
        h("p", {}, h("a", { class: "tbtn", href: url, target: "_blank", rel: "noopener", text: "Open / download" }))));
      return;
    }
    let text = new TextDecoder("utf-8").decode(buf);
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT) + "\n\n… (file truncated — use “Open raw” to see the rest)";
    t.text = text;
    t.canToggle = ["html", "htm"].includes(e) || (["md", "markdown"].includes(e) && !!window.marked);
    drawTab(t);
    if (t === activeTab) syncToolbar();
  } catch (err) {
    put(h("div", { class: "msg error" },
      h("div", { text: "Couldn’t load “" + path + "”: " + err.message }),
      h("p", {}, h("a", { class: "tbtn", href: url, target: "_blank", rel: "noopener", text: "Try opening raw" }))));
  }
}

/* put a snippet at the top of an HTML document without pushing it into quirks mode */
function injectHead(text, snippet) {
  let m;
  if ((m = /<head(?:\s[^>]*)?>/i.exec(text))) return text.slice(0, m.index + m[0].length) + snippet + text.slice(m.index + m[0].length);
  if ((m = /<html(?:\s[^>]*)?>/i.exec(text))) return text.slice(0, m.index + m[0].length) + "<head>" + snippet + "</head>" + text.slice(m.index + m[0].length);
  if ((m = /<!doctype[^>]*>/i.exec(text))) return text.slice(0, m.index + m[0].length) + snippet + text.slice(m.index + m[0].length);
  return snippet + text;
}

/* Runs inside each opened page BEFORE its own scripts. It gives the page its own private slice of
   localStorage / IndexedDB (named after the file), so two files can’t overwrite each other’s saves.
   Everything is still stored permanently in the browser, so it is there next time you come back. */
function SAVE_SHIM(NS) {
  try {
    var ls = window.localStorage;
    var CLR = NS + "\u0001cleared";
    var tomb = function (k) { return NS + "\u0001x:" + k; };
    var own = function () {
      var out = [];
      for (var i = 0; i < ls.length; i++) {
        var n = ls.key(i);
        if (n && n.indexOf(NS) === 0 && n.indexOf("\u0001", NS.length) === -1) out.push(n.slice(NS.length));
      }
      return out;
    };
    var api = {
      getItem: function (k) {
        k = String(k);
        var v = ls.getItem(NS + k);
        if (v !== null) return v;
        // saves made before the per-file split: copy over the first time the page asks for them
        if (ls.getItem(CLR) === null && ls.getItem(tomb(k)) === null && !/^(rv:|repo-viewer:)/.test(k)) {
          var old = ls.getItem(k);
          if (old !== null) { try { ls.setItem(NS + k, old); } catch (e) {} return old; }
        }
        return null;
      },
      setItem: function (k, v) { k = String(k); ls.setItem(NS + k, String(v)); ls.removeItem(tomb(k)); },
      removeItem: function (k) { k = String(k); ls.removeItem(NS + k); ls.setItem(tomb(k), "1"); },
      clear: function () { own().forEach(function (k) { ls.removeItem(NS + k); }); ls.setItem(CLR, "1"); },
      key: function (i) { var o = own(); return i >= 0 && i < o.length ? o[i] : null; }
    };
    var proxy = new Proxy(api, {
      get: function (t, p) {
        if (p === "length") return own().length;
        if (typeof p === "symbol") return undefined;
        if (p in t) return t[p];
        var v = api.getItem(p);
        return v === null ? undefined : v;
      },
      set: function (t, p, v) { if (typeof p === "symbol") return false; api.setItem(p, v); return true; },
      has: function (t, p) { return (p in t) || (typeof p === "string" && api.getItem(p) !== null); },
      deleteProperty: function (t, p) { if (typeof p === "string") api.removeItem(p); return true; },
      ownKeys: function () { return own(); },
      getOwnPropertyDescriptor: function (t, p) {
        if (typeof p !== "string" || p in t) return undefined;
        var v = api.getItem(p);
        return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true };
      }
    });
    Object.defineProperty(window, "localStorage", { configurable: true, get: function () { return proxy; } });
  } catch (e) {}
  try {
    var idb = window.indexedDB;
    if (idb && idb.open) {
      var wrapped = {
        open: function (n, v) { return v === undefined ? idb.open(NS + n) : idb.open(NS + n, v); },
        deleteDatabase: function (n) { return idb.deleteDatabase(NS + n); },
        cmp: function (a, b) { return idb.cmp(a, b); },
        databases: function () {
          return idb.databases ? idb.databases().then(function (l) {
            return l.filter(function (d) { return d.name && d.name.indexOf(NS) === 0; })
              .map(function (d) { return { name: d.name.slice(NS.length), version: d.version }; });
          }) : Promise.resolve([]);
        }
      };
      Object.defineProperty(window, "indexedDB", { configurable: true, get: function () { return wrapped; } });
    }
  } catch (e) {}
}
const shimTag = path => "<script>(" + SAVE_SHIM.toString() + ")(" + JSON.stringify(nsFor(path)).replace(/</g, "\\u003c") + ");<\/script>";

function mdStyle() {
  const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
  return 'body{max-width:860px;margin:0 auto;padding:24px;line-height:1.6;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:' + g("--text") + ";background:" + g("--bg") + "}" +
    "pre{background:" + g("--accent-bg") + ";padding:12px;border-radius:6px;overflow:auto}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:90%}" +
    "img{max-width:100%}table{border-collapse:collapse}th,td{border:1px solid " + g("--border") + ";padding:6px 12px}a{color:" + g("--accent") + "}" +
    "blockquote{margin:0;padding-left:1em;border-left:4px solid " + g("--border") + ";color:" + g("--muted") + "}";
}

function drawTab(t) {
  const e = t.ext, isHtml = ["html", "htm"].includes(e), isMd = ["md", "markdown"].includes(e);
  const dir = t.path.includes("/") ? t.path.slice(0, t.path.lastIndexOf("/")) : "";
  const base = liveRoot() + (dir ? encPath(dir) + "/" : "");
  const put = (...n) => { if (!t.closed) t.el.replaceChildren(...n); };
  if (!t.showSource && isHtml) {
    const doc = injectHead(t.text, '<base href="' + base + '">' + (S.isolate ? shimTag(t.path) : ""));
    const f = h("iframe", {
      sandbox: "allow-scripts allow-same-origin allow-forms allow-popups allow-modals",
      allow: "fullscreen", allowfullscreen: "allowfullscreen", srcdoc: doc
    });
    hookLinks(f, base);
    put(f);
  } else if (!t.showSource && isMd && window.marked) {
    const doc = '<!DOCTYPE html><html><head><meta charset="utf-8"/><base href="' + base + '"/><style>' + mdStyle() + "</style></head><body>" + window.marked.parse(t.text) + "</body></html>";
    const f = h("iframe", { sandbox: "allow-same-origin allow-popups", srcdoc: doc });
    hookLinks(f, base);
    put(f);
  } else {
    put(h("pre", { text: t.text }));
  }
}

/* ======================================================================
   Video editor: cut parts out of the timeline, crop the picture, save a new file
   ====================================================================== */
function mountVideo(t) {
  const path = t.path;
  const st = { cuts: [], crop: { l: 0, t: 0, r: 0, b: 0 }, skip: true, dur: 0, busy: false, cancel: false, cors: true };
  const video = h("video", { playsinline: "", preload: "metadata", crossorigin: "anonymous" });

  /* try jsDelivr, then raw.githubusercontent.com (both allow editing); last resort: plain playback */
  let stage = 0;
  const srcs = [() => ({ u: fileUrl(path), cors: true }), () => ({ u: rawUrl(path), cors: true }), () => ({ u: fileUrl(path), cors: false })];
  function trySrc() {
    const s = srcs[stage]();
    st.cors = s.cors;
    if (!s.cors) video.removeAttribute("crossorigin");
    video.setAttribute("src", s.u);
  }
  video.addEventListener("error", () => {
    if (++stage < srcs.length) trySrc();
    else wrap.replaceChildren(msg("Couldn’t play this video.", true));
  });

  const fmt = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return m + ":" + (s - m * 60).toFixed(1).padStart(4, "0"); };
  const parse = s => { s = String(s).trim(); if (!s) return NaN; const p = s.split(":").map(Number); return p.some(isNaN) ? NaN : p.reduce((a, v) => a * 60 + v, 0); };
  const keptSegs = () => {
    const out = []; let p = 0;
    for (const c of st.cuts) { if (c.s > p + 0.01) out.push({ s: p, e: c.s }); p = Math.max(p, c.e); }
    if (st.dur - p > 0.01) out.push({ s: p, e: st.dur });
    return out;
  };

  /* picture area (crop preview) */
  const stageEl = h("div", { class: "v-stage" }, video);
  const stageWrap = h("div", { class: "v-stagewrap" }, stageEl);
  function fit() {
    const c = st.crop, w = 100 - c.l - c.r, hh = 100 - c.t - c.b;
    const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
    const aspect = (vw * w) / (vh * hh);
    const maxW = Math.max(60, stageWrap.clientWidth - 16), maxH = Math.max(60, stageWrap.clientHeight - 16);
    let sw = maxW, sh = sw / aspect;
    if (sh > maxH) { sh = maxH; sw = sh * aspect; }
    stageEl.style.width = Math.floor(sw) + "px"; stageEl.style.height = Math.floor(sh) + "px";
    video.style.width = (10000 / w) + "%"; video.style.height = (10000 / hh) + "%";
    video.style.left = (-c.l / w * 100) + "%"; video.style.top = (-c.t / hh * 100) + "%";
  }

  /* transport */
  const playBtn = h("button", { class: "tbtn", text: "Play" });
  const timeEl = h("span", { class: "v-time", text: "0:00.0 / 0:00.0" });
  const vol = h("input", { type: "range", min: "0", max: "1", step: "0.05", "aria-label": "Volume", class: "v-vol" });
  vol.value = "1";
  vol.addEventListener("input", () => { video.volume = Number(vol.value); });
  playBtn.onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
  const tl = h("div", { class: "v-tl", tabindex: "0", role: "slider", "aria-label": "Timeline" });
  const head = h("div", { class: "v-head" });
  tl.append(head);
  function seekFromEvent(ev) { const r = tl.getBoundingClientRect(); if (st.dur) video.currentTime = clamp((ev.clientX - r.left) / r.width, 0, 1) * st.dur; }
  tl.addEventListener("pointerdown", ev => {
    seekFromEvent(ev);
    const move = e2 => seekFromEvent(e2), up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  });
  tl.addEventListener("keydown", e => { if (e.key === "ArrowRight") video.currentTime += 1; if (e.key === "ArrowLeft") video.currentTime -= 1; });
  function updateHead() {
    if (st.dur) head.style.left = (video.currentTime / st.dur * 100) + "%";
    timeEl.textContent = fmt(video.currentTime) + " / " + fmt(st.dur);
  }
  let raf = 0;
  function loop() {
    raf = 0;
    if (video.paused || video.ended) { updateHead(); return; }
    if (st.skip) {   // jump over anything you have cut out
      const c = st.cuts.find(c => video.currentTime >= c.s && video.currentTime < c.e - 0.03);
      if (c) { if (c.e >= st.dur - 0.05) { video.pause(); video.currentTime = Math.max(0, c.s); } else video.currentTime = c.e; }
    }
    updateHead();
    raf = requestAnimationFrame(loop);
  }
  video.addEventListener("play", () => { playBtn.textContent = "Pause"; if (!raf) raf = requestAnimationFrame(loop); });
  video.addEventListener("pause", () => { playBtn.textContent = "Play"; updateHead(); });
  video.addEventListener("ended", () => { playBtn.textContent = "Play"; updateHead(); });
  video.addEventListener("seeked", updateHead);
  video.addEventListener("timeupdate", updateHead);
  video.addEventListener("loadedmetadata", () => { st.dur = video.duration || 0; fit(); drawCuts(); updateHead(); });

  /* cutting */
  const startIn = h("input", { class: "cm-input v-in", type: "text", placeholder: "Start, e.g. 0:12.5", "aria-label": "Cut start" });
  const endIn = h("input", { class: "cm-input v-in", type: "text", placeholder: "End, e.g. 0:20", "aria-label": "Cut end" });
  const startNow = h("button", { class: "tbtn", text: "Now", title: "Use the current time" });
  const endNow = h("button", { class: "tbtn", text: "Now", title: "Use the current time" });
  startNow.onclick = () => { startIn.value = fmt(video.currentTime); };
  endNow.onclick = () => { endIn.value = fmt(video.currentTime); };
  const cutBtn = h("button", { class: "tbtn primary", text: "Cut out this part" });
  const cutList = h("div", { class: "pk-chips" });
  const summary = h("div", { class: "cm-hint v-sum" });
  const cutNote = h("div", { class: "cm-note" });
  const say = (el, text, err) => { el.className = "cm-note" + (err ? " err" : ""); el.textContent = text || ""; };
  function normalize() {
    st.cuts.sort((a, b) => a.s - b.s);
    const out = [];
    for (const c of st.cuts) { const l = out[out.length - 1]; if (l && c.s <= l.e + 0.001) l.e = Math.max(l.e, c.e); else out.push({ s: c.s, e: c.e }); }
    st.cuts = out;
  }
  function drawCuts() {
    tl.querySelectorAll(".v-cut").forEach(e => e.remove());
    if (st.dur) st.cuts.forEach(c => tl.insertBefore(h("div", { class: "v-cut", style: "left:" + (c.s / st.dur * 100) + "%;width:" + ((c.e - c.s) / st.dur * 100) + "%" }), head));
    cutList.replaceChildren(...(st.cuts.length ? st.cuts.map((c, i) => {
      const x = h("button", { class: "chip x", title: "Put this part back", text: fmt(c.s) + " – " + fmt(c.e) + "  ✕" });
      x.onclick = () => { st.cuts.splice(i, 1); drawCuts(); };
      return x;
    }) : [h("span", { class: "chip empty", text: "Nothing cut out yet" })]));
    const keep = keptSegs().reduce((a, s) => a + (s.e - s.s), 0);
    summary.textContent = st.dur ? "Keeping " + fmt(keep) + " of " + fmt(st.dur) + (st.cuts.length ? " (" + st.cuts.length + " part" + (st.cuts.length === 1 ? "" : "s") + " cut out)" : "") : "";
  }
  cutBtn.onclick = () => {
    let s = parse(startIn.value), e = parse(endIn.value);
    if (isNaN(s) || isNaN(e)) { say(cutNote, "Enter a start and an end time, like 0:12.5", true); return; }
    if (e < s) [s, e] = [e, s];
    s = clamp(s, 0, st.dur); e = clamp(e, 0, st.dur);
    if (e - s < 0.1) { say(cutNote, "That part is too short to cut.", true); return; }
    st.cuts.push({ s, e }); normalize(); drawCuts();
    startIn.value = endIn.value = ""; say(cutNote, "");
  };
  const skipIn = h("input", { type: "checkbox" }); skipIn.checked = true;
  skipIn.addEventListener("change", () => { st.skip = skipIn.checked; });

  /* cropping */
  const cropIns = {};
  const cropRow = h("div", { class: "v-crop" }, ...[["l", "Left"], ["t", "Top"], ["r", "Right"], ["b", "Bottom"]].map(([k, label]) => {
    const inp = h("input", { class: "cm-input v-num", type: "number", min: "0", max: "45", step: "1", "aria-label": "Crop " + label.toLowerCase() + " percent" });
    inp.value = "0"; cropIns[k] = inp;
    inp.addEventListener("input", () => {
      st.crop[k] = clamp(Math.round(Number(inp.value) || 0), 0, 45);
      if (st.crop.l + st.crop.r > 90) st.crop[k] = 90 - (k === "l" ? st.crop.r : st.crop.l);
      if (st.crop.t + st.crop.b > 90) st.crop[k] = 90 - (k === "t" ? st.crop.b : st.crop.t);
      fit();
    });
    return h("label", { class: "v-cl" }, h("span", { text: label + " %" }), inp);
  }));
  const resetCrop = h("button", { class: "tbtn", text: "Reset crop" });
  resetCrop.onclick = () => { st.crop = { l: 0, t: 0, r: 0, b: 0 }; Object.values(cropIns).forEach(i => { i.value = "0"; }); fit(); };

  /* save the edited video: plays the kept parts and records them (takes as long as the result is long) */
  const exportBtn = h("button", { class: "tbtn primary", text: "Save edited video" });
  const cancelBtn = h("button", { class: "tbtn", text: "Cancel", style: "display:none" });
  const prog = h("progress", { max: "100", value: "0", style: "display:none" });
  const exNote = h("div", { class: "cm-note" });
  cancelBtn.onclick = () => { st.cancel = true; };
  const seekTo = sec => new Promise(res => {
    if (Math.abs(video.currentTime - sec) < 0.01) return res();
    video.addEventListener("seeked", () => res(), { once: true });
    video.currentTime = sec;
  });
  exportBtn.onclick = async () => {
    if (st.busy) return;
    const segs = keptSegs();
    if (!segs.length) { say(exNote, "Everything is cut out, so there is nothing to save.", true); return; }
    if (!st.cors) { say(exNote, "This host doesn’t allow the video to be edited in the browser.", true); return; }
    if (!window.MediaRecorder || !video.captureStream) { say(exNote, "This browser can’t save edited videos.", true); return; }
    st.busy = true; st.cancel = false; exportBtn.disabled = true; cancelBtn.style.display = ""; prog.style.display = ""; prog.value = 0;
    const wasSkip = st.skip; st.skip = false; video.pause();
    const c = st.crop, vw = video.videoWidth, vh = video.videoHeight;
    const sx = Math.round(vw * c.l / 100), sy = Math.round(vh * c.t / 100);
    const sw = Math.max(2, Math.round(vw * (100 - c.l - c.r) / 100)), sh = Math.max(2, Math.round(vh * (100 - c.t - c.b) / 100));
    const cv = document.createElementNS(XHTML, "canvas");
    cv.width = sw - (sw % 2); cv.height = sh - (sh % 2);
    const ctx = cv.getContext("2d"), chunks = [];
    let rec = null;
    try {
      const out = cv.captureStream(30);
      video.captureStream().getAudioTracks().forEach(tr => out.addTrack(tr));
      const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(m => MediaRecorder.isTypeSupported(m)) || "";
      rec = new MediaRecorder(out, mime ? { mimeType: mime, videoBitsPerSecond: 5000000 } : {});
      rec.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      const stopped = new Promise(r => { rec.onstop = r; });
      rec.start(250);
      const total = segs.reduce((a, s) => a + (s.e - s.s), 0);
      let done = 0;
      for (const seg of segs) {
        if (st.cancel) break;
        say(exNote, "Recording… keep this tab open.");
        await seekTo(seg.s);
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        await video.play();
        await new Promise(resolve => {
          const step = () => {
            if (st.cancel || video.paused || video.ended || video.currentTime >= seg.e - 0.02) return resolve();
            ctx.drawImage(video, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
            prog.value = (done + (video.currentTime - seg.s)) / total * 100;
            requestAnimationFrame(step);
          };
          step();
        });
        video.pause(); done += seg.e - seg.s;
      }
      rec.stop(); await stopped;
      if (st.cancel) say(exNote, "Cancelled.");
      else {
        const name = path.split("/").pop().replace(/\.[^.]+$/, "") + "-edited.webm";
        download(name, new Blob(chunks, { type: (rec.mimeType || "video/webm").split(";")[0] }));
        say(exNote, "Saved " + name + " to your downloads.");
      }
    } catch (e) {
      say(exNote, "Couldn’t save the video: " + e.message, true);
      try { if (rec && rec.state !== "inactive") rec.stop(); } catch (_) {}
    } finally {
      st.busy = false; st.skip = wasSkip; exportBtn.disabled = false; cancelBtn.style.display = "none"; prog.style.display = "none";
    }
  };

  const panels = h("div", { class: "v-panels" },
    h("div", { class: "v-panel" },
      h("div", { class: "set-title", text: "Cut parts out" }),
      h("div", { class: "pk-row" }, startIn, startNow), h("div", { class: "pk-row" }, endIn, endNow),
      h("div", { class: "pk-row" }, cutBtn), cutNote, cutList, summary,
      h("label", { class: "cm-check" }, skipIn, h("span", { text: "Skip the cut parts when playing" }))),
    h("div", { class: "v-panel" },
      h("div", { class: "set-title", text: "Crop the picture" }), cropRow, h("div", { class: "pk-row" }, resetCrop),
      h("div", { class: "set-title v-gap", text: "Save" }),
      h("div", { class: "cm-hint", text: "Saves a .webm with your cuts and crop applied. It plays through in real time, so it takes as long as the result." }),
      h("div", { class: "pk-row" }, exportBtn, cancelBtn), prog, exNote));

  const wrap = h("div", { class: "vedit" },
    stageWrap,
    h("div", { class: "v-bar" }, playBtn, timeEl, h("span", { class: "spacer" }), h("span", { class: "v-vl", text: "Volume" }), vol),
    tl, panels);
  const ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
  if (ro) ro.observe(stageWrap);
  t.cleanup = () => { cancelAnimationFrame(raf); if (ro) ro.disconnect(); try { video.pause(); video.removeAttribute("src"); video.load(); } catch (_) {} };
  trySrc();
  drawCuts();
  return wrap;
}


function hookLinks(iframe, base) {
  iframe.addEventListener("load", () => {
    let doc;
    try { doc = iframe.contentDocument; } catch (_) { return; }
    if (!doc) return;
    Panic.attach(doc);   // panic key keeps working while a page you opened has focus
    const prefix = liveRoot();
    doc.addEventListener("click", ev => {
      const a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      if (!a) return;
      const href = a.getAttribute("href") || "";
      if (href.startsWith("#")) {
        ev.preventDefault();
        const id = decodeURIComponent(href.slice(1));
        const t = doc.getElementById(id) || doc.getElementsByName(id)[0];
        if (t && t.scrollIntoView) t.scrollIntoView();
        return;
      }
      let u;
      try { u = new URL(href, base); } catch (_) { return; }
      if (u.href.startsWith(prefix)) {
        const p = u.href.slice(prefix.length).split(/[?#]/)[0].split("/").map(decodeURIComponent).join("/");
        if (files.some(f => f.path === p)) { ev.preventDefault(); openFile(p); return; }
      }
      if (/^https?:$/.test(u.protocol)) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); }
    });
  });
}


const app = () => $("app");
function updateFsBtn() {
  const on = !!document.fullscreenElement || app().classList.contains("focus");
  $("fsBtn").textContent = on ? "✕ Exit fullscreen" : "⛶ Fullscreen";
}
async function toggleFs() {
  if (document.fullscreenElement) { await document.exitFullscreen(); return; }
  if (app().classList.contains("focus")) { app().classList.remove("focus"); updateFsBtn(); return; }
  const el = $("content");
  try {
    if (!el.requestFullscreen) throw new Error("unsupported");
    await el.requestFullscreen();
  } catch (_) {
    app().classList.add("focus");   // fallback: hide the sidebar and fill the window
  }
  updateFsBtn();
}


/* ======================================================================
   Layout: top bar (Cloaking · Panic key · Settings), window area, bottom taskbar (Files + open tabs)
   ====================================================================== */
const FilesPanel = {
  open() {
    const p = $("sidebar"), b = $("filesBtn");
    if (!p) return;
    closeMenus();
    p.classList.add("open"); b.classList.add("on"); b.setAttribute("aria-expanded", "true");
    if (!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) { const s = $("search"); if (s) s.focus(); }
  },
  close() {
    const p = $("sidebar"), b = $("filesBtn");
    if (!p || !p.classList.contains("open")) return;
    p.classList.remove("open"); b.classList.remove("on"); b.setAttribute("aria-expanded", "false");
  },
  toggle() { const p = $("sidebar"); if (p && p.classList.contains("open")) this.close(); else this.open(); }
};

/* Compare the version in style.css with this file's. Retries because the stylesheet can still be loading. */
function checkVersions(stamp, tries) {
  const css = getComputedStyle(document.documentElement).getPropertyValue("--ver").replace(/["']/g, "").trim();
  if (css === VERSION) return;
  if (!css && tries < 4) { setTimeout(() => checkVersions(stamp, tries + 1), 1200); return; }
  stamp.classList.add("bad");
  stamp.textContent = css
    ? "style.css is " + css + " but viewer.js is " + VERSION + ". Upload both files again."
    : "style.css didn’t load or is out of date. Upload the newest style.css.";
}

function buildUI() {
  const appEl = $("app");
  appEl.replaceChildren();   // build everything here, so an older index.svg can’t get in the way

  const bgLayer = h("div", { id: "bgLayer" });
  const bgDim = h("div", { id: "bgDim" });
  const canvas = h("canvas", { id: "rain", "aria-hidden": "true" });
  const topbar = h("div", { class: "topbar", id: "topbar" });

  /* the window that shows the active tab */
  const toolbar = h("div", { id: "toolbar" },
    h("div", { id: "title", text: "No file open" }),
    h("button", { class: "tbtn", id: "toggleBtn", style: "display:none" }),
    h("a", { class: "tbtn", id: "liveLink", style: "display:none", target: "_blank", rel: "noopener", text: "Open page" }),
    h("a", { class: "tbtn", id: "rawLink", style: "display:none", target: "_blank", rel: "noopener", text: "Open raw" }),
    h("button", { class: "tbtn", id: "fsBtn", title: "Fullscreen (F)", text: "⛶ Fullscreen" }));
  const desk = h("div", { id: "desk", class: "desk" },
    h("span", { class: "ico big" }, h("img", { src: ICONS.file, alt: "" })),
    h("div", { class: "desk-title", text: "Nothing open" }),
    h("div", { class: "desk-text", text: "Open Files from the bar at the bottom, then pick as many files as you like. Each one gets its own tab down there." }),
    h("button", { class: "tbtn", id: "deskBtn", text: "Open Files" }));
  const view = h("div", { id: "view" }, desk);
  const content = h("div", { id: "content" }, view, h("button", { class: "exit-fs", id: "exitFs", text: "✕ Exit fullscreen" }));
  const main = h("main", { id: "main" }, toolbar, content);

  /* the Files panel (keeps the ids the list code uses) */
  const panel = h("aside", { id: "sidebar", class: "files-panel", "aria-label": "Files" },
    h("header", {}, h("div", { id: "repoName", text: "Loading…" }), h("div", { id: "repoMeta" }),
      h("input", { id: "search", type: "search", placeholder: "Filter files…", autocomplete: "off" })),
    h("div", { id: "fileList" }, msg("Loading files…")),
    h("div", { class: "ver", id: "verStamp", text: "Viewer " + VERSION_NOTE }));
  const body = h("div", { class: "body", id: "body" }, main, panel);

  /* the bottom bar */
  const filesBtn = h("button", { class: "task-files", id: "filesBtn", "aria-haspopup": "true", "aria-expanded": "false" },
    h("span", { class: "ico" }, h("img", { src: ICONS.file, alt: "" })), h("span", { class: "task-files-label", text: "Files" }));
  const tasks = h("div", { id: "tasks", class: "tasks", role: "tablist" });
  const taskbar = h("div", { class: "taskbar", id: "taskbar" }, filesBtn, tasks);

  appEl.append(h("div", { class: "stage", id: "stage" }, bgLayer, bgDim, canvas, topbar, body, taskbar));

  Rain = startRain(canvas);
  Cloak.mount(topbar);       // creates the spacer + status box
  Panic.mount(topbar);       // these two slot in before the spacer, in order
  SettingsUI.mount(topbar);

  /* wiring */
  filesBtn.onclick = e => { e.stopPropagation(); FilesPanel.toggle(); };
  $("deskBtn").onclick = e => { e.stopPropagation(); FilesPanel.open(); };
  panel.addEventListener("click", e => e.stopPropagation());
  $("search").addEventListener("input", e => renderList(e.target.value));
  $("fsBtn").addEventListener("click", toggleFs);
  $("exitFs").addEventListener("click", toggleFs);
  document.addEventListener("click", () => { closeMenus(); FilesPanel.close(); });
  document.addEventListener("fullscreenchange", updateFsBtn);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeMenus(); FilesPanel.close(); }
    if (Loader.isOpen()) return;   // don't trigger viewer shortcuts while the game is up
    const tag = ((e.target && e.target.localName) || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "f" || e.key === "F") toggleFs();
    if (e.key === "Escape" && app().classList.contains("focus")) { app().classList.remove("focus"); updateFsBtn(); }
  });

  applyTheme();
  applyBackground();
  loadBgImage();
  checkVersions($("verStamp"), 0);
  try { console.info("Repo viewer " + VERSION_NOTE); } catch (_) {}
  /* ask the browser to keep this site's saved data (games' progress etc.) on the first click */
  document.addEventListener("pointerdown", () => { Persist.request(); }, { once: true });
}


async function init() {
  loadDone = false;
  files = [];
  Loader.start();   // shows the minesweeper screen if the sidebar is still empty after a moment
  status("viewer.js running…");
  $("fileList").replaceChildren(msg("Loading files…"));
  repo = detectRepo();
  if (!repo.user || !repo.name) {
    $("repoName").textContent = "Repo not detected";
    const text = "Couldn’t work out the repo from this URL (" + location.hostname + location.pathname +
      "). Set CONFIG in viewer.js, or add ?user=NAME&repo=REPO to the URL.";
    $("fileList").replaceChildren(msg(text, true));
    Loader.fail([text]);
    return;
  }
  $("repoName").textContent = repo.user + "/" + repo.name;
  try {
    const all = await loadFileList();
    files = all.filter(f => !HIDDEN.includes(f.path)).sort((a, b) => {
      const da = a.path.includes("/") ? a.path.slice(0, a.path.lastIndexOf("/")) : "";
      const db = b.path.includes("/") ? b.path.slice(0, b.path.lastIndexOf("/")) : "";
      if (da !== db) return da === "" ? -1 : db === "" ? 1 : da.localeCompare(db);
      return a.path.localeCompare(b.path);
    });
    const via = repo.via === "files.json" ? " · files.json"
      : repo.via === "saved" ? " · saved list (" + Math.max(1, Math.round((Date.now() - (repo.savedAt || Date.now())) / 60000)) + " min old)" : "";
    status(files.length + " file" + (files.length === 1 ? "" : "s") + " · " + repo.ref + via + (repo.big ? " · large repo" : ""));
    renderList();
    loadDone = true;
    Loader.check();   // confirms the buttons are on the sidebar, then offers "Go to files list"
    const initial = decodeURIComponent(location.hash.slice(1));
    restoreSession(initial);
    if (initial && files.some(f => f.path === initial)) openFile(initial);
  } catch (err) {
    status("failed");
    const lines = err.details || [err.message];
    const hints = err.hints || [];
    const row = t => h("div", { class: t.startsWith("$ ") ? "code" : "", text: t });
    $("fileList").replaceChildren(h("div", { class: "msg error" },
      h("div", { text: "Could not load the file list for " + repo.user + "/" + repo.name + ":" }),
      h("p", {}, ...lines.map(row)),
      h("p", {}, ...hints.map(row))));
    Loader.fail(["Could not load the file list for " + repo.user + "/" + repo.name + ".", ...lines, ...hints]);
  }
}


window.addEventListener("error", e => status("Script error: " + e.message));
window.addEventListener("unhandledrejection", e => status("Error: " + (e.reason && e.reason.message || e.reason)));
buildUI();
init();
