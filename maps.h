// Texture maps computed in C++: roughness, ground ambient occlusion and a high dynamic range sky.
#pragma once
#include "noise.h"

namespace maps {

// sine without a math library: a parabola with one correction, good to about 0.001
inline float sine(float x) {
    x -= __builtin_floorf(x / 6.2831853f + 0.5f) * 6.2831853f;
    float y = 1.2732395f * x - 0.4052847f * x * __builtin_fabsf(x);
    return 0.225f * (y * __builtin_fabsf(y) - y) + y;
}
inline float cosine(float x) { return sine(x + 1.5707963f); }

// Roughness from height: low places (joints, cracks) scatter light, high worn places shine a little.
// Rare smooth specks make sand glint.
inline void roughness(const float *height, unsigned char *rgba, int w, int h, float base, float vary, float glint, unsigned seed) {
    for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++) {
            float r = base + (0.5f - height[y * w + x]) * vary;
            if (glint > 0 && (noise::hash(x, y, seed) & 1023) < (unsigned)(glint * 1023)) r = 0.25f;
            r = r < 0.2f ? 0.2f : r > 1 ? 1 : r;
            unsigned char v = (unsigned char)(r * 255), *p = rgba + (y * w + x) * 4;
            p[0] = p[1] = p[2] = v; p[3] = 255;
        }
}

// Ambient occlusion of the ground: less sky light reaches the floor close to walls, houses and rocks.
// circles = x, z, radius of every solid thing; pixel (c, r) is at (x0 + c*step, z0 + r*step).
inline void occlusion(const float *circles, int count, unsigned char *rgba, int cols, int rows, float x0, float z0, float step, float reach) {
    for (int i = 0; i < cols * rows; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 0; rgba[i * 4 + 3] = 0; }
    for (int k = 0; k < count; k++) {
        float cx = circles[k * 3], cz = circles[k * 3 + 1], radius = circles[k * 3 + 2], far_ = radius + reach;
        int c0 = (int)((cx - far_ - x0) / step), c1 = (int)((cx + far_ - x0) / step) + 1;
        int r0 = (int)((cz - far_ - z0) / step), r1 = (int)((cz + far_ - z0) / step) + 1;
        for (int r = r0 < 0 ? 0 : r0; r < rows && r <= r1; r++)
            for (int c = c0 < 0 ? 0 : c0; c < cols && c <= c1; c++) {
                float dx = x0 + c * step - cx, dz = z0 + r * step - cz, d = __builtin_sqrtf(dx * dx + dz * dz);
                float t = 1 - (d - radius * 0.8f) / (reach + radius * 0.2f);
                if (t <= 0) continue;
                t = t > 1 ? 1 : t;
                unsigned char a = (unsigned char)(t * t * 165);
                if (a > rgba[(r * cols + c) * 4 + 3]) rgba[(r * cols + c) * 4 + 3] = a;
            }
    }
}

// Sky as an equirectangular picture with real brightness: the sun is far brighter than white,
// which is what lets it light the scene and shine in metal. Row 0 is straight down.
inline void sky(float *rgba, int w, int h, float night, unsigned seed) {
    const float PI = 3.14159265f;
    const float sx = 0.618f, sy = 0.399f, sz = -0.678f;
    for (int y = 0; y < h; y++) {
        float lat = ((y + 0.5f) / h - 0.5f) * PI, cl = cosine(lat), up = sine(lat);
        for (int x = 0; x < w; x++) {
            float lon = ((x + 0.5f) / w - 0.5f) * 2 * PI;
            float dx = cosine(lon) * cl, dz = sine(lon) * cl;
            float r, g, b;
            if (up < 0) { r = 0.42f; g = 0.25f; b = 0.14f; }                       // light bounced off the sand
            else {
                float t = up * 2.2f; t = t > 1 ? 1 : t;
                r = 0.95f - 0.80f * t; g = 0.66f - 0.40f * t; b = 0.46f + 0.02f * t;
                float cloud = noise::fbm(dx * 3 / (up + 0.3f), dz * 3 / (up + 0.3f), 4, seed);
                if (cloud > 0.05f) { float k = (cloud - 0.05f) * 1.6f; r += k; g += k * 0.75f; b += k * 0.55f; }
                float facing = dx * sx + up * sy + dz * sz;
                if (facing > 0.9f) { float glow = (facing - 0.9f) * 10; glow *= glow * glow; r += 3 * glow; g += 1.8f * glow; b += 0.8f * glow; }
                if (facing > 0.996f) { r += 30; g += 20; b += 10; }
            }
            float *p = rgba + (y * w + x) * 4;
            p[0] = r * (1 - night) + 0.03f * night; p[1] = g * (1 - night) + 0.05f * night; p[2] = b * (1 - night) + 0.14f * night; p[3] = 1;
        }
    }
}

}  // namespace maps
