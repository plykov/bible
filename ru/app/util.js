// Shared helpers: DOM building, references, text normalisation, links.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---- Sanitising HTML from lexicons and live APIs ----

const ALLOWED = new Set(["B", "I", "EM", "STRONG", "BR", "SUP", "SUB", "P", "UL", "OL", "LI", "SMALL", "SPAN", "A"]);

export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ""}</div>`, "text/html");
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType !== Node.ELEMENT_NODE || !ALLOWED.has(child.tagName)) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
          child.replaceWith(...child.childNodes);
        } else child.remove();
        continue;
      }
      const ref = child.getAttribute("data-ref");
      const title = child.getAttribute("title");
      for (const a of [...child.attributes]) child.removeAttribute(a.name);
      if (child.tagName === "A") {
        if (ref) {
          child.setAttribute("data-ref", ref);
          child.setAttribute("href", "#/r/" + refToRoute(ref));
        } else {
          const span = document.createElement("span");
          span.append(...child.childNodes);
          child.replaceWith(span);
          walk(span);
          continue;
        }
      } else if (child.tagName === "SPAN" && title) {
        child.setAttribute("title", title);
        child.className = "cite";
      }
      walk(child);
    }
  };
  const root = doc.body.firstChild;
  walk(root);
  return root.innerHTML;
}

// "Mat.8.8" / "1Co.14.9, 19" -> "Mat.8.8"
export function refToRoute(ref) {
  const m = /^(\w+)\.(\d+)(?:\.(\d+))?/.exec(ref.trim());
  return m ? `${m[1]}.${m[2]}${m[3] ? "." + m[3] : ""}` : ref;
}

// ---- References (синодальная нумерация) ----

let bookIndex = null;
const bookKey = (k) => k.toLowerCase().replace(/ё/g, "е").replace(/[\s.\-]/g, "").replace(/^(\d)(?:я|е|й)(?=[а-я])/, "$1");
export function setBooks(list) {
  bookIndex = new Map();
  for (const b of list) for (const k of [b.id, b.name, ...(b.a || [])]) bookIndex.set(bookKey(k), b.id);
}

// "Ин 3:16", "1 Кор 13", "Пс 22:1-5", "Быт 1.1" -> {book, ch, vs}
export function parseRef(q) {
  if (!bookIndex) return null;
  const m = /^\s*([1-4]?\s*-?[а-яёa-z][а-яёa-z .\-]*?)\s*(\d+)(?:\s*[:.,]\s*(\d+))?(?:\s*[-–]\s*\d+)?\s*$/i.exec(q);
  if (!m) return null;
  const code = bookIndex.get(bookKey(m[1]));
  return code ? { book: code, ch: Number(m[2]), vs: m[3] ? Number(m[3]) : null } : null;
}

// ---- Original-language text ----

// Display form of a tagged word: drop morpheme "/" and punctuation "\" markers.
export const surface = (t) => t.replace(/[/\\]/g, "");

// Fold Hebrew/Greek for matching: no accents, vowels, cantillation; final forms folded.
export function fold(s) {
  return s
    .normalize("NFD")
    .replace(/[֑-ׇ̀-ͯ]/g, "")
    .replace(/[ךםןףץ]/g, (c) => ({ ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" })[c])
    .replace(/ς/g, "σ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export const isHebrew = (s) => /[֐-׿]/.test(s);
export const isGreek = (s) => /[Ͱ-Ͽἀ-῿]/.test(s);

export function langOf(strong, lexMorph = "") {
  if (strong?.startsWith("G")) return "Greek";
  return lexMorph.startsWith("A:") ? "Aramaic" : "Hebrew";
}

// Hebrew morph "HR/Ncfsa": only the first segment carries the language letter.
export function morphParts(m, lang) {
  if (!m) return [];
  if (lang === "grk") return [m];
  const parts = m.split("/");
  const L = parts[0][0];
  return parts.map((p, i) => (i === 0 ? p : L + p));
}

// ---- External study links ----

export function studyLinks(strong, lemma) {
  const num = Number(strong.slice(1, 5));
  const isG = strong[0] === "G";
  const links = [
    ["STEPBible", `https://www.stepbible.org/?q=version=RusSynodal|strong=${strong.slice(0, 5)}`],
    ["Bible Hub (англ.)", `https://biblehub.com/${isG ? "greek" : "hebrew"}/${num}.htm`],
    ["Blue Letter Bible (англ.)", `https://www.blueletterbible.org/lexicon/${isG ? "g" : "h"}${num}/kjv/${isG ? "tr" : "wlc"}/0-1/`],
  ];
  if (isG && lemma) {
    links.push(["Logeion (англ.)", `https://logeion.uchicago.edu/${encodeURIComponent(lemma)}`]);
    links.push(["Perseus, LSJ (англ.)", `https://www.perseus.tufts.edu/hopper/morph?l=${encodeURIComponent(lemma)}&la=greek`]);
  }
  if (lemma) links.push(["Викисловарь", `https://ru.wiktionary.org/wiki/${encodeURIComponent(lemma.normalize("NFD").replace(/[\u0591-\u05C7]/g, "").normalize("NFC"))}`]);
  if (!isG) links.push(["CAL (арамейский)", "https://cal.huc.edu/"]);
  return links;
}

// orig — тот же стих в нумерации оригинала (так его понимает STEPBible)
export function verseLinks(orig, testament) {
  const links = [["STEPBible", `https://www.stepbible.org/?q=version=RusSynodal|reference=${orig}`]];
  if (testament === "NT") links.push(["Рукописи (NTVMR)", "https://ntvmr.uni-muenster.de/manuscript-workspace"]);
  return links;
}

// Префикс «ru:» отделяет настройки от английского приложения на том же домене.
export function store(key, fallback) {
  try {
    const v = localStorage.getItem("ru:" + key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem("ru:" + key, JSON.stringify(value));
  } catch {}
}

// replaceChildren() that skips null/false (replaceChildren would print "null").
export function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
  return el;
}
