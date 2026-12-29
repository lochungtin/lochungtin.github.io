import json
from pathlib import Path

# =============================
# CONFIG
# =============================

INPUT_JSON = "data/main.json"
OUTPUT_TEX = "cv.tex"


# =============================
# LATEX TEMPLATE COMPONENTS
# =============================


def latex_preamble():
    return r"""\documentclass[11pt,a4paper]{article}

% ---------- Packages ----------
\usepackage[a4paper,margin=1.8cm]{geometry}
\usepackage{enumitem}
\usepackage{titlesec}
\usepackage{hyperref}
\usepackage{xcolor}
\usepackage{parskip}

\hypersetup{
    colorlinks=true,
    urlcolor=blue
}

\setlist[itemize]{noitemsep, topsep=2pt, leftmargin=1.2em}

% ---------- Page Breaks ----------
% Never split an entry across pages, or part a job from its bullet points
\interlinepenalty=10000
\makeatletter
\@beginparpenalty=10000
\makeatother

% ---------- Section Formatting ----------
\titleformat{\section}
{\Large\bfseries}
{}{0em}{}

\titlespacing*{\section}{0pt}{12pt}{6pt}

% Lines are drawn as leaders, so they vanish if they land on a page break
\newcommand{\sectionline}{
    \vspace{6pt}
    \leaders\hrule\vskip 0.4pt\nointerlineskip
    \vspace{8pt}
}

\newcommand{\subline}{
    \vspace{4pt}
    \leaders\hrule\vskip 0.4pt\nointerlineskip
    \vspace{5pt}
}

\begin{document}
"""


def latex_closing():
    return r"\end{document}"


# =============================
# HELPERS
# =============================


def esc(text):
    """
    Escape LaTeX special characters.
    """
    replacements = {
        "&": r"\&",
        "%": r"\%",
        "$": r"\$",
        "#": r"\#",
        "_": r"\_",
        "{": r"\{",
        "}": r"\}",
    }
    for k, v in replacements.items():
        text = text.replace(k, v)
    return text


def header_section(meta, socials):
    name = esc(meta["name"])
    title = esc(meta["title"])

    # Web and email links only: the CV doesn't need a link to itself
    links = " \\quad\n".join(
        f'\\href{{{s["url"]}}}{{{esc(s["handle"])}}}'
        for s in socials
        if s["url"].startswith(("mailto:", "http://", "https://"))
    )

    return f"""
{{\\Huge \\textbf{{{name}}}}} \\\\
\\textit{{{title}}}

{links}

\\sectionline
"""


# =============================
# SECTIONS
# =============================


def education_section(data):
    out = "\\section*{Education}\n\n"
    for i, edu in enumerate(data["academics"]["education"]):
        degree = esc(edu["degree"])
        institution = esc(edu["institution"].split(",")[0])
        years = esc(edu["years"])

        out += f"""\\textbf{{{degree}}} \\hfill {years} \\\\
{institution}
"""

        if "tag" in edu:
            out += f"\\\\\n\\textit{{{esc(edu['tag'])}}}\n"

        # Optional extra line that only appears on the CV
        if edu.get("cv_note"):
            out += f"\n{esc(edu['cv_note'])}\n"

        if i != len(data["academics"]["education"]) - 1:
            out += "\n\\subline\n\n"

    out += "\n\\sectionline\n"
    return out


def linked_doi(pub):
    """The year and DOI, with the DOI linked to the publication's web address."""
    before, marker, doi = pub["year_doi"].partition("DOI: ")
    if not (marker and pub.get("url")):
        return esc(pub["year_doi"])
    return f"{esc(before + marker)}\\href{{{pub['url']}}}{{{esc(doi)}}}"


def publications_section(data):
    pubs = data["academics"].get("publications", [])
    if not pubs:
        return ""

    out = "\\section*{Publications}\n\n"

    for i, pub in enumerate(pubs):
        kind = esc(pub["type"])
        title = esc(pub["title"])
        venue = esc(pub["venue"])

        out += f"""\\textbf{{{kind}}} \\\\
{title} \\\\
\\textit{{{venue}}} \\\\
{linked_doi(pub)}
"""

        if i != len(pubs) - 1:
            out += "\n\\subline\n\n"

    out += "\n\\sectionline\n"
    return out


def conferences_section(data):
    confs = data["academics"].get("conferences", [])
    if not confs:
        return ""

    out = "\\section*{Conference Presentations}\n\n"

    for i, c in enumerate(confs):
        venue = esc(c["venue"].split("·")[0].strip())
        title = esc(c["title"])
        year = esc(c["year"])
        ctype = esc(c["type"])

        out += f"""\\textbf{{{venue}}} ({ctype}, {year}) \\\\
{title}
"""

        if i != len(confs) - 1:
            out += "\n\\subline\n\n"

    out += "\n\\sectionline\n"
    return out


def experience_section(data):
    exps = data.get("experience", [])
    if not exps:
        return ""

    out = "\\section*{Professional Experience}\n\n"

    for i, e in enumerate(exps):
        role = esc(e["role"])
        company = esc(e["company"])
        date = esc(e["date"])

        out += f"""\\textbf{{{role}}} \\hfill {date} \\\\
{company}
"""

        if e.get("highlights"):
            out += "\n\\begin{itemize}\n"
            for h in e["highlights"]:
                out += f"    \\item {esc(h)}\n"
            out += "\\end{itemize}\n"

        if i != len(exps) - 1:
            out += "\n\\subline\n\n"

    out += "\n\\sectionline\n"
    return out


def projects_section(data):
    projects = data.get("projects", [])
    if not projects:
        return ""

    out = "\\section*{Selected Projects}\n\n"

    for i, p in enumerate(projects):
        name = esc(p["name"])
        desc = esc(p["description"])
        tech = esc(p["tech"])

        out += f"""\\textbf{{{name}}} \\\\
{desc} \\\\
{tech}
"""

        if i != len(projects) - 1:
            out += "\n\\subline\n\n"

    out += "\n\\sectionline\n"
    return out


def skills_section(data):
    skills = data.get("skills", {})
    out = "\\section*{Technical Skills}\n\n"

    languages = ", ".join([esc(l["name"]) for l in skills.get("languages", [])])
    libraries = ", ".join([esc(l["name"]) for l in skills.get("libraries", [])])
    tools = ", ".join([esc(t) for t in skills.get("tools", [])])
    domains = ", ".join([esc(d) for d in skills.get("domains", [])])

    out += f"""\\textbf{{Programming:}} {languages}

\\subline

\\textbf{{Libraries:}} {libraries}

\\subline

\\textbf{{Tools:}} {tools}

\\subline

\\textbf{{Domains:}} {domains}

"""

    return out


# =============================
# MAIN
# =============================


def generate(data):
    tex = ""
    tex += latex_preamble()
    tex += header_section(data["meta"], data["about"]["socials"])
    tex += education_section(data)
    tex += publications_section(data)
    tex += conferences_section(data)
    tex += experience_section(data)
    tex += skills_section(data)
    tex += latex_closing()
    return tex


def main():
    with open(INPUT_JSON, "r", encoding="utf-8") as f:
        data = json.load(f)

    Path(OUTPUT_TEX).write_text(generate(data), encoding="utf-8", newline="\n")
    print(f"Generated {OUTPUT_TEX}")


if __name__ == "__main__":
    main()
