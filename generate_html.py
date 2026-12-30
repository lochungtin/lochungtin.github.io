#!/usr/bin/env python3
"""
generate.py — Portfolio HTML Generator
Usage:  python generate.py [data.json] [output.html]
        python generate.py                          # uses data.json -> portfolio.html
        python generate.py my_data.json             # uses my_data.json -> portfolio.html
        python generate.py my_data.json out.html    # fully custom paths
"""

import json
import sys
from pathlib import Path
from html import escape

# ─────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────


def e(text: str) -> str:
    """HTML-escape plain text (does not double-escape already-safe markup)."""
    return escape(str(text), quote=True)


def skill_bar_item(skill: dict) -> str:
    return f"""
            <div class="skill-item">
              <div class="skill-item-top">
                <span class="skill-name">{e(skill['name'])}</span>
                <span class="skill-level">{e(skill['level'])}</span>
              </div>
              <div class="skill-bar"><div class="skill-bar-fill" style="width:{int(skill['pct'])}%"></div></div>
            </div>"""


def dot_tags(items: list) -> str:
    return "\n".join(
        f'            <span class="skill-dot-item">{e(item)}</span>' for item in items
    )


def social_rows(socials: list) -> str:
    rows = []
    for s in socials:
        rows.append(f"""
          <a href="{e(s['url'])}" class="social-row">
            <span class="social-name">{e(s['label'])}</span>
            <span class="social-handle">{e(s['handle'])}</span>
            <span class="social-arrow">{s['arrow']}</span>
          </a>""")
    return "\n".join(rows)


def education_entries(entries: list) -> str:
    blocks = []
    for entry in entries:
        tag_html = (
            f'\n          <span class="entry-tag">{e(entry["tag"])}</span>'
            if entry.get("tag")
            else ""
        )
        blocks.append(f"""
        <div class="entry">
          <p class="entry-year">{e(entry['years'])}</p>
          <p class="entry-title">{e(entry['degree'])}</p>
          <p class="entry-sub">{e(entry['institution'])}</p>
          <p class="entry-desc">{e(entry['description'])}</p>{tag_html}
        </div>""")
    return "\n".join(blocks)


def achievement_entries(entries: list) -> str:
    blocks = []
    for entry in entries:
        blocks.append(f"""
        <div class="entry">
          <p class="entry-year">{e(entry['year'])}</p>
          <p class="entry-title">{e(entry['title'])}</p>
          <p class="entry-sub">{e(entry['body'])}</p>
          <p class="entry-desc">{e(entry['description'])}</p>
        </div>""")
    return "\n".join(blocks)


def _pub_card(i: int, item: dict, year_field: str) -> str:
    url = item.get("url", "").strip()
    tag = "a" if url else "div"
    href = f' href="{e(url)}" target="_blank" rel="noopener"' if url else ""
    arrow = '<span class="pub-arrow">↗</span>' if url else ""
    year_val = e(item.get(year_field, item.get("year", "")))
    return f"""
        <{tag} class="pub-card"{href}>
          {arrow}
          <div class="pub-number">{i:02d}</div>
          <p class="pub-type">{e(item['type'])}</p>
          <p class="pub-title">{e(item['title'])}</p>
          <p class="pub-venue">{e(item['venue'])}</p>
          <p class="pub-year">{year_val}</p>
        </{tag}>"""


def conference_cards(items: list) -> str:
    return "\n".join(_pub_card(i, item, "year") for i, item in enumerate(items, 1))


def pub_cards(items: list) -> str:
    return "\n".join(_pub_card(i, item, "year_doi") for i, item in enumerate(items, 1))


def experience_rows(jobs: list) -> str:
    rows = []
    for job in jobs:
        highlights_html = "\n".join(
            f'            <span class="exp-highlight">{e(h)}</span>'
            for h in job.get("highlights", [])
        )
        tags_html = "\n".join(
            f'            <span class="exp-skill-tag">{e(t)}</span>'
            for t in job.get("tags", [])
        )
        rows.append(f"""
      <div class="exp-row">
        <div class="exp-meta">
          <span class="exp-date">{e(job['date'])}</span>
          <span class="exp-type">{e(job['type'])}</span>
        </div>
        <div class="exp-body">
          <p class="exp-role">{e(job['role'])}</p>
          <p class="exp-company">{e(job['company'])}</p>
          <p class="exp-desc">{e(job['description'])}</p>
          <div class="exp-highlights">
{highlights_html}
          </div>
        </div>
        <div class="exp-side">
          <div class="exp-tag-list">
{tags_html}
          </div>
        </div>
      </div>""")
    return "\n".join(rows)


def project_rows(projects: list) -> str:
    rows = []
    i = 0
    for proj in projects:
        if proj.get("separator"):
            rows.append('\n      <div class="project-separator" role="separator"></div>')
            continue
        i += 1
        external = proj["url"].startswith(("http://", "https://", "mailto:"))
        target = ' target="_blank" rel="noopener"' if external else ""
        arrow = "&#8599;" if external else "&#8594;"
        # On hover the number turns into the card at that place in a new deck
        rank, suit = NEW_DECK[(i - 1) % 52]
        rows.append(f"""
      <a href="{e(proj['url'])}"{target} class="project-row">
        <span class="project-num {suit}" data-rank="{rank}">{i:02d}</span>
        <div class="project-main">
          <span class="project-name">{e(proj['name'])}</span>
          <span class="project-sub">{e(proj['description'])}</span>
        </div>
        <span class="project-tech">{e(proj['tech'])}</span>
        <span class="project-link">{arrow}</span>
      </a>""")
    return "\n".join(rows)


def about_paragraphs(paragraphs: list) -> str:
    return "<br><br>\n          ".join(e(p) for p in paragraphs)


# ─────────────────────────────────────────────
# Shared page parts
# ─────────────────────────────────────────────

FONTS = """  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Serif+Display:ital@0;1&family=DM+Mono:wght@400;500&family=Syne:wght@400;600;700;800&display=swap" rel="stylesheet">"""


def navigation(m: dict, sections: list, home: str = "") -> str:
    """Top bar and mobile menu. home is where the main page is, if not this page."""
    return f"""  <!-- NAV -->
  <nav>
    <a href="{home or '#'}" class="nav-logo" data-text="{e(m['initials'])}">{e(m['initials'])}</a>
    <div class="nav-links">
{nav_links(sections, home)}
    </div>
    <button class="nav-hamburger" id="hamburger" aria-label="Toggle menu">
      <span></span><span></span><span></span>
    </button>
  </nav>

  <!-- MOBILE MENU -->
  <div class="mobile-menu" id="mobileMenu">
{mobile_menu_items(sections, home)}
  </div>"""


# The order of a newly opened pack: spades and diamonds up, clubs and hearts down
RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]
NEW_DECK = [
    (rank, suit)
    for suit, ranks in [
        ("spade", RANKS),
        ("diamond", RANKS),
        ("club", RANKS[::-1]),
        ("heart", RANKS[::-1]),
    ]
    for rank in ranks
]
SYMBOLS = {"spade": "♠", "diamond": "♦", "club": "♣", "heart": "♥"}

MISSING = ("4", "heart")  # the card that the 404 page can't find


def deck(missing: tuple[str, str] | None = None) -> str:
    """
    The dots at the top of the page: one for each playing card, a row per suit.
    main.js names the card under the mouse, and shuffles them. missing is a card
    to leave as an empty ring.
    """
    dots = [
        f'<span class="{suit}{" missing" * ((rank, suit) == missing)}" data-rank="{rank}"></span>'
        for rank, suit in NEW_DECK
    ]
    rows = "\n".join("        " + "".join(dots[i : i + 13]) for i in range(0, 52, 13))
    label = f'{missing[0]}<i class="{missing[1]}"></i> is missing' if missing else ""
    return f"""<div class="hero-dot-grid" aria-hidden="true">
{rows}
        <p class="hero-card">{label}</p>
      </div>"""


def source_note() -> str:
    """For anyone reading the page source."""
    rank, suit = MISSING
    symbol = SYMBOLS[suit]
    return f"""<!--
  ┌─────────┐
  │ {rank:<2}      │
  │ {symbol}       │   Pick a card, any card.
  │         │   Not this one, though. It is missing from /404, and
  │       {symbol} │   was last seen among the dots of one of the projects.
  │      {rank:>2} │   Double-click the dots for a perfect faro.
  └─────────┘   Eight of them bring a deck back to where it began.
-->"""


def footer(m: dict) -> str:
    return f"""  <!-- FOOTER -->
  <footer>
    <div class="footer-name">{e(m['name'])}.</div>
    <div class="theme-toggle" role="group" aria-label="Colour theme">
      <button class="theme-btn" data-mode="light" title="Light mode">&#9788;</button>
      <button class="theme-btn" data-mode="auto"  title="Auto (time-based)">&#9680;</button>
      <button class="theme-btn" data-mode="dark"  title="Dark mode">&#9790;</button>
    </div>
    <div class="footer-dots">
      <span></span><span></span><span></span><span></span>
    </div>
    <div class="footer-copy">&copy; {e(m['year'])} &mdash; All rights reserved</div>
  </footer>"""


# ─────────────────────────────────────────────
# Main generator
# ─────────────────────────────────────────────


# Main-page sections in their default order. main.json can override the order,
# titles and visibility with an optional "sections" list of the same shape;
# "hidden": true leaves a section off the page.
DEFAULT_SECTIONS = [
    {"id": "about", "title": "About Me", "nav": "About"},
    {"id": "academics", "title": "Academics", "nav": "Academics"},
    {"id": "experience", "title": "Experience", "nav": "Experience"},
    {"id": "skills", "title": "Skills", "nav": "Skills"},
    {"id": "projects", "title": "Projects", "nav": "Projects"},
]

# Hero index entries, for sections listed there as something other than their title
HERO_INDEX = {"academics": ["Education", "Achievements", "Publications"]}


def section_about(ab, num: str, title: str) -> str:
    return f"""  <!-- ABOUT -->
  <section id="about">
    <div class="section-header">
      <div class="section-number">{num}</div>
      <h2 class="section-title">{title}</h2>
      <div class="section-dots"><span></span><span></span><span></span></div>
    </div>
    <div class="about-grid">
      <div class="about-col fade-in">
        <p class="about-label">Who I Am</p>
        <p class="about-body">
          {about_paragraphs(ab['paragraphs'])}
        </p>
      </div>
      <div class="about-col fade-in">
        <p class="about-label">Connect</p>
        <div class="socials">
          {social_rows(ab['socials'])}
        </div>
      </div>
    </div>
  </section>"""


def section_academics(ac, num: str, title: str) -> str:
    return f"""  <!-- ACADEMICS -->
  <section id="academics">
    <div class="section-header">
      <div class="section-number">{num}</div>
      <h2 class="section-title">{title}</h2>
      <div class="section-dots"><span></span><span></span><span></span></div>
    </div>

    <div class="academics-body">
      <div class="academics-col fade-in">
        <div class="subsection-label">Education</div>
        {education_entries(ac['education'])}
      </div>
      <div class="academics-col fade-in">
        <div class="subsection-label">Online Certificates</div>
        {achievement_entries(ac['certificates'])}
      </div>
    </div>

    <div class="subsection-full fade-in">
      <div class="subsection-label" style="padding: 1.5rem 3rem; border-bottom: var(--line-thin);">Conference Presentations</div>
      <div class="pub-grid">
        {conference_cards(ac['conferences'])}
      </div>
    </div>

    <div class="subsection-full fade-in">
      <div class="subsection-label" style="padding: 1.5rem 3rem; border-bottom: var(--line-thin);">Publications</div>
      <div class="pub-grid">
        {pub_cards(ac['publications'])}
      </div>
    </div>
  </section>"""


def section_experience(exp, num: str, title: str) -> str:
    return f"""  <!-- WORK EXPERIENCE -->
  <section id="experience">
    <div class="section-header">
      <div class="section-number">{num}</div>
      <h2 class="section-title">{title}</h2>
      <div class="section-dots"><span></span><span></span><span></span></div>
    </div>
    <div class="exp-list fade-in">
      {experience_rows(exp)}
    </div>
  </section>"""


def section_skills(sk, num: str, title: str) -> str:
    lang_count = f"{len(sk['languages']):02d} languages"
    lib_count = f"{len(sk['libraries']):02d} libraries"
    spoken_count = f"{len(sk['spoken_languages']):02d} languages"

    lang_bars = "".join(skill_bar_item(s) for s in sk["languages"])
    lib_bars = "".join(skill_bar_item(s) for s in sk["libraries"])
    spoken_bars = "".join(skill_bar_item(s) for s in sk["spoken_languages"])

    return f"""  <!-- SKILLS -->
  <section id="skills">
    <div class="section-header">
      <div class="section-number">{num}</div>
      <h2 class="section-title">{title}</h2>
      <div class="section-dots"><span></span><span></span><span></span></div>
    </div>

    <div class="skills-body fade-in">

      <div class="skills-col">
        <div class="skill-category">
          <div class="skill-cat-header">
            <span class="skill-cat-name">Programming Languages</span>
            <span class="skill-cat-count">{lang_count}</span>
          </div>
          <div class="skill-items">
            {lang_bars}
          </div>
        </div>
        <div class="skill-category">
          <div class="skill-cat-header">
            <span class="skill-cat-name">ML / Data Libraries</span>
            <span class="skill-cat-count">{lib_count}</span>
          </div>
          <div class="skill-items">
            {lib_bars}
          </div>
        </div>
      </div>

      <div class="skills-col">
        <div class="skill-category">
          <div class="skill-cat-header">
            <span class="skill-cat-name">Frameworks &amp; Tools</span>
            <span class="skill-cat-count">Tags</span>
          </div>
          <div class="skill-dots-grid">
            {dot_tags(sk['tools'])}
          </div>
        </div>
        <div class="skill-category">
          <div class="skill-cat-header">
            <span class="skill-cat-name">Domain Expertise</span>
            <span class="skill-cat-count">Tags</span>
          </div>
          <div class="skill-dots-grid">
            {dot_tags(sk['domains'])}
          </div>
        </div>
        <div class="skill-category">
          <div class="skill-cat-header">
            <span class="skill-cat-name">Languages (spoken)</span>
            <span class="skill-cat-count">{spoken_count}</span>
          </div>
          <div class="skill-items">
            {spoken_bars}
          </div>
        </div>
      </div>

    </div>
  </section>"""


def section_projects(pr, num: str, title: str) -> str:
    return f"""  <!-- PROJECTS -->
  <section id="projects">
    <div class="section-header">
      <div class="section-number">{num}</div>
      <h2 class="section-title">{title}</h2>
      <div class="section-dots"><span></span><span></span><span></span></div>
    </div>
    <div class="project-list fade-in">
      {project_rows(pr)}
    </div>
  </section>"""


SECTION_RENDERERS = {
    "about": section_about,
    "academics": section_academics,
    "experience": section_experience,
    "skills": section_skills,
    "projects": section_projects,
}


def visible_sections(data: dict) -> list:
    return [
        s
        for s in data.get("sections") or DEFAULT_SECTIONS
        if s["id"] in SECTION_RENDERERS and not s.get("hidden")
    ]


def nav_links(sections: list, home: str = "") -> str:
    return "\n".join(
        f'      <a href="{home}#{s["id"]}">{e(s["nav"])}</a>' for s in sections
    )


def mobile_menu_items(sections: list, home: str = "") -> str:
    items = []
    for i, s in enumerate(sections, 1):
        href = f'href="{home}#{s["id"]}"'
        items.append(f"""    <a {href:<18} class="mobile-menu-item">
      <div class="mobile-menu-left"><span class="mobile-menu-num">{i:02d}</span><span class="mobile-menu-label">{e(s["title"])}</span></div>
      <span class="mobile-menu-arrow">&#8595;</span>
    </a>""")
    return "\n".join(items)


def hero_index(sections: list) -> str:
    labels = [
        label for s in sections for label in HERO_INDEX.get(s["id"], [s["title"]])
    ]
    return "\n".join(
        f'        <div class="hero-index-item"><span>{i:02d}</span> {e(label)}</div>'
        for i, label in enumerate(labels, 1)
    )


def generate(data: dict) -> str:
    m = data["meta"]
    sections = visible_sections(data)
    sections_html = "\n\n".join(
        SECTION_RENDERERS[s["id"]](data[s["id"]], f"{i:02d}", e(s["title"]))
        for i, s in enumerate(sections, 1)
    )

    html = f"""<!DOCTYPE html>
{source_note()}
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Portfolio &mdash; {e(m['name'])}</title>
{FONTS}
  <link rel="stylesheet" href="style.css">
</head>
<body>

{navigation(m, sections)}

  <!-- HERO -->
  <section id="hero">
    <div class="hero-left">
      {deck()}
      <div>
        <p class="hero-tag">Portfolio &mdash; {e(m['year'])}</p>
      </div>
      <div>
        <h1 class="hero-name">{e(m['name'])}</h1>
        <p class="hero-title">{e(m['title'])}</p>
      </div>
      <p class="scroll-indicator">Scroll to explore</p>
    </div>
    <div class="hero-right">
      <div class="hero-index">
{hero_index(sections)}
      </div>
      <p class="hero-bio">
        {m['bio']}
      </p>
      <div></div>
    </div>
  </section>

{sections_html}

{footer(m)}

  <script src="theme.js"></script>
  <script src="main.js" defer></script>
</body>
</html>"""

    return html


# ─────────────────────────────────────────────
# 404 page
# ─────────────────────────────────────────────


def page_links(projects: list) -> str:
    """The main page and every project page on this site, as root-relative links."""
    links = [("/", "Main page")]
    for proj in projects:
        url = proj.get("url", "")
        if url and url[0] != "#" and ":" not in url and not url.startswith("//"):
            links.append(("/" + url.lstrip("/"), proj["name"]))
    return "\n".join(
        f'        <a href="{e(url)}" class="hero-index-item"><span>{i:02d}</span> {e(name)}</a>'
        for i, (url, name) in enumerate(links, 1)
    )


def generate_404(data: dict) -> str:
    """
    404.html, which GitHub Pages shows for any address that doesn't exist. Every
    path in it starts with / because it can appear at any folder depth.
    """
    m = data["meta"]
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex" />
  <title>Page not found &mdash; {e(m['name'])}</title>
{FONTS}
  <link rel="stylesheet" href="/style.css">
</head>
<body class="not-found">

{navigation(m, visible_sections(data), "/")}

  <!-- 404 -->
  <main id="hero">
    <div class="hero-left">
      {deck(MISSING)}
      <p class="hero-tag">Page not found</p>
      <div>
        <h1 class="hero-name" aria-label="404">4<em>0</em>4</h1>
        <p class="hero-title">This page isn't in the deck</p>
      </div>
      <p class="missing-path" id="missingPath"></p>
    </div>
    <div class="hero-right">
      <div class="hero-index" role="navigation" aria-label="Pages on this site">
{page_links(data["projects"])}
      </div>
      <p class="hero-bio">
        It may have moved, or the link may be out of date. One of these pages might be what you were looking for.
      </p>
      <div></div>
    </div>
  </main>

{footer(m)}

  <script>
    document.getElementById('missingPath').textContent = location.pathname;
  </script>
  <script src="/theme.js"></script>
  <script src="/main.js" defer></script>
</body>
</html>"""


# ─────────────────────────────────────────────
# Entry point
# ─────────────────────────────────────────────


def main():
    args = sys.argv[1:]
    data_path = Path(args[0]) if len(args) >= 1 else Path("data.json")
    output_path = Path(args[1]) if len(args) >= 2 else Path("portfolio.html")

    if not data_path.exists():
        print(f"Error: data file '{data_path}' not found.")
        sys.exit(1)

    print(f"Reading data from  : {data_path}")
    with open(data_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    html = generate(data)

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"Portfolio written to: {output_path}")


if __name__ == "__main__":
    main()
