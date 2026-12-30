#!/usr/bin/env python3
"""
build.py — Regenerate the whole site from the JSON files in data/

    data/main.json            -> index.html, 404.html, cv.tex -> cv.pdf
    data/project_<name>.json  -> pages/project_<name>.html

Usage:
    python build.py            # build everything
    python build.py --no-pdf   # skip compiling cv.pdf

cv.pdf needs pdflatex on the PATH; without it, that step is skipped.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True  # keep __pycache__ out of the repo

import generate_html
import generate_latex
import generate_project

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
PAGES = ROOT / "pages"

# Template content, not a real project
SKIP = {"project_data.json"}


def load(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as err:
        sys.exit(f"Error: {path.relative_to(ROOT)} is not valid JSON: {err}")


def report(path: Path, before: bytes | None) -> None:
    status = "unchanged" if path.read_bytes() == before else "updated"
    print(f"  {status:<10} {path.relative_to(ROOT).as_posix()}")


def current(path: Path) -> bytes | None:
    return path.read_bytes() if path.exists() else None


def write_output(path: Path, text: str) -> None:
    before = current(path)
    path.write_text(text, encoding="utf-8", newline="\n")
    report(path, before)


def build_pdf() -> None:
    pdflatex = shutil.which("pdflatex")
    if not pdflatex:
        print("  skipped    cv.pdf (pdflatex not found)")
        return

    # A fixed date and trailer ID make the PDF change only when the CV does
    env = {**os.environ, "SOURCE_DATE_EPOCH": "0", "FORCE_SOURCE_DATE": "1"}
    with tempfile.TemporaryDirectory() as tmp:
        command = [
            pdflatex,
            "-interaction=nonstopmode",
            "-halt-on-error",
            "-jobname=cv",
            f"-output-directory={Path(tmp).as_posix()}",
            r"\pdftrailerid{}\input{cv.tex}",
        ]
        for _ in range(2):  # second pass resolves hyperref references
            result = subprocess.run(
                command,
                cwd=ROOT,
                env=env,
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            if result.returncode != 0:
                print(result.stdout[-2000:])
                reason = re.search(r"^! (.+)$", result.stdout, re.MULTILINE)
                detail = f" ({reason.group(1)})" if reason else ""
                sys.exit(f"Error: pdflatex failed{detail}; cv.pdf was left as it was")

        pdf = ROOT / "cv.pdf"
        before = current(pdf)
        shutil.copyfile(Path(tmp) / "cv.pdf", pdf)
        report(pdf, before)


def main() -> None:
    parser = argparse.ArgumentParser(description="Regenerate the site from data/")
    parser.add_argument("--no-pdf", action="store_true", help="skip compiling cv.pdf")
    args = parser.parse_args()

    # Load everything first, so a JSON typo stops the build before any writes
    main_data = load(DATA / "main.json")
    projects = {
        path.stem: load(path)
        for path in sorted(DATA.glob("project_*.json"))
        if path.name not in SKIP
    }

    print("Main page")
    write_output(ROOT / "index.html", generate_html.generate(main_data))
    write_output(ROOT / "404.html", generate_html.generate_404(main_data))

    print("Project pages")
    for name, data in projects.items():
        write_output(PAGES / f"{name}.html", generate_project.generate(data))

    print("CV")
    write_output(ROOT / "cv.tex", generate_latex.generate(main_data))
    if not args.no_pdf:
        build_pdf()


if __name__ == "__main__":
    main()
