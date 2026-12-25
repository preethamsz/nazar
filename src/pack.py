"""Pack the AI for the website. Then it runs inside the visitor's browser, and their video never leaves their computer.

PyTorch is far too big for a browser. So we save the AI in another form, called ONNX, and make it smaller in two ways:
    graphics.onnx     for computers with a good graphics chip: every number takes 2 bytes instead of 4
    processor.onnx    for all other computers: most numbers take only 1 byte, and a processor is faster with those
Smaller numbers are less exact. So in the end both have to look at our exam frames, and give the same answers as the real AI.

Once, before the first run:   python -m pip install "rfdetr[onnx]"
Run it:                       python src/pack.py --ai nazar-1
"""
import argparse
import hashlib
import json
import logging
import shutil
import sys
import warnings

import cv2
import numpy as np

from look import ROOT, look, pack_again
from mark import FRAMES
from names import one_box_each, overlap

SEE = 384                                                # the AI always looks at 384 x 384 dots
MEAN, SPREAD = np.float32([0.485, 0.456, 0.406]), np.float32([0.229, 0.224, 0.225])


def look_small(session, names, frame, at_least):
    """Ask the packed AI what is in one frame, in the same way as the browser does it."""
    height, width = frame.shape[:2]
    picture = (cv2.cvtColor(frame, cv2.COLOR_BGR2RGB).astype(np.float32) / 255 - MEAN) / SPREAD
    picture = cv2.resize(picture, (SEE, SEE), interpolation=cv2.INTER_LINEAR).transpose(2, 0, 1)[None]
    places, sure = session.run(["dets", "labels"], {"input": picture})
    sure = 1 / (1 + np.exp(-sure[0][:, :len(names)]))
    result = []
    for query, kind in zip(*np.where(sure >= at_least)):
        x, y, wide, tall = places[0][query]
        box = [(x - wide / 2) * width, (y - tall / 2) * height, (x + wide / 2) * width, (y + tall / 2) * height]
        result.append((names[kind], float(sure[query, kind]), box))
    return one_box_each(result)


def same_answers(ai, session, names):
    """Everything the real AI is at least 50% sure about: does the packed AI see it too? Gives (same, all)."""
    same = total = 0
    for path in sorted(FRAMES.glob("*.jpg")):
        frame = cv2.imread(str(path))
        small = look_small(session, names, frame, at_least=0.35)
        for name, _, box in one_box_each(look(ai, frame, at_least=0.5)):
            total += 1
            same += any(name == other and overlap(box, place) > 0.7 for other, _, place in small)
    return same, total


def main():
    options = argparse.ArgumentParser(description="Pack the AI, so that a browser can run it")
    options.add_argument("--ai", default="nazar-1", help="the name of a file in models, like nazar-1")
    chosen = options.parse_args().ai
    try:
        import onnx
        import onnxruntime
        from onnxruntime.quantization import QuantType, quantize_dynamic
        from onnxruntime.transformers.float16 import convert_float_to_float16
    except ImportError:
        sys.exit('Two packages are missing. Run this first: python -m pip install "rfdetr[onnx]"')
    file = ROOT / "models" / f"{chosen}.pth"
    if not file.exists():
        pack_again(chosen)
    if not file.exists():
        sys.exit(f"I can't find {file}. Download it from Kaggle and put it in the models folder.")

    print(f"Getting {chosen} ready")
    warnings.filterwarnings("ignore")
    from rfdetr import RFDETRNano
    logging.disable(logging.WARNING)                     # hide long technical notes that we don't need here
    ai = RFDETRNano(pretrain_weights=str(file))
    names = list(ai.class_names.values() if isinstance(ai.class_names, dict) else ai.class_names)
    work = ROOT / "out" / "pack"
    big = ai.export(output_dir=str(work), format="onnx", verbose=False)
    ai = ai.inference()

    folder = ROOT / "web" / "ai" / chosen
    folder.mkdir(parents=True, exist_ok=True)
    onnx.save(convert_float_to_float16(onnx.load(str(big)), keep_io_types=True), str(folder / "graphics.onnx"))
    quantize_dynamic(str(big), str(folder / "processor.onnx"), weight_type=QuantType.QInt8, per_channel=True,
                     op_types_to_quantize=["MatMul", "Gemm"], extra_options={"MatMulConstBOnly": True})

    settings = onnxruntime.SessionOptions()
    settings.log_severity_level = 3
    for kind, words in (("graphics", "For graphics chips"), ("processor", "For processors")):
        small = folder / f"{kind}.onnx"
        same, total = same_answers(ai, onnxruntime.InferenceSession(str(small), settings, providers=["CPUExecutionProvider"]), names)
        print(f"{words + ':':20}{small.stat().st_size / 1e6:>4.0f} MB, {same} of {total} answers are the same as before")
        if same < 0.95 * total:
            sys.exit("That's too many changes, so something went wrong. Please don't use these files.")

    # Some graphics chips calculate wrong. So the browser first looks at a picture for which we know the answers.
    picture = "clips/india.jpg"
    answers = [[name, [round(side) for side in box]] for name, sure, box in one_box_each(look(ai, cv2.imread(str(ROOT / "web" / picture)), at_least=0.6))]
    about = {"name": chosen, "names": names, "made": hashlib.sha1(file.read_bytes()).hexdigest()[:8], "test": {"picture": picture, "answers": answers}}
    old = json.loads((folder / "about.json").read_text(encoding="utf-8")) if (folder / "about.json").exists() else {}
    if old.get("made") == about["made"] and "home" in old:
        about["home"] = old["home"]                      # where the files are on the internet. It's still the same AI, so that place is still right
    (folder / "about.json").write_text(json.dumps(about), encoding="utf-8")
    shutil.rmtree(work, ignore_errors=True)
    print(f"Saved in web\\ai\\{chosen}. Now open the page: python src\\app.py")


if __name__ == "__main__":
    main()
