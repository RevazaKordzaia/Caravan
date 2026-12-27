"""The open map: town, castle, regions, monster camps, villagers and the story. Edit and rebuild.

x is west(-) to east(+), z is north(-) to south(+), in metres. The same data goes to the C++ core
(walls you cannot walk through, camps, quests) and to the 3D view (what you see there).
"""
import math
import random

W, E, N, S = -90, 90, -186, 50                     # edges of the walkable map
TOWN = (0, 12)
PLACES, SOLIDS = [], []                            # things to draw, circles you bump into
rng = random.Random(11)
QUARTER = math.pi / 2


def put(piece, x, z, turn=0.0, size=1.0, y=0.0):
    PLACES.append([piece, round(x, 2), round(z, 2), round(turn, 3), round(size, 2), round(y, 2)])


def circle(x, z, r):
    SOLIDS.append([round(x, 2), round(z, 2), round(r, 2)])


def box(x, z, wide, deep, turn=0.0):
    """Fill a turned rectangle with circles."""
    r = min(wide, deep) / 2
    along = wide if wide >= deep else deep
    count = max(1, math.ceil((along - 2 * r) / (r * 0.9)) + 1)
    for i in range(count):
        t = -along / 2 + r + (along - 2 * r) * (i / (count - 1) if count > 1 else 0.5)
        u, v = (t, 0) if wide >= deep else (0, t)
        circle(x + u * math.cos(turn) + v * math.sin(turn), z - u * math.sin(turn) + v * math.cos(turn), r)


SIZE = {"house1": (12.8, 6.6), "house2": (11.4, 8.0), "house3": (9.9, 6.4), "house4": (12.3, 8.3), "tavern": (17, 13),
        "sawmill": (8.9, 7.2), "huts": (20, 3.4)}


def house(piece, x, z, turn, size=1.0):
    put(piece, x, z, turn, size)
    wide, deep = SIZE[piece]
    box(x, z, wide * size * 0.92, deep * size * 0.92, turn)


def thing(piece, x, z, r=0.0, turn=None, size=1.0, y=0.0):
    put(piece, x, z, rng.random() * 6.28 if turn is None else turn, size, y)
    if r:
        circle(x, z, r)


# ---------- Marrow Well: the town ----------
BLOCKS = []                                              # sandstone houses the 3D view builds: x, z, wide, deep, turn


def block(x, z, wide, deep, turn):
    BLOCKS.append([x, z, wide, deep, round(turn, 3)])
    box(x, z, wide * 0.96, deep * 0.96, turn)


for z, wide in ((-13, 9), (1, 11), (15, 9), (29, 11)):
    block(-16.5, z, wide, 6.4, QUARTER)
    block(16.5, z + 1, wide, 6.4, -QUARTER)
for z in (-8, 9, 26, 41):
    block(-32, z, 10, 7, QUARTER)
    block(32, z, 10, 7, -QUARTER)
block(-13, 45, 12, 7, math.pi)
block(13, 45, 11, 7, math.pi)
STALLS = [[-11.2, -6, 1.571, 0xc8402f], [11.2, -4, -1.571, 0x2f7f86], [-11.2, 8, 1.571, 0xd9b13b], [11.2, 9, -1.571, 0xe58a2b],
          [-11.2, 22, 1.571, 0x8c3b6b], [11.2, 23, -1.571, 0xc8402f], [-11.2, 36, 1.571, 0x2f7f86], [11.2, 36, -1.571, 0xd9b13b]]
for x, z, *_ in STALLS:
    box(x, z, 1.4, 2.8)
for x in (-8.2, 8.2):
    box(x, -23, 3.4, 3.0)
TOWERS = [[-25, -20, 14, 2.2, 0x2f7f86], [25, -20, 14, 2.2, 0xc96a35], [-25, 44, 17, 2.6, 0xc96a35], [25, 44, 12, 2.0, 0x2d5f9a], [0, 62, 24, 3.6, 0xf0c04a],
          [-45, 20, 16, 2.4, 0x2d5f9a], [46, 14, 19, 2.6, 0x2f7f86]]
for x, z, h, r, _ in TOWERS[:4] + TOWERS[5:]:
    circle(x, z, r)
thing("fountain", 0, -3, 2.7, 0)
thing("well", -7, 22, 1.2, 0.4)
thing("horse", 6.5, 30, 1.0, 2.4)
thing("cart", 6.5, 33, 1.4, 0.5)
thing("sign", -11.5, 33.5, 0, 0, 1.6, 3.0)
thing("grindstone", 12, 11, 0.7)
thing("rack", 12.5, -4, 0.8, -QUARTER, 1.1)
for x, z, piece in [(-12, -2, "crates"), (12, 33, "crates"), (-11.5, 8, "barrel"), (-11.5, 9.4, "barrel"), (11.5, -9, "barrel_big"), (-11, 27, "crate"),
                    (-12.2, 28, "crate"), (11.5, 7.5, "basket"), (-12, 19, "basket"), (13, 22, "barrel")]:
    thing(piece, x, z, 0.7)
thing("chest", -8, 0.5, 0.5, 0.8)
for x, z in [(-9.4, -10), (9.4, -10), (-7.4, 33), (7.4, 33)]:
    thing("banner", x, z, 0.3, 0)
for x, z in [(-7, 40), (7, 40), (-44, 4), (44, 4), (-27, -26), (27, -26)]:
    thing("palmtree", x, z, 0.5)
for x in (-28, -18, -10, 10, 18, 28):
    thing("fence", x, -26, 0, 0, 1.2)

PLACES[:] = [p for p in PLACES if p[0] not in ("tent_red", "tent_green") and not any(abs(p[1] - x) < 2 and abs(p[2] - z) < 2.2 for x, z, *_ in STALLS)]

# ---------- Greenwater oasis (west) ----------
for _ in range(24):
    x, z = -62 + rng.uniform(-22, 20), -28 + rng.uniform(-20, 22)
    thing("palmtree", x, z, 0.5, size=rng.uniform(0.7, 1.2))
for _ in range(42):
    thing("tropic", -62 + rng.uniform(-24, 24), -28 + rng.uniform(-24, 24), size=rng.uniform(0.6, 1.3))
thing("bridge", -60, -28, 0, 0.5)
thing("hunter_camp", -40, -8, 1.8, 0.6, 1.4)
for x, z in [(-72, -18), (-55, -44), (-80, -36)]:
    thing("cobra", x, z)

# ---------- the broken sawmill (north-west) ----------
house("sawmill", -62, -90, 0.3, 1.2)
thing("lumber_camp", -47, -72, 1.8, -0.5, 1.5)
thing("cart", -52, -96, 1.4)
for _ in range(16):
    thing("stump", -60 + rng.uniform(-22, 20), -94 + rng.uniform(-20, 20), 0.5)
for x, z in [(-72, -82), (-50, -112), (-80, -102)]:
    thing("fence", x, z, 0, rng.random(), 1.2)

# ---------- Glasscut mine (east) ----------
for x, z, k in [(70, -34, 1.5), (78, -48, 2.0), (60, -62, 1.2), (80, -70, 1.6), (48, -26, 0.8), (84, -28, 1.3)]:
    thing("crystals", x, z, 2.2 * k, size=k)
thing("mine_cart", 62, -42, 0, 0.4, 1.1)
for x, z in [(52, -50), (54, -52), (74, -58)]:
    thing("barrel", x, z, 0.7)
thing("crates", 56, -36, 1.4)
thing("gold", 60, -45, 0.8, size=1.2)
for x, z in [(46, -58), (72, -24)]:
    thing("statue_gargoyle", x, z, 1.2, -QUARTER)

# ---------- temple of Azhar (north-east) ----------
thing("ruins", 62, -112, 0, 0)
box(57.5, -112, 3.2, 3.0)
box(66.5, -112, 3.2, 3.0)
thing("temple", 62, -126, 0, 0, 1.6)
thing("mage_wall", 50, -128, 3.5, 0.4, 1.3)
thing("stairs", 74, -126, 1.0, 0)
for x, z in [(52, -108), (73, -108), (56, -122), (69, -122)]:
    thing("coffin", x, z, 1.1, 0)
thing("statue_demon", 62, -134, 1.4, 0, 1.3)
for x, z in [(47, -116), (77, -116)]:
    thing("sitting", x, z, 1.6, 0 if x < 62 else math.pi)

# ---------- the castle of Azhar (far north) ----------
thing("gatehouse", 0, -140, 0, 0, 1.3)
box(-10.6, -140, 10.5, 9.0)
box(10.6, -140, 10.5, 9.0)
for i in range(4):
    for side in (-1, 1):
        thing("mage_wall", side * (21 + i * 10.2), -140, 0, 0, 1.5)
        box(side * (21 + i * 10.2), -140, 10.4, 1.6)
for i in range(5):
    z = -146 - i * 10.2
    for side in (-1, 1):
        thing("mage_wall", side * 56, z, 0, QUARTER, 1.5)
        box(side * 56, z, 10.4, 1.6, QUARTER)
for i in range(11):
    thing("mage_wall", -51 + i * 10.2, -196, 0, 0, 1.5)
for x, z in [(-56, -140), (56, -140), (-56, -190), (56, -190)]:
    put("tower", x, z, 0, 1.5)
    box(x, z, 7, 7)
thing("throne", 0, -181, 1.8, 0, 1.6)
thing("statue_demon", -10, -180, 1.6, 0, 1.5)
thing("statue_demon", 10, -180, 1.6, 0, 1.5)
for z in (-122, -108, -94):
    for side in (-1, 1):
        thing("statue_knight", side * 7.5, z, 1.2, -side * QUARTER)
for z in (-129, -150, -165):
    for side in (-1, 1):
        thing("banner", side * 13, z, 0.4, 0, 1.3)
for x, z in [(-30, -160), (30, -165), (-35, -178), (38, -150)]:
    thing("coffin", x, z, 1.1)
thing("gold", -5, -180, 0, size=1.6)
thing("chest", 5, -180, 0.6, 0, 1.4)

# ---------- wild country ----------
def clear(x, z, r):
    return all((x - a) ** 2 + (z - b) ** 2 > (r + c) ** 2 for a, b, c in SOLIDS)


placed = 0
while placed < 70:
    x, z = rng.uniform(W, E), rng.uniform(-135, -30)
    if abs(x) < 6 or not clear(x, z, 3):
        continue
    k = rng.uniform(0.5, 1.3)
    thing("rock" if placed % 3 else "Rock_Medium_2", x, z, k * (1.0 if placed % 3 else 0.9), size=k, y=-0.2)
    placed += 1
for _ in range(150):
    x, z = rng.uniform(W, E), rng.uniform(N, S)
    if abs(x) > 8 and clear(x, z, 2):
        piece = rng.choice(["cactus", "cactus", "bush", "cactus", "skull"])
        thing(piece, x, z, size={"DeadTree_1": 0.4}.get(piece, rng.uniform(0.7, 1.3)))

# ---------- the bazaar's furniture, workshops and food ----------
for piece, x, z, r, turn in [
        ("tent_arms", 9.4, 2.4, 1.7, -QUARTER), ("tent_fruit", -9.2, 15, 1.8, QUARTER),                      # trader, fruit seller
        ("prop_Anvil_Log", 8.7, 13.6, 0.5, 0.4), ("prop_Whetstone", 9.4, 16.2, 0.6, 1.2), ("prop_WeaponStand", 12.2, 15.2, 0.6, -QUARTER), ("prop_Workbench", 12.4, 12.2, 0.6, -QUARTER),
        ("prop_Cauldron", -7.9, 40.6, 0.6, 0), ("prop_Table_Large", -6.6, 37.6, 0.8, 0.1), ("prop_Barrel_Apples", -11.4, 41, 0.5, 0), ("prop_FarmCrate_Carrot", -9.2, 38.4, 0, 0.6), ("prop_FarmCrate_Apple", -8.2, 38.6, 0, 0.2),
        ("prop_CandleStick_Stand", -5.4, -8, 0.3, 0), ("prop_CandleStick_Stand", -1.6, -8, 0.3, 1), ("prop_BookStand", -4.9, -5.4, 0.3, 2.2),
        ("prop_Dummy", -9.4, -18, 0.4, 0.3), ("prop_Dummy", -11.2, -17, 0.4, 1.0), ("prop_Dummy", 9.6, -18, 0.4, -0.4),
        ("prop_Barrel_Holder", -12.4, 29.8, 0.6, QUARTER), ("prop_Stall_Cart_Empty", 6.2, 40, 1.0, -0.5), ("prop_Crate_Wooden", 11.9, 30, 0.6, 0.2), ("prop_Crate_Metal", 12.1, 31.1, 0.6, 0.6),
        ("prop_Bag", 11.4, 28.9, 0.4, 0), ("prop_Bag", -12.1, 10.8, 0.4, 1), ("prop_Vase_2", -12.4, 3, 0.4, 0), ("prop_Vase_4", -12.2, 4.1, 0.3, 0), ("prop_Vase_2", 12.3, -9.6, 0.4, 0), ("prop_Vase_4", 11.7, 20.2, 0.3, 0),
        ("prop_Bucket_Wooden_1", -5.7, 21.2, 0, 0), ("prop_Bucket_Metal", -8.4, 21.4, 0, 1), ("prop_Rope_2", 7.4, 31.6, 0, 0), ("prop_Stool", -5.2, 38.9, 0, 0.4), ("prop_Stool", -7.6, 36.6, 0, 1.4), ("prop_Chair_1", -4.9, 36.9, 0, 2.0),
        ("prop_Table_Large", 4.8, 24, 0.8, 1.4), ("prop_Chair_1", 6.3, 24, 0, -QUARTER), ("prop_Chair_1", 3.5, 23.6, 0, QUARTER)]:
    thing(piece, x, z, r, turn)
for piece, x, z, y in [("prop_Mug", -6.2, 37.6, 0.86), ("prop_Table_Plate", -7.2, 37.5, 0.86), ("prop_Bottle_1", -5.7, 37.7, 0.86), ("prop_Pot_1", -6.7, 37.8, 0.86), ("prop_Mug", 4.8, 24.5, 0.86), ("prop_Chalice", 4.7, 23.4, 0.86),
                       ("prop_Scroll_1", 4.9, 24, 0.86), ("prop_Potion_1", 12.4, 12.0, 0.95), ("prop_Potion_4", 12.4, 12.6, 0.95), ("prop_Book_Stack_1", 4.8, 22.9, 0.86)]:
    put(piece, x, z, rng.random() * 6, 1.3 if "Potion" in piece else 1, y)

# ---------- along the road, the graveyard, the temple and the castle ----------
for z in (-46, -62, -78):
    for side in (-1, 1):
        thing("rts_Obelisk3", side * 6.5, z, 0.9, 0)
thing("rts_RoadSign", 4.6, -31, 0.2, -0.4)
for i in range(16):
    x, z = 27 + (i % 4) * 2.6 + rng.uniform(-0.4, 0.4), -96 + (i // 4) * 3.2
    thing(("rts_Tombstone1", "rts_Tombstone2", "rts_Tombstone3")[i % 3], x, z, 0.5, rng.uniform(-0.2, 0.2))
for piece, x, z, r in [("rts_Obelisk1", 53, -104, 1.0), ("rts_Obelisk1", 71, -104, 1.0), ("rts_BrokenPillar1", 48, -110, 0.8), ("rts_BrokenPillar2", 76, -109, 0.5), ("rts_BrokenPillar1", 78, -122, 0.8), ("mage_statue", 57, -131, 0.6),
                       ("mage_statue", 67, -131, 0.6), ("rts_Obelisk2", 66, -48, 0.8), ("rts_Obelisk2", -50, -88, 0.8)]:
    thing(piece, x, z, r, 0)
for side in (-1, 1):
    for z in (-155, -168, -178):
        thing("prop_CandleStick_Stand", side * 6, z, 0.3, 0, 1.4)
    thing("prop_Bookcase_2", side * 24, -193.4, 0.8, 0, 1.3)
    thing("prop_Bookcase_2", side * 28, -193.4, 0.8, 0, 1.3)
    thing("prop_Cage_Small", side * 18, -186, 0.7, 0.4, 1.7)
    thing("prop_Cauldron", side * 12, -170, 0.7, 0, 1.3)
    thing("prop_WeaponStand", side * 30, -150, 0.7, 0, 1.2)

def free_ground(x, z, r, spare=()):
    """Take scattered plants and rocks away where something important will stand."""
    wild_ = {"palmtree", "tropic", "cactus", "bush", "skull", "rock", "Rock_Medium_2", "baobab", "acacia", "umbrella_tree", "savanna_rock", "thornbush", "stump", "rts_Tombstone1", "rts_Tombstone2", "rts_Tombstone3"}
    gone = [p for p in PLACES if p[0] in wild_ and (p[1] - x) ** 2 + (p[2] - z) ** 2 < r * r]
    PLACES[:] = [p for p in PLACES if p not in gone]
    SOLIDS[:] = [s for s in SOLIDS if not any(abs(s[0] - p[1]) < 0.02 and abs(s[1] - p[2]) < 0.02 for p in gone)]


FALLS = [-59.5, -37.8]                                  # the waterfall: middle of the cliff's foot
free_ground(FALLS[0], FALLS[1] - 2, 8.5)
PLACES[:] = [p for p in PLACES if not (abs(p[1] - FALLS[0]) < 8 and -46 < p[2] < -38)]
box(FALLS[0], FALLS[1] - 2.6, 13, 4.6)

# ---------- trees grown by the C++ core (space colonization): shade for the market, green for the oasis ----------
for k, x, z in [(0, -8.4, 25.6), (1, 8.4, 19.6), (2, -8.6, -5.0), (2, 8.6, -14.2), (0, 8.6, 38.6)]:
    thing(f"grown{k}", x, z, 0.4, rng.random() * 6, rng.uniform(0.85, 1.0))
for k, x, z in [(0, -47, -20), (1, -74, -38), (2, -57, -14.5), (0, -80, -30), (1, -46, -42), (2, -66, -41), (0, 24, 50), (1, -26, 50), (0, -20, -40), (1, 22, -36)]:
    if clear(x, z, 1.5):
        thing(f"grown{k}", x, z, 0.4, rng.random() * 6, rng.uniform(0.9, 1.35))

# ---------- savanna trees, reeds and big rocks ----------
def wild_spot(gap, west=W + 4, east=E - 4, north=-132, south=-32):
    for _ in range(400):
        x, z = rng.uniform(west, east), rng.uniform(north, south)
        if abs(x) > 9 and clear(x, z, gap) and not any((x - a) ** 2 + (z - b) ** 2 < (c + gap + 1.5) ** 2 for a, b, c in POOLS) and not (abs(z + 28) < 4 and -78 < x < -42):
            return x, z
    return None


POOLS = [(-60, -28, 10), (-68, -23, 6), (-52, -34, 5)]
for piece, count, r, low_, high in [("baobab", 8, 1.6, 0.8, 1.3), ("acacia", 15, 0.6, 0.7, 1.1), ("umbrella_tree", 13, 0.6, 0.7, 1.1), ("savanna_rock", 14, 1.4, 0.5, 1.2), ("thornbush", 26, 0, 0.6, 1.2)]:
    for _ in range(count):
        spot = wild_spot(3)
        if spot:
            k = rng.uniform(low_, high)
            thing(piece, *spot, r * k, size=k, y=-0.15)
for x, z in [(-86, -60), (86, -90), (-86, -126), (84, -8), (-84, 0), (40, -82), (-28, -70), (86, -140)]:
    thing("cliff_rock", x, z, 4.2, size=rng.uniform(0.8, 1.2), y=-0.5)
for px, pz, pr in POOLS:
    for i in range(int(pr * 2.2)):
        a = rng.random() * 6.283
        x, z = px + math.cos(a) * (pr + 0.3), pz + math.sin(a) * (pr + 0.3)
        if abs(z + 28) > 2.6 and not any((x - q) ** 2 + (z - w) ** 2 < (e - 0.5) ** 2 for q, w, e in POOLS):
            thing("reeds", x, z, size=rng.uniform(0.6, 1.1))

BRIDGE = {"x0": -73.0, "x1": -47.0, "z": -28.0, "half": 1.6}

# ---------- stone gates, the old church, the castle hall, torches: from the unpacked downloads ----------
GATES = [["Marrow Well", 0, 36], ["Greenwater Oasis", -40, -30], ["Broken Sawmill", -44, -64], ["Glasscut Mine", 42, -44], ["Temple of Azhar", 54, -98], ["Castle of Azhar", 0, -130]]


for _, x, z in GATES:
    free_ground(x, z, 5)
    put("gate_stone", x, z, 0, 1.1)
free_ground(-34, -118, 13)
put("church", -34, -118, 0, 1)
box(-34, -118, 11, 15)
for piece, x, wide in [("hall_Door", 0, 3.66), ("hall_Wide_Pillar_No_Door", 3.2, 2.85), ("hall_Windows", 7.6, 6.1), ("hall_Narrow_Pillar", 11.4, 1.6), ("hall_Cathedral_Window", 14.0, 3.66), ("hall_Wide_Pillar_No_Door", 17.2, 2.85), ("hall_Brick_Wall", 21.6, 6.1)]:
    for side in (-1, 1) if x else (1,):
        put(piece, side * x, -189, 0, 1)
box(0, -189, 48, 1.2)
for side in (-1, 1):
    for z in (-153, -160, -174):
        thing("hall_Pillar_Standalone", side * 9.6, z, 1.5, 0)
    for z in (-149, -165):
        circle(side * 2.9, z, 0.6)
    thing("big_cage", side * 34, -172, 1.3, 0.3)
    for z in range(-34, -128, -15):
        thing("torch", side * 4.3, z, 0.3, 0)
    for z in (-147, -157, -170, -185):
        thing("torch", side * 4.6, z, 0.3, 0, 1.2)
    thing("torch", side * 6.8, -20, 0.3, 0, 1.2)
    for z in (-88, -94, -100):
        thing("pil_greek", 62 + side * 5, z, 0.6, 0)
    for x in (BRIDGE["x0"] - 3.8, BRIDGE["x1"] + 3.8):
        thing("pil_twist", x, BRIDGE["z"] + side * 2.3, 0.45, 0)
for z in (-149, -165):
    put("hall_Arch", 0, z, 0, 1.75)
for x, z in [(-46, -4), (45, -9), (22, -92), (-34, -58)]:
    free_ground(x, z, 4)
    thing("watch_tower", x, z, 1.6, rng.random() * 6)
thing("furnace", 11.4, 14.0, 1.0, 0)
thing("tub", 7.2, 16.4, 0.7, 0.3)
thing("barrow", 9.7, 29.6, 0.6, 0.8)
thing("table_round", -5.6, 34.2, 0.7, 0)
put("dinner_set", -5.6, 34.2, 0.4, 0.7, 0.86)
free_ground(-33, -15, 5)
thing("storagetent", -33, -15, 1.8, 0.6)
for x, z in [(50, -120), (74, -118), (56, -138), (70, -139)]:
    thing("pil_column", x, z, 0.4, 0)
for i in range(26):
    spot = wild_spot(2.5)
    if spot and all((spot[0] - x) ** 2 + (spot[1] - z) ** 2 > 60 for _, x, z in GATES):
        k = rng.uniform(0.6, 1.5)
        thing(f"big_rock{i % 5 + 1}", *spot, 1.1 * k, size=k, y=-0.2)

# ---------- camps: where, which region, which monster (-1 any), elite ----------
OASIS, MILL, MINE, TEMPLE, ROAD = 1, 2, 3, 4, 0
CAMPS = [(-50, -20, OASIS, "Dune wolf", 0), (-70, -40, OASIS, "Dune wolf", 0), (-46, -84, MILL, None, 0), (-70, -106, MILL, None, 1),
         (52, -40, MINE, None, 0), (68, -62, MINE, None, 1), (48, -100, TEMPLE, None, 0), (70, -116, TEMPLE, None, 1),
         (-14, -52, ROAD, None, 0), (18, -68, ROAD, None, 0), (-16, -112, ROAD, None, 1), (20, -122, ROAD, None, 1), (0, -160, ROAD, None, 1)]
REGIONS = [{"name": "The Pass"}, {"name": "Greenwater Oasis", "at": [-60, -30]}, {"name": "Broken Sawmill", "at": [-58, -95]},
           {"name": "Glasscut Mine", "at": [60, -50]}, {"name": "Temple of Azhar", "at": [60, -112]}]

# ---------- the oasis water and its bridge ----------
POOLS = [(-60, -28, 10), (-68, -23, 6), (-52, -34, 5)]
PLACES[:] = [p for p in PLACES if p[0] != "bridge"                  # the old toy bridge, and plants standing on the way
             and not (p[0] in ("palmtree", "tropic") and BRIDGE["x0"] - 2 < p[1] < BRIDGE["x1"] + 2 and abs(p[2] - BRIDGE["z"]) < 3)]
SOLIDS[:] = [s for s in SOLIDS if not (BRIDGE["x0"] - 2 < s[0] < BRIDGE["x1"] + 2 and abs(s[1] - BRIDGE["z"]) < 3)]

# ---------- hidden treasure: x, z, gold, item (or None) ----------
CHESTS = [(-60, -28, 60, None), (-82, -46, 80, "Iron blade"), (-78, -116, 90, None), (-40, -98, 40, None), (80, -20, 70, None),
          (84, -76, 120, "Jackal treads"), (74, -134, 90, None), (44, -96, 50, None), (-46, -186, 150, None), (46, -186, 150, "Heart of the pass"),
          (-44, 30, 40, None), (30, -90, 60, None)]

# ---------- people ----------
NPCS = [
    {"name": "Elder Samira", "model": "keti", "tint": "#d8b070", "at": [2.4, 7.4], "lines": ["The sun has stood there eleven days.", "Nine lives the curse gave you. Spend them well."]},
    {"name": "Brother Odo", "model": "Monk", "service": [0, 1], "at": [-3.5, -6.5], "lines": ["I bless the living. Lately it is a short queue.", "Rest with me, or buy back a life."]},
    {"name": "Tarek the trader", "model": "sandro", "shop": True, "tint": "#60a070", "at": [6.6, 2.6], "pose": "Idle_FoldArms_Loop", "lines": ["Everything is half price. I doubled it this morning.", "Buy from your bag while you stand in town."]},
    {"name": "Hana the hunter", "model": "nino", "tint": "#8a9a50", "at": [-38, -10], "lines": ["The wolves are not hungry. They are frightened.", "Look north. That is what frightens them."]},
    {"name": "Bruk the woodsman", "model": "gio", "tint": "#a05030", "at": [-44, -70], "lines": ["I built the coffins. Then I watched them open."]},
    {"name": "Vesh", "model": "Priest", "at": [62, -102], "lines": ["I woke him. I would like very much to be wrong about it."]},
    {"name": "Pip", "model": "tekla", "tint": "#e08060", "size": 0.62, "at": [-4, 18], "walk": [[-8, 26], [8, 14], [-6, 2]], "lines": ["Are you the heroes? The last ones were taller."]},
    {"name": "Lela", "model": "nino", "tint": "#b05a90", "at": [-9, 30], "walk": [[-9, -6], [-9, 34]], "lines": ["Fresh water is gone. Fresh gossip I still have."]},
    {"name": "Datu", "model": "luka", "tint": "#7a7a9a", "at": [9, -8], "walk": [[9, 36], [9, -8]], "lines": ["My grandfather saw the crown. Once. He never slept again."]},
    {"name": "Dato the smith", "model": "gio", "tint": "#505868", "service": [2], "at": [7.6, 12.8], "pose": "Fixing_Kneeling", "lines": ["Dull steel kills its owner. Let me sharpen it.", "Every edge I sharpen hits harder."]},
    {"name": "Mzia the cook", "model": "keti", "tint": "#c06040", "service": [3], "at": [-8.4, 39.4], "pose": "Idle_Talking_Loop", "lines": ["Nobody fights a king on an empty stomach.", "A hot meal: faster and stronger for a while."]},
    {"name": "Captain Irakli", "model": "sandro", "tint": "#a03030", "duel": True, "at": [-3.6, -17], "pose": "Idle_FoldArms_Loop", "lines": ["Steel learns from steel. Fight your friends here, nobody dies.", "The winner takes forty gold and the bragging."]},
    {"name": "Guard Nika", "model": "gio", "tint": "#7080a0", "at": [-5, -24], "lines": ["Beyond these banners I cannot help you."]},
    {"name": "Guard Sopo", "model": "tekla", "tint": "#7080a0", "at": [5, -24], "lines": ["Follow the old statues north and you reach the castle."]},
]

# ---------- the story: talk to the giver, do it, come back ----------
def quest(giver, title, ask, done, region, need, gold, potions, item=None, kind="fight", to=None, other=None, goal=None):
    """kind: fight (monsters of a region), go (reach the place `to`), chests (open some), duel (win one).
    other: a second gift; the player then chooses between item and other. goal: the line shown while doing it."""
    return {"giver": giver, "title": title, "ask": ask, "done": done, "region": region, "need": need, "gold": gold, "potions": potions, "item": item, "kind": kind, "to": to, "other": other, "goal": goal}


QUESTS = [
    quest("Elder Samira", "The dry well",
          "Eleven days ago a caravan stopped here with a crown that was not theirs. That evening the sun forgot to set. Now our well is dying, and wolves hold the only water left, west at Greenwater. Bring the water back to us.",
          "I heard the bucket hit water. After eleven days it sounded like singing. Choose, child: my husband's sword, or his boots. He will not need either.", OASIS, 4, 60, 1, "Iron blade", other="Swift boots"),
    quest("Hana the hunter", "What frightened the wolves",
          "You killed wolves that were running away. Did you not see it? They all came from the north-west, from the old church. I track animals, not ghosts. Go and look for me.",
          "Graves opened from the inside. Then the dead are not being raised. They are being called. Take my feather. I cannot sleep with it.", MILL, 1, 70, 1, "Hawk feather", "go", (-26, -118), goal="Look at the old church, north-west"),
    quest("Captain Irakli", "Show me your steel",
          "I lost thirty soldiers to that castle because they were brave and nobody told them they were bad. I will not do it again. Win a duel here, against anyone, and I will let you go further.",
          "Good. You hesitate before the last blow. Keep that. The others never had it.", ROAD, 1, 80, 1, "Dune plate", "duel", other="Desert scimitar", goal="Win a duel in town"),
    quest("Bruk the woodsman", "Wood for the dead",
          "I built coffins for the first ones. Good oak. Three nights later I saw my own work walking past my window. They still gather at the mill. Please. I made them. I cannot be the one to break them.",
          "Quiet, at last. I will build no more boxes. Only tables, and beds, and one cradle for my daughter.", MILL, 4, 100, 1, "Woodsman's axe", other="Wagon mail"),
    quest("Bruk the woodsman", "Eleven names",
          "The thieves hid what they carried all over the country before the end. Their families ask me where they lie. Find three of their chests. There will be something with a name on it. There always is.",
          "A ring. A letter. A wooden horse. I will carry them home myself. This was in the third chest, and none of the families wants it.", ROAD, 3, 120, 2, "Raider axe", "chests", other="Ember ring", goal="Find hidden chests"),
    quest("Elder Samira", "Crystal light",
          "The mine in the east shines at night, and our miners walk towards it in their sleep. Four did not come back. Something there has learned to use light as bait. Put it out.",
          "They woke up this morning and asked for breakfast. Do you know how beautiful that is?", MINE, 4, 140, 2, "Jackal treads", other="War hammer"),
    quest("Datu", "My grandfather's road",
          "My grandfather saw the crown once. He drew a map, and then burned every copy but this one. It leads to a priest in the east, at the temple. Tell him Datu's blood remembers. He will know what it means.",
          "So he is alive, and he wept. My grandfather wrote that he would. Take this. It was meant for whoever dared to ask.", TEMPLE, 1, 120, 1, "Elven staff", "go", (60, -98), other="Dusk katana", goal="Find the priest at the Temple of Azhar"),
    quest("Vesh", "The man who woke him",
          "Yes. It was me. I paid the caravan. My son was dying, and the crown keeps everything as it is, so I thought that he would stay. He stayed. He is in there, with the others, and he does not know me. Give them peace. Give him peace.",
          "It is done? Then I felt it. Decide what I am, hero. If you forgive me, take my blessing. If you cannot, take my blade, and I will wait here for the judge.", TEMPLE, 4, 160, 2, "Heart of the pass", other="Tribal great blade"),
    quest("Brother Odo", "The last bell",
          "Before a king is buried, a bell is rung at his gate. Nobody rang one for Azhar. That is all he is, you know: a man who was never told that he could go. Walk to the gate of the castle and say his name.",
          "I heard it from here. So did he. Now he knows that you are coming, and I think he is afraid of it.", ROAD, 1, 150, 3, "Curse ward", "go", (0, -134), other="Storm steps", goal="Go to the castle gate and say his name"),
    quest("Elder Samira", "Crown of Azhar",
          "The first night in eleven days is waiting behind that castle. Go north. End it, and come home. All of you. I have only one door to knock on when people do not come back, and I am tired of it.",
          "The sun is going down.", ROAD, 1, 500, 0),
]

# what people say once their own part of the story is over: name -> (number of tasks finished, line)
LATER = {"Hana the hunter": (2, "The wolves came back to the water. They drink next to my dog now."), "Captain Irakli": (3, "I tell the recruits about you. I make you taller."), "Bruk the woodsman": (5, "Listen. No footsteps. Only wood, and wind."),
         "Datu": (7, "I slept last night. The first of my family in three generations."), "Vesh": (8, "I sit with my son. He is quiet, as the dead should be."), "Brother Odo": (9, "I have the bell rope in my hand. Tell me when.")}
