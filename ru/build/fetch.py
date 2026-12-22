#!/usr/bin/env python3
"""Скачивает закреплённые русские источники (ru/build/sources.json) в .cache/sources/."""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "scripts"))
from fetch_sources import fetch  # noqa: E402  (та же логика, что и у английского приложения)

for name, src in json.loads((HERE / "sources.json").read_text(encoding="utf-8")).items():
    if not name.startswith("_"):
        fetch(name, src)
