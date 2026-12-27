// CURSED CARAVAN core (C++20): a real-time co-op battle simulation at 30 steps per second:
// momentum and knockback, flying projectiles, solid obstacles, pickups and timed spell zones.
// Deterministic and allocation-free. The same .wasm runs in the phone (solo) and on the
// server (multiplayer), so the server is the single source of truth.
typedef unsigned int u32;
#define API(name) extern "C" __attribute__((export_name(#name)))
#include "noise.h"
#include "normalmap.h"
#include "grow.h"
#include "maps.h"

// the compiler zeroes structures with memset, and there is no C library here
extern "C" void *memset(void *p, int v, __SIZE_TYPE__ n) {
    volatile unsigned char *b = (unsigned char *)p;
    while (n--) *b++ = (unsigned char)v;
    return p;
}
extern "C" void *memcpy(void *d, const void *s, __SIZE_TYPE__ n) {
    volatile unsigned char *a = (unsigned char *)d;
    const unsigned char *b = (const unsigned char *)s;
    while (n--) *a++ = *b++;
    return d;
}

namespace {
enum State { MAP, TRAVEL, BATTLE, EVENT, BOON, WON, LOST };
enum Effect { STRIKE_, SHOT_, VOLLEY, BOLT, NOVA, HEAL, HEAL_ALL, SHIELD_ALL, DASH, TAUNT, METEOR, RAGE, BURN_ };
enum Style { ATTACKER, RAIDER, BRUTE, SHAMAN, BOSS };
enum Node { FIGHT, ELITE, STORY, CAMP, FINAL };
enum Fx { HIT = 1, HEALED, SHIELDED, DIED, WAGON_HIT, BURNED, STUNNED, SHOT, SWING, SLAM, REVIVED, CAST, PICKUP, BOOM, BOUGHT };
enum Proj { ARROW, ORB, FIRE, KNIFE, HEX };
constexpr int HZ = 30, DAYS = 6, SEATS = 3, TYPES = 8, MAX_FOES = 26, MAX_SKILLS = 4 * TYPES, MAX_KINDS = 16, MAX_EVENTS = 16,
              MAX_ITEMS = 40, MAX_OBST = 24, MAX_DROPS = 16, MAX_PROJ = 32, MAX_ZONES = 8, MAX_FX = 128, SNAP = 965, GEAR = 4, BAG = 16, CAMPS = 13, QUESTS = 10, MAX_SOLID = 1000;
constexpr float DT = 1.0f / HZ;

struct Kind { int hp, damage; float range; int interval; float speed; } kinds[TYPES];
struct Skill { int effect, power, cooldown; float range, radius; } skills[MAX_SKILLS];
struct Type { int tier, hp, atk, style; float speed; } types[MAX_KINDS];
struct Item { int cost, damage, hp, speed, skill, haste, slot, rarity; } items[MAX_ITEMS];
struct Choice { int supplies, wagon, heal, maxhp, power; } events[MAX_EVENTS][2];
int typeCount, eventCount, itemCount, heroTypes;

struct Hero {
    float x, z, vx, vz, fx, fz, ix, iz;       // position, knockback velocity, facing, player's stick
    int type, hp, max, shield, shieldTime, attack, cd[4], swing, moving, revive, down, human, held, ult, rage, haste, gold, gear[GEAR], bag[BAG], potions, drink, run, keen, combo, comboTime, safe, roll, calm, duel;   // duel: rival's seat + 1
} heroes[SEATS];
struct Foe {
    float x, z, vx, vz, fx, fz, ax, az, radius;
    int on, type, hp, max, stun, burn, windup, total, cool, value, strikes, id;
    int camp, awake;
    float hx, hz;
    int hate;                                 // seat + 1 of whoever hurt it last
} foes[MAX_FOES];
struct Obstacle { float x, z, r; int kind; } obstacles[MAX_OBST];
struct Drop { int on; float x, z; int kind; } drops[MAX_DROPS];
struct Bullet { int on, kind, side, owner, damage, life, burn, hitMask; float x, z, vx, vz, splash, knock; } bullets[MAX_PROJ];
struct Zone { int on, kind, owner, damage, delay, hits, stun; float x, z, r, knock; } zones[MAX_ZONES];

int openMap, lives, bossOut, campTimer[CAMPS];
// the open map comes from content/map.py
struct Solid { float x, z, r; } solids[MAX_SOLID];
struct Camp { float x, z; int region, type, elite; } camps[CAMPS];
struct Quest { float x, z; int region, need, gold, potions, item, kind, other; float tx, tz; } quests[QUESTS];   // kind: 0 fight, 1 go there, 2 open chests, 3 win a duel
int solidCount, questStep, questOn, questCount;
// water you cannot wade into, the one bridge across it, and treasure chests hidden around the map
struct Pool { float x, z, r; } pools[6]; int poolCount;
struct Bridge { float x0, x1, z, half; } bridge;
struct Gate { float x, z; } gates[8]; int gateCount;             // old stone circles: step from one to another
struct Chest { float x, z; int gold, item; } chests[16]; int chestCount; u32 chestsOpen;
int state, day, supplies, wagon, power, eventId, nodes[2], boons[3], kills, tick, taunt, tauntTime, nextId, obstacleCount;
float goalX, goalZ, wagonX, wagonZ;
u32 rng, fxRng = 9, used;                      // particles have their own generator
int snap[SNAP], fx[MAX_FX * 4], fxCount;

int next(u32 &r, int n) { r ^= r << 13; r ^= r >> 17; r ^= r << 5; return (int)(r % (u32)n); }
int rnd(int n) { return next(rng, n); }
int sparkle(int n) { return next(fxRng, n); }
int lo(int a, int b) { return a < b ? a : b; }
int hi(int a, int b) { return a > b ? a : b; }
float clampf(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
float length(float x, float z) { return __builtin_sqrtf(x * x + z * z); }
float dist(float ax, float az, float bx, float bz) { return length(ax - bx, az - bz); }

void note(int type, int side, int index, int value) {
    if (fxCount >= MAX_FX) return;
    int *f = fx + 4 * fxCount++;
    f[0] = type; f[1] = side; f[2] = index; f[3] = value;
}
float absf(float v) { return v < 0 ? -v : v; }
bool alive(int h) { return heroes[h].hp > 0; }
bool anyHero() { return alive(0) || alive(1) || alive(2); }
bool foeAlive(int i) { return foes[i].on && foes[i].hp > 0; }
bool anyFoe() { for (int i = 0; i < MAX_FOES; i++) if (foeAlive(i)) return true; return false; }
int level() { return 1 + kills / 4; }

int bonus(int h, int Item::*stat) {
    int total = 0;
    for (int id : heroes[h].gear) if (id >= 0) total += items[id].*stat;
    return total;
}
int attackDamage(int h) {
    int d = kinds[heroes[h].type].damage + power + (level() - 1) + bonus(h, &Item::damage) + heroes[h].keen * 6;
    return heroes[h].rage > 0 ? d * 3 / 2 : d;
}
int skillDamage(int h, int base) {
    int d = (base + power * 2 + (level() - 1)) * (100 + bonus(h, &Item::skill)) / 100;
    return heroes[h].rage > 0 ? d * 3 / 2 : d;
}

int nearestFoe(float x, float z, float range) {
    int best = -1;
    float bestD = range;
    for (int i = 0; i < MAX_FOES; i++) {
        if (!foeAlive(i)) continue;
        float d = dist(x, z, foes[i].x, foes[i].z);
        if (d <= bestD) { best = i; bestD = d; }
    }
    return best;
}
void face(float &fx_, float &fz_, float dx, float dz) {
    float l = length(dx, dz);
    if (l > 0.001f) { fx_ = dx / l; fz_ = dz / l; }
}

// ---------- physics ----------
void push(float &vx, float &vz, float fromX, float fromZ, float x, float z, float force) {
    float dx = x - fromX, dz = z - fromZ, l = length(dx, dz);
    if (l < 0.001f) { dx = 0; dz = -1; l = 1; }
    vx += dx / l * force; vz += dz / l * force;
}
void wade(float &x, float &z) {                             // water stops walkers, the bridge carries them
    bool along = x > bridge.x0 && x < bridge.x1;
    float side = z - bridge.z, off = side < 0 ? -side : side;
    if (along && off < bridge.half) return;
    for (int pass = 0; pass < 2; pass++)
        for (int i = 0; i < poolCount; i++) {
            const Pool &p = pools[i];
            float dx = x - p.x, dz = z - p.z, d = length(dx, dz);
            if (d >= p.r || d < 0.0001f) continue;
            if (along && off < bridge.half + 0.8f) { z = bridge.z + (side > 0 ? bridge.half - 0.01f : 0.01f - bridge.half); return; }   // the hand rail
            x = p.x + dx / d * p.r; z = p.z + dz / d * p.r;
        }
    if (along && off < bridge.half + 0.6f && off >= bridge.half) z = bridge.z + (side > 0 ? bridge.half + 0.6f : -bridge.half - 0.6f);   // you climb it at its ends
}
void collide(float &x, float &z, float radius) {          // slide around solid things
    for (int i = 0; i < obstacleCount; i++) {
        const Obstacle &o = obstacles[i];
        float dx = x - o.x, dz = z - o.z, d = length(dx, dz), least = o.r + radius;
        if (d < least && d > 0.0001f) { x = o.x + dx / d * least; z = o.z + dz / d * least; }
    }
    if (openMap)
        for (int i = 0; i < solidCount; i++) {                 // houses, walls, rocks
            const Solid &o = solids[i];
            float dx = x - o.x, dz = z - o.z, least = o.r + radius;
            if (dx > least || dx < -least || dz > least || dz < -least) continue;
            float d = length(dx, dz);
            if (d < least && d > 0.0001f) { x = o.x + dx / d * least; z = o.z + dz / d * least; }
        }
    if (openMap) wade(x, z);
}
// which way round: the nearest solid thing just ahead turns the walker to one side
void steer(float x, float z, float &ix, float &iz, float side) {
    for (int i = 0; i < solidCount; i++) {
        const Solid &o = solids[i];
        float dx = x + ix * 1.8f - o.x, dz = z + iz * 1.8f - o.z;
        if (dx * dx + dz * dz < (o.r + 0.5f) * (o.r + 0.5f)) { float ax = ix; ix = ix * 0.3f - iz * side; iz = iz * 0.3f + ax * side; return; }
    }
}
void glide(float &x, float &z, float &vx, float &vz) {    // momentum that friction eats away
    x += vx * DT; z += vz * DT;
    vx *= 0.85f; vz *= 0.85f;
}

void drop(float x, float z, int kind) {
    for (Drop &d : drops)
        if (!d.on) { d = {1, x, z, kind}; return; }
}
// ---------- equipment: four slots and a small bag, like an online role game ----------
void wear(int h, int id) {                       // put an item on, adjusting health for what comes off
    Hero &me = heroes[h];
    int &slot = me.gear[items[id].slot];
    int change = items[id].hp - (slot >= 0 ? items[slot].hp : 0);
    slot = id; me.max += change;
    if (me.hp > 0) me.hp = hi(1, lo(me.max, me.hp + change));
}
bool stash(int h, int id) {
    for (int &b : heroes[h].bag) if (b < 0) { b = id; return true; }
    return false;
}
void gain(int h, int id) {                       // an upgrade is worn at once, anything else goes in the bag
    Hero &me = heroes[h];
    int old = me.gear[items[id].slot];
    if (old < 0 || items[id].rarity > items[old].rarity) { wear(h, id); if (old >= 0 && !stash(h, old)) me.gold += 10 + items[old].rarity * 15; }
    else if (!stash(h, id)) me.gold += 10 + items[id].rarity * 15;
}
int lootFor(int tier) {                          // stronger monsters leave rarer things
    int roll = rnd(100), want = tier > 1 ? (roll < 45 ? 2 : 1) : (roll < 8 ? 2 : roll < 32 ? 1 : 0);
    int id = rnd(itemCount), guard = 0;
    while (items[id].rarity != want && guard++ < 80) id = rnd(itemCount);
    return id;
}
void charge(int h, int amount) { if (h >= 0 && h < SEATS) heroes[h].ult = lo(100, heroes[h].ult + amount); }

void hurtFoe(int i, int amount, int by) {
    Foe &f = foes[i];
    if (!foeAlive(i)) return;
    charge(by, hi(1, amount / 3));
    if (by >= 0) {                                                // it turns on whoever hurt it, and so does its pack
        f.hate = by + 1; f.awake = 1; if (f.cool > 10) f.cool = 10;
        if (openMap) for (Foe &o : foes) if (o.on && o.hp > 0 && !o.awake && dist(o.x, o.z, f.x, f.z) < 14.0f) { o.awake = 1; o.hate = by + 1; }
    }
    f.hp = hi(0, f.hp - amount);
    note(HIT, 1, i, amount);
    if (f.hp == 0) {
        kills++; f.windup = 0;
        if (openMap && questOn && quests[questStep].kind == 0 && questCount < quests[questStep].need && f.camp >= 0 && camps[f.camp].region == quests[questStep].region) questCount++;
        for (Hero &h : heroes) h.gold += types[f.type].tier == 1 ? 9 : 22;
        if (openMap) {
            int tier = types[f.type].tier;
            if (tier == 2 || rnd(100) < 34) drop(f.x, f.z, 10 + lootFor(tier));
            else if (rnd(100) < 60) drop(f.x, f.z, rnd(100) < 60 ? 0 : 1 + rnd(3));
        } else if (rnd(100) < 40) drop(f.x, f.z, rnd(4));
        note(DIED, 1, i, 0);
    }
}
void knockFoe(int i, float fromX, float fromZ, float force) {
    Foe &f = foes[i];
    if (!foeAlive(i) && !(f.on && f.hp == 0)) return;
    float weight = types[f.type].style == BOSS ? 0.15f : types[f.type].tier == 2 ? 0.45f : 1.0f;
    push(f.vx, f.vz, fromX, fromZ, f.x, f.z, force * weight);
}
void heal(int h, int amount) {
    if (!alive(h)) return;
    heroes[h].hp = lo(heroes[h].max, heroes[h].hp + amount);
    note(HEALED, 0, h, amount);
}
bool rivals(int a, int b) { return a >= 0 && b >= 0 && a < SEATS && b < SEATS && a != b && heroes[a].duel == b + 1 && heroes[b].duel == a + 1; }
int rivalOf(int h) { int o = heroes[h].duel - 1; return rivals(h, o) && alive(o) ? o : -1; }
void hurtHero(int h, int amount) {
    Hero &me = heroes[h];
    if (me.hp <= 0 || me.safe > 0) return;                        // a dodge avoids everything
    me.calm = 0;
    int blocked = lo(me.shield, amount);
    me.shield -= blocked; amount -= blocked;
    me.hp = hi(0, me.hp - amount);
    charge(h, amount / 4);
    if (amount) note(HIT, 0, h, amount);
    if (me.hp == 0) { me.down = (openMap ? 8 : 14) * HZ; me.revive = 0; me.shield = 0; me.rage = me.haste = 0; note(DIED, 0, h, 0); }
}
// a duel is friendly: it ends at one health point, the winner takes the purse
void advance(int kind) {                          // one step further in a task of this kind
    if (openMap && questOn && questStep < QUESTS && quests[questStep].kind == kind && questCount < quests[questStep].need) questCount++;
}
void hurtRival(int h, int by, int amount, float force) {
    Hero &me = heroes[h];
    if (!rivals(h, by) || me.hp <= 0 || me.safe > 0) return;
    amount = hi(1, amount * 3 / 2);                             // health is high out here, so blows count for more
    push(me.vx, me.vz, heroes[by].x, heroes[by].z, me.x, me.z, force * 0.6f);
    if (me.hp + me.shield > amount) { hurtHero(h, amount); return; }
    me.duel = heroes[by].duel = 0; me.shield = 0; me.hp = me.max / 2; heroes[by].hp = heroes[by].max;
    heroes[by].gold += 40;
    advance(3);
    note(REVIVED, 0, by, heroes[by].hp); note(BOUGHT, 0, by, -2);
}
void revive(int h, int percent) {
    Hero &me = heroes[h];
    me.hp = hi(1, me.max * percent / 100); me.revive = 0; me.down = 0;
    note(REVIVED, 0, h, me.hp);
}

void shoot(int side, int owner, int kind, float x, float z, float dx, float dz, float speed, int damage, float range, float splash, float knock, int burn) {
    for (Bullet &b : bullets) {
        if (b.on) continue;
        float l = length(dx, dz);
        if (l < 0.001f) { dx = 0; dz = -1; l = 1; }
        b = {1, kind, side, owner, damage, (int)(range / speed * HZ) + 1, burn, 0, x, z, dx / l * speed, dz / l * speed, splash, knock};
        return;
    }
}
void area(int owner, float x, float z, float radius, int damage, float knock, int stun) {
    if (owner >= 0) { int o = rivalOf(owner); if (o >= 0 && damage > 0 && dist(x, z, heroes[o].x, heroes[o].z) <= radius + 0.5f) hurtRival(o, owner, damage, knock); }
    for (int i = 0; i < MAX_FOES; i++) {
        if (!foeAlive(i) || dist(x, z, foes[i].x, foes[i].z) > radius + 0.5f) continue;
        if (stun) { foes[i].stun = types[foes[i].type].style == BOSS ? stun / 4 : stun; foes[i].windup = 0; note(STUNNED, 1, i, 0); }
        knockFoe(i, x, z, knock);
        hurtFoe(i, damage, owner);
    }
}
void explode(Bullet &b) {
    b.on = 0;
    note(BOOM, b.side, (int)(&b - bullets), b.kind);
    area(b.owner, b.x, b.z, b.splash, b.damage, b.knock, 0);
}
void moveBullets() {
    for (Bullet &b : bullets) {
        if (!b.on) continue;
        b.x += b.vx * DT; b.z += b.vz * DT;
        bool done = --b.life <= 0;
        for (int i = 0; i < obstacleCount; i++) done |= dist(b.x, b.z, obstacles[i].x, obstacles[i].z) < obstacles[i].r;
        if (openMap) for (int i = 0; i < solidCount; i++) done |= dist(b.x, b.z, solids[i].x, solids[i].z) < solids[i].r * 0.8f;
        if (b.side == 0) {
            int o = rivalOf(b.owner);
            if (!done && o >= 0 && dist(b.x, b.z, heroes[o].x, heroes[o].z) < 0.8f) { if (b.splash <= 0) hurtRival(o, b.owner, b.damage, b.knock); done = true; }
            for (int i = 0; i < MAX_FOES && !done; i++) {
                if (!foeAlive(i) || dist(b.x, b.z, foes[i].x, foes[i].z) > 0.8f) continue;
                if (b.splash > 0) done = true;
                else {
                    knockFoe(i, b.x - b.vx, b.z - b.vz, b.knock);
                    if (b.burn) foes[i].burn = b.burn;
                    hurtFoe(i, b.damage, b.owner);
                    b.on = 0; done = true;
                }
            }
            if (done && b.on) { if (b.splash > 0) explode(b); else b.on = 0; }
        } else {
            for (int h = 0; h < SEATS && !done; h++)
                if (alive(h) && dist(b.x, b.z, heroes[h].x, heroes[h].z) < 0.6f) {
                    push(heroes[h].vx, heroes[h].vz, b.x - b.vx, b.z - b.vz, heroes[h].x, heroes[h].z, b.knock);
                    hurtHero(h, b.damage); done = true;
                }
            if (!done && wagon > 0 && dist(b.x, b.z, wagonX, wagonZ) < 1.3f) { wagon = hi(0, wagon - b.damage); note(WAGON_HIT, 0, 0, b.damage); done = true; }
            if (done) b.on = 0;
        }
    }
}
void zone(int kind, int owner, float x, float z, float r, int damage, int delay, int hits, float knock, int stun) {
    for (Zone &q : zones)
        if (!q.on) { q = {1, kind, owner, damage, delay, hits, stun, x, z, r, knock}; return; }
}
void moveZones() {
    for (Zone &q : zones) {
        if (!q.on || --q.delay > 0) continue;
        note(SLAM, 2, (int)(&q - zones), (int)(q.r * 100));
        area(q.owner, q.x, q.z, q.r, q.damage, q.knock, q.stun);
        if (--q.hits <= 0) q.on = 0;
        else q.delay = HZ / 5;
    }
}

// ---------- battle setup ----------
void clearField() {
    for (Foe &f : foes) f = {};
    for (Bullet &b : bullets) b = {};
    for (Zone &q : zones) q = {};
    for (Drop &d : drops) d = {};
}
void buildArena() {                              // a different layout and scenery every day
    static const float spots[8][2] = {{-4.6f, -3.0f}, {4.8f, -4.2f}, {-2.8f, -10.5f}, {3.4f, -11.0f}, {-6.2f, -7.0f}, {6.3f, -8.5f}, {0.6f, -4.6f}, {5.6f, 1.5f}};
    int kind = day >= 6 ? 2 : day >= 4 ? 1 : 0;   // rocks, ruined pillars, cursed crystals
    obstacleCount = 0;
    for (int i = 0; i < 8; i++) {
        if (rnd(100) >= 45 + day * 4) continue;
        obstacles[obstacleCount++] = {goalX + spots[i][0] + (rnd(100) - 50) * 0.01f, goalZ + spots[i][1], 0.75f + rnd(40) * 0.01f, kind};
    }
}
void startBattle(int tier, int count) {
    state = BATTLE; taunt = -1;
    clearField();
    for (int i = 0; i < count; i++) {
        int want = tier == 3 ? (i ? 1 : 3) : tier == 2 ? (i ? 1 : 2) : 1;
        int pick = rnd(typeCount), guard = 0;
        while (types[pick].tier != want && guard++ < 64) pick = rnd(typeCount);
        int hp = types[pick].hp * (100 + (day - 1) * 8) / 100;
        float x = count == 1 ? goalX : goalX - 4.0f + 8.0f * i / (count - 1);
        if (tier == 3) x = goalX + (i == 0 ? 0.0f : i == 1 ? -4.0f : 4.0f);
        foes[i] = {x, goalZ - 9.0f - rnd(20) * 0.1f, 0, 0, 0, 1, 0, 0, 0, 1, pick, hp, hp, 0, 0, 0, 0, HZ + rnd(HZ), 0, 0, nextId++};
    }
    wagonX = goalX - 3.0f; wagonZ = goalZ + 5.0f;
    drop(goalX + (rnd(2) ? 5.5f : -5.5f), goalZ - 1.0f, rnd(4));
    for (Hero &h : heroes) { h.shield = 0; h.attack = 0; h.vx = h.vz = 0; h.rage = h.haste = 0; for (int &c : h.cd) c = 0; }
}

void offer() {
    state = MAP;
    if (day == DAYS) { nodes[0] = nodes[1] = FINAL; return; }
    nodes[0] = day >= 3 && rnd(3) == 0 ? ELITE : FIGHT;
    nodes[1] = rnd(4) == 0 ? CAMP : STORY;
}
void rollBoons() {
    state = BOON;
    for (int i = 0; i < 3; i++) {
        bool again = true;
        while (again) {
            boons[i] = rnd(5);
            again = false;
            for (int j = 0; j < i; j++) again |= boons[j] == boons[i];
        }
    }
}
void nextDay() {
    day++;
    if (supplies > 0) supplies--;
    else for (Hero &h : heroes) if (h.hp > 0) h.hp = hi(1, h.hp - h.max * 15 / 100);
    offer();
}
int leader() {
    for (int h = 0; h < SEATS; h++) if (heroes[h].human && alive(h)) return h;
    for (int h = 0; h < SEATS; h++) if (alive(h)) return h;
    return 0;
}
void arrive() {
    int n = nodes[0];
    for (int h = 0; h < SEATS; h++) {
        heroes[h].x = goalX + (h - 1) * 2.0f; heroes[h].z = goalZ + (h == 1 ? 0.8f : 0.2f);
        heroes[h].fx = 0; heroes[h].fz = -1; heroes[h].moving = 0;
    }
    wagonX = goalX - 3.0f; wagonZ = goalZ + 5.0f;
    buildArena();
    if (n == FINAL) startBattle(3, 3);
    else if (n == ELITE) startBattle(2, 3);
    else if (n == FIGHT) startBattle(1, day < 3 ? 3 : 4);
    else if (n == CAMP) {
        for (int h = 0; h < SEATS; h++) { if (!alive(h)) revive(h, 35); heal(h, heroes[h].max / 3); }
        wagon = lo(100, wagon + 10);
        nextDay();
    } else {
        state = EVENT;
        if (used == (1u << eventCount) - 1) used = 0;
        do eventId = rnd(eventCount); while (used & (1u << eventId));
        used |= 1u << eventId;
    }
}

// ---------- the four abilities of every hero; slot 3 is the mega attack ----------
bool cast(int h, int k) {
    if (state != BATTLE || h < 0 || h >= SEATS || k < 0 || k > 3) return false;
    Hero &me = heroes[h];
    const Skill &s = skills[me.type * 4 + k];
    if (me.hp <= 0 || me.cd[k] > 0 || (k == 3 && me.ult < 100)) return false;
    int dmg = skillDamage(h, s.power);
    float reach = s.range > 0 ? s.range : 6.0f;
    int target = nearestFoe(me.x, me.z, reach);
    bool needs = s.effect == STRIKE_ || s.effect == SHOT_ || s.effect == VOLLEY || s.effect == BOLT || s.effect == METEOR || s.effect == BURN_;
    int rival = rivalOf(h);
    if (rival >= 0 && dist(me.x, me.z, heroes[rival].x, heroes[rival].z) > reach) rival = -1;
    if (needs && target < 0 && rival < 0) return false;          // nobody in reach: keep the skill
    float aimX = rival >= 0 ? heroes[rival].x : target >= 0 ? foes[target].x : me.x, aimZ = rival >= 0 ? heroes[rival].z : target >= 0 ? foes[target].z : me.z;
    if (needs) face(me.fx, me.fz, aimX - me.x, aimZ - me.z);
    switch (s.effect) {
        case STRIKE_: area(h, me.x + me.fx * 1.4f, me.z + me.fz * 1.4f, s.radius, dmg, 7, 0); if (s.radius >= 2) area(h, me.x, me.z, 1.2f, 0, 0, HZ); break;
        case SHOT_: shoot(0, h, ARROW, me.x, me.z, me.fx, me.fz, 24, dmg, reach, 0, 9, 0); break;
        case BURN_:
            if (s.radius > 0)                                    // a fan of three
                for (int i = -1; i <= 1; i++) shoot(0, h, KNIFE, me.x, me.z, me.fx - me.fz * 0.28f * i, me.fz + me.fx * 0.28f * i, 17, dmg, reach, 0, 2, 4 * HZ);
            else shoot(0, h, FIRE, me.x, me.z, me.fx, me.fz, 18, dmg, reach, 0, 3, 4 * HZ);
            break;
        case BOLT: shoot(0, h, ORB, me.x, me.z, me.fx, me.fz, 13, dmg, reach, s.radius, 8, 0); break;
        case VOLLEY: zone(0, h, aimX, aimZ, s.radius, dmg, HZ / 2, 3, 2, 0); break;
        case METEOR:
            if (s.range < 3) zone(2, h, me.x, me.z, s.radius, dmg, HZ / 6, 8, 2.5f, 0);      // a whirl of blades around you
            else if (k == 3) zone(1, h, aimX, aimZ, s.radius, dmg, HZ, 1, 14, HZ);
            else zone(1, h, aimX, aimZ, s.radius, dmg, HZ * 3 / 4, 1, 9, 0);
            break;
        case NOVA: area(h, me.x, me.z, s.radius, dmg, k == 3 ? 15.0f : 9.0f, k == 3 || s.power < 12 ? HZ * 3 / 2 : 0); note(SLAM, 0, h, (int)(s.radius * 100)); break;
        case HEAL: {
            int worst = -1, miss = 0;
            for (int i = 0; i < SEATS; i++) if (alive(i) && heroes[i].max - heroes[i].hp > miss && dist(me.x, me.z, heroes[i].x, heroes[i].z) <= s.range) { worst = i; miss = heroes[i].max - heroes[i].hp; }
            if (worst < 0) return false;
            heal(worst, dmg);
            break;
        }
        case HEAL_ALL:
            for (int i = 0; i < SEATS; i++) { if (k == 3 && !alive(i)) revive(i, 50); if (dist(me.x, me.z, heroes[i].x, heroes[i].z) <= s.radius) heal(i, dmg); }
            break;
        case SHIELD_ALL:
            for (int i = 0; i < SEATS; i++) if (alive(i) && dist(me.x, me.z, heroes[i].x, heroes[i].z) <= s.radius) { heroes[i].shield = dmg; heroes[i].shieldTime = 6 * HZ; note(SHIELDED, 0, i, dmg); }
            area(h, me.x, me.z, 4.5f, dmg / 2, 14, 0); note(SLAM, 0, h, 450);
            break;
        case DASH: {                                              // a burst of speed; negative range leaps away
            float way = s.range < 0 ? -1.0f : 1.0f, force = (s.range < 0 ? -s.range : s.range) * 4.6f;
            me.vx += me.fx * way * force; me.vz += me.fz * way * force;
            if (s.power > 0) zone(3, h, me.x + me.fx * s.range * way, me.z + me.fz * s.range * way, s.radius, dmg, HZ / 4, 1, 7, 0);
            break;
        }
        case TAUNT: taunt = h; tauntTime = 5 * HZ; me.shield += s.power; me.shieldTime = 5 * HZ; note(SHIELDED, 0, h, s.power); break;
        case RAGE: me.rage = 7 * HZ; me.haste = 7 * HZ; me.shield += s.power; me.shieldTime = 7 * HZ; break;
    }
    note(CAST, 0, h, k);
    me.cd[k] = s.cooldown;
    if (k == 3) me.ult = 0;
    me.swing = HZ / 2;
    return true;
}

void bot(int h) {
    Hero &me = heroes[h];
    me.ix = me.iz = 0; me.held = 0;
    { int l = leader(); me.run = openMap && l != h && heroes[l].human && dist(me.x, me.z, heroes[l].x, heroes[l].z) > 4.0f; }
    if (state == TRAVEL) {
        int l = leader();
        float tx = goalX, tz = goalZ;
        if (heroes[l].human && l != h) { tx = heroes[l].x + (h == 1 ? -1.6f : 1.6f); tz = heroes[l].z + 1.6f; }
        float d = dist(me.x, me.z, tx, tz);
        if (d > 0.6f) { me.ix = (tx - me.x) / d; me.iz = (tz - me.z) / d; }
        return;
    }
    if (state != BATTLE) return;
    for (const Foe &f : foes) {                      // step out of an announced strike (not always)
        if (!f.on || f.hp <= 0 || f.windup <= 0 || f.windup > HZ * 3 / 5) continue;
        float d = dist(me.x, me.z, f.ax, f.az);
        if (d < f.radius + 0.3f && (f.id + h + f.strikes) % 3) {
            me.ix = d > 0.05f ? (me.x - f.ax) / d : 1; me.iz = d > 0.05f ? (me.z - f.az) / d : 0;
            return;
        }
    }
    int foe = rivalOf(h);
    if (foe >= 0) {                                               // a friendly duel with a player
        const Hero &o = heroes[foe];
        float d = dist(me.x, me.z, o.x, o.z), want = o.calm > 2 * HZ ? 1.6f : kinds[me.type].range * 0.8f;      // a wall between them: come closer
        if (d > want) { me.ix = (o.x - me.x) / d; me.iz = (o.z - me.z) / d; steer(me.x, me.z, me.ix, me.iz, tick / (4 * HZ) % 2 ? 1.0f : -1.0f); }
        else if (tick / HZ % 3 == h) { me.ix = -(o.z - me.z) / d * 0.6f; me.iz = (o.x - me.x) / d * 0.6f; }
        me.held = 1;
        if (tick % HZ == 0) for (int k = 3; k >= 0; k--) if (cast(h, k)) break;
        return;
    }
    int t = nearestFoe(me.x, me.z, openMap ? 12.0f : 60.0f);
    if (openMap) {
        if (me.hp * 100 < me.max * 40 && me.potions > 0 && me.drink == 0) { me.potions--; me.drink = 4 * HZ; heal(h, me.max * 2 / 5); }
        int l = leader();
        if (l != h && heroes[l].human) {
            float d = dist(me.x, me.z, heroes[l].x, heroes[l].z);
            if (d > 40.0f) { me.x = heroes[l].x + h - 1; me.z = heroes[l].z + 1.5f; }
            if (d > 9.0f || (t < 0 && d > 2.6f)) { me.ix = (heroes[l].x - me.x) / d; me.iz = (heroes[l].z - me.z) / d; steer(me.x, me.z, me.ix, me.iz, 1.0f); me.held = 0; return; }
        }
        if (t < 0) {                                  // nothing close: an all-bot company goes hunting
            int far = heroes[l].human ? -1 : nearestFoe(heroes[l].x, heroes[l].z, 600);
            if (!heroes[l].human && bossOut)                        // the company marches on the castle
                for (int i = 0; i < MAX_FOES; i++) if (foeAlive(i) && types[foes[i].type].tier == 3) far = i;
            if (far >= 0) {
                float tx = foes[far].x, tz = foes[far].z;
                if ((tz < -141.0f) != (me.z < -141.0f) && (me.x > 2.5f || me.x < -2.5f || me.z > -130.0f || me.z < -150.0f)) { tx = 0; tz = me.z < -141.0f ? -147.0f : -132.0f; }
                if (me.z > -25.0f && absf(me.x) < 40.0f) { tx = 0; tz = absf(me.x) > 5.0f ? me.z : -30.0f; }          // out of town by the great gate
                float d = dist(me.x, me.z, tx, tz); if (d > 0.1f) { me.ix = (tx - me.x) / d; me.iz = (tz - me.z) / d; }
                steer(me.x, me.z, me.ix, me.iz, h == 1 ? -1.0f : 1.0f);
            }
            return;
        }
    }
    for (int i = 0; i < SEATS; i++) {                // help a fallen friend when it is safe enough
        if (i == h || alive(i) || (t >= 0 && dist(me.x, me.z, foes[t].x, foes[t].z) < 3.0f)) continue;
        float d = dist(me.x, me.z, heroes[i].x, heroes[i].z);
        if (d > 1.2f) { me.ix = (heroes[i].x - me.x) / d; me.iz = (heroes[i].z - me.z) / d; }
        return;
    }
    if (t < 0) return;
    float range = kinds[me.type].range;
    float d = dist(me.x, me.z, foes[t].x, foes[t].z), want = range * 0.85f;
    if (d > want) { me.ix = (foes[t].x - me.x) / d; me.iz = (foes[t].z - me.z) / d; }
    else if (range > 4 && d < 3.0f) { me.ix = (me.x - foes[t].x) / d; me.iz = (me.z - foes[t].z) / d; }
    if (d > want) {                                  // lean around anything solid in the way
        for (int i = 0; i < obstacleCount; i++)
            if (dist(me.x, me.z, obstacles[i].x, obstacles[i].z) < obstacles[i].r + 1.0f) { float ax = me.ix; me.ix -= me.iz * 0.9f; me.iz += ax * 0.9f; break; }
    }
    for (const Drop &q : drops)                      // grab a potion nearby when hurt
        if (q.on && q.kind == 0 && me.hp * 2 < me.max && dist(me.x, me.z, q.x, q.z) < 5) { float e = dist(me.x, me.z, q.x, q.z); if (e > 0.1f) { me.ix = (q.x - me.x) / e; me.iz = (q.z - me.z) / e; } }
    me.held = 1;
    if ((tick + h * 11) % (HZ / 2)) return;          // bots think twice a second, like slow fingers
    int hurt = 0; bool low = false, down = false;
    for (int i = 0; i < SEATS; i++) {
        if (!alive(i)) { down = true; continue; }
        if (heroes[i].hp * 100 < heroes[i].max * 70) hurt++;
        if (heroes[i].hp * 100 < heroes[i].max * 45) low = true;
    }
    for (int k = 3; k >= 0; k--) {
        int e = skills[me.type * 4 + k].effect;
        if (e == HEAL && !hurt) continue;
        if (e == HEAL_ALL && hurt < 2 && !down) continue;
        if ((e == SHIELD_ALL || e == TAUNT) && !low && hurt < 2) continue;
        if (e == NOVA && d > skills[me.type * 4 + k].radius) continue;
        if (e == DASH && (skills[me.type * 4 + k].range < 0 ? d > 3 : d < 3 || d > 7)) continue;
        if (cast(h, k)) break;
    }
}

void pickups(int h) {
    Hero &me = heroes[h];
    for (Drop &d : drops) {
        if (!d.on || dist(me.x, me.z, d.x, d.z) > 1.2f) continue;
        d.on = 0;
        if (d.kind >= 10) gain(h, d.kind - 10);
        else if (d.kind == 0 && openMap) me.potions = lo(9, me.potions + 1);
        else if (d.kind == 0) heal(h, me.max * 2 / 5);
        else if (d.kind == 1) me.rage = 10 * HZ;
        else if (d.kind == 2) me.haste = 10 * HZ;
        else me.ult = lo(100, me.ult + 45);
        note(PICKUP, 0, h, d.kind);
    }
}

void treasure(int h) {                                   // whoever reaches a chest opens it for the whole company
    for (int c = 0; c < chestCount; c++) {
        if ((chestsOpen >> c & 1) || dist(heroes[h].x, heroes[h].z, chests[c].x, chests[c].z) > 1.8f) continue;
        chestsOpen |= 1u << c;
        advance(2);
        for (int i = 0; i < SEATS; i++) { heroes[i].gold += chests[c].gold; heroes[i].potions = lo(9, heroes[i].potions + 1); }
        if (chests[c].item >= 0) stash(h, chests[c].item);
        note(PICKUP, 0, h, chests[c].item >= 0 ? 10 + chests[c].item : 4);
    }
}
void moveHeroes() {
    for (int h = 0; h < SEATS; h++) {
        Hero &me = heroes[h];
        if (!me.human) bot(h);
        const Kind &kind = kinds[me.type];
        if (me.swing > 0) me.swing--;
        if (me.attack > 0) me.attack--;
        if (me.rage > 0) me.rage--;
        if (me.haste > 0) me.haste--;
        if (me.comboTime > 0) me.comboTime--;
        if (me.safe > 0) me.safe--;
        if (me.roll > 0) me.roll--;
        if (me.duel) { int o = me.duel - 1; if (!alive(o) || !alive(h) || dist(me.x, me.z, heroes[o].x, heroes[o].z) > 32.0f) me.duel = 0; }
        if (openMap && me.hp > 0 && !me.duel && ++me.calm > 6 * HZ && tick % (HZ / 2) == 0) me.hp = lo(me.max, me.hp + hi(1, me.max / 40));   // breath comes back out of a fight
        if (me.shieldTime > 0 && --me.shieldTime == 0) me.shield = 0;
        for (int &c : me.cd) if (c > 0) c--;
        if (state == BATTLE && tick % HZ == 0) charge(h, 1);
        me.moving = 0;
        glide(me.x, me.z, me.vx, me.vz);
        if (me.hp > 0) {
            float l = length(me.ix, me.iz);
            if (l > 0.1f) {
                float k = l > 1 ? 1 / l : 1;
                float step = kind.speed * (100 + bonus(h, &Item::speed) + (me.haste > 0 ? 40 : 0)) / 100.0f * DT * (state == TRAVEL || (openMap && nearestFoe(me.x, me.z, 18.0f) < 0) ? 1.25f : 1.0f) * (me.run ? 1.6f : 1.0f);
                me.x += me.ix * k * step; me.z += me.iz * k * step;
                face(me.fx, me.fz, me.ix, me.iz);
                me.moving = 1;
            }
        }
        if (state == BATTLE) {
            collide(me.x, me.z, 0.45f);
            for (int i = 0; i < MAX_FOES; i++) {             // bodies are solid
                if (!foeAlive(i) || me.hp <= 0) continue;
                float dx = me.x - foes[i].x, dz = me.z - foes[i].z, d = length(dx, dz), least = types[foes[i].type].tier > 1 ? 1.4f : 0.95f;
                if (d < least && d > 0.001f) { me.x += dx / d * (least - d) * 0.6f; me.z += dz / d * (least - d) * 0.6f; }
            }
        }
        if (openMap) { me.x = clampf(me.x, -90.0f, 90.0f); me.z = clampf(me.z, -186.0f, 50.0f); }
        else {
            me.x = clampf(me.x, goalX - 7.5f, goalX + 7.5f);
            me.z = clampf(me.z, goalZ - 13.0f, state == TRAVEL ? goalZ + 22.0f : goalZ + 8.0f);
        }
        if (me.drink > 0) me.drink--;
        if (me.hp <= 0 || state != BATTLE) continue;
        pickups(h);
        if (openMap) treasure(h);
        if (!me.held || me.attack > 0) continue;
        int t = nearestFoe(me.x, me.z, kind.range), rival = rivalOf(h);
        if (rival >= 0 && dist(me.x, me.z, heroes[rival].x, heroes[rival].z) > kind.range + 0.3f) rival = -1;
        if (t < 0 && rival < 0) continue;
        float aimX = rival >= 0 ? heroes[rival].x : foes[t].x, aimZ = rival >= 0 ? heroes[rival].z : foes[t].z;
        face(me.fx, me.fz, aimX - me.x, aimZ - me.z);
        me.attack = kind.interval * 100 / (100 + bonus(h, &Item::haste) + (me.haste > 0 ? 30 : 0));
        me.swing = HZ / 3;
        me.combo = me.comboTime > 0 ? me.combo % 3 + 1 : 1;        // hit, hit, and a heavy third
        me.comboTime = me.attack + HZ * 2 / 3;
        bool heavy = me.combo == 3;
        int dmg = attackDamage(h) * (heavy ? 9 : 5) / 5;
        if (kind.range > 4) {                                  // ranged: something really flies
            shoot(0, h, kind.speed < 4.6f ? ORB : ARROW, me.x, me.z, me.fx, me.fz, heavy ? 26 : 20, dmg, kind.range + 2, 0, heavy ? 8 : 3, 0);
            note(SHOT, 0, h, me.combo);
        } else {                                               // melee: everything in the swing's arc
            note(SWING, 0, h, me.combo);
            if (heavy) { me.vx += me.fx * 5; me.vz += me.fz * 5; }     // the third one lunges
            if (rival >= 0) hurtRival(rival, h, dmg, heavy ? 9.0f : 3.5f);
            for (int i = 0; i < MAX_FOES; i++) {
                if (!foeAlive(i)) continue;
                float dx = foes[i].x - me.x, dz = foes[i].z - me.z, d = length(dx, dz);
                if (d > kind.range + 0.3f || (dx * me.fx + dz * me.fz) < d * (heavy ? 0.0f : 0.35f)) continue;
                knockFoe(i, me.x, me.z, heavy ? 9.0f : 3.5f);
                if (heavy && types[foes[i].type].tier == 1 && openMap) { foes[i].stun = HZ / 2; foes[i].windup = 0; }
                hurtFoe(i, dmg, h);
            }
        }
    }
    for (int h = 0; h < SEATS; h++) {
        Hero &me = heroes[h];
        if (me.hp > 0 || state != BATTLE) continue;
        bool helper = false;
        for (int i = 0; i < SEATS; i++) helper |= alive(i) && dist(me.x, me.z, heroes[i].x, heroes[i].z) < 1.8f;
        me.revive = helper ? me.revive + 1 : 0;
        if (me.revive >= 3 * HZ) revive(h, 40);
        else if (openMap) {                                       // back to the camp fire, while the company has lives
            if (me.down > 0) me.down--;
            if (me.down == 0 && lives > 0) { lives--; me.x = (h - 1) * 2.0f; me.z = bossOut ? -122.0f : 10.0f; me.vx = me.vz = 0; revive(h, 70); }
        } else if (--me.down <= 0 && anyHero()) revive(h, 30);
    }
}

void moveFoes() {
    for (int i = 0; i < MAX_FOES; i++) {
        Foe &f = foes[i];
        if (!f.on) continue;
        glide(f.x, f.z, f.vx, f.vz);                  // even the fallen slide and settle
        collide(f.x, f.z, 0.5f);
        if (openMap) {
            f.x = clampf(f.x, -90.0f, 90.0f); f.z = clampf(f.z, -186.0f, 50.0f);
            float dx = f.x, dz = f.z - 12.0f, d = length(dx, dz);            // nothing cursed may enter the town
            if (d < 40.0f && d > 0.01f) { f.x = dx / d * 40.0f; f.z = 12.0f + dz / d * 40.0f; }
        }
        else {
            f.x = clampf(f.x, goalX - 8.0f, goalX + 8.0f);
            f.z = clampf(f.z, goalZ - 14.0f, goalZ + 8.0f);
        }
        if (f.hp <= 0) continue;
        const Type &t = types[f.type];
        if (f.burn > 0 && --f.burn % HZ == 0) { note(BURNED, 1, i, 5); hurtFoe(i, 5, -1); if (f.hp <= 0) continue; }
        if (f.stun > 0) { f.stun--; continue; }
        if (f.windup > 0) {
            if (--f.windup) continue;
            if (t.style == SHAMAN) { shoot(1, i, HEX, f.x, f.z, f.ax - f.x, f.az - f.z, 9, f.value, 14, 0, 6, 0); continue; }
            note(SLAM, 1, i, (int)(f.radius * 100));
            for (int h = 0; h < SEATS; h++)
                if (dist(heroes[h].x, heroes[h].z, f.ax, f.az) <= f.radius + 0.2f) {
                    push(heroes[h].vx, heroes[h].vz, f.x, f.z, heroes[h].x, heroes[h].z, t.tier > 1 ? 13.0f : 5.0f);
                    hurtHero(h, f.value);
                }
            if (wagon > 0 && dist(wagonX, wagonZ, f.ax, f.az) <= f.radius) { wagon = hi(0, wagon - f.value); note(WAGON_HIT, 0, 0, f.value); }
            continue;
        }
        if (openMap) {
            float near_ = 1e9f;
            for (int h = 0; h < SEATS; h++) if (alive(h)) { float d = dist(f.x, f.z, heroes[h].x, heroes[h].z); if (d < near_) near_ = d; }
            if (near_ < 12.0f) f.awake = 1;
            if (f.awake && (near_ > 26.0f || dist(f.x, f.z, f.hx, f.hz) > 38.0f)) { f.awake = 0; f.hate = 0; f.hp = f.max; }
            if (!f.awake) {
                float d = dist(f.x, f.z, f.hx, f.hz);
                if (d > 0.5f) { face(f.fx, f.fz, f.hx - f.x, f.hz - f.z); f.x += f.fx * t.speed * DT; f.z += f.fz * t.speed * DT; }
                continue;
            }
        }
        if (f.cool > 0) f.cool--;
        int target = -1;
        float best = 1e9f;
        for (int h = 0; h < SEATS; h++) {
            if (!alive(h)) continue;
            float d = dist(f.x, f.z, heroes[h].x, heroes[h].z) + ((h + f.id) % 3) * 1.5f;
            if (d < best) { best = d; target = h; }
        }
        if (openMap && f.hate > 0 && alive(f.hate - 1) && dist(f.x, f.z, heroes[f.hate - 1].x, heroes[f.hate - 1].z) < best + 7.0f) target = f.hate - 1;
        if (tauntTime > 0 && taunt >= 0 && alive(taunt)) target = taunt;
        bool raid = !openMap && t.style == RAIDER && f.strikes % 3 == 1 && !(tauntTime > 0);
        if (target < 0 && !raid) continue;
        float tx = raid ? wagonX : heroes[target].x, tz = raid ? wagonZ : heroes[target].z;
        float d = dist(f.x, f.z, tx, tz);
        face(f.fx, f.fz, tx - f.x, tz - f.z);
        bool everyone = t.style == BOSS && f.strikes % 3 == 2;
        float reach = t.style == SHAMAN ? 9.0f : everyone ? 6.0f : t.style == BOSS ? 4.0f : 2.0f;
        if (d > reach) {
            float wx = f.fx, wz = f.fz;
            if (openMap) steer(f.x, f.z, wx, wz, (f.id & 1) ? 1.0f : -1.0f);
            float rush = openMap && d > reach + 2.0f ? 1.5f : 1.0f;       // they run at you
            f.x += wx * t.speed * rush * DT; f.z += wz * t.speed * rush * DT;
            for (int k = 0; k < obstacleCount; k++)
                if (dist(f.x, f.z, obstacles[k].x, obstacles[k].z) < obstacles[k].r + 0.9f) {
                    float side = (f.id & 1) ? 1.0f : -1.0f;
                    f.x += -f.fz * side * t.speed * DT; f.z += f.fx * side * t.speed * DT; break;
                }
            continue;
        }
        if (f.cool > 0) continue;
        f.total = f.windup = t.style == BRUTE ? HZ * 14 / 10 : everyone ? HZ * 8 / 5 : openMap && t.tier == 1 ? HZ * 6 / 10 : HZ * 9 / 10;
        f.radius = t.style == SHAMAN ? 0.7f : t.style == BRUTE ? 2.8f : everyone ? 6.0f : t.style == BOSS ? 3.0f : 1.5f;
        f.ax = everyone ? f.x : tx; f.az = everyone ? f.z : tz;
        f.value = (openMap ? t.atk * (120 + (level() - 1) * 4) / 100 : t.atk) + rnd(3) - 1;
        f.cool = f.total + (openMap ? HZ * 7 / 10 + rnd(HZ / 2) : HZ * 3 / 2 + rnd(HZ));
        f.strikes++;
        if (t.style == SHAMAN && f.strikes % 3 == 0)
            for (int k = 0; k < MAX_FOES; k++) if (foeAlive(k)) { foes[k].hp = lo(foes[k].max, foes[k].hp + 6); note(HEALED, 1, k, 6); }
    }
    for (int i = 0; i < MAX_FOES; i++)
        for (int k = i + 1; k < MAX_FOES; k++) {
            if (!foeAlive(i) || !foeAlive(k)) continue;
            float dx = foes[k].x - foes[i].x, dz = foes[k].z - foes[i].z, d = length(dx, dz);
            if (d >= 1.5f) continue;
            float px = d > 0.01f ? dx / d : 1, pz = d > 0.01f ? dz / d : 0, p = (1.5f - d) * 0.5f;
            foes[i].x -= px * p; foes[i].z -= pz * p; foes[k].x += px * p; foes[k].z += pz * p;
        }
}

void equip(int h, int type) {
    Hero &me = heroes[h];
    me.type = type; me.hp = me.max = kinds[type].hp; me.ult = 30;
    for (int &i : me.gear) i = -1;
    for (int &i : me.bag) i = -1;
    me.potions = 1;
    for (int &c : me.cd) c = 0;
}
bool atCamp(int h) { return openMap ? dist(heroes[h].x, heroes[h].z, 0, 12) < 36.0f : state == MAP; }
bool buy(int h, int id) {
    if (h < 0 || h >= SEATS || id < 0 || id >= itemCount || !atCamp(h) || items[id].cost <= 0) return false;
    Hero &me = heroes[h];
    if (me.gold < items[id].cost) return false;
    int old = me.gear[items[id].slot];
    if (old == id) return false;
    if (old >= 0 && !stash(h, old)) return false;
    me.gold -= items[id].cost;
    wear(h, id);
    note(BOUGHT, 0, h, id);
    return true;
}

// what the people of the town do for you: 0 rest, 1 buy back a life, 2 sharpen weapons, 3 a hot meal
bool service(int h, int what) {
    if (h < 0 || h >= SEATS || !openMap || !atCamp(h) || heroes[h].hp <= 0) return false;
    Hero &me = heroes[h];
    int price = what == 1 ? 100 : what == 2 ? 80 + me.keen * 60 : what == 3 ? 40 : 0;
    if (me.gold < price || (what == 0 && me.hp >= me.max) || (what == 1 && lives >= 9) || (what == 2 && me.keen >= 5) || what < 0 || what > 3) return false;
    me.gold -= price;
    if (what == 0) heal(h, me.max);
    else if (what == 1) lives++;
    else if (what == 2) me.keen++;
    else { me.rage = 90 * HZ; me.haste = 90 * HZ; }
    note(BOUGHT, 0, h, -1);
    return true;
}

// ---------- the open map ----------
int freeFoe() {
    for (int i = 0; i < MAX_FOES; i++) if (!foes[i].on || foes[i].hp <= 0) return i;
    return -1;
}
void spawn(int want, float x, float z, int camp, int only = -1) {
    int i = freeFoe();
    if (i < 0) return;
    int pick = rnd(typeCount), guard = 0;
    while (types[pick].tier != want && guard++ < 64) pick = rnd(typeCount);
    if (only >= 0) pick = only;
    int hp = types[pick].hp * (175 + (level() - 1) * 10) / 100;
    if (want == 3) hp *= 2;
    foes[i] = {x, z, 0, 0, 0, 1, x, z, 0, 1, pick, hp, hp, 0, 0, 0, 0, HZ + rnd(HZ), 0, 0, nextId++, camp, 0, x, z};
}
void fillCamp(int c) {
    const Camp &k = camps[c];
    for (int i = 0; i < 2; i++) spawn(k.elite && i == 0 ? 2 : 1, k.x + (i ? 1.6f : -1.6f), k.z + (rnd(20) - 10) * 0.1f, c, k.elite && i == 0 ? -1 : k.type);
}
void tendCamps() {                                // empty camps fill again, and the boss waits for the story's end
    for (int c = 0; c < CAMPS; c++) {
        bool empty = true, close = false;
        for (const Foe &f : foes) if (f.on && f.hp > 0 && f.camp == c) empty = false;
        for (int h = 0; h < SEATS; h++) close |= alive(h) && dist(heroes[h].x, heroes[h].z, camps[c].x, camps[c].z) < 22.0f;
        if (!empty) campTimer[c] = 30 * HZ;
        else if (campTimer[c] > 0) campTimer[c]--;
        else if (!close) { fillCamp(c); campTimer[c] = 30 * HZ; }
    }
    int patience = questStep > 0 || questOn ? 260 : 45;            // someone following the story gets time to finish it
    if (!bossOut && ((questStep == QUESTS - 1 && questOn) || kills >= patience)) {
        bossOut = 1;
        spawn(3, 0, -168, -1);
        note(SLAM, 0, leader(), 600);
    }
}
// talk to the person who has the next part of the story: take the task, or claim its reward
bool talk(int h, int pick) {
    if (!openMap || !alive(h) || questStep >= QUESTS) return false;
    const Quest &q = quests[questStep];
    if (dist(heroes[h].x, heroes[h].z, q.x, q.z) > 5.0f) return false;
    if (!questOn) { questOn = 1; questCount = 0; note(BOUGHT, 0, h, -1); return true; }
    if (questCount < q.need || questStep == QUESTS - 1) return false;
    for (int i = 0; i < SEATS; i++) {
        heroes[i].gold += q.gold; heroes[i].potions = lo(9, heroes[i].potions + q.potions);
        int gift = pick == 1 && q.other >= 0 ? q.other : q.item;           // some people let you choose
        if (gift >= 0 && !stash(i, gift)) heroes[i].gold += 40;
    }
    questStep++; questOn = 0; questCount = 0;
    note(BOUGHT, 0, h, -1);
    return true;
}
bool bossDead() {
    if (!bossOut) return false;
    for (const Foe &f : foes) if (f.on && f.hp > 0 && types[f.type].tier == 3) return false;
    return true;
}
void startOpen() {
    openMap = 1; state = BATTLE; lives = 9; bossOut = 0; taunt = -1;
    clearField();
    for (int h = 0; h < SEATS; h++) {
        if (!heroes[h].human)
            for (int n = 0; n < itemCount; n++) { int id = (n + heroes[h].type) % itemCount; if (items[id].cost > 0 && heroes[h].gear[items[id].slot] < 0 && heroes[h].gold >= items[id].cost) { heroes[h].gold -= items[id].cost; wear(h, id); } }
        heroes[h].max = heroes[h].max * 5 / 2; heroes[h].hp = heroes[h].max; heroes[h].potions = 3;
        heroes[h].x = (h - 1) * 2.0f; heroes[h].z = h == 1 ? 11.0f : 10.2f; heroes[h].fx = 0; heroes[h].fz = -1;
    }
    wagonX = -5.0f; wagonZ = 13.0f; goalX = goalZ = 0; obstacleCount = 0; questStep = questOn = questCount = 0; chestsOpen = 0;
    for (int c = 0; c < CAMPS; c++) { fillCamp(c); campTimer[c] = 25 * HZ; }
}

// ---- particle physics in 3D: Verlet integration, bouncing on the ground, fixed pool ----
const int MAXP = 6000;
float pos[MAXP][3], old[MAXP][3], life[MAXP], kind[MAXP];
float pdraw[MAXP * 5];
int next_;
}  // namespace

API(def_hero) void def_hero(int i, int hp, int damage, int range, int interval, int speed) {
    kinds[i] = {hp, damage, range / 100.0f, interval, speed / 100.0f};
    if (i + 1 > heroTypes) heroTypes = i + 1;
}
API(def_skill) void def_skill(int id, int effect, int power_, int cooldown, int range, int radius) {
    skills[id] = {effect, power_, cooldown, range / 100.0f, radius / 100.0f};
}
API(def_enemy) void def_enemy(int id, int tier, int hp, int atk, int style, int speed) {
    types[id] = {tier, hp, atk, style, speed / 100.0f};
    if (id + 1 > typeCount) typeCount = id + 1;
}
API(def_item) void def_item(int id, int cost, int damage, int hp, int speed, int skill, int haste, int slot, int rarity) {
    items[id] = {cost, damage, hp, speed, skill, haste, slot, rarity};
    if (id + 1 > itemCount) itemCount = id + 1;
}
API(def_solid) void def_solid(int i, int x, int z, int r) {
    if (i < 0 || i >= MAX_SOLID) return;
    solids[i] = {x / 100.0f, z / 100.0f, r / 100.0f};
    if (i + 1 > solidCount) solidCount = i + 1;
}
API(def_camp) void def_camp(int i, int x, int z, int region, int type, int elite) {
    camps[i] = {(float)x, (float)z, region, type, elite};
}
API(def_quest) void def_quest(int i, int x, int z, int region, int need, int gold, int potions, int item, int kind, int tx, int tz, int other) {
    quests[i] = {x / 100.0f, z / 100.0f, region, need, gold, potions, item, kind, other, tx / 100.0f, tz / 100.0f};
}
API(talk) int talk_to(int h, int pick) { return h >= 0 && h < SEATS && talk(h, pick) ? 1 : 0; }
API(def_choice) void def_choice(int id, int c, int s, int w, int h, int m, int p) {
    events[id][c] = {s, w, h, m, p};
    if (id + 1 > eventCount) eventCount = id + 1;
}

API(new_game) void new_game(u32 seed) {
    rng = seed ? seed : 1;
    openMap = lives = bossOut = questStep = questOn = questCount = 0;
    used = 0; eventId = 0; day = 1; supplies = 4; wagon = 100; power = 0; kills = 0; tick = 0; fxCount = 0;
    taunt = -1; tauntTime = 0; nextId = 1; goalX = goalZ = 0; wagonX = -3.0f; wagonZ = 5.0f; obstacleCount = 0;
    for (int i = 0; i < 3; i++) boons[i] = 0;
    clearField();
    for (int h = 0; h < SEATS; h++) {
        int human = heroes[h].human, type = h;       // the classic trio; players may change it before setting out
        heroes[h] = {};
        Hero &me = heroes[h];
        me.human = human; me.fz = -1; me.x = (h - 1) * 2.0f; me.z = h == 1 ? 0.8f : 0.2f; me.gold = 30;
        equip(h, type);
    }
    offer();
}

// --- controls ---
API(set_human) void set_human(int h, int flag) {
    if (h < 0 || h >= SEATS) return;
    heroes[h].human = flag != 0; heroes[h].ix = heroes[h].iz = 0; heroes[h].held = 0;
}
void become(int h, int type) {                                  // on the open map: another hero, the same gear
    Hero &me = heroes[h];
    int extra = 0;
    for (int g : me.gear) if (g >= 0) extra += items[g].hp;
    me.type = type; me.max = kinds[type].hp * 5 / 2 + extra; me.hp = me.max; me.shield = me.combo = 0;
    for (int &c : me.cd) c = 0;
}
API(pick_hero) int pick_hero(int h, int type) {                  // before the journey starts, or inside the open town
    if (openMap && h >= 0 && h < SEATS && type >= 0 && type < heroTypes && state == BATTLE && alive(h) && atCamp(h) && !heroes[h].duel) {
        for (int i = 0; i < SEATS; i++) {
            if (i == h || heroes[i].type != type) continue;
            if (heroes[i].human || heroes[i].hp <= 0) return 0;
            become(i, heroes[h].type);
        }
        become(h, type);
        return 1;
    }
    if (h < 0 || h >= SEATS || type < 0 || type >= heroTypes || state != MAP || day != 1 || tick != 0) return 0;
    for (int i = 0; i < SEATS; i++) {                             // every hero is different
        if (i == h || heroes[i].type != type) continue;
        if (heroes[i].human) return 0;
        equip(i, heroes[h].type);
    }
    equip(h, type);
    return 1;
}
API(set_run) void set_run(int h, int on) { if (h >= 0 && h < SEATS && heroes[h].human) heroes[h].run = on != 0; }
API(dodge) int dodge(int h) {                                   // a quick roll; nothing can hurt you during it
    if (h < 0 || h >= SEATS || heroes[h].hp <= 0 || heroes[h].roll > 0 || state != BATTLE) return 0;
    Hero &me = heroes[h];
    float x = me.ix, z = me.iz;
    if (length(x, z) < 0.1f) { x = me.fx; z = me.fz; }
    float l = length(x, z); if (l < 0.01f) { x = 0; z = -1; l = 1; }
    me.vx += x / l * 17; me.vz += z / l * 17; me.safe = HZ * 2 / 5; me.roll = HZ * 6 / 5;
    note(CAST, 0, h, 9);
    return 1;
}
API(duel) int duel(int h, int o) {                              // both must ask; bots always accept. Asking again calls it off
    if (h < 0 || h >= SEATS || o < 0 || o >= SEATS || o == h || !openMap || !alive(h) || !alive(o)) return 0;
    if (heroes[h].duel == o + 1) { if (heroes[o].duel == h + 1) heroes[o].duel = 0; heroes[h].duel = 0; return 1; }
    if (heroes[h].duel || (heroes[o].duel && heroes[o].duel != h + 1)) return 0;
    heroes[h].duel = o + 1;
    if (!heroes[o].human) heroes[o].duel = h + 1;
    if (rivals(h, o)) { heroes[h].hp = heroes[h].max; heroes[o].hp = heroes[o].max; note(CAST, 0, h, 8); }
    return 1;
}
API(def_gate) void def_gate(int i, int x, int z) { if (i < 0 || i >= 8) return; gates[i] = {x / 100.0f, z / 100.0f}; if (i >= gateCount) gateCount = i + 1; }
API(travel) int travel(int h, int to) {                         // from any gate to any other; the last one opens late in the story
    if (h < 0 || h >= SEATS || to < 0 || to >= gateCount || !openMap || !alive(h) || heroes[h].duel || state != BATTLE) return 0;
    if (to == gateCount - 1 && questStep < QUESTS - 1) return 0;
    bool near_ = false;
    for (int i = 0; i < gateCount; i++) near_ |= i != to && dist(heroes[h].x, heroes[h].z, gates[i].x, gates[i].z) < 3.5f;
    for (const Foe &f : foes) if (f.on && f.hp > 0 && f.awake && dist(f.x, f.z, heroes[h].x, heroes[h].z) < 14.0f) return 0;
    if (!near_) return 0;
    for (int i = 0; i < SEATS; i++)
        if (i == h || (!heroes[i].human && alive(i))) { heroes[i].x = gates[to].x + (i - h) * 1.3f; heroes[i].z = gates[to].z + (i != h ? 1.4f : 0); heroes[i].vx = heroes[i].vz = 0; }
    note(CAST, 0, h, 7);
    return 1;
}
API(town_service) int town_service(int h, int what) { return service(h, what) ? 1 : 0; }
API(def_pool) void def_pool(int i, int x, int z, int r) { if (i < 0 || i >= 6) return; pools[i] = {x / 100.0f, z / 100.0f, r / 100.0f}; if (i >= poolCount) poolCount = i + 1; }
API(def_bridge) void def_bridge(int x0, int x1, int z, int half) { bridge = {x0 / 100.0f, x1 / 100.0f, z / 100.0f, half / 100.0f}; }
API(def_chest) void def_chest(int i, int x, int z, int gold, int item) { if (i < 0 || i >= 16) return; chests[i] = {x / 100.0f, z / 100.0f, gold, item}; if (i >= chestCount) chestCount = i + 1; }
API(set_input) void set_input(int h, int mx, int mz, int held) {
    if (h < 0 || h >= SEATS || !heroes[h].human) return;
    heroes[h].ix = clampf(mx / 100.0f, -1, 1); heroes[h].iz = clampf(mz / 100.0f, -1, 1); heroes[h].held = held != 0;
}
API(use_skill) int use_skill(int h, int k) { return cast(h, k) ? 1 : 0; }
API(buy_item) int buy_item(int h, int id) { return buy(h, id) ? 1 : 0; }
API(start_open) int start_open() {                             // instead of the six-day journey
    if (state != MAP || day != 1 || tick != 0) return 0;
    startOpen();
    return 1;
}
API(equip_item) int equip_item(int h, int slot) {
    if (h < 0 || h >= SEATS || slot < 0 || slot >= BAG || heroes[h].bag[slot] < 0 || heroes[h].hp <= 0) return 0;
    int id = heroes[h].bag[slot];
    heroes[h].bag[slot] = heroes[h].gear[items[id].slot];
    wear(h, id);
    return 1;
}
API(sell_item) int sell_item(int h, int slot) {
    if (h < 0 || h >= SEATS || slot < 0 || slot >= BAG || heroes[h].bag[slot] < 0) return 0;
    heroes[h].gold += 10 + items[heroes[h].bag[slot]].rarity * 15;
    heroes[h].bag[slot] = -1;
    return 1;
}
API(use_potion) int use_potion(int h) {
    if (state != BATTLE || h < 0 || h >= SEATS) return 0;
    Hero &me = heroes[h];
    if (me.hp <= 0 || me.hp >= me.max || me.potions <= 0 || me.drink > 0) return 0;
    me.potions--; me.drink = 4 * HZ;
    heal(h, me.max * 2 / 5);
    return 1;
}

API(choose_node) int choose_node(int i) {
    if (state != MAP || i < 0 || i > 1) return 0;
    for (int h = 0; h < SEATS; h++)                      // bot teammates spend their own gold
        if (!heroes[h].human) for (int n = 0; n < itemCount; n++) buy(h, (n + heroes[h].type) % itemCount);
    nodes[0] = nodes[i];
    state = TRAVEL;
    float z = heroes[leader()].z;
    goalX = 0; goalZ = (z < goalZ ? z : goalZ) - 17.0f;
    obstacleCount = 0;
    clearField();
    for (int h = 0; h < SEATS; h++) if (!alive(h)) { revive(h, 25); heroes[h].x = heroes[leader()].x; heroes[h].z = heroes[leader()].z + 1; }
    return 1;
}
API(skip_walk) void skip_walk() { if (state == TRAVEL) arrive(); }

API(choose_event) int choose_event(int c) {
    if (state != EVENT || c < 0 || c > 1) return 0;
    const Choice &e = events[eventId][c];
    supplies = hi(0, supplies + e.supplies);
    wagon = lo(100, hi(0, wagon + e.wagon));
    power += e.power;
    for (Hero &h : heroes) {
        h.max = hi(10, h.max + e.maxhp);
        if (h.hp > 0) h.hp = hi(1, lo(h.max, h.hp + h.max * e.heal / 100));
    }
    if (wagon <= 0) { state = LOST; return 1; }
    nextDay();
    return 1;
}
API(choose_boon) int choose_boon(int i) {
    if (state != BOON || i < 0 || i > 2) return 0;
    switch (boons[i]) {
        case 0: power += 2; break;
        case 1: for (Hero &h : heroes) { h.max += 12; if (h.hp > 0) h.hp += 12; } break;
        case 2: wagon = lo(100, wagon + 30); break;
        case 3: supplies += 3; for (Hero &h : heroes) h.gold += 25; break;
        case 4: for (Hero &h : heroes) h.hp = h.hp > 0 ? lo(h.max, h.hp + h.max / 2) : h.max / 3; break;
    }
    nextDay();
    return 1;
}

API(step) void step() {
    if (state == TRAVEL) {
        tick++;
        moveHeroes();
        for (int h = 0; h < SEATS; h++) if (alive(h) && heroes[h].z <= goalZ + 1.5f && (heroes[h].human || !heroes[leader()].human)) { arrive(); return; }
    } else if (state == BATTLE) {
        tick++;
        if (tauntTime > 0) tauntTime--;
        moveHeroes();
        moveBullets();
        moveZones();
        moveFoes();
        if (openMap) {
            if (bossDead()) { state = WON; return; }
            if (!anyHero() && lives <= 0) { state = LOST; return; }
            for (int h = 0; h < SEATS; h++) if (alive(h) && tick % HZ == 0 && atCamp(h) && !heroes[h].duel) heroes[h].hp = lo(heroes[h].max, heroes[h].hp + heroes[h].max / 12);
            if (questOn && questStep < QUESTS && quests[questStep].kind == 1 && questCount == 0)
                for (int h = 0; h < SEATS; h++) if (alive(h) && dist(heroes[h].x, heroes[h].z, quests[questStep].tx, quests[questStep].tz) < 5.0f) { advance(1); note(BOUGHT, 0, h, -1); break; }
            tendCamps();
            return;
        }
        if (!anyHero() || wagon <= 0) { state = LOST; return; }
        if (!anyFoe()) {
            if (nodes[0] == FINAL) { state = WON; return; }
            supplies += 1;
            for (int h = 0; h < SEATS; h++) { if (!alive(h)) revive(h, 25); else heal(h, heroes[h].max / 5); heroes[h].shield = 0; }
            for (Bullet &b : bullets) b.on = 0;
            for (Zone &q : zones) q.on = 0;
            rollBoons();
        }
    }
}

// Layout: header 24 | heroes 3x24 | foes 6x16 | obstacles 8x4 | drops 8x4 | projectiles 32x6 | zones 8x5. Positions in centimetres.
API(snapshot) int *snapshot() {
    int *o = snap;
    auto cm = [](float v) { return (int)(v * 100); };
    int header[24] = {state, day, supplies, wagon, power, nodes[0], nodes[1], eventId, boons[0], boons[1], boons[2], kills, tick,
                      cm(goalX), cm(goalZ), cm(wagonX), cm(wagonZ), level(), obstacleCount, openMap, lives, bossOut, questStep * 2 + questOn, questCount};
    for (int v : header) *o++ = v;
    for (const Hero &h : heroes) {
        int row[44] = {cm(h.x), cm(h.z), cm(h.fx), cm(h.fz), h.hp, h.max, h.shield, h.cd[0], h.cd[1], h.cd[2], h.cd[3], h.swing, h.moving, h.human,
                       h.hp > 0 ? 0 : h.revive * 100 / (3 * HZ), h.type, h.ult, h.rage, h.haste, h.gold, h.gear[0], h.gear[1], h.gear[2], h.gear[3]};
        for (int i = 0; i < BAG; i++) row[24 + i] = h.bag[i];
        row[40] = h.potions; row[43] = h.keen | h.combo << 4 | h.duel << 8 | (h.safe > 0) << 12 | (h.run != 0) << 13; row[41] = atCamp((int)(&h - heroes)); row[42] = h.hp > 0 ? 0 : h.down / HZ;
        for (int v : row) *o++ = v;
    }
    for (const Foe &f : foes) {
        int row[16] = {f.on, f.type, cm(f.x), cm(f.z), cm(f.fx), cm(f.fz), f.hp, f.max, f.stun, f.burn, f.windup, f.total, cm(f.ax), cm(f.az), cm(f.radius), f.id};
        for (int v : row) *o++ = v;
    }
    for (int i = 0; i < MAX_OBST; i++) { bool on = i < obstacleCount; *o++ = on ? cm(obstacles[i].x) : 0; *o++ = on ? cm(obstacles[i].z) : 0; *o++ = on ? cm(obstacles[i].r) : 0; *o++ = on ? obstacles[i].kind : 0; }
    for (const Drop &d : drops) { *o++ = d.on; *o++ = cm(d.x); *o++ = cm(d.z); *o++ = d.kind; }
    for (const Bullet &b : bullets) { *o++ = b.on; *o++ = cm(b.x); *o++ = cm(b.z); *o++ = cm(b.vx); *o++ = cm(b.vz); *o++ = b.kind; }
    for (const Zone &q : zones) { *o++ = q.on; *o++ = cm(q.x); *o++ = cm(q.z); *o++ = cm(q.r); *o++ = q.kind; }
    *o++ = (int)chestsOpen;
    return snap;
}
API(effects) int *effects() { return fx; }
API(fx_count) int fx_count() { return fxCount; }
API(fx_clear) void fx_clear() { fxCount = 0; }

// A fingerprint of the whole game state, to prove that replays are identical.
API(state_hash) u32 state_hash() {
    snapshot();
    u32 h = 2166136261u;
    for (int i = 0; i < SNAP; i++) { h ^= (u32)snap[i]; h *= 16777619u; }
    return h;
}

API(emit) void emit(float x, float y, float z, int count, float speed, float up, int k) {
    for (int i = 0; i < count; i++) {
        int n = next_; next_ = (next_ + 1) % MAXP;
        float v[3] = {(sparkle(200) - 100) * 0.01f * speed, sparkle(100) * 0.01f * up, (sparkle(200) - 100) * 0.01f * speed};
        float at[3] = {x, y, z};
        for (int a = 0; a < 3; a++) { pos[n][a] = at[a]; old[n][a] = at[a] - v[a] * DT; }
        life[n] = 14 + sparkle(26); kind[n] = k;
    }
}
API(physics) int physics() {
    int n = 0;
    for (int i = 0; i < MAXP; i++) {
        if (life[i] <= 0) continue;
        float vx = (pos[i][0] - old[i][0]) * 0.98f, vy = (pos[i][1] - old[i][1]) * 0.98f, vz = (pos[i][2] - old[i][2]) * 0.98f;
        vy += (kind[i] == 1 ? 2.0f : -14.0f) * DT * DT;               // healing motes rise, everything else falls
        for (int a = 0; a < 3; a++) old[i][a] = pos[i][a];
        pos[i][0] += vx; pos[i][1] += vy; pos[i][2] += vz;
        if (pos[i][1] < 0.05f) {                                      // bounce and lose energy
            pos[i][1] = 0.05f; old[i][1] = pos[i][1] + vy * 0.45f;
            old[i][0] = pos[i][0] - vx * 0.7f; old[i][2] = pos[i][2] - vz * 0.7f;
        }
        life[i] -= 1;
        float *d = pdraw + 5 * n++;
        d[0] = pos[i][0]; d[1] = pos[i][1]; d[2] = pos[i][2]; d[3] = life[i]; d[4] = kind[i];
    }
    return n;
}
API(particles) float *particles() { return pdraw; }

// ---- procedural noise for the land ----
// Fills a grid of samples: point (c, r) is at world (x0 + c*step, z0 + r*step), all in centimetres.
// kind 0: soft hills (-1..1), kind 1: warped ridges (0..1). The feature size is `size` centimetres.
static float noiseField[65536];
API(noise_field) float *noise_field(int kind, int seed, int x0, int z0, int step, int cols, int rows, int size, int octaves) {
    float s = (size < 1 ? 1 : size) / 100.0f;
    for (int r = 0, i = 0; r < rows; r++)
        for (int c = 0; c < cols && i < 65536; c++, i++) {
            float x = (x0 + c * step) / 100.0f / s, z = (z0 + r * step) / 100.0f / s;
            if (kind == 1) { noise::warp(x, z, 1.4f, seed); noiseField[i] = noise::ridged(x, z, octaves, seed); }
            else noiseField[i] = noise::fbm(x, z, octaves, seed);
        }
    return noiseField;
}

// ---- plants: centimetres in, nodes of (x, y, z, parent, radius) out ----
API(grow_plant) int grow_plant(int seed, int trunk, int w, int h, int d, int points, int step) { return grow::plant(seed, trunk / 100.0f, w / 100.0f, h / 100.0f, d / 100.0f, points, (step < 5 ? 5 : step) / 100.0f); }
API(plant_nodes) float *plant_nodes() { return &grow::nodes[0].x; }

// ---- normal maps ----
// JavaScript writes brightness into height_buffer() (or asks for the sand tile), then reads the RGBA result.
static float heightMap[512 * 512];
static unsigned char normalPixels[512 * 512 * 4];
API(height_buffer) float *height_buffer() { return heightMap; }
API(sand_height) void sand_height(int size, int seed) { if (size > 0 && size <= 512) normalmap::sand(heightMap, size, seed); }
API(normal_map) unsigned char *normal_map(int w, int h, int strength, int up) {
    if (w < 1 || h < 1 || w > 512 || h > 512) return normalPixels;
    normalmap::from_height(heightMap, normalPixels, w, h, strength / 100.0f, up < 0 ? -1.0f : 1.0f);
    return normalPixels;
}

// ---- roughness, ambient occlusion, HDR sky (core/maps.h) ----
API(roughness_map) unsigned char *roughness_map(int w, int h, int base, int vary, int glint) {
    if (w >= 1 && h >= 1 && w <= 512 && h <= 512) maps::roughness(heightMap, normalPixels, w, h, base / 100.0f, vary / 100.0f, glint / 1000.0f, 21);
    return normalPixels;
}
API(occlusion_map) unsigned char *occlusion_map(int cols, int rows, int x0, int z0, int step, int reach) {
    static float circles[MAX_SOLID * 3];
    for (int i = 0; i < solidCount; i++) { circles[i * 3] = solids[i].x; circles[i * 3 + 1] = solids[i].z; circles[i * 3 + 2] = solids[i].r; }
    if (cols >= 1 && rows >= 1 && cols <= 512 && rows <= 512)
        maps::occlusion(circles, solidCount, normalPixels, cols, rows, x0 / 100.0f, z0 / 100.0f, step / 100.0f, reach / 100.0f);
    return normalPixels;
}
static float skyPixels[256 * 128 * 4];
API(sky_hdr) float *sky_hdr(int night) { maps::sky(skyPixels, 256, 128, night / 100.0f, 5); return skyPixels; }
