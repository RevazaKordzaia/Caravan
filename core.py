"""Run the compiled C++ core from Python (used by the server, the tests and the balance tool)."""
from wasmtime import Engine, Instance, Module, Store

from content import ROOT

SNAPSHOT = 965


class Core:
    engine = Engine()
    module = None

    def __init__(self, content):
        if Core.module is None:
            Core.module = Module.from_file(Core.engine, str(ROOT / "dist" / "caravan.wasm"))
        self.store = Store(Core.engine)
        self.x = Instance(self.store, Core.module, []).exports(self.store)
        for name, *args in content["calls"]:
            self.call(name, *args)

    def call(self, name, *args):
        return self.x[name](self.store, *args)

    def _ints(self, start, count):
        return list(memoryview(bytes(self.x["memory"].read(self.store, start, start + count * 4))).cast("i"))

    def snap(self):
        return self._ints(self.call("snapshot"), SNAPSHOT)

    def noise(self, kind, seed, x0, z0, step, cols, rows, size, octaves):
        """A grid of procedural noise from core/noise.h (all distances in centimetres)."""
        at = self.call("noise_field", kind, seed, x0, z0, step, cols, rows, size, octaves)
        return list(memoryview(bytes(self.x["memory"].read(self.store, at, at + cols * rows * 4))).cast("f"))

    def take_effects(self):
        n = self.call("fx_count")
        out = self._ints(self.call("effects"), n * 4) if n else []
        self.call("fx_clear")
        return out
