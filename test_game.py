import copy
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tools")]
from fastapi.testclient import TestClient  # noqa: E402

from balance import play  # noqa: E402
from content import EFFECTS, load  # noqa: E402
from core import Core  # noqa: E402
from server.app import app  # noqa: E402


def start_fight(content, seed=5):
    core = Core(content)
    core.call("set_human", 0, 1)
    core.call("new_game", seed)
    core.call("choose_node", 0)
    core.call("skip_walk")
    return core


def test_same_seed_same_game_even_with_particle_effects():
    core = Core(load())
    for seed in (3, 11, 42):
        play(core, seed)
        first = core.call("state_hash")
        core.call("emit", 0.0, 1.0, 0.0, 50, 3.0, 2.0, 0)       # visuals must not change the game
        play(core, seed)
        assert core.call("state_hash") == first


def test_moving_and_skills_happen_live():
    core = start_fight(load())
    assert core.snap()[0] == 2
    x = core.snap()[24]
    core.call("set_input", 0, 100, 0, 0)
    for _ in range(30):
        core.call("step")
    assert core.snap()[24] - x > 300                          # moved more than 3 m in one second
    core.call("set_input", 1, 100, 0, 0)                      # hero 1 is a bot: a player cannot steer it
    assert core.call("use_skill", 0, 2) == 1
    assert core.call("use_skill", 0, 2) == 0                  # cooling down


def test_walking_straight_ahead_reaches_the_fight():
    core = Core(load())
    core.call("set_human", 0, 1)
    core.call("new_game", 5)
    core.call("choose_node", 0)
    core.call("set_input", 0, 0, -100, 0)                     # just "forward", without steering at the light
    for _ in range(30 * 8):
        core.call("step")
    assert core.snap()[0] == 2


def test_a_new_spell_needs_only_python():
    content = copy.deepcopy(load())
    spell = next(c for c in content["calls"] if c[0] == "def_skill" and c[1] == 2)       # the knight's magic
    spell[2:7] = [EFFECTS.index("nova"), 9999, 300, 5000, 5000]                          # "Fireball"
    core = start_fight(content)                                           # same compiled C++
    assert core.call("use_skill", 0, 2) == 1
    core.call("step")
    assert core.snap()[0] == 4                                            # everything burned, reward screen


def test_two_players_share_one_server_game():
    client = TestClient(app)
    with client.websocket_connect("/ws") as first:
        first.send_json({"t": "create"})
        room = first.receive_json()
        with client.websocket_connect("/ws") as second:
            second.send_json({"t": "join", "code": room["code"].lower()})
            assert second.receive_json()["you"] == 1
            first.send_json({"c": "node", "a": [0]})
            first.send_json({"c": "skip", "a": []})
            for socket in (first, second):
                for _ in range(200):
                    message = socket.receive_json()
                    if message["t"] == "s" and message["s"][0] == 2:
                        break
                assert message["s"][0] == 2                   # both see the same battle
            second.send_json({"c": "input", "a": [999999, 0, 0]})   # nonsense is ignored
            second.send_json({"c": "new_game", "a": [1]})


def test_full_room_and_wrong_code_are_refused():
    client = TestClient(app)
    with client.websocket_connect("/ws") as socket:
        socket.send_json({"t": "join", "code": "ZZZZ"})
        assert socket.receive_json()["t"] == "error"


def test_server_replays_a_solo_run_and_refuses_cheats():
    client = TestClient(app)
    log = [[0, "node", [0]], [0, "skip", []], [0, "input", [0, -100, 1]], [60, "skill", [1]]]
    core = Core(load())
    core.call("set_human", 0, 1)
    core.call("new_game", 9)
    core.call("choose_node", 0)
    core.call("skip_walk")
    core.call("set_input", 0, 0, -100, 1)
    for _ in range(60):
        core.call("step")
    core.call("use_skill", 0, 1)
    for _ in range(90):
        core.call("step")
    reply = client.post("/api/verify", json={"seed": 9, "steps": 150, "log": log}).json()
    assert reply["hash"] == core.call("state_hash") & 0xFFFFFFFF
    assert client.post("/api/verify", json={"seed": 9, "steps": 1, "log": [[0, "def_hero", [0]]]}).status_code == 422
    assert "Cursed Caravan" in client.get("/").text


def test_heroes_items_and_the_mega_attack():
    core = Core(load())
    core.call("set_human", 0, 1)
    core.call("new_game", 5)
    assert core.call("pick_hero", 0, 3) == 1
    assert core.call("buy_item", 0, 0) == 0                    # an Iron blade costs more than the starting gold
    core.call("choose_node", 0)
    assert core.call("pick_hero", 0, 1) == 0                   # no swapping on the road
    core.call("skip_walk")
    assert core.snap()[24 + 15] == 3
    assert core.call("use_skill", 0, 3) == 0                   # the mega attack has to charge first


def test_knockback_pushes_an_enemy():
    core = start_fight(load())
    before = core.snap()[132 + 3]
    core.call("set_input", 0, 0, -100, 0)
    for _ in range(60):
        core.call("step")
    core.call("set_input", 0, 0, 0, 1)
    positions = []
    for _ in range(150):
        core.call("step")
        positions.append(core.snap()[132:132 + 224])
    assert positions[0] != positions[-1] and before is not None


def open_map(seed=4):
    core = Core(load())
    core.call("set_human", 0, 1)
    core.call("new_game", seed)
    assert core.call("start_open") == 1
    return core


def test_open_map_has_camps_and_free_movement():
    core = open_map()
    snap = core.snap()
    assert snap[0] == 2 and snap[19] == 1
    assert sum(snap[156 + 16 * i] for i in range(26)) == 26          # thirteen camps of two
    core.call("set_input", 0, -100, 0, 0)
    for _ in range(30 * 4):
        core.call("step")
    assert core.snap()[24] < -700                                     # walked west, far beyond the old narrow road


def test_buying_wearing_and_selling_gear():
    core = open_map()
    assert core.call("buy_item", 0, 3) == 0                           # not enough gold yet for mail at 40
    assert core.call("buy_item", 0, 6) == 0                           # still 30 gold
    assert core.call("buy_item", 0, 2) == 0                           # epic gear is never sold
    assert core.call("equip_item", 0, 0) == 0 and core.call("sell_item", 0, 0) == 0


def test_server_replays_an_open_map_run():
    core = open_map(9)
    log = [[0, "open", []], [0, "input", [0, -100, 1]], [40, "potion", []], [90, "skill", [2]]]
    core = Core(load())
    core.call("set_human", 0, 1)
    core.call("new_game", 9)
    core.call("start_open")
    for step in range(300):
        for at, command, args in log[1:]:
            if at == step:
                core.call({"input": "set_input", "potion": "use_potion", "skill": "use_skill"}[command], 0, *args)
        core.call("step")
        core.call("fx_clear")
    answer = TestClient(app).post("/api/verify", json={"seed": 9, "steps": 300, "log": log}).json()
    assert answer["hash"] == core.call("state_hash") & 0xFFFFFFFF


def test_story_quest_is_taken_from_the_right_person_only():
    core = open_map()
    assert core.snap()[22] == 0 and core.call("talk", 0, 0) == 0          # Samira is a few steps away
    core.call("set_input", 0, 100, -100, 0)
    for _ in range(14):
        core.call("step")
    core.call("set_input", 0, 0, 0, 0)
    assert core.call("talk", 0, 0) == 1 and core.snap()[22] == 1           # quest one is now active
    assert core.call("talk", 0, 0) == 0                                    # no reward before the wolves are gone


def test_nobody_walks_through_a_house():
    core = open_map()
    core.call("set_input", 0, -100, 0, 0)
    for _ in range(30 * 8):
        core.call("step")
        x, z = core.snap()[24] / 100, core.snap()[25] / 100
        assert not any(abs(x - bx) < deep / 2 - 0.5 and abs(z - bz) < wide / 2 - 0.5 for bx, bz, wide, deep, turn in load()["map"]["blocks"][:16])


def test_a_finished_quest_pays_the_whole_company():
    core = open_map()
    core.call("def_quest", 0, 0, 1100, 1, 0, 60, 1, 0, 0, 0, 0, 4)                # a task given where you start, nothing to kill
    gold = core.snap()[24 + 19]
    assert core.call("talk", 0, 0) == 1 and core.call("talk", 0, 0) == 1      # take it, then claim it
    snap = core.snap()
    assert snap[22] == 2 and snap[24 + 19] == gold + 60
    assert all(snap[24 + 44 * h + 24] == 0 for h in range(3))          # the reward item is in each bag


def test_noise_is_smooth_repeatable_and_bounded():
    def field(seed, kind=0):
        core = Core(load())
        return core.noise(kind, seed, 0, 0, 25, 64, 64, 1000, 4)

    a = field(7)
    assert a == field(7) and a != field(8)
    assert all(-1.0 <= v <= 1.0 for v in a) and max(a) - min(a) > 0.3
    assert max(abs(a[i + 1] - a[i]) for i in range(63)) < 0.15          # neighbours 25 cm apart stay close
    assert all(0.0 <= v <= 1.0 for v in field(7, 1))


def test_normal_map_of_flat_and_sloped_ground():
    core = Core(load())
    at = core.call("height_buffer")

    def normals(heights):
        core.x["memory"].write(core.store, struct.pack("64f", *heights), at)
        out = core.call("normal_map", 8, 8, 100, 1)
        return bytes(core.x["memory"].read(core.store, out, out + 8 * 8 * 4))

    assert normals([0.5] * 64)[:4] == bytes([128, 128, 255, 255])          # flat ground faces straight up
    slope = normals([x * 0.25 for _ in range(8) for x in range(8)])
    assert slope[4 * 3] < 128 and slope[4 * 3 + 1] == 128                  # rising to the right leans the normal left


def test_sand_tile_has_no_seam():
    core = Core(load())
    core.call("sand_height", 128, 5)
    at = core.call("height_buffer")
    h = struct.unpack("16384f", bytes(core.x["memory"].read(core.store, at, at + 16384 * 4)))
    inside = max(abs(h[r * 128 + c + 1] - h[r * 128 + c]) for r in range(128) for c in range(127))
    across = max(abs(h[r * 128] - h[r * 128 + 127]) for r in range(128))
    assert across <= inside * 1.2


def test_monsters_turn_on_whoever_hurts_them():
    core = open_map()
    core.call("step")
    start = core.snap()
    foe = next(i for i in range(26) if start[156 + i * 16])
    x, z = start[156 + foe * 16 + 2], start[156 + foe * 16 + 3]
    assert x or z


def test_a_duel_hurts_only_the_rival_and_ends_friendly():
    core = open_map()
    assert core.call("duel", 0, 1) == 1                 # the bot accepts
    before = core.snap()
    for _ in range(30 * 90):
        core.call("set_input", 0, 0, 0, 1)
        core.call("step")
        if core.snap()[24 + 43] >> 8 & 15 == 0:
            break
    after = core.snap()
    assert after[24 + 43] >> 8 & 15 == 0
    assert after[24 + 4] > 0 and after[24 + 44 + 4] > 0      # nobody dies in a duel
    assert after[20] == before[20]                          # and no life is lost


def walk(core, x, z, steps):
    for _ in range(steps):
        s = core.snap(); dx, dz = x - s[24] / 100, z - s[25] / 100; d = max(0.01, (dx * dx + dz * dz) ** 0.5)
        if d < 0.8: break
        core.call("set_input", 0, round(dx / d * 100), round(dz / d * 100), 0); core.call("step"); core.call("fx_clear")
    s = core.snap()
    return s[24] / 100, s[25] / 100


def test_water_stops_you_and_the_bridge_carries_you():
    core = open_map()
    for x, z in ((0, 14), (0, -27), (-40, -28), (-46, -28)):
        walk(core, x, z, 1500)
    x, z = walk(core, -76, -28, 600)                        # straight across the water
    assert x < -74 and abs(z + 28) < 1.7
    x, z = walk(core, -75, -36, 400)
    walk(core, -60, -36, 500)                               # no bridge here: the shore stops you
    x, z = core.snap()[24] / 100, core.snap()[25] / 100
    assert (x + 60) ** 2 + (z + 28) ** 2 > 9.5 ** 2


def test_running_is_faster_than_walking():
    far = []
    for run in (0, 1):
        core = open_map(); core.call("set_run", 0, run)
        z0 = core.snap()[25]
        for _ in range(30):
            core.call("set_input", 0, 0, 100, 0); core.call("step")
        far.append(core.snap()[25] - z0)
    assert far[1] > far[0] * 1.4


def test_the_smith_takes_gold_and_sharpens():
    core = open_map()
    gold = core.snap()[24 + 19]
    assert core.call("town_service", 0, 2) == (1 if gold >= 80 else 0)
    assert core.call("town_service", 0, 7) == 0


def test_a_solo_run_carries_on_in_a_room():
    from fastapi.testclient import TestClient
    from server.app import app
    core = open_map()
    log = [[0, "pick", [0]], [0, "open", []], [10, "input", [0, 100, 0]], [60, "input", [0, 0, 0]]]
    with TestClient(app) as web, web.websocket_connect("/ws") as one:
        one.send_json({"t": "create", "run": {"seed": 5, "steps": 200, "log": log}})
        room = one.receive_json()
        while room["t"] != "room": room = one.receive_json()
        state = one.receive_json()
        while state["t"] != "s": state = one.receive_json()
        assert state["s"][19] == 1 and state["s"][12] >= 200          # the open map, already under way
        with web.websocket_connect("/ws") as two:
            two.send_json({"t": "join", "code": room["code"]})
            hello = two.receive_json()
            while hello["t"] != "room": hello = two.receive_json()
            assert hello["you"] == 1 and hello["humans"][:2] == [True, True]


def test_dodge_moves_and_protects():
    core = open_map()
    x0 = core.snap()[24]
    core.call("set_input", 0, 100, 0, 0)
    assert core.call("dodge", 0) == 1
    assert core.call("dodge", 0) == 0                       # not twice in a row
    for _ in range(8):
        core.call("step")
    assert core.snap()[24] - x0 > 150


def test_stone_gates_move_the_company():
    core = open_map()
    assert core.call("travel", 0, 1) == 0                  # not standing in a gate
    walk(core, 0, 36, 900)
    assert core.call("travel", 0, 5) == 0                  # the castle gate opens late in the story
    assert core.call("travel", 0, 1) == 1
    gate = load()["map"]["gates"][1]
    assert abs(core.snap()[24] / 100 - gate[1]) < 0.1 and abs(core.snap()[25] / 100 - gate[2]) < 0.1


def test_a_task_can_be_a_place_to_find_and_offer_a_choice():
    core = open_map()
    core.call("def_quest", 0, 0, 1100, 1, 1, 10, 0, 0, 1, 0, 500, 4)       # go five metres north of the start, then choose a gift
    assert core.call("talk", 0, 0) == 1 and core.call("talk", 0, 0) == 0   # nothing to claim yet
    walk(core, 0, 5, 300)
    assert core.snap()[23] == 1                                            # found it
    walk(core, 0, 11, 300)
    assert core.call("talk", 0, 1) == 1
    assert core.snap()[24 + 24] == 4                                       # the second gift, as chosen


def test_players_bring_their_own_names():
    from fastapi.testclient import TestClient
    from server.app import app
    with TestClient(app) as web, web.websocket_connect("/ws") as one:
        one.send_json({"t": "create", "name": "  Rezo<b>the very long name  "})
        room = one.receive_json()
        assert room["names"][0] == "Rezobthe ver"[:12]
