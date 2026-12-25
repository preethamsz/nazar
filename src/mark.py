"""Part 2, second half: the marking page.

It opens a page in your browser. The page shows you the AI's guesses one by one, and you say
what each one really is. A guess counts only after you have checked it. Then you add what the AI missed.
Everything stays on this computer: the page is only open to you, and nothing is uploaded.

Run it:   python src/mark.py
"""
import json
import os
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from look import ROOT
from names import NAMES, TOO_FAR, overlap

EXAM = ROOT / "exam"
FRAMES = EXAM / "frames"
GUESSES = EXAM / "guesses.json"
MARKS = EXAM / "marks.json"
ADDRESS = ("127.0.0.1", 8001)       # 127.0.0.1 means: only this computer
saving = threading.Lock()


def read(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def tidy(boxes):
    """Remove double boxes, so you don't answer the same question twice. Boxes you checked always stay."""
    first = [box for box in boxes if box["checked"]] + [box for box in boxes if not box["checked"] and box["by"] == "you"]
    kept = list(first)
    for box in boxes:
        if box not in first and all(overlap(box["box"], other["box"]) < 0.5 for other in kept):
            kept.append(box)
    return kept


def everything():
    """All frames with your marks. A frame you haven't touched starts with the AI's guesses."""
    marks, guesses = read(MARKS), read(GUESSES)
    frames = []
    for path in sorted(FRAMES.glob("*.jpg")):
        start = tidy([{**guess, "by": "ai", "checked": False} for guess in guesses.get(path.name, [])])
        mine = marks.get(path.name)
        if mine is None or all(box["by"] == "ai" and "checked" not in box for box in mine["boxes"]):
            mine = {"boxes": start, "done": False}      # nothing was checked by hand here yet
        boxes = tidy([{**box, "checked": box.get("checked", False)} for box in mine["boxes"]])
        done = mine["done"] and all(box["checked"] for box in boxes)
        frames.append({"frame": path.name, "boxes": boxes, "done": done, "guesses": start})
    return {"frames": frames, "names": NAMES, "too_far": TOO_FAR}


def save(sent):
    """Keep the marks of one frame. The old file is replaced only when the new one is complete."""
    if not (FRAMES / os.path.basename(sent["frame"])).exists():
        raise ValueError("There is no such frame.")
    boxes = [{"name": box["name"], "box": [round(float(side)) for side in box["box"]], "by": box["by"],
              "checked": bool(box["checked"])} for box in sent["boxes"] if box["name"] in NAMES + ["skip"]]
    done = bool(sent["done"]) and all(box["checked"] for box in boxes)
    with saving:
        marks = read(MARKS)
        marks[os.path.basename(sent["frame"])] = {"done": done, "boxes": boxes}
        new = MARKS.with_suffix(".new")
        new.write_text(json.dumps(marks, indent=1), encoding="utf-8")
        os.replace(new, MARKS)


class Page(BaseHTTPRequestHandler):
    def answer(self, status, kind, body):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            self.answer(200, "text/html; charset=utf-8", (ROOT / "web" / "mark.html").read_bytes())
        elif self.path == "/frames":
            self.answer(200, "application/json", json.dumps(everything()).encode())
        elif self.path.startswith("/frame/") and (FRAMES / os.path.basename(self.path)).exists():
            self.answer(200, "image/jpeg", (FRAMES / os.path.basename(self.path)).read_bytes())
        else:
            self.answer(404, "text/plain", b"Not here")

    def do_POST(self):
        # Other websites can't send this kind of request, so only our own page can save marks.
        if self.path != "/save" or self.headers.get("Content-Type") != "application/json":
            return self.answer(404, "text/plain", b"Not here")
        try:
            save(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.answer(200, "application/json", b"{}")
        except (ValueError, KeyError, TypeError) as problem:
            self.answer(400, "text/plain", str(problem).encode())

    def log_message(self, *_):
        pass                          # don't fill the terminal with every request


def main():
    if not list(FRAMES.glob("*.jpg")):
        raise SystemExit("There are no frames yet. Run this first: python src\\pick.py")
    try:
        server = ThreadingHTTPServer(ADDRESS, Page)
    except OSError:
        raise SystemExit("The marking page seems to be open already, in another terminal.")
    link = f"http://{ADDRESS[0]}:{ADDRESS[1]}"
    print(f"The marking page is open: {link}\nEverything is saved as you work. When you're finished, press Ctrl+C here.")
    threading.Timer(0.5, webbrowser.open, [link]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        done = sum(frame["done"] for frame in everything()["frames"])
        print(f"\nClosed. {done} of {len(everything()['frames'])} frames are done.")
        if done == len(everything()["frames"]):
            print("Next: python src\\exam.py")


if __name__ == "__main__":
    main()
