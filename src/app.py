"""Part 8: show it. This opens the Nazar website on your computer.

Everything stays here: the page is only open to you, and nothing is uploaded.

Run it:   python src/app.py
"""
import json
import mimetypes
import re
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

from look import ROOT

WEB = ROOT / "web"
ADDRESS = ("127.0.0.1", 8000)       # 127.0.0.1 means: only this computer
KINDS = {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".onnx": "application/octet-stream", ".mp4": "video/mp4", ".woff2": "font/woff2", ".json": "application/json", ".html": "text/html"}


def collect_results():
    """The website shows real numbers only. Here it gets the exam results, and the list of drives it can play."""
    results = {}
    for file in sorted((ROOT / "exam" / "results").glob("*.json")):
        results[file.stem] = json.loads(file.read_text(encoding="utf-8"))
    drives = {folder.name: sorted((file.stem for file in folder.glob("*.json")), key=lambda ai: (ai != "normal", ai))
              for folder in sorted((WEB / "drives").iterdir()) if folder.is_dir()}
    brains = [json.loads(file.read_text(encoding="utf-8")) | {"here": (file.parent / "graphics.onnx").exists()}
              for file in sorted((WEB / "ai").glob("*/about.json"))]               # the AIs a browser can run, and if their big files are on this computer
    road = ROOT / "exam" / "road.json"                              # the big exam: one hour of traffic in Hyderabad
    big = json.loads(road.read_text(encoding="utf-8")) if road.exists() else None
    (WEB / "facts.json").write_text(json.dumps({"exam": results, "road": big, "drives": drives, "brains": brains}, indent=1), encoding="utf-8")
    return results, drives


class Page(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        self.answer(with_content=True)

    def do_HEAD(self):
        self.answer(with_content=False)

    def answer(self, with_content):
        path = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
        file = (WEB / path).resolve()
        if WEB.resolve() not in file.parents or not file.is_file():      # never give out anything outside the web folder
            self.send_error(404, "There is no such page")
            return
        size = file.stat().st_size
        start, end, status = 0, size - 1, 200
        part = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))       # a video asks for one piece after the other
        if part and size and (part[1] or part[2]):
            start = int(part[1]) if part[1] else max(0, size - int(part[2]))
            end = min(int(part[2]), size - 1) if part[1] and part[2] else size - 1
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        self.send_response(status)
        self.send_header("Content-Type", KINDS.get(file.suffix) or mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")          # with these two, the browser lets the AI
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")       # use more than one core of the processor
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if with_content:
            with open(file, "rb") as content:
                content.seek(start)
                left = end - start + 1
                while left > 0 and (piece := content.read(min(left, 262144))):
                    try:
                        self.wfile.write(piece)
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                        return                     # the browser has seen enough of the video
                    left -= len(piece)

    def log_message(self, *_):
        pass                                       # keep the terminal quiet


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, address):
        if not isinstance(sys.exception(), ConnectionError):       # a closed browser tab is not a mistake
            super().handle_error(request, address)


def main():
    results, drives = collect_results()
    if not drives:
        raise SystemExit("There is no drive to show yet. Run this first: python src\\drive.py")
    try:
        server = Server(ADDRESS, Page)
    except OSError:
        raise SystemExit(f"Something else already uses port {ADDRESS[1]}. Is Nazar open in another terminal?")
    address = f"http://{ADDRESS[0]}:{ADDRESS[1]}"
    print(f"Nazar is open at {address}")
    print("Drives: " + ", ".join(f"{name} ({', '.join(ais)})" for name, ais in drives.items()))
    print("To close it, press Ctrl+C here")
    threading.Timer(0.6, webbrowser.open, [address]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nClosed")


if __name__ == "__main__":
    main()
