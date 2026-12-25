"""The eight names Nazar uses, and how the normal AI's names fit into them.

The normal AI learned from photos called COCO. It has 80 names, but none for an auto.
IISc's photos of Indian traffic put one box around a bike and everyone riding it.
The normal AI draws two boxes there, a motorcycle and a person, so we join them into one.
"""
NAMES = ["auto", "bike", "car", "bus", "truck", "cycle", "person", "animal"]

FROM_COCO = {"motorcycle": "bike", "car": "car", "bus": "bus", "truck": "truck", "bicycle": "cycle", "person": "person",
             "cow": "animal", "dog": "animal", "sheep": "animal", "horse": "animal", "cat": "animal", "elephant": "animal"}

TOO_FAR = 24    # a box less than 24 pixels tall is about 70 metres away, so nobody has to mark it


def overlap(a, b):
    """How much two boxes agree: 0 is not at all, 1 is exactly the same box."""
    width = min(a[2], b[2]) - max(a[0], b[0])
    height = min(a[3], b[3]) - max(a[1], b[1])
    if width <= 0 or height <= 0:
        return 0.0
    both = width * height
    return both / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - both)


def rides(person, bike):
    """Is this person sitting on this bike?"""
    middle = (person[0] + person[2]) / 2
    room = (bike[2] - bike[0]) * 0.25
    if not bike[0] - room < middle < bike[2] + room:
        return False
    sits_on_it = person[1] < bike[1] + (bike[3] - bike[1]) * 0.35       # the head is above the bike
    legs_beside_it = bike[1] < person[3] < bike[3] + (bike[3] - bike[1]) * 0.25
    return sits_on_it and legs_beside_it


def one_box_each(things):
    """Sometimes the AI puts two names on the same spot. Keep the one it is more sure about."""
    single = []
    for name, sure, box in sorted(things, key=lambda thing: -thing[1]):
        if all(overlap(box, other[2]) < 0.7 for other in single):
            single.append((name, sure, list(box)))
    return single


def in_our_names(things):
    """Turn the normal AI's list of (name, how sure, box) into our names, with one box for each thing."""
    single = one_box_each((FROM_COCO[name], sure, box) for name, sure, box in things if name in FROM_COCO)
    people = [thing for thing in single if thing[0] == "person"]
    result = []
    for name, sure, box in (thing for thing in single if thing[0] != "person"):
        if name in ("bike", "cycle"):
            seat = list(box)                        # check riders against the bike alone, not the growing box
            for rider in [person for person in people if rides(person[2], seat)]:
                people.remove(rider)
                box = [min(box[0], rider[2][0]), min(box[1], rider[2][1]), max(box[2], rider[2][2]), max(box[3], rider[2][3])]
        result.append((name, sure, box))
    return result + people
