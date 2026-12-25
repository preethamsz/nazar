"""Part 2, the score: does the AI find everything, and does it give the right name?

It shows the AI every frame you marked, and compares its boxes with yours:
    right         the AI's box sits on yours, and the name is the same
    wrong name    the AI found it, but calls it something else
    missed        the AI has no box there
    false alarm   the AI has a box where you marked nothing

Test the normal AI:       python src/exam.py
Test the AI we taught:    python src/exam.py --ai nazar-1      (it also shows before and after)
"""
import argparse
import json
from collections import Counter

import cv2

from look import ROOT, SURE_ENOUGH, look, wake_up
from mark import FRAMES, MARKS, read
from names import NAMES, TOO_FAR, in_our_names, one_box_each, overlap

AGREE = 0.5         # two boxes are on the same thing if they agree at least this much (1 is a perfect match)
RED, YELLOW, BLACK, WHITE = (28, 36, 220), (31, 200, 255), (21, 26, 28), (255, 255, 255)
VEHICLES = ("auto", "bike", "car", "bus", "truck", "cycle")
RESULTS = ROOT / "exam" / "results"


def share_inside(box, area):
    """How much of a box lies inside an area: 0 is nothing, 1 is all of it."""
    width = min(box[2], area[2]) - max(box[0], area[0])
    height = min(box[3], area[3]) - max(box[1], area[1])
    if width <= 0 or height <= 0:
        return 0.0
    return width * height / ((box[2] - box[0]) * (box[3] - box[1]))


def compare(marks, found, too_far=TOO_FAR):
    """Compare your marks on one frame with what the AI found there."""
    real = [mark for mark in marks if mark["name"] != "skip" and mark["box"][3] - mark["box"][1] >= too_far]
    not_counted = [mark["box"] for mark in marks if mark not in real]

    # Pair every real thing with one AI box. Pairs with the same name go first, then the closest boxes.
    options = sorted(((mark["name"] == name, overlap(mark["box"], box), i, j)
                      for i, mark in enumerate(real) for j, (name, _, box) in enumerate(found)), reverse=True)
    pair, used = {}, set()
    for _, agreement, i, j in options:
        if agreement >= AGREE and i not in pair and j not in used:
            pair[i] = j
            used.add(j)

    result = {"right": [], "wrong": [], "missed": [], "false": []}
    for i, mark in enumerate(real):
        if i not in pair:
            result["missed"].append((mark["name"], mark["box"]))
        elif found[pair[i]][0] == mark["name"]:
            result["right"].append((mark["name"], mark["box"]))
        else:
            result["wrong"].append((mark["name"], mark["box"], found[pair[i]][0]))

    for j, (name, _, box) in enumerate(found):
        if j in used or box[3] - box[1] < too_far:
            continue
        in_a_skip_area = any(share_inside(box, area) >= 0.5 or overlap(box, area) >= AGREE for area in not_counted)
        in_a_vehicle = name == "person" and any(share_inside(box, mark["box"]) >= 0.6 for mark in real if mark["name"] in VEHICLES)
        if not in_a_skip_area and not in_a_vehicle:
            result["false"].append((name, box))
    return result


def draw_mistakes(frame, result):
    """Yellow is right. Red is a mistake, with a few words that say what went wrong."""
    for _, (left, top, right, bottom) in result["right"]:
        cv2.rectangle(frame, (left, top), (right, bottom), YELLOW, 2)
    words = [(box, f"{said}? it is {name}") for name, box, said in result["wrong"]]
    words += [(box, f"missed {name}") for name, box in result["missed"]]
    words += [(box, f"{name}? nothing here") for name, box in result["false"]]
    for (left, top, right, bottom), text in words:
        (width, height), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 1)
        label_top = max(0, top - height - 10)
        label_left = max(0, min(left, frame.shape[1] - width - 10))
        cv2.rectangle(frame, (left, top), (right, bottom), RED, 2)
        cv2.rectangle(frame, (label_left, label_top), (label_left + width + 9, label_top + height + 10), RED, -1)
        cv2.putText(frame, text, (label_left + 4, label_top + height + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.55, WHITE, 1, cv2.LINE_AA)


def before_and_after(name, after):
    """Put the normal AI's exam beside the new one. Both must have answered the same questions."""
    file = RESULTS / "normal.json"
    before = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    if before.get("there") != after["there"]:
        print("\nTo see before and after, first test the normal AI on the same marks: python src\\exam.py")
        return
    there = after["there"]
    rows = [(kind, [kind]) for kind in VEHICLES if there[kind]] + [("all vehicles", VEHICLES)]
    rows += [(kind, [kind]) for kind in ("person", "animal") if there[kind]]
    print(f"\nBefore and after: how many were right\n\n{'':15}{'on the road':>12}{'normal':>10}{name:>12}")
    for title, kinds in rows:
        count = [sum(numbers.get(kind, 0) for kind in kinds) for numbers in (there, before["right"], after["right"])]
        print(f"{title:15}{count[0]:>12}{count[1]:>10}{count[2]:>12}")
    print(f"{'false alarms':15}{'':>12}{sum(before['false'].values()):>10}{sum(after['false'].values()):>12}")


def main():
    options = argparse.ArgumentParser(description="Does the AI find everything, and does it give the right name?")
    options.add_argument("--ai", default="normal", help="normal, or the name of a file in models, like nazar-1")
    chosen = options.parse_args().ai

    marks = read(MARKS)
    frames = sorted(path for path in FRAMES.glob("*.jpg"))
    left = [path.name for path in frames
            if not marks.get(path.name, {}).get("done") or not all(box.get("checked") for box in marks[path.name]["boxes"])]
    if not frames or left:
        raise SystemExit(f"{len(left)} of {len(frames)} frames are not checked yet. Run this first: python src\\mark.py")

    print("Getting the AI ready")
    ai = wake_up(chosen)
    use_names = in_our_names if chosen == "normal" else one_box_each     # the AI we taught already uses our names
    pictures = ROOT / "out" / "exam" / chosen
    pictures.mkdir(parents=True, exist_ok=True)
    total = {"right": Counter(), "wrong": Counter(), "missed": Counter(), "false": Counter()}
    called = {}                       # the real name -> the wrong names it got
    for path in frames:
        frame = cv2.imread(str(path))
        result = compare(marks[path.name]["boxes"], use_names(look(ai, frame, at_least=SURE_ENOUGH)))
        for kind, things in result.items():
            total[kind].update(thing[0] for thing in things)
        for name, _, said in result["wrong"]:
            called.setdefault(name, Counter())[said] += 1
        draw_mistakes(frame, result)
        cv2.imwrite(str(pictures / path.name), frame, [cv2.IMWRITE_JPEG_QUALITY, 90])

    print(f"\n{'The normal AI' if chosen == 'normal' else chosen} on {len(frames)} frames\n")
    print(f"{'name':10}{'on the road':>13}{'right':>8}{'wrong name':>13}{'missed':>9}")
    there = {name: total["right"][name] + total["wrong"][name] + total["missed"][name] for name in NAMES}
    for name in NAMES:
        if there[name]:
            print(f"{name:10}{there[name]:>13}{total['right'][name]:>8}{total['wrong'][name]:>13}{total['missed'][name]:>9}")
    everything, right = sum(there.values()), sum(total["right"].values())
    print(f"{'all':10}{everything:>13}{right:>8}{sum(total['wrong'].values()):>13}{sum(total['missed'].values()):>9}")
    print(f"\nRight: {right} of {everything}" + (f", which is {right / everything:.0%}" if everything else ""))
    print(f"False alarms: {sum(total['false'].values())}")
    if there["auto"]:
        names = ", ".join(f"{said} {times}x" for said, times in called.get("auto", Counter()).most_common())
        print(f"Autos: {total['right']['auto']} of {there['auto']} right." + (f" It called them: {names}." if names else ""))

    summary = {"model": "RF-DETR Nano, trained on COCO" if chosen == "normal" else f"models/{chosen}.pth",
               "frames": len(frames), "there": there, **{kind: dict(count) for kind, count in total.items()},
               "called": {name: dict(count) for name, count in called.items()}}
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"{chosen}.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")
    if chosen != "normal":
        before_and_after(chosen, summary)
    print(f"\nThe pictures with the mistakes are in out\\exam\\{chosen}")


if __name__ == "__main__":
    main()
