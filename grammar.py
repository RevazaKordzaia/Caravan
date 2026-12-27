"""How a bazaar house is built: a shape grammar. A house is split into storeys, a storey into faces,
a face into a row of tiles, and every rule may choose between several outcomes (weight, result).

stack: storeys from the ground up [rule, height]      row: tiles from left to right [tile, width]
A name that starts with * is repeated until the row is full. Tiles without a rule are built by web/town.js.
"""

GRAMMAR = {
    "House": [
        (4, {"stack": [["Shops", 3.2], ["Rooms", 2.7], ["Roof", 0]]}),
        (3, {"stack": [["Shops", 3.2], ["Gallery", 2.8], ["Roof", 0]]}),
        (2, {"stack": [["Shops", 3.2], ["Rooms", 2.5], ["Attic", 2.4, 0.62], ["Roof", 0]]}),
        (1, {"stack": [["Shops", 3.4], ["Roof", 0]]}),
    ],
    "Shops": [(1, {"front": "ShopFront", "side": "SideLow", "extras": ["foot", "awning", "jars"]})],
    "Rooms": [(2, {"front": "WindowRow", "side": "SideHigh", "extras": ["beams"]}), (1, {"front": "BalconyRow", "side": "SideHigh", "extras": ["beams"]})],
    "Gallery": [(1, {"front": "ArchRow", "side": "SideHigh", "extras": ["cornice"]})],
    "Attic": [(1, {"front": "WindowRow", "side": "SideHigh", "extras": []})],
    "ShopFront": [
        (3, {"row": [["blank", 0.5], ["door", 2.2], ["*window", 1.9], ["blank", 0.4]]}),
        (2, {"row": [["*window", 1.9], ["door", 2.2], ["vine", 2.6], ["blank", 0.3]]}),
        (2, {"row": [["vine", 2.6], ["door", 2.2], ["*window", 1.8]]}),
    ],
    "WindowRow": [(2, {"row": [["blank", 0.4], ["*narrow", 1.35], ["blank", 0.4]]}), (2, {"row": [["*shutter", 1.7]]}), (1, {"row": [["*narrow", 1.35], ["lattice", 2.3], ["*narrow", 1.35]]})],
    "BalconyRow": [(1, {"row": [["*narrow", 1.35], ["balcony", 3.0], ["*narrow", 1.35]]}), (1, {"row": [["lattice", 2.3], ["*shutter", 1.7], ["lattice", 2.3]]})],
    "ArchRow": [(1, {"row": [["blank", 0.3], ["*arch", 1.5], ["blank", 0.3]]})],
    "SideLow": [(2, {"row": [["blank", 1.0], ["*slit", 2.2], ["blank", 1.0]]}), (2, {"row": [["blank", 0.6], ["vine", 2.8], ["*blank", 1.0]]})],
    "SideHigh": [(1, {"row": [["blank", 0.6], ["*narrow", 2.0], ["blank", 0.6]]}), (1, {"row": [["*blank", 1.0]]})],
    "Roof": [(3, "parapet"), (3, "dome"), (3, "terrace")],
}
