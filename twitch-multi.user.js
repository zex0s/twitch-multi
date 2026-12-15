// ==UserScript==
// @name         Twitch Multi
// @namespace    https://github.com/zex0s/twitch-multi
// @version      2.2.1
// @description  Watch 2 or 3 Twitch streams at once, each with its chat. Add streams from the sidebar, or open twitch.tv/channelA+channelB
// @author       zex0s
// @match        https://www.twitch.tv/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/zex0s/twitch-multi/main/twitch-multi.user.js
// @downloadURL  https://raw.githubusercontent.com/zex0s/twitch-multi/main/twitch-multi.user.js
// ==/UserScript==

// Streams side by side, each one's chat below it; 2 streams can also be
// stacked, each one's chat beside it.
// A "+" can't be in a channel name, so Twitch shows its "content unavailable"
// page for twitch.tv/a+b, top bar and sidebar included; the streams cover
// that page's content area (main).
// Each player is the real channel page in theatre mode (the player fills the
// frame and shows channel and title on hover), so other Twitch scripts, like
// Twitch Timeline, run in each one. Chats are popout chats.
(() => {
// Keeps a stream frame showing just the player: Twitch's nav and chat hidden,
// theatre mode on (which fills the frame with the player)
function tidy(d) {
  if (!d?.head) return;
  if (!d.querySelector('style.tm-frame')) {
    const s = d.createElement('style');
    s.className = 'tm-frame';
    // Twitch's nav and chat (in theatre mode .right-column--theatre, its
    // collapse button outside it) go; the player covers the whole frame, so
    // nothing else on the page (like the info panel) shows, even where
    // Safari lays the page out differently; the video fits inside it
    // (letterboxed, not cropped)
    s.textContent = `
      .top-nav, .side-nav, .right-column, .channel-root__right-column, .right-column__toggle-visibility,
      .toggle-visibility__right-column, [data-a-target="right-column__toggle-collapse-btn"] { display: none !important; }
      .persistent-player { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; max-height: none !important; transform: none !important; z-index: 3000 !important; }
      .persistent-player .video-player, .persistent-player .video-player__container, .persistent-player .video-ref { width: 100% !important; height: 100% !important; max-height: none !important; }
      .video-player video { width: 100% !important; height: 100% !important; object-fit: contain !important; }
      html, body { overflow: hidden !important; }`;
    d.head.append(s);
  }
  d.querySelector('button[aria-label^="Theatre Mode"]')?.click();
}

// Inside a stream frame of the multi view: tidy this frame from the inside
// (Safari doesn't let the page do it from outside)
if (window !== top) {
  let multi = false;
  try { multi = /^\/\w+(?:\+\w+){1,2}\/?$/.test(top.location.pathname); } catch {}
  if (multi && /^\/\w+\/?$/.test(location.pathname)) setInterval(() => tidy(document), 250);
  return;
}

const style = document.createElement('style');
style.textContent = `
/* Covers main's area, its left and top set from main; pinned to the window's
   right and bottom edges so nothing can hang off the screen */
.tm-box { position: fixed; right: 0; bottom: 0; z-index: 10; background: #0e0e10; }
/* Keeps that z-index inside main, so the top bar's search results and menus open over the streams */
main:has(> .tm-box) { isolation: isolate; }
/* Every frame gets an exact position and size in pixels (layout()): Safari
   sizes iframes by aspect-ratio or percentages wrongly */
.tm-box > * { position: absolute; }
.tm-box iframe { border: 0; display: block; }

/* Dividers, dragged to resize: a vertical line between columns, a horizontal one between rows */
.tm-handle { z-index: 1; }
.tm-handle::after { content: ""; position: absolute; background: #2f2f35; }
.tm-handle:hover::after, .tm-handle.tm-held::after { background: #a970ff; }
.tm-handle.tm-col { top: 0; bottom: 0; width: 9px; margin-left: -5px; cursor: col-resize; }
.tm-handle.tm-col::after { top: 0; bottom: 0; left: 4px; width: 1px; }
.tm-handle.tm-col:hover::after, .tm-handle.tm-col.tm-held::after { left: 3px; width: 3px; }
.tm-handle.tm-row { left: 0; right: 0; height: 9px; margin-top: -5px; cursor: row-resize; }
.tm-handle.tm-row::after { left: 0; right: 0; top: 4px; height: 1px; }
.tm-handle.tm-row:hover::after, .tm-handle.tm-row.tm-held::after { top: 3px; height: 3px; }
.tm-dragging iframe { pointer-events: none; } /* or the frames take the mouse mid-drag */
.tm-dragging { user-select: none; }

/* "+" on a hovered sidebar channel: a faded right edge (sidebar open)
   or a badge on the avatar's corner (sidebar collapsed) */
.tm-plus { position: fixed; z-index: 5000; display: flex; align-items: center; justify-content: flex-end; cursor: pointer; color: #bf94ff; }
.tm-plus.tm-fade { padding-right: 12px; box-sizing: border-box; }
.tm-plus.tm-fade:hover { color: #d1b3ff; }
.tm-plus.tm-badge { justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: #9147ff; color: #fff; box-shadow: 0 0 0 2px #1f1f23; transform: translate(-100%, -100%); }
.tm-plus.tm-badge:hover { background: #772ce8; }

/* The bubble: a small copy of the layout to pick where the stream goes */
.tm-bub { position: fixed; z-index: 5001; background: #18181b; border: 1px solid #2f2f35; border-radius: 8px; padding: 10px; color: #efeff1; font-family: inherit; box-shadow: 0 4px 16px rgba(0,0,0,.5); }
.tm-bub::before { content: ""; position: absolute; left: -7px; top: var(--tm-arrow, 16px); width: 12px; height: 12px; background: #18181b; border-left: 1px solid #2f2f35; border-bottom: 1px solid #2f2f35; transform: rotate(45deg); }
.tm-bt { font-size: 13px; font-weight: 600; margin: 0 0 8px; }
.tm-hint { font-size: 12px; color: #adadb8; margin: 8px 0 0; min-height: 16px; }
.tm-t { min-width: 0; min-height: 0; border-radius: 4px; background: #3a3a44; display: flex; align-items: center; justify-content: center; gap: 4px; font-size: 12px; font-weight: 600; cursor: pointer; overflow: hidden; white-space: nowrap; transition: background .15s; }
.tm-t.tm-on { background: #9147ff; }
.tm-t .tm-sw, .tm-t.tm-on .tm-nm { display: none; }
.tm-t.tm-on .tm-sw { display: flex; align-items: center; gap: 4px; }
.tm-g { min-width: 0; min-height: 0; border-radius: 4px; border: 1.5px dashed transparent; box-sizing: border-box; color: #53535f; display: flex; align-items: center; justify-content: center; gap: 3px; font-size: 12px; font-weight: 600; cursor: pointer; overflow: hidden; white-space: nowrap; transition: border-color .15s, color .15s; }
.tm-g.tm-on { border-color: #9147ff; color: #bf94ff; }
.tm-g .tm-l { display: none; }
.tm-g.tm-on .tm-l { display: inline; }
/* In a row of tiles: slots are thin until hovered, then grow and the tiles make room */
.tm-row { display: flex; width: 250px; height: 84px; }
.tm-row > * { transition: flex .2s ease, border-color .15s, color .15s, background .15s; }
.tm-row .tm-t { flex: 1 1 0; }
.tm-row.tm-swaps .tm-t + .tm-t { margin-left: 4px; }
.tm-row .tm-g { flex: 0 0 14px; }
.tm-row .tm-g.tm-on { flex: 1 1 0; }
/* Around one tile: a slot on each side; left/right = side by side, top/bottom = stacked.
   Pixel sizes (not fr) so the grid animates, and they add up the same so it never changes size. */
.tm-four { display: grid; width: 230px; height: 144px; gap: 3px; grid-template-columns: 14px 196px 14px; grid-template-rows: 14px 110px 14px; transition: grid-template-columns .2s ease, grid-template-rows .2s ease; }
.tm-four.tm-left { grid-template-columns: 105px 105px 14px; }
.tm-four.tm-right { grid-template-columns: 14px 105px 105px; }
.tm-four.tm-top { grid-template-rows: 62px 62px 14px; }
.tm-four.tm-bottom { grid-template-rows: 14px 62px 62px; }
`;
document.head.append(style);

const MAX = 3, MIN = 150;
const plusIcon = s => `<svg viewBox="0 0 20 20" width="${s}" height="${s}" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
const swapIcon = '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M4 7h12l-3-3M16 13H4l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let box, current, names = [], vertical = false, sizes, key, handles = [], chatW, playerH;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
const frames = new Map(); // channel -> [player, chat]
// Sidebar: collapsed once on entering the multi view (it can still be opened
// by hand there), expanded again on leaving if it was open before
let collapseDue = false, weCollapsed = false;

// Navigates inside Twitch's app (no page reload): its router follows popstate
function go(path) {
  history.pushState(null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}
// Opens these channels; 2 can be stacked
function open(list, stack = false) {
  try { localStorage.setItem('tm-vertical', stack ? '1' : ''); } catch {}
  go('/' + list.join('+'));
}

const frame = (src, cls = '') => {
  const f = Object.assign(document.createElement('iframe'), { src, className: cls, allow: 'autoplay; fullscreen; picture-in-picture' });
  f.allowFullscreen = true;
  return f;
};

// Shows these channels. Frames already showing stay (moving or re-adding an
// iframe reloads it), so adding or swapping a stream doesn't restart the
// others: each frame is placed by position, not by its place in the DOM.
function show(list) {
  if (!box) {
    box = document.createElement('div');
    box.className = 'tm-box';
    new ResizeObserver(layout).observe(box); // window resized, sidebar opened or closed
  }
  names = list;
  vertical = list.length === 2 && localStorage.getItem('tm-vertical') === '1';
  for (const [n, fs] of frames) if (!list.includes(n)) { fs.forEach(f => f.remove()); frames.delete(n); }
  for (const n of list) if (!frames.has(n)) {
    frames.set(n, [frame('/' + n, 'tm-player'), frame(`/popout/${n}/chat?popout=`)]);
    box.append(...frames.get(n));
  }
  // Each stream's share of the space, kept per layout; shares, not px, so
  // they scale with the window
  key = `tm-sizes-${list.length}${vertical ? 'v' : ''}`;
  try { sizes = JSON.parse(localStorage.getItem(key)); } catch { sizes = null; }
  if (sizes?.length !== list.length) sizes = list.map(() => 1);
  // Streams vs chats: stacked, the chat column's width (by default your own
  // Twitch chat's, measured on channel pages); side by side, the players'
  // height (by default 16:9)
  chatW = +localStorage.getItem('tm-chat-w') || null;
  playerH = +localStorage.getItem(`tm-player-h-${list.length}`) || null;
  handles.forEach(h => h.remove());
  handles = [...sizes.slice(1).map((_, i) => handle('stream', i)), handle('chat')];
  layout();
}

const chatWidth = () => clamp(chatW || +localStorage.getItem('tm-twitch-chat-w') || 340, MIN, box.clientWidth - MIN);
const playerHeight = () => {
  const sum = sizes.reduce((a, b) => a + b);
  const widest = Math.max(...sizes.map(s => box.clientWidth * s / sum));
  return clamp(playerH || widest * 9 / 16, MIN, box.clientHeight - MIN);
};

// Each stream's share of the width (side by side) or height (stacked), in px
const lengths = () => {
  const sum = sizes.reduce((a, b) => a + b);
  return sizes.map(s => (vertical ? box.clientHeight : box.clientWidth) * s / sum);
};

// Places every frame and divider at an exact position and size in pixels
function layout() {
  if (!box?.clientWidth) return;
  const W = box.clientWidth, H = box.clientHeight;
  const cw = vertical ? chatWidth() : 0, ph = vertical ? 0 : playerHeight();
  const place = (el, x, y, w, h) => Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  const ends = [];
  let at = 0;
  lengths().forEach((len, i) => {
    const [p, c] = frames.get(names[i]);
    if (vertical) { place(p, 0, at, W - cw, len); place(c, W - cw, at, cw, len); }
    else { place(p, at, 0, len, ph); place(c, at, ph, len, H - ph); }
    ends.push(at += len);
  });
  for (const h of handles) {
    // Between streams: a column line side by side, a row line stacked; streams vs chats the other way round
    const col = (h.kind === 'stream') !== vertical;
    h.classList.toggle('tm-col', col);
    h.classList.toggle('tm-row', !col);
    const v = h.kind === 'stream' ? ends[h.i] : vertical ? W - cw : ph;
    h.style.left = col ? v + 'px' : '';
    h.style.top = col ? '' : v + 'px';
  }
}

// A divider: 'stream' i between streams i and i+1, or 'chat' between the streams and their chats
function handle(kind, i) {
  const h = document.createElement('div');
  h.className = 'tm-handle';
  Object.assign(h, { kind, i });
  h.onpointerdown = e => {
    e.preventDefault();
    box.classList.add('tm-dragging'); // frames ignore the mouse, so the page gets every move
    h.classList.add('tm-held');
    const col = h.classList.contains('tm-col');
    const pos = e => col ? e.clientX : e.clientY;
    const p0 = pos(e);
    let move, save;
    if (kind === 'stream') {
      const px = lengths(); // shares -> px for the drag
      const pair = px[i] + px[i + 1], s0 = px[i];
      move = e => {
        px[i] = clamp(s0 + pos(e) - p0, MIN, pair - MIN);
        px[i + 1] = pair - px[i];
        sizes = [...px];
        layout();
      };
      save = () => localStorage.setItem(key, JSON.stringify(sizes));
    } else if (vertical) {
      const w0 = chatWidth();
      move = e => { chatW = clamp(w0 - (pos(e) - p0), MIN, box.clientWidth - MIN); layout(); };
      save = () => localStorage.setItem('tm-chat-w', chatW);
    } else {
      const h0 = playerHeight();
      move = e => { playerH = clamp(h0 + pos(e) - p0, MIN, box.clientHeight - MIN); layout(); };
      save = () => localStorage.setItem(`tm-player-h-${names.length}`, playerH);
    }
    addEventListener('pointermove', move);
    addEventListener('pointerup', e => {
      move(e);
      removeEventListener('pointermove', move);
      box?.classList.remove('tm-dragging');
      h.classList.remove('tm-held');
      try { save(); } catch {}
    }, { once: true });
  };
  // Double-click: back to the default
  h.ondblclick = () => {
    if (kind === 'stream') { localStorage.removeItem(key); sizes = names.map(() => 1); }
    else if (vertical) { localStorage.removeItem('tm-chat-w'); chatW = null; }
    else { localStorage.removeItem(`tm-player-h-${names.length}`); playerH = null; }
    layout();
  };
  box.append(h);
  return h;
}

// The channel this page plays, if it's a channel page
function pageChannel() {
  const m = location.pathname.match(/^\/(\w+)\/?$/);
  return m && document.querySelector('.channel-root') ? m[1].toLowerCase() : null;
}

// ---- "+" on sidebar channels ----
// One element that moves to whichever channel is hovered (inside Twitch's own
// cards it would be lost whenever Twitch re-renders them)
const plus = document.createElement('div');
plus.className = 'tm-plus';
plus.setAttribute('role', 'button');
let plusFor, plusCard;

function hidePlus() {
  plus.remove();
  if (plusCard) plusCard.style.background = '';
  plusFor = plusCard = null;
}

addEventListener('mouseover', e => {
  if (plus.contains(e.target)) return;
  // The link is a.side-nav-card collapsed, a.side-nav-card__link expanded; both sit in div.side-nav-card
  const card = e.target.closest?.('.side-nav .side-nav-card a[href]');
  const n = card?.getAttribute('href').slice(1).toLowerCase();
  const here = box ? names : [pageChannel()].filter(Boolean);
  if (!/^\w+$/.test(n) || !here.length || here.includes(n)) return hidePlus();
  if (card === plusCard) return;
  hidePlus();
  plusFor = n;
  plusCard = card;
  plus.title = `Add ${n} to multi view`;
  const collapsed = !!document.querySelector('.side-nav--collapsed');
  plus.className = 'tm-plus ' + (collapsed ? 'tm-badge' : 'tm-fade');
  plus.innerHTML = plusIcon(collapsed ? 10 : 20);
  const r = card.getBoundingClientRect();
  if (collapsed) {
    const a = card.querySelector('img')?.getBoundingClientRect() || r;
    Object.assign(plus.style, { left: a.right + 3 + 'px', top: a.bottom + 3 + 'px', width: '', height: '', background: '' });
  } else {
    // Fades out the row's right end (the viewer count) into its hover color,
    // which the row keeps while the mouse is on the "+"
    const bg = getComputedStyle(card).backgroundColor;
    card.style.background = bg;
    const w = 90;
    Object.assign(plus.style, {
      left: r.right - w + 'px', top: r.top + 'px', width: w + 'px', height: r.height + 'px',
      background: `linear-gradient(to right, transparent, ${bg} 55%)`,
    });
  }
  document.body.append(plus);
});

plus.onclick = () => {
  const n = plusFor, r = plusCard.getBoundingClientRect(), p = plus.getBoundingClientRect();
  hidePlus();
  bubble(n, p.right + 12, r.top + r.height / 2);
};

// ---- The bubble ----
let bub;
function closeBubble() {
  bub?.remove();
  bub = null;
}
addEventListener('pointerdown', e => { if (bub && !bub.contains(e.target)) closeBubble(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape') closeBubble(); });
addEventListener('blur', closeBubble); // a click into a stream or chat frame

function bubble(n, x, y) {
  closeBubble();
  const here = box ? [...names] : [pageChannel()];
  bub = document.createElement('div');
  bub.className = 'tm-bub';
  const title = document.createElement('p');
  title.className = 'tm-bt';
  title.textContent = `${here.length < MAX ? 'Add' : 'Swap in'} ${n}`;
  const hint = document.createElement('p');
  hint.className = 'tm-hint';
  const idle = here.length < MAX ? 'Pick a + slot to add, or a tile to swap' : 'Pick a stream to swap';
  hint.textContent = idle;

  const pick = document.createElement('div');
  let on = null;
  // Hover state is set by entering a piece and cleared only on leaving the
  // whole picker, so gaps between pieces and the animation can't flicker it
  const piece = (cls, html, label, side, act) => {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    el.onmouseenter = () => {
      if (on === el) return;
      on?.classList.remove('tm-on');
      on = el;
      el.classList.add('tm-on');
      if (pick.classList.contains('tm-four')) pick.className = 'tm-four ' + (side ? 'tm-' + side : '');
      hint.textContent = label;
    };
    el.onclick = () => { closeBubble(); act(); };
    pick.append(el);
    return el;
  };
  pick.onmouseleave = () => {
    on?.classList.remove('tm-on');
    on = null;
    if (pick.classList.contains('tm-four')) pick.className = 'tm-four';
    hint.textContent = idle;
  };
  const tile = (c, act) => {
    const el = piece('tm-t', `<span class="tm-nm"></span><span class="tm-sw">${swapIcon} Swap</span>`, `Replace ${c}`, '', act);
    el.firstChild.textContent = c;
    return el;
  };
  const slot = (label, hintText, side, act) =>
    piece('tm-g', `${plusIcon(14)}<span class="tm-l">${label}</span>`, hintText, side, act);

  if (here.length === 1) {
    // One stream (a channel page): a slot on each side of it
    const c = here[0];
    pick.className = 'tm-four';
    slot('Top', 'Add on top (stacked)', 'top', () => open([n, c], true)).style.gridArea = '1 / 2';
    slot('Left', 'Add on the left (side by side)', 'left', () => open([n, c])).style.gridArea = '2 / 1';
    tile(c, () => go('/' + n)).style.gridArea = '2 / 2';
    slot('Right', 'Add on the right (side by side)', 'right', () => open([c, n])).style.gridArea = '2 / 3';
    slot('Bottom', 'Add below (stacked)', 'bottom', () => open([c, n], true)).style.gridArea = '3 / 2';
  } else {
    // 2 or 3 streams, in order (stacked counts top as left): slots between
    // them while there's room, then the result is always side by side
    pick.className = 'tm-row' + (here.length >= MAX ? ' tm-swaps' : '');
    const where = ['Add on the left', 'Add in the middle', 'Add on the right'];
    here.forEach((c, i) => {
      if (here.length < MAX) slot(['Left', 'Middle'][i], where[i], '', () => open(here.toSpliced(i, 0, n)));
      tile(c, () => open(here.toSpliced(i, 1, n), vertical));
    });
    if (here.length < MAX) slot('Right', where[2], '', () => open([...here, n]));
  }

  bub.append(title, pick, hint);
  document.body.append(bub);
  // Beside the "+", arrow at the channel's middle, kept on screen
  const h = bub.offsetHeight;
  const top = Math.max(8, Math.min(y - 24, innerHeight - h - 8));
  bub.style.left = x + 'px';
  bub.style.top = top + 'px';
  bub.style.setProperty('--tm-arrow', Math.max(8, Math.min(y - top - 6, h - 20)) + 'px');
}

// ---- Following Twitch's navigation (it's a single-page app) ----
setInterval(() => {
  const m = location.pathname.match(/^\/(\w+(?:\+\w+){1,2})\/?$/);
  const list = m?.[1].toLowerCase();
  const wantVertical = list?.split('+').length === 2 && localStorage.getItem('tm-vertical') === '1';
  if (list !== current || (box && wantVertical !== vertical)) {
    if (!current) collapseDue = !!list; // only on entering the multi view
    if (list !== current) { closeBubble(); hidePlus(); }
    current = list;
    if (list) show(list.split('+'));
    else {
      box?.remove();
      box = null;
      frames.clear();
      names = [];
    }
  }
  // Your Twitch chat's width on a normal channel page: the stacked layout's default chat width
  const chatCol = !box && document.querySelector('.channel-root__right-column--expanded');
  if (chatCol?.offsetWidth) try { localStorage.setItem('tm-twitch-chat-w', chatCol.offsetWidth); } catch {}
  // Also from out here, for userscript managers that don't run in frames
  if (box) frames.forEach(([p]) => { try { tidy(p.contentDocument); } catch {} });
  // Twitch's own collapse arrow, so its layout follows; it also saves the
  // state, hence putting it back
  const arrow = document.querySelector('[data-a-target="side-nav-arrow"]');
  const expanded = document.querySelector('.side-nav--expanded');
  if (arrow && collapseDue) {
    collapseDue = false;
    if (expanded) { arrow.click(); weCollapsed = true; }
  } else if (arrow && !box && weCollapsed) {
    weCollapsed = false;
    if (!expanded) arrow.click();
  }
  // Inside main, so Twitch's top bar menus and search results still open over
  // it, and starting where main starts (it moves when the sidebar opens or closes)
  const main = document.querySelector('main');
  if (box && main) {
    if (box.parentElement !== main) main.append(box);
    const r = main.getBoundingClientRect();
    if (box.style.left !== r.left + 'px') box.style.left = r.left + 'px';
    if (box.style.top !== r.top + 'px') box.style.top = r.top + 'px';
  }
}, 250);
})();
