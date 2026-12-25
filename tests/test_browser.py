"""The website has its own copy of the drive program, because a visitor's video must stay in their browser.
Two copies can drift apart. So here both get the same road, and they have to give the same answer.
This test needs Node.js. Without it, it is skipped.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))
import drive

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="Node.js is not installed")
LENS = 640 / np.tan(np.radians(60) / 2)


def road(frames=120, cars=True, seed=4):
    """A made-up road: a car in front, an auto beside it, and a bike that cuts in. The AI is a bit shaky and sometimes blind."""
    luck = np.random.default_rng(seed)
    found, shake = [], np.cumsum(luck.normal(0, 0.8, (frames, 2)), axis=0)
    for frame in range(frames):
        vehicles = [("auto", 14 - frame * 0.03, 3.2), ("bike", 17 - frame * 0.11, max(0.6, 3 - frame * 0.03))]
        vehicles += [("car", 9 + np.sin(frame / 20), -0.4)] if cars else []
        things = []
        for name, far, side in vehicles:
            if luck.random() < 0.12:
                continue                                       # this time the AI doesn't see it
            wide, tall, _ = drive.SIZES[name]
            bottom, middle = 330 + shake[frame, 1] + LENS * 1.3 / far, 640 + shake[frame, 0] + LENS * side / far
            box = np.array([middle - LENS * wide / far / 2, bottom - LENS * tall / far, middle + LENS * wide / far / 2, bottom]) + luck.normal(0, 1.2, 4)
            things.append((name, float(luck.uniform(0.35, 0.95)), [float(side) for side in box]))
        if frame % 4:
            things.append(("car", 0.55, [2.0, 200.0, 280.0, 718.0]))       # the back of our own seat. Both must leave it out
        found.append(things)
    return found, shake


def in_node(program, data):
    code = f"import * as d from {json.dumps((ROOT / 'web' / 'drive.js').as_uri())}; import fs from 'fs'; const x = JSON.parse(fs.readFileSync(0)); console.log(JSON.stringify({program}))"
    answer = subprocess.run([NODE, "--input-type=module", "-e", code], input=json.dumps(data), capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert answer.returncode == 0, answer.stderr
    return json.loads(answer.stdout)


@pytest.mark.parametrize("cars", [True, False])
def test_both_programs_see_the_same_road(cars):
    found, shake = road(cars=cars)
    settings = {"view": 60, "height": 1.3}
    python = drive.make_drive(found, shake, 1280, 720, 24, settings)
    data = {"found": [[{"name": name, "sure": sure, "box": box} for name, sure, box in things] for things in found], "shake": shake.tolist(), "settings": settings}
    browser = in_node("d.makeDrive(x.found, x.shake, 1280, 720, 24, x.settings)", data)
    assert len(python["things"]) == (3 if cars else 2)
    assert python["warnings"] or not cars
    assert browser["warnings"] == python["warnings"]
    assert np.abs(np.array(browser["horizon"]) - python["horizon"]).max() <= 1
    for one, two in zip(browser["things"], python["things"], strict=True):
        for key in ("id", "name", "first", "seen", "agree"):
            assert one[key] == two[key]
        for key, most in (("boxes", 1), ("sure", 1), ("far", 0.11), ("side", 0.011), ("turn", 1)):      # they may round differently
            assert np.abs(np.array(one[key], float) - np.array(two[key], float)).max() <= most, key


@pytest.mark.parametrize("every", [2, 3, 4])
def test_fewer_pictures_give_almost_the_same_road(every):
    """A visitor's computer may be slow. Then the AI looks at every 2nd, 3rd or 4th picture, and we draw a curve between them."""
    found, shake = road(frames=121)
    found, shake = [found[i] for i in range(0, 121, every)], shake[::every]
    data = {"found": [[{"name": name, "sure": sure, "box": box} for name, sure, box in things] for things in found], "shake": shake.tolist()}
    browser = in_node(f"d.stretch(d.makeDrive(x.found, x.shake, 1280, 720, 24 / {every}, {{ view: 60, height: 1.3 }}), {every})", data)
    assert browser["frames"] == 121 and browser["rate"] == 24
    assert sorted(thing["name"] for thing in browser["things"]) == ["auto", "bike", "car"]
    for thing in browser["things"]:
        assert len(thing["far"]) == len(thing["boxes"]) == len(thing["seen"]) == len(thing["side"])
        frames = thing["first"] + np.arange(len(thing["far"]))
        real = {"auto": 14 - frames * 0.03, "bike": 17 - frames * 0.11, "car": 9 + np.sin(frames / 20)}[thing["name"]]
        assert np.median(np.abs(np.array(thing["far"]) - real)) < 0.8


def test_the_closest_moments_are_found():
    found, shake = road()
    data = {"found": [[{"name": name, "sure": sure, "box": box} for name, sure, box in things] for things in found], "shake": shake.tolist()}
    calls = in_node("d.closeCalls(d.makeDrive(x.found, x.shake, 1280, 720, 24, { view: 60, height: 1.3 }))", data)
    assert calls[0]["name"] == "bike" and calls[0]["cut"]                 # whoever cuts in comes first
    assert [call["metres"] for call in calls[1:]] == sorted(call["metres"] for call in calls[1:])
