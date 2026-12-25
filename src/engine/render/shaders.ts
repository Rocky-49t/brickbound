export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;
uniform vec3 uCam;
uniform float uTime;
uniform vec3 uSunDir;     // towards the brighter of sun and moon
uniform vec3 uSunCol;
uniform vec3 uRealSun;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uAmb;
uniform float uNight;
uniform float uRain;
uniform vec2 uFog;
uniform vec3 uOrigin;     // whole blocks taken off every position, so numbers stay small
uniform vec4 uMedium;     // colour and density when the camera is inside a fluid
uniform float uDeep;      // 1 when the camera is far from any daylight
uniform vec4 uHullQ, uHullA, uHullB; // the dry hull around the camera: how it is turned, and where it ends as seen from there. A.w says whether there is one, B.w how far up the surface is
`
export const SKYFN = /* glsl */ `
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - pow(1.0 - h, 3.0));
  float s = max(dot(normalize(vec3(d.x, max(d.y, 0.0) * 0.6, d.z)), normalize(vec3(uRealSun.x, max(uRealSun.y, 0.0) * 0.6, uRealSun.z))), 0.0);
  float low = exp(-h * 5.0 + min(d.y, 0.0) * 2.2);
  c += uGlow * (pow(s, 6.0) * 0.7 + pow(s, 48.0) * 0.8 + 0.1) * low;
  return c;
}
/** Hides the coarse steps of the small colour format. */
vec3 grain(vec3 c) { float r = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; return c * (1.0 + r * vec3(0.016, 0.016, 0.032)); }
/** How much of the way to a place leads through water. */
float wetWay(vec3 v) {
  float l = length(v); if (uHullA.w < 0.5) return l;
  vec3 d = v / max(l, 0.001), q = uHullQ.xyz, e = d + 2.0 * cross(q, cross(q, d) + uHullQ.w * d);
  vec3 t = mix(uHullA.xyz, uHullB.xyz, step(0.0, e)) / (sign(e) * max(abs(e), vec3(0.0001)));
  float out_ = max(0.0, min(t.x, min(t.y, t.z)));
  if (d.y * out_ > uHullB.w) return 0.0;
  if (d.y > 0.0) l = min(l, uHullB.w / d.y);
  return max(0.0, l - out_);
}
/** Fog takes the colour of the air it goes through: that of the sky outdoors, near black where no daylight comes. */
vec3 applyFog(vec3 c, vec3 world, float sky) {
  vec3 v = world - uCam;
  if (uMedium.a > 0.0) { float w = wetWay(v); return mix(c * mix(vec3(1.0), uMedium.rgb * 1.6 + 0.35, 0.6 * smoothstep(0.0, 0.4, w)), uMedium.rgb, 1.0 - exp(-w * uMedium.a)); }
  float d = length(v.xz);
  float f = max(smoothstep(uFog.x, uFog.y, d), 1.0 - exp(-pow(d / uFog.y, 2.0) * (0.2 + uRain * 1.6)));
  if (f < 0.004) return c;
  vec3 dir = normalize(v);
  float dark = max(uDeep * uDeep, (1.0 - smoothstep(0.0, 0.55, sky)) * smoothstep(0.0, 0.3, uDeep));
  return grain(mix(c, skyBase(normalize(vec3(dir.x, dir.y < 0.0 ? dir.y : dir.y * 0.35, dir.z))) * (1.0 - dark * 0.975), f));
}
vec3 applyFog(vec3 c, vec3 world) { return applyFog(c, world, 1.0); }
`
export const LIGHTFN = /* glsl */ `
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMat[4];
uniform vec4 uCascade;    // far distance of each cascade
uniform int uCascades;
uniform float uShadowTexel;
uniform float uBright;
float gSun = 0.0;         // how much of the sun reached the point last lit
uniform vec4 uLamps[6];   // lights that players carry: place and strength
uniform int uLampCount;
uniform vec4 uSpotAt[4];  // headlights: place and strength, direction and reach
uniform vec4 uSpotTo[4];
uniform int uSpotCount;
float shadowAt(vec3 w, vec3 n, float open) {
  if (uCascades == 0) return open;
  float d = distance(w, uCam);
  int c = 0;
  for (int i = 0; i < 4; i++) { if (i < uCascades && d > uCascade[i]) c = i + 1; }
  if (c >= uCascades) return open;
  vec3 p = w + n * (0.06 + 0.07 * float(c)) ;
  vec4 q = uShadowMat[c] * vec4(p, 1.0);
  float r = 0.0;
  vec2 lo = uCascades == 1 ? vec2(0.0) : vec2(float(c & 1), float(c >> 1)) * 0.5;
  vec2 hi = lo + (uCascades == 1 ? 1.0 : 0.5);
  #ifdef SOFT
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 uv = clamp(q.xy + vec2(x, y) * uShadowTexel, lo + uShadowTexel, hi - uShadowTexel);
    r += texture(uShadow, vec3(uv, q.z));
  }
  r /= 9.0;
  #else
  for (int i = 0; i < 4; i++) {
    vec2 uv = clamp(q.xy + (vec2(i & 1, i >> 1) - 0.5) * 1.3 * uShadowTexel, lo + uShadowTexel, hi - uShadowTexel);
    r += texture(uShadow, vec3(uv, q.z)) * 0.25;
  }
  #endif
  float edge = uCascade[uCascades - 1];
  return mix(r, open, smoothstep(edge * 0.82, edge, d));
}
vec3 lit(vec3 albedo, vec3 n, vec3 w, vec2 light, float ao) {
  light = clamp(light, 0.0, 1.0); // multisampled edges can extrapolate below zero
  float s = light.x, open = smoothstep(0.8, 1.0, s);
  float sky = pow(s, 1.7);
  float nl = max(dot(n, uSunDir), 0.0);
  float sh = nl > 0.0 && s > 0.05 ? shadowAt(w, n, open) * smoothstep(0.0, 0.12, s) : 0.0;
  gSun = sh;
  vec3 hemi = uAmb * (0.72 + 0.28 * n.y + 0.06 * abs(n.x));
  for (int i = 0; i < 6; i++) { if (i >= uLampCount) break; vec3 to = uLamps[i].xyz - w; float d = length(to); light.y = max(light.y, (uLamps[i].w - d / 15.5) * (0.82 + 0.18 * dot(n, to) / max(d, 0.01))); }
  float lamp = pow(light.y, 1.6), spot = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= uSpotCount) break;
    vec3 to = w - uSpotAt[i].xyz; float d = max(length(to), 0.05), c = dot(to, uSpotTo[i].xyz) / d, near = clamp(1.0 - d / uSpotTo[i].w, 0.0, 1.0), f = -dot(n, to) / d;
    spot = max(spot, uSpotAt[i].w * smoothstep(0.87, 0.985, c) * near * near * smoothstep(-0.08, 0.04, f) * (0.6 + 0.4 * f));
  }
  vec3 warm = mix(vec3(1.0, 0.67, 0.43), vec3(1.0, 0.85, 0.65), lamp) * lamp * 1.25;
  vec3 l = hemi * sky + uSunCol * nl * sh + warm * (0.86 + 0.14 * n.y) + uBright * vec3(0.8, 0.9, 1.0) + vec3(1.0, 0.95, 0.83) * spot * 1.15;
  return albedo * l * mix(1.0, ao, 0.85);
}
`
/** For the realistic pack: surfaces with their own slopes that shine and mirror the sky. */
const GLOSS = /* glsl */ `
/** Which way a picture's right and up point on a surface. */
mat3 frame(vec3 n, vec3 p, vec2 dx, vec2 dy) {
  vec3 px = dFdx(p), py = dFdy(p), a = cross(py, n), b = cross(n, px);
  float s = dot(px, a) < 0.0 ? -1.0 : 1.0;
  return mat3(normalize((a * dx.x + b * dy.x) * s + 1e-9), normalize((a * dx.y + b * dy.y) * s + 1e-9), n);
}
/** Light mirrored by a lit surface: a glint of the sun and the sky around. Above 0.78 the surface is metal. */
vec3 shine(vec3 c, vec3 albedo, vec3 n, vec3 w, float g, vec2 light) {
  vec3 v = normalize(uCam - w); float e = exp2(3.0 + g * 7.5), nv = max(dot(n, v), 0.0), open = light.x * light.x * (1.0 - uDeep), metal = smoothstep(0.76, 0.82, g);
  float sp = pow(max(dot(n, normalize(v + uSunDir)), 0.0), e) * (e + 8.0) * 0.02 * g * g;
  c += uSunCol * gSun * sp * mix(vec3(0.35), albedo * 1.7, metal);
  if (g > 0.3) {
    vec3 r = reflect(-v, n); float up = smoothstep(-0.25, 0.2, r.y);
    vec3 sky = mix(uAmb * 0.45, skyBase(vec3(r.x, abs(r.y), r.z)), up) * open + vec3(1.0, 0.8, 0.55) * pow(light.y, 1.6) * 0.5;
    sky = mix(sky, vec3(dot(sky, vec3(0.34, 0.45, 0.21))) * vec3(1.05, 1.0, 0.94), metal * 0.72); // the ground is mirrored too, so metal keeps its own colour
    c = mix(c, sky * mix(vec3(1.0), albedo * 1.9, metal), mix((0.03 + 0.97 * pow(1.0 - nv, 5.0)) * g * g, 0.55, metal));
  }
  return c;
}
`
const NORMALS = /* glsl */ `
const vec3 NRM[14] = vec3[14](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1),
  vec3(0,.7071,-.7071),vec3(.7071,.7071,0),vec3(0,.7071,.7071),vec3(-.7071,.7071,0),
  vec3(0,-.7071,-.7071),vec3(.7071,-.7071,0),vec3(0,-.7071,.7071),vec3(-.7071,-.7071,0));
`
const SWAY = /* glsl */ `
vec3 swayed(vec3 w, vec3 p, uint kind) {
  #ifdef SWAY
  if (kind == 1u) {
    float t = uTime * 1.6 + w.x * 0.35 + w.z * 0.27;
    float k = fract(p.y) > 0.5 || fract(p.y) == 0.0 ? 1.0 : 0.25;
    w.xz += vec2(sin(t), cos(t * 0.83 + w.y)) * 0.045 * k * (1.0 + uRain);
  }
  #endif
  return w;
}
`
export const CHUNK_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, modelViewMatrix, projectionMatrix;
#ifdef FINE
layout(location = 0) in uvec4 fine;
#define data uvec2(0u, fine.w)
#else
layout(location = 0) in uvec2 data;
#endif
out vec3 vUv; out vec3 vWorld; out vec3 vLight; flat out vec3 vN; flat out uint vFlag;
#ifdef MANY
in mat4 instanceMatrix; in vec2 lit2; flat out vec2 vLit;
#endif
#ifdef BODY
out vec3 vAt; flat out vec3 vNl; uniform vec2 uBody;
#endif
${NORMALS}${SWAY}
const float D8 = 0.7071;
const vec2 DIR8[8] = vec2[8](vec2(1,0),vec2(D8,D8),vec2(0,1),vec2(-D8,D8),vec2(-1,0),vec2(-D8,-D8),vec2(0,-1),vec2(D8,-D8));
void main() {
  #ifdef FINE
  vec3 p = vec3(float(fine.x & 65535u), float(fine.x >> 16), float(fine.y & 65535u)) / 256.0;
  #else
  vec3 p = vec3(float(data.x & 1023u), float((data.x >> 10) & 1023u), float((data.x >> 20) & 1023u)) / 16.0;
  #endif
  uint n = data.y & 15u;
  vN = NRM[n];
  #ifdef BODY
  vNl = vN; vAt = p; p = swayed(p, p, (data.y >> 25) & 3u); // everything that must not swim over the blocks is worked out in their own grid
  #endif
  #if defined(ITEM) || defined(BODY)
  #ifdef MANY
  vN = mat3(instanceMatrix) * vN; vLit = lit2;
  #endif
  vN = normalize(mat3(modelMatrix) * vN);
  #endif
  #ifdef FINE
  vec2 uv = vec2(float(fine.z & 65535u), float(fine.z >> 16)) / 64.0;
  uint turn = (data.y >> 24) & 1u, ao = (fine.y >> 16) & 3u;
  #else
  vec2 uv = n < 2u ? p.zy : (n < 4u || n > 5u) ? p.xz : p.xy;
  uint turn = (data.y >> 24) & 1u, ao = data.x >> 30;
  #endif
  #ifdef FRESH
  vec3 at = floor(mod(modelMatrix[3].xyz + uOrigin + 0.5, 32.0)); // where this block will be in its chunk
  uv += n < 2u ? at.zy : (n < 4u || n > 5u) ? at.xz : at.xy;
  #endif
  bool flow = ((data.y >> 30) & 1u) == 1u;
  if (flow) { // moving fluid: slide the texture along
    vec2 dir = n == 2u ? DIR8[turn * 4u + ao] : vec2(0.0, -1.0);
    uv -= dir * uTime * (((data.y >> 25) & 3u) == 3u ? 0.35 : 1.1);
    ao = 3u;
  } else if (turn == 1u) uv = uv.yx;
  vUv = vec3(uv, float((data.y >> 4) & 1023u));
  vLight = vec3(float((data.y >> 14) & 31u), float((data.y >> 19) & 31u), 0.0) / 31.0;
  vLight.z = 0.4 + 0.2 * float(ao);
  // kind 0-1, glow 2, tint 3-4, moving 5
  vFlag = (data.y >> 25) & 63u;
  if ((vFlag & 28u) == 12u) { // a flame: one picture after another, each fire at its own moment
    vFlag = (vFlag & 7u) | 64u;
    vUv.z += float((int(uTime * 13.0) + int(ao) * 2) & 7);
  }
  #ifdef MANY
  p = (instanceMatrix * vec4(p, 1.0)).xyz;
  #endif
  vec4 w = modelMatrix * vec4(p, 1.0);
  #ifdef BODY
  vLight.x *= uBody.x; vLight.y = max(vLight.y, uBody.y);
  #else
  w.xyz = swayed(w.xyz, p, vFlag & 3u);
  #endif
  vWorld = w.xyz;
  #if !defined(ITEM) && !defined(BLEND)
  // Joined faces meet along edges without sharing corners, which leaves single bright pixels between them.
  // Growing each face by a quarter of a pixel closes those gaps, and by more along the view on ground seen at a flat angle.
  if (n < 6u && (vFlag & 1u) == 0u) {
    int k = gl_VertexID & 3, s = int(data.y >> 31), i = ((n == 0u || n == 2u || n == 5u) ? s + 4 - k : s + k) & 3;
    vec3 e = w.xyz - uCam; float far = max(length(e), 0.1);
    #ifdef BODY
    e = e * mat3(modelMatrix);
    #endif
    vec2 c = vec2(i == 1 || i == 2 ? 1.0 : -1.0, i > 1 ? 1.0 : -1.0);
    vec3 a = far * 0.0003 + min(abs(e) * 0.00012 * far / max(abs(dot(e, NRM[n])), 0.05), vec3(0.25));
    a *= n < 2u ? vec3(0.0, c.y, c.x) : n < 4u ? vec3(c.x, 0.0, c.y) : vec3(c.x, c.y, 0.0);
    #ifdef BODY
    a = mat3(modelMatrix) * a;
    #endif
    w.xyz += a;
  }
  #endif
  #ifdef ITEM
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  #else
  gl_Position = projectionMatrix * viewMatrix * w;
  #endif
  #ifdef HELD
  gl_Position.z = gl_Position.z * 0.01 - gl_Position.w * 0.985;
  #endif
}`
export const CHUNK_FS = /* glsl */ `
${COMMON}
#ifdef MANY
flat in vec2 vLit;
#define HELDLIGHT vLit
#else
#define HELDLIGHT uHeldLight
#endif
uniform sampler2DArray uTiles, uTint;
uniform float uAlpha;
uniform vec2 uHeldLight;
#if defined(BLEND) && !defined(BODY) && !defined(ITEM)
// Inside the hulls of the nearest vessels there is no sea.
uniform highp sampler3D uDry; uniform int uDryN; uniform mat4 uDryM[3]; uniform vec4 uDryB[3];
bool dryAt(vec3 w) {
  for (int i = 0; i < 3; i++) {
    if (i >= uDryN) break;
    vec3 q = (uDryM[i] * vec4(w, 1.0)).xyz;
    if (all(greaterThanEqual(q, vec3(0.0))) && all(lessThan(q, uDryB[i].xyz)) && texelFetch(uDry, ivec3(q.xy, q.z + uDryB[i].w), 0).r > 0.5) return true;
  }
  return false;
}
#endif
${SKYFN}${LIGHTFN}
#ifdef HD
uniform sampler2DArray uBumps, uRelief; uniform float uSnow;
${GLOSS}
#endif
in vec3 vUv; in vec3 vWorld; in vec3 vLight; flat in vec3 vN; flat in uint vFlag;
#ifdef BODY
in vec3 vAt; flat in vec3 vNl;
#define PLACE vAt
#define FACING vNl
#else
#define PLACE (vWorld + uOrigin)
#define FACING vN
#endif
out vec4 outColor;
void main() {
  uint kind = vFlag & 3u, tint = (vFlag >> 3) & 3u;
  #if defined(BLEND) && !defined(BODY) && !defined(ITEM)
  if (kind == 2u && uDryN > 0 && dryAt(vWorld - vN * 0.02)) discard;
  #endif
  #ifdef HD
  vec4 t; vec2 rel; vec3 nn = vN; float gloss, dist = distance(vWorld, uCam);
  {
    vec2 dx = dFdx(vUv.xy), dy = dFdy(vUv.xy), f = vUv.xy, sg = vec2(1.0); bool sw = false; mat3 F = frame(vN, vWorld, dx, dy);
    #if !((defined(CUT) || defined(BLEND) || defined(ITEM)) && !defined(FRESH) && !defined(FINE))
    if (kind == 2u && FACING.y > 0.5) { // walls keep their pictures in line, which join without seams
      vec2 b = floor(vUv.xy);
      uint h = (uint(int(b.x)) * 374761393u + uint(int(b.y)) * 668265263u) ^ (uint(int(floor(dot(PLACE, abs(FACING)) + 0.5)) & 255) * 2246822519u); h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16;
      f = vUv.xy - b - 0.5; sw = (h & 1u) != 0u; if (sw) { f = f.yx; dx = dx.yx; dy = dy.yx; }
      sg = vec2((h & 2u) != 0u ? -1.0 : 1.0, (h & 4u) != 0u ? -1.0 : 1.0); f = f * sg + 0.5; dx *= sg; dy *= sg;
    }
    #endif
    #if defined(SWAY) && !defined(CUT) && !defined(BLEND) && !defined(ITEM)
    if (dist < 10.0 && kind != 3u) { // near the camera, what stands out hides what lies behind it
      vec3 v = normalize(uCam - vWorld), q = vec3(dot(v, F[0]), dot(v, F[1]), max(dot(v, vN), 0.28)); if (sw) q.xy = q.yx;
      vec2 st = q.xy * sg / q.z * 0.042 * (1.0 - smoothstep(5.0, 10.0, dist)) / 5.0; float lay = 1.0, h = 0.0, was = 0.0, lod = 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) * 16384.0);
      for (int i = 0; i < 5; i++) { h = textureLod(uRelief, vec3(f, vUv.z), lod).r; if (h >= lay) break; was = lay - h; f -= st; lay -= 0.2; }
      f += st * clamp((h - lay) / max(h - lay + was, 0.001), 0.0, 1.0);
    }
    #endif
    t = textureGrad(uTiles, vec3(f, vUv.z), dx, dy); rel = textureGrad(uRelief, vec3(f, vUv.z), dx, dy).rg;
    vec2 s = vec2(0.0); if (dist < 48.0) s = (textureGrad(uBumps, vec3(f, vUv.z), dx, dy).rg * 2.0 - 1.004) * sg * (1.0 - smoothstep(30.0, 48.0, dist)); if (sw) s = s.yx;
    nn = normalize(F[0] * s.x + F[1] * s.y + vN * sqrt(max(1.0 - dot(s, s), 0.05))); gloss = rel.y;
    #ifndef ITEM
    vec3 wp = mod(PLACE, 3000.0); // broad stains and lighter patches, so that large areas do not repeat
    t.rgb *= 1.0 + 0.055 * (sin(wp.x * 0.83 + sin(wp.z * 0.57 + wp.y * 0.41) * 1.9) + sin(wp.z * 0.71 - wp.y * 0.93 + sin(wp.x * 0.37) * 2.3));
    float wet = uRain * (1.0 - uSnow) * step(0.5, vN.y) * smoothstep(0.85, 1.0, vLight.x) * smoothstep(0.02, 0.10, max(t.r, max(t.g, t.b)));
    t.rgb *= 1.0 - 0.36 * wet; gloss = mix(gloss, max(gloss, 0.74 - rel.x * 0.5), wet); nn = normalize(mix(nn, vN, wet * 0.6 * (1.0 - rel.x)));
    #endif
  }
  #elif (defined(CUT) || defined(BLEND) || defined(ITEM)) && !defined(FRESH) && !defined(FINE)
  vec4 t = texture(uTiles, vUv);
  #else
  vec4 t;
  if (kind == 2u) { // ground: turned or mirrored differently on every block
    vec2 b = floor(vUv.xy), f = vUv.xy - b - 0.5;
    uint h = (uint(int(b.x)) * 374761393u + uint(int(b.y)) * 668265263u) ^ (uint(int(floor(dot(PLACE, abs(FACING)) + 0.5)) & 255) * 2246822519u); h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16;
    if ((h & 1u) != 0u) f = f.yx;
    f *= vec2((h & 2u) != 0u ? -1.0 : 1.0, (h & 4u) != 0u ? -1.0 : 1.0);
    t = textureGrad(uTiles, vec3(f + 0.5, vUv.z), dFdx(vUv.xy), dFdy(vUv.xy));
  } else t = texture(uTiles, vUv);
  #endif
  #ifdef CUT
  float cutAt = mix(0.5, 0.22, smoothstep(30.0, 160.0, distance(vWorld, uCam)));
  if (t.a < cutAt) discard;
  t.a = 1.0;
  #endif
  if (tint != 0u) {
    #if defined(ITEM) || defined(BODY)
    vec3 k = vec3(1.0);
    #else
    vec3 k = texture(uTint, vec3(vWorld.xz / 1024.0, float(tint - 1u))).rgb * 3.984;
    #endif
    #if defined(CUT) || defined(BLEND)
    t.rgb *= k;
    #else
    t.rgb *= mix(vec3(1.0), k, clamp((1.0 - t.a) * 2.5, 0.0, 1.0)); // alpha marks the tinted pixels
    #endif
  }
  #if defined(BLEND) && !defined(ITEM)
  if (kind == 2u && vN.y > 0.5) { // from afar, broad swells instead of a repeating tile
    vec2 g = vWorld.xz + uOrigin.xz;
    float s = sin(g.x * 0.11 + uTime * 0.25 + sin(g.y * 0.07) * 2.0) * sin(g.y * 0.13 - uTime * 0.2 + sin(g.x * 0.05) * 2.0);
    t.rgb = mix(t.rgb, textureLod(uTiles, vUv, 4.0).rgb * (0.97 + 0.1 * s), smoothstep(10.0, 60.0, distance(vWorld, uCam)) * 0.9);
  }
  #endif
  vec3 light = vLight;
  #ifdef ITEM
  light = vec3(HELDLIGHT, 1.0);
  #endif
  vec3 c;
  if (kind == 3u) { // lava: slow bright veins
    #ifdef HD
    vec2 q = vUv.xy;
    #else
    vec2 q = floor(vUv.xy * 16.0) / 16.0;
    #endif
    float a = sin(q.x * 2.1 + uTime * 0.5 + sin(q.y * 1.7 - uTime * 0.3) * 1.6) * sin(q.y * 2.3 - uTime * 0.4 + sin(q.x * 1.3) * 1.4);
    c = t.rgb * (1.5 + a * 0.55) + vec3(0.5, 0.1, 0.0) * smoothstep(0.4, 1.0, a);
  } else if ((vFlag & 64u) != 0u) c = t.rgb * mix(vec3(1.25, 0.85, 0.6), vec3(1.7, 1.45, 1.1), t.g); // fire stays orange however bright it is
  else if ((vFlag & 4u) != 0u) c = t.rgb * mix(1.25, 2.6, pow(max(t.r, max(t.g, t.b)), 4.0));
  #ifdef HD
  else { c = lit(t.rgb, nn, vWorld, light.xy, light.z); if (kind != 2u || vN.y < 0.5 || uRain > 0.0) c = shine(c, t.rgb, nn, vWorld, gloss, light.xy); else c = shine(c, t.rgb, nn, vWorld, min(gloss, 0.3), light.xy); }
  #else
  else c = lit(t.rgb, vN, vWorld, light.xy, light.z);
  #endif
  float a = t.a;
  #ifdef BLEND
  vec3 v = normalize(vWorld - uCam);
  if (kind == 2u) {
    vec3 n = vN;
    #ifdef HD
    vec2 q = vWorld.xz + uOrigin.xz;
    #else
    vec2 q = floor((vWorld.xz + uOrigin.xz) * 8.0) / 8.0;
    #endif
    if (vN.y > 0.5) {
      float near = 1.0 - smoothstep(8.0, 48.0, distance(vWorld, uCam)); // small ripples would line up into a grid far away
      float w1 = sin(q.x * 0.31 + q.y * 0.17 + uTime * 0.7 + sin(q.y * 0.09) * 3.0), w2 = sin(q.y * 0.27 - q.x * 0.13 - uTime * 0.6 + sin(q.x * 0.11) * 3.0);
      n = normalize(vec3((sin(q.x * 1.9 + uTime * 1.4) * 0.05 + sin(q.y * 3.1 - uTime) * 0.03) * near + w1 * 0.022, 1.0, cos(q.y * 2.1 + uTime * 1.2) * 0.05 * near + w2 * 0.022));
      #ifdef HD
      vec2 r1 = texture(uBumps, vec3(q * 0.31 + vec2(uTime * 0.045, uTime * 0.02), vUv.z)).xy + texture(uBumps, vec3(q.yx * 0.17 - vec2(uTime * 0.02, uTime * 0.031), vUv.z)).xy - 1.004;
      n = normalize(n + vec3(r1.x, 0.0, r1.y) * 1.5 * (1.0 - smoothstep(20.0, 90.0, distance(vWorld, uCam)) * 0.8));
      #endif
    }
    vec3 r = reflect(v, n);
    float fr = 0.04 + 0.96 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
    if (uMedium.a > 0.0) fr *= 0.3;
    c = mix(c, skyBase(vec3(r.x, abs(r.y), r.z)) * light.x * (1.0 - uDeep), fr * 0.8);
    c += uSunCol * pow(max(dot(r, uSunDir), 0.0), 220.0) * 3.0 * light.x;
    a = mix(a, 0.96, fr);
  } else {
    #ifdef HD
    vec3 r = reflect(v, nn);
    #else
    vec3 r = reflect(v, vN);
    #endif
    float fr = pow(1.0 - max(dot(-v, vN), 0.0), 4.0);
    c = mix(c, skyBase(vec3(r.x, abs(r.y), r.z)) * light.x, fr * 0.45);
    c += uSunCol * pow(max(dot(r, uSunDir), 0.0), 120.0) * light.x;
  }
  outColor = vec4(applyFog(c, vWorld, light.x), a * uAlpha);
  #else
  outColor = vec4(applyFog(c, vWorld, light.x), uAlpha);
  #endif
}`
export const DEPTH_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
#ifdef FINE
layout(location = 0) in uvec4 fine;
#define data uvec2(0u, fine.w)
#else
layout(location = 0) in uvec2 data;
#endif
out vec3 vUv;
${SWAY}
void main() {
  #ifdef FINE
  vec3 p = vec3(float(fine.x & 65535u), float(fine.x >> 16), float(fine.y & 65535u)) / 256.0;
  vUv = vec3(float(fine.z & 65535u) / 64.0, float(fine.z >> 16) / 64.0, float((data.y >> 4) & 1023u));
  #else
  vec3 p = vec3(float(data.x & 1023u), float((data.x >> 10) & 1023u), float((data.x >> 20) & 1023u)) / 16.0;
  uint n = data.y & 15u;
  vUv = vec3(n < 2u ? p.zy : (n < 4u || n > 5u) ? p.xz : p.xy, float((data.y >> 4) & 1023u));
  #endif
  vec4 w = modelMatrix * vec4(p, 1.0);
  w.xyz = swayed(w.xyz, p, (data.y >> 25) & 3u);
  gl_Position = projectionMatrix * viewMatrix * w;
  if (((data.y >> 27) & 7u) == 3u) gl_Position = vec4(0.0, 0.0, -9.0, 1.0); // flames throw no shadow
}`
export const DEPTH_FS = /* glsl */ `
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray uTiles;
in vec3 vUv; out vec4 o;
void main() {
  #ifdef CUT
  if (texture(uTiles, vUv).a < 0.4) discard;
  #endif
  o = vec4(1.0);
}`
/** Vertex-coloured models: avatars, first-person arm, dropped tools. */
export const MODEL_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
in vec3 position; in vec3 normal; in vec3 color; in vec4 cell;
#ifdef BONES
in float part; uniform mat4 uBones[BONES];
#endif
#ifdef MANY
in mat4 instanceMatrix; in vec2 lit2; flat out vec2 vLit;
#endif
out vec3 vC; out vec3 vN; out vec3 vWorld; out vec3 vLocal; out vec2 vCell; flat out vec4 vStuff;
void main() {
  vCell = cell.xy; vStuff = vec4(mod(cell.z, 64.0), mod(cell.w, 64.0), floor(cell.z / 64.0), floor(cell.w / 64.0)); // size, material, seed
  vC = color; vLocal = position - normal * 0.02;
  vec4 p = vec4(position, 1.0); vec3 nn = normal;
  #ifdef BONES
  mat4 bone = uBones[int(part + 0.5)]; p = bone * p; nn = mat3(bone) * nn; vLocal += part * 3.1;
  #endif
  #ifdef MANY
  vLit = lit2; p = instanceMatrix * p; nn = mat3(instanceMatrix) * (nn / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));
  #endif
  vN = normalize(mat3(modelMatrix) * nn);
  vWorld = (modelMatrix * p).xyz;
  // Straight from the model to the eye: by way of the world, rounding would make the layers of a tiny figure show through each other.
  gl_Position = projectionMatrix * modelViewMatrix * p;
  #ifdef HELD
  gl_Position.z = gl_Position.z * 0.01 - gl_Position.w * 0.985;
  #endif
}`
/** Creatures seen by the sun. */
export const BONE_DEPTH_VS = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix, uBones[BONES];
in vec3 position; in float part;
void main() { gl_Position = projectionMatrix * modelViewMatrix * uBones[int(part + 0.5)] * vec4(position, 1.0); }`
export const BONE_DEPTH_FS = /* glsl */ `precision highp float; out vec4 o; void main() { o = vec4(1.0); }`
export const MODEL_FS = /* glsl */ `
${COMMON}
#ifdef MANY
flat in vec2 vLit;
#define uLight vLit
#else
uniform vec2 uLight;
#endif
uniform float uFlash, uGrain;
${SKYFN}${LIGHTFN}
in vec3 vC; in vec3 vN; in vec3 vWorld; in vec3 vLocal; in vec2 vCell; flat in vec4 vStuff; out vec4 outColor;
#ifdef HD
${GLOSS}
float hv(vec2 p) { p = fract((p + vStuff.w * 7.13) * vec2(0.1234, 0.4562)); p += dot(p, p + 45.32); return fract(p.x * p.y * 3.17); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hv(i), hv(i + vec2(1, 0)), f.x), mix(hv(i + vec2(0, 1)), hv(i + vec2(1, 1)), f.x), f.y); }
float vn3(vec3 p) { return mix(vn(p.xy + floor(p.z) * 17.3), vn(p.xy + floor(p.z) * 17.3 + 17.3), smoothstep(0.0, 1.0, fract(p.z))); }
/** Tilts a surface by how a height changes across the screen. */
vec3 tilt(vec3 n, vec3 p, float h) { vec3 a = dFdx(p), b = dFdy(p), r = cross(b, n), s = cross(n, a); float d = dot(a, r); vec3 g = sign(d) * (dFdx(h) * r + dFdy(h) * s); return normalize(abs(d) * n - g); }
/** The same stuffs as below, seen up close: threads, strands, brushed metal, grained leather, cut stones. */
vec3 real(vec3 c, int m, float near, out float glow, out float g, out float h) {
  vec2 p = vCell, s = vStuff.xy, e = min(p, s - p); float up = p.y / s.y, k = 1.0; glow = 0.0; h = 0.0; g = 0.1;
  float edge = smoothstep(0.0, 0.42, min(e.x, e.y)), wide = vn(p * 0.45) - 0.5;
  if (m == 1) { k = 0.98 + wide * 0.10 + (vn(p * 9.0) - 0.5) * 0.05 * near; h = vn(p * 11.0) * 0.012 * near; g = 0.32; c *= mix(vec3(0.97, 0.93, 0.92), vec3(1.03, 1.0, 0.97), vn(p * 0.8 + 4.0)); }
  else if (m == 2 || m == 8) { vec2 q = p * 9.0; float w = sin(q.x * 3.1416) * sin(q.y * 3.1416), fold = vn(vec2(p.x * 0.5 + wide * 1.5, p.y * 0.22)); k = 0.86 + fold * 0.24 + w * 0.10 * near + (up - 0.5) * 0.08; h = fold * 0.16 + w * 0.016 * near; g = 0.04; if (p.y < 0.55 || p.y > s.y - 0.55) { k *= 0.88; h += 0.03; } if (m == 8) k *= 0.96 + 0.08 * step(0.5, fract(p.x * 0.5)); }
  else if (m == 3) { float st = vn(vec2(p.x * 8.0 + sin(p.y * 0.8) * 0.8, p.y * 0.35)), lock = vn(vec2(p.x * 1.3, p.y * 0.2)); k = 0.62 + st * 0.42 * mix(0.6, 1.0, near) + lock * 0.32; h = st * 0.05 * near + lock * 0.12; g = 0.42; }
  else if (m == 4) { float br = vn(vec2(p.x * 0.5, p.y * 26.0)), sc = smoothstep(0.86, 0.93, vn(vec2(p.x * 1.1 + p.y * 0.8, (p.y - p.x) * 9.0))), dent = vn(p * 0.7); k = 0.88 + (br - 0.5) * 0.12 * near + sc * 0.14 * near + dent * 0.12 + (1.0 - edge) * 0.22; h = dent * 0.05 + br * 0.004 * near; g = 0.93 - dent * 0.08; }
  else if (m == 5) { float gr = vn(p * 6.0) * 0.6 + vn(p * 13.0) * 0.4, cr = 1.0 - abs(vn(p * 1.1) * 2.0 - 1.0); k = 0.80 + gr * 0.26 * mix(0.5, 1.0, near) + wide * 0.16; h = gr * 0.03 * near - pow(cr, 8.0) * 0.05; g = 0.36; if (min(s.x, s.y) > 3.5) { float d = min(e.x, e.y); if (abs(d - 0.8) < 0.13 && fract((e.x < e.y ? p.y : p.x) * 1.6) < 0.62) { k += 0.34; h += 0.03; } } }
  else if (m == 6) { vec2 q = p * 0.55 + vStuff.w, i = floor(q), f = fract(q) - 0.5; float up1 = f.x > f.y ? 1.0 : -1.0, up2 = f.x > -f.y ? 1.0 : -1.0, a = hv(i + up1 * 0.3 + up2 * 0.7); k = 0.74 + a * 0.52; h = (f.x * up1 + f.y * up2) * (0.12 + a * 0.12); g = 0.74; }
  else if (m == 7) { float n = vn(p * 0.7) * 0.6 + vn(p * 1.7) * 0.4, cr = 1.0 - smoothstep(0.0, 0.055, abs(n - 0.5)); k = 0.5 + vn(p * 3.0) * 0.4 + (1.0 - edge) * 0.2; h = n * 0.1 - cr * 0.05; glow = cr * smoothstep(0.35, 0.6, vn(p * 0.4 + 9.0)); g = 0.7; }
  #ifdef BONES
  // What creatures are made of: see HIDE in creature.ts.
  else if (m == 10) { float st = vn(vec2(p.x * 13.0 + vn(p * 1.2) * 2.0, p.y * 2.4)), ms = vn(p * 0.55); k = 0.86 + (st - 0.5) * 0.26 * near + 0.06 + ms * 0.18; h = st * 0.05 * near + ms * 0.3; g = 0.34; }
  else if (m == 11) { float w = vn(p * 0.9) * 2.2, st = vn(vec2(p.x * 7.0 + w * 2.0, p.y * 1.1 - w)), s2 = vn(vec2(p.x * 15.0 + w, p.y * 2.2)), cl = vn(vec2(p.x * 1.6 + w * 0.5, p.y * 0.6)); k = 0.70 + st * 0.28 + (s2 - 0.5) * 0.2 * near + cl * 0.28; h = st * 0.12 + cl * 0.3 + s2 * 0.04 * near; g = 0.16; c = mix(c, c * vec3(1.1, 1.06, 1.0) + 0.02, st * cl); }
  else if (m == 12) { float a = 1.0 - abs(vn(p * 1.5) * 2.0 - 1.0), b = 1.0 - abs(vn(p * 3.4 + 5.0) * 2.0 - 1.0), d = vn(p * 10.0); k = 0.68 + a * 0.2 + b * 0.22 + (d - 0.5) * 0.1 * near; h = a * 0.5 + b * 0.22 + d * 0.03 * near; g = 0.03; }
  else if (m == 13 || m == 14) { // feathers and scales lie on each other like tiles
    vec2 q = p * (m == 14 ? vec2(1.9, 2.2) : vec2(1.15, 0.95)); if (m == 13) q += (vec2(vn(p * 0.9), vn(p * 0.9 + 7.0)) - 0.5) * 0.7; float row = floor(q.y); q.x += mod(row, 2.0) * 0.5; vec2 f = vec2(fract(q.x) - 0.5, 1.0 - fract(q.y)); float d = length(f * vec2(1.25, 0.92)), in1 = smoothstep(1.02, 0.9, d), a = hv(vec2(floor(q.x), row));
    k = m == 13 ? mix(0.86, 0.90 + a * 0.12, in1) - smoothstep(0.2, 0.0, abs(d - 0.93)) * 0.07 : mix(0.66, 0.84 + a * 0.2 + (1.0 - f.y) * 0.1, in1) - smoothstep(0.12, 0.0, abs(d - 0.93)) * 0.14; h = in1 * 0.12 + (1.0 - d) * 0.1; g = m == 14 ? 0.62 : 0.2;
    if (m == 13) { float bar = vn(vec2(f.x * 26.0, f.y * 7.0 + abs(f.x) * 22.0)); k += (bar - 0.5) * 0.18 * near - smoothstep(0.05, 0.0, abs(f.x)) * 0.1 * near; h += bar * 0.02 * near; }
  }
  else if (m == 15) { float a = vn(p * 0.8), b = vn(p * 3.1), d = vn(p * 9.0), line = smoothstep(0.0, 0.055, abs(vn(p * 0.42 + 3.0) - 0.5)) * mix(1.0, smoothstep(0.0, 0.05, abs(vn(p * 1.15 + 8.0) - 0.5)), step(0.52, a)), li = smoothstep(0.6, 0.8, vn(p * 0.9 + 11.0));
    k = (0.62 + a * 0.3 + b * 0.24 + (d - 0.5) * 0.2 * near) * mix(0.5, 1.0, line); h = a * 0.7 + b * 0.24 + d * 0.05 * near - (1.0 - line) * 0.5; c = mix(c, c * vec3(0.84, 1.03, 0.74), li * 0.7); g = 0.12; if (min(e.x, e.y) < 0.5 * vn(p * 1.7 + 4.0)) { k *= 0.8; h -= 0.3; } }
  else if (m == 16) { float a = vn(p * 1.3), b = vn(p * 4.0), d = vn(p * 11.0), rag = vn(p * 1.1 + 6.0) * 1.7 + b * 0.7 - 0.55; if (min(s.x, s.y) > 2.5 && min(e.x, e.y) < rag) discard; k = 0.46 + a * 0.36 + b * 0.42 + (d - 0.5) * 0.4 * near; h = b * 0.55 + a * 0.5 + d * 0.12 * near; c *= mix(vec3(0.82, 0.92, 0.66), vec3(1.2, 1.12, 0.9), b); g = 0.05; }
  else if (m == 17) { float n = vn(vec2(p.x * 2.0, p.y * 0.7)), cr = smoothstep(0.035, 0.0, abs(vn(p * 1.3 + 7.0) - 0.5)) * step(0.5, vn(p * 0.6)), po = smoothstep(0.78, 0.9, vn(p * 7.0)); k = 0.86 + n * 0.2 - cr * 0.3 - po * 0.16 * near; h = n * 0.12 - cr * 0.12 - po * 0.04 * near; g = 0.46; c *= mix(vec3(1.0, 0.95, 0.84), vec3(1.0), vn(p * 0.5)); }
  else if (m == 18) { float a = vn(p * 0.9), b = vn(p * 3.0), v = smoothstep(0.045, 0.0, abs(vn(p * 1.1 + 2.0) - 0.5)); k = 0.84 + a * 0.18 + b * 0.10; c = mix(c, c * vec3(1.12, 0.84, 0.8), smoothstep(0.55, 0.85, vn(p * 0.45 + 20.0)) * 0.6); c = mix(c, c * vec3(0.72, 0.72, 0.86), v * 0.35); h = b * 0.14 + v * 0.08 + vn(p * 9.0) * 0.03 * near; g = 0.42; }
  else if (m == 19) { if (s.x > s.y) p = p.yx; float gr = vn(vec2(p.x * 7.0 + vn(p * 0.5) * 2.0, p.y * 0.35)), br = vn(vec2(p.x * 1.4, p.y * 0.2)); k = 0.70 + gr * 0.36 + br * 0.18; h = gr * 0.12 * near + br * 0.1; g = 0.18; }
  else if (m == 20) { float n = vn(p * 1.4), st = smoothstep(0.7, 0.95, vn(vec2(p.x * 11.0, p.y * 2.6))); k = 0.72 + n * 0.3 + st * 0.34 * near; h = n * 0.3 + st * 0.08 * near; g = 0.66 - st * 0.3; }
  else if (m == 21) { g = 0.72; k = 1.0; return c; }
  #endif
  h += (1.0 - (1.0 - edge) * (1.0 - edge)) * 0.06; k *= 0.84 + 0.16 * edge;
  h *= 0.11; return c * k;
}
#endif
float h2(vec2 p) { p += vStuff.w * 3.71; return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** Colours one pixel of skin, cloth, hair, metal, leather or gem. */
vec3 stuff(vec3 c, int m, out float glow) {
  glow = 0.0;
  vec2 q = floor(vCell + 0.001), s = vStuff.xy, e = min(q, s - 1.0 - q); // pixel, size, distance to the edge
  q = clamp(q, vec2(0.0), s - 1.0);
  float a = h2(q), b = h2(floor(q * 0.5) + 17.0), up = (q.y + 0.5) / s.y, k = 1.0;
  if (m == 1) k = 0.93 + (floor(a * 5.0) / 4.0) * 0.105 + (b - 0.5) * 0.05 + (up - 0.5) * 0.07 - (e.x < 0.5 ? 0.05 : 0.0);
  else if (m == 2 || m == 8) {
    k = 0.86 + floor(a * 5.0) * 0.058 + (b - 0.5) * 0.17 + (up - 0.5) * 0.14;
    if (q.y < 0.5) k -= 0.15; else if (q.y > s.y - 1.5) k += 0.06; // hem and shoulder
    if (e.x < 0.5) k -= 0.08;
    if (m == 8) k += mod(q.x + q.y, 2.0) * 0.07 - 0.035;
  } else if (m == 3) { k = 0.80 + h2(vec2(q.x, 3.0)) * 0.26 + a * 0.12 + smoothstep(0.25, 0.0, abs(up - 0.68)) * 0.13 - (q.y < 0.5 ? 0.10 : 0.0); }
  else if (m == 4) {
    float d = mod(q.x + q.y * 0.7 + vStuff.w, 7.0);
    k = 0.93 + a * 0.08 + (d < 1.6 ? 0.16 : d < 2.6 ? 0.07 : 0.0) + (up - 0.5) * 0.14;
    if (s.x > 2.5 && s.y > 2.5) { if (q.y > s.y - 1.5) k += 0.17; if (q.y < 0.5) k -= 0.24; if (q.x < 0.5) k += 0.06; if (q.x > s.x - 1.5) k -= 0.12; if (min(s.x, s.y) > 4.5 && e.x > 0.5 && e.x < 1.5 && e.y > 0.5 && e.y < 1.5) k *= 0.68; }
  } else if (m == 5) { k = 0.86 + a * 0.22 + (b - 0.5) * 0.12; if (min(s.x, s.y) > 3.5 && min(e.x, e.y) < 0.5) k -= 0.14; else if (min(s.x, s.y) > 4.5 && min(e.x, e.y) < 1.5 && mod(q.x + q.y, 2.0) < 0.5) k += 0.22; }
  else if (m == 6) { vec2 f = mod(q + vec2(vStuff.w, 0.0), 4.0); k = 0.82 + (f.x > f.y ? 0.22 : 0.0) + a * 0.14 + (f.x + f.y < 1.5 ? 0.34 : 0.0); if (q.y < 0.5) k -= 0.16; }
  else if (m == 7) { k = 0.76 + a * 0.34 + (b - 0.5) * 0.2; if (h2(floor(vec2(q.x * 0.34 + q.y * 0.5, q.y * 0.34)) + 41.0) > 0.8 && a > 0.62) glow = 1.0; if (q.y > s.y - 1.5) k += 0.3; if (q.y < 0.5) k -= 0.2; }
  // Hues drift a little as well, so that no two pixels are quite the same.
  return c * k * (vec3(1.0) + (vec3(h2(q + 5.0), h2(q + 9.0), h2(q + 13.0)) - 0.5) * 0.075);
}
void main() {
  vec3 n = normalize(vN), base = vC;
  float glow = 0.0; int mat = int(vStuff.z + 0.5);
  #ifdef HD
  float shineK = 0.0;
  { vec2 fw = fwidth(vCell); float px = max(fw.x, fw.y), near = clamp(1.4 - px * 12.0, 0.0, 1.0), h = 0.0;
    if (mat == 9) shineK = vCell.x; // an item, with its shine worked out already
    else if (mat > 0 && vC.r < 1.5) { base = real(vC, mat, near, glow, shineK, h); n = tilt(n, vWorld, h * clamp(1.5 - px * 2.0, 0.0, 1.0)); }
    else if (uGrain > 0.0) { // fur, feathers and scales
      vec3 q = vLocal * vec3(44.0, 13.0, 44.0); float a = vn3(q) * 0.6 + vn3(q * 2.1) * 0.4, b = vn3(vLocal * 3.0), l = clamp(1.5 - length(fwidth(vLocal)) * 34.0, 0.0, 1.0);
      base *= 0.98 + (a - 0.5) * 0.2 * l + (b - 0.5) * 0.16; n = tilt(n, vWorld, a * 0.007 * l); shineK = 0.12;
    }
  }
  #else
  if (mat > 0 && uGrain == 0.0 && vC.r < 1.5) { vec2 fw = fwidth(vCell); float near = clamp(1.7 - max(fw.x, fw.y) * 1.6, 0.0, 1.0); vec3 d = stuff(vC, mat, glow); base = mix(vC * 0.97, d, near); glow *= near; }
  if (uGrain > 0.0) { vec3 g = floor(vLocal * 8.8889 + 0.01); float h = fract(sin(dot(g, vec3(12.989, 78.233, 37.719))) * 43758.5453); base *= 1.0 + (floor(h * 4.0) / 3.0 - 0.5) * uGrain; }
  #endif
  vec3 c = vC.r > 1.5 ? (vC - 2.0) * 2.2 : lit(base, n, vWorld, uLight, 1.0);
  #ifdef HD
  if (vC.r < 1.5) c = shine(c, base, n, vWorld, shineK, uLight);
  #endif
  c = mix(c, vec3(2.4, 0.75, 0.12), glow * (0.75 + 0.25 * sin(uTime * 2.0 + vStuff.w + vCell.x)));
  c = mix(c, vec3(c.r * 0.6 + 0.55, c.g * 0.3, c.b * 0.3), uFlash);
  outColor = vec4(applyFog(c, vWorld, uLight.x), 1.0);
  #ifdef WATERY
  outColor.a = 0.68;
  #endif
}`
/** A beam of light in the dark: brightest at the lamp, fading along its way and towards its rim. */
export const BEAM_VS = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix;
in vec3 position; in mat4 instanceMatrix; in vec2 lit2; out float vD; out float vK; out vec3 vE; out vec3 vN;
void main() { vD = position.y; vK = lit2.x; mat4 m = modelViewMatrix * instanceMatrix; vec4 e = m * vec4(position, 1.0); vE = e.xyz; vN = normalize(mat3(m) * vec3(position.x, 0.0, position.z)); gl_Position = projectionMatrix * e; }`
export const BEAM_FS = /* glsl */ `
precision highp float;
in float vD; in float vK; in vec3 vE; in vec3 vN; out vec4 o;
void main() { float f = 1.0 - vD, side = abs(dot(normalize(vN), normalize(vE))); o = vec4(vec3(1.0, 0.94, 0.78) * f * f * smoothstep(0.0, 0.9, side) * vK, 1.0); }`
/** Flags in the wind: held at the pole, at the top, or lying still. */
export const FLAG_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform int uMode, uTurn; uniform vec2 uSpan; uniform float uSeed;
in vec3 position; in vec2 uv;
out vec2 vUv; out vec3 vN; out vec3 vWorld;
float lift(vec2 q) {
  float t = uTime + uSeed, w = 1.0 + uRain * 0.8;
  if (uMode == 0) { float m = q.x * uSpan.x; return (sin(m * 2.6 - t * 3.2 * w + q.y * 1.3) * 0.11 + sin(m * 4.7 - t * 5.1 * w) * 0.035) * smoothstep(0.0, 0.6, m / uSpan.x) * sqrt(uSpan.x); }
  if (uMode == 3) return 0.0;
  float d = (1.0 - q.y) * uSpan.y, s = sin(q.x * uSpan.x * 1.9 + t * 1.1) * 0.03 + sin(d * 2.1 - t * 1.5) * 0.025;
  return uMode == 1 ? 0.03 * d + (s + 0.055) * min(d, 1.0) : (s * 1.7 + sin(t * 0.9) * 0.03 * d) * min(d, 1.4);
}
void main() {
  vec3 X = normalize(modelMatrix[0].xyz), Y = normalize(modelMatrix[1].xyz), Z = normalize(modelMatrix[2].xyz);
  float z = lift(uv), dx = (lift(uv + vec2(0.02, 0.0)) - z) / (0.02 * uSpan.x), dy = (lift(uv + vec2(0.0, 0.02)) - z) / (0.02 * uSpan.y);
  vN = normalize(Z - X * dx - Y * dy);
  vec4 w = modelMatrix * vec4(position, 1.0); w.xyz += modelMatrix[2].xyz * z;
  if (uMode == 0) w.y -= uv.x * uv.x * 0.07 * uSpan.x * length(modelMatrix[2].xyz);
  vWorld = w.xyz;
  vec2 q = vec2(uv.x, 1.0 - uv.y) - 0.5; // the picture starts at the top left
  for (int i = 0; i < uTurn; i++) q = vec2(q.y, -q.x);
  vUv = q + 0.5;
  gl_Position = projectionMatrix * viewMatrix * w;
}`
export const FLAG_FS = /* glsl */ `
${COMMON}
uniform sampler2D uMap; uniform vec2 uLight; uniform int uMode;
${SKYFN}${LIGHTFN}
in vec2 vUv; in vec3 vN; in vec3 vWorld; out vec4 outColor;
void main() {
  vec3 n = normalize(vN); if (dot(n, uCam - vWorld) < 0.0) n = -n; // by the smooth normal: whole triangles would leave a jagged edge along folds
  vec3 a = texture(uMap, vUv).rgb;
  vec3 c = lit(a, uMode == 3 ? n : normalize(n + vec3(0.0, 0.55, 0.0)), vWorld, uLight, 1.0);
  outColor = vec4(applyFog(c, vWorld, uLight.x), 1.0);
}`
/** Name tags and speech bubbles: drawn after everything else, so light and fog leave them alone. */
export const LABEL_VS = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; in vec2 uv; out vec2 vUv;
void main() { vUv = uv; vec4 v = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); v.xy += position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz)); gl_Position = projectionMatrix * v; }`
export const LABEL_FS = /* glsl */ `
precision highp float;
uniform sampler2D uMap, uSceneDepth; uniform vec2 uRes; uniform float uOpacity; in vec2 vUv; out vec4 o;
void main() { if (gl_FragCoord.z > textureLod(uSceneDepth, gl_FragCoord.xy / uRes, 0.0).r + 0.00002) discard; o = texture(uMap, vUv) * uOpacity; }`
/** The edge of a limited world: rising bands of light that show up close. */
export const BORDER_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; out vec3 vWorld;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
export const BORDER_FS = /* glsl */ `
${COMMON}
in vec3 vWorld; out vec4 o;
void main() {
  float d = distance(vWorld, uCam), near = 1.0 - smoothstep(4.0, 48.0, d);
  if (near <= 0.0) discard;
  float a = mod(vWorld.x + vWorld.z, 1024.0);
  vec2 q = floor(vec2(a, vWorld.y) * 4.0) / 4.0;
  float band = step(0.55, fract((q.x + q.y - floor(uTime * 8.0) / 4.0) / 3.0));
  vec2 g = abs(fract(vec2(a, vWorld.y)) - 0.5);
  float grid = smoothstep(0.44, 0.5, max(g.x, g.y)) * (1.0 - smoothstep(4.0, 16.0, d));
  o = vec4(vec3(0.2, 0.75, 1.0) * (0.35 + band * 0.55 + grid * 0.5) * near, 0.55 * near);
}`
export const FULL_VS = /* glsl */ `
precision highp float;
in vec3 position; out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }`
export const SKY_FS = /* glsl */ `
${COMMON}
uniform mat4 uInvVP; uniform int uClouds; uniform float uPhase, uCloudH;
${SKYFN}
in vec2 vUv; out vec4 outColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
float cloud(vec2 p) { // whole cells, so clouds look built from blocks
  vec2 q = floor(p / 14.0);
  float n = vn(q * 0.085) * 0.62 + vn(q * 0.21 + 7.0) * 0.28 + vn(q * 0.6) * 0.1;
  return n - mix(0.56, 0.36, uRain);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; } return s; }
float soft(vec2 p) { vec2 q = p * 0.0042; q += (vec2(vn(q * 1.7), vn(q * 1.7 + 9.0)) - 0.5) * 0.55; return fbm(q) - mix(0.5, 0.3, uRain); }
/** A round, pixelated moon with seas, craters and phases. */
vec4 moon(vec3 d) {
  float m = dot(d, -uRealSun);
  if (m < 0.997) return vec4(0.0);
  vec3 u = normalize(cross(uRealSun, vec3(0.0, 0.0, 1.0))), w = cross(u, uRealSun);
  vec2 q = vec2(dot(d, u), dot(d, w)) / 0.058;
  #ifdef HD
  vec2 g = q;
  #else
  vec2 g = (floor(q * 13.0) + 0.5) / 13.0; // 26 pixels across
  #endif
  float r = length(g);
  if (r > 1.0) return vec4(0.0);
  float z = sqrt(1.0 - r * r);
  float k = 0.9 + 0.1 * z;
  float sea = vn(g * 2.3 + 4.0) * 0.65 + vn(g * 5.1 + 1.0) * 0.35;
  #ifdef HD
  sea += (vn(g * 14.0) - 0.5) * 0.18 + (vn(g * 31.0) - 0.5) * 0.1; k *= 1.0 - smoothstep(0.96, 1.0, r) * 0.5;
  #endif
  k -= 0.2 * smoothstep(0.5, 0.62, sea);
  vec3 cr[6] = vec3[6](vec3(-0.38, 0.42, 0.2), vec3(0.42, -0.3, 0.24), vec3(0.1, 0.56, 0.13), vec3(-0.2, -0.52, 0.17), vec3(0.6, 0.26, 0.12), vec3(-0.62, -0.1, 0.13));
  for (int i = 0; i < 6; i++) { float e = distance(g, cr[i].xy) / cr[i].z; if (e < 1.0) k -= 0.16 * (1.0 - e * 0.4); else if (e < 1.45 && g.x + g.y > cr[i].x + cr[i].y) k += 0.07; }
  float a = uPhase * 6.2832; // 0 full, 0.5 new
  float sun = dot(vec3(g, z), vec3(sin(a), 0.0, cos(a)));
  k *= mix(0.055, 1.0, smoothstep(-0.06, 0.16, sun));
  return vec4(vec3(0.93, 0.95, 1.0) * k * 1.35, 1.0);
}
void main() {
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uCam);
  if (uMedium.a > 0.0 && (uHullA.w < 0.5 || wetWay(d * 400.0) > 0.0)) { outColor = vec4(uMedium.rgb, 1.0); return; }
  vec3 c = skyBase(d);
  float sunD = dot(d, uRealSun), clear = 1.0 - uRain;
  // Low bodies dissolve into the haze instead of being cut off by a line.
  float up = smoothstep(-0.16, 0.0, d.y);
  if (uNight > 0.01) {
    vec3 g = d * 130.0; vec3 q = floor(g); vec3 f = fract(g) - 0.5;
    float r = h21(q.xy + q.z * 17.3);
    float tw = 0.65 + 0.35 * sin(uTime * (1.0 + r * 3.0) + r * 50.0);
    float st = step(0.988, r) * smoothstep(0.35, 0.05, length(f)) * tw;
    float band = smoothstep(0.35, 0.0, abs(dot(d, normalize(vec3(0.5, 0.45, -0.74)))));
    c += (st * mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.65), fract(r * 91.0)) * 1.6 + band * vec3(0.012, 0.014, 0.03) * vn(d.xz * 9.0 + d.y * 5.0) * 2.0) * uNight * smoothstep(-0.02, 0.25, d.y) * clear;
  }
  vec4 mo = moon(d);
  float dusk = mix(0.55, 1.0, uNight);
  c = mix(c, max(c, mo.rgb * dusk), mo.a * clear * up);
  float lit = 0.5 + 0.5 * cos(uPhase * 6.2832);
  c += vec3(0.12, 0.15, 0.24) * (pow(max(-sunD, 0.0), 180.0) + pow(max(-sunD, 0.0), 1200.0)) * uNight * clear * up * (0.3 + 0.7 * lit);
  c += (vec3(9.0, 7.4, 5.0) * smoothstep(0.9988, 0.9993, sunD) + vec3(1.0, 0.75, 0.45) * pow(max(sunD, 0.0), 350.0) * 0.8) * up * clear * (1.0 - uNight * 0.6);
  if (uClouds > 0 && d.y > 0.02) {
    vec2 wind = vec2(uTime * 2.2, uTime * 0.7) + uOrigin.xz;
    float base = max(uCloudH - (uCam.y + uOrigin.y) * 0.75, 70.0);
    vec3 lightC = (uSunCol * 0.62 + uAmb * 1.2) * (1.0 - uNight * 0.78), darkC = uAmb * 1.05 * (1.0 - uNight * 0.72);
    float fade = smoothstep(0.02, 0.16, d.y) * (0.9 - uRain * 0.1);
    if (uClouds == 1) { vec2 p = uCam.xz + d.xz / d.y * base + wind; if (cloud(p) > 0.0) c = mix(c, lightC, fade * 0.82); }
    else if (uClouds == 2) {
      const int N = 10; float thick = 30.0;
      for (int i = 0; i < N; i++) {
        float hh = base + thick * float(i) / float(N - 1);
        vec2 p = uCam.xz + d.xz / d.y * hh + wind;
        float k = cloud(p), top = clamp(k * 5.0, 0.0, 1.0);
        if (k > 0.0 && float(i) / float(N - 1) <= 0.25 + top) {
          float toSun = cloud(p + uSunDir.xz * 16.0);
          vec3 cc = mix(darkC, lightC, clamp(float(i) / float(N - 1) * 1.2 + 0.25 + (toSun < 0.0 ? 0.35 : 0.0), 0.0, 1.0));
          c = mix(c, cc, fade * 0.95); break;
        }
      }
    } else { // soft, lit from the side facing the sun
      fade *= smoothstep(0.03, 0.24, d.y); // seen flat, their layers would show as streaks
      float T = 1.0; vec3 sum = vec3(0.0);
      float silver = pow(max(dot(d, uSunDir), 0.0), 8.0);
      for (int i = 0; i < 6; i++) {
        float h = float(i) / 5.0;
        vec2 p = uCam.xz + d.xz / d.y * (base + h * 46.0) + wind * 0.6;
        float k = soft(p) * 3.2 - abs(h - 0.35) * 0.7;
        if (k <= 0.0) continue;
        float al = 1.0 - exp(-k * 1.15), sh = clamp(1.0 - soft(p + uSunDir.xz * 34.0) * 2.6, 0.0, 1.0);
        vec3 cc = mix(darkC * 1.05, lightC * 1.12, clamp(sh * 0.75 + h * 0.4, 0.0, 1.0)) + uSunCol * silver * (1.0 - al) * 0.6;
        sum += T * al * cc; T *= 1.0 - al;
        if (T < 0.04) break;
      }
      // a thin high veil
      vec2 v = (uCam.xz + d.xz / d.y * base * 2.6 + wind * 0.4) * vec2(0.0016, 0.0042);
      float ci = smoothstep(0.52, 0.85, fbm(v)) * 0.35 * clear;
      c = mix(c, lightC * 1.1, ci * fade);
      c = mix(c, sum + c * T, fade);
    }
  }
  outColor = vec4(grain(c * (1.0 - uDeep * uDeep * 0.975 * (1.0 - smoothstep(0.05, 0.4, d.y)))), 1.0);
}`
export const SSAO_FS = /* glsl */ `
precision highp float;
uniform sampler2D uDepth; uniform mat4 uInvP, uP; uniform vec2 uSize;
in vec2 vUv; out vec4 o;
vec3 pos(vec2 uv) { float z = textureLod(uDepth, uv, 0.0).r; vec4 p = uInvP * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
void main() {
  float z0 = textureLod(uDepth, vUv, 0.0).r;
  if (z0 >= 0.99999 || z0 < 0.03) { o = vec4(1.0); return; }
  vec3 p = pos(vUv); vec2 px = 1.0 / uSize;
  vec3 dx1 = pos(vUv + vec2(px.x, 0)) - p, dx2 = p - pos(vUv - vec2(px.x, 0)), dy1 = pos(vUv + vec2(0, px.y)) - p, dy2 = p - pos(vUv - vec2(0, px.y));
  vec3 n = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
  float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
  float R = 1.6, occ = 0.0, scale = R * uP[1][1] * 0.5 / -p.z;
  for (int i = 0; i < 12; i++) {
    float r = (float(i) + 0.5) / 12.0, a = a0 + float(i) * 2.39996;
    vec2 q = vUv + vec2(cos(a) * uP[0][0] / uP[1][1], sin(a)) * r * min(scale, 0.25);
    vec3 v = pos(q) - p; float l = length(v);
    occ += max(dot(v / max(l, 0.001), n) - 0.12, 0.0) * smoothstep(R * 1.6, R * 0.4, l);
  }
  float ao = 1.0 - occ / 12.0 * 1.9;
  o = vec4(mix(clamp(ao, 0.0, 1.0), 1.0, smoothstep(70.0, 160.0, -p.z)), 0.0, 0.0, 1.0);
}`
export const BLUR_FS = /* glsl */ `
precision highp float;
uniform sampler2D uTex; uniform vec2 uPx; in vec2 vUv; out vec4 o;
void main() { float s = 0.0; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) s += textureLod(uTex, vUv + (vec2(x, y) + 0.5) * uPx, 0.0).r; o = vec4(s / 16.0); }`
export const DOWN_FS = /* glsl */ `
precision highp float;
uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst, uWide; in vec2 vUv; out vec4 o;
vec3 s(float x, float y) { vec3 c = textureLod(uTex, vUv + vec2(x, y) * uPx, 0.0).rgb; if (uFirst > 0.5) { if (!(c.r + c.g + c.b < 1e5)) return vec3(0.0); } if (uFirst > 0.5) { float b = max(c.r, max(c.g, c.b)); c *= smoothstep(0.95, 2.4, b); c = min(c, vec3(8.0)); } return c; }
void main() {
  if (uWide > 0.5) { o = vec4((s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) * 0.15 + (s(-3.,0.) + s(3.,0.) + s(0.,-3.) + s(0.,3.)) * 0.1, 1.0); return; } // to a quarter at once
  o = vec4(s(0.,0.) * 0.25 + (s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.)) * 0.1875 * 0.6667 + (s(-2.,0.) + s(2.,0.) + s(0.,-2.) + s(0.,2.)) * 0.0625, 1.0); }`
export const UP_FS = /* glsl */ `
precision highp float;
uniform sampler2D uTex; uniform vec2 uPx; in vec2 vUv; out vec4 o;
vec3 s(float x, float y) { return textureLod(uTex, vUv + vec2(x, y) * uPx, 0.0).rgb; }
void main() { o = vec4((s(-1.,-1.) + s(1.,-1.) + s(-1.,1.) + s(1.,1.) + (s(0.,-1.) + s(0.,1.) + s(-1.,0.) + s(1.,0.)) * 2.0 + s(0.,0.) * 4.0) / 16.0, 1.0); }`
/** Light shafts: how much open sky lies between each pixel and the sun. */
export const SHAFT_FS = /* glsl */ `
precision highp float;
uniform sampler2D uDepth; uniform vec2 uSun; uniform float uK; in vec2 vUv; out vec4 o;
void main() {
  vec2 d = (uSun - vUv) / 20.0; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0, w = 1.0, t = 0.0;
  vec2 p = vUv + d * j;
  for (int i = 0; i < 20; i++) { if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) s += step(0.99999, textureLod(uDepth, p, 0.0).r) * w; t += w; w *= 0.95; p += d; }
  float fall = 1.0 - smoothstep(0.0, 0.85, distance(vUv, uSun));
  o = vec4(vec3(s / t * fall * uK), 1.0);
}`
export const FINAL_FS = /* glsl */ `
precision highp float;
uniform sampler2D uTex, uBloom, uAo, uShaft; uniform float uBloomK, uAoOn, uExposure, uSat; uniform vec3 uShaftCol; in vec2 vUv; out vec4 o;
vec3 tone(vec3 c) { // true to the block colours up to bright, then a soft shoulder that fades to white
  float pk = max(c.r, max(c.g, c.b));
  if (pk > 0.72) { float d = 0.28, np = 1.0 - d * d / (pk + d - 0.72); c *= np / pk; c = mix(c, vec3(np), 1.0 - 1.0 / (0.16 * (pk - np) + 1.0)); }
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), vivid = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  return clamp(mix(vec3(l), c, 1.0 + (uSat - 1.0) * (1.0 - 0.6 * vivid)), 0.0, 1.0); // lifts muted colours more than strong ones
}
void main() {
  vec3 c = textureLod(uTex, vUv, 0.0).rgb;
  if (uAoOn > 0.5) c *= mix(1.0, textureLod(uAo, vUv, 0.0).r, 0.8);
  c += textureLod(uBloom, vUv, 0.0).rgb * uBloomK;
  if (uShaftCol.r > 0.0) c += uShaftCol * textureLod(uShaft, vUv, 0.0).r;
  c = tone(max(c, 0.0) * uExposure);
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.28;
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`
export const FXAA_FS = /* glsl */ `
precision highp float;
uniform sampler2D uTex; uniform vec2 uPx; in vec2 vUv; out vec4 o;
float L(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 T(vec2 p) { return textureLod(uTex, p, 0.0).rgb; }
void main() {
  vec3 m = T(vUv);
  float lM = L(m), nw = L(T(vUv + vec2(-1, -1) * uPx)), ne = L(T(vUv + vec2(1, -1) * uPx)), sw = L(T(vUv + vec2(-1, 1) * uPx)), se = L(T(vUv + vec2(1, 1) * uPx));
  float lo = min(lM, min(min(nw, ne), min(sw, se))), hi = max(lM, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.05, hi * 0.12)) { o = vec4(m, 1.0); return; }
  vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  float red = max((nw + ne + sw + se) * 0.03125, 0.0078125);
  d = clamp(d / (min(abs(d.x), abs(d.y)) + red), -8.0, 8.0) * uPx;
  vec3 a = 0.5 * (T(vUv + d * (1.0 / 3.0 - 0.5)) + T(vUv + d * (2.0 / 3.0 - 0.5)));
  vec3 b = a * 0.5 + 0.25 * (T(vUv - d * 0.5) + T(vUv + d * 0.5));
  float lb = L(b);
  o = vec4(lb < lo || lb > hi ? a : b, 1.0);
}`
export const POINT_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uScale;
in vec3 position; in vec4 color, look; out vec4 vC; out vec3 vWorld; flat out vec4 vLook;
void main() {
  vC = color; vLook = look; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vec4 v = viewMatrix * w; gl_Position = projectionMatrix * v;
  float grow = look.x == 2.0 ? 2.1 - look.y * 1.3 : look.x == 1.0 ? 0.45 + look.y * 0.75 : look.x == 3.0 ? 1.7 : 1.0;
  if (color.a <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = color.a * grow * uScale / max(-v.z, 0.1);
}`
/** What each kind of particle looks like. The classic pack draws them in coarse pixels, the realistic one smoothly. */
export const POINT_FS = /* glsl */ `
${COMMON}
${SKYFN}
uniform sampler2DArray uTiles;
in vec4 vC; in vec3 vWorld; flat in vec4 vLook; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
void main() {
  int kind = int(vLook.x + 0.5); float left = vLook.y, own = fract(vLook.z), a = 1.0;
  vec2 p = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y); vec3 c = vC.rgb;
#ifdef HD
  const float fine = 1.0;
#else
  const float fine = 0.0; if (kind != 0) p = (floor(p * 9.0) + 0.5) / 9.0;
#endif
  vec2 q = p * 2.0 - 1.0;
  if (kind == 0) { // cut out of the block it came from
    vec2 r = p;
#ifdef HD
    float t = own * 6.28 + (1.0 - left) * (own - 0.5) * 9.0; r = mat2(cos(t), sin(t), -sin(t), cos(t)) * q * 0.72 + 0.5;
    if (max(abs(r.x - 0.5), abs(r.y - 0.5)) > 0.5 - 0.16 * vnoise(r * 5.0 + own * 40.0)) discard;
#endif
    float n = floor(vLook.z); vec4 s = textureLod(uTiles, vec3((mod(n, 4.0) + r.x) * 0.25, 1.0 - (floor(n * 0.25) + 1.0 - r.y) * 0.25, vLook.w), fine);
    if (s.a < 0.4) discard;
    c *= s.rgb * (0.86 + 0.3 * r.y);
  } else if (kind == 1) { // a tongue of fire, hot in the middle
    float w = (0.95 - p.y) * 0.8 * smoothstep(-0.05, 0.3, p.y) , sway = (vnoise(vec2(p.y * 3.0 + own * 50.0 - uTime * 5.0, own * 9.0)) - 0.5) * 0.7 * p.y, d = abs(q.x + sway) / max(w, 0.001);
    if (d > 1.0) discard;
    float heat = (1.0 - d) * (1.1 - p.y * 0.6) * (0.45 + 0.75 * left);
    c = mix(vec3(0.75, 0.05, 0.01), vec3(1.0, 0.33, 0.03), smoothstep(0.1, 0.4, heat)); c = mix(c, vec3(1.0, 0.82, 0.34), smoothstep(0.42, 0.85, heat)); c *= max(vC.r, 0.4) * 1.3;
    a = mix(1.0, smoothstep(0.0, 0.4, 1.0 - d), fine) * smoothstep(0.0, 0.3, left);
  } else if (kind == 2) { // a puff that comes apart
    float n = vnoise(q * 2.3 + own * 60.0) * 0.6 + vnoise(q * 5.0 - own * 31.0) * 0.4, d = length(q) + (n - 0.5) * 0.8, edge = 0.35 + left * 0.45;
    if (d > edge) discard;
    c *= 0.8 + 0.35 * n + 0.18 * (q.y - q.x); a = mix(0.85, smoothstep(edge, edge - 0.45, d) * 0.75, fine) * smoothstep(0.0, 0.55, left);
  } else if (kind == 3) { // a glint with four points
    float t = 0.75 + 0.25 * sin(uTime * 21.0 + own * 60.0), d = abs(q.x * q.y) * 9.0 + length(q) * (1.55 - 0.55 * left * t);
    if (d > 0.8) discard;
    c = mix(c, vec3(max(max(c.r, c.g), c.b)) * 1.25, smoothstep(0.4, 0.0, d)); a = mix(1.0, smoothstep(0.8, 0.25, d), fine) * smoothstep(0.0, 0.25, left);
  } else if (kind == 5) { // water, with the sky caught in it
    float d = length(vec2(q.x * (1.0 + max(q.y, 0.0) * 0.9), q.y)); if (d > 0.85) discard;
    c *= 0.62 + 0.5 * smoothstep(0.75, -0.75, q.y); c += vec3(0.7) * vC.g * smoothstep(0.32, 0.12, length(q - vec2(-0.22, 0.2))); a = 0.82;
  } else if (kind == 6) { // a heart
    vec2 h = vec2(abs(q.x) * 1.12, q.y * 1.15 + 0.12); float d = h.y > 0.24 ? length(h - vec2(0.42, 0.3)) - 0.42 : (h.x + (0.24 - h.y) * 0.92) - 0.84;
    if (d > 0.0) discard;
    c *= 0.72 + 0.45 * p.y + 0.55 * smoothstep(0.24, 0.05, length(q - vec2(-0.4, 0.32))); a = smoothstep(0.0, 0.2, left);
  } else { // a crumb, rough and lit from above
    vec2 g = floor(p * mix(4.0, 9.0, fine)); float n = hash(g + own * 91.0);
    if (max(abs(q.x), abs(q.y)) > 0.99 - 0.3 * vnoise(q * 2.0 + own * 50.0) * fine || (fine < 0.5 && abs(q.x) + abs(q.y) > 1.6)) discard;
    c *= 0.74 + 0.36 * n + 0.22 * q.y;
  }
  o = vec4(applyFog(c, vWorld), a);
}`
/** Rain and snow end at the first thing in their way: \`uRoof\` holds how high each column of blocks around the camera reaches. */
const ROOF = /* glsl */ `
uniform sampler2D uRoof;
float roof(vec2 p) { ivec2 c = ivec2(floor(p + uOrigin.xz)); return texelFetch(uRoof, ivec2(c.x & 63, c.y & 63), 0).r; }
`
export const RAIN_VS = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix, projectionMatrix; uniform float uSnow;
in vec4 position; out float vA;
${ROOF}
void main() {
  float speed = mix(46.0, 5.0, uSnow), h = fract(position.x * 37.0), len = mix(0.9 + h * 0.7, 0.075, uSnow); vec3 box = vec3(40.0, 36.0, 40.0);
  vec3 p = position.xyz * box; p.y -= uTime * speed * (0.85 + 0.3 * h);
  if (uSnow > 0.5) p.xz += vec2(sin(uTime + position.x * 60.0), cos(uTime * 0.8 + position.z * 60.0));
  p = mod(p - uCam, box) - box * 0.5 + uCam;
  float top = roof(p.xz), under = step(top, p.y + len), right = mod(position.w, 2.0) - 0.5, up = floor(position.w * 0.5);
  vec2 to = p.xz - uCam.xz; float far = max(length(to), 0.001);
  p.y = max(p.y + up * len, top); p.x += up * 0.06 * (1.0 - uSnow);
  p.xz += vec2(-to.y, to.x) / far * right * mix(0.011 + far * 0.0011, 0.075 + far * 0.0008, uSnow); // never thinner than about a pixel
  vA = smoothstep(20.0, 9.0, far) * smoothstep(0.5, 1.6, far) * mix(1.0 - up * 0.75, 1.0, uSnow);
  gl_Position = under > 0.5 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`
/** Drops bursting where they land. */
export const SPLASH_VS = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix, projectionMatrix; uniform float uSnow, uScale;
in vec3 position; out float vA;
${ROOF}
void main() {
  float t = uTime * 2.6 + position.z * 7.0, n = floor(t), k = fract(t); // each lives for a moment, then lands elsewhere
  vec2 r = fract(position.xy * 97.0 + n * vec2(0.618, 0.387)), p = mod(r * 32.0 - uCam.xz, 32.0) - 16.0 + uCam.xz;
  float top = roof(p), a = position.z * 6.2832 * 13.0; vec2 q = p + vec2(cos(a), sin(a)) * k * 0.12;
  if (roof(q) == top) p = q;
  vec4 v = viewMatrix * vec4(p.x, top + 0.02 + 0.5 * k * (1.0 - k), p.y, 1.0);
  vA = (1.0 - k) * smoothstep(16.0, 9.0, distance(p, uCam.xz)) * 1.6;
  gl_Position = top < 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v; gl_PointSize = max(1.0, 0.045 * uScale / max(-v.z, 0.1));
}`
export const RAIN_FS = /* glsl */ `
${COMMON}
uniform float uSnow; in float vA; out vec4 o;
void main() { o = vec4(mix(uAmb * vec3(1.25, 1.4, 1.65), uAmb * 1.7, uSnow), vA * mix(0.62, 0.9, uSnow)); }`
/** Strips left behind by vehicles: laid down once, then spread and faded here. \`data\` holds when it was made, how long it lasts, what it is and how strong. */
export const TRAIL_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uNow;
in vec3 position, way; in vec4 data; in vec2 uv;
out vec2 vUv; out vec3 vWorld; out vec3 vAt; out float vA, vOld; flat out int vKind;
void main() {
  float age = uNow - data.x, k = clamp(age / max(data.y, 0.01), 0.0, 1.0); vec3 p = position + way * age * (1.0 - 0.35 * k); // the spreading slows down
  vec4 w = modelMatrix * vec4(p, 1.0); vWorld = w.xyz; vAt = p; vUv = uv; vKind = int(data.z + 0.5); vOld = k; vA = data.w;
  gl_Position = age > data.y ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * w;
}`
export const TRAIL_FS = /* glsl */ `
${COMMON}
${SKYFN}
in vec2 vUv; in vec3 vWorld; in vec3 vAt; in float vA, vOld; flat in int vKind; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
void main() {
  vec2 g = mod(vAt.xz, 512.0), q = g;
#ifndef HD
  q = (floor(g * 16.0) + 0.5) / 16.0;
#endif
  float x = abs(vUv.x), left = 1.0 - vOld, a; vec3 day = uAmb * 1.05 + uSunCol * 0.42 * max(uSunDir.y, 0.0), c;
  if (vKind == 0) { // rubber: two darker edges, worn through in places
    a = vA * (0.5 + 0.35 * smoothstep(0.35, 0.8, x)) * (0.62 + 0.55 * vnoise(q * 9.0)) * smoothstep(1.0, 0.86, x) * smoothstep(0.0, 0.35, left); c = vec3(0.012);
  } else if (vKind == 1) { // a rut with the pattern of the tread in it
    float bar = step(0.5, fract(vUv.y * 4.0 + x * 0.5)); a = vA * (0.42 + 0.3 * bar) * (0.7 + 0.5 * vnoise(q * 7.0)) * smoothstep(1.0, 0.8, x) * smoothstep(0.0, 0.5, left); c = vec3(0.03, 0.022, 0.014) * day;
  } else if (vKind == 2) { // foam comes apart into flecks
    float n = vnoise(q * 2.3 + uTime * 0.12) * 0.6 + vnoise(q * 7.7 - uTime * 0.2) * 0.4, edge = smoothstep(1.0, 0.5, x), k = vA * edge * pow(left, 1.6) * 1.1 - n * 0.95 + 0.2;
#ifdef HD
    a = smoothstep(0.0, 0.32, k) * 0.86;
#else
    a = k > 0.1 ? (k > 0.32 ? 0.85 : 0.5) : 0.0;
#endif
    a *= smoothstep(0.0, 0.2, left); c = vec3(0.93, 0.98, 1.0) * day;
  } else { a = vA * 0.6 * smoothstep(1.0, 0.0, x) * left * left; c = vec3(1.0) * day * 1.1; }
  if (a < 0.01) discard;
  o = vec4(applyFog(c, vWorld), a);
}`
/** Blades that turn too fast to be seen one by one. */
export const DISK_VS = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
in vec3 position; in mat4 instanceMatrix; in float fade; out vec2 vP; out vec3 vWorld; out float vF;
void main() { vP = position.xz; vF = fade; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
export const DISK_FS = /* glsl */ `
${COMMON}
${SKYFN}
in vec2 vP; in vec3 vWorld; in float vF; out vec4 o;
void main() {
  vec2 p = vP;
#ifndef HD
  p = (floor(p * 14.0) + 0.5) / 14.0;
#endif
  float r = length(p); if (r > 1.0) discard;
  float t = atan(p.y, p.x), blade = 0.5 + 0.5 * sin(t * 3.0 + uTime * 9.0), a = vF * (0.2 + 0.2 * blade * r + 0.26 * smoothstep(0.84, 0.95, r)) * smoothstep(0.08, 0.3, r);
  o = vec4(applyFog((uAmb + uSunCol * 0.3) * mix(vec3(0.5), vec3(0.95), blade * 0.6 + 0.2), vWorld), a);
}`
