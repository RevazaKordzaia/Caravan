"""Play many journeys with three bot heroes, using the exact C++ rules.

    python tools/balance.py 100
"""
import random
import sys

from content import load
from core import Core


def play(core, seed, limit=30 * 60 * 20):
    """All three heroes are bots. Returns the final snapshot."""
    rng = random.Random(seed)
    for h in range(3):
        core.call("set_human", h, 0)
    core.call("new_game", seed)
    for h, hero in enumerate(rng.sample(range(6), 3)):
        core.call("pick_hero", h, hero)
    for _ in range(limit):
        state = core.x["snapshot"](core.store)
        state = core._ints(state, 1)[0]
        if state >= 5:
            break
        if state == 0:
            core.call("choose_node", rng.randrange(2))
        elif state == 3:
            core.call("choose_event", rng.randrange(2))
        elif state == 4:
            core.call("choose_boon", rng.randrange(3))
        else:
            core.call("step")
            core.call("fx_clear")
    return core.snap()


def main(games=60):
    core = Core(load())
    wins = days = ticks = 0
    for seed in range(1, games + 1):
        s = play(core, seed)
        wins += s[0] == 5
        days += s[1]
        ticks += s[12]
    print(f"three bots: {wins / games:.0%} wins, average day {days / games:.1f}, average fighting and walking {ticks / games / 30 / 60:.1f} min")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 60)
