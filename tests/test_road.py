"""The big exam: are the answers from Kaggle counted in the right way?"""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
import road

NEAR, SMALL, TINY = [100, 100, 200, 200], [300, 100, 330, 130], [400, 100, 410, 110]       # on a photo of 540 dots tall: 100, 30 and 10


def test_it_counts_everything_and_the_close_ones():
    answers = {"marks": {"HYD-2018-08-24_one": {"width": 960, "height": 540, "things": [["auto", NEAR], ["bike", SMALL], ["car", TINY]]}}}
    said = {"HYD-2018-08-24_one": [["auto", 0.9, NEAR], ["car", 0.7, SMALL], ["bus", 0.8, [600, 100, 700, 200]], ["truck", 0.4, [800, 100, 900, 200]]]}
    everything, close = road.count(answers["marks"], said, road.one_box_each)
    assert everything == {("right", "auto"): 1, ("wrong", "bike"): 1, ("false", "bus"): 1}      # the tiny car is too far away, and 40% sure is not enough
    assert close == {("right", "auto"): 1}
    assert road.there(everything)["bike"] == 1 and road.there(close)["bike"] == 0


def test_only_numbers_leave_this_computer(tmp_path, monkeypatch, capsys):
    """The labels belong to IIIT Hyderabad. The file for the website and GitHub may only have the sums."""
    photo = {"width": 960, "height": 540, "things": [["auto", NEAR]]}
    (tmp_path / "answers.json").write_text(json.dumps({"marks": {"HYD-2018-08-24_one": photo}, "said": {"normal": {"HYD-2018-08-24_one": [["car", 0.9, NEAR]]}, "nazar-9": {"HYD-2018-08-24_one": [["auto", 0.9, NEAR]]}}}))
    monkeypatch.setattr(road, "ANSWERS", tmp_path / "answers.json")
    monkeypatch.setattr(road, "RESULT", tmp_path / "road.json")
    road.main()
    saved = (tmp_path / "road.json").read_text()
    result = json.loads(saved)
    assert result["right"]["normal"]["auto"] == 0 and result["right"]["nazar-9"]["auto"] == 1 and result["there"]["auto"] == 1
    assert result["day"] == "2018-08-24" and "HYD-" not in saved and "box" not in saved
    assert result["trust"] == {"normal": 0, "nazar-9": 1}


def test_our_numbers_are_the_numbers_from_kaggle():
    """Kaggle counted once, and we counted again. If both agree, the numbers on the page are right."""
    ours, kaggle = (Path(road.ROOT) / part for part in ("exam/road.json", "training/road_exam.json"))
    if not (ours.exists() and kaggle.exists()):
        pytest.skip("the results from Kaggle are not on this computer")
    ours, kaggle = (json.loads(file.read_text()) for file in (ours, kaggle))
    assert ours["there"] == kaggle["there"] and ours["photos"] == kaggle["photos"]
    for ai, result in kaggle["results"].items():
        assert {name: number for name, number in ours["right"][ai].items() if number} == result["right"]
        assert ours["false"][ai] == sum(result["false"].values())
