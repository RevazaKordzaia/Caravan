// Procedural noise: Perlin gradient noise and fractal sums of it. No tables, no allocation,
// the same seed gives the same land in the browser (WebAssembly) and on the server.
#pragma once

namespace noise {

inline unsigned hash(int x, int z, unsigned seed) {
    unsigned h = seed ^ ((unsigned)x * 0x8da6b343u) ^ ((unsigned)z * 0xd8163841u);
    h = (h ^ (h >> 15)) * 0x2c1b3c6du;
    h = (h ^ (h >> 12)) * 0x297a2d39u;
    return h ^ (h >> 15);
}

// one of eight directions at a grid corner, dotted with the offset from that corner
inline float gradient(unsigned h, float x, float z) {
    switch (h & 7) {
        case 0: return x + z;
        case 1: return x - z;
        case 2: return -x + z;
        case 3: return -x - z;
        case 4: return x * 1.414f;
        case 5: return -x * 1.414f;
        case 6: return z * 1.414f;
        default: return -z * 1.414f;
    }
}

inline float fade(float t) { return t * t * t * (t * (t * 6.0f - 15.0f) + 10.0f); }   // no creases at cell edges
inline float mix(float a, float b, float t) { return a + (b - a) * t; }

// smooth value in about -1..1, zero on every whole-number corner
inline float perlin(float x, float z, unsigned seed) {
    int ix = (int)__builtin_floorf(x), iz = (int)__builtin_floorf(z);
    float fx = x - ix, fz = z - iz, u = fade(fx);
    float near_ = mix(gradient(hash(ix, iz, seed), fx, fz), gradient(hash(ix + 1, iz, seed), fx - 1, fz), u);
    float far_ = mix(gradient(hash(ix, iz + 1, seed), fx, fz - 1), gradient(hash(ix + 1, iz + 1, seed), fx - 1, fz - 1), u);
    return mix(near_, far_, fade(fz));
}

// the same noise, repeating every `period` cells in both directions (for textures that tile)
inline float tiled(float x, float z, int period, unsigned seed) {
    int ix = (int)__builtin_floorf(x), iz = (int)__builtin_floorf(z);
    float fx = x - ix, fz = z - iz, u = fade(fx);
    int x0 = ((ix % period) + period) % period, z0 = ((iz % period) + period) % period, x1 = (x0 + 1) % period, z1 = (z0 + 1) % period;
    float near_ = mix(gradient(hash(x0, z0, seed), fx, fz), gradient(hash(x1, z0, seed), fx - 1, fz), u);
    float far_ = mix(gradient(hash(x0, z1, seed), fx, fz - 1), gradient(hash(x1, z1, seed), fx - 1, fz - 1), u);
    return mix(near_, far_, fade(fz));
}

// fractal Brownian motion: each octave is twice as fine and half as strong
inline float fbm(float x, float z, int octaves, unsigned seed) {
    float sum = 0, strength = 0.5f, total = 0;
    for (int i = 0; i < octaves; i++) {
        sum += strength * perlin(x, z, seed + i * 1013u);
        total += strength;
        x *= 2.03f; z *= 2.03f; strength *= 0.5f;
    }
    return total > 0 ? sum / total : 0;
}

// ridged noise: sharp crests, for dunes and mountains; 0..1
inline float ridged(float x, float z, int octaves, unsigned seed) {
    float sum = 0, strength = 0.5f, total = 0;
    for (int i = 0; i < octaves; i++) {
        float n = 1.0f - __builtin_fabsf(perlin(x, z, seed + i * 7919u));
        sum += strength * n * n;
        total += strength;
        x *= 2.03f; z *= 2.03f; strength *= 0.5f;
    }
    return total > 0 ? sum / total : 0;
}

// domain warping: push the sample point around with more noise, so shapes flow like wind-blown sand
inline void warp(float &x, float &z, float amount, unsigned seed) {
    float dx = fbm(x, z, 3, seed + 31u), dz = fbm(x + 5.2f, z + 1.3f, 3, seed + 57u);
    x += dx * amount; z += dz * amount;
}

}  // namespace noise
