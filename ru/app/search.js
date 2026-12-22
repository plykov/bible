// Поиск: русское слово -> слова оригинала, фразы, еврейский/греческий, номера Стронга.
import { domains, lex, lemmas, occurrences, phrasePostings, phraseVerses, related, ruIndex } from "./data.js";
import { initLemmas, lemma as stem, tokens } from "./lemma.js";
import { fold, save, store } from "./util.js";

const STOP = new Set(
  ("и в во не на с со а но к ко у о об обо по за из изо от ото для до же ли бы то что как так это эти тот та те он она оно они " +
   "я ты мы вы мой твой свой его ее их наш ваш быть был была было были есть будет будут да ни при под над между чрез через").split(" "),
);

export function contentTerms(query) {
  const all = tokens(query);
  const content = all.filter((t) => !STOP.has(t));
  return content.length ? content : all;
}

// Decide which lemmas are the main answers for an English word, and which are
// rare or incidental renderings shown in a collapsed "also rendered" list.
// `hits` is [{strong, count, entry}] sorted by count, where count = how many
// times this English word renders that lemma in the interlinear.
export function rankLemmas(hits) {
  const total = hits.reduce((s, x) => s + x.count, 0);
  const threshold = Math.max(2, total * 0.01);
  // Русское слово в глоссе может попасть к соседнему предлогу («по любви» — διά), поэтому
  // основным считается слово, для которого это заметная доля (от 5 %) всех его употреблений.
  const isMain = (x) => x.count >= threshold && x.count >= 0.05 * (x.entry?.n || 0);
  const main = hits.filter(isMain);
  const rare = hits.filter((x) => !isMain(x));
  return { main: main.length ? main : hits.slice(0, 5), rare: main.length ? rare : hits.slice(5) };
}

// Which glosses (by index) of an occurrence table contain the stemmed term.
export function glossMask(occ, st) {
  return occ.g.map((g) => tokens(g).some((t) => stem(t) === st));
}

export async function matchingOccurrences(strong, st) {
  await initLemmas();
  const occ = await occurrences(strong);
  if (!occ) return [];
  if (!st) return occ.o;
  const mask = glossMask(occ, st);
  return occ.o.filter((o) => mask[o[2]]);
}

export async function searchWord(term) {
  await initLemmas();
  const st = stem(term);
  const idx = await ruIndex(st);
  if (!idx) return { term, stem: st, main: [], rare: [], dictionary: [], family: [] };
  const hits = await Promise.all(idx.r.map(async ([strong, count]) => ({ strong, count, entry: await lex(strong) })));
  const dictionary = await Promise.all((idx.lx || []).slice(0, 40).map(async (strong) => ({ strong, entry: await lex(strong) })));
  return { term, stem: st, ...rankLemmas(hits), dictionary: dictionary.filter((d) => d.entry), family: idx.f || [] };
}

// Phrase: find verses where each content word is rendered by some lemma, with the
// original words close together (original word order often differs from English).
export async function searchPhrase(query, order, scope = SCOPES.narrow) {
  await initLemmas();
  const terms = contentTerms(query);
  const perTerm = [];
  for (const term of terms) {
    const st = stem(term);
    const idx = await ruIndex(st);
    if (!idx) return { terms, verses: [], missing: term };
    // Lemmas covering ~98% of this word's renderings, at most 10.
    const total = idx.r.reduce((s, [, c]) => s + c, 0);
    let acc = 0;
    const cands = [];
    for (const [strong, c] of idx.r) {
      if (cands.length >= 10 || acc >= total * 0.98) break;
      cands.push(strong);
      acc += c;
    }
    const byRef = new Map();
    const push = (ref, w, strong, rel) => {
      if (!byRef.has(ref)) byRef.set(ref, []);
      byRef.get(ref).push({ w, strong, rel });
    };
    for (const strong of cands) {
      for (const [ref, w] of await matchingOccurrences(strong, st)) push(ref, w, strong, false);
    }
    if (scope.syn) {
      // Add close synonyms / LXX equivalents, matching all their occurrences.
      const extra = new Set();
      for (const strong of cands) {
        const rel = await related(strong);
        for (const [k, d] of rel?.syn || []) if (d <= scope.syn) extra.add(k);
        // Only strong Septuagint pairs, relative to the word's main equivalent.
        const top = rel?.lxx?.[0]?.[1] || 0;
        for (const [k, n] of rel?.lxx || []) if (n >= Math.max(scope.lxxMin, top * scope.lxxShare)) extra.add(k);
      }
      for (const c of cands) extra.delete(c);
      // Skip related words far more frequent than this term's own matches
      // (e.g. אָמַר "say" for "word"): they would flood the results.
      const cap = Math.max(scope.capFactor * total, 300);
      for (const strong of extra) {
        const occ = (await occurrences(strong))?.o || [];
        if (occ.length > cap) continue;
        for (const [ref, w] of occ) push(ref, w, strong, true);
      }
    }
    perTerm.push({ term, st, byRef });
  }
  const window = terms.length + 3;
  const verses = [];
  for (const [ref, first] of perTerm[0].byRef) {
    if (!perTerm.every((p) => p.byRef.has(ref))) continue;
    const lists = perTerm.map((p) => p.byRef.get(ref));
    const pick = distinctPick(lists.map((l) => [...new Set(l.map((x) => x.w))]), window);
    if (pick) verses.push({ ref, hits: lists.flat().filter((x) => pick.includes(x.w)) });
  }
  verses.sort((a, b) => order(a.ref) - order(b.ref));
  return { terms, verses };
}

// ---- Точная фраза: соседние слова синодального текста (по начальным формам) ----

export async function phraseExact(query) {
  await initLemmas();
  const stems = tokens(query).map(stem);
  if (!stems.length) return { stems, verses: [] };
  const [vs, ...lists] = await Promise.all([phraseVerses(), ...stems.map(phrasePostings)]);
  const missing = stems.find((_, i) => !lists[i]);
  if (missing) return { stems, verses: [], missing, otCount: vs.ot };
  const KEY = 4096;
  const rest = lists.slice(1).map((l) => new Map(l.map(([v, t, w]) => [v * KEY + t, w])));
  const byVerse = new Map();
  for (const [v, t, w] of lists[0]) {
    const words = [w];
    let ok = true;
    for (let i = 0; i < rest.length; i++) {
      const next = rest[i].get(v * KEY + t + i + 1);
      if (next === undefined) {
        ok = false;
        break;
      }
      words.push(next);
    }
    if (!ok) continue;
    if (!byVerse.has(v)) byVerse.set(v, new Set());
    words.forEach((x) => x && byVerse.get(v).add(x));  // 0: слово без соответствия в оригинале
  }
  const verses = [...byVerse].sort((a, b) => a[0] - b[0])
    .map(([v, words]) => ({ ref: vs.refs[v], ot: v < vs.ot, words: [...words].sort((a, b) => a - b) }));
  return { stems, verses, otCount: vs.ot };
}

// ---- Meaning field: other original words for the same idea ----

// How far "by meaning" reaches. One switch drives both the phrase expansion
// and the related-words list of a single-word search.
//   syn       max synonym distance added to a phrase term (0 = none)
//   field     max synonym distance listed under "other original words"
//   lxxShare  Septuagint pair must be this share of the word's main pair...
//   lxxMin    ...and occur at least this often
//   capFactor skip expansion words more than this × the term's own matches
export const SCOPES = {
  direct: { id: "direct", label: "Только прямые", syn: 0, field: 0.6, lxxShare: 1, lxxMin: Infinity, capFactor: 0,
    hint: "Только слова оригинала, переведённые вашими словами." },
  narrow: { id: "narrow", label: "Узко", syn: 0.6, field: 0.62, lxxShare: 0.1, lxxMin: 5, capFactor: 3,
    hint: "Добавляет очень близкие синонимы и частые пары из Септуагинты. Точно." },
  broad: { id: "broad", label: "Широко", syn: 0.7, field: 0.75, lxxShare: 0.05, lxxMin: 3, capFactor: 3,
    hint: "Добавляет более далёкие синонимы и редкие пары. Для поиска связей; возможен шум." },
};

export function currentScope(fromUrl) {
  const id = SCOPES[fromUrl] ? fromUrl : store("scope", "narrow");
  if (fromUrl && SCOPES[fromUrl]) save("scope", fromUrl);
  return SCOPES[id] || SCOPES.narrow;
}

// Collects words related to the seed lemmas by three independent signals and
// scores them; a word supported by several signals ranks higher.
//   syn: cross-language synonym distance (MACULA Proximity), lower = closer
//   lxx: Septuagint translation equivalent (Hebrew <-> Greek), with count
//   dom: shares a semantic domain (Louw-Nida / SDBH) with the seeds
export async function meaningField(seeds, exclude = new Set(), scope = SCOPES.narrow) {
  const catalogue = await domains();
  const field = new Map();
  const add = (strong, reason, score) => {
    if (exclude.has(strong)) return;
    if (!field.has(strong)) field.set(strong, { strong, reasons: [], best: {} });
    const f = field.get(strong);
    f.reasons.push(reason);
    f.best[reason.type] = Math.max(f.best[reason.type] || 0, score);
  };
  const domainWeight = new Map();
  for (const seed of seeds) {
    const rel = await related(seed);
    if (!rel) continue;
    for (const [k, d] of rel.syn || []) if (d <= scope.field) add(k, { type: "syn", from: seed, d }, 1 - d);
    const top = rel.lxx?.[0]?.[1] || 0;
    for (const [k, n] of rel.lxx || []) {
      if (n >= Math.min(scope.lxxMin, 5) && n >= top * scope.lxxShare) add(k, { type: "lxx", from: seed, n }, Math.min(0.9, 0.35 + n / 40));
    }
    // Only each seed's primary domain: secondary ones come from special uses
    // (e.g. the participle "lover" tagged as a kind of person) and add noise.
    const [d, n] = rel.dom?.[0] || [];
    if (d) domainWeight.set(d, (domainWeight.get(d) || 0) + n);
  }
  const doms = [...domainWeight].sort((a, b) => b[1] - a[1]).slice(0, 4)
    .filter(([id]) => catalogue[id]).map(([id]) => ({ id, ...catalogue[id] }));
  for (const d of doms) {
    for (const [k, n] of d.m) add(k, { type: "dom", domain: d.id, n }, 0.25 + Math.min(0.25, n / 400));
  }
  const words = [...field.values()]
    .map((f) => ({ ...f, score: Object.values(f.best).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 60);
  await Promise.all(words.map(async (w) => (w.entry = await lex(w.strong))));
  return { domains: doms, words: words.filter((w) => w.entry) };
}

// One word position per term, all different (a single חֶסֶד must not satisfy both
// "mercy" and "love"), spanning at most `window` words. Small backtracking search:
// phrases have a handful of terms and each term only a few positions per verse.
function distinctPick(options, window) {
  const chosen = [];
  const go = (i) => {
    if (i === options.length) return Math.max(...chosen) - Math.min(...chosen) <= window;
    for (const w of options[i]) {
      if (chosen.includes(w)) continue;
      chosen.push(w);
      if (go(i + 1)) return true;
      chosen.pop();
    }
    return false;
  };
  return go(0) ? chosen : null;
}

// Hebrew / Greek / transliteration lookup against the lemma list.
export async function searchOriginal(q) {
  const list = await lemmas();
  const f = fold(q);
  if (!f) return [];
  const out = [];
  for (const [strong, lemma, translit, gloss, n] of list) {
    const fl = fold(lemma);
    const score = fl === f ? 3 : fl.startsWith(f) ? 2 : fl.includes(f) ? 1 : 0;
    if (score) out.push({ strong, lemma, translit, gloss, n, score });
  }
  return out.sort((a, b) => b.score - a.score || b.n - a.n).slice(0, 100);
}

// "H157", "h0157g", "G25" -> lemma keys present in the lexicon
export async function searchStrong(q) {
  const m = /^([HG])0*(\d{1,5})([A-Z])?$/i.exec(q.trim());
  if (!m) return null;
  const base = m[1].toUpperCase() + m[2].padStart(4, "0");
  const want = m[3] ? base + m[3].toUpperCase() : null;
  const list = await lemmas();
  return list
    .filter(([s]) => (want ? s === want : s === base || (s.startsWith(base) && /^[A-Z]$/.test(s.slice(base.length)))))
    .map(([strong, lemma, translit, gloss, n]) => ({ strong, lemma, translit, gloss, n }));
}
