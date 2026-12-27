// Normal maps made from height maps, and a tiling sand height map built from noise.
// A normal map stores, per pixel, which way the surface faces, so flat triangles catch light like bumpy ones.
#pragma once
#include "noise.h"

namespace normalmap {

// Sand: wind ripples bent by noise, plus grain. Every frequency is a whole number, so the tile repeats without a seam.
inline void sand(float *height, int size, unsigned seed) {
    const float TAU = 6.2831853f;
    for (int y = 0; y < size; y++)
        for (int x = 0; x < size; x++) {
            float u = (float)x / size, v = (float)y / size;
            float bend = noise::tiled(u * 3, v * 3, 3, seed) * 2.6f + noise::tiled(u * 7, v * 7, 7, seed + 5) * 1.1f;   // meandering crests
            float phase = v * 8 + u * 3 + bend;
            float t = phase - __builtin_floorf(phase);                       // long slope, short steep face
            float ripple = t < 0.7f ? t / 0.7f : (1 - t) / 0.3f;
            ripple = ripple * ripple * (3 - 2 * ripple);
            // grain: soft and off-grid, because fine regular detail shimmers into stripes when seen from a low angle
            float grain = noise::tiled(u * 23 + bend, v * 23, 23, seed + 9) * 0.3f + noise::tiled(u * 41 + 0.5f, v * 41 + bend, 41, seed + 17) * 0.12f;
            float patch = noise::tiled(u * 4, v * 4, 4, seed + 3) * 1.8f + 0.35f;  // ripples come and go
            patch = patch < 0 ? 0 : patch > 1 ? 1 : patch;
            height[y * size + x] = ripple * patch * 0.9f + grain;
        }
}

// Slope of the height map turned into an RGBA normal map. `up` is +1 when image rows run along +v, -1 when against it.
inline void from_height(const float *height, unsigned char *rgba, int w, int h, float strength, float up) {
    for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++) {
            int left = (x + w - 1) % w, right = (x + 1) % w, above = (y + h - 1) % h, below = (y + 1) % h;   // wraps like the texture
            float du = (height[y * w + right] - height[y * w + left]) * strength;
            float dv = (height[below * w + x] - height[above * w + x]) * strength * up;
            float nx = -du, ny = -dv, nz = 1, len = __builtin_sqrtf(nx * nx + ny * ny + nz * nz);
            unsigned char *p = rgba + (y * w + x) * 4;
            p[0] = (unsigned char)((nx / len * 0.5f + 0.5f) * 255 + 0.5f);
            p[1] = (unsigned char)((ny / len * 0.5f + 0.5f) * 255 + 0.5f);
            p[2] = (unsigned char)((nz / len * 0.5f + 0.5f) * 255 + 0.5f);
            p[3] = 255;
        }
}

}  // namespace normalmap
