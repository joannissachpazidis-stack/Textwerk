// Textwerk – Oberfläche, Speicher, Coach. Reine Analyse steckt in text.js und audio.js.
import { BPB, CL, INSTR, VCAT, STYLES, STYLE_IDS, REFS, SECTIONS, SCENE, styleOf, voiceOf, analyze, mkLine, klangLine, lexLine, coachLines, lineDiff, songCheck, ownRhymes, nextTarget } from './text.js';
import { tempoOf, keyOf, energyOf, feelingOf, structureOf, alignSections, numbered, LABELS } from './audio.js';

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
let selLine = -1, lastAudio = null, pr = null, mode = 'rhythm', verCmp = -1, verDel = -1, tab = 'write', openCrit = null, caretLi = -1, radarX = '', corpus = null;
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

function loadSong(id, keepAudio = false) {
  flush(); curId = id; const s = cur();
  FIELDS.forEach(f => { $('#' + f).value = s[f] ?? ''; }); $('#bars').value = String(s.bars || 2); $('#meter').value = s.meter || '4/4'; $('#lang').value = s.lang || 'en';
  $('#sampleNote').hidden = !s.sample; selLine = -1; verCmp = -1; openCrit = null; caretLi = -1; radarX = '';
  if (!keepAudio) { lastAudio = null; $('#player').hidden = true; $('#file').value = ''; }
  renderHead(); renderLib(); runAnalysis(true); renderRadar(); renderAudio(); renderAnswers(); renderVersions(); renderIdeaActs(); showImp(); lsSave();
}

/* ---------- Kopf: Titel, Song-Pills, Stil-Mischung ---------- */
const mixOf = () => (R ? [...new Set(R.secs.map(x => x.id))].map(id => STYLES[id].name).join(' + ') : '');
function renderHead() {
  const s = cur(), b = +s.bars || 2, mix = mixOf();
  $('#libTitle').textContent = (s.sample ? 'Beispiel: ' : '') + (s.title || 'Ohne Titel');
  const P = [...(mix ? [['mix', mix, false, 1]] : []), ['bpm', s.bpm ? `${s.bpm} BPM` : 'Tempo', !s.bpm], ['bars', `${s.meter || '4/4'}, ${b} ${b > 1 ? 'Takte' : 'Takt'} pro Zeile`],
    ['key', s.key || 'Tonart', !s.key], ['mood', s.mood || 'Thema', !s.mood]];
  $('#pills').innerHTML = P.map(([f, t, empty, g]) => `<button type="button" class="pill${empty ? ' unset' : g ? ' gen' : ''}" data-f="${f}"${f === 'mix' ? ' title="Stile der Abschnitte, Details im Check"' : ''}>${empty ? '+ ' : ''}${esc(t)}</button>`).join('');
}
$('#pills').addEventListener('click', e => { const p = e.target.closest('[data-f]'); if (!p) return; const f = p.dataset.f; if (f === 'mix') { setTab('check'); return; } openSheet('setSheet', '#' + f); });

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
$('#libList').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (!b) return; closeSheet(); if (b.dataset.id !== curId) { stopPr(); loadSong(b.dataset.id); } setTab('write'); });
$('#newBtn').addEventListener('click', () => {
  stopPr(); flush(); const s = blank(); for (const [k, v] of Object.entries(songs)) if (v.sample) delete songs[k];
  songs[s.id] = s; closeSheet(); loadSong(s.id); if (store) dbWrite(s.id); setTab('write'); setW('text'); $('#title').focus();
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
  renderEditor(); renderMini(); if (mixOf() !== mixShown) { mixShown = mixOf(); renderHead(); }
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
  $('#bd').innerHTML = raw.map((t, li) => {
    const l = byLi.get(li), h = hdr.get(li); let inner = esc(t), g = '';
    if (h) { const c = SECC[h.type]; inner = `<span style="--c:${c != null ? `var(--r${c})` : 'var(--mut)'}">${esc(t)}</span>`; const y = sty.get(h); g = `<b class="g hd${y ? ' y-' + y.id : ''}">${y ? STYLES[y.id].name : INSTR.has(h.type) ? '' : 'Wdh.'}</b>`; }
    else if (l) { inner = marked(t, l); g = `<b class="g${l.off != null ? ' off' : ''}" style="--c:var(--r${l.g % 6})"><i>${l.syl}</i>${l.kind !== 'n' ? `<u class="${l.kind}">${esc(l.letter)}</u>` : ''}</b>`; }
    else if (lay.has(li)) g = '<b class="g hd y-shout">Scream</b>';
    return `<div class="bl${li === caretLi ? ' cur' : ''}${h ? ' h' : ''}">${inner || '​'}${g}</div>`;
  }).join('');
  ta.scrollTop = 0; fitCheck();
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
  $$('#bd .bl.cur').forEach(x => x.classList.remove('cur')); $('#bd').children[li]?.classList.add('cur'); renderRadar();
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
function renderRadar() {
  const el = $('#radar'), li = caretLi, l = A.flat.find(x => x.li === li), h = A.secs.find(x => x.hl === li);
  const plus = `<button type="button" class="btn sm" data-rx="ins" aria-expanded="${radarX === 'ins'}">+ Abschnitt</button>`;
  let main = '', word = '', layerBtn = '';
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
    main = `<span class="num${l.off != null ? ' off' : ''}"><b>${l.syl}</b>Silben</span>${tags.map(([t, c]) => `<span class="tg ${c}">${esc(t)}</span>`).join('')}
      <span class="acts2"><button type="button" class="btn sm" data-rx="rh" aria-expanded="${radarX === 'rh'}">Reime</button><button type="button" class="btn sm" data-rx="var">Varianten</button>${layerBtn}${plus}</span>`;
  } else if (h) {
    const n = h.lines.length, avg = n ? h.lines.reduce((a, x) => a + x.syl, 0) / n : 0;
    const y = R.secs.find(x => x.sec === h);
    main = `<p><b>${esc(h.name)}</b>: ${n ? `${n} Zeilen, Ø ${num(avg)} Silben, Reimschema ${esc(h.scheme)}` : 'Wiederholung, der Text kommt vom ersten gleichnamigen Abschnitt'}${y ? `. Stil ${STYLES[y.id].name}, ${styleNote(y)}.` : ''}</p>${y ? `<button type="button" class="btn sm y-${y.id}" data-rx="sty" aria-label="Stil von ${esc(h.name)}: ${STYLES[y.id].name}. Tippen wechselt den Stil.">Stil: ${STYLES[y.id].name}</button>` : ''}${plus}`;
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
  if (k === 'sty') { const h = A.secs.find(x => x.hl === caretLi); if (h) cycleStyle(h.name); renderRadar(); return; }
  if (k === 'var' && l) { selLine = l.i; renderFlow(); setTab('flow'); requestAnimationFrame(() => document.querySelector(`.ln[data-i="${l.i}"]`)?.scrollIntoView({ block: 'center' })); return; }
  if (k === 'layer' && l) { setLine(l.li + 1, `(${l.text.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().toLocaleUpperCase(lang() === 'de' ? 'de-DE' : 'en-US')})`, l.li); return; }
  if (k === 'unlayer' && l && l.lli >= 0) { setLine(l.lli, null, l.li); return; }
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

/* ---------- Demo (Audio) ---------- */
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
  if (!t) return INSTR.has(g.label) ? `${have} Takte, instrumental` : `${have} Takte, <b>noch kein Text</b> zugeordnet`;
  if (!t.n) return `${have} Takte, Text: ${esc(t.name)}`;
  const need = t.n * per, base = `${have} Takte, Text: <b>${esc(t.name)}</b> (${t.n} Zeilen × ${per} = ${need} Takte)`;
  if (Math.abs(need - have) <= 1) return base + ', passt.';
  const fits = have % t.n === 0 ? ` ${have / t.n} Takte pro Zeile würden genau passen.` : '';
  return need < have ? base + `, ${have - need} Takte bleiben frei.${fits}` : base + `, ${need - have} Takte zu viel: kürzen oder weniger Takte pro Zeile.${fits}`;
}
function skeleton(a) { const names = numbered(a.struct); return a.struct.map((g, i) => `[${g.label === 'Refrain' && a.struct.slice(0, i).some(x => x.label === 'Refrain') ? 'Refrain' : names[i]}]`).join('\n\n') + '\n'; }
function structHTML(a) {
  if (!a.struct) return a.file ? '<p class="hint" style="margin-top:18px">Für die Struktur-Erkennung lade die Datei bitte noch einmal. Die Aufnahme muss mindestens 8 Takte lang sein.</p>' : '';
  const names = numbered(a.struct), map = alignSections(textSecs(), a.struct), T = textSecs(), total = a.struct[a.struct.length - 1].b || 1;
  const tl = a.struct.map((g, i) => `<div class="t-${esc(g.label)}" style="flex:${((g.b - g.a) / total).toFixed(4)}" title="${esc(names[i])} ${fmt(g.a)}–${fmt(g.b)}">${esc(names[i])}</div>`).join('');
  const rows = a.struct.map((g, i) => `<div class="srow"><span class="tm">${fmt(g.a)}–${fmt(g.b)}</span><label><span class="sr">Abschnitt ${i + 1}</span><select class="f" data-sl="${i}">${LABELS.map(L => `<option${L === g.label ? ' selected' : ''}>${L}</option>`).join('')}</select></label><div class="fit">${fitText(g, a, map[i] >= 0 ? T[map[i]] : null)}</div></div>`).join('');
  const empty = !(cur().lyrics || '').trim();
  return `<div class="struct"><h3>Struktur</h3><p class="hint">Automatisch erkannt. Stimmt ein Name nicht, korrigiere ihn: Die Zuordnung zu deinen Textabschnitten rechnet sofort neu.</p>
  <div class="tl" aria-label="Song-Struktur">${tl}</div><div class="ax"><span>0:00</span><span>${fmt(total)}</span></div>${rows}
  <div class="row">${empty ? '<button class="btn" type="button" id="skelHere">Gerüst in diesen Song übernehmen</button>' : ''}<button class="btn" type="button" id="skelNew">Neuen Song mit diesem Gerüst anlegen</button></div></div>`;
}
function renderAudio() {
  const s = cur(), a = lastAudio || s.audio, box = $('#aRes'); if (!a) { box.innerHTML = ''; return; } const fresh = !!lastAudio;
  const tl = bpm => (bpm < 88 ? 'langsam' : bpm < 122 ? 'mittel' : 'schnell');
  const segs = (a.segs || []).map(([x, y]) => `${fmt(x)}–${fmt(y)}`).join(', ');
  let fit = ''; const dd = A && a.bpm ? (A.stats.play * A.beats * 60) / a.bpm : 0;
  if (dd) fit = `Mit ${a.bpm} BPM und ${s.bars} ${+s.bars > 1 ? 'Takten' : 'Takt'} pro Zeile füllt dein Text etwa ${fmt(dd)} von ${fmt(a.dur)}` + (dd < a.dur * 0.6 ? '. Viel Raum für Intro, Soli oder weitere Wiederholungen.' : dd > a.dur * 1.05 ? '. Mehr Text als Musik: kürzen oder mehr Takte pro Zeile?' : '.');
  box.innerHTML = `${fresh ? '' : `<p class="hint">Gespeicherte Analyse von „${esc(a.file)}“. Lade die Datei erneut, um sie anzuhören.</p>`}
  <div class="stats"><div class="st"><b>${esc(a.bpm)} BPM</b><span>Tempo, ${tl(a.bpm)}</span><div class="half"><button type="button" data-tm="0.5" aria-label="Halbes Tempo">½</button><button type="button" data-tm="2" aria-label="Doppeltes Tempo">×2</button></div></div>
  <div class="st"><b>${esc(a.keyName)}</b><span>Tonart, Sicherheit ${esc(a.conf)}${a.conf !== 'hoch' ? `, evtl. ${esc(a.alt)}` : ''}</span></div><div class="st"><b>${fmt(a.dur)}</b><span>Länge</span></div><div class="st"><b>${esc(a.range)} dB</b><span>Dynamik-Spanne</span></div></div>
  <div class="en" aria-label="Energieverlauf">${(a.energy || []).map((v, i) => `<i class="${a.loud && a.loud[i] ? 'l' : ''}" style="height:${Math.round(v * 100)}%"></i>`).join('')}</div><div class="ax"><span>0:00</span><span>Energieverlauf, rot: laute Passagen</span><span>${fmt(a.dur)}</span></div>
  ${segs ? `<p class="hint">Laute Passagen, oft Refrain oder Höhepunkt: ${esc(segs)}</p>` : ''}
  ${structHTML(a)}
  <div class="feel"><span>Musikalisches Feeling (Schätzung)</span><h3>${esc(a.feeling)}</h3><p>${fit ? esc(fit) : 'Schreib Text, dann schätze ich ab, wie viel vom Song er füllt.'}</p></div>
  <div class="row">${fresh ? '<button class="btn pri" type="button" id="apply">Tempo, Tonart und Struktur übernehmen</button>' : ''}<button class="btn" type="button" id="toCoach">Feeling-Check im Coach</button></div>`;
}
$('#aRes').addEventListener('click', e => {
  const s = cur(), a = lastAudio || s.audio; if (!a) return;
  const t = e.target.closest('[data-tm]');
  if (t) { a.bpm = Math.round(a.bpm * +t.dataset.tm); a.feeling = feelingOf(a.bpm, a.mode, a.range); if (a === s.audio) touch(); renderAudio(); return; }
  if (e.target.id === 'apply' && lastAudio) { s.bpm = String(lastAudio.bpm); s.key = lastAudio.keyName; s.audio = JSON.parse(JSON.stringify(lastAudio)); $('#bpm').value = s.bpm; $('#key').value = s.key; touch(); renderHead(); runAnalysis(true); renderAudio(); $('#aMsg').textContent = 'Übernommen. Tempo, Tonart, Struktur und Feeling fließen jetzt in Flow, Check und Coach ein.'; }
  if (e.target.id === 'skelHere') { autoVersion(s, s.lyrics); s.lyrics = skeleton(a); $('#lyrics').value = s.lyrics; if (lastAudio) { s.bpm = String(a.bpm); s.key = a.keyName; s.audio = JSON.parse(JSON.stringify(a)); $('#bpm').value = s.bpm; $('#key').value = s.key; } touch(); renderHead(); runAnalysis(true); renderAudio(); setTab('write'); }
  if (e.target.id === 'skelNew') { flush(); const n = { ...blank(), title: (a.file || '').replace(/\.[^.]+$/, ''), lyrics: skeleton(a), bpm: String(a.bpm), key: a.keyName, meter: s.meter, audio: JSON.parse(JSON.stringify(a)) };
    for (const [k, v] of Object.entries(songs)) if (v.sample) delete songs[k]; songs[n.id] = n; loadSong(n.id, true); if (store) dbWrite(n.id); setTab('write'); $('#lyrics').focus(); }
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
  const s = cur(), bpb = BPB[s.meter] || 4, b = +s.bars || 2, sty = new Map(R.secs.map(x => [x.sec, x]));
  let o = `SONG: „${s.title || 'Ohne Titel'}“\nSprache der Lyrics: ${s.lang === 'en' ? 'Englisch' : 'Deutsch'}\n`;
  if (R.secs.length) o += `Stile der Abschnitte (Genres gemischt): ${R.secs.map(x => `${x.sec.name} ${STYLES[x.id].long}`).join(', ')}\n`;
  o += +s.bpm ? `Tempo: ${s.bpm} BPM, ${s.meter}, ${b} Takt(e) pro Zeile = ${bpb * b} Schläge ≈ ${num((bpb * b * 60) / s.bpm)} s pro Zeile\n` : 'Tempo: noch nicht angegeben\n';
  if (s.key) o += `Tonart: ${s.key}\n`; if (s.mood) o += `Thema/Stimmung laut Songwriter: ${s.mood}\n`;
  const a = lastAudio || s.audio;
  if (a) {
    o += `Audio-Analyse der Demo: ca. ${a.bpm} BPM, ${a.keyName}, Länge ${fmt(a.dur)}, Dynamik-Spanne ${a.range} dB, laute Passagen ${(a.segs || []).map(([x, y]) => fmt(x) + '–' + fmt(y)).join(', ') || '–'}, Feeling-Schätzung: ${a.feeling}\n`;
    if (a.struct) { const names = numbered(a.struct), map = alignSections(textSecs(), a.struct), T = textSecs(); o += 'Struktur der Demo: ' + a.struct.map((g, i) => `${names[i]} ${fmt(g.a)}–${fmt(g.b)} (${barsOf(g, a)} Takte${map[i] >= 0 ? `, Text: ${T[map[i]].name}` : ''})`).join(' · ') + '\n'; }
  }
  o += '\nTEXT mit automatischer Analyse (Silben, Reimgruppe, Betonung x/X, Endvokal; alles geschätzt; Text in Klammern = Ad-lib; Zeilen in GROSSBUCHSTABEN = nur Shout/Scream; „Scream gleichzeitig“ = Scream-Layer unter der Clean-Zeile, im Lyric-Sheet als (GROSSBUCHSTABEN IN KLAMMERN) darunter; sonst clean gesungen bzw. gerappt):\n';
  A.secs.forEach(sec => { const y = sty.get(sec); o += `[${sec.name}]${y ? `   (Stil: ${STYLES[y.id].long}${y.id === 'mix' && y.all ? ', alle Clean-Zeilen mit Scream gleichzeitig' : ''})` : ''}\n`; if (!sec.lines.length) o += '(Wiederholung)\n'; sec.lines.forEach(l => { const e = l.kl.end; o += `${l.text}   (${l.syl} S., ${l.letter}, ${l.pat}${e ? `, Endvokal ${s.lang === 'en' ? `in „${e.w}“` : e.v} ${CL[e.cls]}` : ''}${y && y.id === 'mix' ? `, ${VOICE[voiceOf(l, y.id, y.all)]}` : ''}${l.layer.length ? `, Scream gleichzeitig: „${l.layer.join(' ')}“` : ''}${l.kl.clus.length ? ', Konsonantenhäufung: ' + l.kl.clus.join('; ') : ''})\n`; }); });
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
  if (f === 'lyrics') { runAnalysis(false); if (caretLine() !== caretLi) onCaret(); else renderRadar(); return; }
  if (['lang', 'bpm', 'meter', 'bars', 'title'].includes(f)) { runAnalysis(f === 'title' ? false : true); if (f !== 'lang' && f !== 'title') renderAudio(); }
  if (f !== 'ideas') renderHead();
}));
let taps = [];
$('#tap').addEventListener('click', () => {
  const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps = []; taps.push(t); taps = taps.slice(-8);
  if (taps.length >= 3) { $('#bpm').value = Math.round((60000 * (taps.length - 1)) / (taps[taps.length - 1] - taps[0])); $('#bpm').dispatchEvent(new Event('input')); }
});
// Tippmodus (Handy): Dock weg, Kopfleiste scrollt mit, Radar klebt oben
let typT = 0; const TYPING = '#lyrics,#ideas,#title';
document.addEventListener('focusin', e => { if (e.target.matches?.(TYPING)) { clearTimeout(typT); document.body.classList.add('typing'); } });
document.addEventListener('focusout', e => { if (e.target.matches?.(TYPING)) typT = setTimeout(() => document.body.classList.remove('typing'), 150); });
const mq = matchMedia('(min-width:900px)');
function setTab(t) {
  if (mq.matches && t === 'write') t = tab === 'write' ? 'flow' : tab;
  tab = t;
  $$('.dock button').forEach(b => b.setAttribute('aria-current', b.dataset.t === t ? 'page' : 'false')); $$('.panel').forEach(p => { p.hidden = p.dataset.p !== t; });
  if (t === 'write') renderEditor();
  try { localStorage.setItem('textwerk.tab', t); } catch (e) { /* egal */ }
}
$('#dock').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; const same = b.dataset.t === tab; setTab(b.dataset.t); if (!mq.matches && !same) window.scrollTo({ top: 0 }); });
mq.addEventListener?.('change', () => { setTab(tab); renderEditor(); });

/* ---------- Start ---------- */
const saved = lsLoad(); songs = saved.songs || {}; for (const [k, v] of Object.entries(songs)) v.id = k;
if (!Object.keys(songs).length) { const s = { ...blank(), ...SAMPLE, sample: true }; songs[s.id] = s; }
curId = songs[saved.cur] ? saved.cur : Object.values(songs).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0].id;
$('#play').innerHTML = PLAY;
try { const m = localStorage.getItem('textwerk.mode'); mode = ['klang', 'sinn'].includes(m) ? m : 'rhythm'; $$('#fmode button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.m === mode))); tab = localStorage.getItem('textwerk.tab') || 'write'; } catch (e) { tab = 'write'; }
loadSong(curId); setTab(tab); status('Auf diesem Gerät gespeichert');

(async () => {
  if (!window.claude || !window.claude.use) { $('#coachOff').hidden = false; return; }
  const [db, user, smp] = await Promise.all(['db', 'user', 'sample'].map(n => window.claude.use(n).catch(() => null)));
  sampleFn = smp; if (!smp) $('#coachOff').hidden = false;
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
    if (curChanged && !busy) loadSong(curId); else if (changed) renderLib();
    if (changed) { corpus = null; lsSave(); } status('Im Claude-Konto gespeichert');
  }, () => { clearTimeout(to); status('Nur auf diesem Gerät gespeichert', 'err'); });
})();
