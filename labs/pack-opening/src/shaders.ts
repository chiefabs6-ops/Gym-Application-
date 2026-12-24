import { Skia, type SkRuntimeEffect } from '@shopify/react-native-skia';

const make = (source: string): SkRuntimeEffect => {
  const effect = Skia.RuntimeEffect.Make(source);
  if (!effect) throw new Error('A shader did not compile');
  return effect;
};

/** Steady on every phone: the usual sine trick shows blocks on some graphics chips. */
const NOISE = `
float hash(float2 p) {
  float3 q = fract(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(float2 p) {
  float2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + float2(1, 0)), f.x), mix(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
}`;

/**
 * The shape of the foil, worked out once and kept as a picture: soft creases, wrinkles running in from the
 * pressed ends, and the pack bulging over the cards. Red and green hold which way the surface leans.
 */
export const creaseFx = make(`
${NOISE}
float high(float2 p) {
  float2 q = p * float2(0.021, 0.014);
  q += float2(noise(q * 1.7 + 3.0), noise(q * 1.7 + 9.0)) * 0.9;
  float soft = noise(q * 1.5), fine = noise(q * 3.6 + 20.0);
  float ends = min(abs(p.y - 26.0), abs(306.0 - p.y));
  float pinch = noise(float2(p.x * 0.17, p.y < 166.0 ? 1.5 : 8.5)) * exp(-ends / 24.0);
  float side = min(p.x, 232.0 - p.x);
  float bulge = smoothstep(0.0, 46.0, side) * smoothstep(0.0, 60.0, ends);
  return soft * 1.7 + fine * 0.3 + pinch * 2.2 + bulge * 2.4;
}
half4 main(float2 p) {
  float h = high(p), e = 1.2;
  float2 n = float2(h - high(p + float2(e, 0.0)), h - high(p + float2(0.0, e))) / e;
  float inside = step(26.0, p.y) * step(p.y, 306.0);
  n = clamp(n * 4.2 * inside, -1.0, 1.0);
  return half4(half2(n * 0.5 + 0.5), 0.5, 1.0);
}`);

/** Wrapper foil: the creases bend light that follows the tilt of the phone, with a rainbow where it is brightest. */
export const wrapperFx = make(`
uniform shader image;
uniform shader crease;
uniform float2 tilt;
uniform float shine;
uniform float dark;
half4 main(float2 p) {
  half4 c = image.eval(p);
  if (c.a < 0.01) return c;
  float2 n = float2(crease.eval(p).rg) * 2.0 - 1.0;
  float2 uv = p / float2(232.0, 332.0) - 0.5;
  float v = uv.x + uv.y * 0.34 + n.x * 0.42 + n.y * 0.24 - tilt.x * 0.8 - tilt.y * 0.3;
  float a = v * v, b = (v - 0.62) * (v - 0.62), d = (v + 0.62) * (v + 0.62);
  float s = exp(-a * 34.0) * 0.4 + exp(-b * 60.0) * 0.26 + exp(-d * 60.0) * 0.26;
  float shade = 1.0 + (n.x * 0.55 + n.y * 0.4) * 0.42;
  float hue = v * 1.5 + uv.y * 0.6;
  half3 rainbow = half3(0.55 + 0.45 * cos(6.2831 * (hue + float3(0.0, 0.33, 0.67))));
  float lum = dot(c.rgb, half3(0.3, 0.59, 0.11));
  half3 rgb = c.rgb * half(mix(1.0, shade, 0.35 + 0.65 * shine));
  rgb += (half3(1.0, 0.97, 0.92) * half(s * (0.35 + 0.4 * shine)) + rainbow * half(shine * exp(-a * 7.0) * (0.04 + 0.2 * lum))) * c.a;
  return half4(clamp(rgb, half3(0.0), half3(c.a)) * half(1.0 - dark), c.a);
}`);

/** Fire around the figure: its blurred shape, licked upwards by noise. Drawn once into the pack's picture. */
export const auraFx = make(`
uniform float3 hot;
uniform float3 deep;
uniform shader shape;
${NOISE}
half4 main(float2 p) {
  float n = noise(p * float2(0.055, 0.03) + 5.0), m = noise(p * float2(0.13, 0.07) + 40.0);
  float2 q = p + float2((n - 0.5) * 30.0 + (m - 0.5) * 12.0, n * 44.0 + m * 16.0);
  float f = shape.eval(q).a;
  float outer = smoothstep(0.06, 0.34, f), inner = smoothstep(0.3, 0.72, f);
  float edge = smoothstep(0.05, 0.12, f) * (1.0 - smoothstep(0.12, 0.3, f));
  float3 rgb = deep * outer * 0.8 + hot * (inner * 0.95 + edge * 0.55);
  rgb += float3(1.0) * smoothstep(0.62, 0.95, f) * 0.6;
  return half4(half3(min(rgb, 1.0)), 1.0);
}`);

/** Card: metal lines catch the light, gold and new cards get a rainbow foil with fine glitter. */
export const cardFx = make(`
uniform shader face;
uniform shader back;
uniform float side;
uniform float alpha;
uniform float2 tilt;
uniform float foil;
uniform float shine;
uniform float3 metal;
${NOISE}
half4 main(float2 p) {
  half4 c = side > 0.5 ? face.eval(p) : back.eval(p);
  if (c.a < 0.01) return c;
  float2 uv = p / float2(200.0, 280.0) - 0.5;
  float lum = dot(c.rgb, half3(0.3, 0.59, 0.11));
  float bright = smoothstep(0.2, 0.75, lum);
  float band = dot(uv, float2(0.86, 0.5));
  float v = band - tilt.x * 0.95 - tilt.y * 0.45;
  float sweep = exp(-v * v * 30.0);
  half3 rgb = c.rgb + half3(metal) * half(sweep * shine * (0.1 + 0.75 * bright)) * c.a;
  if (side > 0.5 && foil > 0.0) {
    float hue = band * 1.7 + uv.y * 0.35 + tilt.x * 1.5 + tilt.y * 0.9;
    half3 rainbow = half3(0.5 + 0.5 * cos(6.2831 * (hue + float3(0.0, 0.33, 0.67))));
    float wide = exp(-v * v * 7.0);
    rgb += rainbow * half(foil * wide * (0.13 + 0.55 * bright)) * c.a;
    float2 g = floor(p / 1.7);
    float seed = hash(g);
    float spark = step(0.982, seed) * pow(max(0.0, cos(6.2831 * (seed * 31.0 + tilt.x * 5.0 + tilt.y * 4.0))), 18.0);
    rgb += half3(1.0, 0.97, 0.9) * half(spark * foil * (0.35 + wide)) * c.a;
  }
  return half4(min(rgb, half3(c.a)), c.a) * half(alpha);
}`);

/** Light that spills out of the torn mouth: a hot line, a soft bloom and slow rays. */
export const lightFx = make(`
uniform float2 from;
uniform float2 to;
uniform float power;
uniform float time;
${NOISE}
half4 main(float2 p) {
  float x = clamp(p.x, min(from.x, to.x), max(from.x, to.x));
  float2 d = p - float2(x, from.y);
  float r = length(d * float2(1.0, d.y > 0.0 ? 2.6 : 1.0));
  float2 mid = float2((from.x + to.x) * 0.5, from.y + 70.0);
  float angle = atan(p.x - mid.x, mid.y - p.y);
  float rays = noise(float2(angle * 7.0, time * 0.5)) * 0.65 + noise(float2(angle * 19.0 + 4.0, time * 0.9)) * 0.35;
  // Rays fade out before they lie flat, so they never end in a straight line.
  rays = smoothstep(0.35, 0.95, rays) * (1.0 - smoothstep(0.75, 1.3, abs(angle))) * (1.0 - smoothstep(-34.0, 8.0, d.y));
  float glow = exp(-r / 12.0) * 1.1 + exp(-r / 52.0) * 0.6 + rays * exp(-r / 130.0) * 0.75;
  half3 warm = mix(half3(1.0, 0.72, 0.34), half3(1.0, 0.97, 0.88), half(exp(-r / 26.0)));
  float a = clamp(glow * power, 0.0, 1.0);
  return half4(warm * half(a), half(a * 0.55));
}`);
