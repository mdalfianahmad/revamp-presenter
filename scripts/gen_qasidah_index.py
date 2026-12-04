#!/usr/bin/env python3
"""Generate src/qasidah/qasidah-index.json from the bundled Qasidah PDF (session 17).

Run once, from the repository root, with an isolated interpreter:

    python3 -I scripts/gen_qasidah_index.py

The output is committed; the app never runs this. `tests/repo/s17-qasidah-index.test.ts` opens the
PDF with pdf.js and checks the committed list against it.

Where each field comes from (the PDF is read only, never changed):
- The list and its order: the internal link annotations on the PDF's index pages ("Qasidahs (A - M)",
  "(M - N)", "(S - Z)"), read top row first, left to right. Each thumbnail there is a link to its
  qasidah's first page. The two corner links on every index page go back to the front matter and
  are not qasidahs (their targets are not after the last index page).
- startPage: the link's target page (authoritative; the printed "Slide N" labels are from an older
  version of the deck and differ).
- transliteration: the title of the PDF outline section that starts at the target page (or, if
  none starts there, the section holding it), exactly as stored in the outline.
- endPage: the page before the next outline section starts (the last page for the last section).
- arabic: the lines of the target page's text layer (pypdf `extract_text`) that hold Arabic
  letters, joined with a line break, exactly as extracted: no trimming, normalising or re-ordering
  (PRD "Text rule"). null when the page has no Arabic text.
- outline additions (Alfian, 4 December 2026): the outline sections named in OUTLINE_ADDITIONS,
  which no index page links, are added after the linked qasidahs, in that order, marked
  "addedFrom": "outline". startPage and endPage are the outline section's own range; the
  transliteration is its outline title; arabic as above, from its first page.
- sections: every top-level outline section with its page range (what "Send to screen" sends a
  range of), and unlinkedSections: the outline sections no index link points to.
"""

import hashlib
import json
import re
import sys
from pathlib import Path

import pypdf

PDF = "assets/qasidah/Mawlid_Recharge_Revamp_MASTER_updated_05.06.26.pdf"
OUT = "src/qasidah/qasidah-index.json"
INDEX_HEADING = re.compile(r"Qasidahs\s*\(")
# Index pages are within the front matter; looking this far is enough and keeps the scan short.
FRONT_PAGES = 12
# Outline sections no index page links that are still listed as qasidahs (Alfian, 4 December 2026),
# by outline title, in the order they are appended after the index-linked ones.
OUTLINE_ADDITIONS = ["Prayer for Palestine"]
ARABIC = re.compile("[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]")


def page_number(reader, ref):
    return reader.get_page_number(ref.get_object()) + 1 if hasattr(ref, "get_object") else None


def link_target(reader, annot):
    dest = annot.get("/Dest")
    if dest is None and annot.get("/A") is not None:
        action = annot["/A"].get_object()
        if action.get("/S") == "/GoTo":
            dest = action.get("/D")
    if dest is None or isinstance(dest, (str, bytes)):
        return None
    return reader.get_page_number(dest[0].get_object()) + 1


def index_links(reader, page_no):
    page = reader.pages[page_no - 1]
    links = []
    for ref in page.get("/Annots") or []:
        annot = ref.get_object()
        if annot.get("/Subtype") != "/Link":
            continue
        target = link_target(reader, annot)
        if target is None:
            continue
        x0, y0, x1, y1 = (float(v) for v in annot["/Rect"])
        links.append((-max(y0, y1), min(x0, x1), target))
    links.sort()
    return [t for _, _, t in links]


def outline_sections(reader):
    tops = []
    for item in reader.outline:
        if isinstance(item, list):
            continue
        tops.append((str(item.title), reader.get_destination_page_number(item) + 1))
    tops.sort(key=lambda t: t[1])
    total = len(reader.pages)
    sections = []
    for i, (title, start) in enumerate(tops):
        end = tops[i + 1][1] - 1 if i + 1 < len(tops) else total
        sections.append({"title": title, "startPage": start, "endPage": end})
    return sections


def arabic_of(reader, page_no):
    lines = [line for line in reader.pages[page_no - 1].extract_text().split("\n") if ARABIC.search(line)]
    return "\n".join(lines) if lines else None


def slug(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "qasidah"


def main():
    root = Path(__file__).resolve().parent.parent
    data = (root / PDF).read_bytes()
    reader = pypdf.PdfReader(root / PDF)
    total = len(reader.pages)

    index_pages = [n for n in range(1, min(FRONT_PAGES, total) + 1) if INDEX_HEADING.search(reader.pages[n - 1].extract_text())]
    if not index_pages:
        sys.exit("no index pages found")
    last_index = max(index_pages)
    targets = []
    for n in index_pages:
        targets.extend(t for t in index_links(reader, n) if t > last_index)

    sections = outline_sections(reader)
    entries, ids, notes = [], set(), []
    for start in targets:
        section = next((s for s in sections if s["startPage"] == start), None)
        if section is None:
            section = next(s for s in sections if s["startPage"] <= start <= s["endPage"])
            notes.append(f"link to page {start} is inside outline section {section['title']!r}, not at its start")
        base = slug(section["title"])
        ident, k = base, 2
        while ident in ids:
            ident, k = f"{base}-{k}", k + 1
        ids.add(ident)
        entries.append({
            "id": ident,
            "transliteration": section["title"],
            "arabic": arabic_of(reader, start),
            "startPage": start,
            "endPage": section["endPage"] if section["startPage"] == start else start,
        })

    linked = {e["startPage"] for e in entries}
    for title in OUTLINE_ADDITIONS:
        found = [s for s in sections if s["title"] == title]
        if len(found) != 1:
            sys.exit(f"outline addition {title!r}: {len(found)} outline sections with that title")
        section = found[0]
        if section["startPage"] in linked:
            sys.exit(f"outline addition {title!r} is already linked from the index pages")
        base = slug(section["title"])
        ident, k = base, 2
        while ident in ids:
            ident, k = f"{base}-{k}", k + 1
        ids.add(ident)
        entries.append({
            "id": ident,
            "transliteration": section["title"],
            "arabic": arabic_of(reader, section["startPage"]),
            "startPage": section["startPage"],
            "endPage": section["endPage"],
            "addedFrom": "outline",
        })

    unlinked = [s for s in sections if s["startPage"] not in linked and s["startPage"] > last_index]
    out = {
        "generatedBy": f"scripts/gen_qasidah_index.py with pypdf {pypdf.__version__}",
        "source": "qasidah",
        "pdf": {"file": PDF, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "pages": total},
        "indexPages": index_pages,
        "entries": entries,
        "outlineAdditions": OUTLINE_ADDITIONS,
        "sections": sections,
        "unlinkedSections": unlinked,
        "notes": notes,
    }
    (root / OUT).write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    nulls = [e["id"] for e in entries if e["arabic"] is None]
    print(f"{len(entries)} entries from index pages {index_pages}; {len(sections)} outline sections; "
          f"{len(unlinked)} sections after the index not linked; arabic null: {nulls}; notes: {len(notes)}")


if __name__ == "__main__":
    main()
