#!/usr/bin/env python3
"""Данные русского приложения: web/ru/data.

Запускается после scripts/build_data.py и берёт из web/data всё, что не зависит от языка
(еврейский и греческий тексты, синтаксис, свитки, Септуагинту, связи слов), а поверх
накладывает Синодальный перевод с номерами Стронга (RST+) и русский словарь Стронга.

Нумерация глав и стихов во всём русском приложении — синодальная (Пс 22 = евр. Пс 23).
Соответствие стихов берётся из таблицы токенов Clear-Bible: каждый русский токен знает и
свой синодальный адрес (id), и адрес стиха оригинала (source_verse). Само пословное
выравнивание Clear-Bible не используется: при проверке оно угадывало однозначные пары
(θεός ↔ Бог) лишь в 40–60 % случаев, а разметка RST+ — в 92–100 %.
"""
import csv
import html
import json
import re
import shutil
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

import pymorphy3

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(HERE))
import morph_ru  # noqa: E402
import translit  # noqa: E402
from books import BOOKS, PROTESTANT  # noqa: E402

EN = ROOT / "web" / "data"
OUT = ROOT / "web" / "ru" / "data"
SRC = ROOT / ".cache" / "sources"
ALIGN = SRC / "alignments" / "data"
RST = SRC / "rst" / "RSTE_verse_words.xml"
STRONG = SRC / "strongs_ru"

MORPH = pymorphy3.MorphAnalyzer()
WORD = re.compile(r"[а-яё]+(?:-[а-яё]+)*", re.I)
SERVICE_POS = {"PREP", "CONJ", "PRCL", "INTJ", "NPRO"}


def jload(p):
    return json.loads(p.read_text(encoding="utf-8"))


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def fold(s):
    return s.lower().replace("ё", "е")


_lemma_cache = {}


def lemma(word):
    """Начальная форма (pymorphy3) без ё."""
    w = fold(word)
    if w not in _lemma_cache:
        p = MORPH.parse(w)[0]
        _lemma_cache[w] = (fold(p.normal_form), p.tag.POS)
    return _lemma_cache[w][0]


def pos_of(word):
    lemma(word)
    return _lemma_cache[fold(word)][1]


def bucket(strong):
    m = re.match(r"([HG])(\d+)", strong)
    return f"{m.group(1)}{int(m.group(2)) // 100:02d}" if m else None


def pref(s):
    """Имя файла-шарда по первым двум буквам (как в app/data.js)."""
    return (s + "_")[:2]


# ---------------------------------------------------------------- Синодальный текст и выравнивание

def read_tsv(path):
    with open(path, encoding="utf-8", newline="") as f:
        yield from csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE)


def orig_key(ref):
    """'BBCCCVVV' -> (код книги, глава, стих)."""
    return PROTESTANT[int(ref[:2]) - 1], int(ref[2:5]), int(ref[5:8])


OSIS = dict(zip(
    "Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer "
    "Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal "
    "Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev".split(),
    PROTESTANT))
NS = "{http://www.bibletechnologies.net/2003/OSIS/namespace}"


def versification():
    """(книга, гл, ст) оригинала -> [(книга, гл, ст) по-синодальному]."""
    out = defaultdict(set)
    for part in ("ot", "nt"):
        for r in read_tsv(ALIGN / "rus" / "targets" / "RUSSYN" / f"{part}_RUSSYN.tsv"):
            syn = orig_key(r["id"][:8])
            out[orig_key(r["source_verse"] or r["id"][:8])].add(syn)
    return {k: sorted(v) for k, v in out.items()}


def read_rst():
    """Синодальный текст с номерами Стронга: (книга, гл, ст) -> [(фрагмент текста, (H0430, …))].

    Нумерация в файле синодальная (в заголовке ошибочно указана KJV)."""
    verses = {}

    def walk(el, out, strongs):
        tag = el.tag.replace(NS, "")
        if tag in ("note", "title"):
            return
        if tag == "w":
            strongs = tuple(a + b.zfill(4) for a, b in re.findall(r"strong:([HG])0*(\d+)", el.get("lemma", "")))
        if el.text:
            out.append((el.text, strongs))
        for child in el:
            walk(child, out, strongs)
            if child.tail:
                out.append((child.tail, strongs if tag == "w" else ()))

    for v in ET.parse(RST).getroot().iter(NS + "verse"):
        book, ch, vs = v.get("osisID").split(".")
        if book in OSIS:
            out = []
            walk(v, out, ())
            verses[(OSIS[book], int(ch), int(vs))] = out
    return verses


def plain(segments):
    """Текст стиха из фрагментов. В исходном файле местами пропущен пробел между соседними
    словами («благовествованию<w/>моему») и после знака препинания — он восстанавливается."""
    out = ""
    for text, _ in segments:
        if out[-1:].isalpha() and text[:1].isalpha():
            out += " "
        out += text
    out = re.sub(r"([,;:.!?])(?=[А-Яа-яЁё])", r"\1 ", out)
    return re.sub(r" ([,.;:!?])", r"\1", re.sub(r"\s+", " ", out)).strip()


def match_strongs(segments, words, keys):
    """Привязать размеченные русские слова к словам оригинала по номерам Стронга.

    keys[i] — множество номеров i-го слова оригинала. k-е вхождение номера в русском стихе
    достаётся k-му слову с этим номером (лишние — последнему). Возвращает
    {номер слова: [индексы фрагментов]}."""
    holders = defaultdict(list)
    for i, ks in enumerate(keys, 1):
        for k in ks:
            holders[k].append(i)
    seen = Counter()
    out = defaultdict(list)
    for si, (text, strongs) in enumerate(segments):
        if not strongs or not WORD.search(text):
            continue
        for k in strongs:
            cands = holders.get(k)
            if cands:
                wi = cands[min(seen[k], len(cands) - 1)]
                seen[k] += 1
                if si not in out[wi]:
                    out[wi].append(si)
    return out


# ---------------------------------------------------------------- Русский словарь Стронга

def load_strong_ru():
    d = {}
    for f in sorted((STRONG / "data-src" / "strongs-ru" / "chunks").glob("*.json")):
        d.update(jload(f))
    return d


def strong_num(key):
    m = re.match(r"([HG])0*(\d+)", key or "")
    return f"{m.group(1)}{int(m.group(2))}" if m else None


# Служебные морфемы еврейского текста (коды STEPBible H90xx): их нет у Стронга.
PREFIX_RU = {
    "H9001": ("и (вав-последовательный)", "Союз «вав» при повествовательном глаголе: «и», «и было»."),
    "H9002": ("и", "Соединительный союз «вав»: «и», «а», «но»."),
    "H9003": ("в", "Приставной предлог «бе»: «в», «на», «с», «посредством»."),
    "H9004": ("как", "Приставная частица «ке»: «как», «подобно», «по»."),
    "H9005": ("к, для", "Приставной предлог «ле»: «к», «для», «у»; образует и инфинитив цели."),
    "H9006": ("от, из", "Приставной предлог «ми»: «от», «из», «более чем»."),
    "H9007": ("который", "Приставная относительная частица «ше»: «который», «что»."),
    "H9008": ("ли", "Вопросительная частица «ха»."),
    "H9009": ("артикль", "Определённый артикль «ха»."),
    "H9010": ("артикль (суффикс)", "Арамейский определённый артикль в конце слова."),
    "H9011": ("направление", "Суффикс направления (хе локале): «в сторону»."),
    "H9012": ("усиление", "Парагогическое хе."),
    "H9013": ("усиление", "Парагогический нун."),
    "H9014": ("макаф", "Дефис, соединяющий слова."),
}
_PRON = {"H9020": "мой", "H9021": "твой", "H9022": "твой (жен.)", "H9023": "его", "H9024": "её",
         "H9025": "наш", "H9026": "ваш", "H9027": "ваш (жен.)", "H9028": "их", "H9029": "их (жен.)",
         "H9030": "меня", "H9031": "тебя", "H9032": "тебя (жен.)", "H9033": "его", "H9034": "её",
         "H9035": "нас", "H9036": "вас", "H9037": "вас (жен.)", "H9038": "их", "H9039": "их (жен.)",
         "H9040": "я", "H9041": "ты", "H9042": "ты (жен.)", "H9043": "он", "H9044": "она",
         "H9045": "мы", "H9046": "вы", "H9047": "вы (жен.)", "H9048": "они", "H9049": "они (жен.)"}
for _k, _v in _PRON.items():
    PREFIX_RU[_k] = (_v, f"Местоимённый суффикс: «{_v}».")

REL_RU = {"a Name of": "имя, связанное с", "a Part of": "часть названия", "a Meaning of": "значение слова",
          "in Aramaic of": "арамейская форма слова", "a Spelling of": "вариант написания",
          "the Greek of": "греческая форма", "a group of": "группа", "a Form of": "форма слова",
          "a form of": "форма слова", "a Combination of": "сочетание", "combination of": "сочетание",
          "a Group member of": "член группы", "in Hebrew of": "еврейская форма слова"}


def greek_links(text):
    """«G1537 (ἐκ)» и «H0430» в статье Стронга -> ссылки на словарь."""
    def link(m):
        # греческих номеров Стронга всего 5624: «G5689» в источнике — это еврейский H5689
        letter = "H" if m.group(1) == "G" and int(m.group(2)) > 5624 else m.group(1)
        k = f"{letter}{int(m.group(2)):04d}"
        return f'<a data-strong="{k}">{k[0]}{m.group(2)}</a>'
    return re.sub(r"\b([HG])0*(\d{1,5})\b", link, html.escape(text, quote=False))


class Lexicon:
    def __init__(self):
        self.ru = load_strong_ru()
        self.en = {}
        for f in (EN / "lex").glob("*.json"):
            self.en.update(jload(f))
        # запасной поиск по лемме (слова, которых нет среди номеров Стронга)
        self.by_lemma = {}
        self.numbers = {}
        for name in ("strongs-greek-dictionary.js", "strongs-hebrew-dictionary.js"):
            raw = STRONG / "data-src" / name
            if raw.exists():
                txt = raw.read_text(encoding="utf-8")
                obj = json.loads(txt[txt.index("{"):txt.rindex("}") + 1])
                for k, v in obj.items():
                    self.by_lemma.setdefault(self._fold(v.get("lemma", "")), k)
                    self.numbers.setdefault(self._fold(v.get("lemma", "")), set()).add(k[0] + k[1:].zfill(4))

    @staticmethod
    def _fold(s):
        s = unicodedata.normalize("NFD", s)
        return "".join(c for c in s if not unicodedata.combining(c) and not "\u0591" <= c <= "\u05c7").lower()

    def keys(self, word):
        """Все номера Стронга, под которыми может быть размечено это слово оригинала:
        свой номер, uStrong и номера с той же леммой (у Стронга формы εἰμί и т. п. имеют свои номера)."""
        out = set()
        tags = [word.get("s", "")] + re.findall(r"[HG]\d{4}\w?", word.get("d", ""))
        for tag in tags:
            if not tag:
                continue
            en = self.en.get(tag) or self.en.get(tag[:5]) or {}
            for cand in (tag, en.get("u", "")):
                if cand[:1] in "HG" and cand[1:5].isdigit():
                    out.add(cand[:5])
            out |= self.numbers.get(self._fold(en.get("l", "")), set())
        return out

    def entry(self, key):
        """Статья Стронга на русском: по номеру, по uStrong, по лемме."""
        en = self.en.get(key, {})
        for cand in (key, en.get("u")):
            k = strong_num(cand)
            if k in self.ru:
                return k, self.ru[k]
        k = self.by_lemma.get(self._fold(en.get("l", "")))
        return (k, self.ru[k]) if k in self.ru else (None, None)


def first_sense(definition):
    """Короткое значение из статьи Стронга: до первого «;», без пояснений в скобках."""
    s = re.sub(r"\([^()]*\)", "", definition or "")
    s = re.split(r"[;:]| то есть |, т\. ?е\.", s)[0]
    return re.sub(r"\s+", " ", s).strip(" ,.—-")[:40]


# ---------------------------------------------------------------- Сборка

def main():
    if not (EN / "books.json").exists():
        sys.exit("сначала запустите scripts/build_data.py")
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    vmap = versification()
    rst = read_rst()
    lex = Lexicon()
    en_books = {b["id"]: b for b in jload(EN / "books.json")["books"]}
    order = {code: i for i, (code, _, _, _) in enumerate(BOOKS)}
    testament = {code: t for code, _, _, t in BOOKS}

    # 1. Для каждого внутреннего стиха: синодальный адрес, текст и глоссы слов.
    verses = {}                 # (book, synCh, synVs) -> запись русского стиха
    where = {}                  # внутренний ref -> (book, synCh, synVs, смещение слов)
    stats = Counter()
    for code, _, _, _ in BOOKS:
        for ch in range(1, en_books[code]["ch"] + 1):
            for v in jload(EN / "text" / code / f"{ch}.json"):
                words = [dict(w) for w in v["w"]]
                ref = f"{code}.{ch}.{v['n']}"
                if testament[code] == "OT":
                    hc, hv = (v.get("h") or f"{ch}.{v['n']}").split(".")
                    key = (code, int(hc), int(hv))
                else:
                    key = (code, ch, v["n"])
                syn = vmap.get(key)
                if not syn:
                    stats["стихов без синодального соответствия"] += 1
                    syn = [(code, ch, v["n"])]
                first, last = syn[0], syn[-1]
                skey = (code, first[1], first[2])

                rec = verses.get(skey)
                if rec is None:
                    rec = verses[skey] = {"n": skey[2], "w": [], "syn": [], "src": []}
                off = len(rec["w"])
                for w in words:
                    w["x"] = translit.cyrillic(w.get("x", ""), testament[code] == "NT")
                    w.pop("sm", None)
                    rec["w"].append(w)
                rec["syn"] += [x for x in syn if x not in rec["syn"]]
                rec["src"].append((ref, off, v))
                if last != first:
                    rec["nl"] = f"{first[2]}–{last[2]}" if last[1] == first[1] else f"{first[2]}–{last[1]}:{last[2]}"
                where[ref] = (code, skey[1], skey[2], off)

    # 2. Русские слова каждого слова оригинала (по номерам Стронга в RST+).
    for skey, rec in verses.items():
        segments = [seg for x in sorted(rec["syn"]) for seg in [*rst.get(x, []), (" ", ())]]
        if not plain(segments):
            stats["стихов без синодального текста"] += 1
        matched = match_strongs(segments, rec["w"], [lex.keys(w) for w in rec["w"]])
        for wi, w in enumerate(rec["w"], 1):
            text = " ".join(clean(segments[si][0]) for si in matched.get(wi, []))
            w["g"] = text or "—"
        rec["segments"] = segments
        rec["match"] = matched
        stats["слов оригинала"] += len(rec["w"])
        stats["слов с русским соответствием"] += len(matched)

    def sref(ref, wi=0):
        """Внутренняя ссылка 'Psa.23.1' -> синодальная ('Psa.22.1', номер слова)."""
        code, c, vs, off = where[ref]
        return f"{code}.{c}.{vs}", off + wi

    chapters = defaultdict(list)          # (book, synCh) -> [skey]
    for skey in verses:
        chapters[(skey[0], skey[1])].append(skey)
    for k in chapters:
        chapters[k].sort(key=lambda s: s[2])

    build_side_data(chapters, verses, where)
    occ_gloss = build_text(chapters, verses)
    build_phrase(chapters, verses, order)
    entries = build_occ_and_lex(lex, sref, occ_gloss)
    build_search(entries)
    build_meta_tables(lex, entries, chapters, en_books, order, sref)
    build_concepts(where)
    print(", ".join(f"{k}: {v}" for k, v in stats.items()))
    total = sum(f.stat().st_size for f in OUT.rglob("*.json"))
    print(f"web/ru/data: {sum(1 for _ in OUT.rglob('*.json'))} файлов, {total / 1e6:.1f} МБ")


def build_text(chapters, verses):
    """text/{book}/{гл}.json; возвращает {(book.гл.ст, номер слова): русская глосса}."""
    occ_gloss = {}
    for (book, ch), keys in chapters.items():
        out = []
        for skey in keys:
            rec = verses[skey]
            ref = f"{book}.{ch}.{rec['n']}"
            for wi, w in enumerate(rec["w"], 1):
                occ_gloss[(ref, wi)] = "" if w["g"] == "—" else w["g"]
            # o: тот же стих в нумерации оригинала/KJV — для внешних ссылок
            item = {"n": rec["n"], "w": rec["w"], "r": plain(rec["segments"]), "o": rec["src"][0][0]}
            if rec.get("nl"):
                item["nl"] = rec["nl"]
            out.append(item)
        write_json(OUT / "text" / book / f"{ch}.json", out)
    return occ_gloss


def build_side_data(chapters, verses, where):
    """Синтаксис, свитки: переложить по синодальным стихам; связи, LSJ, LXX скопировать."""
    cache = {}

    def side(kind, book, ch):
        k = (kind, book, ch)
        if k not in cache:
            p = EN / kind / book / f"{ch}.json"
            cache[k] = jload(p) if p.exists() else {}
        return cache[k]

    dss_variants = defaultdict(dict)
    for (book, ch), keys in chapters.items():
        syntax, dss = {}, {}
        for skey in keys:
            rec = verses[skey]
            merged = None
            for ref, off, v in rec["src"]:
                _, c, n = ref.split(".")
                s = side("syntax", book, int(c)).get(n)
                if s:
                    if merged is None:
                        merged = {"a": [], "p": [], "w": [], "c": [] if "c" in s else None}
                    n_p, n_a = len(merged["p"]), len(merged["a"])
                    merged["w"] += [-1] * (off - len(merged["w"]))
                    merged["w"] += [x + n_p if x >= 0 else -1 for x in s["w"]]
                    merged["p"] += s["p"]
                    merged["a"] += [[a[0] + off, a[1] + off, *a[2:]] for a in s["a"]]
                    if merged["c"] is not None:
                        merged["c"] += [-1] * (off - len(merged["c"]))
                        merged["c"] += [x + n_a if x >= 0 else -1 for x in s.get("c", [])]
                rows = side("dss", book, int(c)).get(n)
                if rows:
                    dss.setdefault(skey[2], []).extend(rows)
            if merged:
                if merged["c"] is None:
                    del merged["c"]
                syntax[skey[2]] = merged
        if syntax:
            write_json(OUT / "syntax" / book / f"{ch}.json", syntax)
        if dss:
            write_json(OUT / "dss" / book / f"{ch}.json", dss)
            for vs, rows in dss.items():
                n, scrolls = 0, []
                for sc, _, _, codes, notes in rows:
                    k = codes.count("x") + codes.count("+") + sum(1 for x in notes if x[1] == "-")
                    if k:
                        n += k
                        scrolls.append(sc)
                if n:
                    dss_variants[book][(ch, vs)] = [ch, vs, n, scrolls]
    write_json(OUT / "dss" / "variants.json",
               {b: [v[k] for k in sorted(v)] for b, *_ in BOOKS if (v := dss_variants.get(b))})

    for d in ("rel", "lsj", "lxx"):
        if (EN / d).exists():
            # Септуагинта пронумерована как Синодальный перевод (особенно в Псалтири) — копируется как есть.
            shutil.copytree(EN / d, OUT / d)


def build_phrase(chapters, verses, order):
    """Позиционный индекс по самому синодальному тексту (по начальным формам слов)."""
    refs, postings = [], defaultdict(list)
    ot = 0
    testament = {code: t for code, _, _, t in BOOKS}
    for (book, ch), keys in sorted(chapters.items(), key=lambda x: (order[x[0][0]], x[0][1])):
        for skey in keys:
            vid = len(refs)
            refs.append(f"{book}.{ch}.{skey[2]}")
            if testament[book] == "OT":
                ot = vid + 1
            word_of = {si: wi for wi, sis in sorted(verses[skey]["match"].items(), reverse=True) for si in sis}
            pos = 0
            for si, (text, _) in enumerate(verses[skey]["segments"]):
                for word in WORD.findall(text):
                    postings[lemma(word)].append((vid, pos, word_of.get(si, 0)))
                    pos += 1
    shards = defaultdict(dict)
    for lm, plist in postings.items():
        flat, prev = [], 0
        for vid, pos, wi in plist:
            flat += [vid - prev, pos, wi]
            prev = vid
        shards[pref(lm)][lm] = flat
    write_json(OUT / "phrase" / "verses.json", {"refs": refs, "ot": ot})
    for p, entries in shards.items():
        write_json(OUT / "phrase" / f"{p}.json", entries)

    # словоформы -> начальная форма (для запросов), и сами начальные формы
    forms = {w: l for w, (l, _) in _lemma_cache.items()}
    for l in set(forms.values()):
        forms.setdefault(l, l)
    write_json(OUT / "forms.json", forms)


def clean(gloss):
    return re.sub(r"\s+", " ", gloss).strip(" .,;:!?«»()\"")


def build_occ_and_lex(lex, sref, occ_gloss):
    """occ/ и lex/ по русским глоссам. Возвращает {strong: статья}."""
    occ_new = {}
    for f in (EN / "occ").glob("*.json"):
        for strong, data in jload(f).items():
            glosses, index, rows = [], {}, []
            for o in data["o"]:
                ref, wi = sref(o[0], o[1])
                g = clean(occ_gloss.get((ref, wi), ""))
                if strong.startswith("H9"):
                    g = ""  # служебная морфема: отдельного русского слова нет
                key = g.lower()
                if key not in index:
                    index[key] = len(glosses)
                    glosses.append(g)
                rows.append([ref, wi, index[key], 0, *o[4:]])
            entry = {"g": glosses, "o": rows}
            if "r" in data:
                entry["r"] = data["r"]
            occ_new[strong] = entry
    shards = defaultdict(dict)
    for s, e in occ_new.items():
        shards[bucket(s)][s] = e
    for b, entries in shards.items():
        write_json(OUT / "occ" / f"{b}.json", entries)

    # как переведено: начальные формы знаменательных слов каждой глоссы
    entries = {}
    shards = defaultdict(dict)
    for key, en in lex.en.items():
        b = bucket(key)
        if not b:
            continue
        o = occ_new.get(key, {"g": [], "o": []})
        renderings, heads = Counter(), Counter()
        lemmas_hit = Counter()
        for row in o["o"]:
            g = o["g"][row[2]]
            words = WORD.findall(g)
            content = [w for w in words if pos_of(w) not in SERVICE_POS] or words
            if content:
                phrase = " ".join(lemma(w) for w in content)
                renderings[phrase] += 1
                for lm in {lemma(w) for w in content}:
                    heads[lm] += 1
            for lm in {lemma(w) for w in words}:
                lemmas_hit[lm] += 1
        strong_key, ru = lex.entry(key)
        prefix = PREFIX_RU.get(key)
        if prefix:
            gloss, definition, derivation = prefix[0], prefix[1], ""
        else:
            definition = (ru or {}).get("def", "")
            derivation = (ru or {}).get("der", "")
            # самое частое знаменательное слово Синодального перевода, иначе начало статьи
            gloss = heads.most_common(1)[0][0] if heads else first_sense(definition) or en.get("g", "")
        d = ""
        if definition:
            d = f"<p>{greek_links(definition)}</p>"
        if derivation:
            d += f'<p class="muted">Происхождение: {greek_links(derivation)}</p>'
        entry = {"l": en["l"], "x": translit.cyrillic(en.get("x", ""), key[0] == "G"), "m": en.get("m", ""),
                 "g": gloss, "u": en.get("u", ""), "rel": REL_RU.get(en.get("rel", ""), en.get("rel", "")),
                 "num": strong_key or "", "d": d or "<p>Статьи на русском нет; см. английскую ниже.</p>",
                 "de": en.get("d", ""), "n": len(o["o"]), "r": renderings.most_common(40)}
        shards[b][key] = entry
        entries[key] = {**entry, "lemmas": lemmas_hit, "def": definition}
    for b, items in shards.items():
        write_json(OUT / "lex" / f"{b}.json", items)
    return entries


def build_search(entries):
    """search/ru: начальная форма -> [[strong, сколько раз переведено этим словом]]."""
    index = defaultdict(Counter)
    for key, e in entries.items():
        for lm, n in e["lemmas"].items():
            index[lm][key] += n
    dictionary = defaultdict(list)
    for key, e in entries.items():
        head = first_sense(e["def"])
        for lm in {lemma(w) for w in WORD.findall(head) if pos_of(w) not in SERVICE_POS}:
            if key not in index.get(lm, {}):
                dictionary[lm].append(key)

    # однокоренные: общий корень в начале слова и связанные слова оригинала
    rel = {}
    for f in (EN / "rel").glob("*.json"):
        rel.update(jload(f))
    linked = defaultdict(set)
    for key, r in rel.items():
        for k, d in r.get("syn", []):
            if d <= 0.62:
                linked[key].add(k)
        for k, _ in r.get("lxx", [])[:3]:
            linked[key].add(k)
    content = [lm for lm in index if len(lm) >= 3 and MORPH.parse(lm)[0].tag.POS not in SERVICE_POS]
    by_prefix = defaultdict(list)
    for lm in content:
        by_prefix[lm[:3]].append(lm)
    family = {}
    for lm in content:
        mine = {k for k, _ in index[lm].most_common(4)}
        near = mine | set().union(*[linked[k] for k in mine]) if mine else set()
        out = []
        for other in by_prefix[lm[:3]]:
            if other == lm:
                continue
            theirs = [k for k, n in index[other].most_common(3) if n >= 2]
            if near & set(theirs):
                out.append((sum(index[other].values()), other))
        if out:
            family[lm] = [o for _, o in sorted(out, reverse=True)[:6]]

    shards = defaultdict(dict)
    for lm in set(index) | set(dictionary):
        item = {"r": index.get(lm, Counter()).most_common()}
        if dictionary.get(lm):
            item["lx"] = dictionary[lm]
        if family.get(lm):
            item["f"] = family[lm]
        shards[pref(lm)][lm] = item
    for p, items in shards.items():
        write_json(OUT / "search" / "ru" / f"{p}.json", items)


# Русские подписи для источников, общих с английским приложением.
SOURCES_RU = {
    "stepbible": ("CC BY 4.0", "STEP Bible (Tyndale House, Кембридж)"),
    "swete": ("Текст в общественном достоянии (Суит, 1909–1930); репозиторий GPL-3.0", "Септуагинта Суита (Eliran Wong)"),
    "macula_greek": ("CC BY 4.0 (смысловые поля Louw–Nida — с разрешения UBS)", "MACULA Greek (Biblica / Clear Bible)"),
    "macula_hebrew": ("CC BY 4.0 (смысловые поля SDBH — с разрешения UBS)", "MACULA Hebrew (Biblica / Clear Bible)"),
    "dss": ("CC BY-NC 4.0", "Свитки Мёртвого моря, ETCBC/CACCHT (транскрипции М. Абегга)"),
    "bhsa": ("CC BY-NC 4.0", "ETCBC BHSA (2021), лингвистическая разметка еврейской Библии"),
}


def build_meta_tables(lex, entries, chapters, en_books, order, sref):
    counts = defaultdict(int)
    for book, ch in chapters:
        counts[book] = max(counts[book], ch)
    dss = jload(OUT / "dss" / "variants.json")
    books = []
    for code, name, abbr, t in BOOKS:
        lxx_dir = OUT / "lxx" / code
        books.append({"id": code, "name": name, "a": abbr, "t": t, "ch": counts[code],
                      "lxx": len(list(lxx_dir.glob("*.json"))) if t == "OT" and lxx_dir.exists() else 0,
                      "dss": en_books[code].get("dss", 0) if t == "OT" else 0})
    write_json(OUT / "books.json", {"books": books})

    write_json(OUT / "lemmas.json", [[k, e["l"], e["x"], e["g"], e["n"]] for k, e in sorted(entries.items())])

    heb = jload(EN / "morph" / "heb.json")
    grk = jload(EN / "morph" / "grk.json")
    used_h, used_g = set(heb), set(grk)
    for f in (OUT / "text").rglob("*.json"):
        for v in jload(f):
            for w in v["w"]:
                if "d" in w:
                    parts = w["m"].split("/")
                    used_h.add(parts[0])
                    used_h.update(parts[0][:1] + p for p in parts[1:])
                else:
                    used_g.add(w["m"])
    write_json(OUT / "morph" / "heb.json", morph_ru.table(sorted(used_h), morph_ru.hebrew))
    write_json(OUT / "morph" / "grk.json", morph_ru.table(sorted(used_g), morph_ru.greek))

    # домены: названия по самым частым русским значениям входящих слов
    domains = jload(EN / "domains.json")
    for did, d in domains.items():
        names = []
        for k, _ in d["m"]:
            g = entries.get(k, {}).get("g", "")
            if g and g not in names:
                names.append(g)
            if len(names) == 4:
                break
        d["label"], d["parent"] = " · ".join(names), None
    write_json(OUT / "domains.json", domains)

    en_meta = jload(EN / "meta.json")
    for k, (license_ru, credit_ru) in SOURCES_RU.items():
        if k in en_meta["sources"]:
            en_meta["sources"][k].update(license=license_ru, credit=credit_ru)
    ru_sources = jload(HERE / "sources.json")
    for k, v in ru_sources.items():
        if not k.startswith("_"):
            en_meta["sources"][k] = {x: v[x] for x in ("commit", "license", "credit", "url")}
    write_json(OUT / "meta.json", en_meta)


def build_concepts(where):
    """Пояснения к спискам слов: ссылки заданы во внутренней нумерации и переводятся в синодальную."""
    concepts = jload(HERE / "concepts.json")
    abbr = {code: a[0] for code, _, a, _ in BOOKS}
    for c in concepts.values():
        if not isinstance(c, dict):
            continue
        for item in c["items"]:
            refs = []
            for ref in item.get("refs", []):
                book, ch, vs, _ = where[ref]
                label = f"{abbr[book][0].upper() if abbr[book][0].isalpha() else abbr[book][0]}{abbr[book][1:]}"
                if label[0].isdigit():
                    label = f"{label[0]} {label[1:].capitalize()}"
                refs.append([f"{label} {ch}:{vs}", f"r/{book}.{ch}.{vs}"])
            item["refs"] = refs
    # синонимичные ключи: одна и та же статья для «любовь» и «любить»
    for key, c in list(concepts.items()):
        if isinstance(c, str) and key != "_comment":
            concepts[key] = concepts[c]
    write_json(OUT / "concepts.json", concepts)


if __name__ == "__main__":
    main()
