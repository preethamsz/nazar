"""Part 2, first half: pick the frames for the exam.

From every video in the videos folder it takes up to 20 frames, spread over the whole video.
For each one it looks at a few frames next to each other and keeps the sharpest.
The normal AI then puts its guesses on them, so you don't have to draw every box yourself.

Run it:   python src/pick.py
Then:     python src/mark.py
"""
import json

import cv2

from look import ROOT, frames_of, look, wake_up
from names import TOO_FAR, in_our_names

EXAM = ROOT / "exam"
FRAMES = EXAM / "frames"
GUESSES = EXAM / "guesses.json"
MOST = 20               # frames from one video
SECONDS_APART = 1.4     # frames closer than this look almost the same
NEARBY = 4              # how many frames before and after to compare for sharpness


def sharpness(frame):
    """A sharp frame has many clear edges. A shaky one has few."""
    return cv2.Laplacian(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var()


def inside_our_car(name, box, frame):
    """A big person at the bottom of the picture is our own driver, not someone on the road."""
    height = frame.shape[0]
    return name == "person" and box[3] > height * 0.97 and box[3] - box[1] > height * 0.3


def pick(path):
    """Give the chosen frames of one video as {frame number: picture}."""
    video = cv2.VideoCapture(str(path))
    count = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    seconds = count / (video.get(cv2.CAP_PROP_FPS) or 25)
    places = max(1, min(MOST, round(seconds / SECONDS_APART)))
    middles = [int(count * (i + 0.5) / places) for i in range(places)]
    best = {}
    for number, frame in enumerate(frames_of(video)):
        for place, middle in enumerate(middles):
            if abs(number - middle) <= NEARBY:
                clear = sharpness(frame)
                if place not in best or clear > best[place][0]:
                    best[place] = (clear, number, frame)
    return {number: frame for _, number, frame in best.values()}


def main():
    FRAMES.mkdir(parents=True, exist_ok=True)
    guesses = json.loads(GUESSES.read_text()) if GUESSES.exists() else {}
    videos = sorted(path for path in (ROOT / "videos").glob("*") if path.suffix.lower() in (".mp4", ".mov", ".mkv", ".avi"))
    if not videos:
        raise SystemExit("There are no videos in the videos folder yet.")
    ai = None
    for path in videos:
        have = len(list(FRAMES.glob(f"{path.stem}_*.jpg")))
        if have:
            print(f"{path.name}: {have} frames were picked earlier, so I leave them alone")
            continue
        chosen = pick(path)
        if ai is None:
            print("Getting the AI ready for the guesses")
            ai = wake_up()
        for number, frame in chosen.items():
            name = f"{path.stem}_{number:05}.jpg"
            cv2.imwrite(str(FRAMES / name), frame, [cv2.IMWRITE_JPEG_QUALITY, 93])
            found = in_our_names(look(ai, frame, at_least=0.4))
            guesses[name] = [{"name": "skip" if inside_our_car(what, box, frame) else what, "box": box}
                             for what, _, box in found if box[3] - box[1] >= TOO_FAR]
        GUESSES.write_text(json.dumps(guesses, indent=1))
        print(f"{path.name}: {len(chosen)} frames picked")
    print(f"\n{len(guesses)} frames are ready to mark. Next: python src\\mark.py")


if __name__ == "__main__":
    main()
