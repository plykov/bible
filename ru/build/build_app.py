#!/usr/bin/env python3
"""Собирает русское приложение в web/ru/ (после build_ru.py): файлы, sw.js, precache, наборы для загрузки.

Английское приложение только читается: его style.css и шаблон service worker берутся как есть,
а имена кэшей в копии шаблона получают префикс ru-, чтобы приложения не мешали друг другу.
"""
import hashlib
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
RU = ROOT / "ru"
OUT = ROOT / "web" / "ru"
DATA = OUT / "data"

SHELL_STATIC = ["index.html", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png",
                "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"]
SHELL_DATA = ["data/books.json", "data/meta.json", "data/morph/heb.json", "data/morph/grk.json",
              "data/domains.json", "data/dss/variants.json", "data/concepts.json"]

OT = "Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal".split()
NT = "Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev".split()
SETS = [
    ("ot", "Ветхий Завет", "Подстрочник и Синодальный текст, 39 книг", [f"text/{b}/*.json" for b in OT]),
    ("nt", "Новый Завет", "Подстрочник и Синодальный текст, 27 книг", [f"text/{b}/*.json" for b in NT]),
    ("lex", "Словари", "Словарь Стронга, соответствия и родственные слова", ["lex/*.json", "rel/*.json", "lemmas.json"]),
    ("lsj", "Liddell–Scott–Jones", "Полный классический греческий словарь (на английском)", ["lsj/*.json"]),
    ("occ", "Все употребления", "Все места каждого слова", ["occ/*.json"]),
    ("search", "Поиск", "Поиск русских слов и фраз", ["search/ru/*.json", "phrase/*.json", "forms.json"]),
    ("syntax", "Синтаксис", "Предложения и роли слов", ["syntax/*/*.json"]),
    ("dss", "Свитки Мёртвого моря", "Чтения свитков и сравнение", ["dss/*/*.json"]),
    ("lxx", "Септуагинта", "Греческий Ветхий Завет (Суит)", ["lxx/*/*.json"]),
]

SW_RENAMES = [
    ("`shell-${VERSION}`", "`ru-shell-${VERSION}`"),
    ('"data-v1"', '"ru-data-v1"'),
    ('"fonts-v1"', '"ru-fonts-v1"'),
    ('"live-v1"', '"ru-live-v1"'),
    ('key.startsWith("shell-")', 'key.startsWith("ru-shell-")'),
]


def main():
    if not (DATA / "books.json").exists():
        raise SystemExit("сначала запустите ru/build/build_ru.py")
    for name in ("app", "icons"):
        shutil.rmtree(OUT / name, ignore_errors=True)
        shutil.copytree(RU / name, OUT / name)
    for name in ("index.html", "manifest.webmanifest"):
        shutil.copy(RU / name, OUT / name)
    css = (ROOT / "web" / "app" / "style.css").read_text(encoding="utf-8") + (RU / "app" / "extra.css").read_text(encoding="utf-8")
    (OUT / "app" / "style.css").write_text(css, encoding="utf-8")
    (OUT / "app" / "extra.css").unlink()

    shell = ["./", *SHELL_STATIC, *SHELL_DATA]
    for g in ("app/*.js", "app/views/*.js", "app/*.css"):
        shell += sorted(str(p.relative_to(OUT)) for p in OUT.glob(g))
    digest = hashlib.sha256()
    for f in shell:
        digest.update(f.encode())
        digest.update((OUT / ("index.html" if f == "./" else f)).read_bytes())
    version = digest.hexdigest()[:12]
    (OUT / "precache.json").write_text(json.dumps({"version": version, "files": shell}, indent=1), encoding="utf-8")

    sw = (ROOT / "scripts" / "sw.template.js").read_text(encoding="utf-8")
    for old, new in SW_RENAMES:
        assert old in sw, f"sw.template.js изменился: нет {old}"
        sw = sw.replace(old, new)
    (OUT / "sw.js").write_text(sw.replace("__VERSION__", version), encoding="utf-8")

    sets = {}
    for sid, label, desc, globs in SETS:
        files = sorted({str(p.relative_to(OUT)) for g in globs for p in DATA.glob(g)})
        sets[sid] = {"label": label, "desc": desc, "bytes": sum((OUT / f).stat().st_size for f in files), "files": files}
    (DATA / "offline.json").write_text(json.dumps(sets, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"ru pwa: {len(shell)} файлов оболочки, версия {version}; "
          + ", ".join(f"{k} {v['bytes'] / 1e6:.1f} МБ" for k, v in sets.items()))


if __name__ == "__main__":
    main()
