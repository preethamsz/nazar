"""Parts 4 to 7, first version: turn a road video into a drive.

The AI only knows single pictures. Here the pictures become a story:
    follow     the same bike keeps the same number from one frame to the next
    measure    how far away it is, in metres
    map        where it stands on the road, seen from above
    warn       a vehicle that moves in front of us and leaves only a few seconds

Run it:                  python src/drive.py
With your own video:     python src/drive.py videos/my_road.mp4
With the AI we taught:   python src/drive.py --ai nazar-1
It saves web/drives/<video>/<ai>.json, and the website plays it: python src/app.py
"""
import argparse
import json
import math
import time
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

from look import ROOT, frames_of, look, wake_up
from names import TOO_FAR, in_our_names, one_box_each, overlap

NOTICE = 0.25           # a weaker guess than this is ignored
START = 0.5             # to start following something, the AI has to be this sure at least once
LOST_AFTER = 1.2        # seconds without seeing it, before we stop following
SHORTEST = 0.4          # seconds: anything shorter is a flicker and not a vehicle
BELIEVE = 0.25          # how sure the AI must be on average, over the whole time. A frame where it sees nothing counts as 0
BIG = 0.6               # taller than this part of the picture: then it must be right in front of us ...
BELIEVE_BIG = 0.5       # ... and the AI has to be really sure. Our own seats and arms sometimes look like a big dark car
FAR = 30                # metres: beyond this we only say "far"

# Typical sizes in metres: how wide, how tall, how long. A bike is measured together with its rider.
SIZES = {"auto": (1.3, 1.75, 2.7), "bike": (0.75, 1.65, 2.0), "car": (1.7, 1.5, 3.9), "bus": (2.4, 3.0, 9.0),
         "truck": (2.4, 2.9, 7.0), "cycle": (0.6, 1.65, 1.8), "person": (0.5, 1.62, 0.4), "animal": (0.7, 1.4, 2.0)}


# ---------------------------------------------------------------- look
def look_at_all(video, ai, use_names):
    """Ask the AI about every frame, and also measure how much the camera shakes."""
    found, shake, before, seconds = [], [], None, []
    total = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    for number, frame in enumerate(frames_of(video), start=1):
        start = time.perf_counter()
        things = look(ai, frame, at_least=NOTICE)
        seconds.append(time.perf_counter() - start)
        found.append(use_names(things))
        small = cv2.cvtColor(cv2.resize(frame, (640, round(640 * frame.shape[0] / frame.shape[1])),
                                        interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        shake.append(moved(before, small) if before is not None else (0.0, 0.0))
        before = small
        print(f"\rFrame {number} of {total}", end="", flush=True)
    print()
    return found, np.cumsum(shake, axis=0) * frame.shape[1] / 640, frame.shape[1], frame.shape[0], 1 / np.median(seconds)


def moved(before, now):
    """How many pixels did the far background move? Houses and trees far away only move when the camera turns."""
    height = before.shape[0]
    where = np.zeros_like(before)
    where[int(height * 0.18):int(height * 0.5)] = 255       # far things are in the upper half of the picture
    where[before < 45] = 0                                  # dark parts belong to the inside of our car
    corners = cv2.goodFeaturesToTrack(before, 220, 0.01, 7, mask=where)
    if corners is None:
        return 0.0, 0.0
    after, seen, _ = cv2.calcOpticalFlowPyrLK(before, now, corners, None, winSize=(21, 21), maxLevel=3)
    steps = (after - corners)[seen[:, 0] == 1][:, 0]
    if len(steps) < 8:
        return 0.0, 0.0
    groups = [np.abs(steps - step).max(axis=1) < 0.6 for step in steps[::2]]     # the biggest group that moves together
    return tuple(steps[max(groups, key=np.sum)].mean(axis=0))


# ---------------------------------------------------------------- follow
def follow(found, rate, height):
    """Connect the boxes of all frames. The same vehicle keeps one number, even if the AI misses it for a moment."""
    alive, finished = [], []
    for number, things in enumerate(found):
        for one in alive:                                   # where should it be now, if it keeps moving like this?
            one["guess"] = one["box"] + np.tile(one["speed"], 2) * min(4, number - one["last"])
        clear = [thing for thing in things if thing[1] >= START]
        weak = [thing for thing in things if thing[1] < START]
        waiting = list(alive)
        for group, enough in ((clear, 0.25), (weak, 0.3)):  # clear boxes choose first, weak ones only help to keep a number
            pairs = sorted(((overlap(one["guess"], thing[2]), i, j) for i, one in enumerate(waiting)
                            for j, thing in enumerate(group)), reverse=True)
            used_one, used_thing = set(), set()
            for agreement, i, j in pairs:
                if agreement < enough or i in used_one or j in used_thing:
                    continue
                used_one.add(i)
                used_thing.add(j)
                one, (name, sure, box) = waiting[i], group[j]
                box = np.array(box, dtype=float)
                step = ((box[:2] + box[2:]) - (one["box"][:2] + one["box"][2:])) / 2 / (number - one["last"])     # how its middle moved
                one["speed"] = 0.8 * one["speed"] + 0.2 * step
                one["box"], one["last"] = box, number
                one["seen"][number] = (name, sure, box)
            waiting = [one for i, one in enumerate(waiting) if i not in used_one]
            if group is clear:
                new = [thing for j, thing in enumerate(group) if j not in used_thing]
        for name, sure, box in new:
            if all(overlap(box, one["box"]) < 0.5 for one in alive if one["last"] == number):
                box = np.array(box, dtype=float)
                alive.append({"box": box, "speed": np.zeros(2), "last": number, "seen": {number: (name, sure, box)}})
        finished += [one for one in alive if number - one["last"] > LOST_AFTER * rate]
        alive = [one for one in alive if number - one["last"] <= LOST_AFTER * rate]
    return [one["seen"] for one in finished + alive if len(one["seen"]) >= SHORTEST * rate and believe(one["seen"], height)]


def trust(seen):
    """A white wall looks like a truck now and then, but never for long. A real truck is there in almost every frame."""
    return sum(sure for _, sure, _ in seen.values()) / (max(seen) - min(seen) + 1)


def believe(seen, height):
    """Is it really there? Something big has to be clearer than something small."""
    big = {number: thing for number, thing in seen.items() if thing[2][3] - thing[2][1] > BIG * height}
    return trust(seen) >= BELIEVE and (not big or trust(big) >= BELIEVE_BIG)


def one_for_each(things):
    """The normal AI sometimes draws a small box inside a big one, with the same name. Keep the surer one."""
    kept = []
    for name, sure, box in sorted(things, key=lambda thing: -thing[1]):
        area = (box[2] - box[0]) * (box[3] - box[1])
        for other, _, big in kept:
            shared = max(0, min(box[2], big[2]) - max(box[0], big[0])) * max(0, min(box[3], big[3]) - max(box[1], big[1]))
            if other == name and shared > 0.7 * min(area, (big[2] - big[0]) * (big[3] - big[1])):
                break
        else:
            kept.append((name, sure, box))
    return kept


def smooth(values, width):
    """Take the shaking out of a row of numbers. Every number becomes the average of its neighbours."""
    values = np.asarray(values, dtype=float)
    reach = max(1, int(width * 3))
    weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / width) ** 2)
    return np.convolve(np.pad(values, reach, mode="edge"), weights / weights.sum(), mode="valid")


# ---------------------------------------------------------------- measure
def find_horizon(found, shake, height_up):
    """In which row of the picture is the horizon, in every frame?

    Cars are all about 1.7 m wide. From how wide a car looks and where its wheels are, we can work out the horizon.
    The far background tells us the same in a second way, so together they are steady.
    If we hardly see a car from behind, we take all vehicles and how tall they look. That is less exact, so we smooth it more.
    """
    def by_width(name, sure, box):
        wide, tall = box[2] - box[0], box[3] - box[1]
        if name == "car" and sure >= 0.6 and wide > 90 and 0.95 < wide / tall < 1.4:
            return box[3] - height_up / SIZES["car"][0] * wide, wide

    def by_height(name, sure, box):
        tall = box[3] - box[1]
        if name in ("auto", "bike", "car", "bus", "truck") and sure >= 0.5 and tall > 40:
            return box[3] - height_up / SIZES[name][1] * tall, tall

    for way, steady in ((by_width, 24), (by_height, 72)):
        level = np.full(len(found), np.nan)
        for number, things in enumerate(found):
            rows = sorted(row for thing in things if (row := way(*thing)))
            if rows:
                weight = np.cumsum([row[1] for row in rows])
                level[number] = rows[int(np.searchsorted(weight, weight[-1] / 2))][0]      # bigger ones count more
        known = np.flatnonzero(~np.isnan(level))
        if len(known) >= max(1, len(found) / 10):
            slow = np.interp(np.arange(len(found)), known, (level - shake[:, 1])[known])
            return shake[:, 1] + smooth(slow, steady)
    return None


def measure(seen, everyone, horizon, ahead, lens, height_up, width, rate):
    """Give one followed vehicle its name and its place on the road in every frame."""
    votes = Counter()
    for name, sure, _ in seen.values():
        votes[name] += sure
    name = votes.most_common(1)[0][0]
    wide, tall, long = SIZES[name]
    first, last = min(seen), max(seen)
    frames = np.arange(first, last + 1)
    known = np.array(sorted(seen))
    boxes = np.stack([smooth(np.interp(frames, known, [seen[k][2][side] for k in known]), 1.6) for side in range(4)], axis=1)
    sure = np.interp(frames, known, [seen[k][1] for k in known])

    far, agree, free = [], [], []
    for frame, box in zip(frames, boxes):
        by_size = lens * tall / max(4.0, box[3] - box[1])
        drop = box[3] - horizon[frame]
        by_wheels = lens * height_up / drop if drop > 5 else 200.0
        # If someone stands in front of its wheels, or the picture cuts it off, only one of the two ways works.
        covered = any(other is not seen and frame in other and other[frame][2][3] > box[3] + 4
                      and min(box[2], other[frame][2][2]) - max(box[0], other[frame][2][0]) > 0.3 * (box[2] - box[0])
                      and other[frame][2][1] < box[3] for other in everyone)
        cut = box[0] < 6 or box[2] > width - 6
        if covered:
            distance = by_size if by_size < by_wheels else math.sqrt(by_size * by_wheels)
        elif cut:
            distance = by_wheels
        else:
            distance = by_wheels ** 0.7 * by_size ** 0.3
        far.append(math.log(min(distance, 150.0)))
        agree.append(abs(math.log(by_size / by_wheels)) < 0.4)
        free.append(not covered and not cut)
    far = np.exp(smooth(middle(far, 7), rate * 0.22))
    middle_of_box = (boxes[:, 0] + boxes[:, 2]) / 2
    side = smooth((middle_of_box - ahead[frames]) * far / lens, rate * 0.18)

    # A car from behind is narrow, from the side it is long. That tells us how much it is turned.
    looks = (boxes[:, 2] - boxes[:, 0]) / np.maximum(1, boxes[:, 3] - boxes[:, 1]) * tall
    turn = np.degrees(np.arcsin(np.clip((looks - wide * 1.12) / math.hypot(wide, long), 0, 1))) if name in ("car", "auto") else 0 * looks
    turn = smooth(middle(turn, 9), rate * 0.3)
    return {"name": name, "first": int(first), "boxes": boxes, "sure": sure, "far": far, "side": side, "turn": turn,
            "agree": np.array(agree), "free": np.array(free), "seen": np.isin(frames, known)}


def middle(values, count):
    """Replace every number by the middle one of its neighbours. One wild number then does no harm."""
    values = np.asarray(values, dtype=float)
    half = count // 2
    around = np.lib.stride_tricks.sliding_window_view(np.pad(values, half, mode="edge"), count)
    return np.median(around, axis=1)


# Where to look for the colour, as parts of the box: left, top, right, bottom. For a bike we take the rider's shirt.
PAINT = {"car": (0.2, 0.5, 0.8, 0.72), "bus": (0.1, 0.47, 0.9, 0.63), "truck": (0.2, 0.35, 0.8, 0.65), "auto": (0.2, 0.5, 0.8, 0.75),
         "bike": (0.32, 0.22, 0.68, 0.42), "cycle": (0.32, 0.22, 0.68, 0.42), "person": (0.3, 0.25, 0.7, 0.5)}


def add_colours(video, things):
    """Give every vehicle on the 3D road the same paint as the real one: look at it when it is biggest."""
    wanted = {}
    for thing in things:
        sizes = [(box[2] - box[0]) * (box[3] - box[1]) if seen == "1" else 0 for box, seen in zip(thing["boxes"], thing["seen"])]
        for place in np.argsort(sizes)[-9:]:
            wanted.setdefault(thing["first"] + int(place), []).append((thing, thing["boxes"][place]))
    samples = {}
    video.set(cv2.CAP_PROP_POS_FRAMES, 0)
    for number, frame in enumerate(frames_of(video)):
        for thing, (left, top, right, bottom) in wanted.get(number, []):
            a, b, c, d = PAINT.get(thing["name"], (0.25, 0.3, 0.75, 0.7))
            wide, tall = right - left, bottom - top
            patch = frame[max(0, int(top + b * tall)):int(top + d * tall), max(0, int(left + a * wide)):int(left + c * wide)]
            if patch.size:
                pixels = cv2.cvtColor(patch, cv2.COLOR_BGR2HSV).reshape(-1, 3)
                clear = (pixels[:, 1] > 75) & (pixels[:, 2] > 60)          # if a good part is really coloured, that is the paint
                pixels = pixels[clear] if clear.mean() > 0.3 else pixels
                samples.setdefault(thing["id"], []).append(np.median(pixels, axis=0))
    for thing in things:
        looks = np.array(samples.get(thing["id"], [[0, 0, 170]]), dtype=float)
        clear = looks[:, 1] > 75
        pixel = np.median(looks[clear] if clear.mean() > 0.4 else looks, axis=0)       # a colour is a better hint than the grey of a window
        pixel[1] = min(255, pixel[1] * 1.3) if pixel[1] > 45 else pixel[1] * 0.4       # clear colours get clearer, grey stays grey
        pixel[2] = min(245, 30 + pixel[2] * 1.2)                                       # the picture is darker than the paint really is
        blue, green, red = cv2.cvtColor(np.uint8([[pixel]]), cv2.COLOR_HSV2BGR)[0, 0]
        thing["paint"] = f"#{red:02x}{green:02x}{blue:02x}"


# ---------------------------------------------------------------- warn
def warnings_for(things, rate):
    """A vehicle comes from the side into our way, and in less than 3 seconds we would touch it."""
    result = []
    for number, thing in enumerate(things):
        far, side = thing["far"], thing["side"]
        if len(far) < rate:
            continue
        closer, inwards = -np.gradient(far) * rate, -np.gradient(np.abs(side)) * rate       # metres a second
        left = np.where(closer > 0.4, (far - 1.5) / np.maximum(closer, 0.4), 99.0)
        sure = thing["seen"] & thing["agree"] & thing["free"]       # never warn about something we only half see
        hot = sure & (np.abs(side) < 1.7) & (np.abs(side) > 0.3) & (inwards > 0.35) & (left < 3) & (far < 20)
        run = 0
        for i, is_hot in enumerate(hot):
            run = run + 1 if is_hot else 0
            if run == int(rate * 0.3):
                begin = i - run + 1
                result.append({"thing": number, "from": int(thing["first"] + begin), "to": int(thing["first"] + min(len(far) - 1, begin + 2 * rate)),
                               "side": "left" if side[begin] < 0 else "right", "seconds": round(float(left[i]), 1)})
                break
    return sorted(result, key=lambda warning: warning["from"])


# ---------------------------------------------------------------- everything together
def is_our_driver(name, box, height):
    """A big person at the bottom of the picture sits in our own car."""
    return name == "person" and box[3] > height * 0.97 and box[3] - box[1] > height * 0.3


def make_drive(found, shake, width, height, rate, settings):
    """Turn the AI's boxes into a drive: who is there, where, and when it gets dangerous."""
    lens = width / 2 / math.tan(math.radians(settings["view"]) / 2)
    horizon = find_horizon(found, shake, settings["height"])
    if horizon is None:
        horizon = shake[:, 1] - shake[:, 1].mean() + height * 0.45
    points = settings.get("ahead") or {"0": width / 2}
    ahead = smooth(np.interp(np.arange(len(found)), [int(k) for k in points], list(points.values())), 8)

    driver = [next((box for name, _, box in things if is_our_driver(name, box, height)), None) for things in found]
    on_the_road = [[(name, sure, box) for name, sure, box in one_for_each(things)
                    if box[3] > horizon[number] + 8 and box[3] - box[1] >= TOO_FAR * 0.6 and not is_our_driver(name, box, height)
                    and (box[2] - box[0]) * (box[3] - box[1]) < width * height * 0.4]
                   for number, things in enumerate(found)]
    everyone = follow(on_the_road, rate, height)
    things = [measure(seen, everyone, horizon, ahead, lens, settings["height"], width, rate) for seen in everyone]
    things.sort(key=lambda thing: (thing["first"], thing["far"][0]))
    return {
        "frames": len(found), "rate": round(rate, 4), "width": width, "height": height, "view": settings["view"], "up": settings["height"],
        "horizon": [round(float(row)) for row in horizon], "ahead": [round(float(place)) for place in ahead],
        "driver": [box and [round(float(side)) for side in box] for box in driver],
        "things": [{"id": number + 1, "name": thing["name"], "first": thing["first"],
                    "boxes": [[round(float(side)) for side in box] for box in thing["boxes"]],
                    "sure": [round(100 * float(value)) for value in thing["sure"]],
                    "far": [round(float(value), 1) for value in thing["far"]], "side": [round(float(value), 2) for value in thing["side"]],
                    "turn": [round(float(value)) for value in thing["turn"]],
                    "seen": "".join("1" if value else "0" for value in thing["seen"]),
                    "agree": "".join("1" if value else "0" for value in thing["agree"])} for number, thing in enumerate(things)],
        "warnings": [{**warning, "thing": warning["thing"] + 1} for warning in warnings_for(things, rate)]}


def main():
    options = argparse.ArgumentParser(description="Turn a road video into a drive for the website")
    options.add_argument("video", nargs="?", type=Path, default=ROOT / "videos" / "india.mp4")
    options.add_argument("--ai", default="normal", help="normal, or the name of a file in models, like nazar-1")
    chosen = options.parse_args()
    video = cv2.VideoCapture(str(chosen.video))
    if not video.isOpened():
        raise SystemExit(f"I can't open {chosen.video}. Is the video there, and is the name right?")
    rate = video.get(cv2.CAP_PROP_FPS) or 25

    # Beside a video there can be a small file with what we know about the camera, for example videos/india.json
    settings = {"view": 60, "height": 1.3}
    beside = chosen.video.with_suffix(".json")
    if beside.exists():
        settings.update(json.loads(beside.read_text(encoding="utf-8")))

    print("Getting the AI ready")
    ai = wake_up(chosen.ai)
    found, shake, width, height, speed = look_at_all(video, ai, in_our_names if chosen.ai == "normal" else one_box_each)
    drive = {"video": chosen.video.name, "ai": chosen.ai, "speed": round(float(speed), 1),
             **make_drive(found, shake, width, height, rate, settings)}
    add_colours(video, drive["things"])
    folder = ROOT / "web" / "drives" / chosen.video.stem
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{chosen.ai}.json").write_text(json.dumps(drive, separators=(",", ":")), encoding="utf-8")

    count = Counter(thing["name"] for thing in drive["things"])
    print("\nFollowed: " + (", ".join(f"{number} {name}" for name, number in count.most_common()) or "nothing"))
    print(f"Warnings: {len(drive['warnings'])}")
    print(f"Saved web\\drives\\{chosen.video.stem}\\{chosen.ai}.json. Now see it: python src\\app.py")


if __name__ == "__main__":
    main()
