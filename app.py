"""Web server and multiplayer rooms.

The server is authoritative: it runs the same C++ core as the game, 30 times a second.
Phones only send what the player is pressing and draw the snapshots they get back.
"""
import asyncio
import gzip
import json
import random
import sys
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tools")]
from build import page  # noqa: E402
from content import load  # noqa: E402
from core import Core  # noqa: E402

HZ = 30
MAX_ROOMS = 40
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ"
# command name -> (core function, allowed ranges of its arguments)
COMMANDS = {
    "input": ("set_input", [(-100, 100), (-100, 100), (0, 1)]),
    "skill": ("use_skill", [(0, 3)]),
    "pick": ("pick_hero", [(0, 5)]),
    "buy": ("buy_item", [(0, 11)]),
    "open": ("start_open", []),
    "run": ("set_run", [(0, 1)]),
    "service": ("town_service", [(0, 3)]),
    "dodge": ("dodge", []),
    "travel": ("travel", [(0, 7)]),
    "duel": ("duel", [(0, 2)]),
    "equip": ("equip_item", [(0, 15)]),
    "sell": ("sell_item", [(0, 15)]),
    "potion": ("use_potion", []),
    "talk": ("talk", [(0, 1)]),
    "node": ("choose_node", [(0, 1)]),
    "event": ("choose_event", [(0, 1)]),
    "boon": ("choose_boon", [(0, 2)]),
    "skip": ("skip_walk", []),
}

app = FastAPI(title="Cursed Caravan")
rooms: dict[str, "Room"] = {}


def apply(core, seat, command, args):
    """Run one player's command. A player can only ever move and cast with their own hero."""
    spec = COMMANDS.get(command)
    if not spec or not isinstance(args, list) or len(args) != len(spec[1]):
        return False
    if not all(type(v) is int and low <= v <= high for v, (low, high) in zip(args, spec[1])):
        return False
    core.call(spec[0], *([seat] if command in ("input", "skill", "pick", "buy", "equip", "sell", "potion", "talk", "run", "service", "dodge", "duel", "travel") else []), *args)
    return True


class Run(BaseModel):
    seed: int = Field(ge=1, le=2**31)
    steps: int = Field(ge=0, le=HZ * 60 * 20)
    log: list[list] = Field(max_length=30000)


def replay(core, run):
    """The core gives the same result for the same seed and commands, on any machine."""
    core.call("set_human", 0, 1)
    core.call("new_game", run.seed)
    done = 0
    for entry in [*run.log, None]:
        if entry is not None and (len(entry) != 3 or type(entry[0]) is not int or not done <= entry[0] <= run.steps):
            raise ValueError("bad log")
        while done < (run.steps if entry is None else entry[0]):
            core.call("step")
            core.call("fx_clear")
            done += 1
        if entry is not None and (not isinstance(entry[1], str) or not apply(core, 0, entry[1], entry[2])):
            raise ValueError("bad command")


class Room:
    def __init__(self, code):
        self.code = code
        self.core = Core(load())
        self.seats: list[asyncio.Queue | None] = [None, None, None]
        self.names = ["", "", ""]
        self.seed = random.randrange(1, 2**31)
        self.core.call("new_game", self.seed)
        self.effects: list[int] = []
        self.task = asyncio.create_task(self.run())

    def carry(self, run):
        """Replay a solo run up to now, so the room continues exactly where the player was."""
        self.seed = run.seed
        replay(self.core, run)
        self.core.take_effects()

    def humans(self):
        return [q is not None for q in self.seats]

    def host(self):
        return next((i for i, q in enumerate(self.seats) if q), 0)

    def send(self, message):
        for queue in self.seats:
            if queue and queue.qsize() < 60:      # a stalled phone misses frames instead of piling them up
                queue.put_nowait(message)

    def join(self, queue, name=""):
        seat = next((i for i, q in enumerate(self.seats) if not q), None)
        if seat is None:
            return None
        self.seats[seat] = queue
        self.names[seat] = "".join(c for c in str(name) if c.isprintable() and c not in "<>&").strip()[:12]
        self.core.call("set_human", seat, 1)
        queue.put_nowait({"t": "room", "code": self.code, "you": seat, "humans": self.humans(), "names": self.names, "host": self.host()})
        self.send({"t": "team", "humans": self.humans(), "names": self.names, "host": self.host()})
        queue.put_nowait({"t": "s", "s": self.core.snap(), "f": []})
        return seat

    def leave(self, seat):
        self.seats[seat] = None
        self.names[seat] = ""
        self.core.call("set_human", seat, 0)      # a bot takes over
        if not any(self.seats):
            self.task.cancel()
            rooms.pop(self.code, None)
        else:
            self.send({"t": "team", "humans": self.humans(), "names": self.names, "host": self.host()})

    def command(self, seat, command, args):
        if command == "again":
            if seat == self.host() and self.core.snap()[0] >= 5:
                if args != [1]:
                    self.seed = random.randrange(1, 2**31)
                snap = self.core.snap()
                team, was_open = [snap[24 + 44 * i + 15] for i in range(3)], snap[19]
                self.core.call("new_game", self.seed)
                for i, hero in enumerate(team):
                    self.core.call("pick_hero", i, hero)
                if was_open:
                    self.core.call("start_open")
        elif command != "skip" or seat == self.host():
            apply(self.core, seat, command, args)

    async def run(self):
        loop = asyncio.get_running_loop()
        due, frame, last = loop.time(), 0, None
        while True:
            due += 1 / HZ
            await asyncio.sleep(max(0, due - loop.time()))
            self.core.call("step")
            self.effects += self.core.take_effects()
            frame += 1
            if frame % 2:
                continue
            snap = self.core.snap()
            if snap != last or self.effects:
                self.send({"t": "s", "s": snap, "f": self.effects})
                last, self.effects = snap, []


@app.websocket("/ws")
async def play_together(socket: WebSocket):
    await socket.accept()
    queue: asyncio.Queue = asyncio.Queue()
    room = seat = writer = None

    async def write():
        while True:
            await socket.send_json(await queue.get())

    try:
        hello = await socket.receive_json()
        kind = hello.get("t") if isinstance(hello, dict) else None
        if kind == "create" and len(rooms) < MAX_ROOMS:
            code = "".join(random.choices(LETTERS, k=4))
            room = rooms.setdefault(code, Room(code))
            if hello.get("run"):                    # a solo player brings friends into the game already under way
                room.carry(Run(**hello["run"]))
        elif kind == "join":
            room = rooms.get(str(hello.get("code", "")).upper()[:4])
        seat = room.join(queue, hello.get("name", "")) if room else None
        if seat is None:
            await socket.send_json({"t": "error", "msg": "That room is full or does not exist."})
            await socket.close()
            return
        writer = asyncio.create_task(write())
        while True:
            text = await socket.receive_text()
            if len(text) > 200:
                break
            message = json.loads(text)
            if isinstance(message, dict):
                room.command(seat, message.get("c"), message.get("a", []))
    except (WebSocketDisconnect, ValueError, KeyError, RuntimeError):
        pass
    finally:
        if writer:
            writer.cancel()
        if seat is not None:
            room.leave(seat)


@app.get("/", response_class=HTMLResponse)
def index(request: Request):
    packed = ROOT / "dist" / "index.html.gz"                            # the finished page, already packed: small to upload, quick on a phone
    if packed.exists() and not (ROOT / "web" / "models").exists():
        if "gzip" in request.headers.get("accept-encoding", ""):
            return Response(packed.read_bytes(), media_type="text/html; charset=utf-8", headers={"Content-Encoding": "gzip", "Vary": "Accept-Encoding"})
        return gzip.decompress(packed.read_bytes()).decode("utf-8")
    built = ROOT / "dist" / "index.html"
    if built.exists() and not (ROOT / "web" / "models").exists():      # the server copy carries only the finished page
        return built.read_text(encoding="utf-8")
    return page(load())


@app.get("/api/awake")
def awake():                                                           # free hosting sleeps; the title screen knocks early
    return {"rooms": len(rooms)}


@app.get("/apk")
def android_app():                                                     # the right type, so Android offers to install it
    return FileResponse(ROOT / "cursed-caravan.apk", media_type="application/vnd.android.package-archive", filename="cursed-caravan.apk")


# ---------- solo runs: the server replays them to check the result ----------
@app.post("/api/verify")
def verify(run: Run):
    core = Core(load())
    try:
        replay(core, run)
    except ValueError as problem:
        raise HTTPException(422, str(problem)) from None
    snap = core.snap()
    return {"state": snap[0], "day": snap[1], "hash": core.call("state_hash") & 0xFFFFFFFF}
