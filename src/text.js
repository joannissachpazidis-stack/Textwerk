// Textanalyse für Songtexte – reine Funktionen ohne DOM, laufen im Browser und in Node (Tests).
// Alles hier ist Heuristik: Silben, Betonung, Reime und Klang sind Schätzungen.

export const FUNC = {
  de: new Set('der die das den dem des ein eine einen einem einer eines und oder aber doch denn wenn als wie so zu zum zur im in an am auf aus bei mit nach von vor für über unter um bis durch ohne ich du er sie es wir ihr mich dich sich mir dir uns euch mein dein sein meine deine seine ist bin bist sind war hab habe hat hast nicht noch schon nur auch ja da dort hier was wer wo dass ob man mal'.split(' ')),
  en: new Set('the a an and or but if as so to of in on at by for with from up out into over i you he she it we they me him her us them my your his its our their is am are was were be been have has had do does did not no this that these those there here what who when where how than then just can will would could should im youre its dont'.split(' ')),
};
export const BPB = { '4/4': 4, '3/4': 3, '6/8': 2 }; // gefühlte Schläge pro Takt
export const CL = { o: 'offen', m: 'mittel', c: 'geschlossen' };

const PRE = { de: /^(be|ge|er|ver|zer|ent|emp|miss)(?=[^aeiouäöü])/, en: /^(a|be|de|re|un|dis|ex|en|em|pre|com|con)(?=[^aeiouy])/ };
const VOW = { de: 'aeiouäöüy', en: 'aeiouy' };
const GROUP = { de: /äu|eu|ei|ai|au|ie|ey|ay|aa|ee|oo|[aeiouäöüy]/g, en: /[aeiouy]+/g };
const norm = w => w.toLowerCase().replace(/[’']/g, '');

/* ---------- Silben, Betonung, Reime ---------- */
export function sylDe(w) { const m = w.toLowerCase().match(GROUP.de); return m ? m.length : 1; }
export function sylEn(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, ''); if (!w) return 1; if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = w.match(/[aeiouy]{1,2}/g); return Math.max(1, m ? m.length : 1);
}
export const syl = (w, lang) => (lang === 'en' ? sylEn(w) : sylDe(w));

export function stress(w, n, lang) {
  const a = Array(n).fill(0); const lw = norm(w); if (FUNC[lang].has(lw)) return a;
  let i = 0;
  if (n > 1 && PRE[lang].test(lw)) i = 1;
  if (lang === 'de' && n > 2 && /ieren$/.test(lw)) i = n - 2;
  else if (lang === 'de' && n > 1 && /(tät|ion|ie|ur|ei)$/.test(lw)) i = n - 1;
  a[Math.min(i, n - 1)] = 1; return a;
}

export function rhymeKey(word, lang) {
  let w = norm(word).replace(/[^a-zäöüß]/g, ''); if (!w) return null; let V;
  if (lang === 'de') {
    w = w.replace(/äu|eu/g, 'Y').replace(/ei|ai|ey|ay/g, 'W').replace(/ieh|ie|ih/g, 'i').replace(/ä/g, 'e').replace(/ah|aa/g, 'a').replace(/eh|ee/g, 'e').replace(/oh|oo/g, 'o').replace(/uh/g, 'u').replace(/öh/g, 'ö').replace(/üh/g, 'ü')
      .replace(/ß/g, 's').replace(/ck/g, 'k').replace(/tz/g, 'z').replace(/dt$/, 't').replace(/d$/, 't').replace(/g$/, 'k').replace(/b$/, 'p').replace(/v/g, 'f').replace(/([bcdfgklmnprstz])\1/g, '$1');
    V = 'aeiouöüyYW';
  } else {
    if (w.length > 3) w = w.replace(/([^aeiouy])e$/, '$1');
    w = w.replace(/([bcdfgklmnprstz])\1/g, '$1'); V = 'aeiouy';
  }
  const runs = [...w.matchAll(new RegExp('[' + V + ']+', 'g'))]; if (!runs.length) return w;
  let r = runs[runs.length - 1];
  if (runs.length > 1) { const tail = w.slice(r.index); if (lang === 'de' ? /^e[nrlms]?$/.test(tail) : /^(ing|er|ed|y|es|ly)$/.test(tail)) r = runs[runs.length - 2]; }
  return w.slice(r.index);
}
export function vowels(k, lang) { return k ? k.replace(new RegExp('[^' + (lang === 'de' ? 'aeiouöüyYW' : 'aeiouy') + ']', 'g'), '') : ''; }

export function secType(n) {
  n = n.toLowerCase();
  if (/pre/.test(n)) return 'Pre-Chorus'; if (/refr|chorus|hook|kehr/.test(n)) return 'Refrain'; if (/stroph|vers/.test(n)) return 'Strophe';
  if (/bridge|mittelteil/.test(n)) return 'Bridge'; if (/intro/.test(n)) return 'Intro'; if (/outro/.test(n)) return 'Outro'; if (/solo|instrumental/.test(n)) return 'Solo';
  return n.replace(/\s*\d+$/, '');
}
export const INSTR = new Set(['Intro', 'Outro', 'Solo']);

export function mkLine(text, li, lang) {
  const toks = (text.match(/[\p{L}\p{N}'’-]+/gu) || []).filter(t => /[\p{L}\p{N}]/u.test(t));
  const words = toks.map(w => { const n = syl(w, lang); return { w, n, st: stress(w, n, lang) }; });
  const end = toks.length ? toks[toks.length - 1] : ''; const key = end ? rhymeKey(end, lang) : null;
  return { text, li, words, syl: words.reduce((s, x) => s + x.n, 0), end, key, vk: vowels(key, lang), pat: words.flatMap(x => x.st).map(v => (v ? 'X' : 'x')).join(''), letter: 'x', kind: 'n', g: 0 };
}

export function parse(text, lang) {
  const secs = []; let cur = null, auto = 0;
  text.replace(/\r/g, '').split('\n').forEach((raw, li) => {
    const t = raw.trim(); const h = t.match(/^\[(.+?)\]$/);
    if (h) { cur = { name: h[1].trim(), type: secType(h[1]), lines: [] }; secs.push(cur); return; }
    if (!t) { if (cur && cur.lines.length) cur = null; return; }
    if (!cur) { auto++; cur = { name: 'Teil ' + auto, type: 'Teil ' + auto, lines: [] }; secs.push(cur); }
    cur.lines.push(mkLine(t, li, lang));
  });
  return secs;
}

export function scheme(sec) {
  const L = sec.lines; let c = 0;
  for (let i = 0; i < L.length; i++) {
    if (L[i].kind !== 'n' || !L[i].key) continue; const g = [i];
    for (let j = i + 1; j < L.length; j++) if (L[j].kind === 'n' && L[j].key === L[i].key) g.push(j);
    if (g.length > 1) { g.forEach(j => { L[j].kind = 'e'; L[j].g = c; }); c++; }
  }
  for (let i = 0; i < L.length; i++) {
    if (L[i].kind !== 'n' || !L[i].vk) continue; const g = [i];
    for (let j = i + 1; j < L.length; j++) if (L[j].kind === 'n' && L[j].vk === L[i].vk) g.push(j);
    if (g.length > 1) { g.forEach(j => { L[j].kind = 'a'; L[j].g = c; }); c++; }
  }
  const ord = {}; let k = 0;
  L.forEach(l => { if (l.kind === 'n') return; if (!(l.g in ord)) ord[l.g] = k++; const ch = String.fromCharCode(65 + ord[l.g]); l.letter = l.kind === 'e' ? ch : ch.toLowerCase(); });
  sec.scheme = L.map(l => l.letter).join(' ');
}

/* ---------- Klang ---------- */
const CLS_DE = { a: 'o', aa: 'o', o: 'o', oo: 'o', au: 'o', ai: 'o', ei: 'o', ey: 'o', ay: 'o', eu: 'o', 'äu': 'o', e: 'm', ee: 'm', 'ä': 'm', 'ö': 'm', i: 'c', ie: 'c', u: 'c', 'ü': 'c', y: 'c' };
function enCls(g, after) {
  if (/^(ee|ea|ie|ei)$/.test(g)) return 'c';
  if (g === 'i' || g === 'y') return /^(gh|nd|ld|[^aeiouy]e$)/.test(after) ? 'o' : 'c';
  if (/^(oo|ew|ue|u|ui)$/.test(g)) return 'c';
  if (/^(a|ai|ay|au|aw|o|oa|ow|ou|oi|oy)$/.test(g)) return 'o';
  return 'm';
}
const VNORM = { aa: 'a', ee: 'e', ie: 'i', oo: 'o', ai: 'ei', ey: 'ei', ay: 'ei', 'äu': 'eu' };

/** Vokal der betonten Silbe: {v, cls, at, len} – at/len beziehen sich auf das Originalwort. */
export function stressedVowel(w, st, lang) {
  const s = w.toLowerCase(); const gs = [...s.matchAll(GROUP[lang])];
  if (lang === 'en' && gs.length > 1) { const L = gs[gs.length - 1]; if (L[0] === 'e' && L.index === s.length - 1) gs.pop(); }
  if (!gs.length) return null;
  let k = st.indexOf(1); if (k < 0) k = 0; k = Math.min(k, gs.length - 1);
  const g = gs[k], v = g[0];
  return { v, cls: lang === 'de' ? CLS_DE[v] || 'm' : enCls(v, s.slice(g.index + v.length)), at: g.index, len: v.length };
}

function cons(w, lang) {
  let s = norm(w);
  if (lang === 'de') s = s.replace(/sch/g, 'S').replace(/ch/g, 'C').replace(/ck/g, 'k').replace(/ng/g, 'N').replace(/ph/g, 'f').replace(/th/g, 't').replace(/qu/g, 'kv').replace(/tz/g, 'z').replace(/ß/g, 's').replace(/([aeiouäöüy])h(?![aeiouäöüy])/g, '$1').replace(/([b-df-hj-np-tv-z])\1/g, '$1');
  else s = s.replace(/([aeiouy])gh/g, '$1').replace(/sh/g, 'S').replace(/ch/g, 'C').replace(/th/g, 'T').replace(/ph/g, 'f').replace(/ng/g, 'N').replace(/ck/g, 'k').replace(/wh/g, 'w').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/mb$/, 'm').replace(/([aeiouy])h(?![aeiouy])/g, '$1').replace(/([b-df-hj-np-tv-z])\1/g, '$1').replace(/([^aeiouy])e$/, '$1');
  return s;
}
function cruns(w, lang) {
  const s = cons(w, lang), V = VOW[lang]; let lead = 0; while (lead < s.length && !V.includes(s[lead])) lead++;
  let trail = 0; while (trail < s.length - lead && !V.includes(s[s.length - 1 - trail])) trail++;
  let inner = 0, c = 0; for (const ch of s) { if (V.includes(ch)) c = 0; else { c++; inner = Math.max(inner, c); } }
  return { lead, trail, inner, none: lead === s.length };
}
function onset(w, lang) {
  const s = w.toLowerCase();
  if (lang === 'de') { if (/^sch/.test(s)) return 'S'; if (/^s[tp]/.test(s)) return 'S' + s[1]; if (/^ch/.test(s)) return 'C'; if (/^(ph|f|v)/.test(s)) return 'f'; if (/^(z|ts)/.test(s)) return 'z'; if (/^(k|c(?=[aou])|qu)/.test(s)) return 'k'; }
  else { if (/^sh/.test(s)) return 'S'; if (/^th/.test(s)) return 'T'; if (/^ch/.test(s)) return 'C'; if (/^(ph|f)/.test(s)) return 'f'; if (/^(k|c(?=[aou])|qu)/.test(s)) return 'k'; if (/^wh/.test(s)) return 'w'; if (/^kn/.test(s)) return 'n'; }
  return /[aeiouäöüy]/.test(s[0]) ? null : s[0];
}

/** Klang einer Zeile: Vokalfarbe je Wort, Konsonantenhäufungen, Alliterationen, Binnenreime, Vokalketten. */
export function klangLine(l, lang, prevKey, dense) {
  const W = l.words, last = W.length - 1, F = FUNC[lang];
  const k = { words: W.map(() => ({})), clus: [], allit: [], inrh: [], chain: null, end: null };
  W.forEach((x, i) => { k.words[i].sv = stressedVowel(x.w, x.st, lang); k.words[i].show = x.st.includes(1) || i === last; });
  if (last >= 0) k.end = k.words[last].sv;
  const R = W.map(x => cruns(x.w, lang));
  for (let i = 0; i <= last; i++) {
    if (R[i].inner >= 5 && !R[i].none) { k.words[i].clus = true; k.clus.push(W[i].w); }
    if (i < last) { const n = R[i].trail + R[i + 1].lead; if (n >= 5 || (dense && n >= 4)) { k.words[i].clus = k.words[i + 1].clus = true; k.clus.push(W[i].w + ' ' + W[i + 1].w); } }
  }
  const by = {};
  W.forEach((x, i) => { if (F.has(norm(x.w)) || x.w.length < 3) return; const o = onset(x.w, lang); if (o) (by[o] = by[o] || []).push(i); });
  Object.values(by).forEach(ix => {
    if (ix.length < 2) return; const near = ix.filter((p, j) => ix.some((q, m) => m !== j && Math.abs(p - q) <= 3));
    if (near.length >= 2) { near.forEach(p => (k.words[p].allit = true)); k.allit.push(near.map(p => W[p].w).join(' … ')); }
  });
  const keys = W.map((x, i) => (i === last ? l.key : F.has(norm(x.w)) ? null : rhymeKey(x.w, lang)));
  for (let i = 0; i < last; i++) {
    const ki = keys[i]; if (!ki || ki.length < 2 || k.words[i].inrh) continue; const wi = norm(W[i].w);
    let p = -1; for (let j = i + 1; j <= last; j++) if (keys[j] === ki && norm(W[j].w) !== wi) { p = j; break; }
    if (p >= 0) { k.words[i].inrh = k.words[p].inrh = true; k.inrh.push(W[i].w + ' / ' + W[p].w); }
    else if (prevKey && ki === prevKey) { k.words[i].inrh = true; k.inrh.push(W[i].w + ' (auf die Zeile davor)'); }
  }
  const cnt = {}; k.words.forEach((x, i) => { if (!x.sv || F.has(norm(W[i].w))) return; const v = VNORM[x.sv.v] || x.sv.v; cnt[v] = (cnt[v] || 0) + 1; });
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (top && top[1] >= 3) k.chain = top[0];
  return k;
}

/* ---------- Gesamtanalyse ---------- */
const CLICHE = {
  de: [['herz', 'schmerz'], ['liebe', 'triebe'], ['sonne', 'wonne'], ['feuer', 'abenteuer'], ['nacht', 'gemacht'], ['tränen', 'sehnen'], ['zeit', 'ewigkeit'], ['allein', 'sein']],
  en: [['fire', 'desire'], ['heart', 'apart'], ['love', 'above'], ['heart', 'start'], ['night', 'light'], ['baby', 'maybe'], ['eyes', 'skies'], ['pain', 'rain'], ['soul', 'whole'], ['forever', 'together']],
};

export function analyze(text, lang, bpm, meter, bars) {
  const secs = parse(text, lang), flat = [], warn = [], kwarn = [], kgood = [], first = {}, beats = (BPB[meter] || 4) * (+bars || 2);
  const bases = {};
  secs.forEach(sec => {
    sec.lines.forEach(l => { l.i = flat.length; flat.push(l); });
    scheme(sec);
    // Slot-Schlüssel für Varianten: Name + Vorkommen; identische Wiederholungen teilen sich die Schlüssel
    const txt = sec.lines.map(l => l.text).join('\n'), list = (bases[sec.name] = bases[sec.name] || []);
    const same = list.find(e => e.txt === txt); sec.base = same ? same.base : sec.name + (list.length ? '~' + list.length : '');
    if (!same) list.push({ txt, base: sec.base });
    sec.lines.forEach((l, n) => { l.slot = sec.base + '#' + n; });
    if (!sec.lines.length) { sec.repeat = true; return; }
    const ref = first[sec.type]; if (!ref) { first[sec.type] = sec; return; }
    if (txt === ref.lines.map(l => l.text).join('\n')) { sec.repeat = true; return; }
    sec.lines.forEach((l, i) => {
      const r = ref.lines[i]; if (!r) return; l.ref = r.syl; const d = l.syl - r.syl;
      if (Math.abs(d) >= 2) { l.off = r.syl; warn.push({ i: l.i, t: `${sec.name}, Zeile ${i + 1}: ${l.syl} Silben – in ${ref.name} sind es ${r.syl}. Auf derselben Melodie ${d > 0 ? 'musst du Silben quetschen' : 'entstehen Lücken oder gedehnte Silben'}.` }); }
    });
    if (sec.lines.length !== ref.lines.length) warn.push({ t: `${sec.name} hat ${sec.lines.length} Zeilen, ${ref.name} hat ${ref.lines.length}.` });
  });
  if (+bpm > 0) { let k = 0; flat.forEach(l => { const d = l.syl / beats; if (d > 3 && k < 3) { k++; warn.push({ i: l.i, t: `„${l.text.slice(0, 40)}“: ${l.syl} Silben auf ${beats} Schläge – bei ${bpm} BPM sehr dicht.` }); } }); }
  const ends = new Set(flat.map(l => l.end.toLowerCase()));
  (CLICHE[lang] || []).forEach(([a, b]) => { if (ends.has(a) && ends.has(b)) warn.push({ t: `Klischee-Reim „${a} / ${b}“ – bewusst eingesetzt? Ein unerwarteter Reim bleibt eher hängen.` }); });
  const cnt = {}; let total = 0; const uniq = new Set();
  secs.forEach(sec => sec.lines.forEach(l => l.words.forEach(x => { const w = norm(x.w); total++; uniq.add(w); if (sec.type !== 'Refrain' && w.length > 2 && !FUNC[lang].has(w)) cnt[w] = (cnt[w] || 0) + 1; })));
  Object.entries(cnt).filter(e => e[1] >= 4).sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([w, n]) => warn.push({ t: `„${w}“ kommt außerhalb des Refrains ${n}× vor – Absicht oder Platzhalter?` }));

  // Klang
  let open = 0, nA = 0, nI = 0, nC = 0;
  secs.forEach(sec => {
    let prev = null;
    sec.lines.forEach((l, n) => {
      l.kl = klangLine(l, lang, prev, +bpm > 0 && l.syl / beats > 2); prev = l.key;
      if (l.kl.end && l.kl.end.cls === 'o') open++;
      const where = `${sec.name}, Z. ${n + 1}`;
      if (!sec.repeat) {
        nA += l.kl.allit.length; nI += l.kl.inrh.length; nC += l.kl.clus.length;
        l.kl.clus.forEach(c => kwarn.length < 6 && kwarn.push({ i: l.i, t: `Stolperstelle „${c}“ (${where}): viele Konsonanten am Stück – beim Singen schwer sauber zu treffen.` }));
        l.kl.allit.forEach(a => kgood.length < 8 && kgood.push({ i: l.i, t: `Alliteration (${where}): ${a}` }));
        l.kl.inrh.forEach(a => kgood.length < 8 && kgood.push({ i: l.i, t: `Binnenreim (${where}): ${a}` }));
        if (l.kl.chain) kgood.length < 8 && kgood.push({ i: l.i, t: `Vokalkette auf „${l.kl.chain}“ (${where}) – trägt die Zeile klanglich.` });
      }
    });
    if (!sec.repeat && /Refrain|Pre-Chorus/.test(sec.type)) {
      const c = sec.lines.filter(l => l.kl.end && l.kl.end.cls === 'c').length;
      if (c >= 2 && c >= sec.lines.length / 2) kwarn.unshift({ t: `${sec.name}: ${c} von ${sec.lines.length} Zeilen enden auf geschlossenem Vokal (i, ü, u). Auf langen Tönen klingen offene Vokale (a, o, au, ei) freier.` });
    }
  });

  const rhy = flat.filter(l => l.kind !== 'n').length; let playLines = 0;
  secs.forEach(s => { playLines += s.lines.length || (first[s.type] ? first[s.type].lines.length : 0); });
  const per = re => flat.reduce((s, l) => s + l.words.filter(x => re.test(x.w.toLowerCase())).length, 0);
  const P = lang === 'de'
    ? { ich: /^(ich|mich|mir|mein\w*)$/, du: /^(du|dich|dir|dein\w*)$/, wir: /^(wir|uns|unser\w*)$/ }
    : { ich: /^(i|me|my|mine|i'm|im)$/, du: /^(you|your|yours|you're|youre)$/, wir: /^(we|us|our|ours)$/ };
  return {
    secs, flat, warn, kwarn, kgood, beats, first,
    stats: {
      lines: flat.length, avg: flat.length ? flat.reduce((s, l) => s + l.syl, 0) / flat.length : 0,
      rhyme: flat.length ? Math.round((100 * rhy) / flat.length) : 0, vocab: total ? Math.round((100 * uniq.size) / total) : 0, words: total,
      play: playLines, dur: +bpm > 0 ? (playLines * beats * 60) / bpm : 0, pers: { ich: per(P.ich), du: per(P.du), wir: per(P.wir) },
      open: flat.length ? Math.round((100 * open) / flat.length) : 0, allit: nA, inrh: nI, clus: nC,
    },
  };
}

/* ---------- Varianten & Versionen ---------- */
/** Liedzeilen aus einer Coach-Antwort herausziehen (Zeilen mit Silbenzahl in Klammern). */
export function coachLines(t) {
  const out = [];
  for (const raw of String(t || '').split('\n')) {
    const l = raw.trim().replace(/^([-*•]|\d+[.)])\s*/, '').replace(/\*\*/g, '');
    const m = l.match(/^(.*?)\s*\((\d+)\s*(?:S\.?|Silben|silben|syl\w*)?\)/); if (!m) continue;
    let c = m[1]; const q = [...c.matchAll(/[„“"»«]([^„“"»«]{3,})[“”"«»]/g)];
    if (q.length) c = q[q.length - 1][1]; else if (c.includes(':')) c = c.slice(c.lastIndexOf(':') + 1); else if (/^[\p{L} ]{3,25}\s[–—-]\s/u.test(c)) c = c.replace(/^[^–—-]+[–—-]\s*/u, '');
    c = c.trim().replace(/^[„“"'»«]+|[„“"'»«]+$/g, '').replace(/\s*[–—-]\s*$/, '').trim();
    if (c.length >= 3 && c.length <= 140 && /\p{L}/u.test(c) && !out.includes(c)) out.push(c);
  }
  return out.slice(0, 8);
}

/** Zeilenweiser Vergleich (LCS): ['=',z] gleich, ['-',z] nur in a, ['+',z] nur in b. */
export function lineDiff(a, b) {
  const A = a.split('\n'), B = b.split('\n'), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const o = []; let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { o.push(['=', A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) o.push(['-', A[i++]]); else o.push(['+', B[j++]]); }
  while (i < n) o.push(['-', A[i++]]); while (j < m) o.push(['+', B[j++]]);
  return o;
}
