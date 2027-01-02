/* ==========================================================================
   Hivora — Effects (0.111.0). Small, calm motion that makes the app feel finished:
   - lists settle in one after another when you open a screen (not on every refresh),
   - a little spark when you tick something off,
   - the big "You have now" number counts up when you open Money,
   - spending bars grow in.
   On for everyone; Settings › Appearance › Effects turns them off (per device). The phone's
   "Reduce motion" setting always turns them off. Nothing here changes data or money figures:
   the count-up only animates the text money.js already wrote, and ends on exactly that text.

   Inspired by React Bits (Animated List, Click Spark, Count Up), rebuilt in plain CSS/JS.
   React Bits — https://github.com/DavidHDev/react-bits
   MIT + Commons Clause License Condition v1.0 — Copyright (c) 2026 David Haz.
   The above copyright notice and this permission notice shall be included in all copies or substantial
   portions of the Software. The components may be used as part of an application, website or product,
   but may not be sold, sublicensed or redistributed themselves (alone, in a bundle, or as a ported version).
   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
   A pre-paint copy of effectsOn()'s storage rule sits in index.html (data-fx on <html>).
   ========================================================================== */
export const EFFECTS_KEY = 'hivora:effects';
const R = document.documentElement;
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
/* Automated test browsers keep effects off unless a test turns them on, so screen tests read final numbers straight away. */
const automated = () => { try { return !!navigator.webdriver && localStorage.getItem('hivora:effectsInTests') !== '1'; } catch (_) { return false; } };

/** The saved choice: on unless switched off on this device. */
export function effectsSetting() {
  let v = null;
  try { v = localStorage.getItem(EFFECTS_KEY); } catch (_) { /* private mode: default */ }
  if (v === 'off') return false;
  if (v === 'on') return true;
  return !automated();
}
/** Effects actually play: switched on and the phone isn't asking for less motion. */
export const effectsOn = () => effectsSetting() && !reduced();

export function setEffects(on) {
  try { localStorage.setItem(EFFECTS_KEY, on ? 'on' : 'off'); } catch (_) { /* not saved, still applied for now */ }
  applyEffects();
}
export function applyEffects() { if (effectsSetting()) R.dataset.fx = 'on'; else delete R.dataset.fx; }

/* ---- Lists settle in (React Bits "Animated List") ---- */
const ROWS = '.task, .td-list > li, .pl-row, .up, .mn-cat, .mn-txs > li';
const MAX_ROWS = 12, STEP_MS = 55;
function activeView() { return document.getElementById('view-' + (R.dataset.route || 'home')) || document; }
function settle(scope) {
  const h = window.innerHeight || 800;
  let n = 0;
  for (const el of scope.querySelectorAll(ROWS)) {
    if (n >= MAX_ROWS) break;
    if (!el.offsetParent) continue;                 // hidden (another tab, collapsed list)
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h) continue;        // only what you can see; the rest is just there
    el.style.setProperty('--fx-d', (n++ * STEP_MS) + 'ms');
    el.classList.remove('fx-in'); el.classList.add('fx-in');
  }
}
/* ---- Bars grow in ---- */
function grow(scope) {
  let n = 0;
  scope.querySelectorAll('.mn-bar > i').forEach((el) => { el.style.setProperty('--fx-d', (Math.min(n++, 8) * 70) + 'ms'); el.classList.add('fx-grow'); });
}
/* Remove the classes once played, so a later refresh of the same row never replays or hides it. */
document.addEventListener('animationend', (e) => {
  const c = e.target.classList;
  if (c && (c.contains('fx-in') || c.contains('fx-grow'))) { c.remove('fx-in', 'fx-grow'); e.target.style.removeProperty('--fx-d'); }
}, true);

/* ---- The big Money number counts up (React Bits "Count Up") ---- */
let countRun = 0;
function countUp(el) {
  if (!el || el.children.length) return;
  const final = el.textContent;
  const m = /^(\D*?)(\d[\d,]*)(\.\d+)?(\D*)$/.exec(final.trim());
  if (!m) return;
  const target = parseFloat(m[2].replace(/,/g, '') + (m[3] || ''));
  if (!(target > 0)) return;
  const dp = m[3] ? m[3].length - 1 : 0;
  const fmt = (v) => m[1] + v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) + m[4];
  const run = ++countRun, t0 = performance.now(), dur = 900;
  el.setAttribute('aria-label', final); el.classList.add('fx-count');
  const done = () => { if (el.isConnected && el.textContent !== final && el.dataset.fxCounting) el.textContent = final; el.removeAttribute('aria-label'); el.classList.remove('fx-count'); delete el.dataset.fxCounting; };
  el.dataset.fxCounting = '1';
  const step = (t) => {
    if (run !== countRun || !el.isConnected || !el.dataset.fxCounting) return done();
    const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    if (k >= 1) { el.textContent = final; return done(); }
    el.textContent = fmt(target * e);
    requestAnimationFrame(step);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(step);
}

/* ---- Spark when something is ticked off (React Bits "Click Spark") ---- */
const TICKS = '[data-action="toggle-task"], [data-action="planner-toggle"], [data-action="toggle-reminder"], [data-action="hh-done"]';
const SPARK_COLOURS = ['#E3A21A', '#2F54D6', '#E3A21A', '#0E7C53'];
function spark(x, y) {
  const w = document.createElement('div');
  w.className = 'fx-sparks'; w.setAttribute('aria-hidden', 'true');
  w.style.left = x + 'px'; w.style.top = y + 'px';
  let html = '';
  for (let i = 0; i < 8; i++) html += `<i style="--a:${i * 45}deg;--c:${SPARK_COLOURS[i % 4]}"></i>`;
  w.innerHTML = html;
  document.body.appendChild(w);
  setTimeout(() => w.remove(), 650);
}

/** When a screen opens: rows settle, bars grow, and on Money the big number counts up. */
export function playEnter(opts = {}) {
  if (!effectsOn()) return;
  const v = activeView();
  settle(v);
  if (R.dataset.route === 'money') { grow(v); if (opts.count) countUp(v.querySelector('.mn-hero__big')); }
}

export function initEffects() {
  applyEffects();
  let route = R.dataset.route;
  // Runs after the app's own hashchange handler, which has already drawn the new screen: no frame shows the rows before they settle.
  window.addEventListener('hashchange', () => {
    if (R.dataset.route === route) return;
    route = R.dataset.route;
    playEnter({ count: true });
  });
  document.addEventListener('click', (e) => {
    if (!effectsOn()) return;
    // Money's tabs (Overview / Expenses / Income and Expenses' own switch) and month arrows draw a new page in the same click.
    if (e.target.closest('[data-action="mn-tab"], [data-action="mn-month"]')) playEnter();
  });
  // Capture phase: read the tick's state before the app flips it, so only ticking ON sparks.
  document.addEventListener('click', (e) => {
    const t = e.target.closest(TICKS);
    if (!t || !effectsOn()) return;
    const on = (t.getAttribute('aria-checked') ?? t.getAttribute('aria-pressed')) === 'true' || t.classList.contains('is-on');
    if (on) return;
    const r = t.getBoundingClientRect();
    if (r.width) spark(r.left + r.width / 2, r.top + r.height / 2);
  }, true);
  // First screen after the app starts (still under the splash screen, so nothing flashes).
  playEnter({ count: true });
}
