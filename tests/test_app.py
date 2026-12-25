"""The small web server must give the video piece by piece, and never give out anything outside the web folder."""
import json
import sys
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
import app


@pytest.fixture()
def address(tmp_path, monkeypatch):
    (tmp_path / "web").mkdir()
    (tmp_path / "web" / "index.html").write_text("hello")
    (tmp_path / "web" / "clip.mp4").write_bytes(bytes(range(200)))
    (tmp_path / "secret.txt").write_text("nobody may see this")
    monkeypatch.setattr(app, "WEB", tmp_path / "web")
    server = ThreadingHTTPServer(("127.0.0.1", 0), app.Page)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()
    server.server_close()


def ask(address, path, piece=None):
    question = urllib.request.Request(address + path, headers={"Range": piece} if piece else {})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(question, timeout=5) as answer:
        return answer.status, answer.read()


def test_the_page_opens(address):
    assert ask(address, "/") == (200, b"hello")


@pytest.mark.parametrize("piece, content", [("bytes=10-19", bytes(range(10, 20))), ("bytes=190-", bytes(range(190, 200))), ("bytes=-5", bytes(range(195, 200)))])
def test_the_video_comes_in_pieces(address, piece, content):
    assert ask(address, "/clip.mp4", piece) == (206, content)


@pytest.mark.parametrize("path", ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/nothing.html"])
def test_nothing_else_is_given_out(address, path):
    with pytest.raises(urllib.error.HTTPError) as answer:
        ask(address, path)
    assert answer.value.code == 404


def test_the_browser_may_use_all_cores(address):
    """Without these two lines, the AI in the browser would run on one core only, and that is slow."""
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(address + "/", timeout=5) as answer:
        assert answer.headers["Cross-Origin-Opener-Policy"] == "same-origin"
        assert answer.headers["Cross-Origin-Embedder-Policy"] == "require-corp"


def test_the_page_knows_which_ai_a_browser_can_run(tmp_path, monkeypatch):
    for folder in ("exam/results", "web/drives/india", "web/ai/nazar-1", "web/ai/half-done"):
        (tmp_path / folder).mkdir(parents=True)
    (tmp_path / "web" / "ai" / "nazar-1" / "about.json").write_text('{"name": "nazar-1"}')
    monkeypatch.setattr(app, "ROOT", tmp_path)
    monkeypatch.setattr(app, "WEB", tmp_path / "web")
    app.collect_results()
    assert json.loads((tmp_path / "web" / "facts.json").read_text())["brains"] == [{"name": "nazar-1", "here": False}]
    (tmp_path / "web" / "ai" / "nazar-1" / "graphics.onnx").write_bytes(b"the AI")
    app.collect_results()
    assert json.loads((tmp_path / "web" / "facts.json").read_text())["brains"] == [{"name": "nazar-1", "here": True}]
