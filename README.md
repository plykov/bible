# Interlinear Bible

A static Hebrew / Aramaic / Greek interlinear Bible for GitHub Pages. It has no server and no
build step for the frontend: plain ES modules plus pre-built JSON shards.

**What it does**

- **Reader:** every word of the OT (Leningrad Codex) and NT shown with transliteration,
  English gloss, Strong's number and grammar. Aramaic words are marked.
- **Textual variants:** OT Ketiv/Qere, Aleppo and BHS readings; NT readings across 8 editions
  (NA28, NA27, Tyndale House, SBL, Westcott-Hort, Tregelles, TR, Byzantine).
- **Parallels:** under each verse of the Hebrew Bible:
  - the Septuagint (Swete);
  - **Dead Sea Scrolls** readings from 262 scrolls (7,620 verses), each labelled with scroll,
    fragment and findspot. Editorial signs are shown as styles: reconstructed letters faint,
    uncertain dotted, scribal erasures struck through, supralinear raised. Try Isaiah 53:11
    (אור "light" in 1QIsaᵃ) or Deuteronomy 32:8 (בני אלוהים in 4Q37).
  - **word-by-word comparison with the Masoretic text**: different words, extra words and
    missing words are highlighted, with the Masoretic word shown on hover. Spelling-only
    differences (לוא / לא, נפשוה / נפשו, כיא / כי) are recognised and left unmarked, and
    reconstructed letters are never counted. `#/dss` lists all 1,650 verses with substantive
    differences, by book. The rules live in `scripts/dss_compare.py`, with known cases in
    `scripts/test_dss_compare.py`.
- **Syntax:** a switch lays each verse out clause by clause, with every word tagged and
  colour-coded by its role:
  - **Hebrew Bible (ETCBC BHSA):** indented by the ETCBC text hierarchy and labelled with clause
    type (Wayyiqtol-X, nominal clause …) and text type (Narrative / Quotation / Discourse);
    phrase functions: subject, predicate, object, complement, vocative …
  - **New Testament (MACULA Greek):** clauses nested as subordinate clauses (object, adverbial,
    subject clause …), labelled with constituent order (S-V-O, P-VC-S …); a clause resumed
    after an embedded one gets a "(cont.)" row; roles: subject, verb, copula, object, indirect
    object, predicate, adverbial.
- **Word panel:** click any word for its morpheme breakdown, expanded grammar, syntactic
  role and clause, variants, dictionary entry and external study links.
- **Word study:** abridged BDB or Abbott-Smith, full LSJ for Greek, and Jastrow/BDB/Klein from
  Sefaria for Hebrew and Aramaic. Shows how the word is translated, and every occurrence grouped
  by English rendering, sense, **syntactic role** (e.g. אֱלֹהִים: Subject 966×, Complement 562×,
  Object 390×; θεός: Subject 408×, Adverbial 336×, Object 310×) or book, with verse snippets.
- **Search:**
  - an English word → every Hebrew/Aramaic/Greek word rendered that way, with counts and
    verse links (`love` → אָהַב, ἀγαπάω, ἀγάπη, φιλέω …)
  - **meaning field**: other Hebrew, Aramaic and Greek words for the same idea, even when the
    interlinear doesn't translate them with that English word. It draws on MACULA semantic
    domains (Louw–Nida, SDBH), cross-language synonym scores and Septuagint Hebrew↔Greek
    pairs. Curated notes check popular word lists (e.g. the "Greek words for love") against
    the texts.
  - tick any set of words → all their verses, plus the verses where two or more occur together
    (e.g. ἀγαπάω + φιλέω → John 21:15–16)
  - short phrases across both testaments (`in Christ`, `mercy and love`, `spirit of God`):
    - exact wording in the word-for-word English, via a positional index, with an "original
      words behind it" breakdown (`in Christ` → ἐν + Χριστός ×83)
    - by meaning: the original words for each term close together, widened with close
      synonyms and Septuagint equivalents (`mercy and love` → חֶסֶד + אָהֵב, רַחֲמִים + חֶסֶד,
      ἔλεος + ἀγάπη), with Hebrew Bible / New Testament counts
    - a **Direct / Narrow / Broad** switch sets how far "by meaning" reaches, for phrases and for
      the related-words list. It is remembered between visits and kept in the URL. The presets
      are `SCOPES` in `web/app/search.js`.
  - Hebrew or Greek (vowels and accents ignored), Strong's numbers (`H7225`), or references
    (`Jn 1:1`)

## Install as an app (PWA)

The site is a Progressive Web App: use "Install app" in the top bar (Chrome, Edge, Android) or
Share → Add to Home Screen (Safari on iPhone/iPad).

- **Offline:** the app shell is precached on first visit. Every chapter, dictionary entry and
  index you open is kept and refreshed in the background (stale-while-revalidate). The
  **Offline** page (`#/offline`) downloads whole sets in advance (Hebrew Bible text 38 MB, NT
  text 13 MB, dictionaries, LSJ, occurrences, search, syntax, Dead Sea Scrolls, Septuagint;
  about 143 MB in all), shows storage used, and requests persistent storage.
- **Text size:** the **Aa** button in the top bar sets the overall text size (80–160%) and,
  separately, the Hebrew & Greek size (80–200%). Settings are saved on the device and applied
  before the first paint.
- **Updates:** `scripts/build_pwa.py` writes the shell version into `web/sw.js`. After each
  deploy the app shows "A new version is available — Reload"; downloaded data is kept.

## Russian app (Подстрочник)

A second, separate PWA with the same features in Russian lives at `/ru/` (keep the trailing
slash). Install whichever you want, or both: the two have their own names, icons, settings and
offline storage.

- **Text:** the Synodal translation with Strong's numbers, shown under each verse number, with
  **Synodal chapter and verse numbering** throughout.
- **Word glosses:** the Synodal words tagged with the same Strong's number. This is a
  correspondence, not a new interlinear translation; about 73% of original words have one, the
  rest show "—".
- **Lexicon:** a Russian translation of Strong's (AO Bible, CC BY-SA). There is no open Russian
  equivalent of BDB, Abbott-Smith or LSJ, so those appear in English and are labelled so.
  Variant notes and Sefaria entries are also English.
- **Search:** Russian words and phrases by dictionary form (pymorphy3).

Both apps share one web origin, and the English app's scope (`/`) contains `/ru/`. If the
English app is already installed, the Russian page reloads once on first visit to hand over to
its own service worker, and some browsers may open `/ru/` links inside the English app. Fully
non-overlapping apps would need the Russian one in its own repository.

Build it after the English data:

```bash
pip install pymorphy3 pymorphy3-dicts-ru
```

```bash
python3 ru/build/fetch.py
```

```bash
python3 ru/build/build_ru.py
```

```bash
python3 ru/build/build_app.py
```

The app's source is in `ru/`; the build writes `web/ru/` (git-ignored).

## Run locally

```bash
python3 scripts/fetch_sources.py
```

```bash
python3 scripts/build_data.py
```

```bash
python3 scripts/build_pwa.py
```

```bash
python3 -m http.server -d web 8000
```

Then open http://localhost:8000. The first two steps download the pinned upstream data
(about 190 MB) and write about 125 MB of JSON to `web/data/` (git-ignored).

`python3 scripts/test_stem.py` checks that the Python stemmer (used to build the search index)
and the JavaScript stemmer (used in the browser) agree on every English gloss word.

## Deploy

`.github/workflows/pages.yml` fetches the sources, builds the data, runs the tests, and deploys
`web/` to GitHub Pages on every push to the default branch. One-time setup: **Settings → Pages
→ Source: GitHub Actions**.

## Layout

```
scripts/sources.json     upstream datasets pinned to commits
scripts/fetch_sources.py sparse, shallow checkouts into .cache/sources
scripts/build_data.py    TAHOT/TAGNT/lexicons/LXX/phrase index → web/data/*.json
scripts/build_dss.py     Dead Sea Scrolls Text-Fabric → web/data/dss
scripts/dss_compare.py   DSS ↔ Masoretic word alignment and classification
scripts/build_bhsa.py    BHSA clauses/phrases aligned to TAHOT words → web/data/syntax
scripts/build_greek_syntax.py MACULA Greek clause trees aligned to TAGNT words → web/data/syntax
scripts/tf.py            minimal Text-Fabric reader (DSS, BHSA)
scripts/build_related.py MACULA synonyms/domains/LXX pairs → web/data/rel, domains.json
web/app/concepts.json    curated notes on well-known word sets (checked against the data)
scripts/build_pwa.py     precache list, offline sets, web/sw.js from scripts/sw.template.js
web/manifest.webmanifest PWA manifest; web/icons/ app icons
scripts/stem.py          English stemmer (mirrors web/app/stem.js)
web/index.html           app shell
web/app/                 main.js (router), data.js, search.js, panel.js, views/*
docs/research/           data-source research and licence notes
```

## Data & licences

Non-commercial study tool. See the in-app **Sources** page and
[docs/research/data-sources.md](docs/research/data-sources.md).

- **STEPBible Data** (TAHOT, TAGNT, TBESH, TBESG, TFLSJ, TEHMC/TEGMC): CC BY 4.0, Tyndale
  House Cambridge / www.STEPBible.org
- **Swete LXX** (Eliran Wong): public-domain text, GPL-3.0 repository
- **Dead Sea Scrolls** (ETCBC/CACCHT, Abegg transcriptions): CC BY-NC 4.0
- **ETCBC BHSA** 2021 (clause and phrase data): CC BY-NC 4.0
- **MACULA Hebrew & Greek** (Biblica / Clear Bible): CC BY 4.0; semantic domains used with
  permission of UBS
- **Sefaria** (live): Jastrow, BDB and Klein dictionaries on the word-study page
- Russian app only: **Synodal translation with Strong's numbers** (swmail/RST, public domain),
  **Russian Strong's** (AO Bible, CC BY-SA), **Clear-Bible Alignments** (verse numbering table)

## Roadmap

- [x] MACULA semantic domains, synonyms and Hebrew↔LXX links (related words, meaning field)
- [x] Curated concept notes (`web/app/concepts.json`): love, time, life, word, know
- [x] Dead Sea Scrolls readings as verse parallels
- [x] Word-level DSS ↔ Masoretic comparison and variant lists
- [x] ETCBC BHSA clause and phrase data (syntax view, roles in word study)
- [x] MACULA Greek syntax for the New Testament
- [ ] ETCBC Peshitta (Syriac OT)
- [ ] Rahlfs LXX with morphology (requires the CCAT user declaration first)
- [ ] CNTR / NTVMR early-manuscript readings for the NT
- [ ] Map LXX ↔ Hebrew versification with STEPBible TVTMS (Psalms, Jeremiah)
