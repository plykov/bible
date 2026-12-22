"""Русские расшифровки морфологических кодов (OSHB для иврита/арамейского, Robinson/STEP для греческого).

Английские расшифровки STEPBible (TEHMC/TEGMC) здесь не переводятся построчно: описание
собирается из самого кода, поэтому покрывает все коды, встречающиеся в тексте.
"""

GENDER = {"m": "муж. род", "f": "жен. род", "b": "муж. или жен. род", "c": "общий род", "n": "ср. род"}
NUMBER = {"s": "ед. ч.", "p": "мн. ч.", "d": "двойств. ч."}
STATE = {"a": "абсолютное состояние", "c": "сопряжённое состояние", "d": "определённое состояние"}
PERSON = {"1": "1-е лицо", "2": "2-е лицо", "3": "3-е лицо"}

HEB_STEM = {"q": "Каль (простая порода)", "N": "Нифаль (пассив/возвратная)", "p": "Пиэль (интенсивная)",
            "P": "Пуаль (пассив интенсивной)", "h": "Хифиль (каузатив)", "H": "Хофаль (пассив каузатива)",
            "t": "Хитпаэль (возвратная)", "o": "Полель", "O": "Полаль", "r": "Хитполель", "m": "Поэль",
            "M": "Поаль", "k": "Палель", "K": "Пулаль", "Q": "Каль пассивный", "l": "Пильпель",
            "L": "Польпаль", "f": "Хитпальпель", "D": "Нитпаэль", "j": "Пеальаль", "i": "Пилель",
            "u": "Хотпааль", "c": "Тифиль", "v": "Хиштафель", "w": "Нитпалель", "y": "Нитпоэль", "z": "Хитпоэль"}
ARAM_STEM = {"q": "Пеаль (простая порода)", "Q": "Пеиль (пассив простой)", "u": "Хитпеэль", "p": "Паэль",
             "P": "Итпааль", "M": "Хитпааль", "a": "Афель (каузатив)", "h": "Хафель (каузатив)", "s": "Сафель",
             "e": "Шафель", "H": "Хофаль", "i": "Итпеэль", "t": "Хиштафель", "v": "Иштафель", "w": "Хитафель",
             "o": "Полель", "z": "Итпоэль", "r": "Хитполель", "f": "Хитпальпель", "b": "Хефаль", "c": "Тифель",
             "m": "Поэль", "l": "Пальпель", "L": "Итпальпель", "O": "Итполель", "G": "Иттафаль"}
HEB_CONJ = {"p": "перфект (совершенный вид)", "q": "перфект с вав-последовательным", "i": "имперфект",
            "w": "имперфект с вав-последовательным (повествовательный)", "u": "имперфект с вав-соединительным",
            "h": "когортатив", "j": "юссив", "v": "повелительное наклонение", "r": "причастие действительное",
            "s": "причастие страдательное", "a": "инфинитив абсолютный", "c": "инфинитив сопряжённый"}
HEB_NOUN = {"c": "нарицательное", "p": "имя собственное", "g": "этноним", "t": "топоним"}
HEB_PRON = {"p": "личное", "d": "указательное", "f": "неопределённое", "i": "вопросительное", "r": "относительное"}
HEB_PART = {"a": "частица утверждения", "d": "определённый артикль", "e": "частица побуждения",
            "i": "вопросительная частица", "j": "междометие", "m": "указательная частица",
            "n": "отрицательная частица", "o": "показатель прямого дополнения", "r": "относительная частица",
            "c": "условная частица"}
HEB_ADJ = {"a": "прилагательное", "c": "количественное числительное", "g": "этноним-прилагательное",
           "o": "порядковое числительное"}
HEB_SUF = {"d": "суффикс направления (хе)", "h": "парагогическое хе", "n": "парагогический нун", "p": "местоимённый суффикс"}


def _pgn(s):
    """Лицо/род/число или род/число/состояние из хвоста кода."""
    out = []
    for ch in s:
        if ch in PERSON:
            out.append(PERSON[ch])
        elif ch in GENDER and not out_has(out, "род"):
            out.append(GENDER[ch])
        elif ch in NUMBER and not out_has(out, "ч."):
            out.append(NUMBER[ch])
        elif ch in STATE:
            out.append(STATE[ch])
    return out


def out_has(parts, suffix):
    return any(p.endswith(suffix) for p in parts)


def hebrew_part(code, lang):
    """code без буквы языка, напр. 'Vqp3ms', 'Ncfsa', 'R', 'Sp3ms'."""
    if not code:
        return ""
    t, rest = code[0], code[1:]
    stems = ARAM_STEM if lang == "A" else HEB_STEM
    if t == "V":
        parts = ["Глагол"]
        if rest:
            parts.append(stems.get(rest[0], rest[0]))
        if len(rest) > 1:
            parts.append(HEB_CONJ.get(rest[1], rest[1]))
            tail = rest[2:]
            # причастия: род, число, состояние; личные формы: лицо, род, число
            if rest[1] in "rs":
                if len(tail) >= 1:
                    parts.append(GENDER.get(tail[0], ""))
                if len(tail) >= 2:
                    parts.append(NUMBER.get(tail[1], ""))
                if len(tail) >= 3:
                    parts.append(STATE.get(tail[2], ""))
            else:
                parts += _pgn(tail)
        return ", ".join(p for p in parts if p)
    if t in "NA":
        head = "Существительное" if t == "N" else "Прилагательное"
        parts = [head]
        if rest:
            sub = (HEB_NOUN if t == "N" else HEB_ADJ).get(rest[0])
            if sub and not (t == "A" and rest[0] == "a"):
                parts.append(sub)
        tail = rest[1:]
        if len(tail) >= 1 and tail[0] in GENDER:
            parts.append(GENDER[tail[0]])
        if len(tail) >= 2 and tail[1] in NUMBER:
            parts.append(NUMBER[tail[1]])
        if len(tail) >= 3 and tail[2] in STATE:
            parts.append(STATE[tail[2]])
        return ", ".join(parts)
    if t == "P":
        parts = ["Местоимение"]
        if rest:
            parts.append(HEB_PRON.get(rest[0], rest[0]))
        parts += _pgn(rest[1:])
        return ", ".join(parts)
    if t == "R":
        return "Предлог с артиклем" if "d" in rest else "Предлог"
    if t == "C":
        return "Союз (вав)" if rest == "" else "Союз (вав-последовательный)" if rest == "c" else "Союз"
    if t == "c":
        return "Союз (вав-последовательный)"
    if t == "D":
        return "Наречие"
    if t == "T":
        return HEB_PART.get(rest[:1], "Частица").capitalize()
    if t == "S":
        parts = [HEB_SUF.get(rest[:1], "суффикс").capitalize()]
        parts += _pgn(rest[1:])
        return ", ".join(parts)
    return code


def hebrew(code):
    """'HVqp3ms', 'HC', 'AR' -> [описание] (первая буква — язык)."""
    if not code:
        return None
    lang = code[0]
    text = hebrew_part(code[1:], lang)
    return [("Арамейский. " if lang == "A" else "") + text] if text else None


# ---------------------------------------------------------------- Греческий

TENSE = {"P": "настоящее время", "I": "имперфект", "F": "будущее время", "A": "аорист", "R": "перфект",
         "L": "плюсквамперфект", "X": "без указания времени"}
VOICE = {"A": "действительный залог", "M": "средний залог", "P": "страдательный залог",
         "E": "средний или страдательный залог", "D": "отложительный (средний)",
         "O": "отложительный (страдательный)", "N": "отложительный (средний/страдательный)",
         "Q": "безличный (действительный)", "X": "без залога"}
MOOD = {"I": "изъявительное наклонение", "S": "сослагательное наклонение", "O": "желательное наклонение",
        "M": "повелительное наклонение", "N": "инфинитив", "P": "причастие", "R": "причастие в значении повелительного"}
CASE = {"N": "именительный падеж", "G": "родительный падеж", "D": "дательный падеж",
        "A": "винительный падеж", "V": "звательный падеж"}
GNUM = {"S": "ед. ч.", "P": "мн. ч."}
GGEN = {"M": "муж. род", "F": "жен. род", "N": "ср. род"}
GREEK_POS = {"N": "Существительное", "A": "Прилагательное", "T": "Артикль", "P": "Личное местоимение",
             "R": "Относительное местоимение", "C": "Взаимное местоимение", "D": "Указательное местоимение",
             "K": "Соотносительное местоимение", "I": "Вопросительное местоимение",
             "X": "Неопределённое местоимение", "Q": "Соотносительно-вопросительное местоимение",
             "F": "Возвратное местоимение", "S": "Притяжательное местоимение", "V": "Глагол", "D2": "Наречие"}
GREEK_WHOLE = {"ADV": "Наречие", "CONJ": "Союз", "COND": "Условный союз", "PRT": "Частица",
               "PREP": "Предлог", "INJ": "Междометие", "ARAM": "Арамейское слово", "HEB": "Еврейское слово",
               "N-LI": "Название буквы", "N-OI": "Существительное (несклоняемое)", "N-PRI": "Имя собственное (несклоняемое)"}
GREEK_EXTRA = {"P": "имя лица", "L": "географическое название", "T": "титул", "C": "сравнительная степень",
               "S": "превосходная степень", "G": "этноним", "LG": "географический этноним", "PG": "этноним",
               "NUI": "несклоняемое", "ATT": "аттическая форма", "ABB": "сокращение", "I": "вопросительное",
               "N": "отрицательное", "K": "с красисом", "ARAM": "из арамейского", "HEB": "из еврейского"}


def _cng(s):
    """Падеж-число-род из 3 букв, напр. 'NSM' (или 2: 'NS')."""
    out = []
    if s[:1] in CASE:
        out.append(CASE[s[0]])
    if s[1:2] in GNUM:
        out.append(GNUM[s[1]])
    if s[2:3] in GGEN:
        out.append(GGEN[s[2]])
    return out


def greek_one(code):
    if code in GREEK_WHOLE:
        return GREEK_WHOLE[code]
    parts = code.split("-")
    pos = parts[0]
    if pos in GREEK_WHOLE:
        extra = [GREEK_EXTRA.get(p, p) for p in parts[1:]]
        return ", ".join([GREEK_WHOLE[pos]] + extra)
    if pos == "V":
        out = ["Глагол"]
        tvm = parts[1] if len(parts) > 1 else ""
        if tvm.startswith("2"):
            out.append("2-я форма")
            tvm = tvm[1:]
        if len(tvm) >= 3:
            out += [TENSE.get(tvm[0], tvm[0]), VOICE.get(tvm[1], tvm[1]), MOOD.get(tvm[2], tvm[2])]
        if len(parts) > 2:
            tail = parts[2]
            if tail[:1] in "123":
                out.append(PERSON[tail[0]])
                out.append(GNUM.get(tail[1:2], ""))
            else:
                out += _cng(tail)
        for p in parts[3:]:
            out.append(GREEK_EXTRA.get(p, p))
        return ", ".join(x for x in out if x)
    if pos in GREEK_POS:
        out = [GREEK_POS[pos]]
        if len(parts) > 1:
            tail = parts[1]
            if tail[:1] in "123":  # местоимения с лицом: 1GS
                out.append(PERSON[tail[0]])
                out += _cng(tail[1:])
            elif tail[:1] in CASE and (len(tail) == 3 or len(tail) == 2):
                out += _cng(tail)
            else:
                out.append(GREEK_EXTRA.get(tail, tail))
        for p in parts[2:]:
            out.append(GREEK_EXTRA.get(p, p))
        return ", ".join(x for x in out if x)
    return code


def greek(code):
    if not code:
        return None
    # составные коды (красис): "CONJ + G1565=D-NSM"
    main, *rest = [c.strip() for c in code.split("+")]
    text = greek_one(main)
    if rest:
        text += " + " + " + ".join(greek_one(r.split("=", 1)[-1]) for r in rest)
    return [text]


def table(codes, fn):
    return {c: d for c in codes if (d := fn(c))}
