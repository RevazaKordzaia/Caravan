// Space colonization (Runions, Lane, Prusinkiewicz 2007). Points of light fill the shape a plant may take.
// Each one pulls the nearest twig; twigs step towards the average pull; a point that is reached disappears.
// What is left is a natural branching tree, or a vine when the shape is flat.
#pragma once

namespace grow {

struct Node { float x, y, z, parent, radius; };
const int MAX_NODES = 1600, MAX_POINTS = 420;
static Node nodes[MAX_NODES];
static float point[MAX_POINTS][3], pull[MAX_NODES][3];
static bool alive[MAX_POINTS];

inline float root(float v) { return __builtin_sqrtf(v); }

// trunk: height of the bare stem; w, h, d: half sizes of the crown; flat shapes (d < 0.2) grow as wall vines
inline int plant(unsigned seed, float trunk, float w, float h, float d, int wanted, float step) {
    unsigned state = seed * 2654435761u + 12345u;
    auto random = [&]() { state = state * 1664525u + 1013904223u; return (state >> 8) / 16777216.0f; };
    int points = wanted > MAX_POINTS ? MAX_POINTS : wanted, count = 0;
    bool vine = d < 0.2f;
    for (int i = 0; i < points; i++) {
        float x, y, z;
        do { x = random() * 2 - 1; y = random() * 2 - 1; z = random() * 2 - 1; } while (!vine && x * x + y * y + z * z > 1);
        point[i][0] = x * w; point[i][1] = trunk + h + y * h; point[i][2] = z * d; alive[i] = true;
    }
    nodes[count++] = {0, 0, 0, -1, 0};
    float lean = 0, sway = 0;                                  // a stem that wanders a little
    while (nodes[count - 1].y < trunk && count < 80) {
        lean = lean * 0.8f + (random() - 0.5f) * 0.16f; sway = sway * 0.8f + (random() - 0.5f) * 0.16f;
        Node &p = nodes[count - 1];
        nodes[count] = {p.x + lean * step * 2, p.y + step, vine ? 0.0f : p.z + sway * step * 2, (float)(count - 1), 0}; count++;
    }
    const float reach = (w > h ? w : h) * 1.5f, kill = step * 1.9f;
    for (int turn = 0; turn < 140 && count < MAX_NODES; turn++) {
        for (int i = 0; i < count; i++) pull[i][0] = pull[i][1] = pull[i][2] = 0;
        bool any = false;
        for (int k = 0; k < points; k++) {
            if (!alive[k]) continue;
            int best = -1; float least = reach * reach;
            for (int i = 0; i < count; i++) {
                float a = point[k][0] - nodes[i].x, b = point[k][1] - nodes[i].y, c = point[k][2] - nodes[i].z, q = a * a + b * b + c * c;
                if (q < least) { least = q; best = i; }
            }
            if (best < 0) continue;
            if (least < kill * kill) { alive[k] = false; continue; }
            float l = 1 / root(least); any = true;
            pull[best][0] += (point[k][0] - nodes[best].x) * l; pull[best][1] += (point[k][1] - nodes[best].y) * l; pull[best][2] += (point[k][2] - nodes[best].z) * l;
        }
        if (!any) break;
        int now = count;
        for (int i = 0; i < now && count < MAX_NODES; i++) {
            float x = pull[i][0], y = pull[i][1], z = pull[i][2], l = root(x * x + y * y + z * z);
            if (l < 0.001f) continue;
            x = x / l + (random() - 0.5f) * 0.35f; y = y / l + (random() - 0.5f) * 0.25f; z = z / l + (random() - 0.5f) * (vine ? 0.0f : 0.35f);
            l = root(x * x + y * y + z * z); if (l < 0.001f) continue;
            nodes[count++] = {nodes[i].x + x / l * step, nodes[i].y + y / l * step, nodes[i].z + z / l * step, (float)i, 0};
        }
    }
    // Leonardo's rule: a branch is as thick as all it carries put together
    for (int i = 0; i < count; i++) nodes[i].radius = 0;
    for (int i = count - 1; i >= 0; i--) {
        if (nodes[i].radius == 0) nodes[i].radius = 0.00012f;   // a tip (radius squared until the end)
        int p = (int)nodes[i].parent;
        if (p >= 0) nodes[p].radius += nodes[i].radius;
    }
    for (int i = 0; i < count; i++) nodes[i].radius = root(nodes[i].radius);
    return count;
}

}  // namespace grow
