"""Part 7, the big exam: one hour of traffic in Hyderabad, 1,191 photos that no AI here has ever learned from.

The photos are too big to bring home, so the AIs took this exam on Kaggle (training/3_teach_from_a_car.ipynb).
Kaggle saved every answer. This program counts them again on your computer, with the same rules as src/exam.py,
and it also counts the close ones alone. Something is close if its box is at least a tenth as tall as the photo.

Run it:   python src/road.py
"""
import json
from collections import Counter

from exam import VEHICLES, compare
from look import ROOT, SURE_ENOUGH
from names import NAMES, in_our_names, one_box_each

ANSWERS = ROOT / "training" / "road_exam_answers.json"      # from Kaggle. It has IIIT Hyderabad's labels in it, so it stays on this computer
RESULT = ROOT / "exam" / "road.json"                        # only numbers. The website and GitHub may have these
TOO_SMALL = 1 / 30      # smaller than this part of the photo's height doesn't count. It's the same rule as in our own exam: 24 of 720
CLOSE = 1 / 10


def count(marks, said, use_names):
    """How did one AI do? Gives two counts: one for everything, and one for the close ones alone."""
    everything, close = Counter(), Counter()
    for photo, label in marks.items():
        tall = label["height"]
        real = [{"name": name, "box": box} for name, box in label["things"]]
        found = use_names([(name, sure, box) for name, sure, box in said.get(photo, []) if sure >= SURE_ENOUGH])
        result = compare(real, found, too_far=tall * TOO_SMALL)
        for kind in ("right", "wrong", "missed"):
            for name, box, *_ in result[kind]:
                everything[kind, name] += 1
                if box[3] - box[1] >= tall * CLOSE:
                    close[kind, name] += 1
        everything.update(("false", name) for name, _ in result["false"])
    return everything, close


def there(counted):
    """How many of each kind are really on the photos."""
    return {name: sum(counted[kind, name] for kind in ("right", "wrong", "missed")) for name in NAMES}


def line(title, numbers):
    print(f"{title:16}" + "".join(f"{number:>12,}" if isinstance(number, int) else f"{number:>12}" for number in numbers))


def table(counts, right_of):
    """One line for every kind, and one for all vehicles together."""
    real = there(next(iter(counts.values())))
    for title, names in [(name, (name,)) for name in VEHICLES] + [("all vehicles", VEHICLES)] + [(name, (name,)) for name in ("person", "animal")]:
        if any(real[name] for name in names):
            line(title, [sum(real[name] for name in names)] + [sum(right_of(ai)[name] for name in names) for ai in counts])


def main():
    if not ANSWERS.exists():
        raise SystemExit(f"I can't find {ANSWERS}. Download it from Kaggle and put it in the training folder.")
    answers = json.loads(ANSWERS.read_text(encoding="utf-8"))
    marks, said = answers["marks"], answers["said"]
    everything, close = {}, {}
    for ai in said:
        everything[ai], close[ai] = count(marks, said[ai], in_our_names if ai == "normal" else one_box_each)

    print(f"One hour of traffic in Hyderabad, {len(marks):,} photos. How many were right?\n")
    line("", ["on the road", *said])
    table(everything, lambda ai: {name: everything[ai]["right", name] for name in NAMES})
    line("false alarms", ["", *(sum(everything[ai]["false", name] for name in NAMES) for ai in said)])

    print("\nOnly the close ones\n")
    line("", ["on the road", *said])
    table(close, lambda ai: {name: close[ai]["right", name] for name in NAMES})

    trust = {}
    for ai, counted in everything.items():
        right, not_right = (sum(counted[kind, name] for kind in kinds for name in VEHICLES) for kinds in (("right",), ("wrong", "false")))
        trust[ai] = round(right / max(1, right + not_right), 3)
    print("\nWhen it says that something is a vehicle, how often is that right?\n")
    line("", ["", *said])
    line("", ["", *(f"{share:.0%}" for share in trust.values())])

    def numbers(counts):
        return {"there": there(next(iter(counts.values()))), "right": {ai: {name: counted["right", name] for name in NAMES} for ai, counted in counts.items()}}

    first = min(marks)
    RESULT.write_text(json.dumps({"city": "Hyderabad", "day": first[4:14], "photos": len(marks), **numbers(everything),
                                  "false": {ai: sum(counted["false", name] for name in NAMES) for ai, counted in everything.items()},
                                  "trust": trust, "close": numbers(close)}, indent=1), encoding="utf-8")
    print("\nSaved exam\\road.json. The website shows these numbers.")


if __name__ == "__main__":
    main()
