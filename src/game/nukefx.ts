import { COMMON, SKYFN } from '../engine/render/shaders'

// How a nuclear blast is drawn. A cloud is a few hundred lumps of smoke; where each of them is follows from how old the cloud is, so the graphics card does all of it.
const NOISE = /* glsl */ `
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + 1.0), f.x), f.y), f.z); }
`
/** Kinds of lumps: 0 the cap, 1 the stem, 2 dust that rolls outwards, 3 the front of the wave, 4 a collar of mist, 5 the ball of fire. */
export const CLOUD_VS = /* glsl */ `
${COMMON}
${NOISE}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform float uAge, uTall, uWide, uFire, uReach, uUp, uDirt, uFront; uniform vec2 uWind; uniform sampler2D uGround;
in vec3 position; in vec4 seed; in float kind;
out vec3 vWorld, vN, vC, vL; flat out vec4 vS; out float vHeat, vFade; flat out float vKind;
float land(vec2 p) { return texture(uGround, clamp(p / (uReach * 2.5) + 0.5, 0.01, 0.99)).r; }
void main() {
  float t = uAge, g = 1.0 - exp(-t / 9.0), e0 = 1.0 - exp(-t * 3.2), h = uUp + uTall * (1.0 - exp(-t / 7.5)), phi = seed.x * 6.2832, size = 0.0, heat = 0.0, squash = 1.0, fade = 1.0 - smoothstep(62.0, 104.0, t + seed.w * 14.0);
  vec2 rd = vec2(cos(phi), sin(phi)); vec3 c = vec3(0.0), mid = vec3(0.0, h, 0.0);
  if (kind < 0.5) {
    float roll = 7.0 * (1.0 - exp(-t / 9.0)) + t * 0.05, th = seed.y * 6.2832 - roll, M = uWide * (0.16 + 0.44 * g), m = uWide * (0.15 + 0.33 * g) * (0.45 + 0.55 * sqrt(seed.z));
    c = mid + vec3(rd.x * (M + m * cos(th)), m * 0.74 * sin(th) + uWide * 0.05 * g, rd.y * (M + m * cos(th))) * e0;
    size = uWide * (0.12 + 0.15 * g) * (0.65 + 0.7 * seed.w) * e0; heat = exp(-t / (3.2 + 4.5 * seed.z)) * (0.75 - 0.35 * cos(th));
  } else if (kind < 1.5) {
    float u = fract(seed.y + 0.9 * (1.0 - exp(-t / 14.0)) + t * 0.006), low = (1.0 - u) * (1.0 - u), w = uWide * (0.1 + 0.16 * low * uDirt + 0.09 * smoothstep(0.72, 1.0, u)) * (0.5 + 0.6 * seed.z), a = phi + u * 2.4 + t * 0.09 * exp(-t / 40.0), on = smoothstep(0.7, 3.2, t) * mix(smoothstep(0.35, 0.75, u + t * 0.03), 1.0, uDirt);
    c = vec3(cos(a) * w, mix(land(vec2(0.0)) - 2.0, h, u), sin(a) * w); size = uWide * (0.125 + 0.07 * low + 0.05 * u) * (0.7 + 0.6 * seed.w) * on; heat = exp(-t / (2.6 + 3.0 * seed.w)) * 0.8 * smoothstep(0.1, 0.8, u);
  } else if (kind < 2.5) {
    float r = uReach * (0.1 + 0.56 * (1.0 - exp(-t / 3.8))) * (0.42 + 0.58 * seed.z) + t * 0.5; vec2 q = rd * r; size = uReach * (0.03 + 0.045 * (1.0 - exp(-t / 6.0))) * (0.6 + 0.8 * seed.w) * smoothstep(0.25, 1.6, t) * (0.45 + 0.55 * uDirt) * (1.0 - smoothstep(20.0, 46.0, t + seed.y * 12.0));
    c = vec3(q.x, land(q) + size * (0.25 + 0.6 * seed.y), q.y); heat = exp(-t / 1.6) * 0.5 * (1.0 - seed.z); squash = 0.8;
  } else if (kind < 3.5) {
    float r = uFront * t * (0.985 + 0.03 * seed.z), k = r / (uReach * 1.2); vec2 q = rd * r; size = (1.4 + uReach * 0.028) * (0.5 + 0.9 * seed.w) * (1.0 - smoothstep(0.7, 1.0, k)) * smoothstep(0.03, 0.12, k);
    c = vec3(q.x, land(q) + size * (0.15 + 0.7 * seed.y), q.y); squash = 1.1;
  } else if (kind < 4.5) {
    float r = uWide * (0.3 + 0.95 * (1.0 - exp(-max(0.0, t - 2.0) / 5.0))) * (0.92 + 0.16 * seed.z); c = vec3(rd.x * r, mix(uUp, h, 0.66) + uWide * 0.03 * (seed.y - 0.5), rd.y * r); size = uWide * 0.1 * (0.6 + 0.8 * seed.w) * smoothstep(2.0, 4.5, t) * (1.0 - smoothstep(13.0, 24.0, t + seed.y * 4.0)); squash = 0.26;
  } else {
    float r = uFire * (1.0 - exp(-t * 6.0)); c = mid * vec3(1.0, 1.0, 1.0) + vec3(rd.x, seed.y - 0.5, rd.y) * r * 0.3; size = r * (0.75 + 0.35 * seed.w) * (1.0 - smoothstep(1.8, 5.5, t + seed.z)); heat = 1.6 * exp(-t / 2.4) + 0.35;
  }
  size *= 0.35 + 0.65 * fade; c.xz += uWind * t * max(0.0, c.y) / max(uTall, 1.0) * 1.6;
  // Lumps are never round.
  float bump = n3(position * 1.9 + seed.xyz * 40.0) * 0.55 + n3(position * 4.3 - seed.zxy * 30.0 + t * 0.05) * 0.25;
  vec3 p = position * (0.72 + bump * 0.75) * size; p.y *= squash;
  vec4 w = modelMatrix * vec4(c + p, 1.0); vWorld = w.xyz; vL = position; vN = normalize(position); vC = normalize(c + p * 0.4 - (kind < 0.5 ? mid - vec3(0.0, uWide * 0.2, 0.0) : vec3(0.0, c.y, 0.0)) + vec3(0.0, 0.001, 0.0)); vS = seed; vHeat = heat; vFade = fade; vKind = kind;
  gl_Position = size < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * w;
}`
export const CLOUD_FS = /* glsl */ `
${COMMON}
${SKYFN}
${NOISE}
uniform float uAge, uTall, uBase; uniform vec3 uSoil;
in vec3 vWorld, vN, vC, vL; flat in vec4 vS; in float vHeat, vFade; flat in float vKind; out vec4 o;
void main() {
  vec3 q = vL;
#ifndef HD
  q = (floor(q * 7.0) + 0.5) / 7.0; // built from blocks, like everything else
#endif
  float n = n3(q * 3.1 + vS.xyz * 50.0 + vec3(0.0, -uAge * 0.12, 0.0)) * 0.62 + n3(q * 7.3 + vS.zyx * 20.0) * 0.38;
  vec3 v = uCam - vWorld; float d = length(v); v /= d;
  float rim = abs(dot(normalize(vN), v)), dith = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  if (rim < 0.42 * dith * (0.5 + n) || vFade * 1.25 < dith + n * 0.25) discard;
  vec3 N = normalize(mix(normalize(q + 0.0001), vC, 0.42) + (n - 0.5) * 0.5);
  float old = smoothstep(2.0, 22.0, uAge), high = clamp((vWorld.y - uBase) / max(uTall, 1.0), 0.0, 1.2);
  vec3 tone = vKind > 3.5 ? vec3(0.9) : vKind > 1.5 ? uSoil * 1.15 : mix(mix(uSoil * 0.8, vec3(0.2, 0.17, 0.155), 0.5), mix(uSoil, vec3(0.74, 0.71, 0.68), 0.35 + 0.5 * high), old * (0.35 + 0.65 * high));
  float sun = max(0.0, dot(N, uSunDir) * 0.72 + 0.28), up = 0.62 + 0.38 * N.y;
  vec3 c = tone * (0.72 + 0.5 * n) * (uAmb * up * 1.15 + uSunCol * sun * 0.85);
  // What is still hot glows through the gaps.
  float heat = vHeat * (0.55 + 0.95 * (1.0 - n)) * (0.7 + 0.5 * rim);
  vec3 glow = mix(vec3(0.55, 0.05, 0.01), vec3(1.5, 0.34, 0.05), smoothstep(0.12, 0.42, heat)); glow = mix(glow, vec3(2.6, 1.35, 0.42), smoothstep(0.42, 0.85, heat)); glow = mix(glow, vec3(4.2, 3.6, 2.8), smoothstep(0.85, 1.5, heat));
  c = mix(c, glow, smoothstep(0.08, 0.36, heat));
  if (uMedium.a > 0.0) { o = vec4(applyFog(c, vWorld), 1.0); return; }
  // It stands higher than the land goes on, so it is seen through far more air. Only its foot is lost where the land ends.
  float f = 1.0 - exp(-pow(d / 1250.0, 2.0) * (1.0 + uRain * 5.0)); f = max(f, smoothstep(uFog.x * 1.1, uFog.y * 1.5, d) * (1.0 - smoothstep(0.0, 0.42, high)));
  o = vec4(mix(c, skyBase(vec3(-v.x, max(-v.y, 0.0) * 0.35, -v.z)), f), 1.0);
}`
/** The wave itself: a thin shell of pressed air that bends what is behind it a little brighter. */
export const WAVE_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uSize;
in vec3 position; out vec3 vWorld, vN;
void main() { vN = position; vec4 w = modelMatrix * vec4(position * uSize, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
export const WAVE_FS = /* glsl */ `
${COMMON}
uniform float uPower; in vec3 vWorld, vN; out vec4 o;
void main() { vec3 v = normalize(uCam - vWorld); float e = 1.0 - abs(dot(normalize(vN), v)), a = pow(e, 5.0) * uPower * smoothstep(-0.05, 0.1, vN.y + 0.05), f = exp(-pow(length(uCam - vWorld) / 1100.0, 2.0)); o = vec4((uHorizon * 0.6 + uAmb * 0.8 + 0.12) * a * f, 1.0); }`
