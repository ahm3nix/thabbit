"""The one rule search uses to compare text, in Python for the build scripts.

`src/lib/search.ts` has the same rule in TypeScript, and both are checked
against `scripts/searchfold-cases.json`: the build fails, and so does jest, if
they ever disagree.

Arabic script (Arabic and Urdu alike) loses its vowel marks, Qur'anic marks
and tatweel, and its letter variants are folded together — so "الحى القيوم"
typed on an Urdu keyboard (ی, ک, ہ) finds the Arabic, and an unvoweled query
finds the voweled hadith text. Latin is lower-cased and stripped of accents.
"""
import json
import pathlib
import re
import unicodedata

MARKS = re.compile("[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭـ࣓-ࣿ‌‍‏]")
FOLD = str.maketrans({
    "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ٲ": "ا", "ٳ": "ا",
    "ى": "ي", "ی": "ي", "ې": "ي", "ے": "ي", "ئ": "ي",
    "ک": "ك", "ڪ": "ك",
    "ة": "ه", "ۃ": "ه", "ہ": "ه", "ھ": "ه", "ۀ": "ه",
    "ؤ": "و", "ء": "",
})
NOT_WORD = re.compile(r"[^\w]+", re.UNICODE)


def fold_arabic(text: str) -> str:
    text = MARKS.sub("", text).translate(FOLD)
    return " ".join(NOT_WORD.sub(" ", text).split())


# Apostrophes and the ʿayn/hamza letters go without a trace, so "Ismāʿīl" and
# "Ismail" fold alike rather than to "isma il" and "ismail".
APOSTROPHES = re.compile("[ʿʾʻʼ'’‘`]")


def fold_latin(text: str) -> str:
    text = APOSTROPHES.sub("", unicodedata.normalize("NFKD", text))
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", text).split())


def check_cases() -> None:
    cases = json.loads((pathlib.Path(__file__).parent / "searchfold-cases.json").read_text(encoding="utf-8"))
    for c in cases:
        got = fold_arabic(c["in"]) if c["kind"] == "arabic" else fold_latin(c["in"])
        assert got == c["out"], f"fold {c['kind']} {c['in']!r}: {got!r} != {c['out']!r}"


if __name__ == "__main__":
    check_cases()
    print("searchfold: cases agree")
