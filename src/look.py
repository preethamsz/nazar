"""Part 1: what does an AI see on an Indian road?

It takes a road video, asks the AI about every frame, and saves two files:
    out/look.mp4   the same video, with a box and a name on everything the AI found
    out/look.jpg   six moments from that video, so you can check it quickly

Run it:                      python src/look.py
With your own video:         python src/look.py videos/my_road.mp4
With the AI we taught:       python src/look.py --ai nazar-1        (this makes out/look_nazar-1.mp4)
"""
import argparse
import logging
import os
import sys
import time
import warnings
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ["RF_HOME"] = str(ROOT / "models")    # keep the AI's file inside this project

import cv2
import numpy as np

SURE_ENOUGH = 0.5     # ignore everything the AI is less than 50% sure about
WIDTH = 1280          # wider videos are made smaller, so everything runs faster
YELLOW = (31, 200, 255)    # OpenCV writes colours backwards: blue, green, red
BLACK = (21, 26, 28)


def pack_again(name):
    """The file of an AI is really a zip file. Some computers unpack it into a folder. Then we pack it again."""
    inside = next((ROOT / "models" / name).rglob("data.pkl"), None)
    if inside is None:
        return
    print(f"Your computer has unpacked {name}.pth into a folder. I pack it again, this takes a few seconds.")
    folder, half_done = inside.parent, ROOT / "models" / f"{name}.part"
    with zipfile.ZipFile(half_done, "w", zipfile.ZIP_STORED) as box:
        for piece in sorted(folder.rglob("*")):
            if piece.is_file():
                box.write(piece, f"{folder.name}/{piece.relative_to(folder).as_posix()}")
    half_done.replace(ROOT / "models" / f"{name}.pth")


def wake_up(name="normal"):
    """Get an AI ready: RF-DETR Nano, the smallest and fastest of its family.

    "normal" is the AI as it was published. Any other name is one we taught, saved as models/<name>.pth
    """
    file = ROOT / "models" / f"{name}.pth"
    if name != "normal" and not file.exists():
        pack_again(name)
    if name != "normal" and not file.exists():
        sys.exit(f"I can't find {file}. Download it from Kaggle and put it in the models folder.")
    warnings.filterwarnings("ignore")                        # hide long technical notes that we don't need here
    from rfdetr import RFDETRNano                            # this line alone takes a few seconds
    logging.getLogger("rf-detr").setLevel(logging.ERROR)
    ai = RFDETRNano() if name == "normal" else RFDETRNano(pretrain_weights=str(file))
    return ai.inference()


def frames_of(video):
    """Give the frames of a video one by one, never wider than WIDTH."""
    while True:
        ok, frame = video.read()
        if not ok:
            return
        height, width = frame.shape[:2]
        if width > WIDTH:
            frame = cv2.resize(frame, (WIDTH, round(height * WIDTH / width / 2) * 2), interpolation=cv2.INTER_AREA)
        yield frame


def look(ai, frame, at_least=SURE_ENOUGH):
    """Ask the AI what is in one frame. Gives a list of (name, how sure, box)."""
    found = ai.predict(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB), threshold=at_least, include_source_image=False)
    return [(str(name), float(sure), [round(float(side)) for side in box])
            for name, sure, box in zip(found.data["class_name"], found.confidence, found.xyxy) if name]


def draw(frame, things):
    """Draw a yellow box and a label on everything the AI found."""
    for name, sure, (left, top, right, bottom) in things:
        text = f"{name} {sure:.0%}"
        (width, height), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 1)
        top_of_label = max(0, top - height - 10)
        cv2.rectangle(frame, (left, top), (right, bottom), YELLOW, 2)
        cv2.rectangle(frame, (left - 1, top_of_label), (left + width + 9, top_of_label + height + 10), YELLOW, -1)
        cv2.putText(frame, text, (left + 4, top_of_label + height + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.55, BLACK, 1, cv2.LINE_AA)


def six_moments(video_file, picture_file):
    """Save six frames, spread evenly over the video, as one picture."""
    video = cv2.VideoCapture(str(video_file))
    count = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    moments = []
    for i in range(6):
        video.set(cv2.CAP_PROP_POS_FRAMES, int(count * (i + 0.5) / 6))
        ok, frame = video.read()
        if ok:
            moments.append(frame)
    while moments and len(moments) < 6:
        moments.append(np.zeros_like(moments[0]))
    if moments:
        cv2.imwrite(str(picture_file), np.vstack([np.hstack(moments[i:i + 2]) for i in (0, 2, 4)]))


def main():
    options = argparse.ArgumentParser(description="What does an AI see on an Indian road?")
    options.add_argument("video", nargs="?", type=Path, default=ROOT / "videos" / "india.mp4")
    options.add_argument("--ai", default="normal", help="normal, or the name of a file in models, like nazar-1")
    chosen = options.parse_args()
    source = chosen.video
    result = "look" if chosen.ai == "normal" else f"look_{chosen.ai}"
    video = cv2.VideoCapture(str(source))
    if not video.isOpened():
        sys.exit(f"I can't open {source}. Is the video there, and is the name right?")
    speed = video.get(cv2.CAP_PROP_FPS) or 25
    total = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    out = ROOT / "out"
    out.mkdir(exist_ok=True)
    (ROOT / "models").mkdir(exist_ok=True)

    print("Getting the AI ready. The first time, it also downloads the AI's file.")
    ai = wake_up(chosen.ai)

    saved = None
    seen = Counter()              # name -> in how many frames it was seen
    most = Counter()              # name -> the most of them in one frame
    sureness = defaultdict(list)  # name -> how sure the AI was, every time
    seconds = []                  # how long the AI took for each frame
    for number, frame in enumerate(frames_of(video), start=1):
        start = time.perf_counter()
        things = look(ai, frame)
        seconds.append(time.perf_counter() - start)

        for name, count in Counter(name for name, _, _ in things).items():
            seen[name] += 1
            most[name] = max(most[name], count)
        for name, sure, _ in things:
            sureness[name].append(sure)

        draw(frame, things)
        if saved is None:
            height, width = frame.shape[:2]
            saved = cv2.VideoWriter(str(out / f"{result}.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), speed, (width, height))
            if not saved.isOpened():
                sys.exit(f"I can't write out/{result}.mp4. Is it still open in a video player?")
        saved.write(frame)
        print(f"\rFrame {number} of {total}", end="", flush=True)
    if saved is None:
        sys.exit(f"{source} has no frames that I can read.")
    saved.release()
    six_moments(out / f"{result}.mp4", out / f"{result}.jpg")

    print(f"\n\nWhat the AI saw in {len(seconds)} frames\n")
    print(f"{'name':16}{'frames':>8}{'most at once':>15}{'how sure':>11}")
    for name, frames in seen.most_common():
        print(f"{name:16}{frames:>8}{most[name]:>15}{np.mean(sureness[name]):>11.0%}")
    per_second = 1 / np.median(seconds)
    print(f"\nThis laptop checks {per_second:.1f} frames a second. The video has {speed:.0f} a second.")
    print(f"Now open out\\{result}.mp4 and out\\{result}.jpg")


if __name__ == "__main__":
    main()
