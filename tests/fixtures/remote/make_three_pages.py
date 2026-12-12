"""Writes three-pages.pdf (session 26, US-051-AC4): 3 pages, 960x540, each a different colour,
so each page renders to a different image. Shapes only, no fonts.

Run from the repo root: python3 tests/fixtures/remote/make_three_pages.py
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def pdf(pages):
    """pages: list of (width, height, content stream bytes). Same layout as tests/fixtures/pdf."""
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>"]
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(len(pages)))
    objs.append(f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode())
    for i, (w, h, content) in enumerate(pages):
        objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {w} {h}] /Contents {4 + 2 * i} 0 R /Resources << >> >>".encode())
        objs.append(b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream")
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


pages = []
for rgb in ["0.8 0.1 0.1", "0.1 0.6 0.2", "0.1 0.2 0.8"]:
    pages.append((960, 540, f"{rgb} rg 0 0 960 540 re f\n1 1 1 rg 380 170 200 200 re f".encode()))
with open(os.path.join(HERE, "three-pages.pdf"), "wb") as f:
    f.write(pdf(pages))
