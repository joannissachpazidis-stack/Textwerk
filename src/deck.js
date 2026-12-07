// Deck: Wiedergabe der Demo (WebAudio, Loop ohne Lücke), Übersicht und Detail mit Takt-Lineal, Textzeilen auf der Zeitachse.
// Bekommt Daten von app.js (setData) und meldet Aktionen über hooks zurück. Werte aus Speicher kommen nur über textContent ins DOM.
import { posAt, snapTo, lineAt } from './song.js';

const COL = { Refrain: '#ff5a6c', Strophe: '#6d9bff', 'Pre-Chorus': '#e8b13a', Bridge: '#b48af5', 'Post-Chorus': '#3cc9b9', Solo: '#3cc9b9', Breakdown: '#f07bbd', Teil: '#f07bbd' };
export const segColor = l => COL[l] || '#8b8b96';
export const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; };
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
};
const LS = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const LSset = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ohne Speicher */ } };

// top: Transport und Übersicht (klebt beim Schreiben oben), body: Detail, gemerkte Stellen, Einklopfen
export function createDeck(top, body, hooks = {}) {
  const $ = s => document.querySelector(s), cls = (c, v) => { top.classList.toggle(c, v); body.classList.toggle(c, v); };
  const el = { play: $('#dkPlay'), bar: $('#dkBar'), beat: $('#dkBeat'), time: $('#dkTime'), now: $('#dkNow'), loop: $('#dkLoop'), ov: $('#dkOv'), ovc: $('#dkOvC'), segs: $('#dkSegs'), ovl: $('#dkOvL'), ovp: $('#dkOvP'), ovd: $('#dkOvD'), cr: $('#dkCr'),
    dt: $('#dkDt'), dw: $('#dkDw'), dtc: $('#dkDtC'), lp: $('#dkLp'), ha: $('#dkHa'), hb: $('#dkHb'), dtl: $('#dkDtL'), dtp: $('#dkDtP'), dtt: $('#dkDtT'), more: $('#dkMore'),
    marks: $('#dkMarks'), link: $('#dkLink'), tapbar: $('#dkTapBar'), tapBtn: $('#dkTapBtn'), tapEnd: $('#dkTapEnd'), tap: $('#dkTap'), mark: $('#dkMark') };
  let ctx = null, gain = null, buf = null, src = null, t0ctx = 0, from = 0, playing = false, raf = 0, tap = null, lastLine = null, lastLcd = '';
  let D = { dur: 0, peaks: [], detail: null, tl: null, caret: null, loops: [] };
  const loop = { a: 0, b: 0, on: false }, view = { a: 0, b: 0 };
  let open = LS('tw-detail') !== '0';

  /* ---------- Wiedergabe ---------- */
  function ensure() {
    if (!ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* älteres iOS */ }
      const AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); gain = ctx.createGain(); gain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  const lat = () => (ctx && (ctx.outputLatency || ctx.baseLatency)) || 0;
  function stopSrc() { if (src) { const s = src; src = null; s.onended = null; try { s.stop(); } catch (e) { /* schon gestoppt */ } } }
  function startAt(t) {
    if (!buf) return; ensure(); stopSrc();
    const s = ctx.createBufferSource(); s.buffer = buf;
    if (loop.on && loop.b - loop.a > 0.05) { s.loop = true; s.loopStart = loop.a; s.loopEnd = loop.b; if (t < loop.a || t >= loop.b) t = loop.a; }
    t = Math.max(0, Math.min(t, buf.duration - 0.02)); s.connect(gain); s.start(0, t);
    src = s; t0ctx = ctx.currentTime; from = t; playing = true;
    s.onended = () => { if (src !== s) return; playing = false; from = buf.duration; src = null; paintBtn(); frame(); };
    paintBtn(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function pos() {
    if (!playing || !ctx) return from;
    let t = from + Math.max(0, ctx.currentTime - t0ctx - lat());
    if (src && src.loop) { const L = loop.b - loop.a; if (t >= loop.b && L > 0) t = loop.a + ((t - loop.a) % L); }
    return Math.min(t, D.dur || t);
  }
  function pause() { if (!playing) return; from = pos(); stopSrc(); playing = false; paintBtn(); frame(); }
  function toggle() { if (!buf) { hooks.onNeedFile && hooks.onNeedFile(); return; } if (playing) pause(); else startAt(from >= D.dur - 0.05 ? (loop.on ? loop.a : 0) : from); }
  function seek(t) { t = Math.max(0, Math.min(t, D.dur || 0)); if (playing) startAt(t); else { from = t; frame(); } }
  function paintBtn() { el.play.innerHTML = playing ? ICON.pause : ICON.play; el.play.setAttribute('aria-label', playing ? 'Pause' : 'Abspielen'); cls('on', playing); }
  function tick() { frame(); if (playing) raf = requestAnimationFrame(tick); }

  /* ---------- Loop ---------- */
  function setLoop(a, b, on = loop.on, fit = true) {
    loop.a = Math.max(0, Math.min(a, b)); loop.b = Math.min(D.dur || b, Math.max(a, b)); loop.on = on && loop.b - loop.a > 0.05;
    el.loop.setAttribute('aria-pressed', String(loop.on));
    if (fit) fitView(); draw(); if (playing && src) { const t = pos(); startAt(loop.on && (t < loop.a || t >= loop.b) ? loop.a : t); } else if (loop.on && (from < loop.a || from >= loop.b)) { from = loop.a; frame(); }
    hooks.onLoop && hooks.onLoop({ ...loop });
  }
  function fitView() {
    const g = D.tl && D.tl.g, pad = g ? g.bar : 2;
    if (loop.b > loop.a) { view.a = Math.max(0, loop.a - pad); view.b = Math.min(D.dur, loop.b + pad); }
    else { const s = segAt(from) || (D.tl && D.tl.segs[0]); view.a = s ? Math.max(0, s.a - pad) : 0; view.b = s ? Math.min(D.dur, s.b + pad) : Math.min(D.dur, 20); }
    if (view.b - view.a < 2) view.b = Math.min(D.dur, view.a + 8);
  }
  const segAt = t => (D.tl ? D.tl.segs.find(s => t >= s.a && t < s.b) : null);
  function select(j, play) {
    const s = D.tl && D.tl.segs[j]; if (!s) return;
    if (!open) setOpen(true);
    setLoop(s.a, s.b, true); from = s.a; if (play && buf) startAt(s.a); else frame();
  }

  /* ---------- Zeichnen ---------- */
  function sizeCanvas(c) {
    const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, W: r.width, H: r.height };
  }
  const peakAt = (t0, t1) => {
    // höchster Wert zwischen t0 und t1 aus der feinen Wellenform, sonst aus der groben
    const src2 = D.detail && D.detail.length ? D.detail : D.peaks, n = src2.length, k = D.detail && D.detail.length ? 1 : 0.01; if (!n || !D.dur) return 0;
    const a = Math.max(0, Math.floor((t0 / D.dur) * n)), b = Math.min(n, Math.max(a + 1, Math.ceil((t1 / D.dur) * n))); let m = 0;
    for (let i = a; i < b; i++) if (src2[i] > m) m = src2[i]; return m * k;
  };
  function drawOverview() {
    if (!D.dur) return; const { g, W, H } = sizeCanvas(el.ovc), n = Math.max(40, Math.floor(W / 3)), bw = W / n, mid = H / 2;
    g.clearRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const t0 = (i / n) * D.dur, t1 = ((i + 1) / n) * D.dur, v = Math.max(0.03, peakAt(t0, t1)), s = segAt((t0 + t1) / 2), h = v * (H / 2 - 2);
      g.fillStyle = s ? segColor(s.label) : '#8b8b96'; g.globalAlpha = s && s.occ ? 0.9 : 0.45;
      g.fillRect(i * bw + 0.5, mid - h, Math.max(1, bw - 1), h * 2);
    }
    g.globalAlpha = 1;
  }
  function drawDetail() {
    if (!D.dur || !open) return; const { g, W, H } = sizeCanvas(el.dtc), T = D.tl && D.tl.g, span = view.b - view.a; if (span <= 0) return;
    const X = t => ((t - view.a) / span) * W, top = 18, wh = H - top, mid = top + wh / 2;
    g.clearRect(0, 0, W, H);
    // Abschnitte als Flächen
    if (D.tl) for (const s of D.tl.segs) { if (s.b < view.a || s.a > view.b) continue; g.fillStyle = segColor(s.label); g.globalAlpha = 0.1; g.fillRect(X(s.a), top, X(s.b) - X(s.a), wh); g.globalAlpha = 0.85; g.fillRect(X(s.a), top, 2, wh); }
    g.globalAlpha = 1;
    // Takt-Lineal
    if (T) {
      const pxBar = (T.bar / span) * W, every = pxBar >= 34 ? 1 : pxBar >= 17 ? 2 : pxBar >= 9 ? 4 : 8, b0 = Math.floor((view.a - T.t0) / T.bar) - 1;
      g.font = '600 11px Archivo, system-ui, sans-serif'; g.textBaseline = 'top';
      for (let b = b0; ; b++) {
        const t = T.t0 + b * T.bar; if (t > view.b) break; const x = X(t); if (x < -40) continue;
        g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, top, 1, wh);
        if (pxBar / T.bpb >= 7) { g.fillStyle = 'rgba(255,255,255,.06)'; for (let k = 1; k < T.bpb; k++) g.fillRect(x + (k * pxBar) / T.bpb, top, 1, wh); }
        if ((b + 1) % every === 0 || every === 1) { g.fillStyle = b + 1 >= 1 ? '#a2a2ad' : '#5b5b65'; g.fillText(String(b + 1), x + 3, 3); }
      }
    }
    // Wellenform
    const n = Math.max(40, Math.floor(W / 2)), bw = W / n;
    for (let i = 0; i < n; i++) {
      const t0 = view.a + (i / n) * span, t1 = view.a + ((i + 1) / n) * span, v = Math.max(0.02, peakAt(t0, t1)), h = v * (wh / 2 - 3), inL = loop.b > loop.a && t1 > loop.a && t0 < loop.b;
      g.fillStyle = inL ? '#f1f1f3' : '#8b8b96'; g.globalAlpha = inL ? 0.92 : 0.55; g.fillRect(i * bw, mid - h, Math.max(1, bw - 0.6), h * 2);
    }
    g.globalAlpha = 1;
  }
  function placeOverlays() {
    if (!D.dur) return; const P = t => `${((t / D.dur) * 100).toFixed(3)}%`;
    // Abschnitte unter der Übersicht: Knöpfe mit Namen
    const segs = D.tl ? D.tl.segs : [];
    el.segs.replaceChildren(...segs.map(s => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dk-sg' + (s.occ ? '' : s.label && !/Intro|Outro|Solo/.test(s.label) ? ' dk-none' : ' dk-ins');
      b.style.left = P(s.a); b.style.width = `calc(${P(s.b - s.a)} - 2px)`; b.style.setProperty('--c', segColor(s.label)); b.dataset.j = s.j;
      b.textContent = s.name; b.title = `${s.name} ${fmt(s.a)}–${fmt(s.b)}${s.occ ? '' : ', ohne Text'}`; b.setAttribute('aria-label', `${s.name}, ${fmt(s.a)} bis ${fmt(s.b)}${s.occ ? `, Text ${s.occ.sec.name}` : ', ohne Text'}. Tippen: loopen`);
      return b;
    }));
    el.ovl.hidden = !(loop.b > loop.a); el.ovl.classList.toggle('off', !loop.on); el.ovl.style.left = P(loop.a); el.ovl.style.width = P(loop.b - loop.a);
    const c = D.caret && D.caret.seg; el.cr.hidden = !c; if (c) { el.cr.style.left = P(c.a); el.cr.style.width = P(c.b - c.a); }
    if (!open) return;
    const span = view.b - view.a, Q = t => `${(((t - view.a) / span) * 100).toFixed(3)}%`;
    el.dtl.hidden = !(loop.b > loop.a); el.dtl.classList.toggle('off', !loop.on); el.dtl.style.left = Q(loop.a); el.dtl.style.width = `calc(${Q(loop.b)} - ${Q(loop.a)})`;
    el.ha.style.left = Q(loop.a); el.hb.style.left = Q(loop.b); el.ha.hidden = el.hb.hidden = !(loop.b > loop.a);
    const pills = [];
    for (const s of segs) {
      if (s.b < view.a || s.a > view.b) continue;
      for (const x of s.lines) {
        if (x.b < view.a || x.a > view.b) continue;
        const b = document.createElement('button'); b.type = 'button'; b.className = 'dk-pill' + (x.sync ? ' dk-sy' : '') + (D.caret && D.caret.l === x.l ? ' cur' : '');
        b.style.left = Q(x.a); b.style.width = `calc(${Q(x.b)} - ${Q(x.a)} - 2px)`; b.style.setProperty('--c', segColor(s.label));
        b.dataset.j = s.j; b.dataset.k = x.k; b.textContent = x.l.text; b.title = `${s.name}, Zeile ${x.k + 1}, ${fmt(x.a)}`;
        pills.push(b);
      }
    }
    el.lp.replaceChildren(...pills);
    const s = loop.b > loop.a ? segAt((loop.a + loop.b) / 2) : segAt(from), T = D.tl && D.tl.g;
    el.dtt.textContent = loop.b > loop.a && T ? `${loop.on ? 'Loop' : 'Auswahl'}: Takt ${posAt(loop.a + 0.01, T).bar}–${posAt(loop.b - 0.01, T).bar}${s ? ` · ${s.name}` : ''}` : s ? s.name : 'Detail';
  }
  function draw() { drawOverview(); drawDetail(); placeOverlays(); frame(true); }

  /* ---------- Position: Playhead, LCD, aktuelle Zeile ---------- */
  function frame(force) {
    if (!D.dur) return; const t = pos(), T = D.tl && D.tl.g;
    hooks.onTime && hooks.onTime(t);
    el.ovp.style.left = `${((t / D.dur) * 100).toFixed(3)}%`; el.ovd.style.width = `${((t / D.dur) * 100).toFixed(3)}%`;
    if (open) {
      if (playing && !loop.on && (t > view.b || t < view.a)) { const s = segAt(t), pad = T ? T.bar : 2; view.a = Math.max(0, (s ? s.a : t) - pad); view.b = Math.min(D.dur, (s ? s.b : t + 16) + pad); drawDetail(); placeOverlays(); }
      const span = view.b - view.a, x = (t - view.a) / span; el.dtp.hidden = x < 0 || x > 1; el.dtp.style.left = `${(x * 100).toFixed(3)}%`;
    }
    const p = T ? posAt(t, T) : null, lcd = p ? `${p.bar}|${p.beat}|${fmt(t)}` : `||${fmt(t)}`;
    if (lcd !== lastLcd || force) { lastLcd = lcd; el.bar.textContent = p ? (p.bar >= 1 ? p.bar : '–') : '–'; el.beat.textContent = p && p.bar >= 1 ? p.beat : '–'; el.time.textContent = `${fmt(t)} / ${fmt(D.dur)}`; }
    const at = lineAt(D.tl, t), key = at.line ? at.seg.j + '#' + at.line.k : at.seg ? 's' + at.seg.j : '';
    if (key !== lastLine || force) {
      lastLine = key; el.now.replaceChildren();
      const b = document.createElement('b'); b.textContent = at.seg ? at.seg.name : 'Demo'; const sp = document.createElement('span');
      sp.textContent = at.line ? at.line.l.text : at.seg && !at.seg.occ ? (/Intro|Outro|Solo/.test(at.seg.label) ? 'instrumental' : 'noch kein Text') : '';
      el.now.append(b, sp); el.lp.querySelectorAll('.dk-pill.now').forEach(x => x.classList.remove('now'));
      if (at.line) el.lp.querySelector(`.dk-pill[data-j="${at.seg.j}"][data-k="${at.line.k}"]`)?.classList.add('now');
      hooks.onLine && hooks.onLine(playing ? at : null);
    }
  }

  /* ---------- Eingaben ---------- */
  el.play.addEventListener('click', toggle);
  el.loop.addEventListener('click', () => { if (loop.b > loop.a) setLoop(loop.a, loop.b, !loop.on, false); else { const s = segAt(from); if (s) select(s.j); } });
  el.segs.addEventListener('click', e => { const b = e.target.closest('.dk-sg'); if (b) { select(+b.dataset.j, playing); hooks.onSelect && hooks.onSelect(+b.dataset.j); } });
  // Übersicht antippen: dorthin springen
  el.ov.addEventListener('pointerdown', e => { if (e.target.closest('.dk-sg')) return; const r = el.ovc.getBoundingClientRect(); if (e.clientY > r.bottom) return; seek(((e.clientX - r.left) / r.width) * D.dur); });
  const tAt = cx => { const r = el.dw.getBoundingClientRect(); return view.a + ((cx - r.left) / r.width) * (view.b - view.a); };
  const unit = () => (D.tl ? D.tl.g.beat : 0.25), snapB = t => (D.tl ? snapTo(t, D.tl.g, unit()) : t);
  // Detail: tippen springt, waagerecht ziehen legt einen neuen Loop (auf Schläge gerastet)
  el.dw.addEventListener('pointerdown', e => {
    if (e.target.closest('.dk-h,.dk-pill') || e.button > 0) return; const x0 = e.clientX, t0 = tAt(x0); let drag = false;
    const mv = ev => { if (!drag && Math.abs(ev.clientX - x0) > 8) { drag = true; try { el.dw.setPointerCapture(e.pointerId); } catch (err) { /* egal */ } } if (drag) { const t1 = tAt(ev.clientX); loop.a = snapB(Math.min(t0, t1)); loop.b = snapB(Math.max(t0, t1)); drawDetail(); placeOverlays(); } };
    const up = () => { el.dw.removeEventListener('pointermove', mv); el.dw.removeEventListener('pointerup', up); el.dw.removeEventListener('pointercancel', up); if (drag) { if (loop.b - loop.a < unit()) loop.b = loop.a + unit(); setLoop(loop.a, loop.b, true, false); } else seek(t0); };
    el.dw.addEventListener('pointermove', mv); el.dw.addEventListener('pointerup', up); el.dw.addEventListener('pointercancel', up);
  });
  for (const [h, side] of [[el.ha, 'a'], [el.hb, 'b']]) {
    h.addEventListener('pointerdown', e => {
      e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
      const mv = ev => { const t = snapB(tAt(ev.clientX)); if (side === 'a') loop.a = Math.min(t, loop.b - unit()); else loop.b = Math.max(t, loop.a + unit()); loop.a = Math.max(0, loop.a); loop.b = Math.min(D.dur, loop.b); drawDetail(); placeOverlays(); };
      const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); setLoop(loop.a, loop.b, true, false); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    });
    // Tastatur: Pfeile verschieben um einen Schlag
    h.addEventListener('keydown', e => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (!d) return; e.preventDefault(); if (side === 'a') loop.a = Math.max(0, Math.min(loop.a + d * unit(), loop.b - unit())); else loop.b = Math.min(D.dur, Math.max(loop.b + d * unit(), loop.a + unit())); setLoop(loop.a, loop.b, true, false); });
  }
  el.lp.addEventListener('click', e => { const p = e.target.closest('.dk-pill'); if (!p) return; const s = D.tl.segs[+p.dataset.j], x = s && s.lines[+p.dataset.k]; if (!x) return; seek(x.a); hooks.onPill && hooks.onPill(x.l, s); });
  function setOpen(v) { open = v; LSset('tw-detail', v ? '1' : '0'); el.dt.hidden = !v; el.more.setAttribute('aria-expanded', String(v)); el.more.textContent = v ? 'Weniger' : 'Detail'; if (v) { fitView(); requestAnimationFrame(draw); } }
  el.more.addEventListener('click', () => setOpen(!open));

  // Gemerkte Stellen
  function renderMarks() {
    const L = D.loops || [];
    el.marks.replaceChildren(...L.map((m, i) => {
      const w = document.createElement('span'); w.className = 'dk-m';
      const b = document.createElement('button'); b.type = 'button'; b.className = 'dk-mb'; b.dataset.i = i; b.textContent = m.name; b.title = `${fmt(m.a)}–${fmt(m.b)}`;
      const x = document.createElement('button'); x.type = 'button'; x.className = 'dk-mx'; x.dataset.x = i; x.setAttribute('aria-label', `${m.name} vergessen`); x.textContent = '×';
      w.append(b, x); return w;
    }));
  }
  el.mark.addEventListener('click', () => {
    if (!(loop.b > loop.a)) { hooks.onToast && hooks.onToast('Erst eine Stelle wählen: Abschnitt antippen oder im Detail ziehen.'); return; }
    const T = D.tl && D.tl.g, s = segAt((loop.a + loop.b) / 2), name = `${s ? s.name : 'Stelle'}${T ? ` · T. ${posAt(loop.a + 0.01, T).bar}–${posAt(loop.b - 0.01, T).bar}` : ''}`;
    const L = [{ a: +loop.a.toFixed(3), b: +loop.b.toFixed(3), name }, ...(D.loops || []).filter(m => Math.abs(m.a - loop.a) > 0.01 || Math.abs(m.b - loop.b) > 0.01)].slice(0, 12);
    D.loops = L; renderMarks(); hooks.onLoops && hooks.onLoops(L);
  });
  el.marks.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'), x = e.target.closest('[data-x]');
    if (x) { const L = D.loops.filter((m, i) => i !== +x.dataset.x); D.loops = L; renderMarks(); hooks.onLoops && hooks.onLoops(L); return; }
    if (b) { const m = D.loops[+b.dataset.i]; if (m) { if (!open) setOpen(true); setLoop(m.a, m.b, true); if (buf && !playing) startAt(m.a); } }
  });

  // Einklopfen: Abschnitt läuft ab einem Takt davor, jeder Tipp setzt den Anfang der nächsten Zeile
  function tapStart() {
    const s = loop.b > loop.a ? segAt((loop.a + loop.b) / 2) : segAt(from);
    if (!s || !s.occ || !s.lines.length) { hooks.onToast && hooks.onToast('Wähl einen Abschnitt mit Text, dann klopfst du dort die Zeilenanfänge ein.'); return; }
    if (!buf) { hooks.onNeedFile && hooks.onNeedFile(); return; }
    tap = { s, k: 0, wasLoop: loop.on }; loop.on = false; el.loop.setAttribute('aria-pressed', 'false');
    cls('tapping', true); el.tapbar.hidden = false; paintTap(); startAt(Math.max(0, s.a - (D.tl ? D.tl.g.bar : 2))); el.tapBtn.focus();
  }
  function paintTap() { const x = tap.s.lines[tap.k]; el.tapBtn.replaceChildren(); const sm = document.createElement('small'); sm.textContent = `${tap.s.name} · Zeile ${tap.k + 1} von ${tap.s.lines.length} · tippen, wenn sie beginnt`; const b = document.createElement('b'); b.textContent = x ? x.l.text : ''; el.tapBtn.append(sm, b); }
  function tapHit() { if (!tap) return; const t = pos(); hooks.onSync && hooks.onSync(tap.s.occ.key, tap.k, +t.toFixed(3)); tap.k++; if (tap.k >= tap.s.lines.length) tapStop(true); else paintTap(); }
  function tapStop(done) { if (!tap) return; const w = tap.wasLoop, s = tap.s; tap = null; cls('tapping', false); el.tapbar.hidden = true; if (playing) pause(); loop.on = w; el.loop.setAttribute('aria-pressed', String(w)); if (done) hooks.onToast && hooks.onToast(`${s.name}: Zeilen eingeklopft.`); }
  el.tap.addEventListener('click', tapStart);
  el.tapBtn.addEventListener('pointerdown', e => { e.preventDefault(); tapHit(); });
  el.tapBtn.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tapHit(); } });
  el.tapEnd.addEventListener('click', () => tapStop(false));

  const ro = new ResizeObserver(() => draw()); ro.observe(top); ro.observe(body);

  return {
    setBuffer(b, detail) { pause(); buf = b; D.detail = detail || (b ? D.detail : null); from = Math.min(from, D.dur); cls('nobuf', !buf); el.link.hidden = !!buf; draw(); },
    setData(d) {
      const durChanged = d.dur !== D.dur; D = { ...D, ...d }; if (durChanged) { from = 0; loop.a = loop.b = 0; loop.on = false; el.loop.setAttribute('aria-pressed', 'false'); }
      if (!d.detail && durChanged) D.detail = null;
      if (durChanged || !(view.b > view.a)) fitView();
      cls('nobuf', !buf); el.link.hidden = !!buf; el.dt.hidden = !open; el.more.setAttribute('aria-expanded', String(open)); el.more.textContent = open ? 'Weniger' : 'Detail';
      renderMarks(); draw();
    },
    setCaret(c) { D.caret = c; placeOverlays(); },
    select, seek, toggle, pause, setLoop, pos, playing: () => playing, hasBuffer: () => !!buf, loop: () => ({ ...loop }),
    redraw: draw, stopTap: () => tapStop(false),
  };
}
