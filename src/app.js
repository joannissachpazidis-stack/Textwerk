// Textwerk – Oberfläche, Speicher, Coach. Reine Analyse steckt in text.js und audio.js.
import { BPB, CL, INSTR, analyze, mkLine, klangLine, coachLines, lineDiff } from './text.js';
import { tempoOf, keyOf, energyOf, feelingOf, structureOf, alignSections, numbered, LABELS } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const num = (n, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
const when = t => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const LS = 'textwerk.v1', FIELDS = ['title', 'lang', 'bpm', 'meter', 'bars', 'key', 'mood', 'lyrics', 'ideas'];
const MAX_VERSIONS = 12, MAX_ALTS = 12, MAX_COACH = 6, AUTO_VERSION_MS = 3 * 3600e3;

let songs = {}, curId = null, dirty = false, store = null, saveT = 0, anT = 0, A = null, sampleFn = null, busy = false;
let selLine = -1, lastAudio = null, pr = null, mode = 'rhythm', verCmp = -1, verDel = -1;
const saving = {}, again = {};
const cur = () => songs[curId];

const SAMPLE = {
  title: 'Radio an', lang: 'de', bpm: '96', meter: '4/4', bars: 2, key: '', mood: 'Nacht, Sehnsucht, Aufbruch',
  ideas: '– „Ampeln zählen“ als Bild für Warten?\n– Titel-Alternative: Bis keiner mehr kennt',
  lyrics: "[Strophe 1]\nDie Straßen glänzen nach dem Regen\nIch zähl die Lichter bis nach Haus\nIch hab so viel noch nicht gesagt\nUnd morgen früh sieht's anders aus\n\n[Refrain]\nLass das Radio an\nBis die Nacht verbrennt\nWir sind laut, wir sind wach\nBis uns keiner mehr kennt\n\n[Strophe 2]\nIm Treppenhaus riecht es noch nach Erinnerung\nDein Lachen hängt noch an der Wand\nIch schreib dir Zeilen ohne Ende\nUnd keine davon hält die Hand\n\n[Refrain]\nLass das Radio an\nBis die Nacht verbrennt\nWir sind laut, wir sind wach\nBis uns keiner mehr kennt",
  vars: { 'Strophe 2#0': { alts: [{ t: "Im Treppenhaus riecht's noch nach dir", at: 0, src: 'eigene' }] } },
};
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function blank() { return { id: newId(), title: '', lang: cur()?.lang || 'de', bpm: '', meter: '4/4', bars: 2, key: '', mood: '', lyrics: '', ideas: '', coach: [], vars: {}, versions: [], updated: Date.now() }; }
const status = t => { $('#status').textContent = t; };

/* ---------- Speicher: Claude-Konto (db) mit Fallback localStorage ---------- */
const tidy = s => ({ ...s, coach: (s.coach || []).filter(c => !c.busy).map(({ t, a, at, k, slot }) => ({ t, a, at, k, slot })) });
function clean(s) { const o = tidy(s); delete o.sample; delete o.id; return JSON.parse(JSON.stringify(o)); }
function lsSave() { try { const keep = {}; for (const [k, s] of Object.entries(songs)) if (!s.sample) keep[k] = tidy(s); localStorage.setItem(LS, JSON.stringify({ songs: keep, cur: curId })); } catch (e) { /* privat/voll */ } }
function lsLoad() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
async function dbWrite(id) {
  if (!store) return; if (saving[id]) { again[id] = true; return; }
  saving[id] = true; status('Speichert …');
  try { const s = songs[id]; if (s && !s.sample) await store.col.doc(id).set(clean(s)); else if (!s) await store.col.doc(id).delete(); status('In deinem Claude-Konto gespeichert'); }
  catch (e) { status(e && e.code === 'quota_exceeded' ? 'Speicher voll – lösch alte Songs oder Versionen' : 'Nur auf diesem Gerät gespeichert'); }
  saving[id] = false; if (again[id]) { again[id] = false; dbWrite(id); }
}
function flush() { if (!dirty) return; dirty = false; lsSave(); if (store) dbWrite(curId); else status('Auf diesem Gerät gespeichert'); }
function touch(s = cur()) {
  s.updated = Date.now();
  if (s === cur()) { if (s.sample) { delete s.sample; $('#sampleNote').hidden = true; renderSel(); } dirty = true; status('Ungespeicherte Änderungen'); clearTimeout(saveT); saveT = setTimeout(flush, 1000); }
  else { lsSave(); if (store) dbWrite(s.id); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

function renderSel() {
  const sel = $('#songSel');
  sel.innerHTML = Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0)).map(s => `<option value="${esc(s.id)}">${esc((s.sample ? 'Beispiel: ' : '') + (s.title || 'Ohne Titel'))}</option>`).join('');
  sel.value = curId;
}
function loadSong(id, keepAudio = false) {
  flush(); curId = id; const s = cur();
  FIELDS.forEach(f => { $('#' + f).value = s[f] ?? ''; }); $('#bars').value = String(s.bars || 2); $('#meter').value = s.meter || '4/4';
  $('#sampleNote').hidden = !s.sample; selLine = -1; verCmp = -1;
  if (!keepAudio) { lastAudio = null; $('#player').hidden = true; $('#file').value = ''; }
  renderSel(); runAnalysis(); renderAudio(); renderAnswers(); renderVersions(); lsSave();
}

/* ---------- Analyse + Flow ---------- */
function runAnalysis() { const s = cur(); A = analyze(s.lyrics || '', s.lang || 'de', s.bpm, s.meter, s.bars); renderFlow(); renderLineSel(); }
function schedAnalysis() { clearTimeout(anT); anT = setTimeout(runAnalysis, 250); }
const altsOf = l => (cur().vars?.[l.slot]?.alts) || [];

function renderFlow() {
  const s = cur(), st = A.stats, bpm = +s.bpm, K = mode === 'klang';
  const nv = A.flat.filter(l => altsOf(l).length).length;
  $('#mini').textContent = st.lines ? `${st.lines} Zeilen · Ø ${num(st.avg)} Silben · Reimquote ${st.rhyme} %` + (st.dur ? ` · Textdauer ≈ ${fmt(st.dur)}` : '') + (nv ? ` · ${nv} Zeile${nv > 1 ? 'n' : ''} mit Varianten` : '') : '';
  const dens = bpm ? st.avg / A.beats : 0, dl = !bpm ? 'Tempo fehlt' : dens < 1 ? 'luftig' : dens < 2 ? 'fließend' : dens < 3 ? 'dicht' : 'Rap-Tempo';
  const tiles = K
    ? [[st.open + ' %', 'Zeilenenden mit offenem Vokal'], [st.allit, 'Alliterationen'], [st.inrh, 'Binnenreime'], [st.clus, 'Stolperstellen']]
    : [[st.lines, 'Zeilen'], [num(st.avg), 'Silben pro Zeile Ø'], [st.rhyme + ' %', 'Zeilen mit Reim'], [bpm ? num(dens) : '–', `Silben pro Schlag · ${dl}`]];
  $('#stats').innerHTML = tiles.map(([b, t]) => `<div class="st"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  const W = w => `<div class="wn${w.g ? ' g' : ''}"${w.i != null ? ` data-go="${w.i}"` : ''}>${esc(w.t)}</div>`;
  if (K) $('#warn').innerHTML = A.kwarn.map(W).join('') + A.kgood.map(w => W({ ...w, g: 1 })).join('');
  else {
    const P = st.pers, info = [];
    if (st.words) info.push(`Perspektive: ich ${P.ich}× · du ${P.du}× · wir ${P.wir}× · Wortschatz ${st.vocab} % verschiedene Wörter`);
    if (st.dur) info.push(`Bei ${bpm} BPM und ${s.bars} Takt${s.bars > 1 ? 'en' : ''} pro Zeile dauert dein Text gesungen etwa ${fmt(st.dur)}.`);
    $('#warn').innerHTML = A.warn.map(W).join('') + info.map(t => `<div class="wn i">${esc(t)}</div>`).join('');
  }
  $('#legend').innerHTML = K
    ? '<span><i class="sw" style="background:var(--vo)"></i>offener Vokal (a, o, au, ei)</span><span><i class="sw" style="background:var(--vm)"></i>mittel (e, ä, ö)</span><span><i class="sw" style="background:var(--vc)"></i>geschlossen (i, ü, u)</span><span><b style="color:var(--r4)">fett</b> Alliteration</span><span style="box-shadow:inset 0 -2px 0 var(--r3)">Binnenreim</span><span style="text-decoration:underline wavy var(--rec)">Stolperstelle</span><span>Kreis rechts = Endvokal der Zeile (meist die lange Note)</span>'
    : '<span>Großer Punkt = betonte Silbe, kleiner = unbetont (geschätzt)</span><span>Gefüllter Buchstabe = Reim, Umriss = unreiner Reim, x = kein Partner</span><span>Rote Silbenzahl = weicht von der gleichen Zeile im ersten gleichnamigen Abschnitt ab</span>';
  if (!A.flat.length) { $('#flow').innerHTML = '<div class="empty">Schreib im Text-Bereich los – hier erscheint dann jede Zeile als Silben-Muster.</div>'; return; }
  $('#flow').innerHTML = A.secs.map(sec => {
    const avg = sec.lines.length ? sec.lines.reduce((a, l) => a + l.syl, 0) / sec.lines.length : 0;
    const meta = sec.lines.length ? [`Ø ${num(avg)} Silben`, `Reimschema ${sec.scheme}`, bpm ? `${num(avg / A.beats)} Silben/Schlag` : ''].filter(Boolean).join(' · ') : INSTR.has(sec.type) ? 'instrumental' : 'Wiederholung';
    return `<div class="sec"><div class="sh"><h3>${esc(sec.name)}</h3><span>${esc(meta)}</span></div>${sec.lines.map(lineHTML).join('')}</div>`;
  }).join('');
  if (pr && pr.li >= 0) document.querySelector(`.ln[data-i="${pr.li}"]`)?.classList.add('now');
}
const dots = st => st.map(v => (v ? '<b class="s"></b>' : '<b></b>')).join('');
function klangWord(x, k) {
  let h = esc(x.w); const sv = k.sv;
  if (sv && k.show) h = esc(x.w.slice(0, sv.at)) + `<u class="${sv.cls}">${esc(x.w.slice(sv.at, sv.at + sv.len))}</u>` + esc(x.w.slice(sv.at + sv.len));
  return `<span class="${['w', 'kw', k.allit && 'al', k.inrh && 'ir', k.clus && 'cl'].filter(Boolean).join(' ')}">${h}</span>`;
}
function lineHTML(l) {
  const K = mode === 'klang', vc = altsOf(l).length;
  const ws = l.words.map((x, i) => (K ? klangWord(x, l.kl.words[i]) : `<span class="w"><i>${dots(x.st)}</i>${esc(x.w)}</span>`)).join('');
  const e = l.kl.end;
  const right = K ? (e ? `<span class="vb ${e.cls}" title="Endvokal ${CL[e.cls]}">${esc(e.v)}</span>` : '<span></span>')
    : `<span class="rh ${l.kind === 'n' ? 'n' : l.kind === 'a' ? 'a' : ''}" style="--c:var(--r${l.g % 6})">${esc(l.letter)}</span>`;
  const tip = l.off != null ? ` title="Vergleichszeile: ${l.off} Silben"` : '';
  let h = `<button type="button" class="ln${l.i === selLine ? ' sel' : ''}" data-i="${l.i}"><span class="lc"><span class="sy${l.off != null ? ' off' : ''}"${tip}>${l.syl}</span>${vc ? `<small>${vc} Var.</small>` : ''}</span><span class="ws">${ws}</span>${right}</button>`;
  if (l.i === selLine) h += selPanel(l);
  return h;
}

/* Varianten einer Zeile: A/B-Vergleich mit Silben, Vorlage, Reim, Endvokal, Stolperstellen */
function partnerOf(l) { if (l.kind !== 'e') return null; const sec = A.secs.find(q => q.lines.includes(l)); return sec.lines.find(x => x !== l && x.letter === l.letter) || null; }
function chips(v, kl, l, isCur) {
  const p = partnerOf(l), out = [];
  const d = v.syl - l.syl, ref = l.ref;
  out.push([`${v.syl} Silben${isCur ? '' : ` (${d > 0 ? '+' : ''}${d})`}`, ref != null ? (Math.abs(v.syl - ref) <= 1 ? 'ok' : 'bad') : '']);
  if (ref != null) out.push([`Vorlage ${ref}`, '']);
  if (p) out.push(v.key === p.key ? [`reimt auf „${p.end}“`, 'ok'] : [`kein Reim auf „${p.end}“`, 'bad']);
  if (kl.end) out.push([`Endvokal ${kl.end.v} · ${CL[kl.end.cls]}`, kl.end.cls === 'o' ? 'ok' : kl.end.cls === 'c' ? 'bad' : '']);
  if (kl.clus.length) out.push(['Stolperstelle', 'bad']);
  if (kl.allit.length || kl.inrh.length) out.push([[kl.allit.length && 'Alliteration', kl.inrh.length && 'Binnenreim'].filter(Boolean).join(' + '), 'ok']);
  return out.map(([t, c]) => `<span class="${c}">${esc(t)}</span>`).join('');
}
function selPanel(l) {
  const s = cur(), lang = s.lang || 'de', alts = altsOf(l), dense = +s.bpm > 0 && l.syl / A.beats > 2;
  const rows = alts.map((a, i) => {
    const v = mkLine(a.t, -1, lang), kl = klangLine(v, lang, null, dense);
    return `<div class="vr"><span class="tag">${String.fromCharCode(66 + i)}</span><div class="vt">${esc(a.t)}${a.src === 'coach' ? ' <span class="small">· Coach</span>' : a.src === 'vorher' ? ' <span class="small">· vorherige Fassung</span>' : ''}</div><div class="vm">${chips(v, kl, l, false)}</div><div class="vk"><button class="btn sm" type="button" data-va="use" data-n="${i}">Einsetzen</button><button class="btn sm" type="button" data-va="del" data-n="${i}">Entfernen</button></div></div>`;
  }).join('');
  return `<div class="lact"><button class="btn" type="button" data-la="rewrite">Coach: Varianten vorschlagen</button><button class="btn" type="button" data-la="rhyme">Reime auf „${esc(l.end)}“</button><button class="btn" type="button" data-la="show">Im Text zeigen</button></div>
  <div class="vars"><h4>Varianten <span>– A ist die aktuelle Zeile, B, C … sind Alternativen</span></h4>
  <div class="vr cur"><span class="tag">A</span><div class="vt">${esc(l.text)}</div><div class="vm">${chips(l, l.kl, l, true)}</div></div>${rows}
  <form class="vadd" data-slot="${esc(l.slot)}"><label class="sr" for="vaddIn">Neue Variante</label><input class="f" id="vaddIn" placeholder="Neue Variante für diese Zeile …" autocomplete="off"><button class="btn" type="submit">Hinzufügen</button></form></div>`;
}
function addAlts(slot, texts, src) {
  const s = cur(); s.vars = s.vars || {}; const v = (s.vars[slot] = s.vars[slot] || { alts: [] }); let n = 0;
  const line = A.flat.find(x => x.slot === slot);
  texts.forEach(t => { t = t.trim(); if (!t || (line && t === line.text) || v.alts.some(a => a.t === t)) return; v.alts.push({ t, at: Date.now(), src }); n++; });
  v.alts = v.alts.slice(-MAX_ALTS); return n;
}
function useAlt(l, i) {
  const s = cur(), slot = s.vars[l.slot], alt = slot.alts[i]; if (!alt) return;
  const lines = s.lyrics.split('\n'); autoVersion(s, s.lyrics);
  A.flat.filter(x => x.slot === l.slot && x.text === l.text).forEach(x => { lines[x.li] = lines[x.li].replace(x.text, alt.t); });
  slot.alts.splice(i, 1); if (!slot.alts.some(a => a.t === l.text)) slot.alts.unshift({ t: l.text, at: Date.now(), src: 'vorher' });
  s.lyrics = lines.join('\n'); $('#lyrics').value = s.lyrics; touch(); runAnalysis();
}

$('#flow').addEventListener('click', e => {
  const va = e.target.closest('[data-va]');
  if (va) { const l = A.flat[selLine]; if (!l) return; const s = cur(), i = +va.dataset.n;
    if (va.dataset.va === 'use') useAlt(l, i);
    else { s.vars[l.slot].alts.splice(i, 1); if (!s.vars[l.slot].alts.length) delete s.vars[l.slot]; touch(); renderFlow(); }
    return; }
  const la = e.target.closest('[data-la]');
  if (la) { const l = A.flat[selLine]; if (!l) return;
    if (la.dataset.la === 'show') { showInText(l.li); return; }
    $('#lineSel').value = String(l.i); $('#rhymeWord').value = l.end; setTab('coach'); ask(la.dataset.la); return; }
  const b = e.target.closest('.ln'); if (!b) return;
  const i = +b.dataset.i; selLine = selLine === i ? -1 : i;
  if (selLine >= 0) { $('#lineSel').value = String(i); $('#rhymeWord').value = A.flat[i].end; }
  renderFlow();
});
$('#flow').addEventListener('submit', e => {
  const f = e.target.closest('.vadd'); if (!f) return; e.preventDefault();
  const t = f.querySelector('input').value; if (addAlts(f.dataset.slot, [t], 'eigene')) { touch(); renderFlow(); document.querySelector('#vaddIn')?.focus(); }
});
$('#warn').addEventListener('click', e => { const w = e.target.closest('[data-go]'); if (!w) return; selLine = +w.dataset.go; renderFlow(); document.querySelector(`.ln[data-i="${selLine}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
$$('.seg button').forEach(b => b.addEventListener('click', () => { mode = b.dataset.m; $$('.seg button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); renderFlow(); try { localStorage.setItem('textwerk.mode', mode); } catch (e) { /* egal */ } }));
function showInText(li) { setTab('text'); showVersions(false); const ta = $('#lyrics'), ls = ta.value.split('\n'); let o = 0; for (let i = 0; i < li; i++) o += ls[i].length + 1; ta.focus(); ta.setSelectionRange(o, o + (ls[li] || '').length); }

/* ---------- Versionen ---------- */
function autoVersion(s, old) {
  const v = (s.versions = s.versions || []);
  if (!old || !old.trim() || (v[0] && v[0].lyrics === old) || (v[0] && Date.now() - v[0].at < AUTO_VERSION_MS)) return;
  v.unshift({ at: Date.now(), label: 'Automatisch gesichert', lyrics: old }); s.versions = v.slice(0, MAX_VERSIONS);
}
function showVersions(on) { $('#verView').hidden = !on; $('#editView').hidden = on; $('#verBtn').textContent = on ? 'Zum Text' : 'Versionen'; if (on) renderVersions(); }
function renderVersions() {
  const s = cur(), V = s.versions || [], now = s.lyrics || '';
  $('#verBtn').textContent = $('#verView').hidden ? `Versionen${V.length ? ` (${V.length})` : ''}` : 'Zum Text';
  if ($('#verView').hidden) return;
  $('#verList').innerHTML = V.length ? V.map((v, i) => {
    const d = lineDiff(v.lyrics, now), plus = d.filter(x => x[0] === '+').length, minus = d.filter(x => x[0] === '-').length;
    const lines = v.lyrics.split('\n').filter(x => x.trim() && !/^\[.*\]$/.test(x.trim())).length;
    return `<div class="ver"><header><b>${esc(v.label)}</b><span class="small">${when(v.at)} · ${lines} Zeilen · ${plus || minus ? `heute ${plus} neu, ${minus} weg` : 'gleich wie jetzt'}</span></header>
    <div class="acts2"><button class="btn sm" type="button" data-vx="cmp" data-n="${i}">${verCmp === i ? 'Vergleich schließen' : 'Mit jetzt vergleichen'}</button><button class="btn sm" type="button" data-vx="restore" data-n="${i}">Wiederherstellen</button><button class="btn sm" type="button" data-vx="del" data-n="${i}">${verDel === i ? 'Wirklich löschen?' : 'Löschen'}</button></div>
    ${verCmp === i ? `<div class="diff">${d.map(([t, z]) => `<div class="${t === '-' ? 'm' : t === '+' ? 'p' : ''}">${esc(z) || '&nbsp;'}</div>`).join('')}</div><p class="small">Durchgestrichen = nur in dieser Version, blau = neu im aktuellen Text.</p>` : ''}</div>`;
  }).join('') : '<p class="small">Noch keine Versionen. Sichere den aktuellen Stand, bevor du größere Umbauten machst.</p>';
}
$('#verBtn').addEventListener('click', () => showVersions($('#verView').hidden));
$('#verBack').addEventListener('click', () => showVersions(false));
$('#verForm').addEventListener('submit', e => {
  e.preventDefault(); const s = cur(); if (!(s.lyrics || '').trim()) return;
  s.versions = [{ at: Date.now(), label: $('#verName').value.trim() || 'Version vom ' + when(Date.now()), lyrics: s.lyrics }, ...(s.versions || [])].slice(0, MAX_VERSIONS);
  $('#verName').value = ''; touch(); renderVersions();
});
$('#verList').addEventListener('click', e => {
  const b = e.target.closest('[data-vx]'); if (!b) return; const s = cur(), i = +b.dataset.n, v = s.versions[i]; if (!v) return;
  if (b.dataset.vx === 'cmp') { verCmp = verCmp === i ? -1 : i; verDel = -1; }
  if (b.dataset.vx === 'del') { if (verDel === i) { s.versions.splice(i, 1); verDel = -1; verCmp = -1; touch(); } else verDel = i; }
  if (b.dataset.vx === 'restore') {
    if (s.lyrics !== v.lyrics) s.versions = [{ at: Date.now(), label: 'Vor dem Wiederherstellen', lyrics: s.lyrics }, ...s.versions].slice(0, MAX_VERSIONS);
    s.lyrics = v.lyrics; $('#lyrics').value = s.lyrics; verCmp = -1; touch(); runAnalysis(); showVersions(false); status('Version wiederhergestellt'); return;
  }
  renderVersions();
});

/* ---------- Mitlesen mit Klick ---------- */
function stopPr() { if (!pr) return; clearInterval(pr.iv); try { pr.ctx && pr.ctx.close(); } catch (e) { /* egal */ } $$('.ln.now').forEach(x => { x.classList.remove('now'); x.style.removeProperty('--p'); }); pr = null; $('#play').textContent = '▶ Mitlesen mit Klick'; }
$('#play').addEventListener('click', () => {
  if (pr) { stopPr(); return; } const s = cur(), bpm = +s.bpm;
  if (!bpm) { $('#prMsg').textContent = 'Trag oben zuerst ein Tempo ein – oder tippe es mit „Tap“ ein.'; return; }
  if (!A.flat.length) { $('#prMsg').textContent = 'Noch kein Text zum Mitlesen.'; return; }
  const AC = window.AudioContext || window.webkitAudioContext; let ctx = null; try { ctx = new AC(); ctx.resume(); } catch (e) { ctx = null; }
  const bpb = BPB[s.meter] || 4, spb = 60 / bpm, per = bpb * (+s.bars || 2), now = () => (ctx ? ctx.currentTime : performance.now() / 1000), t0 = now() + 0.15;
  pr = { ctx, t0, sched: t0, n: 0, li: -1, iv: 0 }; $('#play').textContent = '■ Stopp';
  pr.iv = setInterval(() => {
    const t = now();
    if (ctx) while (pr.sched < t + 0.15) {
      if ($('#clickOn').checked) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = pr.n % bpb === 0 ? 1650 : 1050; g.gain.setValueAtTime(0.0001, pr.sched); g.gain.exponentialRampToValueAtTime(0.45, pr.sched + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, pr.sched + 0.06); o.connect(g).connect(ctx.destination); o.start(pr.sched); o.stop(pr.sched + 0.07); }
      pr.n++; pr.sched += spb;
    }
    const bf = (t - t0) / spb - bpb; if (bf < 0) { $('#prMsg').textContent = 'Einzählen: ' + (Math.floor(bf + bpb) + 1); return; }
    const li = Math.floor(bf / per);
    if (li >= A.flat.length) { stopPr(); $('#prMsg').textContent = 'Durch! Wo hast du gestolpert? Tipp die Zeile an und sammle Varianten.'; return; }
    if (li !== pr.li) {
      $$('.ln.now').forEach(x => { x.classList.remove('now'); x.style.removeProperty('--p'); }); pr.li = li;
      const el = document.querySelector(`.ln[data-i="${li}"]`); if (el) { el.classList.add('now'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      $('#prMsg').textContent = `Zeile ${li + 1} von ${A.flat.length} · ${A.flat[li].syl} Silben auf ${per} Schläge`;
    }
    document.querySelector('.ln.now')?.style.setProperty('--p', ((bf % per) / per).toFixed(3));
  }, 25);
});

/* ---------- Audio ---------- */
const tick = () => new Promise(r => setTimeout(r, 30));
async function decode(buf) { const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const c = new AC(1, 2, 44100); return await new Promise((res, rej) => { const p = c.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); }); }
$('#file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return; const pl = $('#player');
  try { pl.src = URL.createObjectURL(f); pl.hidden = false; } catch (err) { /* ohne Player */ }
  const m = t => { $('#aMsg').textContent = t; }; $('#aRes').innerHTML = '';
  try {
    m('Datei wird dekodiert …'); await tick(); const ab = await decode(await f.arrayBuffer());
    const sr = ab.sampleRate, n = ab.length, x = new Float32Array(n);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ab.numberOfChannels; }
    m('Tempo wird erkannt …'); await tick(); const bpm = Math.round(tempoOf(x, sr));
    m('Tonart wird erkannt …'); await tick(); const k = keyOf(x, sr); const en = energyOf(x, sr, 96);
    m('Struktur wird erkannt …'); await tick(); let struct = null; try { struct = bpm ? structureOf(x, sr, bpm, BPB[cur().meter] || 4) : null; } catch (err) { struct = null; }
    lastAudio = { file: f.name, dur: n / sr, bpm, keyName: k.name, mode: k.mode, alt: k.alt, conf: k.conf, energy: en.v, loud: en.loud, range: en.range, segs: en.segs, feeling: feelingOf(bpm, k.mode, en.range), struct };
    m(''); renderAudio();
  } catch (err) { m('Diese Datei konnte nicht gelesen werden. Versuch es mit MP3, WAV oder M4A.'); }
});
const textSecs = () => A.secs.map(q => ({ type: q.type, name: q.name, n: q.lines.length || (A.first[q.type] ? A.first[q.type].lines.length : 0), empty: !q.lines.length }));
function barsOf(g, a) { return Math.max(1, Math.round(((g.b - g.a) * a.bpm) / 60 / (BPB[cur().meter] || 4))); }
function fitText(g, a, t) {
  const s = cur(), have = barsOf(g, a), per = +s.bars || 2;
  if (!t) return INSTR.has(g.label) ? `${have} Takte · instrumental` : `${have} Takte · <b>noch kein Text</b> zugeordnet`;
  if (!t.n) return `${have} Takte · Text: ${esc(t.name)}`;
  const need = t.n * per, base = `${have} Takte · Text: <b>${esc(t.name)}</b> (${t.n} Zeilen × ${per} = ${need} Takte)`;
  if (Math.abs(need - have) <= 1) return base + ' – passt.';
  const fits = have % t.n === 0 ? ` ${have / t.n} Takte pro Zeile würden genau passen.` : '';
  return need < have ? base + ` – ${have - need} Takte bleiben frei.${fits}` : base + ` – ${need - have} Takte zu viel: kürzen oder weniger Takte pro Zeile.${fits}`;
}
function skeleton(a) { const names = numbered(a.struct); return a.struct.map((g, i) => `[${g.label === 'Refrain' && a.struct.slice(0, i).some(x => x.label === 'Refrain') ? 'Refrain' : names[i]}]`).join('\n\n') + '\n'; }
function structHTML(a) {
  if (!a.struct) return a.file ? '<p class="small" style="margin-top:18px">Für die Struktur-Erkennung lade die Datei bitte noch einmal (die Aufnahme muss mindestens 8 Takte lang sein).</p>' : '';
  const names = numbered(a.struct), map = alignSections(textSecs(), a.struct), T = textSecs(), total = a.struct[a.struct.length - 1].b || 1;
  const tl = a.struct.map((g, i) => `<div class="t-${esc(g.label)}" style="flex:${((g.b - g.a) / total).toFixed(4)}" title="${esc(names[i])} ${fmt(g.a)}–${fmt(g.b)}">${esc(names[i])}</div>`).join('');
  const rows = a.struct.map((g, i) => `<div class="srow"><span class="tm">${fmt(g.a)}–${fmt(g.b)}</span><label><span class="sr">Abschnitt ${i + 1}</span><select class="f" data-sl="${i}">${LABELS.map(L => `<option${L === g.label ? ' selected' : ''}>${L}</option>`).join('')}</select></label><div class="fit">${fitText(g, a, map[i] >= 0 ? T[map[i]] : null)}</div></div>`).join('');
  const empty = !(cur().lyrics || '').trim();
  return `<div class="struct"><h3>Struktur</h3><p class="small">Automatisch erkannt – stimmt ein Name nicht, korrigiere ihn; die Zuordnung zu deinen Textabschnitten rechnet sofort neu.</p>
  <div class="tl" aria-label="Song-Struktur">${tl}</div><div class="ax"><span>0:00</span><span>${fmt(total)}</span></div>${rows}
  <div class="row">${empty ? '<button class="btn" type="button" id="skelHere">Gerüst in diesen Song übernehmen</button>' : ''}<button class="btn" type="button" id="skelNew">Neuen Song mit diesem Gerüst anlegen</button></div></div>`;
}
function renderAudio() {
  const s = cur(), a = lastAudio || s.audio, box = $('#aRes'); if (!a) { box.innerHTML = ''; return; } const fresh = !!lastAudio;
  const tl = bpm => (bpm < 88 ? 'langsam' : bpm < 122 ? 'mittel' : 'schnell');
  const segs = (a.segs || []).map(([x, y]) => `${fmt(x)}–${fmt(y)}`).join(', ');
  let fit = ''; const dd = A && a.bpm ? (A.stats.play * A.beats * 60) / a.bpm : 0;
  if (dd) fit = `Mit ${a.bpm} BPM und ${s.bars} Takt${s.bars > 1 ? 'en' : ''} pro Zeile füllt dein Text etwa ${fmt(dd)} von ${fmt(a.dur)}` + (dd < a.dur * 0.6 ? ' – viel Raum für Intro, Soli oder weitere Wiederholungen.' : dd > a.dur * 1.05 ? ' – mehr Text als Musik: kürzen oder mehr Takte pro Zeile?' : '.');
  box.innerHTML = `${fresh ? '' : `<p class="small">Gespeicherte Analyse von „${esc(a.file)}“ – lade die Datei erneut, um sie anzuhören.</p>`}
  <div class="stats"><div class="st"><b>${esc(a.bpm)} BPM</b><span>Tempo · ${tl(a.bpm)}</span><div class="half"><button type="button" data-tm="0.5" aria-label="Halbes Tempo">½</button><button type="button" data-tm="2" aria-label="Doppeltes Tempo">×2</button></div></div>
  <div class="st"><b>${esc(a.keyName)}</b><span>Tonart · Sicherheit ${esc(a.conf)}${a.conf !== 'hoch' ? ` · evtl. ${esc(a.alt)}` : ''}</span></div><div class="st"><b>${fmt(a.dur)}</b><span>Länge</span></div><div class="st"><b>${esc(a.range)} dB</b><span>Dynamik-Spanne</span></div></div>
  <div class="en" aria-label="Energieverlauf">${(a.energy || []).map((v, i) => `<i class="${a.loud && a.loud[i] ? 'l' : ''}" style="height:${Math.round(v * 100)}%"></i>`).join('')}</div><div class="ax"><span>0:00</span><span>Energieverlauf · rot = laute Passagen</span><span>${fmt(a.dur)}</span></div>
  ${segs ? `<p class="small">Laute Passagen (oft Refrain oder Höhepunkt): ${esc(segs)}</p>` : ''}
  ${structHTML(a)}
  <div class="feel"><span class="small" style="color:#bab6c4">Musikalisches Feeling (Schätzung)</span><h3>${esc(a.feeling)}</h3><p>${fit ? esc(fit) : 'Schreib Text, damit ich abschätzen kann, wie viel vom Song er füllt.'}</p></div>
  <div class="row">${fresh ? '<button class="btn pri" type="button" id="apply">Tempo, Tonart &amp; Struktur in den Song übernehmen</button>' : ''}<button class="btn" type="button" id="toCoach">Feeling-Check im Coach</button></div>`;
}
$('#aRes').addEventListener('click', e => {
  const s = cur(), a = lastAudio || s.audio; if (!a) return;
  const t = e.target.closest('[data-tm]');
  if (t) { a.bpm = Math.round(a.bpm * +t.dataset.tm); a.feeling = feelingOf(a.bpm, a.mode, a.range); if (a === s.audio) touch(); renderAudio(); return; }
  if (e.target.id === 'apply' && lastAudio) { s.bpm = String(lastAudio.bpm); s.key = lastAudio.keyName; s.audio = JSON.parse(JSON.stringify(lastAudio)); $('#bpm').value = s.bpm; $('#key').value = s.key; touch(); runAnalysis(); renderAudio(); $('#aMsg').textContent = 'Übernommen – Tempo, Tonart, Struktur und Feeling fließen jetzt in Flow und Coach ein.'; }
  if (e.target.id === 'skelHere') { autoVersion(s, s.lyrics); s.lyrics = skeleton(a); $('#lyrics').value = s.lyrics; if (lastAudio) { s.bpm = String(a.bpm); s.key = a.keyName; s.audio = JSON.parse(JSON.stringify(a)); $('#bpm').value = s.bpm; $('#key').value = s.key; } touch(); runAnalysis(); renderAudio(); setTab('text'); }
  if (e.target.id === 'skelNew') { flush(); const n = { ...blank(), title: (a.file || '').replace(/\.[^.]+$/, ''), lyrics: skeleton(a), bpm: String(a.bpm), key: a.keyName, meter: s.meter, audio: JSON.parse(JSON.stringify(a)) };
    for (const [k, v] of Object.entries(songs)) if (v.sample) delete songs[k]; songs[n.id] = n; loadSong(n.id, true); if (store) dbWrite(n.id); setTab('text'); $('#lyrics').focus(); }
  if (e.target.id === 'toCoach') { if (lastAudio && !s.audio) { s.audio = JSON.parse(JSON.stringify(lastAudio)); touch(); } setTab('coach'); ask('feeling'); }
});
$('#aRes').addEventListener('change', e => {
  const sl = e.target.closest('[data-sl]'); if (!sl) return; const s = cur(), a = lastAudio || s.audio; if (!a || !a.struct) return;
  a.struct[+sl.dataset.sl].label = sl.value;
  if (a === s.audio) touch(); else if (s.audio && s.audio.file === a.file) { s.audio.struct = JSON.parse(JSON.stringify(a.struct)); touch(); }
  renderAudio();
});

/* ---------- Coach ---------- */
function renderLineSel() {
  const sel = $('#lineSel'), v = sel.value;
  sel.innerHTML = A.flat.length ? A.secs.map(sec => (sec.lines.length && !sec.repeat ? `<optgroup label="${esc(sec.name)}">${sec.lines.map(l => `<option value="${l.i}">${esc(l.text.slice(0, 60))}</option>`).join('')}</optgroup>` : '')).join('') : '<option value="">Noch keine Zeilen</option>';
  if (v && A.flat[+v]) sel.value = v;
}
$('#lineSel').addEventListener('change', () => { const l = A.flat[+$('#lineSel').value]; if (l) $('#rhymeWord').value = l.end; });
function context() {
  const s = cur(), bpb = BPB[s.meter] || 4, b = +s.bars || 2;
  let o = `SONG: „${s.title || 'Ohne Titel'}“\nSprache der Lyrics: ${s.lang === 'en' ? 'Englisch' : 'Deutsch'}\n`;
  o += +s.bpm ? `Tempo: ${s.bpm} BPM, ${s.meter}, ${b} Takt(e) pro Zeile = ${bpb * b} Schläge ≈ ${num((bpb * b * 60) / s.bpm)} s pro Zeile\n` : 'Tempo: noch nicht angegeben\n';
  if (s.key) o += `Tonart: ${s.key}\n`; if (s.mood) o += `Thema/Stimmung laut Songwriter: ${s.mood}\n`;
  const a = lastAudio || s.audio;
  if (a) {
    o += `Audio-Analyse der Demo: ca. ${a.bpm} BPM, ${a.keyName}, Länge ${fmt(a.dur)}, Dynamik-Spanne ${a.range} dB, laute Passagen ${(a.segs || []).map(([x, y]) => fmt(x) + '–' + fmt(y)).join(', ') || '–'}, Feeling-Schätzung: ${a.feeling}\n`;
    if (a.struct) { const names = numbered(a.struct), map = alignSections(textSecs(), a.struct), T = textSecs(); o += 'Struktur der Demo: ' + a.struct.map((g, i) => `${names[i]} ${fmt(g.a)}–${fmt(g.b)} (${barsOf(g, a)} Takte${map[i] >= 0 ? `, Text: ${T[map[i]].name}` : ''})`).join(' · ') + '\n'; }
  }
  o += '\nTEXT mit automatischer Analyse (Silben, Reimgruppe, Betonung x/X, Endvokal; alles nur geschätzt):\n';
  A.secs.forEach(sec => { o += `[${sec.name}]\n`; if (!sec.lines.length) o += '(Wiederholung)\n'; sec.lines.forEach(l => { const e = l.kl.end; o += `${l.text}   (${l.syl} S., ${l.letter}, ${l.pat}${e ? `, Endvokal ${e.v} ${CL[e.cls]}` : ''}${l.kl.clus.length ? ', Konsonantenhäufung: ' + l.kl.clus.join('; ') : ''})\n`; }); });
  if (!A.flat.length) o += '(noch kein Text)\n';
  const W = [...A.warn, ...A.kwarn]; if (W.length) o += '\nAuffälligkeiten laut Analyse:\n' + W.map(w => '- ' + w.t).join('\n') + '\n';
  if ((s.ideas || '').trim()) o += `\nIdeen-Notizen des Songwriters:\n${s.ideas.slice(0, 1500)}\n`;
  return o;
}
const RULES = 'Du bist ein erfahrener Songwriting-Coach und Texter. Du unterstützt einen Songwriter bei seinen eigenen Songtexten. Regeln: Antworte auf Deutsch, Textvorschläge in der Sprache des Songs. Bewahre Stil, Perspektive und Wortwahl des Songwriters – du machst Vorschläge, du schreibst den Song nicht für ihn neu. Sei konkret: zitiere betroffene Zeilen und setze jede vorgeschlagene Liedzeile in Anführungszeichen „…“ und schreib die Silbenzahl in Klammern dahinter, z. B. „Neue Zeile hier“ (8). Die automatischen Silben-, Betonungs- und Klangangaben sind Schätzungen; prüfe sie selbst. Keine Einleitung, kein Lob-Vorspann, keine Zusammenfassung am Ende. Höchstens etwa 280 Wörter. Format: kurze Überschriften mit ###, Spiegelstriche mit -, wichtige Zeilen **fett**.';
function task(k) {
  const l = A.flat[+$('#lineSel').value], w = $('#rhymeWord').value.trim();
  if (k === 'rewrite') {
    if (!l) return null; const sec = A.secs.find(s => s.lines.includes(l)), p = partnerOf(l), alts = altsOf(l).map(a => a.t);
    return [`Varianten: „${l.text}“`, `Schreibe die Zeile „${l.text}“ (${sec.name}, ${l.syl} Silben${l.ref != null ? `, Parallelzeile hat ${l.ref}` : ''}, Betonung ${l.pat}) in 4 Varianten um: gleiche Silbenzahl (±1) und ähnliche Betonung, damit sie auf dieselbe Melodie passt${p ? `; der Reim auf „${p.end}“ soll erhalten bleiben` : ''}; auf der letzten betonten Silbe möglichst ein offener Vokal. Varianten: 1) näher am Gefühl, 2) bildhafter/konkreter, 3) einfacher und sangbarer, 4) mutiger. Je ein Halbsatz, warum.${alts.length ? ` Diese Varianten gibt es schon, wiederhole sie nicht: ${alts.map(t => `„${t}“`).join(', ')}.` : ''}`, l.slot];
  }
  if (k === 'rhyme') { if (!w) return null; return [`Reime auf „${w}“`, `Finde Reime auf „${w}“ in der Sprache des Songs, gruppiert nach: reine Reime, unreine Reime/Assonanzen, mehrsilbige Reime, überraschende Optionen. Markiere abgenutzte Klischee-Reime. Danach 2 Beispielzeilen, die inhaltlich und rhythmisch in diesen Song passen.`]; }
  return {
    flow: ['Flow & Rhythmus', 'Prüfe Flow, Rhythmus und Sangbarkeit. Nenne die 3–5 Stellen, an denen der Rhythmus holpert (Silbenzahl gegenüber Parallelzeilen, Betonung gegen den Takt, Konsonantenhäufungen, kurze oder geschlossene Vokale auf langen/hohen Tönen) – jeweils mit einer konkreten Alternativzeile. Berücksichtige Tempo, Takte pro Zeile und – falls vorhanden – die Struktur der Demo.'],
    klang: ['Klang verbessern', 'Prüfe den Klang des Textes: Vokale auf betonten und langen Silben (offen/geschlossen), Konsonantenhäufungen, die beim Singen stolpern, Alliterationen, Binnenreime und Vokalketten. Nenne 3–5 konkrete Stellen mit Alternativzeile (gleiche Silbenzahl, Reim erhalten) und eine Stelle, deren Klang schon stark ist – und warum.'],
    feeling: ['Feeling-Check', 'Vergleiche das Feeling des Textes mit dem der Musik (Tempo, Tonart, Energieverlauf, laute Passagen, Struktur). Wo tragen sich Text und Musik, wo arbeiten sie gegeneinander? Gib 3 konkrete Ideen, wie der Text das Feeling stärker trägt (Wortklang, Vokalfarbe, Bilder, Perspektive, Zeitform, Platzierung der stärksten Zeile im lautesten Teil).'],
    hook: ['Hook-Ideen', 'Entwickle 5 Hook- bzw. Refrain-Ideen: je eine Titelzeile plus ein Satz, wie sie gesungen wirkt. Kurz, gut singbar, offene Vokale auf betonten Silben, passend zu Thema, Tempo und Feeling. Mindestens eine Idee soll eine vorhandene Zeile aus dem Text weiterentwickeln.'],
    images: ['Bilder & Metaphern', 'Sammle 8–10 frische, konkrete Bilder und Metaphern zum Thema dieses Songs – über alle Sinne (sehen, hören, riechen, tasten, schmecken) und passend zur Welt, die der Text schon aufmacht. Keine Klischees. Danach 2 Beispielzeilen in Silbenzahl und Reimschema des Songs.'],
    next: ['Ich hänge fest', 'Ich hänge fest. Biete 3 unterschiedliche Richtungen an, wie der Song weitergehen kann (je 2 mögliche nächste Zeilen, passend zu Silbenzahl und Reimschema). Stelle mir danach 3 Fragen, die mir helfen, meinen eigenen nächsten Satz zu finden.'],
    title: ['Titel-Ideen', 'Schlage 8 Songtitel vor, die aus dem Text selbst kommen oder ihn auf den Punkt bringen – kurze, merkbare Titel. Markiere die 2 stärksten und sag in einem Halbsatz, warum.'],
  }[k];
}
function setBusy(b) { busy = b; $$('#acts .chip,#p-coach .lt .btn,#askForm .btn,.lact [data-la=rewrite],.lact [data-la=rhyme]').forEach(x => { x.disabled = b; }); }
async function ask(k, q) {
  if (busy) return; const t = k === 'free' ? ['Frage: ' + q.slice(0, 60), 'Frage des Songwriters: ' + q] : task(k);
  if (!t) { $('#rhymeWord').focus(); return; }
  if (!sampleFn) { const o = $('#coachOff'); o.hidden = false; o.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  const s = cur(); s.coach = s.coach || []; const e = { t: t[0], a: '', at: Date.now(), busy: true, k, slot: t[2] }; s.coach.unshift(e);
  const ctrl = new AbortController(); e.ctrl = ctrl; setBusy(true); renderAnswers();
  try { const r = await sampleFn(RULES + '\n\n' + context() + '\nAUFGABE:\n' + t[1], { signal: ctrl.signal, cache: false, onText: ({ text }) => { e.a = text; paint(e); } }); e.a = r.text || e.a; }
  catch (err) {
    const c = err && err.code;
    if (c === 'not_granted') { sampleFn = null; $('#coachOff').hidden = false; e.a = 'Der Coach wurde nicht freigegeben.'; }
    else if (c === 'rate_limited') e.a = 'Gerade zu viele Anfragen – warte einen Moment und versuch es dann noch einmal.';
    else if (ctrl.signal.aborted) e.a = (err && err.text) || e.a || 'Abgebrochen.';
    else e.a = (err && err.text) || 'Das hat nicht geklappt. Versuch es gleich noch einmal.';
  }
  e.busy = false; delete e.ctrl; s.coach = s.coach.slice(0, MAX_COACH); setBusy(false);
  if (s === cur()) renderAnswers(); touch(s);
}
function md(t) {
  const L = esc(t).split('\n'); let h = '', list = null; const close = () => { if (list) { h += `</${list}>`; list = null; } }; const inl = x => x.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  for (const raw of L) {
    const l = raw.trim(); let m;
    if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); h += `<h4>${inl(m[1])}</h4>`; }
    else if ((m = l.match(/^[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); h += '<ul>'; list = 'ul'; } h += `<li>${inl(m[1])}</li>`; }
    else if ((m = l.match(/^\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); h += '<ol>'; list = 'ol'; } h += `<li>${inl(m[1])}</li>`; }
    else if (!l) close(); else { close(); h += `<p>${inl(l)}</p>`; }
  }
  close(); return h;
}
function paint(e) { const el = document.querySelector(`.ans[data-at="${e.at}"] .md`); if (el) el.innerHTML = e.a ? md(e.a) : '<p class="think">Denkt nach …</p>'; }
function renderAnswers() {
  const s = cur(), L = s.coach || [];
  $('#answers').innerHTML = L.length ? L.map((e, i) => {
    const cl = !e.busy && e.slot ? coachLines(e.a) : [];
    const vbtn = cl.length ? `<button class="btn pri" type="button" data-x="vars" data-n="${i}">${cl.length} Vorschläge als Varianten speichern</button>` : '';
    return `<article class="ans" data-at="${e.at}"><header><b>${esc(e.t)}</b><span>${when(e.at)}</span></header><div class="md">${e.a ? md(e.a) : '<p class="think">Denkt nach …</p>'}</div>
    <footer>${e.busy ? `<button class="btn" type="button" data-x="stop" data-n="${i}">Stopp</button>` : `${vbtn}<button class="btn" type="button" data-x="idea" data-n="${i}">In Ideen übernehmen</button><button class="btn" type="button" data-x="copy" data-n="${i}">Kopieren</button>`}</footer></article>`;
  }).join('') : '<p class="small" style="margin-top:18px">Wähl oben eine Aufgabe oder tipp im Flow-Bereich eine Zeile an. Der Coach sieht deinen Text samt Silben, Reimen, Klang, Tempo und Audio-Struktur.</p>';
}
$('#acts').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) ask(b.dataset.k); });
$('#p-coach .lt').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) ask(b.dataset.k); });
$('#askForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#askQ').value.trim(); if (q) { ask('free', q); $('#askQ').value = ''; } });
$('#answers').addEventListener('click', e => {
  const b = e.target.closest('[data-x]'); if (!b) return; const s = cur(), x = s.coach[+b.dataset.n]; if (!x) return;
  if (b.dataset.x === 'stop') { x.ctrl && x.ctrl.abort(); return; }
  if (b.dataset.x === 'vars') {
    const n = addAlts(x.slot, coachLines(x.a), 'coach'); touch();
    const l = A.flat.find(y => y.slot === x.slot); b.textContent = n ? `${n} gespeichert – im Flow ansehen` : 'Schon gespeichert – im Flow ansehen'; b.dataset.x = 'goflow';
    if (l) selLine = l.i; renderFlow(); return;
  }
  if (b.dataset.x === 'goflow') { setTab('flow'); document.querySelector(`.ln[data-i="${selLine}"]`)?.scrollIntoView({ block: 'center' }); return; }
  if (b.dataset.x === 'idea') { s.ideas = (s.ideas ? s.ideas.replace(/\s*$/, '') + '\n\n' : '') + '— ' + x.t + '\n' + x.a; $('#ideas').value = s.ideas; touch(); b.textContent = 'Übernommen'; return; }
  if (b.dataset.x === 'copy') navigator.clipboard.writeText(x.a).then(() => { b.textContent = 'Kopiert'; }, () => { b.textContent = 'Kopieren nicht möglich'; });
});

/* ---------- Ideen ---------- */
const IMP = ['Steig mitten in einem Gespräch ein – die erste Zeile ist eine Antwort.', 'Nenne drei Geräusche aus dem Raum deines Songs und bau eins in den Refrain.', 'Ersetze ein Gefühlswort durch eine Handlung, die das Gefühl zeigt.', 'Schreib eine Strophe nur mit Dingen, die man anfassen kann.', 'Erzähl dieselbe Geschichte aus der Sicht der anderen Person.', 'Such ein Wort mit offenem Vokal (a, o) für die längste Note im Refrain.', 'Welche Uhrzeit ist in deinem Song, welches Wetter, welche Jahreszeit?', 'Schreib den Refrain als Frage statt als Aussage.', 'Streich in jeder Zeile ein Wort. Was fehlt wirklich?', 'Nimm deine stärkste Zeile und mach sie zum Titel.', 'Zehn Titel in fünf Minuten – ohne zu bewerten.', 'Beschreib den Moment kurz bevor alles passiert ist.', 'Bau eine Zahl, eine Farbe und einen Straßennamen in eine Strophe.', 'Lass die Bridge das Gegenteil von dem behaupten, was der Refrain sagt.', 'Sprich deine Strophe zum Klick im Flow-Bereich – wo stolperst du?', 'Schreib eine Zeile nur aus einsilbigen Wörtern.', 'Schreib drei Varianten deiner schwächsten Zeile – und behalte keine davon.', 'Schalte im Flow auf „Klang“: Wo landet ein i oder ü auf der langen Note?'];
let imp = Math.floor(Math.random() * IMP.length); const showImp = () => { $('#impTxt').textContent = IMP[imp % IMP.length]; };
$('#impNext').addEventListener('click', () => { imp++; showImp(); }); showImp();

/* ---------- Felder, Tabs, Knöpfe ---------- */
FIELDS.forEach(f => $('#' + f).addEventListener('input', () => {
  const s = cur(), v = f === 'bars' ? +$('#bars').value : $('#' + f).value;
  if (f === 'lyrics') autoVersion(s, s.lyrics);
  s[f] = v; touch();
  if (['lyrics', 'lang', 'bpm', 'meter', 'bars'].includes(f)) { schedAnalysis(); if (f !== 'lyrics' && f !== 'lang') renderAudio(); }
  if (f === 'title') renderSel();
}));
$('#songSel').addEventListener('change', e => { stopPr(); loadSong(e.target.value); });
$('#newBtn').addEventListener('click', () => { stopPr(); flush(); const s = blank(); for (const [k, v] of Object.entries(songs)) if (v.sample) delete songs[k]; songs[s.id] = s; loadSong(s.id); if (store) dbWrite(s.id); setTab('text'); $('#title').focus(); });
$('#delBtn').addEventListener('click', () => { $('#delTxt').textContent = `„${cur().title || 'Ohne Titel'}“ wirklich löschen – samt Varianten und Versionen? Das lässt sich nicht rückgängig machen.`; $('#delAsk').hidden = false; });
$('#delNo').addEventListener('click', () => { $('#delAsk').hidden = true; });
$('#delYes').addEventListener('click', () => {
  $('#delAsk').hidden = true; stopPr(); const id = curId; dirty = false; delete songs[id]; dbWrite(id);
  const rest = Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  if (rest.length) loadSong(rest[0].id); else { const s = blank(); songs[s.id] = s; loadSong(s.id); } lsSave();
});
$('.ins').addEventListener('click', e => {
  const b = e.target.closest('[data-ins]'); if (!b) return; const ta = $('#lyrics'), p = ta.selectionStart ?? ta.value.length, v = ta.value, pre = v.slice(0, p);
  const ins = (pre && !pre.endsWith('\n\n') ? (pre.endsWith('\n') ? '\n' : '\n\n') : '') + `[${b.dataset.ins}]\n`;
  ta.value = pre + ins + v.slice(p); ta.focus(); ta.setSelectionRange(p + ins.length, p + ins.length); ta.dispatchEvent(new Event('input'));
});
let taps = [];
$('#tap').addEventListener('click', () => {
  const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps = []; taps.push(t); taps = taps.slice(-8);
  if (taps.length >= 3) { $('#bpm').value = Math.round((60000 * (taps.length - 1)) / (taps[taps.length - 1] - taps[0])); $('#bpm').dispatchEvent(new Event('input')); }
});
const mq = matchMedia('(min-width:900px)'); let tab = 'text';
function setTab(t) {
  if (mq.matches && t === 'text') t = 'flow'; tab = t;
  $$('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === t))); $$('.panel').forEach(p => { p.hidden = p.dataset.p !== t; });
  try { localStorage.setItem('textwerk.tab', t); } catch (e) { /* egal */ }
}
$('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { setTab(b.dataset.t); window.scrollTo({ top: Math.min(window.scrollY, $('.tabs').offsetTop) }); } });
mq.addEventListener?.('change', () => setTab(tab));

/* ---------- Start ---------- */
const saved = lsLoad(); songs = saved.songs || {}; for (const [k, v] of Object.entries(songs)) v.id = k;
if (!Object.keys(songs).length) { const s = { ...blank(), ...SAMPLE, sample: true }; songs[s.id] = s; }
curId = songs[saved.cur] ? saved.cur : Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0].id;
try { mode = localStorage.getItem('textwerk.mode') === 'klang' ? 'klang' : 'rhythm'; $$('.seg button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.m === mode))); setTab(localStorage.getItem('textwerk.tab') || 'text'); } catch (e) { setTab('text'); }
loadSong(curId); status('Auf diesem Gerät gespeichert');

(async () => {
  if (!window.claude || !window.claude.use) { $('#coachOff').hidden = false; return; }
  const [db, user, smp] = await Promise.all(['db', 'user', 'sample'].map(n => window.claude.use(n).catch(() => null)));
  sampleFn = smp; if (!smp) $('#coachOff').hidden = false;
  const uid = user ? await user.id().catch(() => null) : null; if (!db || !uid) return;
  store = { col: db.collection('data/users/' + uid) }; let first = true;
  const to = setTimeout(() => status('Konto-Speicher gerade nicht erreichbar – auf diesem Gerät gesichert'), 10000);
  store.col.onSnapshot(snap => {
    if (snap.metadata.fromCache) return; clearTimeout(to); let changed = false, curChanged = false;
    if (first) {
      first = false;
      if (snap.empty) { for (const s of Object.values(songs)) if (!s.sample) dbWrite(s.id); status('In deinem Claude-Konto gespeichert'); return; }
      for (const [k, v] of Object.entries(songs)) if (v.sample) { delete songs[k]; changed = true; }
    }
    snap.docChanges().forEach(c => {
      const id = c.doc.id; if (c.type === 'removed') { if (id !== curId && songs[id]) { delete songs[id]; changed = true; } return; }
      const v = c.doc.data(); if (id === curId && (dirty || saving[id])) return; const loc = songs[id];
      if (!loc || (v.updated || 0) > (loc.updated || 0)) { songs[id] = { ...v, id }; changed = true; if (id === curId) curChanged = true; }
    });
    if (!songs[curId]) { curChanged = true; curId = Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]?.id; if (!curId) { const s = blank(); songs[s.id] = s; curId = s.id; } }
    if (curChanged && !busy) loadSong(curId); else if (changed) renderSel();
    if (changed) lsSave(); status('In deinem Claude-Konto gespeichert');
  }, () => { clearTimeout(to); status('Nur auf diesem Gerät gespeichert'); });
})();
