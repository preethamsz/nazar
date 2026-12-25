"""Do following, measuring and warning work? Here we make a road where we know the right answer.

Run it:   python -m pytest
"""
import math
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from drive import SIZES, find_horizon, make_drive

RATE, WIDTH, HEIGHT, UP, VIEW, HORIZON = 24, 1280, 720, 1.3, 60, 300
LENS = WIDTH / 2 / math.tan(math.radians(VIEW) / 2)
SETTINGS = {"view": VIEW, "height": UP}


def box(kind, far, side, horizon=HORIZON):
    """The box that a camera would see around something at this place."""
    wide, tall, _ = SIZES[kind]
    middle, bottom = WIDTH / 2 + LENS * side / far, horizon + LENS * UP / far
    return [middle - LENS * wide / far / 2, bottom - LENS * tall / far, middle + LENS * wide / far / 2, bottom]


def drive(road, frames=96, horizon=lambda frame: HORIZON):
    """road gives [(kind, how sure, metres away, metres to the side)] for every frame."""
    found = [[(kind, sure, box(kind, far, side, horizon(frame))) for kind, sure, far, side in road(frame)] for frame in range(frames)]
    shake = np.array([[0.0, horizon(frame) - horizon(0)] for frame in range(frames)])
    return make_drive(found, shake, WIDTH, HEIGHT, RATE, SETTINGS)


@pytest.mark.parametrize("far, side", [(8, 0), (12, -2), (25, 3)])
def test_the_metres_are_right(far, side):
    result = drive(lambda frame: [("car", 0.9, 9, 0.2 if side else 3), ("car", 0.9, far, side)])
    best = min(result["things"], key=lambda thing: abs(thing["side"][40] - side))
    assert best["far"][40] == pytest.approx(far, rel=0.05)
    assert best["side"][40] == pytest.approx(side, abs=0.25)


def test_a_shaking_camera_does_not_change_the_metres():
    result = drive(lambda frame: [("car", 0.9, 9, 0), ("car", 0.9, 18, 3)], horizon=lambda frame: HORIZON + 40 * math.sin(frame / 7))
    for thing, right in zip(sorted(result["things"], key=lambda thing: thing["far"][0]), (9, 18)):
        assert max(abs(far - right) for far in thing["far"]) < right * 0.07


def test_the_same_bike_keeps_its_number_when_the_ai_misses_it():
    def road(frame):
        bike = [] if 40 <= frame < 58 else [("bike", 0.8, 11 + frame * 0.02, -2)]
        return [("car", 0.9, 9, 0.2)] + bike
    bikes = [thing for thing in drive(road)["things"] if thing["name"] == "bike"]
    assert len(bikes) == 1
    assert bikes[0]["seen"][48] == "0" and bikes[0]["far"][48] == pytest.approx(12, abs=0.7)


def test_the_name_is_the_one_the_ai_said_most():
    result = drive(lambda frame: [("truck" if frame % 5 == 0 else "bus", 0.8, 15, 1), ("car", 0.9, 8, -1)])
    assert sorted(thing["name"] for thing in result["things"]) == ["bus", "car"]


def test_a_flicker_is_not_a_vehicle():
    result = drive(lambda frame: [("car", 0.9, 9, 0)] + ([("bike", 0.9, 12, 3)] if 30 <= frame < 34 else []))
    assert [thing["name"] for thing in result["things"]] == ["car"]


def test_a_wall_that_looks_like_a_truck_now_and_then_is_not_a_truck():
    result = drive(lambda frame: [("car", 0.9, 9, 0)] + ([("truck", 0.65 if frame == 30 else 0.38, 25, -4)] if frame % 2 else []))
    assert [thing["name"] for thing in result["things"]] == ["car"]


@pytest.mark.parametrize("sure, names", [(0.55, ["car"]), (0.9, ["car", "truck"])])
def test_something_big_has_to_be_clear(sure, names):
    """The dark back of our own seat looks a bit like a big vehicle. A real truck right beside us looks a lot like one."""
    big = [2, 200, 280, 718]
    found = [[("car", 0.9, box("car", 9, 1))] + ([("truck", sure, big)] if frame % 3 else []) for frame in range(60)]
    result = make_drive(found, np.zeros((60, 2)), WIDTH, HEIGHT, RATE, SETTINGS)
    assert sorted(thing["name"] for thing in result["things"]) == names


def test_it_warns_when_a_bike_cuts_in():
    def road(frame):
        t = min(1, max(0, (frame - 20) / 48))
        return [("bike", 0.85, 14 - 9 * t, -3.4 + 2.9 * t), ("car", 0.9, 22, 0.2)]
    warnings = drive(road)["warnings"]
    assert len(warnings) == 1
    assert warnings[0]["side"] == "left" and 0 < warnings[0]["seconds"] < 3


def test_it_stays_quiet_when_nobody_cuts_in():
    """A car ahead that brakes, a bike beside us, and a bus that passes on the other side."""
    result = drive(lambda frame: [("car", 0.9, 14 - frame * 0.05, 0.1), ("bike", 0.8, 9, -2.2), ("bus", 0.9, max(9, 45 - frame * 0.4), 4.2)])
    assert result["warnings"] == []


def test_our_own_driver_is_not_on_the_road():
    found = [[("person", 0.95, [760, 60, 1280, 718]), ("car", 0.9, box("car", 9, 0))] for _ in range(60)]
    result = make_drive(found, np.zeros((60, 2)), WIDTH, HEIGHT, RATE, SETTINGS)
    assert [thing["name"] for thing in result["things"]] == ["car"]
    assert result["driver"][10] == [760, 60, 1280, 718]


def test_the_horizon_comes_from_the_size_of_the_cars():
    found = [[("car", 0.9, box("car", far, side)) for far, side in ((8, 0), (13, -3), (20, 3))] for _ in range(50)]
    assert np.allclose(find_horizon(found, np.zeros((50, 2)), UP), HORIZON, atol=2)
