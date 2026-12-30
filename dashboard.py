#!/usr/bin/env python3
"""
dashboard.py — Local editor for the JSON files in data/

Usage:
    python dashboard.py                # start it and open the browser
    python dashboard.py --port 9000    # use another port (default 3007)
    python dashboard.py --no-browser   # don't open the browser

Edits stay in the browser until you press Save. Saving writes the JSON files and
regenerates the matching HTML pages (and 404.html, cv.tex) with the same generators that
build.py uses. "Go Live" rebuilds everything, then commits and pushes the files
you choose. The server only listens on this computer. Stop it with Ctrl+C.
"""

import argparse
import hashlib
import importlib
import json
import os
import re
import subprocess
import sys
import threading
import webbrowser
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

sys.dont_write_bytecode = True  # keep __pycache__ out of the repo

import build
import generate_html
import generate_latex
import generate_project

ROOT = build.ROOT
DATA = build.DATA
IMG = ROOT / "img"
UI = ROOT / "_dashboard"
TEMPLATE = "project_data"  # starting point for new pages, never published

PAGE_NAME = re.compile(r"project_[a-z0-9_]+")
IMAGE_PATH = re.compile(
    r"img/(?:[\w-]+/)*[\w-][\w.-]*\.(?:png|jpe?g|gif|webp|avif|svg)", re.IGNORECASE
)
MAX_BODY = 40 * 1024 * 1024

# Spelled out because Windows can map .js to text/plain in the registry
MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".pdf": "application/pdf",
    ".ico": "image/x-icon",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".svg": "image/svg+xml",
}

# Added to previews only: no scroll animations, and outlines for click-to-edit
PREVIEW_HEAD = """<style>
  html { scroll-behavior: auto !important; }
  .fade-in { opacity: 1 !important; transform: none !important; transition: none !important; }
  .dash-hover { outline: 2px dashed #3f63e0 !important; outline-offset: 3px; cursor: pointer; }
  .dash-active { outline: 2px solid #3f63e0 !important; outline-offset: 3px; }
</style>
</head>"""

lock = threading.Lock()
previews: dict[str, str] = {}  # site path -> HTML of the latest unsaved draft


class ApiError(Exception):
    def __init__(self, status: int, message: str, **extra):
        super().__init__(message)
        self.status = status
        self.payload = {"error": message, **extra}


# ─────────────────────────────────────────────
# Data files
# ─────────────────────────────────────────────


def json_path(name: str) -> Path:
    if name != "main" and not PAGE_NAME.fullmatch(name):
        raise ApiError(400, f"'{name}' is not a valid page file name")
    return DATA / f"{name}.json"


def html_path(name: str) -> str:
    return "index.html" if name == "main" else f"pages/{name}.html"


def page_names() -> list[str]:
    return ["main"] + sorted(p.stem for p in DATA.glob("project_*.json"))


def version(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()[:16]


def current_version(name: str) -> str | None:
    path = json_path(name)
    return version(path.read_bytes()) if path.exists() else None


def format_json(data, indent: int, compact_lists: bool, width: int = 80) -> str:
    """
    json.dumps with an indent, plus an option to keep a list of plain values on
    one line when it fits, which is how Prettier formats JSON.
    """

    def scalar(value) -> str:
        return json.dumps(value, ensure_ascii=False)

    def render(value, depth: int, used: int) -> str:
        if not isinstance(value, (dict, list)) or not value:
            return scalar(value)
        pad, end = " " * indent * (depth + 1), " " * indent * depth
        last = len(value) - 1
        if isinstance(value, list):
            if compact_lists and not any(isinstance(v, (dict, list)) for v in value):
                line = "[" + ", ".join(map(scalar, value)) + "]"
                if used + len(line) <= width:
                    return line
            rows = [
                pad + render(v, depth + 1, len(pad) + (i < last))
                for i, v in enumerate(value)
            ]
            return "[\n" + ",\n".join(rows) + f"\n{end}]"
        rows = []
        for i, (key, v) in enumerate(value.items()):
            head = f"{pad}{scalar(key)}: "
            rows.append(head + render(v, depth + 1, len(head) + (i < last)))
        return "{\n" + ",\n".join(rows) + f"\n{end}}}"

    return render(data, 0, 0)


def dump_json(data, old: bytes | None) -> bytes:
    """Serialise data in the style the file already uses, to keep diffs small."""
    if old is None:
        return (format_json(data, 4, False) + "\n").encode("utf-8")

    text = old.decode("utf-8")
    newline = "\r\n" if "\r\n" in text else "\n"
    text = text.replace("\r\n", "\n")
    body = text.rstrip("\n")
    try:
        old_data = json.loads(body)
        styles = [(4, False), (2, False), (2, True), (4, True)]
        style = next((s for s in styles if format_json(old_data, *s) == body), None)
    except json.JSONDecodeError:
        style = None
    if style is None:  # hand-formatted: go by its first indented line
        first = re.search(r"\n( +)\S", body)
        compact = bool(re.search(r": \[[^\n]+\]", body))
        style = (len(first.group(1)) if first else 4, compact)

    out = format_json(data, *style) + ("\n" if text.endswith("\n") else "")
    return out.replace("\n", newline).encode("utf-8")


def write_atomic(path: Path, content: bytes) -> None:
    temp = path.with_name(path.name + ".tmp")
    temp.write_bytes(content)
    os.replace(temp, path)


# ─────────────────────────────────────────────
# Rendering
# ─────────────────────────────────────────────

GENERATORS = (generate_html, generate_project, generate_latex)


def source_time(module) -> int:
    return Path(module.__file__).stat().st_mtime_ns


loaded = {module.__name__: source_time(module) for module in GENERATORS}


def render(name: str, data: dict) -> str:
    for module in GENERATORS:  # pick up edits to the generators without a restart
        if loaded[module.__name__] != source_time(module):
            importlib.reload(module)
            loaded[module.__name__] = source_time(module)
    try:
        if name == "main":
            # The CV and the 404 page must build from it too
            generate_latex.generate(data)
            generate_html.generate_404(data)
            return generate_html.generate(data)
        return generate_project.generate(data)
    except Exception as err:
        detail = f"missing {err}" if isinstance(err, KeyError) else str(err)
        raise ApiError(400, f"{name}.json can't be turned into a page: {detail}")


# ─────────────────────────────────────────────
# Site contents
# ─────────────────────────────────────────────


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title, self.links = "", []
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self._in_title = True
        elif tag == "a":
            href = dict(attrs).get("href")
            if href and href not in self.links:
                self.links.append(href)

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def site_files() -> list[str]:
    """Every file a link could point to, as a path from the site root."""
    found = []
    for folder, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d[0] not in "._" and Path(folder, d) != DATA]
        for file in files:
            if file[0] != "." and not file.endswith((".py", ".tex", ".tmp")):
                found.append(Path(folder, file).relative_to(ROOT).as_posix())
    return sorted(found)


def handmade_pages(files: list[str]) -> list[dict]:
    """HTML pages that aren't generated from JSON, with the links they contain."""
    generated = {"404.html"} | {html_path(name) for name in page_names()}
    pages = []
    for path in files:
        if path.endswith(".html") and path not in generated:
            parser = LinkParser()
            parser.feed((ROOT / path).read_text(encoding="utf-8", errors="replace"))
            pages.append(
                {
                    "path": path,
                    "title": parser.title.strip() or path,
                    "links": parser.links,
                }
            )
    return pages


def list_images() -> list[dict]:
    if not IMG.exists():
        return []
    return [
        {
            "path": path.relative_to(ROOT).as_posix(),
            "size": path.stat().st_size,
            "mtime": path.stat().st_mtime_ns // 1_000_000,
        }
        for path in sorted(IMG.rglob("*"))
        if IMAGE_PATH.fullmatch(path.relative_to(ROOT).as_posix())
    ]


def get_state() -> dict:
    files, broken = {}, []
    for name in page_names():
        content = json_path(name).read_bytes()
        try:
            files[name] = {"data": json.loads(content), "version": version(content)}
        except ValueError as err:
            broken.append({"file": f"data/{name}.json", "error": str(err)})
    paths = site_files()
    return {
        "files": files,
        "broken": broken,
        "template": TEMPLATE,
        "mainSections": generate_html.DEFAULT_SECTIONS,
        "siteFiles": paths,
        "otherPages": handmade_pages(paths),
        "images": list_images(),
    }


# ─────────────────────────────────────────────
# Actions
# ─────────────────────────────────────────────


def preview(body: dict) -> dict:
    name = body["name"]
    json_path(name)  # validates the name
    previews[html_path(name)] = render(name, body["data"])
    return {"ok": True}


def save(body: dict) -> dict:
    files, deletes = body.get("files", {}), body.get("deletes", {})

    if not body.get("force"):
        expected = {name: f["version"] for name, f in files.items()} | deletes
        conflicts = [n for n, v in expected.items() if current_version(n) != v]
        if conflicts:
            raise ApiError(409, "Files changed on disk", conflicts=conflicts)
    if "main" in deletes:
        raise ApiError(400, "The main page can't be deleted")

    # Render everything before writing anything, so a bad edit changes no files
    pages = {name: render(name, f["data"]) for name, f in files.items()}

    changed = []

    def write(path: Path, text: str) -> None:
        before = build.current(path)
        build.write_output(path, text)
        if path.read_bytes() != before:
            changed.append(path.relative_to(ROOT).as_posix())

    for name, file in files.items():
        path = json_path(name)
        write_atomic(path, dump_json(file["data"], build.current(path)))
        if name != TEMPLATE:
            write(ROOT / html_path(name), pages[name])
        if name == "main":
            write(ROOT / "404.html", generate_html.generate_404(file["data"]))
            write(ROOT / "cv.tex", generate_latex.generate(file["data"]))
    for name in deletes:
        json_path(name).unlink(missing_ok=True)
        (ROOT / html_path(name)).unlink(missing_ok=True)
        print(f"  deleted    data/{name}.json, {html_path(name)}")

    return {
        "versions": {name: current_version(name) for name in files},
        "changed": changed,
        "siteFiles": site_files(),
    }


def files_using(path: str) -> list[str]:
    sources = [f"data/{name}.json" for name in page_names()]
    sources += [page["path"] for page in handmade_pages(site_files())]
    name = path.removeprefix("img/")
    return [s for s in sources if name in (ROOT / s).read_text(encoding="utf-8")]


def upload_image(query: dict, content: bytes) -> dict:
    path = query.get("path", [""])[0]
    if not IMAGE_PATH.fullmatch(path):
        raise ApiError(400, "Images must be PNG, JPG, GIF, WebP, AVIF or SVG files")
    if not content:
        raise ApiError(400, "That file is empty")
    target = ROOT / path
    if query.get("replace") != ["1"]:
        stem, number = target.stem, 2
        while target.exists():
            target = target.with_name(f"{stem}-{number}{target.suffix}")
            number += 1
    target.parent.mkdir(parents=True, exist_ok=True)
    write_atomic(target, content)
    saved = target.relative_to(ROOT).as_posix()
    print(f"  uploaded   {saved}")
    return {"path": saved, "images": list_images(), "siteFiles": site_files()}


def delete_image(body: dict) -> dict:
    path = body["path"]
    if not IMAGE_PATH.fullmatch(path) or not (ROOT / path).is_file():
        raise ApiError(404, f"{path} doesn't exist")
    users = files_using(path)
    if users:
        raise ApiError(409, f"{path} is still used in {', '.join(users)}")
    (ROOT / path).unlink()
    print(f"  deleted    {path}")
    return {"images": list_images(), "siteFiles": site_files()}


def run_build(_body: dict) -> dict:
    result = subprocess.run(
        [sys.executable, str(ROOT / "build.py")],
        cwd=ROOT,
        env={**os.environ, "PYTHONUTF8": "1"},
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        encoding="utf-8",
        errors="replace",
        timeout=300,
    )
    return {"ok": result.returncode == 0, "output": result.stdout}


# ─────────────────────────────────────────────
# Go Live: commit and push
# ─────────────────────────────────────────────

# What the dashboard writes. Go Live preselects these; other files are opt-in.
SITE_FILES = (
    "data/",
    "img/",
    "pages/",
    "index.html",
    "404.html",
    "cv.tex",
    "cv.pdf",
)


def git(*args: str, stdin: str = "", timeout: int = 60) -> str:
    env = {
        **os.environ,
        "GIT_TERMINAL_PROMPT": "0",  # fail instead of waiting for a password here
        "GIT_LITERAL_PATHSPECS": "1",
        "LC_ALL": "C",
    }
    try:
        result = subprocess.run(
            ["git", *args],
            cwd=ROOT,
            env=env,
            input=stdin,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
    except FileNotFoundError:
        raise ApiError(500, "Git isn't installed, or isn't on the PATH")
    except subprocess.TimeoutExpired:
        raise ApiError(504, f"git {args[0]} took too long and was stopped")
    if result.returncode != 0:
        lines = (result.stderr or result.stdout).strip().splitlines()
        lines = [line for line in lines if not line.startswith(("warning:", "hint:"))]
        raise ApiError(502, f"git {args[0]} failed: " + " ".join(lines[-3:]))
    return result.stdout


def live_branch() -> str:
    """The branch the site is published from, which has to be checked out."""
    live = git("rev-parse", "--abbrev-ref", "origin/HEAD").strip()
    live = live.removeprefix("origin/")
    current = git("branch", "--show-current").strip()
    if current != live:
        raise ApiError(
            409,
            f"The live site is published from {live}, but you're on "
            f"{current or 'no branch'}. Switch to {live} first.",
        )
    return live


def git_changes() -> list[dict]:
    entries = git(
        "status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"
    ).split("\0")
    changes = []
    for entry in filter(None, entries):
        code, path = entry[:2], entry[3:]
        state = "new" if code in ("??", "A ") else "deleted" if "D" in code else ""
        site = path.startswith(SITE_FILES)
        changes.append({"path": path, "state": state, "site": site})
    return changes


def live_check(_body: dict) -> dict:
    """Bring every generated file up to date, then report what would be published."""
    branch = live_branch()
    git("fetch", "--quiet", "origin", branch)
    behind = int(git("rev-list", "--count", f"HEAD..origin/{branch}"))
    if behind:
        raise ApiError(
            409,
            f"GitHub has {behind} commit{'s' * (behind > 1)} that this computer "
            "doesn't. Run git pull, then try again.",
        )
    built = run_build({})
    domain = ROOT / "CNAME"
    return {
        "build": built,
        "changes": git_changes(),
        "unpushed": git("log", "--format=%s", f"origin/{branch}..HEAD").splitlines(),
        "site": domain.read_text(encoding="utf-8").strip() if domain.exists() else "",
    }


def go_live(body: dict) -> dict:
    branch = live_branch()
    paths, message = body["paths"], body["message"].strip()
    if set(paths) - {change["path"] for change in git_changes()}:
        raise ApiError(409, "The files changed in the meantime. Press Go Live again.")
    if paths:
        if not message:
            raise ApiError(400, "Describe the change first")
        # Naming the files keeps anything else, staged or not, out of the commit
        listed = ("--pathspec-from-file=-", "--pathspec-file-nul")
        git("add", "--all", *listed, stdin="\0".join(paths))
        git("commit", "--quiet", "-m", message, *listed, stdin="\0".join(paths))
        print(f"  committed  {len(paths)} files: {message}")
    try:
        git("push", "--quiet", "origin", f"HEAD:{branch}", timeout=180)
    except ApiError as err:
        saved = "Your changes are committed on this computer, but " if paths else ""
        raise ApiError(502, f"{saved}they aren't live yet. {err}" if saved else str(err))
    print(f"  pushed     {branch}")
    return {"commit": git("rev-parse", "--short", "HEAD").strip()}


ACTIONS = {
    "/api/live/check": live_check,
    "/api/live": go_live,
    "/api/preview": preview,
    "/api/save": save,
    "/api/image/delete": delete_image,
    "/api/build": run_build,
}


# ─────────────────────────────────────────────
# HTTP
# ─────────────────────────────────────────────


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def reply(self, status: int, content: bytes, mime: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def reply_json(self, status: int, payload: dict) -> None:
        content = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.reply(status, content, MIME[".json"])

    def reply_file(self, base: Path, relative: str) -> None:
        path = (base / relative).resolve()
        inside = path.is_relative_to(base)
        if not inside or any(p[0] == "." for p in path.relative_to(base).parts):
            raise ApiError(404, "Not found")
        if not path.is_file():
            raise ApiError(404, f"{relative} doesn't exist")
        mime = MIME.get(path.suffix.lower(), "application/octet-stream")
        self.reply(200, path.read_bytes(), mime)

    def check_host(self) -> None:
        """Refuse other websites that try to reach this server via the browser."""
        port = self.server.server_address[1]
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if self.headers.get("Host") not in hosts:
            raise ApiError(403, "Unknown host")
        origin = self.headers.get("Origin")
        if origin and origin.removeprefix("http://") not in hosts:
            raise ApiError(403, "Unknown origin")

    def do_GET(self):
        self.handle_safely(self.get)

    def do_POST(self):
        self.handle_safely(self.post)

    def handle_safely(self, action) -> None:
        try:
            self.check_host()
            action()
        except ApiError as err:
            self.close_connection = True  # the body may not have been read
            self.reply_json(err.status, err.payload)
        except ConnectionError:
            pass  # the browser navigated away
        except Exception as err:
            self.close_connection = True
            print(f"Error on {self.path}: {type(err).__name__}: {err}")
            self.reply_json(500, {"error": f"{type(err).__name__}: {err}"})

    def get(self) -> None:
        path = unquote(urlsplit(self.path).path)
        if path in ("/", "/dashboard"):
            self.send_response(302)
            self.send_header("Location", "/dashboard/")
            self.send_header("Content-Length", "0")
            self.end_headers()
        elif path.startswith("/dashboard/"):
            self.reply_file(UI, path.removeprefix("/dashboard/") or "index.html")
        elif path == "/api/state":
            with lock:
                state = get_state()
            self.reply_json(200, state)
        elif path == "/api/versions":
            with lock:
                versions = {name: current_version(name) for name in page_names()}
            self.reply_json(200, versions)
        elif path.startswith("/preview/"):
            self.get_preview(path.removeprefix("/preview/") or "index.html")
        else:
            self.get_site_file(path.lstrip("/"))

    def get_site_file(self, path: str) -> None:
        try:
            self.reply_file(ROOT, path)
        except ApiError:  # show the 404 page, as GitHub Pages does
            page = ROOT / "404.html"
            if not page.exists():
                raise
            self.reply(404, page.read_bytes(), MIME[".html"])

    def get_preview(self, path: str) -> None:
        if path not in previews:
            self.reply_file(ROOT, path)
            return
        html = previews[path].replace("</head>", PREVIEW_HEAD, 1)
        self.reply(200, html.encode("utf-8"), MIME[".html"])

    def post(self) -> None:
        # Browsers won't let another site send this header without permission
        if self.headers.get("X-Dashboard") != "1":
            raise ApiError(403, "Missing X-Dashboard header")
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            raise ApiError(413, "That file is too large (the limit is 40 MB)")
        content = self.rfile.read(length)

        url = urlsplit(self.path)
        with lock:
            if url.path == "/api/image":
                result = upload_image(parse_qs(url.query), content)
            elif url.path in ACTIONS:
                result = ACTIONS[url.path](json.loads(content or b"{}"))
            else:
                raise ApiError(404, "Not found")
        self.reply_json(200, result)

    def log_message(self, *args) -> None:
        pass  # saves and errors are printed instead


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows this option would let two dashboards share one port
    allow_reuse_address = os.name != "nt"


def main() -> None:
    parser = argparse.ArgumentParser(description="Edit the site in your browser")
    parser.add_argument("--port", type=int, default=3007)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    sys.stdout.reconfigure(errors="replace")  # a log line must never fail a save
    url = f"http://127.0.0.1:{args.port}/"
    try:
        server = Server(("127.0.0.1", args.port), Handler)
    except OSError:
        sys.exit(
            f"Port {args.port} is in use. The dashboard may already be running at\n"
            f"{url}, or you can pick another port with --port."
        )

    print(f"Dashboard running at {url}  (Ctrl+C to stop)", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()
