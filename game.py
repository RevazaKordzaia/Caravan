"""All game content. Edit this file and rebuild: no C++ recompile is needed.

Distances are metres, times are seconds.
"""

def skill(name, effect, power, cooldown, range=0, radius=0):
    return {"name": name, "effect": effect, "power": power, "cooldown": cooldown, "range": range, "radius": radius}

# Every hero has three attacks and one mega attack. The third attack is always magic.
# effects: strike, shot, volley, bolt, nova, heal, heal_all, shield_all, dash, taunt, meteor, rage, burn
HEROES = [
    {"name": "Knight", "role": "Shield", "story": "Once he carried the king's own shield. The night the tomb was sealed he stood guard outside, and heard someone inside still knocking. He said nothing. He has carried that silence for twenty years, and now the king is awake to ask him about it.",
     "model": "gio", "about": "Tough. Protects the others.",
     "hp": 140, "damage": 8, "range": 2.6, "interval": 0.6, "speed": 4.6, "color": "#5aa9e6", "skills": [
        skill("Shield bash", "strike", 16, 6, range=3.5, radius=2.2),
        skill("Challenge", "taunt", 35, 11),
        skill("Holy wave", "nova", 18, 9, radius=4),
        skill("Iron fortress", "shield_all", 50, 3, radius=9)]},
    {"name": "Archer", "role": "Long range", "story": "She was a scout for the caravans and never lost a traveller, until the one that stole the crown. She had seen the thieves, taken their gold and shown them the way. Every arrow since then is a payment on that debt.",
     "model": "nino", "about": "Long range. Keep your distance.",
     "hp": 90, "damage": 8, "range": 9, "interval": 0.7, "speed": 4.9, "color": "#f2a541", "skills": [
        skill("Power shot", "shot", 28, 5, range=13),
        skill("Backflip", "dash", 0, 6, range=-3.5),
        skill("Fire arrow", "burn", 14, 7, range=11),
        skill("Arrow storm", "volley", 26, 3, range=11, radius=4)]},
    {"name": "Healer", "role": "Support", "story": "The physician of Marrow Well. When the sun stopped, her patients stopped dying, but they did not stop suffering. She does not want to win a war. She wants people to be allowed to rest.",
     "model": "tekla", "about": "Keeps the company alive.",
     "hp": 95, "damage": 6, "range": 8, "interval": 0.8, "speed": 4.5, "color": "#9ad17b", "skills": [
        skill("Mend", "heal", 30, 5, range=10),
        skill("Staff sweep", "nova", 13, 7, radius=3),
        skill("Lantern flash", "nova", 7, 10, radius=5),
        skill("Dawn hymn", "heal_all", 60, 3, radius=14)]},
    {"name": "Mage", "role": "Spells", "story": "The youngest scholar of the sunken library. He translated the words on the crown and read them aloud, only to hear how they sounded. The next morning the sun did not set. He has told nobody but you.",
     "model": "luka", "about": "Fragile. Huge spells.",
     "hp": 80, "damage": 7, "range": 8.5, "interval": 0.8, "speed": 4.4, "color": "#8f9bff", "skills": [
        skill("Frost ring", "nova", 9, 8, radius=3.5),
        skill("Blink", "dash", 0, 6, range=4),
        skill("Fireball", "bolt", 26, 5, range=12, radius=2.8),
        skill("Meteor", "meteor", 85, 3, range=12, radius=4.5)]},
    {"name": "Berserker", "role": "Fury", "story": "Eleven brothers rode with him into the pass, and he alone walked out. He laughs loudly, sleeps badly and fights as if he is trying to catch up with them. He has promised to bring every one of their names home.",
     "model": "sandro", "about": "Charges in and swings wide.",
     "hp": 125, "damage": 11, "range": 2.8, "interval": 0.85, "speed": 4.7, "color": "#ff7a59", "skills": [
        skill("Cleave", "strike", 24, 5, range=3.5, radius=2.6),
        skill("Leap", "dash", 20, 7, range=4.5, radius=2.5),
        skill("Blood rune", "rage", 20, 14),
        skill("Earthquake", "nova", 55, 3, radius=6)]},
    {"name": "Rogue", "role": "Speed", "story": "Raised by thieves under the bazaar. She was hired to steal the crown first and turned the job down: the money was too good. Now she wants to know who paid, and why they paid in coins a thousand years old.",
     "model": "keti", "about": "Fast. Strikes and slips away.",
     "hp": 95, "damage": 7, "range": 2.3, "interval": 0.4, "speed": 5.4, "color": "#d38cff", "skills": [
        skill("Backstab", "strike", 30, 5, range=3, radius=1.6),
        skill("Shadow dash", "dash", 14, 5, range=4.5, radius=1.8),
        skill("Venom knives", "burn", 9, 7, range=10, radius=1),
        skill("Thousand cuts", "meteor", 11, 3, range=2, radius=3.5)]},
]

# Equipment. Four slots; rarity 0 common, 1 rare, 2 epic. Cost 0 means it only drops from monsters.
SLOTS = ["Weapon", "Armor", "Boots", "Charm"]

def item(name, slot, rarity, cost, text, **stats):
    return {"name": name, "slot": SLOTS.index(slot), "rarity": rarity, "cost": cost, "text": text, **stats}

ITEMS = [
    item("Iron blade", "Weapon", 0, 45, "+4 attack", damage=4),
    item("Rune staff", "Weapon", 1, 90, "+40% spell damage, +2 attack", skill=40, damage=2),
    item("Sun hammer", "Weapon", 2, 0, "+11 attack, +25% attack speed", damage=11, haste=25),
    item("Wagon mail", "Armor", 0, 40, "+35 health", hp=35),
    item("Dune plate", "Armor", 1, 85, "+75 health", hp=75),
    item("Curse ward", "Armor", 2, 0, "+140 health, +15% spell damage", hp=140, skill=15),
    item("Swift boots", "Boots", 0, 35, "+14% speed", speed=14),
    item("Jackal treads", "Boots", 1, 80, "+22% speed, +20 health", speed=22, hp=20),
    item("Storm steps", "Boots", 2, 0, "+30% speed, +20% attack speed", speed=30, haste=20),
    item("Hawk feather", "Charm", 0, 50, "+25% attack speed", haste=25),
    item("Ember ring", "Charm", 1, 95, "+30% spell damage, +3 attack", skill=30, damage=3),
    item("Heart of the pass", "Charm", 2, 0, "+60 health, +8 attack, +30% spells", hp=60, damage=8, skill=30),
    item("Bronze falcata", "Weapon", 0, 60, "+5 attack", model="Falcata", damage=5),
    item("Dha saber", "Weapon", 0, 70, "+3 attack, +12% attack speed", model="Dha", damage=3, haste=12),
    item("Desert scimitar", "Weapon", 1, 130, "+7 attack, +10% attack speed", model="Scimitar", damage=7, haste=10),
    item("Dusk katana", "Weapon", 1, 150, "+5 attack, +28% attack speed", model="Katana", damage=5, haste=28),
    item("Elven long blade", "Weapon", 1, 160, "+8 attack, +8% speed", model="ElvenSword", damage=8, speed=8),
    item("War hammer", "Weapon", 1, 140, "+10 attack, +30 health", model="Warhammer", damage=10, hp=30),
    item("Elven staff", "Weapon", 1, 140, "+50% spell damage, +2 attack", model="ElvenStaff", skill=50, damage=2),
    item("Moon glaive", "Weapon", 2, 300, "+13 attack, +12% attack speed", model="Glaive", damage=13, haste=12),
    item("Great axe", "Weapon", 2, 330, "+16 attack, +50 health", model="GreatAxe", damage=16, hp=50),
    item("Star sword", "Weapon", 2, 360, "+12 attack, +35% spells", model="MagicSword", damage=12, skill=35),
    item("Crystal sceptre", "Weapon", 2, 340, "+75% spell damage, +4 attack", model="GreatSceptre", skill=75, damage=4),
    item("Skull blade of Azhar", "Weapon", 2, 0, "+19 attack, +20% attack speed", model="SkullSword", damage=19, haste=20),
    item("Knight's trust", "Weapon", 2, 380, "+14 attack, +70 health", model="Trust", damage=14, hp=70),
    item("Tribal great blade", "Weapon", 2, 0, "+17 attack, +12% speed", model="Tribal", damage=17, speed=12),
    item("Raider axe", "Weapon", 1, 120, "+8 attack, +20 health", model="AxeE", damage=8, hp=20),
    item("Woodsman's axe", "Weapon", 0, 55, "+4 attack, +15 health", model="AxeA", damage=4, hp=15),
]

ENEMIES = [
    {"name": "Sand imp", "tier": 1, "hp": 158, "atk": 33, "style": "attacker", "speed": 3.4, "model": "jackal"},
    {"name": "Puglin raider", "tier": 1, "hp": 192, "atk": 36, "style": "raider", "speed": 2.6, "model": "bandit"},
    {"name": "Sand wraith", "tier": 1, "hp": 166, "atk": 30, "style": "shaman", "speed": 2.2, "model": "wraith"},
    {"name": "Stone golem", "tier": 2, "hp": 624, "atk": 74, "style": "brute", "speed": 1.9, "model": "golem"},
    {"name": "Raid captain", "tier": 2, "hp": 499, "atk": 59, "style": "raider", "speed": 2.7, "model": "captain"},
    {"name": "Dune wolf", "tier": 1, "hp": 132, "atk": 29, "style": "attacker", "speed": 4.1, "model": "wolf"},
    {"name": "The Curse Bearer", "tier": 3, "hp": 2163, "atk": 80, "style": "boss", "speed": 2.1, "model": "boss"},
    {"name": "Cave troll", "tier": 2, "hp": 560, "atk": 66, "style": "brute", "speed": 2.3, "model": "troll"},
    {"name": "Cursed knight", "tier": 2, "hp": 540, "atk": 62, "style": "raider", "speed": 2.6, "model": "knight"},
]

# Each choice costs something. supplies, wagon, heal (% of max), maxhp, power
def choice(text, supplies=0, wagon=0, heal=0, maxhp=0, power=0):
    return {"text": text, "supplies": supplies, "wagon": wagon, "heal": heal, "maxhp": maxhp, "power": power}

EVENTS = [
    {"title": "A stranger by the road", "text": "An old man asks for bread. His eyes reflect no light.", "choices": [
        choice("Share your food (-2 food, +2 power)", supplies=-2, power=2), choice("Drive past (nothing happens)")]},
    {"title": "Broken axle", "text": "The lead wagon groans. Night is close.", "choices": [
        choice("Repair properly (-1 food, +25 wagon)", supplies=-1, wagon=25), choice("Push on (-15 wagon, everyone rests +20%)", wagon=-15, heal=20)]},
    {"title": "The burning shrine", "text": "Something valuable glints inside the flames.", "choices": [
        choice("Go in (-30% health, +3 power)", heal=-30, power=3), choice("Pray outside (+15% health)", heal=15)]},
    {"title": "Armour or speed", "text": "The pass is narrow. The wagons are too heavy.", "choices": [
        choice("Strip the armour (-25 wagon, +3 food)", wagon=-25, supplies=3), choice("Keep it, ration food (-2 food)", supplies=-2)]},
    {"title": "The abandoned camp", "text": "Warm coals. Full sacks. No people.", "choices": [
        choice("Take everything (+4 food, -10 max health)", supplies=4, maxhp=-10), choice("Take only one sack (+1 food)", supplies=1)]},
    {"title": "Night of whispers", "text": "The curse speaks to you by name.", "choices": [
        choice("Listen (+2 power, -12 max health)", power=2, maxhp=-12), choice("Burn oil until dawn (-1 food, +25% health)", supplies=-1, heal=25)]},
]
