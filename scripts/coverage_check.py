#!/usr/bin/env python3
"""
coverage_check.py — the checksum. Joins PRD acceptance-criterion IDs to the tests
that name them, producing a coverage report derived from the repository rather than
from any session's claim about its own work.

Usage:
    python3 coverage_check.py PRD.md [search_dir ...]

Defaults to searching ./tests ./test ./src ./app if no dirs given.

Criterion IDs are matched as <STORY>-AC<n>, e.g. US-001-AC1.
A criterion is COVERED if its ID appears anywhere in the searched files.
A criterion marked "(removed)" in the PRD is RETIRED and not counted as a gap.

Exit codes: 0 = all covered, 2 = gaps found, 1 = usage/IO error.
"""

import sys
import os
import re

CRIT_RE = re.compile(r"\b([A-Z]{2,}-\d{1,4}-AC\d{1,3})\b")
DEFAULT_DIRS = ["tests", "test", "src", "app", "lib"]
CODE_EXT = {".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".rb", ".java",
            ".rs", ".php", ".cs", ".swift", ".kt", ".mjs", ".cjs"}
SKIP_DIRS = {"node_modules", ".git", ".next", "dist", "build", "__pycache__",
             ".venv", "venv", "coverage", ".turbo"}


def parse_prd(path):
    """Return (ordered list of (id, text, retired))."""
    try:
        with open(path, encoding="utf-8") as f:
            lines = f.read().splitlines()
    except OSError as e:
        print(f"could not read PRD: {e}")
        sys.exit(1)

    found, seen = [], set()
    for ln in lines:
        m = CRIT_RE.search(ln)
        if not m:
            continue
        cid = m.group(1)
        if cid in seen:
            continue
        seen.add(cid)
        text = ln.split(cid, 1)[1].lstrip(" —-–:`").strip()
        text = text.rstrip("`").strip() or "(no description)"
        retired = "(removed)" in ln.lower()
        found.append((cid, text[:70], retired))
    return found


def scan_code(dirs):
    """Return {criterion_id: [file:line, ...]} for every ID referenced in code."""
    hits = {}
    for d in dirs:
        if not os.path.isdir(d):
            continue
        for root, subdirs, files in os.walk(d):
            subdirs[:] = [s for s in subdirs if s not in SKIP_DIRS]
            for fn in files:
                if os.path.splitext(fn)[1] not in CODE_EXT:
                    continue
                p = os.path.join(root, fn)
                try:
                    with open(p, encoding="utf-8", errors="ignore") as f:
                        for i, ln in enumerate(f, 1):
                            for m in CRIT_RE.finditer(ln):
                                hits.setdefault(m.group(1), []).append(f"{p}:{i}")
                except OSError:
                    continue
    return hits


def main():
    if len(sys.argv) < 2:
        print("usage: python3 coverage_check.py PRD.md [search_dir ...]")
        sys.exit(1)

    prd_path = sys.argv[1]
    dirs = sys.argv[2:] or [d for d in DEFAULT_DIRS if os.path.isdir(d)]

    criteria = parse_prd(prd_path)
    if not criteria:
        print(f"No criterion IDs found in {prd_path}.")
        print("Expected IDs like 'US-001-AC1'. Without them there is no join key "
              "between the PRD and the tests, and coverage cannot be measured.")
        sys.exit(1)

    hits = scan_code(dirs)

    active = [(c, t) for c, t, r in criteria if not r]
    retired = [(c, t) for c, t, r in criteria if r]
    prd_ids = {c for c, _, _ in criteria}

    covered = [(c, t) for c, t in active if c in hits]
    uncovered = [(c, t) for c, t in active if c not in hits]
    orphaned = sorted(set(hits) - prd_ids)

    total = len(active)
    print(f"== coverage checksum: {prd_path} ==")
    print(f"searched: {', '.join(dirs) if dirs else '(no dirs found)'}")
    print(f"\n{len(covered)}/{total} criteria covered", end="")
    print(f", {len(uncovered)} uncovered" if uncovered else "")

    if uncovered:
        print(f"\n--- UNCOVERED ({len(uncovered)}) — in the PRD, no test names them ---")
        for c, t in uncovered:
            print(f"  {c}  {t}")

    if orphaned:
        print(f"\n--- ORPHANED ({len(orphaned)}) — referenced in code, not in the PRD ---")
        for c in orphaned:
            print(f"  {c}  (first ref: {hits[c][0]})")
        print("  Renamed or removed criteria leave stale tests. Reconcile.")

    if retired:
        print(f"\n--- RETIRED ({len(retired)}) — intentionally removed, not gaps ---")
        for c, t in retired:
            print(f"  {c}  {t}")

    if covered:
        print(f"\n--- COVERED ({len(covered)}) ---")
        for c, t in covered:
            print(f"  {c}  {t}  → {hits[c][0]}")

    print()
    if not uncovered and not orphaned:
        print("PASS — every active criterion is covered, no orphans.")
        sys.exit(0)
    print("GAPS FOUND — the build is not done, regardless of session reports.")
    sys.exit(2)


if __name__ == "__main__":
    main()
