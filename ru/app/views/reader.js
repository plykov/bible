// Chapter reader: interlinear words, variant markers, Septuagint and Dead Sea Scrolls parallels.
import * as data from "../data.js";
import { fill, h, store, save, surface, verseLinks } from "../util.js";
import { openWord } from "../panel.js";
import { DSS_LEGEND, findspot, renderDss, substantive } from "../dss.js";
import { CLAUSE_KIND, CLAUSE_RELATION, CLAUSE_TYPE, FUNCTION, FUNCTION_GROUP, FUNCTION_SHORT, GREEK_CLASS, GREEK_CLAUSE_ROLE, GREEK_ROLE, GREEK_ROLE_GROUP, GREEK_ROLE_SHORT, PHRASE_TYPE, ruleLabel, textType } from "../syntax.js";

const DEFAULTS = { syn: true, translit: true, gloss: true, strong: false, morph: false, lxx: false, dss: false, syntax: false, variants: true };

export async function renderReader(app, { book, ch, vs, w, dss: forceDss }) {
  const { books } = await data.books();
  const b = books.find((x) => x.id === book) || books[0];
  ch = Math.min(Math.max(1, ch || 1), b.ch);
  const opts = { ...DEFAULTS, ...store("reader-opts", {}) };
  if (forceDss) {
    opts.dss = true;
    save("reader-opts", opts);
  }
  const ot = b.t === "OT";
  const loaded = { lxx: false, dss: false };
  let syntax = null;  // BHSA chapter data, loaded on demand

  const nav = h("div", { class: "reader-nav" },
    h("select", { "aria-label": "Книга", onchange: (e) => (location.hash = `#/r/${e.target.value}.1`) },
      h("optgroup", { label: "Ветхий Завет (еврейский и арамейский)" },
        books.filter((x) => x.t === "OT").map((x) => h("option", { value: x.id, selected: x.id === b.id }, x.name))),
      h("optgroup", { label: "Новый Завет (греческий)" },
        books.filter((x) => x.t === "NT").map((x) => h("option", { value: x.id, selected: x.id === b.id }, x.name)))),
    h("select", { "aria-label": "Глава", onchange: (e) => (location.hash = `#/r/${b.id}.${e.target.value}`) },
      Array.from({ length: b.ch }, (_, i) => h("option", { value: i + 1, selected: i + 1 === ch }, `Глава ${i + 1}`))),
    h("a", { class: "btn", href: prevHref(books, b, ch), "aria-label": "Предыдущая глава" }, "‹"),
    h("a", { class: "btn", href: nextHref(books, b, ch), "aria-label": "Следующая глава" }, "›"),
  );

  const toggles = h("div", { class: "toggles" },
    toggle("syn", "Синодальный перевод"), toggle("translit", "Транслитерация"), toggle("gloss", "Слова по-русски"), toggle("strong", "Номера Стронга"),
    toggle("morph", "Грамматика"), toggle("variants", "Разночтения"),
    ot && b.lxx ? toggle("lxx", "Септуагинта") : null,
    ot && b.dss ? toggle("dss", "Свитки Мёртвого моря") : null,
    toggle("syntax", "Синтаксис"),
  );

  function toggle(key, label) {
    return h("label", { class: "toggle" },
      h("input", { type: "checkbox", checked: opts[key], onchange: (e) => {
        opts[key] = e.target.checked;
        save("reader-opts", opts);
        applyOpts();
        if ((key === "lxx" || key === "dss") && e.target.checked) loadParallels();
        if (key === "syntax") (e.target.checked ? applySyntax() : removeSyntax());
      } }), label);
  }

  const body = h("div", { class: `chapter ${ot ? "ot" : "nt"}` }, h("p", { class: "muted" }, "Загрузка…"));
  const langNote = ot
    ? "Еврейский текст: Ленинградский кодекс (STEPBible TAHOT). Арамейские слова отмечены. Нумерация синодальная."
    : "Греческий текст: STEPBible TAGNT (основа NA27/28; TR, византийский, SBL, WH, Трегеллес, Tyndale House). Нумерация синодальная.";
  fill(app, 
    h("section", { class: "reader" },
      h("h1", {}, `${b.name} ${ch}`),
      nav, toggles,
      h("p", { class: "note" }, langNote),
      body),
  );

  function applyOpts() {
    for (const [k, v] of Object.entries(opts)) body.classList.toggle(`hide-${k}`, !v);
  }
  applyOpts();

  const verses = await data.chapter(b.id, ch);
  fill(body, ...verses.map((v) => renderVerse(b, ch, v, ot)));
  if (opts.lxx || opts.dss) loadParallels();
  if (opts.syntax) await applySyntax();

  if (vs) {
    const el = body.querySelector(`[data-v="${vs}"]`);
    if (el) {
      el.classList.add("focus");
      el.scrollIntoView({ block: "center" });
      if (w) {
        const word = el.querySelectorAll(".word")[w - 1];
        if (word) {
          word.classList.add("hit");
          word.click();
        }
      }
    }
  } else window.scrollTo(0, 0);

  // ---- Syntax (ETCBC BHSA): clause rows indented by text hierarchy, phrase functions ----
  async function applySyntax() {
    syntax ??= await data.syntaxChapter(b.id, ch);
    if (!syntax) return;
    for (const el of body.querySelectorAll(".verse")) {
      const s = syntax[el.dataset.v];
      const wordsEl = el.querySelector(".words");
      if (!s || el.querySelector(".clauses")) continue;
      const buttons = [...wordsEl.children];
      buttons.forEach((btn, i) => {
        const ph = s.p[s.w[i]];
        btn.querySelector(".fn")?.remove();
        if (!ph) return;
        const [fn, ptyp] = ph;
        btn.dataset.group = (ot ? FUNCTION_GROUP : GREEK_ROLE_GROUP)[fn] || "other";
        btn.dataset.phrase = s.w[i];
        const title = ot ? `${FUNCTION[fn] || fn} · ${PHRASE_TYPE[ptyp] || ptyp}` : `${GREEK_ROLE[fn] || fn} · ${GREEK_CLASS[ptyp] || ptyp}`;
        btn.append(h("span", { class: "fn", title }, (ot ? FUNCTION_SHORT : GREEK_ROLE_SHORT)[fn] || fn));
      });
      const rows = s.a.map(([, , tab, typ, txt, rela, kind]) => {
        if (!ot) {
          // Greek: constituent order of the clause, and its role in the parent clause.
          return h("div", { class: "clause", style: `--tab:${tab}` },
            h("span", { class: "clabel", dir: "ltr", title: [`Предложение: ${ruleLabel(typ)}`, rela && GREEK_CLAUSE_ROLE[rela] && GREEK_CLAUSE_ROLE[rela]].filter(Boolean).join(" · ") },
              typ, rela && GREEK_CLAUSE_ROLE[rela] ? h("span", { class: "crel" }, ` · ${GREEK_CLAUSE_ROLE[rela]}`) : null),
            h("div", { class: "cwords" }));
        }
        const tt = textType(txt);
        return h("div", { class: "clause", style: `--tab:${tab}` },
          h("span", { class: "clabel", dir: "ltr", title: [CLAUSE_TYPE[typ], kind && `${CLAUSE_KIND[kind]} предложение`, rela && rela !== "NA" && CLAUSE_RELATION[rela], tt && `тип текста: ${tt.path}`].filter(Boolean).join(" · ") },
            tt ? h("span", { class: `tt tt-${tt.letter}` }, tt.badge) : null,
            (CLAUSE_TYPE[typ] || typ),
            rela && rela !== "NA" ? h("span", { class: "crel" }, ` · ${CLAUSE_RELATION[rela] || rela}`) : null),
          h("div", { class: "cwords" }));
      });
      let layout = rows;
      if (s.c) {
        // Greek clauses nest: lay out runs of consecutive words of the same clause,
        // so a clause resumed after an embedded one gets a continuation row.
        layout = [];
        let ci = s.c.find((c) => c >= 0) ?? -1;  // leading unaligned words join the first clause
        if (ci < 0 || !rows.length) continue;
        const seen = new Set();
        buttons.forEach((btn, i) => {
          const c = s.c[i] >= 0 ? s.c[i] : ci;  // unaligned words stay with the previous clause
          if (c !== ci || !layout.length) {
            if (!rows[c]) return;
            const row = rows[c].cloneNode(true);
            if (seen.has(c)) row.classList.add("cont");
            seen.add(c);
            layout.push(row);
            ci = c;
          }
          layout[layout.length - 1].querySelector(".cwords").append(btn);
        });
      } else {
        let row = 0;
        buttons.forEach((btn, i) => {
          const at = s.a.findIndex(([first, last]) => i + 1 >= first && i + 1 <= last);
          if (at >= 0) row = at;  // unaligned words stay with the previous clause
          rows[row]?.querySelector(".cwords").append(btn);
        });
      }
      el._words = buttons;
      wordsEl.hidden = true;
      wordsEl.after(h("div", { class: "clauses", dir: ot ? "rtl" : "ltr" }, layout));
    }
  }
  function removeSyntax() {
    for (const el of body.querySelectorAll(".verse")) {
      const wordsEl = el.querySelector(".words");
      if (!el._words) continue;
      wordsEl.append(...el._words);
      el.querySelector(".clauses")?.remove();
      wordsEl.hidden = false;
      el._words = null;
    }
  }

  async function loadParallels() {
    if (opts.dss && !loaded.dss && b.dss) {
      loaded.dss = true;
      const dss = await data.dssChapter(b.id, ch);
      let n = 0;
      for (const el of body.querySelectorAll(".verse")) {
        const rows = dss?.[el.dataset.v];
        if (!rows) continue;
        n++;
        el.append(h("div", { class: "parallel dss" },
          h("span", { class: "plabel" }, "Свитки"),
          h("div", { class: "dss-rows" }, rows.map(([scroll, frag, text, codes = "", notes = []]) => {
            const diff = substantive(codes, notes);
            return h("div", { class: "dss-row" },
              h("span", { class: "scroll", title: [findspot(scroll), frag && `фрагмент/колонка ${frag}`].filter(Boolean).join(" · ") }, scroll),
              h("span", { class: "dss-text", lang: "he", dir: "rtl" }, renderDss(text, codes, notes)),
              diff ? h("span", { class: "dss-diff", title: "Значимые отличия этого свитка от масоретского текста" }, `≠ МТ ${diff}`) : null);
          }))));
      }
      const spelling = h("label", { class: "toggle" },
        h("input", { type: "checkbox", checked: store("dss-spelling", false), onchange: (e) => {
          save("dss-spelling", e.target.checked);
          body.classList.toggle("show-spelling", e.target.checked);
        } }), " отмечать и различия в написании");
      body.classList.toggle("show-spelling", store("dss-spelling", false));
      body.prepend(h("div", { class: "note dss-note" },
        h("p", {}, `Свитки Мёртвого моря: стихов этой главы в свитках — ${n}. `,
          h("a", { href: `#/dss/${b.id}` }, `Все разночтения свитков: ${b.name} →`)),
        h("p", {}, "Сравнение с масоретским текстом по словам: ",
          h("span", { class: "v-x" }, "другое слово"), " (наведите, чтобы увидеть масоретское) · ",
          h("span", { class: "v-plus" }, "нет в МТ"), " · ",
          h("span", { class: "v-omit" }, "⟨слово МТ здесь отсутствует⟩"), " · ",
          h("span", { class: "v-m" }, "только приставка/окончание"), " · ",
          h("span", { class: "v-u" }, "возможно, буквы неясны"), ". Различия в написании (лишние буквы-огласовки, например לוא вместо לא) не отмечаются, если не выбрать: ", spelling),
        h("p", {}, "Знаки свитка: ",
          DSS_LEGEND.map(([k, label]) => [h("span", { class: `dss-key ${k}` }, "אבג"), ` ${label}  `]),
          "Восстановленные буквы не считаются отличиями. Наведите на название свитка, чтобы узнать, где он найден. Данные: ETCBC/CACCHT (транскрипции М. Абегга), CC BY-NC 4.0.")));
    }
    if (!opts.lxx || loaded.lxx || !b.lxx) return;
    loaded.lxx = true;
    const lxx = await data.lxxChapter(b.id, ch);
    for (const el of body.querySelectorAll(".verse")) {
      const words = lxx?.[el.dataset.v];
      if (words) {
        el.append(h("div", { class: "parallel lxx", lang: "grc" },
          h("span", { class: "plabel" }, "LXX"),
          h("span", { class: "ptext" }, words.map((x) => x[0]).join(" "))));
      }
    }
    body.prepend(h("p", { class: "note lxx-note" }, "Септуагинта (Суит, 1909–30) в своей нумерации, близкой к синодальной (особенно в Псалтири); местами, например у Иеремии, она расходится."));
  }
}

function renderVerse(b, ch, v, ot) {
  const words = v.w.map((w, i) => renderWord(b, ch, v.n, w, i + 1, ot));
  const label = v.nl || v.n;
  const [, oc, ov] = v.o.split(".");
  const heb = `${oc}:${ov}` !== `${ch}:${v.n}` ? h("span", { class: "alt-ref", title: "Номер в еврейском/западном издании" }, `ориг. ${oc}:${ov}`) : null;
  return h("div", { class: "verse", "data-v": v.n },
    h("div", { class: "vhead" },
      h("a", { class: "vnum", href: `#/r/${b.id}.${ch}.${v.n}` }, label), heb,
      h("span", { class: "vlinks" }, verseLinks(v.o, b.t).map(([n, u]) => h("a", { href: u, target: "_blank", rel: "noopener" }, n)))),
    v.r ? h("p", { class: "rst" }, v.r) : null,
    h("div", { class: "words", dir: ot ? "rtl" : "ltr" }, words),
  );
}

function renderWord(b, ch, vs, w, idx, ot) {
  const classes = ["word"];
  let badge = null;
  if (ot) {
    if (w.m?.[0] === "A") classes.push("aramaic");
    if (w.k) {
      classes.push("variant");
      badge = h("span", { class: "badge", title: otVariantTitle(w.k) }, w.k);
    }
  } else if (w.k) {
    classes.push("variant");
    if (!w.k.includes("N")) classes.push("not-na");
    badge = h("span", { class: "badge", title: `Издания: ${w.e || "все"}` }, w.k);
  }
  if (w.mv) classes.push("meaning-variant");
  return h("button", { class: classes.join(" "), type: "button", onclick: (e) => openWord(e.currentTarget, { b, ch, vs, idx, w, ot }) },
    h("span", { class: "orig", lang: ot ? (w.m?.[0] === "A" ? "arc" : "he") : "grc" }, surface(w.t)),
    h("span", { class: "translit" }, w.x),
    h("span", { class: "gloss" }, w.g),
    h("span", { class: "strong" }, w.s || ""),
    h("span", { class: "morph" }, w.m),
    badge,
  );
}

function otVariantTitle(k) {
  const codes = { L: "Ленинградский", Q: "кере (читать)", K: "кетив (написано)", R: "восстановлено", X: "по LXX (BHS/BHK)", A: "Алеппский", B: "BHS" };
  return k.replace(/[A-Z]/g, (c) => (codes[c] ? `${c}=${codes[c]} ` : c));
}

function prevHref(books, b, ch) {
  if (ch > 1) return `#/r/${b.id}.${ch - 1}`;
  const i = books.indexOf(b);
  const p = books[(i - 1 + books.length) % books.length];
  return `#/r/${p.id}.${p.ch}`;
}
function nextHref(books, b, ch) {
  if (ch < b.ch) return `#/r/${b.id}.${ch + 1}`;
  const n = books[(books.indexOf(b) + 1) % books.length];
  return `#/r/${n.id}.1`;
}
