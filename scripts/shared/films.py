"""Small helpers shared by the scrapers: film title parsing, format detection,
runtime parsing and stable ids. Everything here is pure (no I/O)."""
from __future__ import annotations
import hashlib
import html as html_mod
import re
from typing import Any

FORMATS: tuple[str, ...] = ("35mm", "70mm", "16mm", "imax70", "imax", "dcp", "digital", "video")

_IMAX70_RE = re.compile(r"\bIMAX\s*70\s?mm\b|\b70\s?mm\s*IMAX\b|\bIMAX\s*70\b(?!\s*-)", re.I)
_IMAX_RE = re.compile(r"\bIMAX\b", re.I)
_FORMAT_RE = re.compile(
    r"\b(?P<fmt>70\s?mm|35\s?mm|16\s?mm|DCP|4K\s+(?:DCP|digital|restoration)|digital|VHS|Blu-?ray)\b", re.I
)
_YEAR_SUFFIX_RE = re.compile(r"^(?P<title>.+?)\s*[\(\[](?P<year>(?:19|20)\d{2})[\)\]]\s*$")
_RUNTIME_RE = re.compile(r"(?:(?P<h>\d{1,2})\s*(?:h|hr|hrs|hours?)\s*)?(?P<m>\d{1,3})\s*(?:m|min|mins|minutes?)\b", re.I)
_RUNTIME_PLAIN_RE = re.compile(r"\b(?P<m>\d{2,3})\s*(?:m|min|mins)\b", re.I)
_DIRECTOR_RE = re.compile(r"(?:dir(?:ected)?\.?\s*(?:by)?|directed by|a film by)[:\s]+(?P<name>[^|,;•·\n(]{3,80})", re.I)
_WS_RE = re.compile(r"\s+")


def clean_text(s: str | None) -> str | None:
    if not s:
        return None
    out = html_mod.unescape(re.sub(r"<[^>]+>", " ", s))
    out = _WS_RE.sub(" ", out).strip()
    return out or None


def split_title_year(title: str) -> tuple[str, int | None]:
    """'Chinatown (1974)' → ('Chinatown', 1974); 'Chinatown' → ('Chinatown', None)."""
    t = _WS_RE.sub(" ", title or "").strip()
    m = _YEAR_SUFFIX_RE.match(t)
    if m:
        return m.group("title").strip(), int(m.group("year"))
    return t, None


def detect_format(*texts: str | None) -> str | None:
    """Canonical projection format mentioned anywhere in the given texts, else None.

    Film gauges win over 'digital' so '35mm print, digital trailers' → '35mm'.
    "IMAX 70mm" / "70mm IMAX" → 'imax70' (a film print); any other IMAX → 'imax'.
    """
    joined = " ".join(t for t in texts if t)
    if _IMAX70_RE.search(joined):
        return "imax70"
    found: set[str] = set()
    if _IMAX_RE.search(joined):
        found.add("imax")
    for m in _FORMAT_RE.finditer(joined):
        raw = m.group("fmt").lower().replace(" ", "")
        if raw.startswith("70mm"):
            found.add("70mm")
        elif raw.startswith("35mm"):
            found.add("35mm")
        elif raw.startswith("16mm"):
            found.add("16mm")
        elif raw == "dcp" or raw.startswith("4k"):
            found.add("dcp")
        elif raw in ("vhs", "bluray", "blu-ray"):
            found.add("video")
        elif raw == "digital":
            found.add("digital")
    for fmt in ("70mm", "35mm", "16mm", "imax", "dcp", "video", "digital"):
        if fmt in found:
            return fmt
    return None


def parse_runtime(text: str | None) -> int | None:
    """'1h 52m' / '112 min' / '112 minutes' → 112."""
    if not text:
        return None
    m = _RUNTIME_RE.search(text)
    if m and (m.group("h") or m.group("m")):
        hours = int(m.group("h") or 0)
        mins = int(m.group("m") or 0)
        total = hours * 60 + mins
        return total or None
    m = _RUNTIME_PLAIN_RE.search(text)
    return int(m.group("m")) if m else None


def parse_director(text: str | None) -> str | None:
    """'Directed by Agnès Varda' / 'dir. Agnès Varda' → 'Agnès Varda'."""
    if not text:
        return None
    m = _DIRECTOR_RE.search(text)
    if not m:
        return None
    name = m.group("name").strip().rstrip(".")
    # cut at a sentence boundary or a trailing year/runtime fragment
    name = re.split(r"\s+(?:\d{4}|\d{2,3}\s*min)\b|\.\s", name)[0].strip()
    return name or None


_SMALL_WORDS = {"a", "an", "and", "as", "at", "but", "by", "for", "in", "of", "on", "or", "the", "to", "vs", "with"}
_ROMAN_RE = re.compile(r"^(?=[ivx]+$)i{0,3}v?i{0,3}x{0,3}[ivx]*$", re.I)


def smart_title(s: str) -> str:
    """Title-case an all-caps listing title: 'INVASION OF THE BODY SNATCHERS' →
    'Invasion of the Body Snatchers'; keeps roman numerals ('III'), initials
    ('E.T.') and vowel-less acronyms ('BTS') upper case, capitalizes each part of
    a hyphenated word ('Were-Rabbit'), and capitalizes a small word after a
    possessive ("Ken Russell's The Devils", "Dr. Seuss' The Grinch") or a colon."""
    words = s.lower().split(" ")
    out: list[str] = []
    for i, w in enumerate(words):
        bare = w.strip(".,:;!?'\"()[]")
        prev = words[i - 1] if i > 0 else ""
        after_break = prev.endswith(("'s", "’s", "s'", "s’", ":", "-", "–")) or i == 0 or i == len(words) - 1
        if _ROMAN_RE.match(bare) and bare:
            out.append(w.upper())
        elif _INITIALS_RE.match(bare + ".") or (len(bare) > 1 and bare.isalpha() and not _VOWEL_RE.search(bare) and bare not in _ABBREVIATIONS):
            out.append(w.upper())
        elif bare in _SMALL_WORDS and not after_break:
            out.append(w)
        else:
            out.append("-".join(_cap(part) for part in w.split("-")))
    return " ".join(out)


_INITIALS_RE = re.compile(r"^(?:[a-z]\.){2,}$")
_VOWEL_RE = re.compile(r"[aeiouy]")
_ABBREVIATIONS = {"mr", "mrs", "ms", "dr", "st", "jr", "sr", "vs", "pt", "nd", "th", "rd"}


def _cap(word: str) -> str:
    """Capitalize the first letter, skipping a leading quote or bracket."""
    for i, ch in enumerate(word):
        if ch.isalpha():
            return word[:i] + ch.upper() + word[i + 1:]
        if ch.isdigit():
            return word
    return word


def stable_id(*parts: Any) -> str:
    """Short, deterministic id for (source-scoped) screening identity."""
    joined = "|".join("" if p is None else str(p) for p in parts)
    return hashlib.sha1(joined.encode("utf-8")).hexdigest()[:16]
