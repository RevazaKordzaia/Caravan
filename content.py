"""Turn the Python content into the numbers the C++ core understands."""
import pathlib
import runpy

ROOT = pathlib.Path(__file__).resolve().parent.parent
EFFECTS = ["strike", "shot", "volley", "bolt", "nova", "heal", "heal_all", "shield_all", "dash", "taunt", "meteor", "rage", "burn"]
STYLES = ["attacker", "raider", "brute", "shaman", "boss"]
HZ = 30


def load():
    """Read content/game.py fresh, so edits are picked up without a restart."""
    data = runpy.run_path(str(ROOT / "content" / "game.py"))
    heroes, enemies, events = data["HEROES"], data["ENEMIES"], data["EVENTS"]
    items = data["ITEMS"]
    calls, skills = [], []
    for h, hero in enumerate(heroes):
        calls.append(["def_hero", h, hero["hp"], hero["damage"], round(hero["range"] * 100), round(hero["interval"] * HZ), round(hero["speed"] * 100)])
        assert len(hero["skills"]) == 4, hero["name"] + " needs three attacks and one mega attack"
        for s in hero["skills"]:
            calls.append(["def_skill", len(skills), EFFECTS.index(s["effect"]), s["power"], round(s["cooldown"] * HZ),
                          round(s["range"] * 100), round(s["radius"] * 100)])
            skills.append(s)
    for i, item in enumerate(items):
        calls.append(["def_item", i, item["cost"], *[item.get(k, 0) for k in ("damage", "hp", "speed", "skill", "haste", "slot", "rarity")]])
    for i, e in enumerate(enemies):
        calls.append(["def_enemy", i, e["tier"], e["hp"], e["atk"], STYLES.index(e["style"]), round(e["speed"] * 100)])
    for i, event in enumerate(events):
        for c, ch in enumerate(event["choices"]):
            calls.append(["def_choice", i, c, ch["supplies"], ch["wagon"], ch["heal"], ch["maxhp"], ch["power"]])
    world = runpy.run_path(str(ROOT / "content" / "map.py"))
    names, items_ = [e["name"] for e in enemies], [i["name"] for i in items]
    for i, (x, z, r) in enumerate(world["SOLIDS"]):
        calls.append(["def_solid", i, round(x * 100), round(z * 100), round(r * 100)])
    for i, (x, z, region, kind, elite) in enumerate(world["CAMPS"]):
        calls.append(["def_camp", i, x, z, region, -1 if kind is None else names.index(kind), elite])
    people = {p["name"]: p for p in world["NPCS"]}
    for i, q in enumerate(world["QUESTS"]):
        at = people[q["giver"]]["at"]
        calls.append(["def_quest", i, round(at[0] * 100), round(at[1] * 100), q["region"], q["need"], q["gold"], q["potions"], -1 if q["item"] is None else items_.index(q["item"]),
                      ["fight", "go", "chests", "duel"].index(q["kind"]), *[round(v * 100) for v in q["to"] or (0, 0)], -1 if q["other"] is None else items_.index(q["other"])])
    for i, (x, z, r) in enumerate(world["POOLS"]):
        calls.append(["def_pool", i, x * 100, z * 100, r * 100])
    calls.append(["def_bridge", *[round(world["BRIDGE"][k] * 100) for k in ("x0", "x1", "z", "half")]])
    for i, (x, z, gold, item) in enumerate(world["CHESTS"]):
        calls.append(["def_chest", i, x * 100, z * 100, gold, -1 if item is None else items_.index(item)])
    for i, (name, x, z) in enumerate(world["GATES"]):
        calls.append(["def_gate", i, x * 100, z * 100])
    layout = {"grammar": {k: [list(o) for o in v] for k, v in runpy.run_path(str(ROOT / "content" / "grammar.py"))["GRAMMAR"].items()}, "gates": world["GATES"], "blocks": world["BLOCKS"], "stalls": world["STALLS"], "towers": world["TOWERS"], "chests": [[x, z] for x, z, *_ in world["CHESTS"]], "pools": world["POOLS"], "falls": world["FALLS"], "bridge": world["BRIDGE"], "places": world["PLACES"], "solids": world["SOLIDS"], "npcs": world["NPCS"], "quests": world["QUESTS"], "regions": world["REGIONS"], "later": world["LATER"]}
    return {"map": layout, "calls": calls, "heroes": heroes, "skills": skills, "enemies": enemies, "events": events, "items": items}
