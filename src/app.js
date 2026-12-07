// Textwerk – Oberfläche, Speicher, Coach. Reine Analyse steckt in text.js, audio.js, mix.js und song.js.
import { BPB, CL, INSTR, VCAT, STYLES, STYLE_IDS, REFS, SECTIONS, SCENE, styleOf, voiceOf, analyze, mkLine, klangLine, lexLine, coachLines, lineDiff, songCheck, ownRhymes, nextTarget, writeSpot, placeLines, nextLines } from './text.js';
import { peaksOf, feelingOf, LABELS } from './audio.js';
import { analyzeAll, describe, sentence, overview, chordName, FEEL } from './mix.js';
import { gridOf, posAt, barsIn, moveEdge, nudgeSeg, splitSeg, mergeSeg, edgeNear, timeline, placesOf, occurrences, mapSegs, assess, aimOf, aimKind, skeletonOf, segNames, showLabel, FEELS, GENRES, VOICES, PERSP } from './song.js';
import { createDeck, segColor } from './deck.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const num = (n, d = 1) => n.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
const when = t => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const LS = 'textwerk.v1', FIELDS = ['title', 'lang', 'bpm', 'meter', 'bars', 'key', 'mood', 'lyrics', 'ideas'];
const MAX_VERSIONS = 12, MAX_ALTS = 12, MAX_COACH = 6, AUTO_VERSION_MS = 3 * 3600e3;
const ICON = {
  ok: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4 10-10"/></svg>', mid: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>',
  bad: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>', na: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12h.01"/></svg>',
  play: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l12 7-12 7z"/></svg>', stop: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v10H7z"/></svg>',
};
const ST = { ok: 'auf Genre-Niveau', mid: 'knapp daneben', bad: 'deutlich daneben', na: 'nicht messbar' };

let mixShown = '', songs = {}, curId = null, dirty = false, store = null, saveT = 0, anT = 0, A = null, R = null, sampleFn = null, busy = false;
let buf = null, bufFor = '', tl = null, step = 'demo', aiBusy = false, toastT = 0, playAt = null, specMem = null;
let selLine = -1, pr = null, mode = 'rhythm', verCmp = -1, verDel = -1, tab = 'write', openCrit = null, caretLi = -1, radarX = '', corpus = null;
const saving = {}, again = {};
const cur = () => songs[curId];
const lang = () => cur().lang || 'en';

const SAMPLE = {
  title: 'Pick Up', lang: 'en', bpm: '146', meter: '4/4', bars: 2, key: '', mood: 'Verlust, Warten, Nacht',
  ideas: '– Das Licht auf der Veranda als Bild fürs Warten?\n– Titel-Alternative: Third in My Phone\n– Bridge ganz clean, nur zwei Zeilen?',
  lyrics: "[Verse 1]\nYour number's still the third one in my phone\nI never had the guts to scroll that far\nYour brother sold the Honda that you drove\nI still check every parking lot for your car\n\n[Pre-Chorus]\nAnd I know, I know\nIt's four in the morning\n\n[Chorus]\nPICK UP, PICK UP\nI leave the porch light on all night\n(ALL NIGHT)\nLike you could still pull in the drive\n(PULL IN THE DRIVE)\n\n[Verse 2]\nThey gave your jacket back in a plastic bag\nThe hospital smell won't wash out of the sleeve\nI wear it to the gas station, to the bank\nHoping someone stops me when I leave\n\n[Chorus]\n\n[Breakdown]\nPICK UP THE PHONE\nPICK UP THE PHONE",
  vars: { 'Verse 2#0': { alts: [{ t: 'They gave me back your jacket in a bag', at: 0, src: 'eigene' }] } },
};
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function blank() { return { id: newId(), title: '', styles: {}, lang: cur()?.lang || 'en', bpm: '', meter: '4/4', bars: cur()?.bars || 2, key: '', mood: '', lyrics: '', ideas: '', coach: [], vars: {}, versions: [], updated: Date.now() }; }
function status(t, kind = '') { $('#status').textContent = t; $('#saveDot').className = 'save ' + kind; $('#saveDot').title = t; }

/* ---------- Speicher: Claude-Konto (db) mit Fallback localStorage ---------- */
const tidy = s => ({ ...s, coach: (s.coach || []).filter(c => !c.busy).map(({ t, a, at, k, slot }) => ({ t, a, at, k, slot })) });
function clean(s) { const o = tidy(s); delete o.sample; delete o.id; return JSON.parse(JSON.stringify(o)); }
function lsSave() { try { const keep = {}; for (const [k, s] of Object.entries(songs)) if (!s.sample) keep[k] = tidy(s); localStorage.setItem(LS, JSON.stringify({ songs: keep, cur: curId })); } catch (e) { /* privat/voll */ } }
function lsLoad() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
async function dbWrite(id) {
  if (!store) return; if (saving[id]) { again[id] = true; return; }
  saving[id] = true; status('Speichert …', 'dirty');
  try { const s = songs[id]; if (s && !s.sample) await store.col.doc(id).set(clean(s)); else if (!s) await store.col.doc(id).delete(); status('Im Claude-Konto gespeichert'); }
  catch (e) { status(e && e.code === 'quota_exceeded' ? 'Speicher voll: lösch alte Songs oder Versionen' : 'Nur auf diesem Gerät gespeichert', 'err'); }
  saving[id] = false; if (again[id]) { again[id] = false; dbWrite(id); }
}
function flush() { if (!dirty) return; dirty = false; lsSave(); if (store) dbWrite(curId); else status('Auf diesem Gerät gespeichert'); }
function touch(s = cur()) {
  s.updated = Date.now(); corpus = null;
  if (s === cur()) { if (s.sample) { delete s.sample; $('#sampleNote').hidden = true; renderLib(); } dirty = true; status('Ungespeichert', 'dirty'); clearTimeout(saveT); saveT = setTimeout(flush, 1000); }
  else { lsSave(); if (store) dbWrite(s.id); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

function loadSong(id) {
  flush(); curId = id; const s = cur();
  FIELDS.forEach(f => { $('#' + f).value = s[f] ?? ''; }); $('#bars').value = String(s.bars || 2); $('#meter').value = s.meter || '4/4'; $('#lang').value = s.lang || 'en';
  $('#sampleNote').hidden = !s.sample; selLine = -1; verCmp = -1; openCrit = null; caretLi = -1; radarX = '';
  if (!s.audio) step = 'demo';
  if (s.audio && s.audio.t0) s.audio.t0 = 0; // Takt 1 = Anfang der Datei (so wird aus Logic gebounct)
  renderHead(); renderLib(); runAnalysis(true); renderRadar(); renderDemo(); attachDemo(); renderAnswers(); renderVersions(); renderIdeaActs(); showImp(); lsSave();
  if (nxReq) nxReq.ctrl.abort(); renderNx();
}

/* ---------- Kopf: Titel, Song-Pills, Stil-Mischung ---------- */
const mixOf = () => (R ? [...new Set(R.secs.map(x => x.id))].map(id => STYLES[id].name).join(' + ') : '');
function renderHead() {
  const s = cur(), b = +s.bars || 2, mix = mixOf();
  $('#libTitle').textContent = (s.sample ? 'Beispiel: ' : '') + (s.title || 'Ohne Titel');
  const P = [...(mix ? [['mix', mix, false, 1]] : []), ['bpm', s.bpm ? `${s.bpm} BPM` : 'Tempo', !s.bpm], ['bars', `${s.meter || '4/4'}, ${b} ${b > 1 ? 'Takte' : 'Takt'} pro Zeile`],
    ['key', s.key || 'Tonart', !s.key], ['mood', s.mood || 'Thema', !s.mood], ['set', s.brief && s.brief.feel && s.brief.feel.length ? s.brief.feel.join(', ') : 'Setting', !(s.brief && s.brief.done)]];
  $('#pills').innerHTML = P.map(([f, t, empty, g]) => `<button type="button" class="pill${empty ? ' unset' : g ? ' gen' : ''}" data-f="${f}"${f === 'mix' ? ' title="Stile der Abschnitte, Details im Check"' : ''}>${empty ? '+ ' : ''}${esc(t)}</button>`).join('');
}
$('#pills').addEventListener('click', e => { const p = e.target.closest('[data-f]'); if (!p) return; const f = p.dataset.f; if (f === 'mix') { setTab('check'); return; } if (f === 'set') { step = cur().audio || (cur().brief && cur().brief.done) ? 'set' : 'demo'; setTab('demo'); window.scrollTo({ top: 0 }); return; } openSheet('setSheet', '#' + f); });

/* ---------- Sheets ---------- */
let sheet = null, sheetRet = null;
function openSheet(id, focus) {
  closeSheet(); sheetRet = document.activeElement; sheet = $('#' + id); sheet.hidden = false; $('#scrim').hidden = false; document.body.classList.add('modal');
  if (id === 'libSheet') renderLib();
  (focus && sheet.querySelector(focus) || sheet.querySelector('h2')).focus();
}
function closeSheet() { if (!sheet) return; sheet.hidden = true; sheet = null; $('#scrim').hidden = true; $('#delAsk').hidden = true; document.body.classList.remove('modal'); sheetRet?.focus?.({ preventScroll: true }); }
$('#scrim').addEventListener('click', closeSheet);
$$('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
document.addEventListener('keydown', e => {
  if (!sheet) return; if (e.key === 'Escape') { closeSheet(); return; }
  if (e.key !== 'Tab') return; const f = [...sheet.querySelectorAll('button,input,select,textarea')].filter(x => !x.disabled && x.offsetParent); if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
});
$('#libBtn').addEventListener('click', () => openSheet('libSheet'));
$('#setBtn').addEventListener('click', () => openSheet('setSheet'));
function renderLib() {
  const L = Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  $('#libList').innerHTML = L.map(s => {
    const n = (s.lyrics || '').split('\n').filter(x => x.trim() && !/^\[.*\]$/.test(x.trim())).length;
    return `<li><button type="button" class="${s.id === curId ? 'on' : ''}" data-id="${esc(s.id)}"><b>${esc((s.sample ? 'Beispiel: ' : '') + (s.title || 'Ohne Titel'))}</b><span>${esc([`${n} Zeile${n === 1 ? '' : 'n'}`, s.mood].filter(Boolean).join(', '))}</span><time>${s.updated ? esc(when(s.updated)) : ''}</time></button></li>`;
  }).join('');
  $('#libTitle').textContent = (cur().sample ? 'Beispiel: ' : '') + (cur().title || 'Ohne Titel');
}
$('#libList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; closeSheet(); if (b.dataset.id !== curId) { stopPr(); loadSong(b.dataset.id); } setTab(homeTab(cur())); });
// Wo ein Song anfängt: ohne Text und ohne Setting bei der Demo, sonst beim Schreiben
const homeTab = s => (!s.sample && !(s.lyrics || '').trim() && !(s.brief && s.brief.done) ? 'demo' : 'write');
$('#newBtn').addEventListener('click', () => {
  stopPr(); flush(); const s = blank(); for (const [k, v] of Object.entries(songs)) if (v.sample) delete songs[k];
  songs[s.id] = s; closeSheet(); loadSong(s.id); if (store) dbWrite(s.id); setW('text'); step = 'demo'; setTab('demo'); window.scrollTo({ top: 0 });
});
$('#delBtn').addEventListener('click', () => { $('#delTxt').textContent = `„${cur().title || 'Ohne Titel'}“ wirklich löschen, samt Varianten und Versionen? Das lässt sich nicht rückgängig machen.`; $('#delAsk').hidden = false; $('#delNo').focus(); });
$('#delNo').addEventListener('click', () => { $('#delAsk').hidden = true; });
$('#delYes').addEventListener('click', () => {
  closeSheet(); stopPr(); const id = curId; dirty = false; delete songs[id]; dbWrite(id);
  const rest = Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  if (rest.length) loadSong(rest[0].id); else { const s = blank(); songs[s.id] = s; loadSong(s.id); } lsSave();
});

/* ---------- Analyse ---------- */
function runAnalysis(full) {
  const s = cur(); A = analyze(s.lyrics || '', lang(), s.bpm, s.meter, s.bars);
  R = songCheck(A, { lang: lang(), bpm: s.bpm, title: s.title, styles: s.styles });
  refreshTL(); renderEditor(); renderMini(); if (mixOf() !== mixShown) { mixShown = mixOf(); renderHead(); }
  clearTimeout(anT); if (full) renderTools(); else anT = setTimeout(renderTools, 280);
}
function renderTools() { renderFlow(); renderCheck(); renderLineSel(); renderIdeaActs(); }
const altsOf = l => (cur().vars?.[l.slot]?.alts) || [];
const whereOf = i => { const l = A.flat[i]; if (!l) return ''; const s = A.secs.find(q => q.lines.includes(l)); return `${s.name}, Z. ${s.lines.indexOf(l) + 1}`; };
function renderMini() {
  const st = A.stats, nv = A.flat.filter(l => altsOf(l).length).length;
  $('#mini').textContent = st.lines ? `${st.lines} Zeilen, Ø ${num(st.avg)} Silben, Reimquote ${st.rhyme} %` + (st.dur ? `, gesungen etwa ${fmt(st.dur)}` : '') + (nv ? `, ${nv} Zeile${nv > 1 ? 'n' : ''} mit Varianten` : '') : '';
}

/* ---------- Editor: Spiegel-Layer mit Silben-Rand, Reimfarben und Markierungen ---------- */
const SECC = { Refrain: 0, Strophe: 1, 'Pre-Chorus': 2, Bridge: 3, 'Post-Chorus': 4, Breakdown: 5 };
const SHOWN = new Set(['phr', 'pers', 'ai', 'mild', 'emo']), PRIO = { phr: 0, pers: 1, ai: 2, mild: 3, emo: 4 };
function marked(raw, l) {
  const off = raw.length - raw.trimStart().length, M = [];
  l.lx.marks.filter(m => SHOWN.has(m.cat)).sort((a, b) => PRIO[a.cat] - PRIO[b.cat] || a.at - b.at)
    .forEach(m => { if (!M.some(x => m.at < x.at + x.len && m.at + m.len > x.at)) M.push(m); });
  M.sort((a, b) => a.at - b.at); let h = '', p = 0;
  for (const m of M) { const a = off + m.at; h += esc(raw.slice(p, a)) + `<mark class="${m.cat}">${esc(raw.slice(a, a + m.len))}</mark>`; p = a + m.len; }
  return h + esc(raw.slice(p));
}
function renderEditor() {
  if ($('#wText').hidden) return;
  const ta = $('#lyrics'), raw = ta.value.split('\n'), byLi = new Map(A.flat.map(l => [l.li, l])), hdr = new Map(A.secs.filter(s => s.hl >= 0).map(s => [s.hl, s])), sty = new Map(R.secs.map(x => [x.sec, x])), lay = new Set(A.flat.map(l => l.lli));
  const when2 = new Map(); if (tl) tl.segs.forEach(g => { if (g.occ) when2.set(g.occ.sec, [...(when2.get(g.occ.sec) || []), g]); });
  $('#bd').innerHTML = raw.map((t, li) => {
    const l = byLi.get(li), h = hdr.get(li); let inner = esc(t), g = '';
    if (h) { const c = SECC[h.type]; inner = `<span style="--c:${c != null ? `var(--r${c})` : 'var(--mut)'}">${esc(t)}</span>`; const y = sty.get(h); g = `<b class="g hd${y ? ' y-' + y.id : ''}">${y ? STYLES[y.id].name : INSTR.has(h.type) ? '' : /Strophe|Teil/.test(h.type) ? 'leer' : 'Wdh.'}</b>`; const w = when2.get(h); if (w) inner += `<em class="tc">${w.map(q => `${fmt(q.a)} · T. ${barNo(q.a)}`).join(', ')}</em>`; }
    else if (l) { inner = marked(t, l); g = `<b class="g${l.off != null ? ' off' : ''}" style="--c:var(--r${l.g % 6})"><i>${l.syl}</i>${l.kind !== 'n' ? `<u class="${l.kind}">${esc(l.letter)}</u>` : ''}</b>`; }
    else if (lay.has(li)) g = '<b class="g hd y-shout">Scream</b>';
    return `<div class="bl${li === caretLi ? ' cur' : ''}${h ? ' h' : ''}">${inner || '​'}${g}</div>`;
  }).join('');
  ta.scrollTop = 0; fitCheck(); paintPlay(playAt);
}
// Sicherheitsnetz: Bricht die Textarea anders um als der Spiegel (iOS hat 3 px Innenabstand), erst ausgleichen, sonst ohne Spiegel weiter
function fitCheck() {
  const ta = $('#lyrics'), ed = $('#ed');
  if (ed.classList.contains('plain')) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; return; }
  if (!ta.clientHeight || ta.scrollHeight - ta.clientHeight <= 2) return;
  if (!ed.classList.contains('fix3')) { ed.classList.add('fix3'); if (ta.scrollHeight - ta.clientHeight <= 2) return; }
  ed.classList.remove('fix3'); ed.classList.add('plain'); fitCheck();
}
new ResizeObserver(() => fitCheck()).observe($('#ed'));
document.fonts?.ready.then(() => renderEditor());

function caretLine() { const ta = $('#lyrics'); return ta.value.slice(0, ta.selectionStart).split('\n').length - 1; }
function onCaret() {
  const li = caretLine(); if (li === caretLi) return; caretLi = li; radarX = '';
  $$('#bd .bl.cur').forEach(x => x.classList.remove('cur')); $('#bd').children[li]?.classList.add('cur'); renderRadar(); if (tl) deck.setCaret(caretPlace());
  nxSoon(false);
}
['keyup', 'click', 'focus', 'select'].forEach(ev => $('#lyrics').addEventListener(ev, onCaret));
document.addEventListener('selectionchange', () => { if (document.activeElement === $('#lyrics')) onCaret(); });

/* Zeilen-Radar: was die aktuelle Zeile kann, was die nächste braucht */
function corpusText() { if (corpus == null) corpus = Object.values(songs).map(s => (s.lyrics || '') + '\n' + (s.ideas || '')).join('\n'); return corpus; }
function rhymeChips(word) {
  if (!word) return ''; const r = ownRhymes(word, lang(), corpusText(), 10);
  if (!r.pure.length && !r.near.length) return `<span class="lbl">Noch keine Reime auf „${esc(word)}“ in deinen Songs und Notizen.</span>`;
  return `<span class="lbl">Aus deinem Wortschatz, reimt auf „${esc(word)}“. Tippen fügt das Wort ein.</span>` + r.pure.map(w => `<button type="button" class="wd" data-word="${esc(w)}">${esc(w)}</button>`).join('') + r.near.map(w => `<button type="button" class="wd near" data-word="${esc(w)}">${esc(w)}</button>`).join('');
}
const sectionNames = () => SECTIONS[lang()] || SECTIONS.en;
// Stil eines Abschnitts: erkannt oder von Hand. Tippen wechselt Rap → Clean → Clean + Shout → Shout; landet es wieder bei der Erkennung, fällt die Hand-Einstellung weg.
const styleNote = y => (y.how === 'auto' || y.how === 'caps' ? `erkannt: ${y.why}` : y.how === 'du' ? 'von dir gesetzt' : y.how === 'name' ? 'aus der Überschrift' : 'üblich für diesen Teil');
function cycleStyle(name) {
  const s = cur(), x = R.secs.find(q => q.sec.name === name); if (!x) return;
  const next = STYLE_IDS[(STYLE_IDS.indexOf(x.id) + 1) % STYLE_IDS.length], auto = styleOf(x.sec, { lang: lang(), bpm: s.bpm, beats: A.beats }).id;
  s.styles = { ...(s.styles || {}) }; if (next === auto) delete s.styles[name]; else s.styles[name] = next;
  touch(); runAnalysis(true);
}
// Reimziel für die Zeile, an der gerade geschrieben wird: aus der Zeile davor im selben Abschnitt
function targetOf(l) { const p = A.flat[l.i - 1], S = A.secs.find(s => s.lines.includes(l)); return p && S.lines.includes(p) ? nextTarget(A, p.i) : null; }
let rWord = '';
const VOICE = { clean: 'Clean', shout: 'Shout', both: 'Clean + Scream', rap: 'Rap' };
const LOOPI = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3l3 3-3 3"/><path d="M4 12v-1a5 5 0 0 1 5-5h11"/><path d="M7 21l-3-3 3-3"/><path d="M20 12v1a5 5 0 0 1-5 5H4"/></svg>';
// Taktnummer zur Zeit; vor Takt 1 (Auftakt, Intro-Rauschen) zählt Takt 1
const barNo = t => Math.max(1, posAt(t + 0.01, tl.g).bar);
function renderRadar() {
  const el = $('#rdIn'), li = caretLi, l = A.flat.find(x => x.li === li), h = A.secs.find(x => x.hl === li);
  const plus = `${sampleFn ? `<button type="button" class="btn sm" data-rx="nx" aria-pressed="${nxOn === true}" aria-label="Vorschläge vom Coach am Cursor ${nxOn === true ? 'ausblenden' : 'einblenden'}">Vorschläge</button>` : ''}<button type="button" class="btn sm" data-rx="ins" aria-expanded="${radarX === 'ins'}">+ Abschnitt</button>`;
  let main = '', word = '', layerBtn = '', loopBtn = '';
  if (li < 0) main = `<p>${A.flat.length ? 'Tipp in eine Zeile: Hier stehen dann Silben, Reim und was die nächste Zeile braucht.' : 'Schreib los. Ein Abschnitt beginnt mit einer Zeile wie [Verse 1]. Scream gleichzeitig zur Zeile: (GROSSBUCHSTABEN IN KLAMMERN) darunter. Nur geschrien: GROSSBUCHSTABEN.'}</p>${plus}`;
  else if (l) {
    const p = partnerOf(l), e = l.kl.end, hits = l.lx.marks.filter(m => m.w), t = l.kind === 'n' ? targetOf(l) : null, aim = t && t.word && t.word !== l.end ? t.word : '';
    word = aim || l.end; const tags = [];
    if (l.ref != null) tags.push([`Vorlage ${l.ref}`, Math.abs(l.syl - l.ref) <= 1 ? 'ok' : 'bad']);
    tags.push(p ? [`reimt auf „${p.end}“`, 'ok'] : l.kind === 'a' ? ['unreiner Reim', ''] : aim ? [`soll auf „${aim}“ reimen`, 'warn'] : ['noch kein Reim', '']);
    if (e) tags.push([`Endvokal ${lang() === 'en' ? `„${e.w}“` : e.v}, ${CL[e.cls]}`, e.cls === 'o' ? 'ok' : e.cls === 'c' ? 'warn' : '']);
    hits.slice(0, 2).forEach(m => tags.push([`${VCAT[m.cat]}: „${m.t}“`, 'bad']));
    const ys = R.secs.find(x => x.sec.lines.includes(l)), v = ys ? voiceOf(l, ys.id, ys.all) : 'clean';
    if (ys && (ys.id === 'mix' || v === 'both')) tags.unshift([VOICE[v], '']);
    if (l.layer.length) tags.push([`Scream: ${l.layer.join(' ')}`, '']);
    const canLayer = ys && v !== 'rap' && v !== 'shout' && (ys.id === 'mix' || /Refrain|Chorus|Bridge/.test(ys.sec.type));
    layerBtn = !canLayer ? '' : l.lli >= 0 ? '<button type="button" class="btn sm" data-rx="unlayer">Scream weg</button>' : !l.layer.length ? '<button type="button" class="btn sm" data-rx="layer" aria-label="Scream gleichzeitig unter diese Zeile legen">+ Scream</button>' : '';
    const adl = l.ad.filter(w => !l.layer.includes(w)); if (adl.length) tags.push([`Ad-libs: ${adl.join(' ')}`, '']);
    const pl = placesOf(tl, l), sg = cur(), beats = pl.length ? Math.round((pl[0].x.b - pl[0].x.a) / tl.g.beat) : (BPB[sg.meter] || 4) * (+sg.bars || 2);
    if (ys && +sg.bpm) { const [lo, hi] = aimOf(aimKind(ys.id, ys.sec.type), beats); tags.splice(l.ref != null ? 1 : 0, 0, [`Ziel ${lo}–${hi} Silben`, l.syl >= lo && l.syl <= hi ? 'ok' : 'warn']); }
    if (pl.length) loopBtn = `<button type="button" class="tg tm" data-rx="loop" title="Diese Zeile in der Demo loopen" aria-label="Zeile in der Demo bei ${pl.map(q => fmt(q.x.a)).join(', ')}, Takt ${barNo(pl[0].x.a)}. Tippen: loopen">${LOOPI}${pl.map(q => fmt(q.x.a)).join(', ')} · T. ${barNo(pl[0].x.a)}</button>`;
    main = `<span class="num${l.off != null ? ' off' : ''}"><b>${l.syl}</b>Silben</span>${loopBtn}${tags.map(([t, c]) => `<span class="tg ${c}">${esc(t)}</span>`).join('')}
      <span class="acts2"><button type="button" class="btn sm" data-rx="rh" aria-expanded="${radarX === 'rh'}">Reime</button><button type="button" class="btn sm" data-rx="var">Varianten</button>${layerBtn}${plus}</span>`;
  } else if (h) {
    const n = h.lines.length, avg = n ? h.lines.reduce((a, x) => a + x.syl, 0) / n : 0;
    const y = R.secs.find(x => x.sec === h), gs = tl ? tl.segs.filter(g => g.occ && g.occ.sec === h) : [], per = +cur().bars || 2;
    const dm = gs.length ? ` In der Demo ${gs.map(g => `${fmt(g.a)}–${fmt(g.b)}`).join(', ')}, ${gs[0].bars} Takte, Platz für etwa ${Math.max(1, Math.round(gs[0].bars / per))} Zeilen à ${per} Takte.` : '';
    main = `<p><b>${esc(h.name)}</b>: ${n ? `${n} Zeilen, Ø ${num(avg)} Silben, Reimschema ${esc(h.scheme)}` : /Strophe|Teil/.test(h.type) ? 'noch leer, die Zeilen kommen darunter' : 'Wiederholung, der Text kommt vom ersten gleichnamigen Abschnitt'}${y ? `. Stil ${STYLES[y.id].name}, ${styleNote(y)}.` : ''}${dm}</p>${gs.length ? `<button type="button" class="tg tm" data-rx="loop" aria-label="Diesen Abschnitt in der Demo loopen">${LOOPI}${fmt(gs[0].a)} · T. ${barNo(gs[0].a)}</button>` : ''}${y ? `<button type="button" class="btn sm y-${y.id}" data-rx="sty" aria-label="Stil von ${esc(h.name)}: ${STYLES[y.id].name}. Tippen wechselt den Stil.">Stil: ${STYLES[y.id].name}</button>` : ''}${plus}`;
  } else {
    const prev = A.flat.find(x => x.li === li - 1), t = prev ? nextTarget(A, prev.i) : null;
    if (t && !t.done) {
      word = t.word;
      main = `<p><b>Nächste Zeile</b>: ${t.syl ? `etwa ${t.syl} Silben` : ''}${t.word ? `${t.syl ? ', ' : ''}Reim auf „${esc(t.word)}“` : ''}${t.from ? ` wie in ${esc(t.from)}` : ''}</p>${t.word ? `<button type="button" class="btn sm" data-rx="rh" aria-expanded="${radarX === 'rh'}">Reime</button>` : ''}${plus}`;
    } else if (t && t.done) main = `<p><b>${esc(t.sec.name)}</b> ist so lang wie ${esc(t.from)}. Zeit für den nächsten Abschnitt.</p>${plus}`;
    else main = `<p>${A.flat.length ? 'Leere Zeile. Hier beginnt ein neuer Abschnitt.' : 'Schreib los. Ein Abschnitt beginnt mit einer Zeile wie [Verse 1]. Scream gleichzeitig zur Zeile: (GROSSBUCHSTABEN IN KLAMMERN) darunter. Nur geschrien: GROSSBUCHSTABEN.'}</p>${plus}`;
  }
  const x = radarX === 'ins' ? `<div class="rx">${sectionNames().map(n => `<button type="button" class="ins" data-ins="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>`
    : radarX === 'rh' ? `<div class="rx">${rhymeChips(word)}${sampleFn && word ? `<button type="button" class="btn sm" data-rx="coachrh">Coach: Reime auf „${esc(word)}“</button>` : ''}</div>` : '';
  rWord = word; el.innerHTML = `<div class="rd">${main}</div>${x}`;
}
// Knöpfe im Radar nehmen der Textarea den Fokus nicht weg: Tastatur bleibt offen
$('#radar').addEventListener('pointerdown', e => { if (e.target.closest('button') && document.activeElement === $('#lyrics')) e.preventDefault(); });
$('#radar').addEventListener('click', e => {
  const r = e.target.closest('[data-rx]'), w = e.target.closest('[data-word]'), ins = e.target.closest('[data-ins]');
  if (w) { insertAtCaret(w.dataset.word); return; }
  if (ins) { insertSection(ins.dataset.ins); radarX = ''; renderRadar(); return; }
  if (!r) return; const k = r.dataset.rx, l = A.flat.find(x => x.li === caretLi);
  if (k === 'ins' || k === 'rh') { radarX = radarX === k ? '' : k; renderRadar(); return; }
  if (k === 'nx') { nxSet(nxOn !== true); return; }
  if (k === 'sty') { const h = A.secs.find(x => x.hl === caretLi); if (h) cycleStyle(h.name); renderRadar(); return; }
  if (k === 'var' && l) { selLine = l.i; renderFlow(); setTab('flow'); requestAnimationFrame(() => document.querySelector(`.ln[data-i="${l.i}"]`)?.scrollIntoView({ block: 'center' })); return; }
  if (k === 'layer' && l) { setLine(l.li + 1, `(${l.text.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().toLocaleUpperCase(lang() === 'de' ? 'de-DE' : 'en-US')})`, l.li); return; }
  if (k === 'unlayer' && l && l.lli >= 0) { setLine(l.lli, null, l.li); return; }
  if (k === 'loop') { const c = caretPlace(); if (!c) return; if (c.x) deck.setLoop(c.x.a, c.x.b, true); else deck.select(c.seg.j); if (!deck.playing()) deck.toggle(); return; }
  if (k === 'coachrh' && rWord) { $('#rhymeWord').value = rWord; setTab('coach'); ask('rhyme'); }
});
// Zeile einfügen (text) oder löschen (null); der Cursor bleibt am Ende der Zeile, an der geschrieben wird
function setLine(at, text, keep) {
  const ta = $('#lyrics'), L = ta.value.split('\n');
  if (text == null) L.splice(at, 1); else L.splice(at, 0, text);
  ta.value = L.join('\n'); const c = L.slice(0, keep + 1).join('\n').length; ta.setSelectionRange(c, c); ta.dispatchEvent(new Event('input')); caretLi = -2; onCaret();
}
function insertAtCaret(text) {
  const ta = $('#lyrics'), a = ta.selectionStart, b = ta.selectionEnd, v = ta.value, pre = v.slice(0, a);
  const ins = (pre && !/[\s(]$/.test(pre) ? ' ' : '') + text; ta.value = pre + ins + v.slice(b); ta.setSelectionRange(a + ins.length, a + ins.length); ta.dispatchEvent(new Event('input'));
}
function insertSection(name) {
  const ta = $('#lyrics'), p = ta.selectionStart ?? ta.value.length, v = ta.value, pre = v.slice(0, p);
  let label = name; if (/^(Strophe|Verse|Part)$/.test(name)) label += ' ' + (A.secs.filter(s => s.type === 'Strophe').length + 1);
  const rest = v.slice(p), nl = rest.startsWith('\n'), ins = (pre && !pre.endsWith('\n\n') ? (pre.endsWith('\n') ? '\n' : '\n\n') : '') + `[${label}]` + (nl ? '' : '\n');
  ta.value = pre + ins + rest; const c = p + ins.length + (nl ? 1 : 0); ta.setSelectionRange(c, c); ta.dispatchEvent(new Event('input')); onCaret();
}

/* ---------- Vorschläge am Cursor: wie der Text an dieser Stelle anfängt oder weitergeht ---------- */
// Handy: im Zeilen-Radar über dem Text. Desktop: rechts neben dem Text über den Werkzeugen.
// Automatisch auf einer leeren Zeile und kurz nach dem Tippen am Ende der letzten Zeile eines Abschnitts, sonst auf Tipp.
// nxOn: true = an, false = aus, null = noch nicht gefragt (der erste Abruf kommt dann aus einem Klick).
let nxOn = null, nxT = 0, nxReq = null, nxLast = 0, nxPause = 0, nxTask = 'w', nxAt = '', nxPid = '';
const nxCache = new Map();
try { const v = localStorage.getItem('textwerk.nx'); nxOn = v === 'on' ? true : v === 'off' ? false : null; } catch (e) { nxOn = null; }
const nxHash = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
function mountNx() { const el = $('#nx'); if (mq.matches) { if (el.previousElementSibling !== $('#dock')) $('#dock').after(el); } else if (el.parentNode !== $('#radar')) $('#radar').append(el); }
function nxSet(on) { nxOn = on; try { localStorage.setItem('textwerk.nx', on ? 'on' : 'off'); } catch (e) { /* egal */ } if (!on && nxReq) nxReq.ctrl.abort(); renderRadar(); renderNx(); if (on) nxSoon(false, true); }
// Die Stelle am Cursor mit Abschnitt und Zeile aus der Analyse
function nxPlace() {
  const ta = $('#lyrics'), sp = writeSpot(ta.value, caretLine(), lang()); if (sp.kind !== 'write' && sp.kind !== 'line') return sp;
  const sec = (sp.hl >= 0 ? A.secs.find(q => q.hl === sp.hl) : A.secs.find(q => q.hl < 0 && q.name === sp.name)) || { name: sp.name, type: 'Strophe', lines: [], hl: -1, fresh: true };
  if (sp.kind === 'line') { const l = A.flat.find(x => x.li === sp.li); if (!l) return { kind: 'none' }; const end = !ta.value.slice(ta.selectionEnd).split('\n')[0].trim(), last = sp.n === sec.lines.length - 1;
    return { ...sp, sec, l, prev: l, auto: end && last && l.words.length >= 3 }; }
  return { ...sp, sec, prev: sp.n > 0 ? sec.lines[sp.n - 1] || null : null, auto: true };
}
// Schlüssel: neue Zeile hinter demselben Text = derselbe Vorschlag, egal ob von der Zeile davor oder aus der leeren Zeile
function nxKey(P, task) {
  const L = $('#lyrics').value.split('\n');
  return task === 'a' ? `${curId}|a|${P.l.li}|${nxHash(L.join('\n'))}` : `${curId}|w|${nxHash(L.slice(0, P.at).join('\n').replace(/\s+$/, ''))}|${P.sec.name}|${P.n + (P.kind === 'line' ? 1 : 0)}`;
}
// Stil des Abschnitts: erkannt, von Hand, aus der Überschrift, aus dem Setting und dem Textplan der Demo
function nxStyle(sec) {
  const y = R.secs.find(x => x.sec === sec); if (y) return y.id; const s = cur(), v = (s.brief || {}).voice || 'layer';
  if (s.styles && STYLES[s.styles[sec.name]]) return s.styles[sec.name];
  if (/\brap\b/i.test(sec.name)) return 'rap'; if (/scream|shout/i.test(sec.name) && !/clean/i.test(sec.name)) return 'shout'; if (/layer|dual|gleichzeitig|clean ?\+/i.test(sec.name)) return 'mix';
  if (/Refrain|Post-Chorus/.test(sec.type)) return v === 'clean' ? 'sung' : v === 'shout' ? 'shout' : 'mix';
  if (sec.type === 'Breakdown') return 'shout';
  const g = tl && tl.segs.find(q => q.occ && q.occ.sec === sec), a = s.audio;
  if (g && a) { const pl = assess(a, { meter: s.meter, bars: s.bars, voice: v, lang: lang() }).plan[g.j]; if (pl && pl.kind) return pl.kind === 'rap' ? 'rap' : pl.kind === 'shout' ? 'shout' : pl.kind === 'chorus' ? 'mix' : 'sung'; }
  return 'sung';
}
// Ziel für die Zeile: Silben aus dem Platz in der Demo, Parallelzeile, Reim
function nxAim(P, task) {
  const s = cur(), sid = nxStyle(P.sec), beats = (BPB[s.meter] || 4) * (+s.bars || 2), syl = +s.bpm ? aimOf(aimKind(sid, P.sec.type), beats) : null;
  if (task === 'a') { const p = partnerOf(P.l); return { sid, syl: [Math.max(1, P.l.syl - 1), P.l.syl + 1], word: p ? p.end : '', ref: P.l.ref }; }
  const t = P.prev ? nextTarget(A, P.prev.i) : null;
  return { sid, syl, word: t && t.word, ref: t && t.from ? t.syl : null, from: t && t.from, avg: t && !t.from ? t.syl : null, done: t && t.done };
}
const NXV = {
  sung: 'clean gesungen: gebunden singbar, eher wenige Silben, auf der letzten betonten Silbe ein offener Vokal (go, night, stay, far), den man halten kann',
  mix: 'Clean + Scream gleichzeitig wie im Modern Metalcore: die Zeile wird clean gesungen, mit offenem Vokal auf dem langen Ton; wo es trägt, läuft ein Scream mit: häng ihn als (GROSSBUCHSTABEN) ans Ende der Zeile, höchstens so viele Silben wie die Zeile, nicht bei jedem Vorschlag',
  shout: 'nur geschrien: kurz, harte Konsonanten auf den Schlägen, zitierbar, die ganze Zeile in GROSSBUCHSTABEN',
  rap: 'gerappt: dicht, Binnenreime oder Mehrsilber, ein Bild oder eine Pointe pro Zeile',
};
function nxPrompt(P, task, avoid) {
  const s = cur(), br = s.brief || {}, a = s.audio, m = nxAim(P, task), L = $('#lyrics').value.split('\n'), en = lang() === 'en', sec = P.sec;
  const M = L.slice(); if (task === 'a') M[P.l.li] = `${M[P.l.li]}   ⟵ DIESE ZEILE`; else if (P.ins || P.kind === 'line') M.splice(P.at, 0, '⟨HIER⟩'); else M[P.at] = '⟨HIER⟩';
  let o = `Du bist Co-Writer in einer Songwriting-App. Der Songwriter schreibt gerade an einer Stelle seines Songs und will 3 Vorschläge, wie der Text dort ${task === 'a' ? 'anders klingen kann' : P.n === 0 ? 'anfängt' : 'weitergeht'}. Schreib in der Sprache des Songs (${en ? 'Englisch' : 'Deutsch'}), in seiner Stimme und seiner Welt: knüpf an Bilder, Wörter, Perspektive und Zeitform an, die schon da sind. Erfinde keine neue Geschichte.\n\nMASSSTAB DER SZENE:\n${SCENE}\nOrientierung für Haltung und Technik: ${REFS}.\n\n${ANTI}\n\n`;
  o += `SONG: „${s.title || 'Ohne Titel'}“${s.mood ? `, Thema: ${s.mood}` : ''}\n`;
  if (br.feel && (br.feel.length || br.feelTxt || br.note || br.persp)) o += `SETTING: Feeling ${[...br.feel, br.feelTxt].filter(Boolean).join(', ') || 'offen'}; Perspektive ${PERSP[br.persp] || 'offen'}; Refrain ${VOICES[br.voice] || 'offen'}${br.note ? `; was der Song machen soll: ${br.note}` : ''}\n`;
  if (+s.bpm) o += `TEMPO: ${s.bpm} BPM, ${s.meter || '4/4'}, ${+s.bars || 2} Takte pro Zeile\n`;
  const g = tl && tl.segs.find(q => q.occ && q.occ.sec === sec);
  if (g && a) { const D = describe(a.mix, a.struct, a.bpm, BPB[s.meter] || 4)[g.j], n = P.n + (P.kind === 'line' && task !== 'a' ? 1 : 0), per = (+s.bars || 2) * tl.g.bar, at = g.a + n * per;
    o += `DEMO AN DIESER STELLE (Instrumental): ${g.name} ${fmt(g.a)}–${fmt(g.b)}, ${g.bars} Takte${D ? `: ${sentence(D)}` : ''}${at < g.b ? `. Die Zeile beginnt etwa bei ${fmt(at)}, Takt ${Math.floor(at / tl.g.bar) + 1}` : ''}\n`; }
  if (br.ai) o += `EINSCHÄTZUNG DER DEMO (Auszug): ${br.ai.replace(/\s+/g, ' ').slice(0, 500)}\n`;
  o += `ABSCHNITT: [${sec.fresh ? (en ? 'Verse 1' : 'Strophe 1') : sec.name}], Stimme: ${NXV[m.sid] || NXV.sung}\n`;
  const ziel = [m.syl ? `${m.syl[0]}–${m.syl[1]} Silben` : '', m.ref ? `die Parallelzeile in ${m.from || 'der Vorlage'} hat ${m.ref} Silben, halte dich daran (±1), damit es auf dieselbe Melodie passt` : m.avg ? `die Zeilen davor haben im Schnitt ${m.avg} Silben` : '', m.word ? `Reim auf „${m.word}“ (gern unrein oder mehrsilbig)` : ''].filter(Boolean);
  if (ziel.length) o += `ZIEL FÜR DIE ZEILE: ${ziel.join('; ')}\n`;
  o += `\nTEXT BISHER (Überschriften in [ ], Zeilen in GROSSBUCHSTABEN = geschrien, (GROSSBUCHSTABEN) unter einer Zeile = Scream gleichzeitig, (klein) = Ad-lib):\n${M.join('\n').replace(/\n{3,}/g, '\n\n').trim() || '⟨HIER⟩'}\n`;
  if ((s.ideas || '').trim()) o += `\nNOTIZEN DES SONGWRITERS (Auszug):\n${s.ideas.trim().slice(0, 600)}\n`;
  if (avoid.length) o += `\nDiese Vorschläge gab es schon, bring andere: ${avoid.map(t => `„${t}“`).join(', ')}\n`;
  const dirs = !A.flat.length ? '1) mitten in einer Szene (Ort, Uhrzeit, Handlung), 2) ein Satz, den jemand wörtlich sagt oder denkt, 3) ein starkes, konkretes Bild aus dem Thema des Songs'
    : '1) führt das letzte Bild oder den Gedanken weiter, 2) ein konkretes Detail aus der Welt des Songs (Ort, Gegenstand, Uhrzeit, wörtlicher Satz), 3) ein Dreh: Kontrast, Perspektivwechsel oder Pointe';
  o += '\nAUFGABE: ' + (task === 'a' ? `Schreib 3 Varianten der markierten Zeile „${P.l.text}“ (${sec.name}, Zeile ${P.n + 1}): gleiche Silbenzahl (±1), ähnliche Betonung${m.word ? `, der Reim auf „${m.word}“ bleibt` : ''}. Richtungen: ${dirs}.`
    : P.n === 0 && !P.prev ? `Schreib 3 mögliche erste Zeilen für diesen Abschnitt an der Stelle ⟨HIER⟩.${/Refrain/.test(sec.type) ? ' Die erste Refrainzeile ist meist die Hook: kurz, zitierbar, mit dem Kernbild des Songs.' : !A.flat.length ? ' Steig mitten in einer Szene ein: ein Ort, eine Uhrzeit, eine Handlung, kein Vorspann.' : ''} Richtungen: ${dirs}.`
    : `Schreib 3 mögliche nächste Zeilen an der Stelle ⟨HIER⟩ (${sec.name}, Zeile ${P.n + (P.kind === 'line' ? 2 : 1)}). Sie schließen inhaltlich und rhythmisch an „${P.prev ? P.prev.text : ''}“ an.${m.done ? ' Der Abschnitt ist schon so lang wie seine Vorlage; wenn er hier enden sollte, darf ein Vorschlag eine Schlusszeile sein.' : ''} Richtungen: ${dirs}.`);
  o += '\n\nFORMAT: Antworte nur mit genau 3 Zeilen, ohne Einleitung, ohne Anführungszeichen, ohne Silbenzahl:\n1) <Liedzeile> || <Richtung in 1–3 Wörtern, deutsch>\n2) <Liedzeile> || <Richtung>\n3) <Liedzeile> || <Richtung>';
  return o;
}
async function nxFetch(P, task, more = false) {
  if (!sampleFn || !P || !P.sec) return; const key = nxKey(P, task), old = nxCache.get(key);
  if (nxReq) nxReq.ctrl.abort();
  const req = { key, task, ctrl: new AbortController(), items: [], busy: true, err: '' }; nxReq = req; nxLast = Date.now(); nxCache.set(key, req); renderNx();
  try {
    const r = await sampleFn(nxPrompt(P, task, more && old ? old.items.map(x => x.t) : []), { signal: req.ctrl.signal, cache: !more, onText: ({ text }) => { const it = nextLines(text); if (it.length !== req.items.length) { req.items = it; if (nxAt === key) renderNx(); } } });
    req.items = nextLines(r.text || ''); if (!req.items.length) req.err = 'Diesmal kam nichts Brauchbares zurück. Tipp auf ↻ für neue Vorschläge.';
  } catch (err) {
    const c = err && err.code;
    if (req.ctrl.signal.aborted) { if (!req.items.length) nxCache.delete(key); }
    else if (c === 'not_granted') { sampleFn = null; nxCache.delete(key); $('#coachOff').hidden = false; renderRadar(); }
    else if (c === 'rate_limited') { nxPause = Date.now() + 60000; req.err = 'Gerade zu viele Anfragen. In einer Minute geht es von selbst weiter, oder tipp dann auf ↻.'; }
    else req.err = 'Das hat nicht geklappt. Tipp auf ↻, um es noch einmal zu versuchen.';
  }
  req.busy = false; delete req.ctrl; if (nxReq === req) nxReq = null;
  while (nxCache.size > 40) nxCache.delete(nxCache.keys().next().value);
  renderNx();
}
// Nach Cursor-Bewegung oder Tippen: Feld neu zeichnen, auf einer leeren Zeile gleich holen, am Zeilenende nach einer Denkpause
function nxSoon(typed, now = false) {
  clearTimeout(nxT);
  nxT = setTimeout(() => {
    renderNx(); const P = nxPlace();
    if (!sampleFn || nxOn !== true || document.hidden || !(mq.matches || tab === 'write') || (!now && document.activeElement !== $('#lyrics'))) return;
    if (!(P.kind === 'write' || (P.kind === 'line' && P.auto))) return;
    const key = nxKey(P, 'w'); if (nxCache.has(key)) return;
    const wait = Math.max(0, nxLast + 2000 - Date.now(), nxPause - Date.now()) + (now ? 0 : P.kind === 'line' ? 1800 : 350);
    nxT = setTimeout(() => { const Q = nxPlace(); if ((Q.kind === 'write' || (Q.kind === 'line' && Q.auto)) && nxKey(Q, 'w') === key) nxFetch(Q, 'w'); }, wait);
  }, typed ? 250 : 120);
}
function nxCard(it, i, aim) {
  const ln = mkLine(it.t, -1, lang()), n = ln.syl, ok = !aim || (n >= aim[0] && n <= aim[1]), bad = lexLine(ln, lang()).marks.filter(m => m.w >= 1).map(m => m.t);
  return `<button type="button" class="nx-c" data-nxu="${i}"><span class="nx-t">${esc(it.t)}</span>${it.ly ? `<span class="nx-ly">(${esc(it.ly)})</span>` : ''}<span class="nx-m"><b class="${ok ? 'ok' : 'warn'}">${n} Silben</b>${it.why ? ` · ${esc(it.why)}` : ''}${bad.length ? ` · <i>abgegriffen: ${esc(bad.slice(0, 2).join(', '))}</i>` : ''}</span></button>`;
}
function renderNx() {
  const el = $('#nx'); if (!el) return; mountNx();
  if (!sampleFn || nxOn === false) { el.hidden = true; nxAt = ''; return; }
  el.hidden = false;
  const x = `<button type="button" class="nx-i" data-nxa="off" aria-label="Vorschläge ausblenden"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  if (nxOn === null) { nxAt = ''; el.innerHTML = `<div class="nx-h"><b>Vorschläge am Cursor</b>${x}</div><p class="nx-p">Der Coach schlägt drei Zeilen vor, wie der Text dort anfängt oder weitergeht, wo du gerade schreibst: passend zu deinem Text, dem Setting und der Demo an dieser Stelle. Ein Tipp setzt die Zeile ein.</p><div class="nx-a"><button type="button" class="btn sm pri" data-nxa="on">Einschalten</button></div>`; return; }
  const P = nxPlace();
  if (P.kind !== 'write' && P.kind !== 'line') { nxAt = ''; el.innerHTML = `<div class="nx-h"><b>Vorschläge</b><span>${P.kind === 'gap' ? 'zwischen zwei Abschnitten' : ''}</span>${x}</div><p class="nx-p">${P.kind === 'gap' ? 'Hier beginnt ein neuer Abschnitt. Erst eine Überschrift einfügen („+ Abschnitt“), dann kommen hier Vorschläge.' : 'Tipp in eine leere Zeile oder ans Ende einer Zeile, dann schlägt der Coach vor, wie es dort weitergeht.'}</p>`; return; }
  const kW = nxKey(P, 'w'), kA = P.kind === 'line' ? nxKey(P, 'a') : '', place = P.kind === 'line' ? P.l.li + '|' + P.sec.name : P.at + '|' + P.sec.name;
  if (nxPid !== place) { nxTask = 'w'; nxPid = place; }
  const task = P.kind === 'line' && nxTask === 'a' && nxCache.has(kA) ? 'a' : 'w', key = task === 'a' ? kA : kW, e = nxCache.get(key), aim = nxAim(P, task);
  nxAt = key;
  const nm = P.sec.fresh ? 'Anfang' : P.sec.name, zl = task === 'a' ? `Zeile ${P.n + 1}, Varianten` : `Zeile ${P.n + (P.kind === 'line' ? 2 : 1)}`;
  const hint = [aim.syl ? `${aim.syl[0]}–${aim.syl[1]} Silben` : '', aim.word ? `Reim auf „${aim.word}“` : ''].filter(Boolean).join(' · ');
  const more = e && !e.busy ? `<button type="button" class="nx-i" data-nxa="more" aria-label="Andere Vorschläge"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg></button>` : e && e.busy ? `<button type="button" class="nx-i" data-nxa="stop" aria-label="Stopp"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5"/></svg></button>` : '';
  let body;
  if (e && e.items.length) body = `<div class="nx-l" role="list">${e.items.map((it, i) => nxCard(it, i, aim.syl)).join('')}${e.busy ? '<span class="nx-c ld" aria-hidden="true"></span>' : ''}</div>`;
  else if (e && e.busy) body = `<div class="nx-l" aria-busy="true"><span class="nx-c ld"></span><span class="nx-c ld"></span><span class="nx-c ld"></span></div><p class="sr" role="status">Der Coach schreibt Vorschläge …</p>`;
  else if (e && e.err) body = `<p class="nx-p">${esc(e.err)}</p>`;
  else if (P.kind === 'write') body = `<div class="nx-a"><button type="button" class="btn sm" data-nxa="get">Vorschläge holen</button></div>`;
  else body = '';
  const acts = P.kind === 'line' ? `<div class="nx-a"><button type="button" class="btn sm" data-nxa="next" aria-pressed="${task === 'w' && !!e}">Wie geht es weiter?</button><button type="button" class="btn sm" data-nxa="alt" aria-pressed="${task === 'a'}">Varianten dieser Zeile</button></div>` : '';
  el.innerHTML = `<div class="nx-h"><b>${esc(nm)}</b><span>${esc(zl)}${hint ? ` · ${esc(hint)}` : ''}</span>${more}${x}</div>${body}${acts}`;
}
// Vorschlag einsetzen: neue Zeile an der Stelle (danach steht der Cursor auf der nächsten leeren Zeile) oder die Zeile ersetzen
function nxUse(i) {
  const P = nxPlace(); if (P.kind !== 'write' && P.kind !== 'line') return;
  const task = P.kind === 'line' && nxAt === nxKey(P, 'a') ? 'a' : 'w', e = nxCache.get(nxKey(P, task)), it = e && e.items[i]; if (!it) return;
  const s = cur(), ta = $('#lyrics'), ly = it.ly ? `(${it.ly})` : null; let L, caret;
  if (task === 'a') {
    const l = P.l; L = ta.value.split('\n'); s.vars = s.vars || {}; const v = (s.vars[l.slot] = s.vars[l.slot] || { alts: [] });
    if (!v.alts.some(x => x.t === l.text)) v.alts.unshift({ t: l.text, at: Date.now(), src: 'vorher' }); v.alts = v.alts.slice(0, MAX_ALTS);
    L[l.li] = it.t; if (ly) { if (l.lli >= 0) L[l.lli] = ly; else L.splice(l.li + 1, 0, ly); } caret = l.li;
  } else { const r = placeLines(ta.value, P, [it.t, ...(ly ? [ly] : [])]); L = r.lines; caret = r.caret; }
  ta.value = L.join('\n'); const c = L.slice(0, caret + 1).join('\n').length; ta.setSelectionRange(c, c); ta.dispatchEvent(new Event('input')); caretLi = -2; onCaret();
  $('#bd').children[caret]?.scrollIntoView({ block: 'nearest' });
}
$('#nx').addEventListener('pointerdown', e => { if (e.target.closest('button') && document.activeElement === $('#lyrics')) e.preventDefault(); });
$('#nx').addEventListener('click', e => {
  const u = e.target.closest('[data-nxu]'); if (u) { nxUse(+u.dataset.nxu); return; }
  const b = e.target.closest('[data-nxa]'); if (!b) return; const k = b.dataset.nxa, P = nxPlace();
  if (k === 'on') { nxSet(true); return; } if (k === 'off') { nxSet(false); toast('Vorschläge aus. Im Zeilen-Radar schaltest du sie wieder ein.'); return; }
  if (k === 'stop') { nxReq && nxReq.ctrl && nxReq.ctrl.abort(); return; }
  if (P.kind !== 'write' && P.kind !== 'line') return;
  if (k === 'alt') { nxTask = 'a'; if (!nxCache.has(nxKey(P, 'a'))) nxFetch(P, 'a'); else renderNx(); return; }
  if (k === 'next' || k === 'get') { nxTask = 'w'; if (!nxCache.has(nxKey(P, 'w'))) nxFetch(P, 'w'); else renderNx(); return; }
  if (k === 'more') nxFetch(P, nxTask === 'a' && P.kind === 'line' ? 'a' : 'w', true);
});

/* ---------- Flow: Rhythmus, Klang, Sinn ---------- */
function renderFlow() {
  const s = cur(), st = A.stats, bpm = +s.bpm, V = A.vibe;
  const dens = bpm ? st.avg / A.beats : 0, dl = !bpm ? 'Tempo fehlt' : dens < 1 ? 'luftig' : dens < 2 ? 'fließend' : dens < 3 ? 'dicht' : 'Rap-Tempo';
  const tiles = mode === 'klang' ? [[st.open + ' %', 'Zeilenenden mit offenem Vokal'], [st.allit, 'Alliterationen'], [st.inrh, 'Binnenreime'], [st.clus, 'Stolperstellen']]
    : mode === 'sinn' ? [[V.score, `KI-Vibe, ${V.level}`], [Math.round(V.con * 100) + ' %', 'Zeilen mit konkretem Detail'], [num(V.abs), 'Abstrakta pro Zeile'], [num(V.emo * 8), 'Gefühlswörter pro 8 Zeilen']]
      : [[st.lines, 'Zeilen'], [num(st.avg), 'Silben pro Zeile Ø'], [st.rhyme + ' %', 'Zeilen mit Reim'], [bpm ? num(dens) : '–', `Silben pro Schlag, ${dl}`]];
  $('#stats').innerHTML = tiles.map(([b, t]) => `<div class="st"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('');
  const W = (w, c = '') => `<div class="wn ${c}"${w.i != null ? ` data-go="${w.i}"` : ''}>${esc(w.t)}${w.q ? `<em>${esc(w.q)}</em>` : ''}</div>`;
  if (mode === 'klang') $('#warn').innerHTML = A.kwarn.map(w => W(w)).join('') + A.kgood.map(w => W(w, 'pos')).join('');
  else if (mode === 'sinn') $('#warn').innerHTML = V.hits.length ? V.hits.slice(0, 14).map(h => W({ i: h.i, t: `${VCAT[h.cat]}: „${h.t}“ (${h.where})`, q: h.q }, h.w >= 2 ? '' : 'y')).join('') : (A.flat.length ? W({ t: 'Keine Floskeln, keine KI-typischen Wörter gefunden.' }, 'pos') : '');
  else {
    const P = st.pers, info = [];
    if (st.words) info.push(`Perspektive: ich ${P.ich}×, du ${P.du}×, wir ${P.wir}×. Wortschatz: ${st.vocab} % verschiedene Wörter.`);
    if (st.dur) info.push(`Bei ${bpm} BPM und ${s.bars} ${+s.bars > 1 ? 'Takten' : 'Takt'} pro Zeile dauert dein Text gesungen etwa ${fmt(st.dur)}.`);
    $('#warn').innerHTML = A.warn.map(w => W(w)).join('') + info.map(t => `<div class="wn inf">${esc(t)}</div>`).join('');
  }
  $('#legend').innerHTML = mode === 'klang'
    ? `<span><i class="sw" style="background:var(--vo)"></i>offener Vokal (${lang() === 'en' ? 'go, night, stay, far' : 'a, o, au, ei'})</span><span><i class="sw" style="background:var(--vm)"></i>mittel (${lang() === 'en' ? 'love, there, turn' : 'e, ä, ö'})</span><span><i class="sw" style="background:var(--vc)"></i>geschlossen (${lang() === 'en' ? 'free, through, it' : 'i, ü, u'})</span><span><b style="color:var(--r4)">fett</b> Alliteration</span><span style="box-shadow:inset 0 -2px 0 var(--r3)">Binnenreim</span><span style="text-decoration:underline wavy var(--rec)">Stolperstelle</span><span>Kreis rechts: Endvokal der Zeile, meist die lange Note</span>`
    : mode === 'sinn' ? '<span class="kw s-ai">rot</span><span>Floskel oder KI-typisches Wort</span><span class="kw s-mild">gelb</span><span>abgegriffen oder Gefühl benannt</span><span class="kw s-con">grün</span><span>konkretes Detail</span><span class="kw s-abs">gepunktet</span><span>abstrakt</span>'
      : '<span>Großer Punkt: betonte Silbe, kleiner: unbetont (geschätzt)</span><span>Gefüllter Buchstabe: Reim, Umriss: unreiner Reim, x: kein Partner</span><span>Rote Silbenzahl: weicht von der gleichen Zeile im ersten gleichnamigen Abschnitt ab</span><span>Text in (Klammern) zählt als Ad-lib</span>';
  if (!A.flat.length) { $('#flow').innerHTML = '<div class="empty">Schreib im Textblatt los. Hier erscheint dann jede Zeile als Silbenmuster.</div>'; return; }
  $('#flow').innerHTML = A.secs.map(sec => {
    const avg = sec.lines.length ? sec.lines.reduce((a, l) => a + l.syl, 0) / sec.lines.length : 0;
    const meta = sec.lines.length ? [`Ø ${num(avg)} Silben`, `Reimschema ${sec.scheme}`, bpm ? `${num(avg / A.beats)} Silben pro Schlag` : ''].filter(Boolean).join(', ') : INSTR.has(sec.type) ? 'instrumental' : 'Wiederholung';
    return `<div class="sec"><div class="shd"><h3>${esc(sec.name)}</h3><span>${esc(meta)}</span></div>${sec.lines.map(lineHTML).join('')}</div>`;
  }).join('');
  if (pr && pr.li >= 0) document.querySelector(`.ln[data-i="${pr.li}"]`)?.classList.add('now');
}
const dots = st => st.map(v => (v ? '<b class="s"></b>' : '<b></b>')).join('');
function klangWord(x, k) {
  let h = esc(x.w); const sv = k.sv;
  if (sv && k.show) h = esc(x.w.slice(0, sv.at)) + `<u class="${sv.cls}">${esc(x.w.slice(sv.at, sv.at + sv.len))}</u>` + esc(x.w.slice(sv.at + sv.len));
  return `<span class="${['w', 'kw', k.allit && 'al', k.inrh && 'ir', k.clus && 'cl'].filter(Boolean).join(' ')}">${h}</span>`;
}
function sinnWord(x, l) {
  const m = l.lx.marks.filter(q => q.at < x.at + x.w.length && q.at + q.len > x.at).sort((a, b) => (PRIO[a.cat] ?? 9) - (PRIO[b.cat] ?? 9))[0];
  return `<span class="w kw ${m ? 's-' + m.cat : x.abs ? 's-abs' : ''}">${esc(x.w)}</span>`;
}
function lineHTML(l) {
  const vc = altsOf(l).length, ad = l.ad.length ? `<span class="w ad">(${esc(l.ad.join(' '))})</span>` : '';
  const ws = l.words.map((x, i) => (mode === 'klang' ? klangWord(x, l.kl.words[i]) : mode === 'sinn' ? sinnWord(x, l) : `<span class="w"><i>${dots(x.st)}</i>${esc(x.w)}</span>`)).join('') + ad;
  const e = l.kl.end, bad = l.lx.marks.some(m => m.w >= 1);
  const right = mode === 'klang' ? (e ? `<span class="vb ${e.cls}" title="Endvokal ${CL[e.cls]}">${esc(e.v)}</span>` : '<span></span>')
    : mode === 'sinn' ? (bad ? '<span class="vb bad" title="Floskel oder abgegriffenes Wort">!</span>' : l.lx.f.con ? `<span class="vb good" title="konkretes Detail">${ICON.ok}</span>` : '<span></span>')
      : `<span class="rh ${l.kind === 'n' ? 'n' : l.kind === 'a' ? 'a' : ''}" style="--c:var(--r${l.g % 6})">${esc(l.letter)}</span>`;
  const tip = l.off != null ? ` title="Vergleichszeile: ${l.off} Silben"` : '';
  let h = `<button type="button" class="ln${l.i === selLine ? ' sel' : ''}" data-i="${l.i}"><span class="lc"><span class="sy${l.off != null ? ' off' : ''}"${tip}>${l.syl}</span>${vc ? `<small>${vc} Var.</small>` : ''}</span><span class="ws">${ws}</span>${right}</button>`;
  if (l.i === selLine) h += selPanel(l);
  return h;
}

/* Varianten einer Zeile: A/B-Vergleich mit Silben, Vorlage, Reim, Endvokal, Stolperstellen, Floskeln */
function partnerOf(l) { if (l.kind !== 'e') return null; const sec = A.secs.find(q => q.lines.includes(l)); return sec.lines.find(x => x !== l && x.letter === l.letter) || null; }
function chips(v, kl, lx, l, isCur) {
  const p = partnerOf(l), out = [], d = v.syl - l.syl, ref = l.ref;
  out.push([`${v.syl} Silben${isCur ? '' : ` (${d > 0 ? '+' : ''}${d})`}`, ref != null ? (Math.abs(v.syl - ref) <= 1 ? 'ok' : 'bad') : '']);
  if (ref != null) out.push([`Vorlage ${ref}`, '']);
  if (p) out.push(v.key === p.key ? [`reimt auf „${p.end}“`, 'ok'] : [`kein Reim auf „${p.end}“`, 'bad']);
  if (kl.end) out.push([`Endvokal ${lang() === 'en' ? `„${kl.end.w}“` : kl.end.v}, ${CL[kl.end.cls]}`, kl.end.cls === 'o' ? 'ok' : kl.end.cls === 'c' ? 'bad' : '']);
  if (kl.clus.length) out.push(['Stolperstelle', 'bad']);
  if (kl.allit.length || kl.inrh.length) out.push([[kl.allit.length && 'Alliteration', kl.inrh.length && 'Binnenreim'].filter(Boolean).join(' + '), 'ok']);
  lx.marks.filter(m => m.w >= 1).slice(0, 2).forEach(m => out.push([`${VCAT[m.cat]}: „${m.t}“`, 'bad']));
  if (lx.f.con && !isCur && !l.lx.f.con) out.push(['konkreter', 'ok']);
  return out.map(([t, c]) => `<span class="${c}">${esc(t)}</span>`).join('');
}
function selPanel(l) {
  const s = cur(), alts = altsOf(l), dense = +s.bpm > 0 && l.syl / A.beats > 2;
  const rows = alts.map((a, i) => {
    const v = mkLine(a.t, -1, lang()), kl = klangLine(v, lang(), null, dense), lx = lexLine(v, lang());
    return `<div class="vr"><span class="tag">${String.fromCharCode(66 + i)}</span><div class="vt">${esc(a.t)}${a.src === 'coach' ? ' <small>Coach</small>' : a.src === 'vorher' ? ' <small>vorherige Fassung</small>' : ''}</div><div class="vm">${chips(v, kl, lx, l, false)}</div><div class="vk"><button class="btn sm" type="button" data-va="use" data-n="${i}">Einsetzen</button><button class="btn sm" type="button" data-va="del" data-n="${i}">Entfernen</button></div></div>`;
  }).join('');
  return `<div class="lact"><button class="btn" type="button" data-la="rewrite">Coach: Varianten</button><button class="btn" type="button" data-la="rhyme">Reime auf „${esc(l.end)}“</button><button class="btn" type="button" data-la="show">Im Text zeigen</button></div>
  <div class="vars"><h4>Varianten <span>A ist die aktuelle Zeile, B, C … sind Alternativen</span></h4>
  <div class="vr cur"><span class="tag">A</span><div class="vt">${esc(l.text)}</div><div class="vm">${chips(l, l.kl, l.lx, l, true)}</div></div>${rows}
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
  s.lyrics = lines.join('\n'); $('#lyrics').value = s.lyrics; touch(); runAnalysis(true);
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
$$('#fmode button').forEach(b => b.addEventListener('click', () => { mode = b.dataset.m; $$('#fmode button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); renderFlow(); try { localStorage.setItem('textwerk.mode', mode); } catch (e) { /* egal */ } }));
function showInText(li) {
  setTab('write'); setW('text'); const ta = $('#lyrics'), ls = ta.value.split('\n'); let o = 0; for (let i = 0; i < li; i++) o += ls[i].length + 1;
  ta.focus({ preventScroll: true }); ta.setSelectionRange(o, o + (ls[li] || '').length); onCaret();
  requestAnimationFrame(() => $('#bd').children[li]?.scrollIntoView({ block: 'center' }));
}

/* ---------- Check: Messlatte und KI-Vibe ---------- */
function lineChips(L) { return L.length ? `<div class="lines">${L.slice(0, 8).map(i => `<button type="button" class="lchip" data-show="${i}">${esc(whereOf(i))}: ${esc(A.flat[i].text.slice(0, 32))}</button>`).join('')}</div>` : ''; }
const SCOPE = { Rap: 'rap', Clean: 'sung', 'Clean + Shout': 'mix', Shout: 'shout' };
function critRow(c) {
  const open = openCrit === c.id, m = c.meter, pc = v => Math.max(0, Math.min(100, ((v - m.min) / (m.max - m.min)) * 100));
  const trk = m ? `<span class="trk" aria-hidden="true"><i class="zone" style="left:${pc(m.lo)}%;width:${pc(m.hi) - pc(m.lo)}%"></i><i class="pt" style="left:${pc(m.v)}%"></i></span>` : '';
  return `<div class="cr ${c.st}"><button type="button" class="cr-h" data-c="${c.id}" aria-expanded="${open}"><span class="mk" title="${ST[c.st]}">${ICON[c.st]}<span class="sr">${ST[c.st]}</span></span><span class="nm">${esc(c.name)}${c.scope ? ` <small class="y-${SCOPE[c.scope]}">${esc(c.scope)}</small>` : ''}</span><span class="vl">${esc(c.val)}</span>${trk}</button>
  ${open ? `<div class="cr-b"><p>${esc(c.why)}</p>${c.tip ? `<p class="tip">${esc(c.tip)}</p>` : ''}${lineChips(c.lines)}</div>` : ''}</div>`;
}
function renderCheck() {
  if (!A.flat.length) { $('#styles').innerHTML = ''; $('#board').innerHTML = '<div class="empty" style="margin-top:16px">Sobald Text da ist, misst Textwerk ihn hier an der Szene.</div>'; $('#vibe').innerHTML = ''; return; }
  $('#styles').innerHTML = R.secs.length ? `<div class="sth"><h3>Stile im Song</h3><span>Tippen wechselt den Stil</span></div><div class="stys">${R.secs.map(x => `<button type="button" class="sty y-${x.id}" data-sty="${esc(x.sec.name)}" aria-label="${esc(x.sec.name)}: ${STYLES[x.id].name}, ${esc(styleNote(x))}. Tippen wechselt den Stil."><b>${esc(x.sec.name)}</b><span>${STYLES[x.id].name}</span><small>${esc(styleNote(x))}</small></button>`).join('')}</div>` : '';
  $('#board').innerHTML = `<div class="score"><div class="big"><b>${R.ok}</b><span>von ${R.total}</span></div><div><h3>Messlatte</h3><p>Jeder Abschnitt zählt nach seinem Stil: Cleans und gemischte Refrains wie im Modern Metalcore und Pop, Shouts wie im Metalcore, Hardcore und Deathcore, Rap-Parts wie im Rap und Trap. Zeilen in GROSSBUCHSTABEN zählen als Shout, (GROSSBUCHSTABEN in Klammern) unter einer Zeile als Scream gleichzeitig. Bildsprache und KI-Vibe gelten überall.</p><p class="refs">Zum Vergleich: ${esc(REFS)}</p></div></div>
  <div class="meters">${R.crit.map(critRow).join('')}</div>`;
  const V = A.vibe, order = ['phr', 'ai', 'pers', 'rhy', 'sim', 'mild', 'emo'], groups = order.map(c => [c, V.hits.filter(h => h.cat === c)]).filter(g => g[1].length);
  const sum = { niedrig: 'Klingt nach dir. Keine Häufung von Floskeln oder KI-typischen Wörtern.', mittel: 'Ein paar Stellen klingen nach Baukasten. Die Fragen unten holen Details heraus, die nur du kennst.', hoch: 'Der Text klingt generisch. Nimm dir die markierten Zeilen einzeln vor: Was hast du wirklich gesehen, gesagt, getan?' }[V.level];
  $('#vibe').innerHTML = `<div class="vibe lv-${V.level}"><div class="vh"><h3>KI-Vibe</h3><b>${V.score}</b><span>${V.level}</span></div>
   <div class="gauge" role="img" aria-label="KI-Vibe ${V.score} von 100"><i style="left:${V.score}%"></i></div><div class="gax"><span>klingt nach dir</span><span>klingt generiert</span></div><p class="vs">${esc(sum)}</p>
   ${groups.map(([c, H]) => `<h4>${esc(VCAT[c])} <span>${H.length}</span></h4><ul class="hits">${H.map((h, k) => `<li><button type="button"${h.i != null ? ` data-show="${h.i}"` : ''}><q>${esc(h.t)}</q><span>${esc(h.where)}</span>${k === 0 || h.q !== H[k - 1].q ? `<em>${esc(h.q)}</em>` : ''}</button></li>`).join('')}</ul>`).join('')}
   ${V.hits.length ? '<button type="button" class="btn pri" data-k="unai">Coach: KI-Vibe raus, in deiner Stimme</button>' : ''}</div>`;
}
$('#p-check').addEventListener('click', e => {
  const y = e.target.closest('[data-sty]'); if (y) { cycleStyle(y.dataset.sty); document.querySelector(`[data-sty="${CSS.escape(y.dataset.sty)}"]`)?.focus(); return; }
  const c = e.target.closest('[data-c]'); if (c) { openCrit = openCrit === c.dataset.c ? null : c.dataset.c; renderCheck(); return; }
  const sh = e.target.closest('[data-show]'); if (sh) { const l = A.flat[+sh.dataset.show]; if (l) showInText(l.li); return; }
  const k = e.target.closest('[data-k]'); if (k) { setTab('coach'); ask(k.dataset.k); }
});

/* ---------- Versionen ---------- */
function autoVersion(s, old) {
  const v = (s.versions = s.versions || []);
  if (!old || !old.trim() || (v[0] && v[0].lyrics === old) || (v[0] && Date.now() - v[0].at < AUTO_VERSION_MS)) return;
  v.unshift({ at: Date.now(), label: 'Automatisch gesichert', lyrics: old }); s.versions = v.slice(0, MAX_VERSIONS);
}
function renderVersions() {
  const s = cur(), V = s.versions || [], now = s.lyrics || '';
  $('#verTab').textContent = `Versionen${V.length ? ` (${V.length})` : ''}`;
  if ($('#wVers').hidden) return;
  $('#verList').innerHTML = V.length ? V.map((v, i) => {
    const d = lineDiff(v.lyrics, now), plus = d.filter(x => x[0] === '+').length, minus = d.filter(x => x[0] === '-').length;
    const lines = v.lyrics.split('\n').filter(x => x.trim() && !/^\[.*\]$/.test(x.trim())).length;
    return `<div class="ver"><header><b>${esc(v.label)}</b><span>${when(v.at)}, ${lines} Zeilen, ${plus || minus ? `seitdem ${plus} neu, ${minus} weg` : 'gleich wie jetzt'}</span></header>
    <div class="acts2"><button class="btn sm" type="button" data-vx="cmp" data-n="${i}">${verCmp === i ? 'Vergleich schließen' : 'Mit jetzt vergleichen'}</button><button class="btn sm" type="button" data-vx="restore" data-n="${i}">Wiederherstellen</button><button class="btn sm" type="button" data-vx="del" data-n="${i}">${verDel === i ? 'Wirklich löschen?' : 'Löschen'}</button></div>
    ${verCmp === i ? `<div class="diff">${d.map(([t, z]) => `<div class="${t === '-' ? 'm' : t === '+' ? 'p' : ''}">${esc(z) || '&nbsp;'}</div>`).join('')}</div><p class="hint">Durchgestrichen: nur in dieser Version. Blau: neu im aktuellen Text.</p>` : ''}</div>`;
  }).join('') : '<p class="hint">Noch keine Versionen. Sichere den aktuellen Stand, bevor du größere Umbauten machst.</p>';
}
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
    s.lyrics = v.lyrics; $('#lyrics').value = s.lyrics; verCmp = -1; touch(); setW('text'); runAnalysis(true); status('Version wiederhergestellt'); return;
  }
  renderVersions();
});
function setW(w) {
  $$('.wseg button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.w === w)));
  $('#wText').hidden = w !== 'text'; $('#wIdeas').hidden = w !== 'ideas'; $('#wVers').hidden = w !== 'vers';
  if (w === 'vers') renderVersions(); if (w === 'text') renderEditor();
}
$('.wseg').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) setW(b.dataset.w); });

/* ---------- Mitlesen mit Klick ---------- */
const PLAY = `${ICON.play}Mitlesen mit Klick`;
function stopPr() { if (!pr) return; clearInterval(pr.iv); try { pr.ctx && pr.ctx.close(); } catch (e) { /* egal */ } $$('.ln.now').forEach(x => { x.classList.remove('now'); x.style.removeProperty('--p'); }); pr = null; $('#play').innerHTML = PLAY; }
$('#play').addEventListener('click', () => {
  if (pr) { stopPr(); return; } const s = cur(), bpm = +s.bpm;
  if (!bpm) { $('#prMsg').textContent = 'Trag zuerst ein Tempo ein, oben bei den Song-Angaben, oder tippe es dort mit „Tap“.'; return; }
  if (!A.flat.length) { $('#prMsg').textContent = 'Noch kein Text zum Mitlesen.'; return; }
  const AC = window.AudioContext || window.webkitAudioContext; let ctx = null; try { ctx = new AC(); ctx.resume(); } catch (e) { ctx = null; }
  const bpb = BPB[s.meter] || 4, spb = 60 / bpm, per = bpb * (+s.bars || 2), now = () => (ctx ? ctx.currentTime : performance.now() / 1000), t0 = now() + 0.15;
  pr = { ctx, t0, sched: t0, n: 0, li: -1, iv: 0 }; $('#play').innerHTML = `${ICON.stop}Stopp`;
  pr.iv = setInterval(() => {
    const t = now();
    if (ctx) while (pr.sched < t + 0.15) {
      if ($('#clickOn').checked) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = pr.n % bpb === 0 ? 1650 : 1050; g.gain.setValueAtTime(0.0001, pr.sched); g.gain.exponentialRampToValueAtTime(0.45, pr.sched + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, pr.sched + 0.06); o.connect(g).connect(ctx.destination); o.start(pr.sched); o.stop(pr.sched + 0.07); }
      pr.n++; pr.sched += spb;
    }
    const bf = (t - t0) / spb - bpb; if (bf < 0) { $('#prMsg').textContent = 'Einzählen: ' + (Math.floor(bf + bpb) + 1); return; }
    const li = Math.floor(bf / per);
    if (li >= A.flat.length) { stopPr(); $('#prMsg').textContent = 'Durch. Wo hast du gestolpert? Tipp die Zeile an und sammle Varianten.'; return; }
    if (li !== pr.li) {
      $$('.ln.now').forEach(x => { x.classList.remove('now'); x.style.removeProperty('--p'); }); pr.li = li;
      const el = document.querySelector(`.ln[data-i="${li}"]`); if (el) { el.classList.add('now'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      $('#prMsg').textContent = `Zeile ${li + 1} von ${A.flat.length}: ${A.flat[li].syl} Silben auf ${per} Schläge`;
    }
    document.querySelector('.ln.now')?.style.setProperty('--p', ((bf % per) / per).toFixed(3));
  }, 25);
});

/* ---------- Demo: laden, analysieren, Form, Setting ---------- */
// Die Datei selbst bleibt auf dem Gerät (IndexedDB, wenn erlaubt). Im Song liegt nur die Analyse samt grober Wellenform.
const bufKey = s => (s && s.audio ? `${s.id}|${s.audio.file}|${s.audio.size || ''}` : '');
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3200); }
const IDB = (() => { let p = null; return () => p || (p = new Promise((res, rej) => { try { const r = indexedDB.open('textwerk', 1); r.onupgradeneeded = () => r.result.createObjectStore('demos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } })); })();
// extra: Spektrogramm der Analyse (zu groß fürs Konto, gehört zur Datei)
async function idbPut(id, f, extra = {}) {
  try {
    const db = await IDB(); await new Promise((res, rej) => { const t = db.transaction('demos', 'readwrite'); t.objectStore('demos').put({ name: f.name, size: f.size, blob: f, ...extra }, id); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    // höchstens vier Demos auf dem Gerät, die ältesten fliegen raus
    let L = []; try { L = JSON.parse(localStorage.getItem('textwerk.demos') || '[]'); } catch (e) { L = []; }
    L = [id, ...L.filter(x => x !== id)]; const out = L.slice(4); L = L.slice(0, 4); try { localStorage.setItem('textwerk.demos', JSON.stringify(L)); } catch (e) { /* egal */ }
    if (out.length) { const t = db.transaction('demos', 'readwrite'); out.forEach(k => t.objectStore('demos').delete(k)); }
    return true;
  } catch (e) { return false; }
}
async function idbGet(id) { try { const db = await IDB(); return await new Promise((res, rej) => { const r = db.transaction('demos').objectStore('demos').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); }); } catch (e) { return null; } }
async function decode(ab) { const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext; const c = new AC(1, 2, 44100); return await new Promise((res, rej) => { const p = c.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }); }
// Seitensignal (L−R)/2 für die Stereobreite; mono: null
function sideOf(ab) { if (ab.numberOfChannels < 2) return null; const L = ab.getChannelData(0), R = ab.getChannelData(1), n = ab.length, y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = 0.5 * (L[i] - R[i]); return y; }
function mono(ab) { const n = ab.length, x = new Float32Array(n); for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / ab.numberOfChannels; } return x; }
function inWorker(x, sr, bpb, onStep, side = null, bpm = 0) {
  return new Promise((res, rej) => {
    let w; try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch (e) { rej(e); return; }
    const end = () => { clearTimeout(to); w.terminate(); }, to = setTimeout(() => { end(); rej(new Error('Zeitüberschreitung')); }, 240000);
    w.onmessage = e => { const d = e.data; if (d.step) { onStep(d.step); return; } end(); if (d.done) res(d.done); else rej(new Error(d.error)); };
    w.onerror = e => { end(); rej(e); };
    w.postMessage({ x, sr, bpb, side, bpm }, side ? [x.buffer, side.buffer] : [x.buffer]);
  });
}
const PSTEPS = [['read', 'Datei lesen'], ['tempo', 'Tempo'], ['key', 'Tonart'], ['energy', 'Energie'], ['drums', 'Schlagzeug'], ['layers', 'Instrumente'], ['chords', 'Akkorde'], ['form', 'Form'], ['wave', 'Wellenform']];
// Analyse im Worker, sonst im Haupt-Thread. bpm: festes Tempo (½ oder ×2 von Hand)
async function runMix(ab, bpb, bpm = 0) {
  try { return await inWorker(mono(ab), ab.sampleRate, bpb, prog, sideOf(ab), bpm); }
  catch (e) { prog('tempo'); await new Promise(z => setTimeout(z, 40)); try { return analyzeAll(mono(ab), ab.sampleRate, bpb, () => {}, sideOf(ab), bpm); } catch (err) { return null; } }
}
function keepSpec(s, v, hz) { specMem = v ? { id: s.id, v, hz } : null; }
const specOf = s => (specMem && specMem.id === s.id ? specMem : null);
async function idbSpec(id, v, hz) { try { const rec = await idbGet(id); if (!rec) return; const db = await IDB(); const t = db.transaction('demos', 'readwrite'); t.objectStore('demos').put({ ...rec, spec: v, specHz: hz }, id); } catch (e) { /* egal */ } }
function prog(cur2) {
  const i = PSTEPS.findIndex(p => p[0] === cur2); $('#prog').hidden = i < 0; if (i < 0) return;
  $('#pbar').style.width = `${Math.round(((i + 0.5) / PSTEPS.length) * 100)}%`;
  $('#psteps').innerHTML = PSTEPS.map(([k, t], j) => `<li class="${j < i ? 'ok' : j === i ? 'now' : ''}">${t}</li>`).join('');
}
function setBuf(ab, s, detail) { buf = ab; bufFor = bufKey(s); deck.setBuffer(ab, detail || peaksOf(mono(ab), Math.min(48000, Math.ceil(ab.duration * 60)))); }
// Datei verwenden: gleiche Demo (Länge, Name oder Größe) wird nur verbunden, eine neue analysiert.
// Neue Fassung mit gleicher Länge (neuer Bounce): Form, Loops und eingeklopfte Zeilen bleiben.
async function useFile(f, force = false) {
  const s = cur(); if (!f) return; $('#aMsg').textContent = ''; prog('read'); deck.pause();
  let ab; try { ab = await decode(await f.arrayBuffer()); } catch (e) { prog(''); $('#aMsg').textContent = 'Diese Datei konnte nicht gelesen werden. WAV, AIFF und MP3 gehen.'; return; }
  if (cur() !== s) { prog(''); return; }
  const old = s.audio, sameLen = old && Math.abs(ab.duration - old.dur) < 1;
  if (sameLen && !force && old.peaks && old.mix && (f.name === old.file || f.size === old.size)) { old.file = f.name; old.size = f.size; setBuf(ab, s); const sp = specOf(s); idbPut(s.id, f, sp ? { spec: sp.v, specHz: sp.hz } : {}); prog(''); touch(); toast(`„${f.name}“ verbunden.`); renderDemo(); return; }
  const r = await runMix(ab, BPB[s.meter] || 4);
  prog(''); if (!r) { $('#aMsg').textContent = 'Die Analyse hat nicht geklappt. Versuch es noch einmal oder mit einer anderen Datei.'; return; }
  if (cur() !== s) return;
  const { detail, spec, specHz, ...rest } = r, keep = sameLen && old.struct;
  s.audio = { file: f.name, size: f.size, ...rest, ...(keep ? { struct: old.struct } : {}), at: Date.now() };
  if (!keep) { s.sync = {}; s.loops = []; }
  if (r.bpm) s.bpm = String(r.bpm); if (r.keyName) s.key = r.keyName; if (!s.title) s.title = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  setBuf(ab, s, detail); keepSpec(s, spec, specHz); idbPut(s.id, f, { spec, specHz });
  ['title', 'bpm', 'key'].forEach(k => { $('#' + k).value = s[k] ?? ''; });
  touch(); renderHead(); runAnalysis(true); renderDemo();
  toast(keep ? 'Neue Fassung, gleiche Länge: Form, Loops und Zeilenzeiten bleiben.' : `${r.bpm} BPM, ${r.keyName}. Form und Instrumente erkannt.`);
  requestAnimationFrame(() => $('#aRes').scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
// Gespeicherte Demo dieses Songs vom Gerät holen
async function attachDemo() {
  const s = cur(), k = bufKey(s);
  if (!s.audio) { buf = null; bufFor = ''; deck.setBuffer(null); return; }
  if (buf && bufFor === k) return; buf = null; bufFor = ''; deck.setBuffer(null);
  const rec = await idbGet(s.id); if (!rec || cur() !== s || (s.audio.size && rec.size !== s.audio.size)) return;
  if (rec.spec) keepSpec(s, rec.spec, rec.specHz);
  try { const ab = await decode(await rec.blob.arrayBuffer()); if (cur() === s) { setBuf(ab, s); if (tab === 'demo' && step === 'demo') renderDemo(); } } catch (e) { /* dann von Hand verbinden */ }
}
$('#file').addEventListener('change', e => { useFile(e.target.files[0]); e.target.value = ''; });
$('#dkFile').addEventListener('change', e => { useFile(e.target.files[0]); e.target.value = ''; });
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) useFile(f); });

// Zeitplan neu: nach jeder Text- oder Form-Änderung
function refreshTL() {
  const s = cur(); tl = s.audio ? timeline(s.audio, A, { meter: s.meter, bars: s.bars, sync: s.sync, lang: lang() }) : null;
  const show = !!(s.audio && s.audio.dur); $('#dkTop').hidden = $('#dkBody').hidden = !show; document.body.classList.toggle('hasdeck', show);
  if (show) { $('#dkTop').style.setProperty('--bpm', s.audio.bpm || 120); deck.setData({ dur: s.audio.dur, peaks: s.audio.peaks || [], tl, loops: s.loops || [], caret: caretPlace() }); }
  $('#dkLinkT').textContent = s.audio ? `„${s.audio.file}“ ist analysiert, aber nicht auf diesem Gerät geladen. Zum Anhören einmal auswählen.` : '';
}
const deck = createDeck($('#dkTop'), $('#dkBody'), {
  onNeedFile: () => { const l = $('#dkLink'); l.hidden = false; l.classList.remove('flash'); void l.offsetWidth; l.classList.add('flash'); },
  onLine: at => paintPlay(at),
  onPill: l => goLine(l),
  onSync: (key, k, t) => { const s = cur(); s.sync = { ...(s.sync || {}), [`${key}#${k}`]: t }; touch(); refreshTL(); renderEditor(); },
  onLoops: L => { cur().loops = L; touch(); },
  onSelect: j => { const g = tl && tl.segs[j]; if (!g || !g.occ || (!mq.matches && tab !== 'write')) return; const el = $('#bd').children[g.occ.sec.hl]; if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); },
  onToast: toast,
  onTime: t => { const p = $('#feP'), a = cur().audio; if (p && a && a.dur) p.style.left = `${((100 * t) / a.dur).toFixed(3)}%`; },
});
function mountDeck() { const home = !mq.matches && tab === 'demo' ? $('#dkDemo') : $('#dkHome'); if ($('#dkTop').parentNode !== home) { home.append($('#dkTop'), $('#dkBody')); deck.redraw(); } }
new ResizeObserver(() => { const h = $('#dkTop').hidden ? 0 : $('#dkTop').offsetHeight; document.documentElement.style.setProperty('--dkh', h + 'px'); }).observe($('#dkTop'));
// Während die Demo läuft: aktuelle Zeile im Textblatt
function paintPlay(at) {
  const was = playAt; playAt = at;
  $$('#bd .bl.pl,#bd .bl.plh').forEach(x => x.classList.remove('pl', 'plh'));
  if (!at || !at.seg) return; const B = $('#bd').children;
  if (at.seg.occ && at.seg.occ.sec.hl >= 0) B[at.seg.occ.sec.hl]?.classList.add('plh');
  const el = at.line && B[at.line.l.li]; if (!el) return; el.classList.add('pl');
  if (was && was.line === at.line) return;
  const writing = document.activeElement === $('#lyrics'), seen = mq.matches || tab === 'write';
  if (!writing && seen) { const r = el.getBoundingClientRect(), top = 56 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dkh')) || 0) + 90; if (r.top < top || r.bottom > innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
// Eine Zeile im Textblatt ansteuern
function goLine(l) {
  setTab('write'); const ta = $('#lyrics'), L = ta.value.split('\n'), c = L.slice(0, l.li).join('\n').length + (l.li ? 1 : 0) + L[l.li].length;
  if (mq.matches || document.activeElement === ta) ta.focus({ preventScroll: true }); ta.setSelectionRange(c, c); onCaret(); $('#bd').children[l.li]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
// Cursor im Text → Markierung in der Timeline
function caretPlace() {
  if (!tl) return null; const l = A.flat.find(x => x.li === caretLi); if (l) { const p = placesOf(tl, l); const near = p.find(q => deck.pos() >= q.seg.a && deck.pos() < q.seg.b) || p[0]; return near ? { seg: near.seg, l, x: near.x } : null; }
  let h = null; for (const s of A.secs) if (s.hl >= 0 && s.hl <= caretLi) h = s; if (!h) return null;
  const seg = tl.segs.find(g => g.occ && g.occ.sec === h); return seg ? { seg, l: null } : null;
}
document.addEventListener('keydown', e => {
  if (sheet || !$('#dkTop') || $('#dkTop').hidden || e.target.closest('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); deck.toggle(); }
  else if (e.key === 'l' || e.key === 'L') { e.preventDefault(); $('#dkLoop').click(); }
});

/* Schritt 1: Demo und Form */
const LBL = l => showLabel(l, lang());
function renderDemo() {
  const s = cur(), a = s.audio, br = s.brief || {};
  $$('#steps [data-step]').forEach(b => { const k = b.dataset.step, done = k === 'demo' ? !!a : k === 'set' ? !!br.done : false; b.classList.toggle('done', done); b.setAttribute('aria-current', k === step ? 'step' : 'false'); });
  $('#stDemo').hidden = step !== 'demo'; $('#stSet').hidden = step !== 'set';
  $('#dropT').textContent = a ? 'Neue Fassung laden' : 'Bounce aus Logic laden';
  $('#drop').classList.toggle('small', !!a); $('#skipDemo').hidden = !!a;
  if (step === 'set') { renderSet(); return; }
  if (!a) { $('#aRes').innerHTML = ''; return; }
  const T = gridOf(a.bpm, 0, s.meter), names = segNames(a.struct || [], lang()), occ = occurrences(A), map = a.struct ? mapSegs(a.struct, occ) : [];
  const D = describe(a.mix, a.struct, a.bpm, T.bpb);
  const tm = bpm => (bpm < 90 ? 'langsam' : bpm < 125 ? 'mittel' : 'schnell'), half = a.bpm >= 130 ? `, Half-Time ${num(a.bpm / 2, a.bpm % 2 ? 2 : 0)}` : '';
  $('#aRes').innerHTML = `<div class="kv">
    <div class="st"><b>${esc(a.bpm)}</b><span>BPM, ${tm(a.bpm)}${half}</span><div class="half"><button type="button" data-tm="0.5" aria-label="Halbes Tempo">½</button><button type="button" data-tm="2" aria-label="Doppeltes Tempo">×2</button></div></div>
    <div class="st"><b>${esc(a.keyName)}</b><span>Tonart, Sicherheit ${esc(a.conf)}${a.conf !== 'hoch' ? `, evtl. ${esc(a.alt)}` : ''}</span></div>
    ${a.tune ? `<div class="st"><b>${esc(a.tune.note)}</b><span>tiefster Riff-Ton${a.tune.tune ? `, ${esc(a.tune.tune)}` : ''}</span></div>` : ''}
    <div class="st"><b>${fmt(a.dur)}</b><span>${esc(s.meter || '4/4')}, Takt 1 am Anfang, Dynamik ${esc(a.range)} dB</span></div></div>
    ${arrHTML(s, a, D, names, T)}
    ${buf ? '' : '<p class="hint">Zum Anhören die Datei einmal auswählen, oben im Deck oder hier mit „Neue Fassung laden“. Gleiche Länge und gleicher Name verbinden nur, ohne neu zu analysieren.</p>'}
    ${a.struct && a.struct.length ? `<section class="fe" aria-label="Form bearbeiten"><div class="formh"><h3>Form</h3><button type="button" class="btn sm" id="feUndo"${undoOf(s).length ? '' : ' disabled'}>Rückgängig</button></div>
      <p class="hint">Automatisch erkannt. Zieh die Grenzen im Streifen oder tipp einen Abschnitt an und schieb ihn mit ‹ ›: früher, später, kürzer, länger. Alles rastet auf Takte.</p>
      <div id="feBox">${formHTML(s, a, D, names, T, occ, map)}</div></section>` : '<p class="hint">Keine Form erkannt: Die Aufnahme braucht ein klares Tempo und mindestens 8 Takte.</p>'}
    <div class="row cta"><button class="btn pri" type="button" id="toSet">Weiter: Einschätzung und Setting</button><button class="btn" type="button" id="reAn"${buf ? '' : ' disabled'}>Neu analysieren</button></div>`;
  paintSpec();
}
/* Form bearbeiten: Streifen mit Grenzen zum Ziehen, gewählter Abschnitt mit ‹ › pro Takt, Liste aller Abschnitte */
let formSel = 0, formUndo = { id: '', st: [] };
const undoOf = s => (formUndo.id === s.id ? formUndo.st : (formUndo = { id: s.id, st: [] }).st);
const PLAYI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
// Wellenform als Fläche (Werte 0–100), Mitte bei 20
function wavePath(pk) { const n = pk.length; let d = 'M0 20'; for (let i = 0; i < n; i++) d += `L${i} ${(20 - Math.max(0.6, pk[i] / 5.2)).toFixed(1)}`; for (let i = n - 1; i >= 0; i--) d += `L${i} ${(20 + Math.max(0.6, pk[i] / 5.2)).toFixed(1)}`; return d + 'Z'; }
// Passt der Text in den Abschnitt? (Zeilen × Takte pro Zeile gegen die Takte der Demo)
function fitOf(s, g, o, T) {
  const bars = barsIn(g.a, g.b, T), n = o ? o.lines.length : 0, per = +s.bars || 2;
  return !o ? (/Intro|Outro|Solo/.test(g.label) ? 'instrumental' : 'noch kein Text') : !n ? `Text: ${o.sec.name}, noch leer` : Math.abs(n * per - bars) <= 1 ? `${n} Zeilen × ${per} Takte, passt` : n * per < bars ? `${n} Zeilen, ${bars - n * per} Takte frei` : `${n} Zeilen, ${n * per - bars} Takte zu viel`;
}
const barNoT = (t, T) => Math.round((t - T.t0) / T.bar) + 1;
function formHTML(s, a, D, names, T, occ, map) {
  const S = a.struct, n = S.length, j = (formSel = Math.min(Math.max(0, formSel), n - 1)), g = S[j], dur = a.dur, pc = t => `${((100 * t) / dur).toFixed(3)}%`;
  const nb = Math.round(dur / T.bar), every = [1, 2, 4, 8, 16, 32, 64].find(e => nb / e <= 14) || 64, pk = a.peaks || [];
  const b0 = barNoT(g.a, T), b1 = Math.max(b0, barNoT(g.b, T) - 1), bars = barsIn(g.a, g.b, T), o = map[j] >= 0 ? occ[map[j]] : null, first = j === 0, last = j === n - 1;
  const strip = `<div class="fe-st" id="feSt">
      ${S.map((x, i) => `<button type="button" class="fe-b" data-fsel="${i}" style="left:${pc(x.a)};width:${pc(x.b - x.a)};--c:${segColor(x.label)}" aria-pressed="${i === j}" aria-label="${esc(names[i])}, Takt ${barNoT(x.a, T)} bis ${Math.max(barNoT(x.a, T), barNoT(x.b, T) - 1)}, auswählen"><b>${esc(names[i])}</b><span>${barsIn(x.a, x.b, T)}</span></button>`).join('')}
      ${pk.length ? `<svg class="fe-wv" viewBox="0 0 ${pk.length} 40" preserveAspectRatio="none" aria-hidden="true"><path d="${wavePath(pk)}"/></svg>` : ''}
      ${S.slice(1).map((x, i) => `<i class="fe-e${i + 1 === j || i + 1 === j + 1 ? ' on' : ''}" data-k="${i + 1}" style="left:${pc(x.a)}"></i>`).join('')}
      <i class="fe-p" id="feP" style="left:${pc(Math.min(dur, deck.pos()))}"></i></div>
    <div class="fe-ru" aria-hidden="true">${Array.from({ length: Math.floor((nb - 1) / every) + 1 }, (_, i) => i * every).map(b => `<span style="left:${pc(T.t0 + b * T.bar)}">${b + 1}</span>`).join('')}</div>
    <p class="fe-tip" id="feTip" aria-live="polite"></p>`;
  const arrow = (fn, d, dis, lbl, txt) => `<button type="button" class="fe-n" data-fn="${fn}" data-d="${d}"${dis ? ' disabled' : ''} aria-label="${lbl}">${txt}</button>`;
  const ins = `<div class="fe-in" style="--c:${segColor(g.label)}">
      <div class="fe-ih"><button type="button" class="fp" data-fp="${j}" aria-label="${esc(names[j])} loopen und abspielen">${PLAYI}</button>
        <div><b>${esc(names[j])}</b><span>${fmt(g.a)}–${fmt(g.b)} · Takt ${b0}–${b1} · ${bars} ${bars === 1 ? 'Takt' : 'Takte'}</span></div>
        <span class="fe-nav"><button type="button" class="fe-n" data-fnav="-1"${first ? ' disabled' : ''} aria-label="Vorheriger Abschnitt">‹</button><button type="button" class="fe-n" data-fnav="1"${last ? ' disabled' : ''} aria-label="Nächster Abschnitt">›</button></span></div>
      <div class="fe-g">
        <span class="fe-l">Anfang</span>${arrow('a', -1, first, 'Anfang einen Takt früher', '‹')}<b class="fe-v">${first ? 'Anfang' : `T. ${b0}`}</b>${arrow('a', 1, first, 'Anfang einen Takt später', '›')}
        <span class="fe-l">Ende</span>${arrow('b', -1, last, 'Ende einen Takt früher', '‹')}<b class="fe-v">${last ? 'Schluss' : `T. ${b1}`}</b>${arrow('b', 1, last, 'Ende einen Takt später', '›')}
        <span class="fe-l">Verschieben</span>${arrow('move', -1, first || last, 'Ganzen Abschnitt einen Takt früher', '‹')}<b class="fe-v">1 Takt</b>${arrow('move', 1, first || last, 'Ganzen Abschnitt einen Takt später', '›')}
      </div>
      <div class="fe-sl"><label>Art<select class="f" data-fl="${j}">${LABELS.map(L => `<option value="${L}"${L === g.label ? ' selected' : ''}>${esc(LBL(L))}</option>`).join('')}</select></label>
        <label>Text<select class="f" data-ft="${j}"><option value="">automatisch${!g.txt && o ? ` (${esc(o.sec.name)})` : ''}</option><option value="-"${g.txt === '-' ? ' selected' : ''}>ohne Text</option>${occ.map(q => `<option value="${esc(q.key)}"${g.txt === q.key ? ' selected' : ''}>${esc(q.sec.name)}${q.key.endsWith('@1') ? '' : ` (${q.key.split('@')[1]}.)`}</option>`).join('')}</select></label></div>
      <div class="fe-x"><button type="button" class="btn sm" data-fx="split"${bars < 2 ? ' disabled' : ''}>Teilen</button>${first ? '' : '<button type="button" class="btn sm" data-fx="prev">Mit vorherigem verbinden</button>'}${last ? '' : '<button type="button" class="btn sm" data-fx="next">Mit nächstem verbinden</button>'}</div>
      <p class="fe-f">${esc(fitOf(s, g, o, T))}${D[j] ? ` · ${esc(sentence(D[j]))}` : ''}</p></div>`;
  const list = `<ol class="form">${S.map((x, i) => { const oi = map[i] >= 0 ? occ[map[i]] : null; return `<li class="fr${i === j ? ' on' : ''}" style="--c:${segColor(x.label)}"><button type="button" class="fp" data-fp="${i}" aria-label="${esc(names[i])} loopen und abspielen">${PLAYI}</button>
      <button type="button" class="fm" data-fsel="${i}" aria-pressed="${i === j}"><b>${esc(names[i])}</b><span>${fmt(x.a)}–${fmt(x.b)} · ${barsIn(x.a, x.b, T)} Takte · ${esc(fitOf(s, x, oi, T))}</span>${D[i] ? `<span class="fmx">${esc(sentence(D[i]))}</span>` : ''}</button></li>`; }).join('')}</ol>`;
  return strip + ins + list;
}
function renderForm() {
  const s = cur(), a = s.audio, box = $('#feBox'); if (!box || !a || !a.struct) return;
  const T = gridOf(a.bpm, 0, s.meter), occ = occurrences(A), map = mapSegs(a.struct, occ);
  box.innerHTML = formHTML(s, a, describe(a.mix, a.struct, a.bpm, T.bpb), segNames(a.struct, lang()), T, occ, map);
}
// Neue Form übernehmen: alte Fassung für „Rückgängig“ merken
function commitStruct(R, msg) {
  const s = cur(), a = s.audio, st = undoOf(s); st.push(JSON.stringify(a.struct)); if (st.length > 30) st.shift();
  a.struct = R; touch(); refreshTL(); renderEditor(); renderDemo(); if (msg) toast(msg);
}
// Grenze ziehen: Griff in der Nähe des Fingers (22 px), sonst wählt der Tipp den Abschnitt
function feDown(e, st) {
  const s = cur(), a = s.audio; if (!a || !a.struct || e.button > 0) return;
  const rc = st.getBoundingClientRect(), T = gridOf(a.bpm, 0, s.meter), tAt = x => Math.max(0, Math.min(a.dur, ((x - rc.left) / rc.width) * a.dur));
  const k = edgeNear(a.struct, tAt(e.clientX), (22 / rc.width) * a.dur); if (k < 1) return;
  e.preventDefault(); try { st.setPointerCapture(e.pointerId); } catch (err) { /* egal */ }
  const base = a.struct, names = segNames(base, lang()), x0 = e.clientX, edge = st.querySelector(`.fe-e[data-k="${k}"]`), B = st.querySelectorAll('.fe-b'); let R = null, moved = false;
  edge?.classList.add('drag');
  const pc = t => `${((100 * t) / a.dur).toFixed(3)}%`;
  const mv = ev => {
    if (!moved && Math.abs(ev.clientX - x0) < 4) return; moved = true;
    R = moveEdge(base, k, tAt(ev.clientX), T); if (!R) return; const x = R[k].a;
    edge.style.left = pc(x); B[k - 1].style.width = pc(x - R[k - 1].a); B[k].style.left = pc(x); B[k].style.width = pc(R[k].b - x);
    B[k - 1].querySelector('span').textContent = barsIn(R[k - 1].a, x, T); B[k].querySelector('span').textContent = barsIn(x, R[k].b, T);
    $('#feTip').textContent = `${names[k - 1]} | ${names[k]}: Takt ${barNoT(x, T)} · ${fmt(x)}`;
  };
  const up = ev => {
    st.removeEventListener('pointermove', mv); st.removeEventListener('pointerup', up); st.removeEventListener('pointercancel', up);
    if (moved && R && Math.abs(R[k].a - base[k].a) > 0.005) { commitStruct(R, `${names[k]} beginnt jetzt bei Takt ${barNoT(R[k].a, T)}.`); return; }
    if (!moved && ev.type === 'pointerup') { const t = tAt(ev.clientX), i = base.findIndex(g => t >= g.a && t < g.b); if (i >= 0) formSel = i; }
    renderForm();
  };
  st.addEventListener('pointermove', mv); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
}
$('#aRes').addEventListener('pointerdown', e => { const st = e.target.closest('#feSt'); if (st) feDown(e, st); });

// Was im Song passiert: Abschnitte, Spuren pro Takt (0–9, Höhe = Stärke), Spektrogramm, Ablesezeile
const LANES = [['dr', 'Schlagzeug'], ['lo', 'Low End'], ['gt', 'Gitarren'], ['ck', 'Stakkato'], ['pd', 'Flächen'], ['hi', 'Höhen'], ['w', 'Breite']];
function arrHTML(s, a, D, names, T) {
  if (!a.mix) return `<p class="hint arr-no">Diese Demo wurde vor der Instrumenten-Analyse geladen. ${buf ? '„Neu analysieren“ unten' : 'Die Datei einmal neu laden, dann'} erkennt Schlagzeug, Gitarren, Flächen, Low End und Akkorde.</p>`;
  if (!D.length) return `<p class="hint arr-no">Das Tempo wurde von Hand geändert. ${buf ? '„Neu analysieren“ unten' : 'Die Datei einmal neu laden, dann'} legt Schlagzeug, Gitarren und Akkorde auf das neue Raster.</p>`;
  const M = a.mix, dur = a.dur, bar = T.bar, nb = M.e.length, pc = t => `${((100 * t) / dur).toFixed(3)}%`;
  const lane = ([k, n]) => (M[k] ? `<div class="arr-l"><span>${n}</span><svg viewBox="0 0 ${dur.toFixed(2)} 9" preserveAspectRatio="none" aria-hidden="true">${M[k].map((v, b) => (v > 0 ? `<rect x="${(b * bar + bar * 0.12).toFixed(2)}" y="${9 - v}" width="${(bar * 0.76).toFixed(2)}" height="${v}"/>` : '')).join('')}${a.struct.slice(1).map(g => `<line x1="${g.a}" x2="${g.a}" y1="0" y2="9"/>`).join('')}</svg></div>` : '');
  const ov = overview(D, M, a.tune);
  return `<section class="arr" aria-label="Was im Song passiert"><header><h3>Was im Song passiert</h3><span>aus dem Mix geschätzt, ohne Einzelspuren</span></header>
    <ul class="arr-ov">${ov.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    <div class="arr-map" id="arrMap" data-nb="${nb}">
      <div class="arr-s">${a.struct.map((g, j) => `<button type="button" data-fp="${j}" style="left:${pc(g.a)};width:${pc(g.b - g.a)};--c:${segColor(g.label)}" aria-label="${esc(names[j])} loopen">${esc(names[j])}</button>`).join('')}</div>
      ${LANES.map(lane).join('')}
      ${specOf(s) ? '<div class="arr-l arr-sp"><span>Spektrum</span><canvas id="arrSpec" width="480" height="48" aria-hidden="true"></canvas></div>' : ''}
      <i class="arr-c" hidden></i>
    </div>
    <p class="arr-rd" id="arrRd" aria-live="polite">Tipp auf eine Stelle: Werte dieses Takts. Die Balken zeigen die Stärke jeder Spur relativ zum Song (0–9).</p>
    <p class="fine">Geschätzt aus der Stereosumme: Kick, Snare und Hi-Hats nach Frequenz und Anschlag, Gitarren an Helligkeit und Verzerrung, Flächen an gehaltenen Tönen. Stimmen in der Demo gelten als Stilmittel und werden nicht ausgewertet.</p></section>`;
}
// Spektrogramm: tief unten, hoch oben; Farbe von Fläche zu Tinte (hell und dunkel)
function paintSpec() {
  const c = $('#arrSpec'), sp = specOf(cur()); if (!c || !sp) return;
  const cs = getComputedStyle(c), rgb = v => (v.match(/\d+(\.\d+)?/g) || [0, 0, 0]).slice(0, 3).map(Number), lo = rgb(cs.backgroundColor), hi = rgb(cs.color);
  const W = 480, H = 48, ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
  for (let r = 0; r < H; r++) for (let x = 0; x < W; x++) { const v = sp.v[r * W + x] / 255, u = v * v, o = ((H - 1 - r) * W + x) * 4; for (let k = 0; k < 3; k++) img.data[o + k] = Math.round(lo[k] + (hi[k] - lo[k]) * u); img.data[o + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}
// Ablesen: Takt unter dem Finger oder der Maus
function arrRead(e) {
  const m = e.target.closest('#arrMap'); if (!m || e.target.closest('.arr-s button')) return; const s = cur(), a = s.audio; if (!a || !a.mix) return;
  const svg = m.querySelector('svg, canvas'); if (!svg) return; const rc = svg.getBoundingClientRect(), f = (e.clientX - rc.left) / rc.width; if (f < 0 || f > 1) return;
  const T = gridOf(a.bpm, 0, s.meter), M = a.mix, b = Math.min(M.e.length - 1, Math.floor((f * a.dur) / T.bar)), j = a.struct.findIndex(g => b * T.bar + 0.01 >= g.a && b * T.bar < g.b), names = segNames(a.struct, lang());
  const D = describe(M, a.struct, a.bpm, T.bpb), d = D[j], cur2 = m.querySelector('.arr-c'); cur2.hidden = false; cur2.style.left = `calc(var(--lw) + (100% - var(--lw)) * ${((b + 0.5) * T.bar) / a.dur})`;
  const v = LANES.filter(([k]) => M[k]).map(([k, n]) => `${n} ${M[k][b]}`).join(' · '), ch = M.ch[b] >= 0 ? ` · Akkord ${chordName(M.ch[b])}` : '';
  $('#arrRd').textContent = `Takt ${b + 1} (${fmt(b * T.bar)}) · ${j >= 0 ? names[j] : ''}${d ? ` · ${FEEL[d.feel]}` : ''}${ch} · ${v}`;
}
$('#aRes').addEventListener('pointermove', e => { if (e.pointerType === 'mouse') arrRead(e); });
$('#aRes').addEventListener('pointerdown', arrRead);
function editStruct(fn) { const R = cur().audio.struct.map(g => ({ ...g })); fn(R); commitStruct(R); }
$('#aRes').addEventListener('click', e => {
  const s = cur(), a = s.audio; if (!a) return; const T = gridOf(a.bpm, 0, s.meter), b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tm) {
    a.bpm = +(a.bpm * +b.dataset.tm).toFixed(2); s.bpm = String(a.bpm); $('#bpm').value = s.bpm; a.feeling = feelingOf(a.bpm, a.mode, a.range); touch(); renderHead(); runAnalysis(true); refreshTL(); renderDemo();
    if (buf) reanalyze({ bpm: a.bpm, keep: true }); return;
  }
  if (b.dataset.fp) { setTab(mq.matches ? 'demo' : tab); deck.select(+b.dataset.fp, true); return; }
  if (b.dataset.fsel) { formSel = +b.dataset.fsel; renderForm(); if (b.classList.contains('fm')) $('#feSt')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
  if (b.dataset.fnav) { formSel += +b.dataset.fnav; renderForm(); return; }
  if (b.id === 'feUndo') { const st = undoOf(s); if (!st.length) return; a.struct = JSON.parse(st.pop()); touch(); refreshTL(); renderEditor(); renderDemo(); toast('Letzte Änderung an der Form zurückgenommen.'); return; }
  if (b.dataset.fn) {
    const j = formSel, R = nudgeSeg(a.struct, j, b.dataset.fn, +b.dataset.d, T), nm = segNames(a.struct, lang())[j];
    if (!R || R.every((g, i) => Math.abs(g.a - a.struct[i].a) < 0.005 && Math.abs(g.b - a.struct[i].b) < 0.005)) { toast(b.dataset.fn === 'move' ? 'Weiter geht es nicht: Der Nachbar braucht mindestens einen Takt. Sonst erst verbinden.' : 'Weiter geht es nicht: Jeder Abschnitt braucht mindestens einen Takt.'); return; }
    commitStruct(R); return;
  }
  if (b.dataset.fx) {
    const j = formSel, g = a.struct[j], nm = segNames(a.struct, lang());
    if (b.dataset.fx === 'split') {
      const p = deck.pos(), inside = p > g.a + T.bar * 0.5 && p < g.b - T.bar * 0.5, R = splitSeg(a.struct, j, inside ? p : (g.a + g.b) / 2, T); if (!R) return;
      commitStruct(R, `${nm[j]} ${inside ? 'am Playhead' : 'in der Mitte'} geteilt, bei Takt ${barNoT(R[j + 1].a, T)}.`); return;
    }
    const d = b.dataset.fx === 'prev' ? -1 : 1, R = mergeSeg(a.struct, j, d); if (!R) return; formSel = Math.min(j, j + d);
    commitStruct(R, `${nm[j]} und ${nm[j + d]} verbunden.`); return;
  }
  if (b.id === 'toSet') { step = 'set'; renderDemo(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (b.id === 'reAn' && buf) { reanalyze(); }
});
// o.bpm: festes Tempo (nach ½ oder ×2), o.keep: Form behalten
async function reanalyze(o = {}) {
  const s = cur(); if (!buf) return; prog('tempo'); const r = await runMix(buf, BPB[s.meter] || 4, o.bpm || 0);
  prog(''); if (!r) { toast('Die Analyse hat nicht geklappt.'); return; } if (cur() !== s) return;
  const { detail, spec, specHz, ...rest } = r, keep = o.keep && s.audio.struct; s.audio = { ...s.audio, ...rest, ...(keep ? { struct: s.audio.struct } : {}) };
  s.bpm = String(r.bpm); $('#bpm').value = s.bpm; deck.setBuffer(buf, detail); keepSpec(s, spec, specHz); idbSpec(s.id, spec, specHz);
  touch(); renderHead(); runAnalysis(true); refreshTL(); renderDemo(); toast(o.bpm ? `Neu analysiert mit ${num(r.bpm, r.bpm % 1 ? 2 : 0)} BPM.` : 'Neu analysiert.');
}
$('#aRes').addEventListener('change', e => {
  const sel = e.target; const s = cur(); if (!s.audio || !s.audio.struct) return;
  if (sel.dataset.fl) editStruct(S => { S[+sel.dataset.fl].label = sel.value; });
  if (sel.dataset.ft != null) editStruct(S => { const g = S[+sel.dataset.ft]; if (sel.value) g.txt = sel.value; else delete g.txt; });
});
$('#steps').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (!b) return; const k = b.dataset.step; if (k === 'write') { setTab('write'); return; } step = k; renderDemo(); });
$('#noDemo').addEventListener('click', () => { step = 'set'; renderDemo(); });

/* Schritt 2: Einschätzung und Setting */
const brief = s => (s.brief = { feel: [], feelTxt: '', genres: [], voice: 'layer', persp: '', note: '', ai: '', aiAt: 0, done: false, ...(s.brief || {}) });
function renderSet() {
  const s = cur(), b = brief(s), a = s.audio, x = a ? assess(a, { meter: s.meter, bars: s.bars, voice: b.voice, genres: b.genres, lang: lang() }) : null;
  const as = !x ? `<section class="card asx"><h3>Einschätzung</h3><p class="hint">Ohne Demo gibt es keine Einschätzung aus dem Audio. Lad im ersten Schritt einen Bounce, dann schätzt Textwerk Stil, Feeling und Textplan ab. Das Setting unten kannst du trotzdem festlegen.</p></section>`
    : `<section class="card asx"><header><h3>Einschätzung</h3><span>${x.mix.length ? 'aus Tempo, Tonart, Form und Instrumenten' : 'aus Tempo, Tonart, Dynamik und Form'}</span></header>
      <div class="gn">${x.genres.map(g => `<div class="gr"><span>${esc(g.n)}</span><i style="--w:${g.p}%"></i><b>${g.p} %</b></div>`).join('')}</div>
      <ul class="nt">${x.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
      ${x.plan.length ? `<h4>Textplan</h4><div class="plan" role="table" aria-label="Textplan">${x.plan.map(p => `<div class="plr" role="row" style="--c:${segColor(a.struct[p.j].label)}"><b role="cell">${esc(p.name)}</b><span role="cell">${fmt(p.a)} · ${p.bars} T.</span><span role="cell">${esc(p.voice)}</span>${p.kind ? `<span role="cell">${p.lines} Zeilen à ${p.syl[0]}–${p.syl[1]} Silben</span>` : '<span role="cell"></span>'}${p.tags.length ? `<span role="cell" class="plt">${esc(p.tags.join(' · '))}</span>` : ''}</div>`).join('')}</div>` : ''}
      <p class="fine">${x.mix.length ? 'Geschätzt aus Tempo, Tonart, Dynamik, Form und dem, was im Mix passiert: Schlagzeug, Gitarren, Flächen, Low End. Ohne Einzelspuren, also eine Schätzung.' : 'Geschätzt aus Tempo, Tonart, Dynamik und Form.'} Stimmen in der Demo gelten als Stilmittel und werden nicht ausgewertet. Entscheiden tust du unten.</p></section>`;
  const ai = `<section class="card aix"><header><h3>Einschätzung vom Coach</h3>${sampleFn ? `<button class="btn sm" type="button" id="aiRun"${aiBusy ? ' disabled' : ''}>${b.ai ? 'Neu einschätzen' : 'Einschätzen'}</button>` : ''}</header><div class="md" id="aiTxt">${b.ai ? md(b.ai) : aiBusy ? '<p class="think">Hört sich die Zahlen an …</p>' : sampleFn ? '<p class="hint">Der Coach liest die Analyse (Form, Schlagzeug, Gitarren, Akkorde), sieht das Spektrogramm, wenn Bilder freigegeben sind, und dein Setting. Daraus schätzt er Stil, Feeling und Textplan ein. Die Demo selbst hört er nicht.</p>' : '<p class="hint">Der KI-Coach ist in dieser Ansicht nicht verfügbar. Die Einschätzung oben kommt ohne ihn aus.</p>'}</div></section>`;
  $('#assess').innerHTML = as + ai;
  const sug = new Set(x ? x.feel : []), gsug = new Set(x ? x.genres.slice(0, 1).map(g => g.n) : []);
  const chips = (L, sel, attr, sg) => L.map(v => `<button type="button" class="chip tg2${sg && sg.has(v) ? ' sug' : ''}" data-${attr}="${esc(v)}" aria-pressed="${sel.includes(v)}">${esc(v)}</button>`).join('');
  const opts = (O, v, attr) => Object.entries(O).map(([k, t]) => `<button type="button" class="opt" data-${attr}="${k}" aria-pressed="${v === k}">${esc(t)}</button>`).join('');
  $('#brief').innerHTML = `<h3>Dein Blick auf den Song</h3><p class="hint">Was hörst du, was soll er erzählen? Das geht in den Coach, die Messlatte bleibt bei den Regeln. Markiert mit Punkt: Vorschlag aus der Analyse.</p>
    <fieldset><legend>Welches Feeling hörst du? <small>bis zu drei</small></legend><div class="chips">${chips(FEELS, b.feel, 'feel', sug)}</div><label class="sr" for="bFeel">Feeling in eigenen Worten</label><input class="f" id="bFeel" value="${esc(b.feelTxt)}" placeholder="In eigenen Worten, z. B. „wie 4 Uhr nachts an der Tankstelle“" autocomplete="off"></fieldset>
    <fieldset><legend>Was steckt stilistisch drin?</legend><div class="chips">${chips(GENRES, b.genres, 'gen', gsug)}</div></fieldset>
    <fieldset><legend>Refrain</legend><div class="opts">${opts(VOICES, b.voice, 'voice')}</div></fieldset>
    <fieldset><legend>Perspektive</legend><div class="opts">${opts(PERSP, b.persp, 'persp')}</div></fieldset>
    <fieldset><legend>Sprache</legend><div class="opts">${opts({ en: 'Englisch', de: 'Deutsch' }, s.lang || 'en', 'lng')}</div></fieldset>
    <label class="fl">Worum geht es?<input class="f" id="bTheme" value="${esc(s.mood)}" placeholder="Person, Ort, Moment. Z. B. „mein Bruder, die letzte Nacht im Krankenhaus“" autocomplete="off"></label>
    <label class="fl">Was soll der Song mit dir machen?<textarea class="f" id="bNote" rows="3" placeholder="Z. B. „wütend anfangen, im Refrain loslassen, im Breakdown nicht mehr verzeihen“">${esc(b.note)}</textarea></label>
    <div class="row cta"><button class="btn pri" type="button" id="bGo">${b.done ? 'Zurück zum Text' : 'Setting übernehmen und texten'}</button></div>`;
  if (x && sampleFn && !b.ai && !aiBusy && !b.aiTried) { b.aiTried = true; aiAssess(); }
}
$('#brief').addEventListener('click', e => {
  const s = cur(), b = brief(s), t = e.target.closest('button'); if (!t) return;
  const tog = (arr, v, max) => (arr.includes(v) ? arr.filter(q => q !== v) : [...arr, v].slice(-max));
  if (t.dataset.feel) b.feel = tog(b.feel, t.dataset.feel, 3);
  else if (t.dataset.gen) b.genres = tog(b.genres, t.dataset.gen, 7);
  else if (t.dataset.voice) b.voice = t.dataset.voice;
  else if (t.dataset.persp) b.persp = b.persp === t.dataset.persp ? '' : t.dataset.persp;
  else if (t.dataset.lng) { s.lang = t.dataset.lng; $('#lang').value = s.lang; runAnalysis(true); refreshTL(); renderHead(); }
  else if (t.id === 'bGo') { startWriting(); return; } else return;
  touch(); renderSet();
});
$('#brief').addEventListener('input', e => {
  const s = cur(), b = brief(s);
  if (e.target.id === 'bFeel') b.feelTxt = e.target.value.slice(0, 200); else if (e.target.id === 'bNote') b.note = e.target.value.slice(0, 1200);
  else if (e.target.id === 'bTheme') { s.mood = e.target.value.slice(0, 200); $('#mood').value = s.mood; renderHead(); } else return;
  touch();
});
$('#assess').addEventListener('click', e => { if (e.target.id === 'aiRun') aiAssess(); });
$('#brief').addEventListener('submit', e => e.preventDefault());
// Setting fertig: Gerüst aus der Form, Cursor in den ersten Text-Abschnitt, dessen Stelle loopt
function startWriting() {
  const s = cur(), b = brief(s); b.done = true; let first = null;
  if (!(s.lyrics || '').trim() && s.audio && s.audio.struct) { s.lyrics = skeletonOf(s.audio.struct, lang()); $('#lyrics').value = s.lyrics; }
  touch(); runAnalysis(true); setTab(mq.matches ? 'flow' : 'write');
  if (tl) first = tl.segs.find(g => g.occ && !/Intro|Outro|Solo/.test(g.label));
  const ta = $('#lyrics'), L = ta.value.split('\n'), hl = first ? first.occ.sec.hl : -1;
  if (hl >= 0) { if (L[hl + 1] !== '') { L.splice(hl + 1, 0, ''); ta.value = L.join('\n'); ta.dispatchEvent(new Event('input')); } const c = L.slice(0, hl + 1).join('\n').length + 1; ta.focus({ preventScroll: true }); ta.setSelectionRange(c, c); onCaret(); deck.select(first.j); }
  else ta.focus();
  window.scrollTo({ top: 0 });
}
const ASSESS = 'Schätze die Demo ein, bevor der Text entsteht. Du hörst sie nicht direkt: Du siehst die automatische Analyse (Tempo, Tonart, Dynamik, Form mit Takten und pro Abschnitt, was im Mix passiert: Schlagzeug-Feel, Gitarren, Flächen, Low End, Akkorde, Ereignisse) und das Setting des Songwriters. Die Demo ist ein Instrumental; Stimmen darin sind Stilmittel. Arbeite damit, ohne dich lange dafür zu entschuldigen. Gliedere so: ### Stil (wo der Song von Schlagzeug, Gitarren, Tempo, Tonart und Form her steht, welche der genannten Referenzen in Haltung und Technik passen, was Half-Time-Refrains, Blasts, Double-Time oder Breakdowns an den jeweiligen Stellen für den Text bedeuten); ### Feeling (was die Musik nahelegt, und wo sie dem Setting des Songwriters widerspricht oder es stützt); ### Textplan (pro Abschnitt eine Zeile: Stimme Clean, Clean + Scream gleichzeitig, Shout oder Rap, Zeilenzahl, Silben pro Zeile, wo der Refrain am breitesten werden kann, wo ein Wechsel als Akzent sitzt); ### 3 Fragen an mich, die das Thema konkret machen (eine Person, ein Ort, ein Moment). Höchstens 260 Wörter.';
function paintAI() { const el = $('#aiTxt'); if (el) el.innerHTML = cur().brief.ai ? md(cur().brief.ai) : '<p class="think">Hört sich die Zahlen an …</p>'; const r = $('#aiRun'); if (r) r.disabled = aiBusy; }
async function aiAssess() {
  if (!sampleFn || aiBusy) return; const s = cur(), b = brief(s); aiBusy = true; b.ai = ''; paintAI();
  try {
    let images = []; try { const lim = sampleFn.limits ? await sampleFn.limits() : null; if (lim && lim.images) { const bl = await specPng(s); if (bl) images = [bl]; } } catch (e) { images = []; }
    const img = images.length ? '\nANGEHÄNGT: Spektrogramm der Demo (x: Zeit mit Abschnitten und Takten, y: Frequenz 40 Hz bis 11 kHz logarithmisch, dunkel = laut). Lies daraus Dichte, Pausen, Steigerungen und wo es tief oder hell wird; die Zahlen oben gelten vor deinem Eindruck aus dem Bild.\n' : '';
    const r = await sampleFn(rules() + '\n\n' + context(true) + img + '\nAUFGABE:\n' + ASSESS, { cache: false, ...(images.length ? { images } : {}), onText: ({ text }) => { b.ai = text; if (cur() === s) paintAI(); } }); b.ai = r.text || b.ai;
  }
  catch (err) { const c = err && err.code; if (c === 'not_granted') { sampleFn = null; b.ai = ''; } else b.ai = c === 'rate_limited' ? 'Gerade zu viele Anfragen. Versuch es gleich noch einmal.' : (err && err.text) || 'Das hat nicht geklappt. Versuch es gleich noch einmal.'; }
  aiBusy = false; b.ai = (b.ai || '').slice(0, 6000); b.aiAt = Date.now(); touch(s); if (cur() === s && step === 'set') renderSet();
}

// Spektrogramm als Bild für den Coach: hell, beschriftet mit Abschnitten, Takten und Frequenzen
async function specPng(s) {
  const sp = specOf(s), a = s.audio; if (!sp || !a || !a.dur) return null;
  const W = 1000, H = 420, L = 56, Tp = 44, B = 30, pw = W - L - 12, ph = H - Tp - B, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const sw = 480, sh = 48, im = x.createImageData(sw, sh);
  for (let r = 0; r < sh; r++) for (let k = 0; k < sw; k++) { const v = sp.v[r * sw + k] / 255, g = Math.round(255 * (1 - v * v)), o = ((sh - 1 - r) * sw + k) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = g; im.data[o + 3] = 255; }
  const tmp = document.createElement('canvas'); tmp.width = sw; tmp.height = sh; tmp.getContext('2d').putImageData(im, 0, 0); x.drawImage(tmp, L, Tp, pw, ph);
  x.font = '13px sans-serif'; x.fillStyle = '#111'; x.strokeStyle = '#c00'; x.lineWidth = 1.5; x.textBaseline = 'middle';
  const [f0, f1] = sp.hz || [40, 11000], fy = f => Tp + ph - (Math.log(f / f0) / Math.log(f1 / f0)) * ph;
  for (const [f, t] of [[50, '50'], [100, '100'], [200, '200'], [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k']]) if (f >= f0 && f <= f1) { x.fillText(t + ' Hz', 4, fy(f)); x.fillRect(L - 4, Math.round(fy(f)), 4, 1); }
  const X = t => L + (t / a.dur) * pw, names = segNames(a.struct || [], lang()), T = gridOf(a.bpm, 0, s.meter);
  (a.struct || []).forEach((g, j) => { if (j) { x.beginPath(); x.moveTo(X(g.a), Tp - 4); x.lineTo(X(g.a), Tp + ph); x.stroke(); } x.save(); x.beginPath(); x.rect(X(g.a), 0, X(g.b) - X(g.a), Tp); x.clip(); x.fillText(names[j], X(g.a) + 4, 13); x.fillText(fmt(g.a), X(g.a) + 4, 31); x.restore(); });
  const every = Math.max(4, Math.ceil(a.dur / T.bar / 24 / 4) * 4); x.textBaseline = 'top';
  for (let b = 0; b * T.bar < a.dur; b += every) { x.fillRect(X(b * T.bar), Tp + ph, 1, 5); if (X(b * T.bar) + 2 + x.measureText('T' + (b + 1)).width <= W) x.fillText('T' + (b + 1), X(b * T.bar) + 2, Tp + ph + 8); }
  return await new Promise(res => c.toBlob(res, 'image/png'));
}

/* ---------- Coach ---------- */
function renderLineSel() {
  const sel = $('#lineSel'), v = sel.value;
  sel.innerHTML = A.flat.length ? A.secs.map(sec => (sec.lines.length && !sec.repeat ? `<optgroup label="${esc(sec.name)}">${sec.lines.map(l => `<option value="${l.i}">${esc(l.text.slice(0, 60))}</option>`).join('')}</optgroup>` : '')).join('') : '<option value="">Noch keine Zeilen</option>';
  if (v && A.flat[+v]) sel.value = v;
}
$('#lineSel').addEventListener('change', () => { const l = A.flat[+$('#lineSel').value]; if (l) $('#rhymeWord').value = l.end; });
function context(forAssess = false) {
  const s = cur(), bpb = BPB[s.meter] || 4, b = +s.bars || 2, sty = new Map(R.secs.map(x => [x.sec, x]));
  let o = `SONG: „${s.title || 'Ohne Titel'}“\nSprache der Lyrics: ${s.lang === 'en' ? 'Englisch' : 'Deutsch'}\n`;
  if (R.secs.length) o += `Stile der Abschnitte (Genres gemischt): ${R.secs.map(x => `${x.sec.name} ${STYLES[x.id].long}`).join(', ')}\n`;
  o += +s.bpm ? `Tempo: ${s.bpm} BPM, ${s.meter}, ${b} Takt(e) pro Zeile = ${bpb * b} Schläge ≈ ${num((bpb * b * 60) / s.bpm)} s pro Zeile\n` : 'Tempo: noch nicht angegeben\n';
  if (s.key) o += `Tonart: ${s.key}\n`; if (s.mood) o += `Thema/Stimmung laut Songwriter: ${s.mood}\n`;
  const a = s.audio, br = s.brief;
  if (br && (br.feel.length || br.feelTxt || br.genres.length || br.note || br.persp || br.done)) {
    o += `SETTING DES SONGWRITERS: Feeling ${[...br.feel, br.feelTxt].filter(Boolean).join(', ') || 'offen'}; Stil-Zutaten ${br.genres.join(', ') || 'offen'}; Refrain ${VOICES[br.voice] || 'offen'}; Perspektive ${PERSP[br.persp] || 'offen'}${br.note ? `; was der Song machen soll: ${br.note}` : ''}\n`;
  }
  if (a) {
    o += `Audio-Analyse der Demo „${a.file}“: ca. ${a.bpm} BPM, ${a.keyName} (Sicherheit ${a.conf}${a.conf !== 'hoch' ? `, evtl. ${a.alt}` : ''}), Länge ${fmt(a.dur)}, Takt 1 = Anfang der Datei, Dynamik-Spanne ${a.range} dB, laute Passagen ${(a.segs || []).map(([x, y]) => fmt(x) + '–' + fmt(y)).join(', ') || '–'}, Feeling-Schätzung: ${a.feeling}\n`;
    o += 'Die Demo ist in der Regel ein reines Instrumental. Stimmen darin sind Stilmittel (Samples, Effekte) und werden nicht ausgewertet.\n';
    const D = describe(a.mix, a.struct, a.bpm, bpb);
    if (D.length) {
      const nm = segNames(a.struct, lang());
      o += `WAS IN DER DEMO PASSIERT (aus dem Stereo-Mix geschätzt, ohne Einzelspuren; Schichten 0–9 relativ zum Song): ${overview(D, a.mix, a.tune).join(' ')}\n` + D.map(d => { const g = a.struct[d.j], L = d.lay, r = v => (v == null ? '–' : Math.round(v)); return `- ${nm[d.j]} ${fmt(g.a)}–${fmt(g.b)} (Takt ${d.b0 + 1}–${d.b1}): ${sentence(d)} [Drums ${r(L.dr)}, Low End ${r(L.lo)}, Gitarren ${r(L.gt)}, Stakkato ${r(L.ck)}, Flächen ${r(L.pd)}, Höhen ${r(L.hi)}${L.w != null ? `, Breite ${r(L.w)}` : ''}; Kick ${d.kick}/Takt, Hats ${d.hats}/Takt]`; }).join('\n') + '\n';
    }
    if (tl) o += 'ZEITPLAN DER DEMO (Abschnitt, Zeit, Takte, Text): ' + tl.segs.map(g => `${g.name} ${fmt(g.a)}–${fmt(g.b)} (${g.bars} Takte, ${g.occ ? `Text [${g.occ.sec.name}], ${g.lines.length} Zeilen` : /Intro|Outro|Solo/.test(g.label) ? 'instrumental' : 'noch ohne Text'})`).join(' · ') + '\n';
    if (forAssess) {
      const x = assess(a, { meter: s.meter, bars: s.bars, voice: br && br.voice, genres: br && br.genres, lang: lang() });
      o += `Grobe Schätzung der App: Nähe ${x.genres.slice(0, 4).map(g => `${g.n} ${g.p} %`).join(', ')}. ${x.notes.join(' ')}\nFaustregel-Textplan: ${x.plan.map(q => `${q.name} ${q.bars} Takte: ${q.kind ? `${q.voice}, ${q.lines} Zeilen à ${q.syl[0]}–${q.syl[1]} Silben` : q.voice}`).join(' · ')}\n`;
    }
  }
  if (br && br.ai && !forAssess) o += `Deine frühere Einschätzung der Demo (Auszug): ${br.ai.replace(/\s+/g, ' ').slice(0, 900)}\n`;
  o += '\nTEXT mit automatischer Analyse (Silben, Reimgruppe, Betonung x/X, Endvokal; alles geschätzt; Text in Klammern = Ad-lib; Zeilen in GROSSBUCHSTABEN = nur Shout/Scream; „Scream gleichzeitig“ = Scream-Layer unter der Clean-Zeile, im Lyric-Sheet als (GROSSBUCHSTABEN IN KLAMMERN) darunter; sonst clean gesungen bzw. gerappt):\n';
  A.secs.forEach(sec => { const y = sty.get(sec); o += `[${sec.name}]${y ? `   (Stil: ${STYLES[y.id].long}${y.id === 'mix' && y.all ? ', alle Clean-Zeilen mit Scream gleichzeitig' : ''})` : ''}\n`; if (!sec.lines.length) o += /Strophe|Teil/.test(sec.type) ? '(noch leer)\n' : '(Wiederholung)\n'; sec.lines.forEach(l => { const e = l.kl.end; o += `${l.text}   (${l.syl} S., ${l.letter}, ${l.pat}${e ? `, Endvokal ${s.lang === 'en' ? `in „${e.w}“` : e.v} ${CL[e.cls]}` : ''}${y && y.id === 'mix' ? `, ${VOICE[voiceOf(l, y.id, y.all)]}` : ''}${l.layer.length ? `, Scream gleichzeitig: „${l.layer.join(' ')}“` : ''}${l.kl.clus.length ? ', Konsonantenhäufung: ' + l.kl.clus.join('; ') : ''})\n`; }); });
  if (!A.flat.length) o += '(noch kein Text)\n';
  const W = [...A.warn, ...A.kwarn]; if (W.length) o += '\nAuffälligkeiten laut Analyse:\n' + W.map(w => '- ' + w.t).join('\n') + '\n';
  if (R.total) o += `\nMESSLATTE (automatisch, jeder Abschnitt nach seinem Stil, ${R.ok} von ${R.total} auf Niveau):\n` + R.crit.map(c => `- ${c.name}${c.scope ? ` (${c.scope})` : ''}: ${c.val} → ${ST[c.st]}`).join('\n') + '\n';
  if (A.vibe.hits.length) o += `KI-Vibe ${A.vibe.score}/100 (${A.vibe.level}). Markiert: ` + A.vibe.hits.slice(0, 14).map(h => `„${h.t}“ (${VCAT[h.cat]}, ${h.where})`).join('; ') + '\n';
  if ((s.ideas || '').trim()) o += `\nIdeen-Notizen des Songwriters:\n${s.ideas.slice(0, 1500)}\n`;
  return o;
}
const ANTI = `STIL-REGELN GEGEN KI-KLANG (gelten für jede Zeile, die du vorschlägst):
- Konkret statt abstrakt: Gegenstände, Orte, Uhrzeiten, Namen, Marken, wörtliche Sätze, Handlungen. Zeig Gefühle, benenne sie nicht.
- Keine Floskeln und KI-Lieblingswörter, zum Beispiel: Neonlicht, Ewigkeit, flüstern, Echo, Schatten, Scherben, Seele, Asche, Phönix, Ketten sprengen, Dunkelheit, Abgrund, Sternenstaub, Herzschlag, „die Zeit steht still“; englisch whisper, echo, shatter, ignite, embrace, neon, ember, abyss, void, „rise from the ashes“, „fire inside“, „break the chains“, „we will never fall“.
- Keine Klischee-Reime (Herz/Schmerz, Licht/nicht, Blut/Wut, fire/desire, inside/alive, pain/rain). Lieber unreine oder mehrsilbige Reime.
- Kein Pathos-Baukasten: keine Durchhalte-Hymnen, keine Moral am Ende, kein Abstraktum, das handelt („die Stille schreit“), höchstens ein „wie ein …“-Vergleich pro Antwort.
- Sprache wie gesprochen: Umgangssprache und Szene-Vokabular des Genres, gern Brüche, unvollständige Sätze, Wiederholung als Mittel. Keine Kalendersprüche.
- Bleib in der Stimme des Songwriters: seine Wörter, seine Perspektive, seine Welt. Erfinde keine neue Geschichte.
- Zitiere keine Zeilen aus fremden Songs. Künstlernamen nur als Orientierung für Haltung und Technik.`;
function rules() {
  return 'Du bist ein Songwriting-Coach und Texter, der selbst in der Szene schreibt. Du hilfst einem Songwriter bei seinen eigenen Texten und misst sie ehrlich am Niveau veröffentlichter Songs. Antworte auf Deutsch, Textvorschläge in der Sprache des Songs. Sei konkret statt höflich: zitiere betroffene Zeilen, setze jede vorgeschlagene Liedzeile in Anführungszeichen „…“ und schreib die Silbenzahl in Klammern dahinter, z. B. „Neue Zeile hier“ (8). Die automatischen Angaben sind Schätzungen; prüfe sie selbst. Keine Einleitung, kein Lob-Vorspann, keine Zusammenfassung am Ende. Höchstens etwa 300 Wörter. Format: kurze Überschriften mit ###, Spiegelstriche mit -, wichtige Zeilen **fett**.\n\n'
    + `MASSSTAB DER SZENE:\n${SCENE}\nOrientierung für Haltung und Technik: ${REFS}.\n\n` + ANTI;
}
const IDEAS = {
  wide: 'Breiter Refrain', layer: 'Scream-Layer', breakdown: 'Breakdown-Zeilen', gang: 'Gang-Shouts', imagery: 'Drastische Bilder', multis: 'Mehrsilber-Ketten', adlib: 'Hook und Ad-libs', prechorus: 'Pre-Chorus',
  hook: 'Hook-Ideen', images: 'Bilder', next: 'Ich hänge fest', title: 'Titel-Ideen',
};
// Werkzeuge aus der Szene, je Stil. Passende zuerst und hervorgehoben, die anderen bleiben erreichbar, weil Genres hier gemischt werden.
const STYLE_IDEAS = { rap: ['multis', 'adlib'], sung: ['wide', 'prechorus'], mix: ['wide', 'layer'], shout: ['breakdown', 'gang', 'imagery'] };
function renderIdeaActs() {
  const have = new Set((R ? R.secs : []).map(x => x.id)), hot = [...new Set(STYLE_IDS.filter(id => have.has(id)).flatMap(id => STYLE_IDEAS[id]))];
  const rest = [...new Set(Object.values(STYLE_IDEAS).flat())].filter(k => !hot.includes(k));
  $('#ideaActs').innerHTML = [...hot, 'hook', 'images', 'next', 'title', ...rest].map(k => `<button class="chip${hot.includes(k) ? ' gen' : ''}" data-k="${k}" type="button">${IDEAS[k]}</button>`).join('');
  setBusy(busy);
}
function task(k) {
  const s = cur(), l = A.flat[+$('#lineSel').value], w = $('#rhymeWord').value.trim();
  if (k === 'rewrite') {
    if (!l) return null; const sec = A.secs.find(q => q.lines.includes(l)), p = partnerOf(l), alts = altsOf(l).map(a => a.t), y = R.secs.find(x => x.sec === sec) || R.secs.find(x => x.sec.type === sec.type);
    const v = voiceOf(l, y ? y.id : 'sung', y && y.all), top = { rap: 'wie ein Rap-Part auf Top-Niveau, mit Binnenreim oder Mehrsilber', clean: 'wie ein breiter Clean-Refrain im Modern Metalcore: wenige Silben, gebunden singbar, offener Vokal auf dem langen Ton', both: 'wie ein breiter Refrain im Modern Metalcore, clean gesungen und gleichzeitig geschrien: wenige Silben, ein offener Vokal auf dem langen Ton, der beide Stimmen trägt', shout: 'wie ein Shout auf Top-Niveau: kurz, harte Konsonanten auf den Schlägen, in GROSSBUCHSTABEN' }[v];
    const end = v === 'shout' ? 'harte Konsonanten auf den Schlägen, die Zeile bleibt in GROSSBUCHSTABEN' : v === 'rap' ? 'Binnenreime willkommen' : 'auf der letzten betonten Silbe möglichst ein offener Vokal (go, night, stay, far), den man lange halten kann';
    return [`Varianten: „${l.text}“`, `Schreibe die Zeile „${l.text}“ (${sec.name}, ${l.syl} Silben${l.ref != null ? `, Parallelzeile hat ${l.ref}` : ''}, Betonung ${l.pat}) in 4 Varianten um${v === 'clean' ? ' (gesungen, clean)' : v === 'shout' ? ' (geschrien)' : v === 'both' ? ` (clean gesungen, gleichzeitig läuft ein Scream${l.layer.length ? ` „${l.layer.join(' ')}“` : ''} mit; schreib zu jeder Variante den passenden Scream als (GROSSBUCHSTABEN IN KLAMMERN) darunter, höchstens so viele Silben wie die Zeile)` : ''}: gleiche Silbenzahl (±1) und ähnliche Betonung, damit sie auf dieselbe Melodie passt${p ? `; der Reim auf „${p.end}“ soll erhalten bleiben` : ''}; ${end}. Varianten: 1) näher am Gefühl, aber gezeigt statt benannt, 2) konkreter, mit einem Detail aus der Welt des Songs, 3) einfacher und sangbarer, 4) mutiger, ${top}. Je ein Halbsatz, warum.${alts.length ? ` Diese Varianten gibt es schon, wiederhole sie nicht: ${alts.map(t => `„${t}“`).join(', ')}.` : ''}`, l.slot];
  }
  if (k === 'rhyme') { if (!w) return null; return [`Reime auf „${w}“`, `Finde Reime auf „${w}“ in der Sprache des Songs, gruppiert nach: reine Reime, unreine Reime und Assonanzen, mehrsilbige Reime über Wortgrenzen, überraschende Optionen. Markiere abgenutzte Klischee-Reime ausdrücklich. Danach 2 Beispielzeilen, die inhaltlich und rhythmisch in diesen Song passen.`]; }
  const hits = A.vibe.hits.filter(h => h.i != null).slice(0, 10).map(h => `„${h.t}“ (${h.where})`).join(', ') || 'nichts Auffälliges';
  return {
    bar: ['Messlatte-Check', `Miss den Text an veröffentlichten Songs, jeden Abschnitt an seinem Stil (Rap-Part, Gesang, Shout) und die Übergänge zwischen den Stilen. Bewerte in 5 Punkten jeweils mit Note 1–5: Hook und Wiedererkennung; Bildsprache und Eigenständigkeit; Technik (Flow, Reime, Punch, Sangbarkeit); Dramaturgie (Aufbau, Kontrast, stärkste Zeile an der richtigen Stelle); KI- und Floskel-Anteil. Pro Punkt eine konkrete Fundstelle und eine Verbesserung mit Beispielzeile. Am Ende: die eine Änderung mit der größten Wirkung.`],
    unai: ['KI-Vibe raus', `Finde die Zeilen, die generisch, floskelhaft oder nach KI klingen. Die Analyse hat markiert: ${hits}. Nimm die 4 schwächsten Zeilen. Für jede: in einem Halbsatz, warum sie generisch wirkt; eine Frage an mich, die das Spezifische aus meinem Leben herausholt; 2 Varianten in meiner Stimme, gleiche Silbenzahl (±1), Reim erhalten.`],
    flow: ['Flow & Rhythmus', `Prüfe Flow, Rhythmus und Sangbarkeit, jeden Abschnitt nach seinem Stil. Nenne die 3–5 Stellen, an denen der Rhythmus holpert (Silbenzahl gegenüber Parallelzeilen, Betonung gegen den Takt, Konsonantenhäufungen, kurze oder geschlossene Vokale auf langen Tönen, fehlende Flow-Wechsel), jeweils mit einer konkreten Alternativzeile. Berücksichtige Tempo, Takte pro Zeile und, falls vorhanden, die Struktur der Demo.`],
    klang: ['Klang', `Prüfe den Klang des Textes, jeden Abschnitt nach seinem Stil: Vokale auf betonten und langen Silben, harte Konsonanten auf den Schlägen (Screams, Shouts, Punchlines), Konsonantenhäufungen, Alliterationen, Binnenreime, Vokalketten. Nenne 3–5 konkrete Stellen mit Alternativzeile (gleiche Silbenzahl, Reim erhalten) und eine Stelle, deren Klang schon stark ist, mit Begründung.`],
    feeling: ['Text gegen Musik', 'Vergleiche das Feeling des Textes mit dem der Musik (Tempo, Tonart, Energieverlauf, laute Passagen, Struktur). Wo tragen sich Text und Musik, wo arbeiten sie gegeneinander? Gib 3 konkrete Ideen, wie der Text das Feeling stärker trägt (Wortklang, Vokalfarbe, Bilder, Perspektive, Zeitform, stärkste Zeile im lautesten Teil).'],
    hook: ['Hook-Ideen', `Entwickle 5 Hook- bzw. Refrain-Ideen, die in der Szene bestehen, mit Schwerpunkt Modern Metalcore: breite, melodische Refrains, meist mit Clean und Scream gleichzeitig, ab und zu ein Wechsel als Akzent, mindestens eine nur clean, dazu eine Idee aus einer anderen Ecke (Pop-Hook, Trap-Hook, Gang-Shout). Je die Refrainzeilen (Scream gleichzeitig als (GROSSBUCHSTABEN IN KLAMMERN) unter der Clean-Zeile, nur geschrien in GROSSBUCHSTABEN) plus ein Satz, wie sie wirken. Wenige Silben pro Clean-Zeile, offene Vokale auf langen Tönen, ein konkretes Bild statt eines Gefühlsworts. Mindestens eine Idee entwickelt eine vorhandene Zeile weiter.`],
    images: ['Bilder', 'Sammle 8–10 frische, konkrete Bilder zum Thema dieses Songs, über alle Sinne und aus der Welt, die der Text schon aufmacht: Dinge, Orte, Geräusche, Gerüche, Uhrzeiten. Keine Metaphern aus dem Baukasten. Danach 2 Beispielzeilen in Silbenzahl und Reimschema des Songs.'],
    next: ['Ich hänge fest', 'Ich hänge fest. Biete 3 unterschiedliche Richtungen an, wie der Song weitergehen kann (je 2 mögliche nächste Zeilen, passend zu Silbenzahl und Reimschema). Stelle mir danach 3 Fragen nach konkreten Erinnerungen, die mir helfen, meinen eigenen nächsten Satz zu finden.'],
    title: ['Titel-Ideen', 'Schlage 8 Songtitel vor, die aus dem Text selbst kommen oder ihn auf den Punkt bringen: kurz, merkbar, kein Pathos. Markiere die 2 stärksten und sag in einem Halbsatz, warum.'],
    wide: ['Breiter Refrain', `Mach den Refrain breiter und melodischer, wie im Modern Metalcore (Make Them Suffer, Landmarks, Sleep Token, Bad Omens). Prüfe jede Clean-Zeile: Silben pro Zeile (Ziel etwa 5–8, damit lange Töne Platz haben), offene Vokale auf den langen Tönen (go, night, stay, far, home, alone statt it, this, will), Konsonantenhäufungen, die das Legato brechen. Gib 2 Fassungen des ganzen Refrains: eine nur clean, eine mit Scream gleichzeitig unter den stärksten Zeilen (als (GROSSBUCHSTABEN IN KLAMMERN) direkt unter der Clean-Zeile) und höchstens einem Wechsel als Akzent. Reim und Kernbild bleiben erhalten.`],
    layer: ['Scream-Layer', `Plane für den Refrain und die Clean + Shout-Abschnitte, wo der Scream gleichzeitig mit der Clean-Melodie läuft, wie im Modern Metalcore (Make Them Suffer, Bad Omens, Landmarks): Der Layer soll den Refrain größer und breiter machen. Für jede Zeile eine Wahl: Scream doppelt die ganze Zeile, nur das Zeilenende, eine eigene kurze Scream-Zeile darunter (höchstens so viele Silben wie die Clean-Zeile) oder clean allein. Höchstens ein Wechsel (Zeile nur geschrien) als Akzent. Achte darauf, dass dort, wo beide Stimmen laufen, offene Vokale auf den langen Tönen liegen. Gib 2 Fassungen im Lyric-Sheet-Format: Clean-Zeilen normal, Scream gleichzeitig als (GROSSBUCHSTABEN IN KLAMMERN) direkt darunter, nur geschrien in GROSSBUCHSTABEN. Sag je in einem Satz, wo der Refrain am breitesten wird.`],
    breakdown: ['Breakdown-Zeilen', 'Schreib 6 Callout-Zeilen für einen Breakdown aus der Welt dieses Songs: höchstens 6 Silben, harte Konsonanten auf den Schlägen, zitierbar, ohne Genre-Klischees wie Dämonen, Asche oder Ketten. Markiere die 2 stärksten und sag, wo im Song sie sitzen sollten.'],
    gang: ['Gang-Shouts', 'Schreib 6 Gang-Shouts mit 2–6 Silben aus dem Thema dieses Songs, die ein ganzer Raum mitbrüllen kann. Direkt, ohne Metaphern, ohne Floskeln wie „never back down“. Markiere die 2 stärksten und schlag vor, welche Zeile davor eine einzelne Stimme schreit.'],
    imagery: ['Brutale Bilder', 'Sammle 8 drastische, körperliche und präzise Bilder (Anatomie, Verfall, Material, Ort) für das Thema dieses Songs, die abstrakte Finsternis ersetzen. Zu jedem ein Beispiel als Zeile mit harten Konsonanten, passend zur Silbenzahl der Strophen.'],
    multis: ['Mehrsilber-Ketten', 'Nimm die 3 stärksten Zeilenenden des Songs und bau zu jedem eine Kette aus 4 Mehrsilbern (mindestens 3 gleiche Vokale, gern über Wortgrenzen), die in die Welt des Songs passen. Danach 2 Punchlines mit Doppeldeutigkeit in Silbenzahl und Flow des Parts.'],
    adlib: ['Hook und Ad-libs', 'Schreib 3 Hook-Varianten nach Trap-Logik: wenige Wörter, Wiederholung mit kleiner Variation, ein Detail aus dem echten Leben. Schlag zu jeder 3 Ad-libs in Klammern vor. Dann eine Idee für einen Flow-Wechsel im Part, zum Beispiel Triolen ab einer bestimmten Zeile.'],
    prechorus: ['Pre-Chorus', 'Schreib 3 Pre-Chorus-Varianten mit 2–4 Zeilen, die Spannung zum Refrain aufbauen: weniger Silben, steigende Dringlichkeit, die letzte Zeile führt direkt in die erste Refrainzeile. Gleiches Thema, eigene Bilder.'],
  }[k];
}
function setBusy(b) { busy = b; $$('#p-coach [data-k],#askForm .btn,.lact [data-la=rewrite],.lact [data-la=rhyme]').forEach(x => { x.disabled = b; }); }
async function ask(k, q) {
  if (busy) return; const t = k === 'free' ? ['Frage: ' + q.slice(0, 60), 'Frage des Songwriters: ' + q] : task(k);
  if (!t) { $('#rhymeWord').focus(); return; }
  if (!sampleFn) { const o = $('#coachOff'); o.hidden = false; o.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  const s = cur(); s.coach = s.coach || []; const e = { t: t[0], a: '', at: Date.now(), busy: true, k, slot: t[2] }; s.coach.unshift(e);
  const ctrl = new AbortController(); e.ctrl = ctrl; setBusy(true); renderAnswers();
  try { const r = await sampleFn(rules() + '\n\n' + context() + '\nAUFGABE:\n' + t[1], { signal: ctrl.signal, cache: false, onText: ({ text }) => { e.a = text; paint(e); } }); e.a = r.text || e.a; }
  catch (err) {
    const c = err && err.code;
    if (c === 'not_granted') { sampleFn = null; $('#coachOff').hidden = false; e.a = 'Der Coach wurde nicht freigegeben.'; }
    else if (c === 'rate_limited') e.a = 'Gerade zu viele Anfragen. Warte einen Moment und versuch es dann noch einmal.';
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
// Auch die Vorschläge des Coachs laufen durch die Floskel-Prüfung
function coachVibe(a) {
  const bad = coachLines(a).map(t => lexLine(mkLine(t, -1, lang()), lang()).marks.filter(m => m.w >= 1).map(m => m.t)).flat();
  return bad.length ? `<p class="vchk">${bad.length === 1 ? 'Ein Vorschlag enthält' : 'Die Vorschläge enthalten'} abgegriffene Wörter: ${esc([...new Set(bad)].slice(0, 5).map(x => `„${x}“`).join(', '))}. Nimm sie als Richtung, nicht als fertige Zeile.</p>` : '';
}
function renderAnswers() {
  const s = cur(), L = s.coach || [];
  $('#answers').innerHTML = L.length ? L.map((e, i) => {
    const cl = !e.busy && e.slot ? coachLines(e.a) : [];
    const vbtn = cl.length ? `<button class="btn pri" type="button" data-x="vars" data-n="${i}">${cl.length} Vorschläge als Varianten speichern</button>` : '';
    return `<article class="ans" data-at="${e.at}"><header><b>${esc(e.t)}</b><span>${when(e.at)}</span></header><div class="md">${e.a ? md(e.a) : '<p class="think">Denkt nach …</p>'}</div>${e.busy ? '' : coachVibe(e.a)}
    <footer>${e.busy ? `<button class="btn" type="button" data-x="stop" data-n="${i}">Stopp</button>` : `${vbtn}<button class="btn" type="button" data-x="idea" data-n="${i}">In Notizen übernehmen</button><button class="btn" type="button" data-x="copy" data-n="${i}">Kopieren</button>`}</footer></article>`;
  }).join('') : '<p class="hint" style="margin-top:18px">Wähl eine Aufgabe oder tipp im Flow eine Zeile an. Der Coach sieht deinen Text samt Silben, Reimen, Klang, Messlatte und Demo-Struktur.</p>';
}
$('#p-coach').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b && !b.disabled) ask(b.dataset.k); });
$('#askForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#askQ').value.trim(); if (q) { ask('free', q); $('#askQ').value = ''; } });
$('#answers').addEventListener('click', e => {
  const b = e.target.closest('[data-x]'); if (!b) return; const s = cur(), x = s.coach[+b.dataset.n]; if (!x) return;
  if (b.dataset.x === 'stop') { x.ctrl && x.ctrl.abort(); return; }
  if (b.dataset.x === 'vars') {
    const n = addAlts(x.slot, coachLines(x.a), 'coach'); touch();
    const l = A.flat.find(y => y.slot === x.slot); b.textContent = n ? `${n} gespeichert, im Flow ansehen` : 'Schon gespeichert, im Flow ansehen'; b.dataset.x = 'goflow';
    if (l) selLine = l.i; renderFlow(); return;
  }
  if (b.dataset.x === 'goflow') { setTab('flow'); document.querySelector(`.ln[data-i="${selLine}"]`)?.scrollIntoView({ block: 'center' }); return; }
  if (b.dataset.x === 'idea') { s.ideas = (s.ideas ? s.ideas.replace(/\s*$/, '') + '\n\n' : '') + '— ' + x.t + '\n' + x.a; $('#ideas').value = s.ideas; touch(); b.textContent = 'Übernommen'; return; }
  if (b.dataset.x === 'copy') navigator.clipboard.writeText(x.a).then(() => { b.textContent = 'Kopiert'; }, () => { b.textContent = 'Kopieren nicht möglich'; });
});

/* ---------- Notizen: Schreibimpulse aus allen Ecken der Szene ---------- */
const IMP = {
  '': ['Steig mitten in einem Gespräch ein: Die erste Zeile ist eine Antwort.', 'Nenne drei Geräusche aus dem Raum deines Songs und bau eins in den Refrain.', 'Ersetze ein Gefühlswort durch eine Handlung, die das Gefühl zeigt.', 'Schreib eine Strophe nur mit Dingen, die man anfassen kann.', 'Erzähl dieselbe Geschichte aus der Sicht der anderen Person.', 'Welche Uhrzeit ist in deinem Song, welches Wetter, welche Jahreszeit?', 'Streich in jeder Zeile ein Wort. Was fehlt wirklich?', 'Nimm deine stärkste Zeile und mach sie zum Titel.', 'Zehn Titel in fünf Minuten, ohne zu bewerten.', 'Beschreib den Moment kurz bevor alles passiert ist.', 'Bau eine Zahl, eine Farbe und einen Straßennamen in eine Strophe.', 'Lass die Bridge das Gegenteil von dem behaupten, was der Refrain sagt.', 'Schreib eine Zeile nur aus einsilbigen Wörtern.', 'Schalte im Check auf den KI-Vibe: Welche markierte Zeile kannst du durch etwas wirklich Erlebtes ersetzen?'],
  metalcore: ['Schreib die Breakdown-Zeile zuerst: höchstens sechs Silben, die ein Raum zurückschreien kann.', 'Refrain-Test: Sing jede Clean-Zeile auf einem einzigen Ton. Wo bleibt dir die Luft weg, wo stolpert die Zunge?', 'Gib dem Refrain ein Wort, das du vier Takte lang halten kannst: go, home, alone, night, stay.', 'Leg einen Scream gleichzeitig unter die Zeile mit dem längsten offenen Vokal. Wird der Refrain dadurch breiter?', 'Schreib den Refrain einmal nur clean. Wo fehlt Druck? Dort läuft der Scream mit.', 'Ein einziger Wechsel als Akzent: Welche Refrainzeile wirkt allein geschrien am stärksten?', 'Die Bridge flüstert fast, damit der letzte Refrain explodiert. Welche Zeile ist leise am stärksten?', 'Der cleane Refrain sagt in einem Satz, was die Screams nur andeuten.', 'Ersetz „Dämonen“ durch das, was es wirklich ist: eine Person, eine Nacht, eine Gewohnheit.', 'Schreib eine Strophe als Nachricht, die du nie abgeschickt hast.'],
  hardcore: ['Eine Ansage in fünf Wörtern. Kein Bild, nur Haltung.', 'Wen sprichst du an? Schreib die Strophe direkt an diese Person.', 'Der Gang-Shout: zwei Wörter, die jeder im Raum kennt.', 'Worüber bist du konkret wütend? Ein Name, eine Straße, ein Datum.'],
  deathcore: ['Beschreib ein Gefühl nur mit Material: Rost, Knochen, Beton, Draht.', 'Ein Bild aus der Anatomie für etwas, das in dir passiert.', 'Schreib eine Zeile nur aus Wörtern mit k, t und p.', 'Der Breakdown bekommt eine einzige Zeile. Welche würde wehtun?'],
  trap: ['Ein Hook aus drei Wörtern. Wiederhol ihn viermal, ändere beim vierten Mal eins.', 'Ein Detail, das nur aus deinem Viertel stammen kann: Straße, Laden, Name.', 'Plan einen Flow-Wechsel: Zeile 5 in Triolen, Zeile 6 fast leer.', 'Welches Ad-lib passt nur zu dir?'],
  rap: ['Nimm das letzte Wort deiner stärksten Zeile und finde drei Wortpaare mit denselben zwei Vokalen.', 'Eine Punchline, die erst beim zweiten Hören zündet.', 'Erzähl eine Szene statt einer Lebensweisheit: wer, wo, wann.', 'Reim einmal nur im Inneren der Zeile, nicht am Ende.'],
  pop: ['Der Titel muss im Refrain zweimal vorkommen. Wo passt er am natürlichsten?', 'Schreib einen Satz, den jemand wirklich zu dir gesagt hat, wörtlich in die erste Strophe.', 'Der Pre-Chorus fragt, der Refrain antwortet.', 'Such ein Wort mit offenem Vokal für die längste Note im Refrain.'],
};
let imp = Math.floor(Math.random() * 100);
const IMPS = Object.values(IMP).flat();
function showImp() { $('#impTxt').textContent = IMPS[imp % IMPS.length]; }
$('#impNext').addEventListener('click', () => { imp++; showImp(); });

/* ---------- Felder, Tippmodus, Bereiche ---------- */
FIELDS.forEach(f => $('#' + f).addEventListener('input', () => {
  const s = cur(), v = f === 'bars' ? +$('#bars').value : $('#' + f).value;
  if (f === 'lyrics') autoVersion(s, s.lyrics);
  s[f] = v; touch();
  if (f === 'lyrics') { runAnalysis(false); if (caretLine() !== caretLi) onCaret(); else renderRadar(); nxSoon(true); return; }
  if (f === 'bpm' && s.audio && +v >= 40 && +v <= 260) { s.audio.bpm = +v; s.audio.feeling = feelingOf(+v, s.audio.mode, s.audio.range); }
  if (['lang', 'bpm', 'meter', 'bars', 'title'].includes(f)) { runAnalysis(f === 'title' ? false : true); if (tab === 'demo') renderDemo(); }
  if (f !== 'ideas') renderHead();
}));
let taps = [];
$('#tap').addEventListener('click', () => {
  const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps = []; taps.push(t); taps = taps.slice(-8);
  if (taps.length >= 3) { $('#bpm').value = Math.round((60000 * (taps.length - 1)) / (taps[taps.length - 1] - taps[0])); $('#bpm').dispatchEvent(new Event('input')); }
});
// Tippmodus (Handy): Dock weg, Kopfleiste scrollt mit, Radar klebt oben
let typT = 0; const TYPING = '#lyrics,#ideas,#title';
document.addEventListener('focusin', e => { if (e.target.matches?.(TYPING)) { clearTimeout(typT); document.body.classList.add('typing'); if (e.target.id === 'lyrics') nxSoon(false); } });
document.addEventListener('focusout', e => { if (e.target.matches?.(TYPING)) typT = setTimeout(() => document.body.classList.remove('typing'), 150); });
const mq = matchMedia('(min-width:900px)');
function setTab(t) {
  if (mq.matches && t === 'write') t = tab === 'write' ? 'flow' : tab;
  tab = t;
  $$('.dock button').forEach(b => b.setAttribute('aria-current', b.dataset.t === t ? 'page' : 'false')); $$('.panel').forEach(p => { p.hidden = p.dataset.p !== t; });
  if (t === 'write') renderEditor(); if (t === 'demo') renderDemo(); mountDeck();
  try { localStorage.setItem('textwerk.tab', t); } catch (e) { /* egal */ }
}
$('#dock').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const same = b.dataset.t === tab; setTab(b.dataset.t); if (!mq.matches && !same) window.scrollTo({ top: 0 }); });
mq.addEventListener?.('change', () => { setTab(tab); renderEditor(); mountDeck(); mountNx(); renderNx(); });

/* ---------- Start ---------- */
const saved = lsLoad(); songs = saved.songs || {}; for (const [k, v] of Object.entries(songs)) v.id = k;
if (!Object.keys(songs).length) { const s = { ...blank(), ...SAMPLE, sample: true }; songs[s.id] = s; }
curId = songs[saved.cur] ? saved.cur : Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0].id;
$('#play').innerHTML = PLAY;
try { const m = localStorage.getItem('textwerk.mode'); mode = ['klang', 'sinn'].includes(m) ? m : 'rhythm'; $$('#fmode button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.m === mode))); tab = localStorage.getItem('textwerk.tab') || 'write'; } catch (e) { tab = 'write'; }
loadSong(curId); setTab(homeTab(cur()) === 'demo' ? 'demo' : tab); status('Auf diesem Gerät gespeichert');

(async () => {
  if (!window.claude || !window.claude.use) { $('#coachOff').hidden = false; return; }
  const [db, user, smp] = await Promise.all(['db', 'user', 'sample'].map(n => window.claude.use(n).catch(() => null)));
  sampleFn = smp; if (!smp) $('#coachOff').hidden = false; else { renderRadar(); mountNx(); nxSoon(false); }
  const uid = user ? await user.id().catch(() => null) : null; if (!db || !uid) return;
  store = { col: db.collection('data/users/' + uid) }; let first = true;
  const to = setTimeout(() => status('Konto-Speicher gerade nicht erreichbar, auf diesem Gerät gesichert', 'err'), 10000);
  store.col.onSnapshot(snap => {
    if (snap.metadata.fromCache) return; clearTimeout(to); let changed = false, curChanged = false;
    if (first) {
      first = false;
      if (snap.empty) { for (const s of Object.values(songs)) if (!s.sample) dbWrite(s.id); status('Im Claude-Konto gespeichert'); return; }
      for (const [k, v] of Object.entries(songs)) if (v.sample) { delete songs[k]; changed = true; }
    }
    snap.docChanges().forEach(c => {
      const id = c.doc.id; if (c.type === 'removed') { if (id !== curId && songs[id]) { delete songs[id]; changed = true; } return; }
      const v = c.doc.data(); if (id === curId && (dirty || saving[id])) return; const loc = songs[id];
      if (!loc || (v.updated || 0) > (loc.updated || 0)) { songs[id] = { ...v, id }; changed = true; if (id === curId) curChanged = true; }
    });
    if (!songs[curId]) { curChanged = true; curId = Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]?.id; if (!curId) { const s = blank(); songs[s.id] = s; curId = s.id; } }
    if (curChanged && !busy) { loadSong(curId); if (tab === 'demo') renderDemo(); } else if (changed) renderLib();
    if (changed) { corpus = null; lsSave(); } status('Im Claude-Konto gespeichert');
  }, () => { clearTimeout(to); status('Nur auf diesem Gerät gespeichert', 'err'); });
})();
