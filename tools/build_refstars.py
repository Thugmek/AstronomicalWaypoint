#!/usr/bin/env python3
"""Build js/refstars.js – reference stars for the "future civilization" plate.

These stars get rigorous apparent positions (proper motion, annual parallax, aberration),
so they need more data than the drawing catalog in js/data.js.

Source: HYG database v3.8 (https://github.com/astronexus/HYG-Database, CC BY-SA 4.0),
positions and proper motions from the Hipparcos new reduction, epoch and equinox J2000.

Usage:
  python3 tools/build_refstars.py path/to/hyg_v38.csv.gz   # refresh data-src/refstars.csv, then build
  python3 tools/build_refstars.py                         # build from data-src/refstars.csv
"""
import csv
import gzip
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUBSET = os.path.join(ROOT, "data-src", "refstars.csv")
OUT = os.path.join(ROOT, "js", "refstars.js")
MAG_LIMIT = 2.6
# variables that HYG does not flag: Algol (eclipsing, 2.1–3.4 mag), Cih / gamma Cas (eruptive, 1.6–3 mag)
EXCLUDE = {"14576", "4427"}
FIELDS = ["hip", "proper", "ra", "dec", "dist", "pmra", "pmdec", "mag", "bayer", "con", "var_min", "var_max"]


def extract(path):
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    out = []
    for r in rows:
        if not r["hip"] or not r["proper"] or r["proper"] == "Sol":
            continue
        if float(r["mag"]) > MAG_LIMIT or r["hip"] in EXCLUDE:
            continue
        # a star that is sometimes much fainter is hard to recognise later
        if r["var_min"] and r["var_max"] and float(r["var_min"]) - float(r["var_max"]) > 1.0:
            continue
        out.append({k: r[k] for k in FIELDS})
    out.sort(key=lambda r: float(r["mag"]))
    with open(SUBSET, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(out)
    print(f"{SUBSET}: {len(out)} stars")


def build():
    with open(SUBSET, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    stars = []
    for r in rows:
        dist = float(r["dist"])
        stars.append([
            int(r["hip"]),
            r["proper"],
            round(float(r["ra"]) * 15.0, 7),  # hours -> degrees
            round(float(r["dec"]), 7),
            float(r["pmra"]),  # mas/yr, mu_alpha * cos(delta)
            float(r["pmdec"]),  # mas/yr
            dist if 0 < dist < 100000 else 0.0,  # parsec, 0 = unknown
            float(r["mag"]),
        ])
    js = ("/* Generováno tools/build_refstars.py z HYG v3.8 (CC BY-SA 4.0, Hipparcos, epocha a ekvinokcium J2000).\n"
          " * [HIP, název, RA°, Dec°, pmRA·cosδ mas/rok, pmDec mas/rok, vzdálenost pc (0 = neznámá), mag] */\n"
          "window.REF_STARS=" + json.dumps(stars, ensure_ascii=False, separators=(",", ":")) + ";\n")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(js)
    print(f"{OUT}: {len(stars)} stars")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        extract(sys.argv[1])
    build()
