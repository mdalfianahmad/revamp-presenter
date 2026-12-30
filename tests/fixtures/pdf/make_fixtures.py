"""Writes the slide-PDF fixtures (session 5). Shapes only, no fonts, so pdf.js needs no font data.

  hundred.pdf     100 pages, 960x540 (16:9); page n has n/100 of its width filled dark red
  portrait.pdf    1 page, 595x842 (A4 portrait), filled red with a white inner frame
  four-three.pdf  1 page, 800x600 (4:3), filled blue with a white inner frame
  bookmarks.pdf   6 pages, 960x540; one top bookmark (the title) holding three sections: pages 1, 3
                  and 5, the second with letters beyond Latin-1, plus one bookmark to no page (US-058)

Run from the repo root: python3 tests/fixtures/pdf/make_fixtures.py
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def pdf(pages, title=None, sections=()):
    """pages: list of (width, height, content stream bytes); sections: (label, page number or None)."""
    objs = []
    n_pages = len(pages)
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(n_pages))
    root = 3 + 2 * n_pages  # the outline objects come after the pages
    outline = f" /Outlines {root} 0 R" if sections else ""
    objs.append(f"<< /Type /Catalog /Pages 2 0 R{outline} >>".encode())
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {n_pages} >>".encode())
    for i, (w, h, content) in enumerate(pages):
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Contents {4 + 2 * i} 0 R /Resources << >> >>".encode())
        objs.append(b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream")
    if sections:
        text = lambda s: "<" + (b"\xfe\xff" + s.encode("utf-16-be")).hex() + ">"
        first, last = root + 2, root + 1 + len(sections)
        objs.append(f"<< /Type /Outlines /First {root + 1} 0 R /Last {root + 1} 0 R /Count 1 >>".encode())
        objs.append(f"<< /Title {text(title)} /Parent {root} 0 R /First {first} 0 R /Last {last} 0 R /Count {len(sections)} /Dest [3 0 R /Fit] >>".encode())
        for i, (label, page) in enumerate(sections):
            links = (f" /Prev {first + i - 1} 0 R" if i else "") + (f" /Next {first + i + 1} 0 R" if first + i < last else "")
            dest = f" /Dest [{1 + 2 * page} 0 R /Fit]" if page else ""
            objs.append(f"<< /Title {text(label)} /Parent {root + 1} 0 R{links}{dest} >>".encode())
    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def framed(w, h, rgb):
    r, g, b = rgb
    m = min(w, h) // 10
    return (f"{r} {g} {b} rg 0 0 {w} {h} re f\n1 1 1 RG 8 w {m} {m} {w - 2 * m} {h - 2 * m} re S").encode()


def write(name, data):
    with open(os.path.join(HERE, name), "wb") as f:
        f.write(data)


hundred = []
for n in range(1, 101):
    w, h = 960, 540
    hundred.append((w, h, (f"0.94 0.91 0.85 rg 0 0 {w} {h} re f\n0.6 0.1 0.12 rg 0 0 {w * n // 100} {h // 4} re f").encode()))
write("hundred.pdf", pdf(hundred))
write("portrait.pdf", pdf([(595, 842, framed(595, 842, (0.8, 0.1, 0.1)))]))
write("four-three.pdf", pdf([(800, 600, framed(800, 600, (0.1, 0.2, 0.8)))]))
write("bookmarks.pdf", pdf(hundred[:6], "Fixture Hadrah", [("Tahlil", 1), ("Yā Laṭīfan Lam Yazal", 3), ("No page", None), ("Doa", 5)]))
