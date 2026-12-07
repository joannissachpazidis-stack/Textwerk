// Textanalyse für Songtexte – reine Funktionen ohne DOM, laufen im Browser und in Node (Tests).
// Alles hier ist Heuristik: Silben, Betonung, Reime, Klang, Sinn und Stil-Werte sind Schätzungen.

export const FUNC = {
  de: new Set('der die das den dem des ein eine einen einem einer eines und oder aber doch denn wenn als wie so zu zum zur im in an am auf aus bei mit nach von vor für über unter um bis durch ohne ich du er sie es wir ihr mich dich sich mir dir uns euch mein dein sein meine deine seine ist bin bist sind war hab habe hat hast nicht noch schon nur auch ja da dort hier was wer wo dass ob man mal'.split(' ')),
  en: new Set('the a an and or but if as so to of in on at by for with from up out into over i you he she it we they me him her us them my your his its our their is am are was were be been have has had do does did not no this that these those there here what who when where how than then just can will would could should im youre its dont'.split(' ')),
};
export const BPB = { '4/4': 4, '3/4': 3, '6/8': 2 }; // gefühlte Schläge pro Takt
export const CL = { o: 'offen', m: 'mittel', c: 'geschlossen' };

const PRE = { de: /^(be|ge|er|ver|zer|ent|emp|miss)(?=[^aeiouäöü])/, en: /^(a|be|de|re|un|dis|ex|en|em|pre|com|con|mis)(?=[^aeiouy])/ };
// Englisch „a-“ ist nur dann unbetonte Vorsilbe, wenn danach ein echter Silbenanfang kommt: a-way, a-cross, at-tack, aber an-ger, af-ter, an-them
const EN_ONSET = /^(?:([bcdfghjklmnpqrstvwxz])\1?|[bcdfgkpt][rl]|s[cklmnptw]|sh|th|wh|qu)[aeiouy]/;
const VOW = { de: 'aeiouäöüy', en: 'aeiouy' };
const GROUP = { de: /äu|eu|ei|ai|au|ie|ey|ay|aa|ee|oo|[aeiouäöüy]/g, en: /[aeiouy]+/g };
const norm = w => w.toLowerCase().replace(/[’']/g, '');

/* ---------- Silben, Betonung, Reime ---------- */
export function sylDe(w) { const m = w.toLowerCase().match(GROUP.de); return m ? m.length : 1; }
export function sylEn(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, ''); if (!w) return 1; if (w.length <= 3) return 1;
  w = w.replace(/([aeiouy])les?$/, '$1l').replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, '').replace(/^y/, ''); // smile, whole: stummes e
  const m = w.match(/[aeiouy]{1,2}/g); return Math.max(1, m ? m.length : 1);
}
export const syl = (w, lang) => (lang === 'en' ? sylEn(w) : sylDe(w));

export function stress(w, n, lang) {
  const a = Array(n).fill(0); const lw = norm(w); if (FUNC[lang].has(lw)) return a;
  let i = 0;
  if (n > 1 && PRE[lang].test(lw) && !(lang === 'en' && (/^under/.test(lw) || (lw[0] === 'a' && !EN_ONSET.test(lw.slice(1)))))) i = 1;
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
  if (/post/.test(n)) return 'Post-Chorus'; if (/pre/.test(n)) return 'Pre-Chorus'; if (/breakdown|break\b/.test(n)) return 'Breakdown';
  if (/refr|chorus|hook|kehr/.test(n)) return 'Refrain'; if (/stroph|vers|part\b/.test(n)) return 'Strophe';
  if (/bridge|mittelteil/.test(n)) return 'Bridge'; if (/intro/.test(n)) return 'Intro'; if (/outro/.test(n)) return 'Outro'; if (/solo|instrumental/.test(n)) return 'Solo';
  return n.replace(/\s*\d+$/, '');
}
export const INSTR = new Set(['Intro', 'Outro', 'Solo']);

/** Eine Zeile zerlegen. Text in (Klammern) gilt als Ad-lib/Backing und zählt nicht zu Silben, Betonung und Reim. Eine Zeile in GROSSBUCHSTABEN gilt als Shout (caps). */
const isCaps = t => /\p{Lu}[^]*\p{Lu}/u.test(t) && !/\p{Ll}/u.test(t);
/** Silben einer Scream-Layer-Zeile */
export const layerSyl = (l, lang) => l.layer.reduce((s, w) => s + syl(w, lang), 0);
export function mkLine(text, li, lang) {
  const toks = [], ad = []; let depth = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}'’-]+|[()]/gu)) {
    if (m[0] === '(') { depth++; continue; } if (m[0] === ')') { depth = Math.max(0, depth - 1); continue; }
    if (!/[\p{L}\p{N}]/u.test(m[0])) continue;
    if (depth) ad.push(m[0]); else toks.push({ w: m[0], at: m.index });
  }
  const words = toks.map(({ w, at }) => { const n = syl(w, lang); return { w, at, n, st: stress(w, n, lang) }; });
  const end = toks.length ? toks[toks.length - 1].w : ''; const key = end ? rhymeKey(end, lang) : null;
  const plain = text.replace(/\([^)]*\)/g, ''), caps = isCaps(plain); // GROSSBUCHSTABEN = geschrien
  // (GROSSBUCHSTABEN in Klammern) = Scream gleichzeitig zur Zeile, als Layer unter der Clean-Melodie
  const layer = [...text.matchAll(/\(([^)]*)\)/g)].filter(m => isCaps(m[1])).flatMap(m => m[1].match(/[\p{L}\p{N}'’-]+/gu) || []).filter(w => /[\p{L}\p{N}]/u.test(w));
  return { text, li, words, ad, caps, layer, lli: -1, syl: words.reduce((s, x) => s + x.n, 0), end, key, vk: vowels(key, lang), pat: words.flatMap(x => x.st).map(v => (v ? 'X' : 'x')).join(''), letter: 'x', kind: 'n', g: 0 };
}

export function parse(text, lang) {
  const secs = []; let cur = null, auto = 0;
  text.replace(/\r/g, '').split('\n').forEach((raw, li) => {
    const t = raw.trim(); const h = t.match(/^\[(.+?)\]$/);
    if (h) { cur = { name: h[1].trim(), type: secType(h[1]), lines: [], hl: li }; secs.push(cur); return; }
    if (!t) { if (cur && cur.lines.length) cur = null; return; }
    const l = mkLine(t, li, lang);
    if (!l.words.length) { const p = cur && cur.lines[cur.lines.length - 1]; if (p) { p.ad.push(...l.ad); if (l.layer.length) { p.layer.push(...l.layer); p.lli = li; } } return; } // reine Ad-lib-Zeile, (GROSSBUCHSTABEN) = Scream-Layer
    if (!cur) { auto++; cur = { name: 'Teil ' + auto, type: 'Teil ' + auto, lines: [], hl: -1 }; secs.push(cur); }
    cur.lines.push(l);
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
// Wörter, deren Vokal die Schreibung verschleiert: love, blood, come (ʌ, mittel), move, lose (uː, geschlossen), heart (ɑː, offen)
const EN_CLS = Object.fromEntries([
  ...'love above glove dove shove blood flood come become some done none one son won front month wonder mother brother other nothing money young touch enough tongue'.split(' ').map(w => [w, 'm']),
  ...'move prove lose whose do to two who through'.split(' ').map(w => [w, 'c']), ...'heart hearth'.split(' ').map(w => [w, 'o']),
]);
function enCls(g, after) {
  if (g === 'ie' && /^(s|d)?$/.test(after)) return 'o'; // die, lies, cried
  if (g === 'ea' && /^r[^aeiouy]/.test(after)) return 'm'; // learn, earth, heard
  if (/^(ee|ea|ie|ei)$/.test(g)) return 'c';
  if (g === 'e' && after[0] === 'w') return 'c'; // new, few, threw
  if (g === 'i' || g === 'y') return !after || /^(gh|nd|ld|[^aeiouy]e$|[^aeiouy]es$|[^aeiouy]ed$|s$|d$)/.test(after) ? 'o' : 'c'; // sky, night, find, smile, cries
  if (g === 'u') return !after || /^[^aeiouy]e$/.test(after) ? 'c' : 'm'; // run, under, burn: mittel; rude, tune: geschlossen
  if (/^(oo|ew|ue|ui)$/.test(g)) return 'c';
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
  const ex = lang === 'en' ? EN_CLS[s] || EN_CLS[s.replace(/(e?s|'s|ed)$/, '')] : null;
  return { v, cls: ex || (lang === 'de' ? CLS_DE[v] || 'm' : enCls(v, s.slice(g.index + v.length))), at: g.index, len: v.length };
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
  // Endvokal mit Wort: Im Englischen sagt die Schreibung wenig über den Klang (night ist offen, obwohl dort ein i steht)
  if (last >= 0 && k.words[last].sv) k.end = { ...k.words[last].sv, w: W[last].w };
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

/* ---------- Vokalfolgen: mehrsilbige Reime und Reimdichte ---------- */
// Jede Silbe wird auf einen Vokal-Laut abgebildet; '@' ist ein unbetonter Murmelvokal (-e, -en, -er, be-, ge- …).
const DE_V = { äu: 'Y', eu: 'Y', ei: 'W', ai: 'W', ey: 'W', ay: 'W', au: 'U', ie: 'i', aa: 'a', ee: 'e', oo: 'o', ä: 'e', y: 'ü' };
function vseqDe(s) {
  const gs = [...s.matchAll(GROUP.de)], out = gs.map(g => DE_V[g[0]] || g[0]);
  if (gs.length > 1) {
    const L = gs[gs.length - 1];
    if (L[0] === 'e' && /^(n|r|l|m|s|t|nd|rn|ln|rs|ns)?$/.test(s.slice(L.index + 1))) out[out.length - 1] = '@';
    if (gs[0][0] === 'e' && /^(be|ge|ver|zer|er)(?=[^aeiouäöü])/.test(s)) out[0] = '@';
  }
  return out;
}
// Englisch: grobe Aussprache-Regeln plus Ausnahmen für häufige Wörter
const EN_X = {
  love: 'UH', above: ['@', 'UH'], glove: 'UH', shove: 'UH', come: 'UH', some: 'UH', done: 'UH', none: 'UH', one: 'UH', once: 'UH', become: ['IH', 'UH'], someone: ['UH', 'UH'],
  have: 'AE', give: 'IH', live: 'IH', move: 'UU', prove: 'UU', lose: 'UU', whose: 'UU', do: 'UU', to: 'UU', two: 'UU', who: 'UU', you: 'UU', your: 'OR', youre: 'OR',
  are: 'AR', were: 'ER', there: 'EH', where: 'EH', their: 'EH', theyre: 'EH', here: 'IR', the: '@', a: '@', of: 'UH', what: 'UH', was: 'UH', from: 'UH',
  could: 'UU', would: 'UU', should: 'UU', said: 'EH', says: 'EH', again: ['@', 'EH'], been: 'IH', eye: 'AI', eyes: 'AI', i: 'AI', im: 'AI', ive: 'AI', id: 'AI',
  dont: 'OU', wont: 'OU', cant: 'AE', aint: 'EI', dead: 'EH', head: 'EH', bread: 'EH', breath: 'EH', heart: 'AR', heard: 'ER', learn: 'ER', earth: 'ER', great: 'EI', break: 'EI',
  friend: 'EH', friends: 'EH', blood: 'UH', flood: 'UH', door: 'OR', floor: 'OR', four: 'OR', pour: 'OR', soul: 'OU', though: 'OU', through: 'UU', thought: 'AO', brought: 'AO',
  fought: 'AO', caught: 'AO', enough: ['@', 'UH'], tough: 'UH', rough: 'UH', touch: 'UH', young: 'UH', own: 'OU', known: 'OU', grown: 'OU', shown: 'OU', blown: 'OU', thrown: 'OU',
  tonight: ['@', 'AI'], today: ['@', 'EI'], tomorrow: ['@', 'O', 'OU'], together: ['@', 'EH', '@'], forever: ['@', 'EH', '@'], before: ['IH', 'OR'], inside: ['IH', 'AI'],
  outside: ['AU', 'AI'], myself: ['AI', 'EH'], yourself: ['OR', 'EH'], about: ['@', 'AU'], around: ['@', 'AU'], because: ['IH', 'AO'], never: ['EH', '@'], every: ['EH', 'II'],
  bowl: 'OU', gone: 'O', want: 'O', watch: 'O', war: 'OR', warm: 'OR', word: 'ER', words: 'ER', world: 'ER', work: 'ER', worse: 'ER', worth: 'ER', worst: 'ER', alone: ['@', 'OU'], away: ['@', 'EI'],
};
const EN_LONG = { a: 'EI', e: 'II', i: 'AI', o: 'OU', u: 'UU', y: 'AI' }, EN_LONG_R = { a: 'EH', e: 'IR', i: 'AI', o: 'OR', u: 'UU', y: 'AI' }, EN_SHORT = { a: 'AE', e: 'EH', i: 'IH', o: 'O', u: 'UH', y: 'IH' };
function vseqEn(s) {
  if (EN_X[s]) return [].concat(EN_X[s]);
  const gs = [...s.matchAll(/[aeiouy]+/g)].map(m => ({ g: m[0], at: m.index }));
  if (gs.length && gs[0].at === 0 && gs[0].g.length > 1 && gs[0].g[0] === 'y') { gs[0].g = gs[0].g.slice(1); gs[0].at = 1; } // y als Konsonant: you, yes
  let magic = null; // stummes e macht den Vokal davor lang: made, fire, named
  if (gs.length > 1) {
    const L = gs[gs.length - 1], P = gs[gs.length - 2], tail = s.slice(L.at + 1), mid = s.slice(P.at + P.g.length, L.at);
    if (L.g === 'e' && /^(|s|d)$/.test(tail) && P.g.length === 1 && /^([^aeiouy]|th)$/.test(mid)) magic = { P, r: mid === 'r' };
    if (L.g === 'e' && (tail === '' || (tail === 's' && !/(s|z|x|sh|ch|g|c)$/.test(s.slice(0, L.at))) || (tail === 'd' && !/[td]$/.test(s.slice(0, L.at))))) gs.pop();
  }
  const multi = gs.length > 1;
  return gs.map((x, k) => {
    const g = x.g, after = s.slice(x.at + g.length), last = k === gs.length - 1;
    if (magic && x === magic.P) return (magic.r ? EN_LONG_R : EN_LONG)[g] || 'EH';
    if (g.length === 1 && /^[tsc]ion/.test(after)) return EN_LONG[g] === 'AI' ? 'IH' : EN_LONG[g];
    if (multi && last && /^(io|ia|ou|e|a)$/.test(g) && /^(n|ns|s|l|ls|r|rs|d|st)?$/.test(after) && !(g === 'a' && after)) return '@';
    if (g === 'i' && after.startsWith('gh')) return 'AI';
    if (/^(ee|ea)$/.test(g)) return after.startsWith('r') ? 'IR' : 'II';
    if (g === 'ei') return 'II';
    if (g === 'ie') return !after && !multi ? 'AI' : 'II';
    if (/^(ai|ay)$/.test(g)) return after.startsWith('r') ? 'EH' : 'EI';
    if (g === 'ey') return multi && last ? 'II' : 'EI';
    if (g === 'au') return 'AO';
    if (g === 'oa') return 'OU';
    if (/^(oo|ue|ui|eu)$/.test(g)) return after.startsWith('r') ? 'OR' : 'UU';
    if (/^(oi|oy)$/.test(g)) return 'OI';
    if (g === 'ou') return /^ld/.test(after) ? 'UU' : 'AU';
    if (g === 'e') { if (/^w/.test(after)) return 'UU'; if (/^r(?![aeiouy])/.test(after)) return 'ER'; if (!multi && !after) return 'II'; return 'EH'; }
    if (g === 'a') { if (multi && x.at === 0 && /^([^aeiouy][aeiouy]|w)/.test(after)) return '@'; if (/^r/.test(after)) return 'AR'; if (/^(ll|lk|lt|w)/.test(after)) return 'AO'; return 'AE'; }
    if (g === 'i') { if (/^(nd|ld)/.test(after)) return 'AI'; if (/^r(?![aeiouy])/.test(after)) return 'ER'; return 'IH'; }
    if (g === 'o') {
      if (/^w/.test(after)) return /^ws?$/.test(after) && !/^(now|how|wow|cow|vow|brow|plow|chow)s?$/.test(s) ? 'OU' : 'AU';
      if (/^(ld|lt|ll)/.test(after)) return 'OU'; if (/^r/.test(after)) return 'OR'; if (!after) return 'OU'; return 'O';
    }
    if (g === 'u') return /^r(?![aeiouy])/.test(after) ? 'ER' : 'UH';
    if (g === 'y') return !multi ? 'AI' : last ? 'II' : 'IH';
    return EN_SHORT[g[0]] || 'EH';
  });
}
/** Vokal-Laute eines Wortes, eine Silbe pro Eintrag. */
export function vseq(w, lang) {
  const s = norm(w).replace(lang === 'en' ? /[^a-z]/g : /[^a-zäöüß]/g, ''); if (!s) return [];
  return lang === 'en' ? vseqEn(s) : vseqDe(s);
}

/**
 * Reimdichte (angelehnt an Malmi u. a., „DopeLearning“): Für jedes Inhaltswort die längste Folge gleicher Vokale,
 * die an seinem Ende aufhört und an einem anderen Wortende in den 15 Silben davor ebenfalls – über Wortgrenzen hinweg.
 * d = Mittelwert über alle Inhaltswörter; multi = Stellen mit mindestens zwei gleichen vollen Vokalen (Mehrsilber).
 */
export function rhymeDensity(lines, lang) {
  const V = [], E = [];
  lines.forEach(l => l.words.forEach(x => {
    const s = vseq(x.w, lang); if (!s.length) return; s.forEach(v => V.push(v));
    E.push({ e: V.length - 1, n: norm(x.w), i: l.i, w: x.w, f: FUNC[lang].has(norm(x.w)) });
  }));
  let sum = 0, cnt = 0; const multi = [];
  E.forEach((we, k) => {
    if (we.f) return; cnt++; let best = 0, bj = -1;
    for (let j = k - 1; j >= 0 && we.e - E[j].e <= 15; j--) {
      const o = E[j]; if (o.f || o.n === we.n || o.e === we.e) continue;
      let a = we.e, b = o.e, c = 0;
      while (b >= 0 && a > o.e && V[a] === V[b]) { if (V[a] !== '@') c++; a--; b--; }
      if (c > best) { best = c; bj = j; }
    }
    sum += best; if (best >= 2) multi.push({ i: we.i, w: we.w, to: E[bj].w, j: E[bj].i, n: best });
  });
  return { d: cnt ? sum / cnt : 0, multi, n: cnt };
}

/** Harte Anlaute auf betonten Silben (p, t, k, b, d, g …) und Anteil einsilbiger Inhaltswörter. */
export function punchOf(lines, lang) {
  let st = 0, pl = 0, mono = 0;
  lines.forEach(l => l.words.forEach(x => {
    const k = x.st.indexOf(1); if (k < 0) return;
    const s = x.w.toLowerCase(), gs = [...s.matchAll(GROUP[lang])]; if (!gs.length) return;
    const g = gs[Math.min(k, gs.length - 1)], prev = k > 0 && gs[k - 1] ? gs[k - 1].index + gs[k - 1][0].length : 0;
    st++; if (x.n === 1) mono++;
    if ((lang === 'de' ? /[ptkbdgqxz]|c(?![hei])/ : /[ptkbdgqx]|c(?![hei])/).test(s.slice(prev, g.index))) pl++;
  }));
  return { plos: st ? pl / st : 0, mono: st ? mono / st : 0, n: st };
}

/* ---------- Sinn & KI-Vibe ---------- */
const RX = s => new RegExp('^(?:' + s.trim().split(/\s+/).join('|') + ')$', 'u');
// Wortlisten: ai = typisch für generierte Texte, mild = abgegriffen, abs = abstrakt, emo = benanntes Gefühl,
// pers = Verben, mit denen Abstraktes „handelt“, con = Dinge und Orte, num = Zahlen, Tage, Monate.
export const LEX = {
  de: {
    ai: RX(`flüster\\w* echo\\w* sternen\\w* neon\\w* samt\\w* phönix ewigkeit\\w* unendlich\\w* grenzenlos\\w* symphonie\\w* sinfonie\\w* labyrinth\\w* kaleidoskop\\w* silhouette\\w*
      schwerelos\\w* zeitlos\\w* entfach\\w* schimmer\\w* funkel\\w* magie magisch\\w* mondlicht\\w* dunkelheit firmament\\w* ozean\\w* seelen\\w* sternenstaub mystisch\\w* ätherisch\\w*`),
    mild: RX(`schatten\\w* scherben zerbroch\\w* glut asche flamme\\w* horizont\\w* herzschlag\\w* abgrund\\w* leere seele sehnsucht dämon\\w* ketten narbe\\w* sturm stürme
      flügel\\w* wunder träume traum sterne finsternis`),
    abs: RX(`liebe hoffnung freiheit wahrheit sehnsucht schmerz\\w* angst ängste trauer glück leid seele\\w* traum träume ewigkeit schicksal zukunft vergangenheit sinn leben tod hass
      mut kraft stärke frieden chaos leere dunkelheit finsternis zeit gefühl\\w* gedanke\\w* erinnerung\\w* wut verzweiflung einsamkeit vertrauen existenz realität wahnsinn
      unendlichkeit glaube\\w* qual\\w* sünde\\w* erlösung macht stille hölle`),
    emo: RX(`traurig\\w* glücklich\\w* einsam\\w* wütend\\w* verzweifelt\\w* verletzt\\w* verloren\\w* ängstlich\\w* hilflos\\w* gebrochen\\w* enttäuscht\\w* unglücklich\\w*
      depressiv\\w* hoffnungslos\\w* leer leeres leerer leeren`),
    pers: RX(`flüstert\\w* schreit schreien ruft rufen singt singen tanzt tanzen weint weinen spricht sprechen atmet atmen haucht umarmt umarmen küsst lächelt erwacht frisst`),
    con: RX(`auto\\w* bahn\\w* bus zug züge straße\\w* ampel\\w* tankstelle\\w* küche\\w* tisch\\w* stuhl bett\\w* sofa couch fenster tür\\w* treppe\\w* treppenhaus flur keller
      dach\\w* balkon garten wand wände boden decke spiegel\\w* handy\\w* telefon\\w* display bildschirm laptop radio\\w* fernseher lampe\\w* kerze\\w* feuerzeug\\w*
      zigarette\\w* kippe\\w* glas gläser flasche\\w* bier\\w* kaffee\\w* tee wein\\w* brot teller messer gabel löffel jacke\\w* mantel schuh\\w* hemd shirt hoodie mütze ring
      schlüssel\\w* tasche\\w* koffer rucksack zimmer wohnung\\w* hof park parkplatz kiosk supermarkt späti bahnhof\\w* gleis\\w* brücke\\w* fluss see meer strand wald feld
      berg\\w* regen schnee nebel asphalt beton rost staub knochen zähne haut hände hand finger nacken lunge\\w* rippen bauch kiefer stirn taxi kühlschrank sneaker\\w*
      zahnbürste aschenbecher\\w* parka laken tapete\\w* kassette\\w* vinyl lautsprecher\\w* kopfhörer\\w* mikro\\w* bühne\\w* proberaum\\w* van hotel\\w* motel bar club\\w*
      kneipe\\w* schule\\w* büro\\w* krankenhaus\\w* friedhof\\w* kirche\\w* zigaretten pille\\w* tabletten spritze\\w* rasierklinge\\w* nadel\\w* kette\\w* uhr`),
    num: RX(`zwei drei vier fünf sechs sieben acht neun zehn elf zwölf zwanzig dreißig vierzig fünfzig hundert tausend montag\\w* dienstag\\w* mittwoch\\w* donnerstag\\w*
      freitag\\w* samstag\\w* sonntag\\w* januar februar märz april juni juli august september oktober november dezember silvester`),
    sim: /(^|[^\p{L}])wie (ein|eine|einen|einem|einer)(?![\p{L}])/giu,
  },
  en: {
    ai: RX(`whisper\\w* echo echoes echoed echoing shatter\\w* ignit\\w* embrac\\w* tapestr\\w* symphon\\w* neon velvet crimson ember\\w* solace ethereal linger\\w* cascad\\w*
      beacon\\w* resilien\\w* journey\\w* realm\\w* testament kaleidoscope\\w* labyrinth\\w* serenade\\w* enigma\\w* celestial luminous radiant unravel\\w* unspoken
      silhouette\\w* starlight moonlight stardust dreamscape\\w* euphori\\w* serenity wildfire\\w* phoenix eternity infinite everlasting`),
    mild: RX(`horizon\\w* endless eternal fleeting fragile heartbeat\\w* destiny fate shadow\\w* darkness ashes flame\\w* scars soul souls melody chains demons storm\\w* wings
      dreams tears abyss void stars hollow bleed bleeding drown drowning suffocat\\w* venom poison\\w* plague wolves sinners saints throne crown sacrifice inferno oblivion`),
    abs: RX(`love hope freedom truth pain fear sorrow grief joy happiness soul souls dream dreams destiny fate future past life death hate hatred courage strength weakness
      peace chaos emptiness darkness time feelings thoughts memories memory rage despair loneliness trust faith existence reality madness eternity glory power purpose
      meaning misery agony sin salvation redemption silence hell`),
    emo: RX(`sad sadness happy lonely angry hopeless hurt broken empty lost numb afraid scared helpless depressed miserable heartbroken devastated`),
    pers: RX(`whisper whispers whispered screams calls sings dances cries speaks breathes weeps embraces holds kisses smiles wakes`),
    con: RX(`car cars bus train street streets road highway kitchen table chair bed couch sofa window windows door doors stairs stairwell hallway basement roof porch garden
      yard wall walls floor ceiling mirror phone phones screen laptop radio tv lamp candle lighter cigarette cigarettes glass bottle bottles beer coffee tea wine bread plate
      knife fork spoon jacket coat shoes sneakers shirt hoodie ring keys bag suitcase backpack room apartment house park bench store parking station bridge river lake sea
      beach forest field mountain rain snow fog asphalt concrete rust dust bones teeth skin hands fingers lungs ribs jaw motel hotel bar club van truck cab taxi subway
      bathroom sink fridge pillow sheets ashtray tape vinyl speakers headphones stage school office hospital church graveyard pills needle razor watch`),
    num: RX(`two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand monday mondays tuesday wednesday thursday friday fridays
      saturday sunday january february april june july august september october november december oclock`),
    sim: /(^|[^\p{L}])like (a|an)(?![\p{L}])/giu,
  },
};
const EN_VAGUE = new Set('heart hearts mind world way life side fault own eyes head name time place best last first only'.split(' '));
const PRX = s => new RegExp('(^|[^\\p{L}\\p{N}])(' + s + ')(?![\\p{L}\\p{N}])', 'giu');
// Fertige Floskeln mit Gewicht (3 = klingt sofort nach Baukasten, 1 = Genre-Standard, abgenutzt)
const PHR = {
  de: [
    ['aus der asche|wie (ein )?phönix', 3], ['herz aus (gold|stein|glas)', 3], ['(die |meine |unsere |alle )?ketten (sprengen|brechen|zerreißen|gesprengt)', 3],
    ['feuer in (mir|uns|meinem herzen|deinen augen)', 3], ['seele (brennt|in flammen|schreit|blutet)', 3], ['hand in hand', 2], ['(gemeinsam|zusammen) sind wir', 3],
    ['wir sind (unbesiegbar|unzerbrechlich|unsterblich|eins|das feuer)', 3], ['(niemals|nie) aufgeben|gib niemals auf', 3], ['unter (den|dem) sternen\\p{L}*', 2],
    ['im neonlicht', 3], ['tanz\\p{L}* im regen', 3], ['(meine|innere|inneren|unsere) dämonen', 2], ['die stimmen in meinem kopf', 2], ['das gewicht der welt', 3],
    ['in einer welt (voller|aus|in der|ohne)', 3], ['hier stehe? ich', 2], ['zerbrochene\\p{L}* (träume|herz\\p{L}*|flügel)', 3], ['stumme\\p{L}* schrei\\p{L}*', 3],
    ['(endlose|ewige)\\p{L}* nacht', 2], ['kein (weg )?zurück', 2], ['mein flow|meine (reime|bars|zeilen) (sind|ist)', 2], ['am mic(ro)?', 2],
    ['(von )?ganz unten|auf dem weg nach oben', 2], ['feuer und flamme', 3], ['bis ans ende der welt', 3], ['die welt gehört (uns|mir)', 2], ['für immer und ewig', 2],
    ['(die )?zeit (steht|stand|bleibt) (still|stehen)', 3], ['durch die (dunkelheit|finsternis)', 3], ['(verloren|allein) in der (dunkelheit|leere|finsternis)', 3],
    ['licht (in|am ende) (der|des) (dunkelheit|tunnels)', 3], ['ich kann nicht (mehr )?atmen', 1], ['in tausend (stücke|scherben)', 2],
    ['(mein|dein) herz (bricht|zerbricht|blutet|brennt)', 2], ['reiß\\p{L}* mich (in stücke|auseinander)', 1], ['der sturm in mir|ruhe vor dem sturm', 2],
    ['ein schatten (meiner|seiner|ihrer) selbst', 3], ['flügel ausbreiten|breite meine flügel', 3], ['tief in mir', 1],
  ],
  en: [
    ['(rise )?from the ashes|like a phoenix', 3], ['heart of (gold|stone|glass)', 3], ['set (me|us|you) free', 2], ['break(ing)? (the|these|my|our|your) chains', 3],
    ['lights? (in|of) the dark(ness)?', 3], ['danc(e|ing) (in|with) the (rain|flames|stars|shadows|fire)', 3], ["(we|i)('ll| will)? never (fall|give up|surrender|back down|be broken)", 3],
    ['together we (stand|rise|fight|are)', 3], ['hand in hand', 2], ['chas(e|ing) (my |the |our |your )?dreams?', 3], ['find (my|our) way', 2], ['stand(ing)? tall', 2],
    ['against all odds', 3], ['(the )?fire (inside|within)', 3], ['demons (inside|within)|(inner|my|our) demons', 2], ['shattered (dreams|heart|pieces|glass|soul)', 3],
    ['neon (lights?|signs?|glow|dreams?)', 3], ['under the (stars|moonlight|neon)', 2], ['city lights', 2], ['endless (night|sky|road)', 2], ['midnight (sky|hour|city|rain)', 2],
    ['silent (screams?|tears)', 3], ['broken wings|spread (my|your) wings|wings to fly', 3], ['(soul|heart) (on|of) fire', 3], ['burning bright', 3], ['stars align', 3],
    ['whispers? (in|of) the (dark|wind|night)', 3], ['echo(es)? of (the past|my|your|our|a)', 3], ['fragments of', 3], ['the weight of the world', 3],
    ['(i am|im|we are|were) the (storm|fire|thunder|flame)', 3], ['here i stand', 2], ['in a world (where|of|that|full)', 3], ['spit(ting)? (fire|bars|flames)', 2],
    ['on the mic', 2], ['my (flow|rhymes|bars) (is|are|so)', 2], ['this beat', 1], ['from the bottom to the top', 2], ['never back down', 3], ['no (turning|going) back', 2],
    ['we are (one|unstoppable|unbreakable|alive)', 3], ['(the )?voices in my head', 2], ['(lost|alone) in the (dark|darkness|void|abyss)', 3],
    ['drown(ing)? in (my|the|this) (pain|sorrow|tears)', 3], ['tear(s|ing)? (me|us) apart', 1], ['fall(ing)? apart', 1], ['(my|this) (heart|soul) (is|was) (broken|shattered|bleeding)', 2],
    ["i can'?t breathe", 1], ['the end of (the )?(world|time)', 2], ['(time|the clock) (stands|stood) still', 3], ['deep inside', 1],
    // Modern Metalcore: Floskeln, die in fast jedem zweiten Refrain stehen
    ['eat(s|ing)? me alive', 2], ['save me from (myself|the dark(ness)?)', 3], ['carry (the|this) weight', 2], ['nothing left (to lose|of me|inside)', 2], ['pieces of me', 2],
    ["(i )?can(not|'?t) escape", 1], ['inside my head', 1], ['(the )?devil (inside|in me)', 2], ['face (my|the) demons', 3], ['rise above', 2], ['bring me back to life', 3],
    ['one last breath', 2], ["never let (you|me) go", 2], ['(the )?(hate|storm|beast|darkness) (inside|within|in me)', 3], ['(dead|cold) inside', 2], ['(my|this) (broken|empty|hollow) (heart|soul|shell)', 2],
  ],
};
const PHRX = { de: PHR.de.map(([s, w]) => [PRX(s), w]), en: PHR.en.map(([s, w]) => [PRX(s), w]) };
const CLICHE = {
  de: [['herz', 'schmerz'], ['liebe', 'triebe'], ['sonne', 'wonne'], ['feuer', 'abenteuer'], ['nacht', 'gemacht'], ['tränen', 'sehnen'], ['zeit', 'ewigkeit'], ['allein', 'sein'],
    ['licht', 'nicht'], ['licht', 'gesicht'], ['sterne', 'ferne'], ['leben', 'geben'], ['leben', 'schweben'], ['traum', 'raum'], ['glut', 'blut'], ['blut', 'wut'], ['wut', 'mut'],
    ['frei', 'vorbei'], ['schrei', 'frei'], ['hand', 'land'], ['welt', 'fällt'], ['nacht', 'macht'], ['kalt', 'halt'], ['zeit', 'bereit'], ['schein', 'sein'], ['herz', 'schwarz']],
  en: [['fire', 'desire'], ['heart', 'apart'], ['love', 'above'], ['heart', 'start'], ['night', 'light'], ['baby', 'maybe'], ['eyes', 'skies'], ['pain', 'rain'], ['soul', 'whole'],
    ['forever', 'together'], ['inside', 'die'], ['inside', 'alive'], ['alive', 'survive'], ['fall', 'all'], ['lies', 'eyes'], ['lies', 'disguise'], ['pain', 'insane'],
    ['pain', 'vein'], ['away', 'decay'], ['away', 'stay'], ['true', 'you'], ['time', 'mind'], ['bleed', 'need'], ['dead', 'head'], ['blame', 'same'], ['name', 'flame'],
    ['cold', 'hold'], ['sky', 'fly'], ['high', 'sky'], ['real', 'feel'], ['tonight', 'light'], ['me', 'free'], ['alone', 'home'], ['stone', 'alone']],
};
// Fragen, die das Eigene aus dir herausholen (statt eine Ersatzzeile vorzugeben)
const QUEST = [
  [/^(schatten|shadow)/, 'Wessen Schatten, wo genau? Was wirft ihn: eine Laterne, ein Kran, ein Mensch?'],
  [/^neon/, 'Welches Schild leuchtet da wirklich, und was steht drauf?'],
  [/^echo/, 'Welcher Satz hallt nach? Schreib ihn wörtlich hin.'],
  [/^(stern|star)/, 'Was siehst du nachts wirklich: Kräne, Flugzeuge, Straßenlaternen?'],
  [/^(dämon|demon)/, 'Wie heißt der Dämon im echten Leben: eine Gewohnheit, ein Mensch, ein Ort?'],
  [/^(kette|chain)/, 'Was hält dich konkret fest: ein Vertrag, eine Wohnung, eine Nummer im Handy?'],
  [/^(asche|flamm|glut|ash|flame|ember|wildfire|phönix|phoenix)/, 'Was brennt wirklich: eine Zigarette, ein Brief, die Herdplatte?'],
  [/^(narbe|scar)/, 'Woher genau stammt die Narbe? Ein Ort, ein Datum, ein Satz.'],
  [/^(seele|herz|soul|heart)/, 'Zeig es am Körper: Was machen Hände, Magen, Kiefer in dem Moment?'],
  [/^(leere|dunkel|finster|abgrund|void|abyss|dark)/, 'Wie sieht der Raum aus, in dem du dich so fühlst? Ein Gegenstand reicht.'],
  [/^(sturm|stürm|storm)/, 'Welches Wetter ist draußen wirklich, welches Geräusch hörst du?'],
  [/^(flüster|whisper)/, 'Wer flüstert was? Schreib den Satz wörtlich.'],
  [/^(zerbr|scherb|shatter)/, 'Was ist wirklich kaputtgegangen, und wann?'],
  [/^(ewig|unendlich|zeitlos|endless|eternal|eternity|infinite|everlasting)/, 'Wie lange wirklich? Eine echte Zahl schlägt „ewig“.'],
  [/^(traum|träum|dream)/, 'Welcher Traum genau: ein Ort, ein Job, ein Mensch?'],
  [/^(flügel|wing)/, 'Wohin genau willst du? Ein echter Ort ist stärker als Flügel.'],
  [/^(horizont|horizon|ozean|ocean)/, 'Was liegt wirklich vor dir, wenn du aus dem Fenster schaust?'],
];
const QCAT = {
  ai: 'Klingt nach Baukasten. Was hast du an der Stelle wirklich gesehen, gehört, gerochen?',
  mild: 'Oft gehört. Hast du ein eigenes Bild dafür, das nur in deiner Geschichte vorkommt?',
  phr: 'Fertige Floskel. Sag es so, wie du es einem Freund am Telefon erzählen würdest.',
  emo: 'Zeig das Gefühl, statt es zu benennen: Was tust du in dem Moment, was liegt vor dir?',
  pers: 'Ein Abstraktum, das handelt, klingt generiert. Wer oder was macht das wirklich?',
  rhy: 'Abgegriffener Reim. Probier einen unreinen oder mehrsilbigen Reim.',
  sim: 'Viele „wie ein …“-Vergleiche. Streich die Hälfte und sag es direkt.',
};
export const VCAT = { phr: 'Floskel', ai: 'KI-typisches Wort', mild: 'Abgegriffen', pers: 'Abstraktes handelt', emo: 'Gefühl benannt', rhy: 'Klischee-Reim', sim: 'Vergleiche gehäuft' };
function quest(cat, t) { if (cat === 'ai' || cat === 'mild' || cat === 'phr') { const w = norm(String(t).split(/\s+/).find(x => QUEST.some(([re]) => re.test(norm(x)))) || ''); const q = w && QUEST.find(([re]) => re.test(w)); if (q) return q[1]; } return QCAT[cat] || ''; }

/** Markierungen einer Zeile: Floskeln, KI-Wörter, Abstrakta, Gefühlswörter, konkrete Details. at/len beziehen sich auf l.text. */
export function lexLine(l, lang) {
  const X = LEX[lang] || LEX.de, low = l.text.toLowerCase().replace(/’/g, "'"), marks = [], used = [], f = { abs: 0, emo: 0, con: 0 };
  for (const [re, w] of PHRX[lang] || []) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(low))) { const at = m.index + m[1].length, len = m[2].length; marks.push({ at, len, cat: 'phr', w, t: l.text.substr(at, len) }); used.push([at, at + len]); if (re.lastIndex <= m.index) re.lastIndex = m.index + 1; }
  }
  const inP = (a, b) => used.some(([x, y]) => a < y && b > x), W = l.words;
  W.forEach((x, i) => {
    const w = norm(x.w), a = x.at, b = x.at + x.w.length; let cat = null, wt = 0;
    x.abs = X.abs.test(w); if (x.abs) f.abs++;
    if (!inP(a, b)) { if (X.ai.test(w)) { cat = 'ai'; wt = 2; } else if (X.mild.test(w)) { cat = 'mild'; wt = 1; } else if (X.emo.test(w)) { cat = 'emo'; wt = 0.5; f.emo++; } }
    // konkret: Liste, Zahl, Name; Deutsch zusätzlich großgeschriebene Substantive ohne Abstrakt-Endung, Englisch Besitz („my phone“)
    const mid = i > 0 && !/[.!?:]\s*$/.test(l.text.slice(0, a)), plain = !x.abs && !X.ai.test(w) && !X.mild.test(w) && !FUNC[lang].has(w), pw = i > 0 ? norm(W[i - 1].w) : '';
    x.con = X.con.test(w) || X.num.test(w) || /\d/.test(w)
      || (lang === 'de' && mid && plain && !l.caps && /^\p{Lu}/u.test(x.w) && !/(heit|keit|ung|ion|tät|nis|schaft|tum|ismus|ie|nz)$/.test(w))
      || (lang === 'en' && mid && !l.caps && /^\p{Lu}/u.test(x.w) && !/^I($|'|’)/.test(x.w))
      || (lang === 'en' && plain && /^(my|your|his|her|our|their)$/.test(pw) && !EN_VAGUE.has(w) && !/(ness|ity|tion|ment|ship|dom|ism|ance|ence|ing|ed|ly)$/.test(w));
    if (x.con) { f.con++; if (!cat) cat = 'con'; }
    if (cat) marks.push({ at: a, len: b - a, cat, w: wt, t: x.w });
  });
  // Personifikation: Abstraktum + handelndes Verb („die Stille schreit“, „hope whispers“, „schreit die Wut“)
  W.forEach((x, i) => {
    if (!x.abs) return;
    for (let d = 1; d <= 2; d++) {
      const v = W[i + d], u = W[i - d], gap = d === 2 ? W[i + 1] : null, gapU = d === 2 ? W[i - 1] : null; let p = null;
      if (v && X.pers.test(norm(v.w)) && !(gap && FUNC[lang].has(norm(gap.w)))) p = v;
      else if (lang === 'de' && u && X.pers.test(norm(u.w)) && /t$/.test(norm(u.w)) && !(gapU && !FUNC.de.has(norm(gapU.w)))) p = u;
      if (p) { const a = Math.min(x.at, p.at), b = Math.max(x.at + x.w.length, p.at + p.w.length); marks.push({ at: a, len: b - a, cat: 'pers', w: 2, t: l.text.slice(a, b) }); break; }
    }
  });
  marks.forEach(m => { if (m.w) m.q = quest(m.cat, m.t); });
  return { marks, f };
}

/** KI-Vibe und Sinn über den ganzen Song: Punktzahl 0–100 (niedrig ist gut), Treffer mit Frage, Anteil konkreter Zeilen. */
export function vibeOf(secs, flat, lang) {
  const hits = []; let W = 0, n = 0, con = 0, abs = 0, emo = 0, sim = 0;
  secs.forEach(sec => { if (sec.repeat) return; sec.lines.forEach((l, k) => {
    n++; if (l.lx.f.con) con++; abs += l.lx.f.abs; emo += l.lx.f.emo;
    l.lx.marks.forEach(m => { if (!m.w) return; W += m.w; hits.push({ i: l.i, cat: m.cat, t: m.t, w: m.w, q: m.q, where: `${sec.name}, Z. ${k + 1}` }); });
    sim += [...l.text.matchAll(LEX[lang].sim)].length;
  }); });
  const ends = {}; flat.forEach(l => { if (l.end) (ends[norm(l.end)] = ends[norm(l.end)] || []).push(l.i); });
  (CLICHE[lang] || []).forEach(([a, b]) => { if (ends[a] && ends[b]) { W += 2; hits.push({ i: ends[b][0], cat: 'rhy', t: `${a} / ${b}`, w: 2, q: QCAT.rhy, where: 'Zeilenenden' }); } });
  if (n && sim >= 3 && sim / n > 0.15) { const x = Math.max(1, Math.round(sim - n * 0.1)); W += x; hits.push({ cat: 'sim', t: `${sim}× „${lang === 'en' ? 'like a' : 'wie ein'} …“`, w: x, q: QCAT.sim, where: 'ganzer Song' }); }
  const score = n ? Math.min(100, Math.round((100 * W) / (n * 0.6 + 2))) : 0;
  return { score, level: score < 20 ? 'niedrig' : score < 50 ? 'mittel' : 'hoch', hits, n, con: n ? con / n : 0, abs: n ? abs / n : 0, emo: n ? emo / n : 0, sim };
}

/* ---------- Stile: Genres mischen ---------- */
// Kein Genre zum Auswählen. Jeder Abschnitt wird am Handwerk seines Stils gemessen,
// die Stile bündeln die Regeln aus Modern Metalcore, Hardcore, Deathcore, Trap, Rap und Pop.
export const STYLES = {
  rap: {
    name: 'Rap', long: 'Rap-Part', from: 'Rap und Trap', dens: [1.5, 4], hookMax: 12,
    tips: { sparse: 'Für einen Rap-Part luftig. Mehr Silben pro Takt, Binnenreime und Doubletime-Stellen erhöhen den Druck.', dense: 'Extrem dicht. Stark, wenn du es sauber rappen kannst. Trap lebt auch von Pausen und Ad-libs zwischen den Zeilen.' },
  },
  sung: {
    name: 'Clean', long: 'clean gesungen', from: 'Pop und Clean-Refrains im Metalcore', dens: [0.5, 2.2], hookMax: 10, // lange Töne im Refrain
    tips: { sparse: 'Sehr luftig. Gut für lange Töne, aber Strophen dürfen mehr erzählen.', dense: 'Zu dicht zum Singen. Zeilen kürzen, Raum für die Melodie lassen.' },
  },
  mix: {
    name: 'Clean + Shout', long: 'Clean und Scream, meist gleichzeitig', from: 'Modern Metalcore', dens: [0.4, 2.2], hookMax: 10,
    tips: { sparse: 'Sehr luftig, auch für einen breiten Refrain. Längere Clean-Zeilen oder ein Scream-Akzent füllen den Raum.', dense: 'Zu dicht für einen breiten Refrain. Wo Scream und Clean gleichzeitig laufen, brauchen beide lange Töne.' },
  },
  shout: {
    name: 'Shout', long: 'Shout oder Scream', from: 'Metalcore, Hardcore und Deathcore', dens: [0.4, 3], hookMax: 8, // Breakdowns dürfen leer sein
    tips: { sparse: 'Für Screams luftig. Mehr Silben auf die Schläge oder kürzere Zeilen.', dense: 'Sehr dicht für Screams. Atempausen einplanen: Füllwörter streichen, Zeilen teilen.' },
  },
};
export const STYLE_IDS = ['rap', 'sung', 'mix', 'shout'];
/**
 * Stimme einer Zeile im Stil ihres Abschnitts: 'rap', 'clean', 'shout' oder 'both' (Clean und Scream gleichzeitig).
 * Die Schreibweise entscheidet: GROSSBUCHSTABEN = nur Shout, (GROSSBUCHSTABEN in Klammern) = Scream-Layer zur Zeile.
 * all: Im Abschnitt laufen alle Clean-Zeilen mit Scream (Überschrift wie [Chorus layered], oder Clean + Shout ohne Markierung).
 */
export const voiceOf = (l, id, all) => (id === 'rap' || id === 'shout' ? id : l.caps ? 'shout' : l.layer.length || (id === 'mix' && all) ? 'both' : 'clean');
export const REFS = 'Make Them Suffer, Landmarks, Sleep Token, Bad Omens, Architects, Spiritbox, Polaris, Knocked Loose, Lorna Shore, Travis Scott, Kendrick Lamar, Olivia Rodrigo';
export const SECTIONS = {
  en: ['Verse', 'Pre-Chorus', 'Chorus', 'Post-Chorus', 'Bridge', 'Breakdown', 'Part', 'Hook', 'Intro', 'Outro'],
  de: ['Strophe', 'Pre-Chorus', 'Refrain', 'Post-Chorus', 'Bridge', 'Breakdown', 'Part', 'Hook', 'Intro', 'Outro'],
};
/** Maßstab für den Coach: Schwerpunkt Modern Metalcore, dazu alle sechs Genres nach Stil sortiert. */
export const SCENE = 'SCHWERPUNKT: Der Songwriter schreibt vor allem Modern Metalcore, meist auf Englisch. Orientierung: Make Them Suffer, Landmarks, Sleep Token, Bad Omens. Er mischt Genres bewusst (Hardcore, Deathcore, Trap, Rap, Pop). Miss jeden Abschnitt am Handwerk seines Stils (steht im Kontext bei jedem Abschnitt) und am Niveau veröffentlichter Songs.\n'
  + '- Refrains: immer breit und melodisch, manchmal ganz clean. Meist laufen Clean und Scream GLEICHZEITIG: Der Scream liegt unter der Clean-Melodie und doppelt die Zeile oder ihr Ende, damit der Refrain größer und breiter wirkt. Ein Wechsel zwischen Clean- und Shout-Zeilen kommt nur ab und zu als Akzent, nicht als Schema. Clean-Zeilen mit wenigen Silben auf langen Tönen, haltbaren offenen Vokalen auf den betonten Silben und am Zeilenende (go, home, alone, night, stay, far), Legato statt Konsonantenstau, Wiederholung mit kleiner Variation. Offene Vokale tragen beide Stimmen; auf ee und oo wird der Scream dünn. Eine eigene Scream-Zeile unter einer Clean-Zeile hat höchstens so viele Silben wie die Clean-Zeile, sonst verschwimmen die Wörter.\n'
  + '- Schreibweise im Lyric-Sheet: Clean-Zeilen normal. Scream gleichzeitig zur Clean-Zeile als (GROSSBUCHSTABEN IN KLAMMERN) direkt unter der Zeile, für den ganzen Abschnitt [Chorus layered] oder [Chorus clean + scream]. Zeilen nur geschrien in GROSSBUCHSTABEN ohne Klammern. Halte dich in jedem Vorschlag daran.\n'
  + '- Strophen und Shouts (Metalcore, Hardcore, Deathcore): kurze, perkussive Wörter mit harten Konsonanten auf den Schlägen, Haltung und Ansage statt Poesie, eine zitierbare Breakdown-Zeile, Gang-Shouts mit 2–6 Silben. Im Deathcore drastische, körperliche Bilder statt allgemeiner Finsternis. Persönliche, spezifische Themen in direkter Sprache.\n'
  + '- Rap-Parts (Rap, Trap): hohe Reimdichte mit Mehrsilbern über Wortgrenzen, Binnenreime, Punchlines, Flow-Wechsel, Details aus dem echten Leben. Keine Meta-Raps über Flow und Beat.\n'
  + '- Pop-Logik: ein Refrain, den man nach einmal Hören mitsingt, Titel drin, ein konkretes Bild statt eines Gefühlsworts; ein Pre-Chorus baut Spannung auf.\n'
  + '- Die Wechsel zwischen den Stilen sind eine Stärke: vom Shout in den breiten Clean-Refrain, vom Refrain in den Breakdown.\n'
  + '- Typische Schwächen: demons, ashes, the void, abyss, chains, hollow, „never back down“, „set me free“, „tear me apart“, fire/desire-Reime, Gefühle benennen statt zeigen.';

// Stil aus dem Abschnittsnamen, z. B. [Verse 2 Rap], [Part 1], [Bridge Scream], [Chorus clean], [Chorus mix], [Chorus layered]
// Clean und Scream gleichzeitig für den ganzen Abschnitt: [Chorus layered], [Chorus clean + scream], [Refrain gleichzeitig]
const LAYER_KW = /layer|\bdual\b|\bdoubled\b|gedoppelt|gleichzeitig|together|zusammen|stacked|(clean|sing|gesungen)\s*[+&]\s*(scream|shout|growl)|(scream|shout|growl)s?\s*[+&]\s*(clean|sing|gesungen)/i;
const STYLE_KW = [[/\bmix|layer|\bdual\b|\bdoubled\b|gedoppelt|gleichzeitig|together|zusammen|stacked|clean\s*[+&/,]|[+&/,]\s*clean|(scream|shout)s?\s*[+&/,]|[+&/,]\s*(scream|shout)/i, 'mix'], [/\b(rap|part|trap)\b|doubletime/i, 'rap'],
  [/scream|shout|gang|growl|callout|ansage/i, 'shout'], [/clean|gesungen|\bsing|melod|gesang/i, 'sung']];

/**
 * Stil eines Abschnitts: {id, how, why, all}. how: 'du' (von Hand gesetzt), 'name' (aus der Überschrift), 'caps' (GROSSBUCHSTABEN), 'typ' (aus dem Abschnittstyp), 'auto' (aus dem Text).
 * GROSSBUCHSTABEN: alle Zeilen → Shout; ein Teil oder Scream-Layer in Klammern → Clean + Shout (außer in Rap-Parts).
 * all (nur Clean + Shout): alle Clean-Zeilen laufen mit Scream, weil die Überschrift es sagt oder nichts einzeln markiert ist.
 * Sonst automatisch: dichte Reime oder schneller Flow (ab 4 Silben pro Sekunde) → Rap; kurze, harte Zeilen → Shout; sonst Clean.
 */
export function styleOf(sec, o = {}) {
  const L = sec.lines, all = r => (r.id === 'mix' ? { ...r, all: LAYER_KW.test(sec.name) || !L.some(l => l.caps || l.layer.length) } : r);
  const lang = o.lang || 'de', bpm = +o.bpm || 0, beats = o.beats || 8, man = o.styles && o.styles[sec.name];
  if (STYLES[man]) return all({ id: man, how: 'du', why: 'von dir gesetzt' });
  for (const [re, id] of STYLE_KW) if (re.test(sec.name)) return all({ id, how: 'name', why: 'aus der Überschrift' });
  const caps = L.filter(l => l.caps).length, lay = L.filter(l => !l.caps && l.layer.length).length, base = baseStyle(sec, lang, bpm, beats);
  if ((caps || lay) && base.id !== 'rap') {
    if (caps === L.length) return { id: 'shout', how: 'caps', why: 'alles in Großbuchstaben' };
    return { id: 'mix', how: 'caps', all: false, why: [lay && `${lay} ${lay === 1 ? 'Zeile' : 'Zeilen'} mit Scream gleichzeitig`, caps && `${caps} nur geschrien`].filter(Boolean).join(', ') };
  }
  return base;
}
function baseStyle(sec, lang, bpm, beats) {
  if (sec.type === 'Breakdown') return { id: 'shout', how: 'typ', why: 'Breakdown' };
  if (/Refrain|Pre-Chorus|Post-Chorus/.test(sec.type)) return { id: 'sung', how: 'typ', why: 'Refrain-Teil' };
  const L = sec.lines; if (!L.length) return { id: 'sung', how: 'auto', why: '' };
  const avg = L.reduce((s, l) => s + l.syl, 0) / L.length, sps = bpm ? avg / ((beats * 60) / bpm) : 0, rd = rhymeDensity(L, lang).d;
  // Kalibriert: Rap-Parts 0,7 bis 0,8 Reimdichte, gut gereimte gesungene Strophen bis etwa 0,56, Pop 0,1 bis 0,4
  if (rd >= 0.65 || (rd >= 0.5 && sps >= 3.5)) return { id: 'rap', how: 'auto', why: 'dichte Reime' };
  if (sps >= 4) return { id: 'rap', how: 'auto', why: 'schneller Flow' };
  if (avg <= 7 && L.length >= 2 && punchOf(L, lang).plos >= 0.45) return { id: 'shout', how: 'auto', why: 'kurze, harte Zeilen' };
  return { id: 'sung', how: 'auto', why: 'erzählt, Platz für Melodie' };
}

/** Wie gut sich die betonten Vokale halten lassen: offen 1, mittel 0,6, geschlossen 0,3. Durchschnitt über alle betonten Silben. */
const HOLDW = { o: 1, m: 0.6, c: 0.3 };
export function holdOf(lines) {
  let s = 0, n = 0;
  lines.forEach(l => l.words.forEach((x, i) => { const sv = l.kl && l.kl.words[i].sv; if (sv && (x.st.includes(1) || i === l.words.length - 1)) { s += HOLDW[sv.cls]; n++; } }));
  return n ? s / n : 0;
}

export const LIMITS = { rdRap: 0.55, rdTrap: 0.4, multiRap: 2, multiTrap: 1, plosOk: 0.42, plosMid: 0.3 };

/** Refrain-Kennzahlen: Zeilen, Silben, Wiederholung, Titel, offene Zeilenenden, Reim, Anzahl im Song. */
export function hookOf(A, title, lang) {
  const c = A.first.Refrain; if (!c || !c.lines.length) return null;
  const toks = c.lines.flatMap(l => l.words.map(x => norm(x.w))), cnt = {}; toks.forEach(t => { cnt[t] = (cnt[t] || 0) + 1; });
  const tw = norm(String(title || '')).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !FUNC[lang].has(w));
  return {
    sec: c, n: c.lines.length, avg: c.lines.reduce((s, l) => s + l.syl, 0) / c.lines.length,
    rep: toks.length ? toks.filter(t => cnt[t] > 1).length / toks.length : 0, hasTitle: tw.length ? tw.every(w => toks.includes(w)) : null,
    open: c.lines.filter(l => l.kl && l.kl.end && l.kl.end.cls === 'o').length / c.lines.length,
    rhy: c.lines.filter(l => l.kind !== 'n').length / c.lines.length, times: A.secs.filter(s => s.type === 'Refrain').length,
  };
}

const d1 = n => (Math.round(n * 10) / 10).toLocaleString('de-DE'), d2 = n => (Math.round(n * 100) / 100).toLocaleString('de-DE'), pc = n => Math.round(n * 100) + ' %';
const RANK = { ok: 0, mid: 1, bad: 2 };

/**
 * Messlatte für gemischte Genres. Jeder Abschnitt bekommt einen Stil (styleOf), jedes Kriterium gilt dort, wo es hingehört:
 * Reimtechnik und Flow-Wechsel in Rap-Parts, Sangbarkeit im gesungenen Refrain, Punch und Callout in Shouts.
 * Kriterium: {id, name, scope, st: ok|mid|bad|na, val, why, tip, meter?: {min,max,lo,hi,v}, lines: [Zeilenindex]}.
 * o: {lang, bpm, title, styles: {Abschnittsname: 'rap'|'sung'|'shout'}}
 */
export function songCheck(A, o = {}) {
  const lang = o.lang || 'de', bpm = +o.bpm || 0, out = [];
  const live = A.secs.filter(s => !s.repeat && s.lines.length && !INSTR.has(s.type));
  const secs = live.map(sec => ({ sec, ...styleOf(sec, { lang, bpm, beats: A.beats, styles: o.styles }) }));
  const of = id => secs.filter(x => x.id === id), lines = X => X.flatMap(x => x.sec.lines);
  const all = lines(secs), verse = live.filter(s => s.type === 'Strophe' || /^Teil/.test(s.type)).flatMap(s => s.lines);
  const H = hookOf(A, o.title, lang), hs = H && secs.find(x => x.sec === H.sec), rapX = of('rap'), rapL = lines(rapX);
  const vo = (l, x) => voiceOf(l, x.id, x.all), voiced = v => secs.flatMap(x => x.sec.lines.filter(l => vo(l, x) === v));
  const shoutL = voiced('shout'), bothL = voiced('both'), cleanH = hs ? H.sec.lines.filter(l => ['clean', 'both'].includes(vo(l, hs))) : [];
  const avg = L => (L.length ? L.reduce((s, l) => s + l.syl, 0) / L.length : 0), ids = L => L.map(l => l.i);
  const add = (id, name, st, val, x = {}) => out.push({ id, name, scope: '', st, val, why: '', tip: '', lines: [], ...x });
  if (!all.length) return { crit: [], ok: 0, total: 0, hook: H, secs };

  // Flow-Dichte: jeder Abschnitt im Bereich seines Stils
  const dWhy = 'Silben pro Schlag, gemessen am Stil jedes Abschnitts: Rap-Parts etwa 1,5 bis 4, Clean 0,5 bis 2,2, Clean + Shout 0,4 bis 2,2, Shouts 0,4 bis 3 (ein Breakdown darf fast leer sein).';
  if (!bpm) add('dens', 'Flow-Dichte', 'na', 'Tempo fehlt', { why: dWhy, tip: 'Trag das Tempo ein oder tippe es, dann misst Textwerk die Dichte. Bei Half-Time-Beats das gezählte Tempo nehmen, z. B. 140 statt 70.' });
  else {
    const rows = secs.map(x => {
      const d = avg(x.sec.lines) / A.beats, [lo, hi] = STYLES[x.id].dens;
      return { ...x, d, lo, hi, st: d >= lo && d <= hi ? 'ok' : d >= lo * 0.8 && d <= hi * 1.2 ? 'mid' : 'bad' };
    });
    const off = rows.filter(r => r.st !== 'ok'), w = rows.reduce((a, b) => (RANK[b.st] > RANK[a.st] ? b : a));
    add('dens', 'Flow-Dichte', w.st, off.length === 1 ? `${off[0].sec.name}: ${d1(off[0].d)} pro Schlag` : off.length ? `${off.length} Abschnitte außerhalb` : `alle ${rows.length} Abschnitte im Bereich`, {
      why: dWhy, meter: { min: 0, max: 4.5, lo: w.lo, hi: w.hi, v: w.d },
      tip: off.length ? off.map(r => `${r.sec.name} (${STYLES[r.id].name}): ${d1(r.d)} Silben pro Schlag. ${r.d < r.lo ? STYLES[r.id].tips.sparse : STYLES[r.id].tips.dense}`).join(' ') : 'Jeder Abschnitt liegt im Bereich seines Stils. Einzelne Zeilen bewusst dichter oder luftiger setzen bringt Abwechslung.',
      lines: ids(off.flatMap(r => r.sec.lines.filter(l => (r.d > r.hi ? l.syl / A.beats > r.hi : l.syl / A.beats < r.lo)))),
    });
  }

  // Hook: Pop- und Trap-Logik, Länge je nach Stil des Refrains
  if (!H) add('hook', 'Hook', 'mid', 'kein Refrain markiert', { why: 'Der Teil, den man nach dem Hören noch im Kopf hat.', tip: 'Im Hardcore und Deathcore geht es auch ohne. Sonst markier den Teil, der hängen bleiben soll, als [Refrain] oder [Hook]. Wiederholst du ihn, reicht ein leerer [Refrain] an der Stelle.' });
  else {
    const S = STYLES[hs.id], sub = [];
    if (H.avg > S.hookMax) sub.push(`Die Zeilen haben Ø ${d1(H.avg)} Silben, für einen ${{ sung: 'Clean-Refrain', mix: 'gemischten Refrain', rap: 'gerappten Refrain', shout: 'geschrienen Refrain' }[hs.id]} eher bis ${S.hookMax}.`);
    if (H.rep < 0.2) sub.push(`Wenig Wiederholung: ${pc(H.rep)} der Wörter kehren im Refrain wieder.`);
    if (H.hasTitle === false) sub.push('Der Titel kommt im Refrain nicht vor.');
    if (H.times < 2) sub.push('Der Refrain steht nur einmal im Song.');
    add('hook', 'Hook', sub.length === 0 ? 'ok' : sub.length === 1 ? 'mid' : 'bad', `${H.n} Zeilen, Ø ${d1(H.avg)} Silben, ${H.times}× im Song`, {
      why: 'Der Teil, den man nach einmal Hören mitsingt oder mitschreit: kurz, wiederholt, mit Titel.', tip: sub.join(' ') || 'Stark. Letzte Probe: Kannst du ihn nach dem ersten Hören auswendig?', lines: ids(H.sec.lines),
    });
  }
  if (H && verse.length) {
    const vs = avg(verse), r = H.avg / (vs || 1);
    add('contrast', 'Kontrast', r <= 0.9 ? 'ok' : r <= 1.05 ? 'mid' : 'bad', `Refrain ${d1(H.avg)}, Strophe ${d1(vs)} Silben`, {
      why: 'Ein Refrain mit weniger Silben als die Strophe wirkt größer: Platz für lange Töne, Wiederholung, Druck. Beim Wechsel vom Rap-Part in den Refrain zählt das doppelt.', meter: { min: 0.3, max: 1.5, lo: 0.3, hi: 0.9, v: r },
      tip: r > 0.9 ? 'Refrainzeilen kürzen oder die Strophen dichter erzählen.' : 'Der Refrain atmet mehr als die Strophe. Gut so.',
    });
  }
  // Refrain mit Clean-Anteil: Reim, Breite, Sangbarkeit; gemischt zusätzlich der Wechsel zwischen Clean und Shout
  if (H && (hs.id === 'sung' || hs.id === 'mix')) {
    const sc = STYLES[hs.id].name, en = lang === 'en';
    add('rhyme', 'Reim im Refrain', H.rhy >= 0.5 ? 'ok' : H.rhy >= 0.25 ? 'mid' : 'bad', `${pc(H.rhy)} der Refrainzeilen reimen`, {
      scope: sc, why: 'Ein Reim kündigt das nächste Wort an: Das macht Mitsingen leicht. In Strophen ist Reim Kür, im Refrain fast Pflicht.', meter: { min: 0, max: 1, lo: 0.5, hi: 1, v: H.rhy },
      tip: H.rhy >= 0.5 ? 'Passt. Unreine Reime sind oft frischer als reine.' : 'Lass mindestens zwei Refrainzeilen reimen, gern unrein (Assonanz).', lines: ids(H.sec.lines.filter(l => l.kind === 'n')),
    });
    if (cleanH.length) {
      const a = avg(cleanH), pb = bpm ? a / A.beats : 0;
      let st = a <= 8 ? 'ok' : a <= 10 ? 'mid' : 'bad'; if (st === 'ok' && pb > 1.4) st = 'mid';
      add('wide', 'Breite', st, `Ø ${d1(a)} Silben pro Clean-Zeile${bpm ? `, ${d1(pb)} pro Schlag` : ''}`, {
        scope: 'Clean', why: 'Breite, melodische Refrains wie bei Bad Omens, Sleep Token oder Landmarks tragen wenige Silben auf langen Tönen. Jede Silbe weniger gibt der Melodie Raum.', meter: { min: 3, max: 14, lo: 4, hi: 8, v: a },
        tip: st === 'ok' ? 'Genug Raum für lange Töne.' : en ? 'Streich Füllwörter (just, so, really, that, all), zieh zwei kurze Wörter zu einem langen Vokal zusammen oder teil die Zeile in zwei.' : 'Streich Füllwörter (doch, noch, so, ja), zieh zwei kurze Wörter zu einem langen Vokal zusammen oder teil die Zeile in zwei.',
        lines: ids(cleanH.filter(l => l.syl > 8)),
      });
      const open = cleanH.filter(l => l.kl.end && l.kl.end.cls === 'o').length / cleanH.length, hold = holdOf(cleanH);
      const s1 = open >= 0.5 ? 'ok' : open >= 0.25 ? 'mid' : 'bad', s2 = hold >= 0.7 ? 'ok' : hold >= 0.55 ? 'mid' : 'bad', r = RANK[s1] + RANK[s2];
      add('sing', 'Sangbarkeit', r === 0 ? 'ok' : r <= 2 ? 'mid' : 'bad', `${pc(open)} offene Zeilenenden, Vokale ${pc(hold)} haltbar`, {
        scope: 'Clean', why: 'Lange Töne klingen auf offenen Vokalen frei und laut, am Zeilenende und auf jeder betonten Silbe. Geschlossene Vokale werden auf hohen Tönen eng.', meter: { min: 0, max: 1, lo: 0.7, hi: 1, v: hold },
        tip: r === 0 ? 'Gut singbar, die Vokale tragen.' : en ? 'Für lange Töne: o wie in go, home, alone; ai wie in night, why, mind; ay wie in stay, away; ah wie in far, heart. ee und oo (free, through) und kurze Vokale (it, up) werden auf hohen Tönen eng.' : 'Für lange Töne: a, o, au, ei. Wörter mit i, ü, u und kurze Vokale werden auf hohen Tönen eng.',
        lines: ids(cleanH.filter(l => !(l.kl.end && l.kl.end.cls === 'o') || holdOf([l]) < 0.55)),
      });
    }
  }
  // Clean und Scream: meist gleichzeitig (Layer), ein Wechsel nur als Akzent
  const mixX = of('mix'), altL = mixX.flatMap(x => x.sec.lines.filter(l => vo(l, x) === 'shout'));
  if (bothL.length || altL.length) {
    const why = 'Im Modern Metalcore laufen Clean und Scream im Refrain oft gleichzeitig (Make Them Suffer, Bad Omens, Landmarks): Der Scream unter der Clean-Melodie macht ihn größer und breiter. Offene Vokale tragen beide Stimmen, auf ee und oo wird der Scream dünn. Eine eigene Scream-Zeile darunter hat höchstens so viele Silben wie die Clean-Zeile, sonst verschwimmen die Wörter. Ein Wechsel zwischen Clean- und Shout-Zeilen setzt ab und zu einen Akzent.';
    const subs = [], bad = [], weak = [];
    if (bothL.length) {
      const closed = bothL.filter(l => !(l.kl.end && l.kl.end.cls === 'o')), open = 1 - closed.length / bothL.length;
      if (open < 0.5) { subs.push(open < 0.25 ? 'bad' : 'mid'); weak.push(...closed); }
      const clash = bothL.filter(l => l.layer.length && layerSyl(l, lang) > l.syl + 1);
      if (clash.length) { subs.push('bad'); bad.push(...clash); }
    } else subs.push('mid');
    const cl = mixX.flatMap(x => x.sec.lines.filter(l => vo(l, x) !== 'shout')), longAlt = altL.length && cl.length && avg(altL) > avg(cl);
    if (longAlt) subs.push('mid');
    const st = subs.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');
    const tips = [];
    if (!bothL.length) tips.push(lang === 'en' ? 'Alles im Wechsel. Für mehr Breite einen Scream gleichzeitig unter die stärkste Clean-Zeile legen: als (GROSSBUCHSTABEN IN KLAMMERN) direkt darunter, oder [Chorus layered] in der Überschrift.' : 'Alles im Wechsel. Für mehr Breite einen Scream gleichzeitig unter die stärkste Clean-Zeile legen: als (GROSSBUCHSTABEN IN KLAMMERN) direkt darunter, oder [Refrain layered] in der Überschrift.');
    if (weak.length) tips.push(`Wo beide Stimmen laufen, enden ${weak.length} von ${bothL.length} Zeilen auf einem engen Vokal. Offene Vokale am Zeilenende tragen Clean und Scream${lang === 'en' ? ' (go, night, stay, far)' : ' (a, o, au, ei)'}.`);
    if (bad.length) tips.push('Die Scream-Zeile hat mehr Silben als die Clean-Zeile darüber. Gleichzeitig gesungen verschwimmen dann die Wörter: Scream kürzen oder nur das Zeilenende doppeln.');
    if (longAlt) tips.push('Die Zeilen nur im Scream sind länger als die Cleans. Als Akzent wirken sie kurz und hart besser.');
    add('layer', 'Clean + Scream', st, [bothL.length && `${bothL.length} ${bothL.length === 1 ? 'Zeile' : 'Zeilen'} gleichzeitig`, altL.length && `${altL.length} im Wechsel`].filter(Boolean).join(', '), {
      scope: 'Clean + Shout', why, lines: ids([...bad, ...weak, ...(longAlt ? altL : [])]),
      tip: tips.join(' ') || (altL.length ? 'Scream und Clean tragen sich, der Wechsel setzt einen Akzent.' : 'Scream und Clean tragen sich. Ein einzelner Wechsel kann als Akzent wirken, zum Beispiel vor dem letzten Refrain.'),
    });
  }

  // Rap-Parts: Reimtechnik, Flow-Wechsel, Wortschatz
  if (rapL.length) {
    let rs = 0, rn = 0; const multi = [];
    rapX.forEach(x => { const r = rhymeDensity(x.sec.lines, lang); rs += r.d * r.n; rn += r.n; multi.push(...r.multi); });
    const d = rn ? rs / rn : 0, m8 = (8 * multi.length) / rapL.length, best = multi.slice().sort((a, b) => b.n - a.n)[0];
    add('tech', 'Reimtechnik', d >= LIMITS.rdRap && m8 >= LIMITS.multiRap ? 'ok' : d >= LIMITS.rdTrap || m8 >= LIMITS.multiTrap ? 'mid' : 'bad', `Reimdichte ${d2(d)}, ${multi.length} Mehrsilber`, {
      scope: 'Rap', why: 'Reimdichte: wie viele Vokale im Schnitt am Wortende auf etwas kurz davor reimen, auch über Wortgrenzen. Mehrsilber: mindestens zwei gleiche volle Vokale am Stück. Trap kommt mit weniger aus, Rap auf Top-Niveau nicht.',
      meter: { min: 0, max: 1.4, lo: LIMITS.rdRap, hi: 1.4, v: d },
      tip: d >= LIMITS.rdRap && m8 >= LIMITS.multiRap ? `Dicht gereimt. Stärkster Mehrsilber: „${best.w}“ auf „${best.to}“.` : `Für einen Trap-Part reicht eine Reimdichte ab ${d2(LIMITS.rdTrap)}, für Rap auf Top-Niveau eher ab ${d2(LIMITS.rdRap)} und etwa ${LIMITS.multiRap} Mehrsilber pro 8 Zeilen. Nimm das letzte Wort einer Zeile und such Wortpaare mit denselben zwei Vokalen.`,
      lines: [...new Set(multi.map(m => m.i))],
    });
    if (rapL.length >= 4) {
      const m = avg(rapL), cv = Math.sqrt(rapL.reduce((s, l) => s + (l.syl - m) ** 2, 0) / rapL.length) / (m || 1);
      add('var', 'Flow-Wechsel', cv >= 0.12 && cv <= 0.45 ? 'ok' : cv >= 0.07 ? 'mid' : 'bad', `Zeilenlänge schwankt um ${pc(cv)}`, {
        scope: 'Rap', why: 'Gleich lange Zeilen ohne Wechsel klingen nach Schema F, und genau so klingen generierte Parts. Starke Parts wechseln Tempo und setzen Pausen.', meter: { min: 0, max: 0.6, lo: 0.12, hi: 0.45, v: cv },
        tip: cv < 0.12 ? 'Bau Wechsel ein: eine Zeile doppelt so dicht, eine fast leer, eine Pause vor der Punchline.' : cv > 0.45 ? 'Sehr unruhig. Prüf, ob die Wechsel gewollt sind.' : 'Gute Abwechslung.',
      });
    }
    const toks = rapL.flatMap(l => l.words.map(x => norm(x.w))).filter(w => !FUNC[lang].has(w) && w.length > 1);
    if (toks.length >= 20) {
      const r = new Set(toks).size / toks.length;
      add('vocab', 'Wortschatz', r >= 0.75 ? 'ok' : r >= 0.6 ? 'mid' : 'bad', `${pc(r)} verschiedene Wörter`, { scope: 'Rap', why: 'Ein großer, eigener Wortschatz in den Parts ist im Rap ein Qualitätsmerkmal.', meter: { min: 0.3, max: 1, lo: 0.75, hi: 1, v: r }, tip: r >= 0.75 ? 'Abwechslungsreich.' : 'Viele Wörter wiederholen sich. Such für Wiederholungen Synonyme aus deiner Welt, Slang, Namen.' });
    }
  }

  // Shouts: Punch und Callout
  if (shoutL.length) {
    const P = punchOf(shoutL, lang);
    if (P.n >= 6) add('punch', 'Punch', P.plos >= LIMITS.plosOk ? 'ok' : P.plos >= LIMITS.plosMid ? 'mid' : 'bad', `${pc(P.plos)} harte Anlaute`, {
      scope: 'Shout', why: 'Plosive (p, t, k, b, d, g) am Anfang betonter Silben geben Screams und Shouts Druck. Kurze Wörter landen auf dem Schlag.', meter: { min: 0, max: 0.8, lo: LIMITS.plosOk, hi: 0.8, v: P.plos },
      tip: P.plos >= LIMITS.plosOk ? `Hart genug. ${pc(P.mono)} der betonten Wörter sind einsilbig.` : lang === 'en' ? 'Weiche Wörter auf den Schlägen gegen harte tauschen: „fall“ → „break“, „lose“ → „bleed“, „soul“ → „gut“.' : 'Weiche Wörter auf den Schlägen gegen harte tauschen: „fallen“ → „brechen“, „Leere“ → „Dreck“, „Seele“ → „Kopf“.',
      lines: ids(shoutL),
    });
    const a = avg(shoutL);
    add('callout', 'Callout-Zeile', a <= 8 ? 'ok' : a <= 11 ? 'mid' : 'bad', `Ø ${d1(a)} Silben`, {
      scope: 'Shout', why: 'Breakdown und Gang-Shout brauchen eine kurze, zitierbare Zeile, die ein Raum zurückschreien kann. Oft ist es das, was vom Song hängen bleibt.',
      tip: a <= 8 ? 'Kurz genug zum Zurückschreien.' : 'Lang für einen Shout. Eine Zeile mit höchstens 6 bis 8 Silben trifft härter.', lines: ids(shoutL.filter(l => l.syl > 8)),
    });
  }

  // Für alle Stile: Bildsprache, Zeigen statt sagen, KI-Vibe, Stolperstellen
  const c = A.vibe.con, ab = A.vibe.abs;
  add('image', 'Bildsprache', c >= 0.4 && ab <= 0.5 ? 'ok' : c >= 0.2 ? 'mid' : 'bad', `${pc(c)} der Zeilen mit konkretem Detail`, {
    why: 'Songs, die hängen bleiben, haben Dinge, Orte, Zahlen und Namen. Abstrakte Wörter wie Liebe, Schmerz oder Freiheit erzählen nichts, was nur dir gehört. Das gilt im Pop genauso wie im Deathcore.', meter: { min: 0, max: 1, lo: 0.4, hi: 1, v: c },
    tip: c >= 0.4 && ab <= 0.5 ? 'Konkret genug.' : ab > 0.5 ? `${d1(ab)} abstrakte Wörter pro Zeile. Ersetz in jeder zweiten Zeile ein Abstraktum durch einen Gegenstand.` : 'Mehr Dinge, die man anfassen kann: ein Gegenstand pro Strophe, eine Uhrzeit, ein Ort.',
    lines: ids(all.filter(l => !l.lx.f.con)).slice(0, 12),
  });
  const e8 = A.vibe.emo * 8;
  add('show', 'Zeigen statt sagen', e8 <= 1 ? 'ok' : e8 <= 2 ? 'mid' : 'bad', `${d1(e8)} Gefühlswörter pro 8 Zeilen`, {
    why: '„Traurig“, „einsam“, „leer“ sagen dem Hörer, was er fühlen soll. Starke Texte zeigen die Situation, das Gefühl entsteht beim Hören.', meter: { min: 0, max: 4, lo: 0, hi: 1, v: e8 },
    tip: e8 <= 1 ? 'Du zeigst mehr, als du benennst.' : 'Nimm jedes Gefühlswort und frag: Was tust du in dem Moment, was liegt vor dir? Schreib das statt des Wortes.', lines: ids(all.filter(l => l.lx.f.emo)),
  });
  const v = A.vibe;
  add('vibe', 'KI-Vibe', v.level === 'niedrig' ? 'ok' : v.level === 'mittel' ? 'mid' : 'bad', `${v.score} von 100, ${v.level}`, {
    why: 'Floskeln, KI-Lieblingswörter, Klischee-Reime und Abstraktes, das handelt. Einzelne Treffer sind okay, die Häufung klingt generiert.', meter: { min: 0, max: 100, lo: 0, hi: 20, v: v.score },
    tip: v.level === 'niedrig' ? 'Klingt nach dir, nicht nach Baukasten.' : 'Geh die Treffer unten durch. Jede Frage dort holt ein Detail heraus, das nur du kennst.', lines: [...new Set(v.hits.filter(h => h.i != null).map(h => h.i))],
  });
  const lim = rapL.length > all.length / 2 ? 1 : 1.5, c8 = (8 * A.stats.clus) / all.length;
  add('clus', 'Stolperstellen', c8 <= lim ? 'ok' : c8 <= lim * 2 ? 'mid' : 'bad', `${A.stats.clus} Konsonantenhäufung${A.stats.clus === 1 ? '' : 'en'}`, {
    why: 'Viele Konsonanten am Stück bremsen beim Singen, Rappen und Schreien.', tip: c8 <= lim ? 'Läuft flüssig.' : 'Im Flow-Bereich unter „Klang“ sind die Stellen markiert. Ein Wort tauschen reicht oft.', lines: ids(all.filter(l => l.kl.clus.length)),
  });
  const rated = out.filter(x => x.st !== 'na');
  return { crit: out, ok: rated.filter(x => x.st === 'ok').length, total: rated.length, hook: H, secs };
}

/* ---------- Schreibhilfen ---------- */
/** Reime aus dem eigenen Wortschatz (alle Songs + Notizen): reine Reime und Assonanzen. */
export function ownRhymes(word, lang, corpus, max = 8) {
  const k = rhymeKey(word, lang), out = { pure: [], near: [] }; if (!k) return out;
  const vk = vowels(k, lang), w0 = norm(word), seen = new Set([w0]);
  for (const m of String(corpus || '').matchAll(/[\p{L}'’]+/gu)) {
    const raw = m[0].replace(/^['’]+|['’]+$/g, ''), w = norm(raw); if (w.length < 2 || seen.has(w) || FUNC[lang].has(w)) continue; seen.add(w);
    const kk = rhymeKey(w, lang); if (!kk) continue;
    if (kk === k) { if (!w.endsWith(w0) && !w0.endsWith(w)) out.pure.push(raw); } else if (vk && vowels(kk, lang) === vk) out.near.push(raw);
  }
  out.pure = out.pure.slice(0, max); out.near = out.near.slice(0, max); return out;
}

/** Ziel für die nächste Zeile nach Zeile prev (Zeilenindex in A.flat): Silben und Reimwort, aus Parallelabschnitt oder Reimschema. */
export function nextTarget(A, prev) {
  const l = A.flat[prev]; if (!l) return null; const S = A.secs.find(s => s.lines.includes(l)), n = S.lines.indexOf(l) + 1, ref = A.first[S.type];
  if (ref && ref !== S && ref.lines[n]) {
    const r = ref.lines[n], m = r.kind === 'e' ? ref.lines.findIndex(x => x !== r && x.letter === r.letter) : -1;
    return { sec: S, n, syl: r.syl, word: m >= 0 && m < n && S.lines[m] ? S.lines[m].end : '', from: ref.name };
  }
  if (ref && ref !== S && n >= ref.lines.length) return { sec: S, n, syl: 0, word: '', from: ref.name, done: true };
  const j = [n - 2, n - 1].filter(k => k >= 0 && S.lines[k].kind === 'n')[0]; // offener Reimpartner: bei zwei offenen der ältere (Kreuzreim)
  return { sec: S, n, syl: Math.round(S.lines.reduce((s, x) => s + x.syl, 0) / S.lines.length), word: j != null ? S.lines[j].end : '', from: '' };
}

/* ---------- Gesamtanalyse ---------- */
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
  // Sinn & KI-Vibe, Reimtechnik, Punch
  flat.forEach(l => { l.lx = lexLine(l, lang); });
  const vibe = vibeOf(secs, flat, lang);
  const lyr = secs.filter(s => !s.repeat && s.lines.length && !INSTR.has(s.type)); let rs = 0, rn = 0; const multi = [];
  lyr.forEach(s => { const r = rhymeDensity(s.lines, lang); rs += r.d * r.n; rn += r.n; multi.push(...r.multi); });
  return {
    secs, flat, warn, kwarn, kgood, beats, first, vibe, rd: { d: rn ? rs / rn : 0, multi },
    stats: {
      lines: flat.length, avg: flat.length ? flat.reduce((s, l) => s + l.syl, 0) / flat.length : 0,
      rhyme: flat.length ? Math.round((100 * rhy) / flat.length) : 0, vocab: total ? Math.round((100 * uniq.size) / total) : 0, words: total,
      play: playLines, dur: +bpm > 0 ? (playLines * beats * 60) / bpm : 0, pers: { ich: per(P.ich), du: per(P.du), wir: per(P.wir) },
      open: flat.length ? Math.round((100 * open) / flat.length) : 0, allit: nA, inrh: nI, clus: nC,
    },
  };
}

/* ---------- Vorschläge am Cursor ---------- */
const HEAD = /^\[.+\]$/;
/**
 * Wo geschrieben wird, wenn der Cursor in Zeile li steht (Zeilen des Textfelds ab 0).
 * write: neue Zeile, die Zeile at ersetzt (ins false, leere Zeile) oder dort eingefügt wird (ins true, unter einer leeren Überschrift);
 *        n-te Zeile im Abschnitt, dessen Überschrift in Zeile hl steht (-1: Text ganz ohne Überschriften)
 * line:  Cursor auf einer Zeile mit Text (oder ihrem Scream-Layer darunter); at: wo die nächste Zeile hinkommt
 * gap:   leere Zeile zwischen zwei Abschnitten, die keinem gehört; none: sonst (Überschrift mit Text, reine Ad-lib-Zeile)
 */
export function writeSpot(text, li, lang) {
  const L = String(text || '').replace(/\r/g, '').split('\n'); li = Math.max(0, Math.min(L.length - 1, li)); const t = L[li].trim();
  const secs = parse(L.join('\n'), lang), heads = secs.some(s => s.hl >= 0);
  const find = (S, x) => S.find(s => s.lines.some(l => l.li === x || l.lli === x));
  const own = find(secs, li);
  if (own) { const l = own.lines.find(x => x.li === li || x.lli === li); return { kind: 'line', li: l.li, hl: own.hl, name: own.name, n: own.lines.indexOf(l), at: (l.lli >= 0 ? l.lli : l.li) + 1, ins: true }; }
  if (HEAD.test(t)) { const s = secs.find(q => q.hl === li); return s && !s.lines.length ? { kind: 'write', at: li + 1, ins: true, hl: li, name: s.name, n: 0 } : { kind: 'none' }; }
  if (t) return { kind: 'none' };
  const L2 = L.slice(); L2[li] = 'la la la'; const s2 = find(parse(L2.join('\n'), lang), li);
  if (!s2 || (s2.hl < 0 && heads)) return { kind: 'gap' };
  return { kind: 'write', at: li, ins: false, hl: s2.hl, name: s2.name, n: s2.lines.findIndex(l => l.li === li) };
}
/**
 * Zeilen einsetzen, wo geschrieben wird (spot aus writeSpot, add: neue Zeilen). Danach steht der Cursor auf einer leeren Zeile
 * für die nächste, außer es folgt schon Text. → {lines, caret} (caret: Zeilennummer für den Cursor, am Zeilenende)
 */
export function placeLines(text, spot, add) {
  const L = String(text || '').replace(/\r/g, '').split('\n');
  if (spot.ins) L.splice(spot.at, 0, ...add); else L.splice(spot.at, 1, ...add);
  const last = spot.at + add.length - 1, nx = last + 1;
  if (L[nx] === undefined || HEAD.test(L[nx].trim())) L.splice(nx, 0, '');
  return { lines: L, caret: L[nx].trim() ? last : nx };
}
/** Vorschläge aus einer Coach-Antwort im Format „1) Zeile || Richtung“: [{t, ly, why}]; ein Scream-Layer (GROSSBUCHSTABEN) am Ende wird abgetrennt. */
export function nextLines(answer, max = 3) {
  const out = [], unq = x => x.replace(/\*\*/g, '').replace(/^[„“"»«‚']+|[“”"«»‘']+$/g, '').trim();
  for (const raw of String(answer || '').split('\n')) {
    const m = raw.trim().match(/^(?:[-*•]\s*)?(\d)[.)]\s*(.+)$/); if (!m) continue;
    const parts = m[2].split(/\s*(?:\|\||‖|\s\|\s)\s*/); let t = unq(parts[0]).replace(/\s*\(\d+\s*(?:S\.?|Silben|syl\w*)?\)\s*$/i, ''), ly = '';
    const lm = t.match(/\s*\(([^()]+)\)\s*$/); if (lm && isCaps(lm[1])) { ly = lm[1].trim(); t = t.slice(0, lm.index); }
    t = unq(t); if (t.length < 2 || t.length > 140 || !/\p{L}/u.test(t) || out.some(x => x.t === t)) continue;
    out.push({ t, ly, why: unq(parts[1] || '').slice(0, 40) });
  }
  return out.slice(0, max);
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
