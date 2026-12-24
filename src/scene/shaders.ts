const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise(p);
    p = p * 2.03 + 7.1;
    amp *= 0.5;
  }
  return sum;
}
`

/**
 * One pattern decides both which part of the shell is missing and when the
 * grains sitting there leave, so the holes and the dust always line up.
 */
const EROSION = /* glsl */ `
uniform float uProgress;
uniform float uShatter;
uniform float uGather;
uniform float uGone;
const float SWEEP = 0.7;
const float FLIGHT = 1.9;
float erosionField(vec3 direction) {
  return clamp((fbm(direction * 2.6 + 3.0) - 0.24) / 0.44, 0.02, 1.0);
}
`

/** Theme colours: Start while the thought is heavy, End once it is gone. */
const PALETTE = /* glsl */ `
uniform vec3 uBodyStart;
uniform vec3 uBodyEnd;
uniform vec3 uHotStart;
uniform vec3 uHotEnd;
`

export const nebulaVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`

export const nebulaFragment = /* glsl */ `
uniform float uTime;
uniform float uAspect;
uniform float uProgress;
uniform vec3 uHazeStart;
uniform vec3 uHazeEnd;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  float t = uTime * 0.012;
  float warp = fbm(vec3(p * 0.7, t));
  float cloud = fbm(vec3(p * 0.9 + warp * 1.6, t + 4.0));
  float mask = smoothstep(0.42, 0.85, cloud);

  vec3 color = mix(vec3(0.028, 0.045, 0.095), vec3(0.012, 0.018, 0.045), length(vUv) * 0.7);
  vec3 dust = mix(uHazeStart, uHazeEnd, clamp(warp * 0.9 + uProgress * 0.5, 0.0, 1.0));
  color += dust * mask * 0.75;

  // A touch of grain hides banding in the dark gradient.
  color += (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
  gl_FragColor = vec4(color, 1.0);
}
`

export const starVertex = /* glsl */ `
attribute float aSize;
attribute float aSeed;
attribute float aFresh;
uniform float uTime;
uniform float uPixelRatio;
uniform float uShatter;
varying float vGlow;
varying float vSeed;
void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = aSize * uPixelRatio * (8.0 / -view.z);
  vGlow = 0.65 + 0.35 * sin(uTime * (0.4 + aSeed) + aSeed * 40.0);
  // A new star comes out as the dust around it thins.
  vGlow *= mix(1.0, smoothstep(1.5, 4.5, uShatter), aFresh);
  vSeed = aSeed;
}
`

export const starFragment = /* glsl */ `
varying float vGlow;
varying float vSeed;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(0.45, 0.0, d);
  float halo = pow(max(0.0, 1.0 - d), 3.0) * 0.5;
  vec3 color = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.88, 0.72), vSeed);
  gl_FragColor = vec4(color, (core + halo) * vGlow);
}
`

export const orbVertex = /* glsl */ `
uniform float uTime;
uniform float uProgress;
uniform float uCharge;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vObject;
${NOISE}
void main() {
  float restless = mix(0.065, 0.015, uProgress) + uCharge * 0.02;
  float bump = noise(normal * 1.7 + uTime * 0.35) - 0.5;
  vec3 displaced = position * (1.0 + bump * restless);
  vec4 view = modelViewMatrix * vec4(displaced, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-view.xyz);
  vObject = position;
  gl_Position = projectionMatrix * view;
}
`

export const orbFragment = /* glsl */ `
uniform float uTime;
uniform float uCharge;
uniform float uAppear;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vObject;
uniform vec3 uDeepStart;
uniform vec3 uDeepEnd;
${PALETTE}
${NOISE}
${EROSION}
void main() {
  float left = erosionField(normalize(vObject)) - uGone;
  if (left < 0.0) discard;

  float cool = smoothstep(0.15, 0.95, uProgress);
  vec3 deep = mix(uDeepStart, uDeepEnd, cool);
  vec3 body = mix(uBodyStart, uBodyEnd, cool);
  vec3 hot = mix(uHotStart, uHotEnd, cool);

  // Absolute, so the inside of the shell is lit when seen through the holes.
  float facing = abs(dot(normalize(vNormal), normalize(vView)));
  float rim = pow(1.0 - facing, 2.0);
  float flow = fbm(vObject * 1.6 + vec3(0.0, -uTime * 0.12, uTime * 0.07));
  float veins = smoothstep(0.5, 0.75, flow);

  // The centre stays dark so the words on it can be read.
  vec3 color = deep * (0.7 + flow);
  color += body * veins * (0.1 + rim * 0.9 + uCharge * 0.1);
  color += body * rim * (0.85 + uCharge * 0.7);
  color += hot * pow(rim, 2.6) * (0.9 + uCharge * 0.8);
  float burning = exp(-left * 16.0) * smoothstep(0.02, 0.12, uGone);
  color += body * burning * 0.7 + hot * pow(burning, 5.0) * 0.8;
  gl_FragColor = vec4(color, uAppear);
}
`

export const glowVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

export const glowFragment = /* glsl */ `
uniform float uProgress;
uniform float uCharge;
uniform float uAppear;
uniform float uGlow;
varying vec2 vUv;
${PALETTE}
void main() {
  float d = length(vUv);
  float glow = exp(-d * 4.2) * smoothstep(1.0, 0.35, d);
  // Hollow behind the orb, or it shows as a flat disc through the holes.
  glow *= smoothstep(0.12, 0.38, d);
  float cool = smoothstep(0.15, 0.95, uProgress);
  vec3 color = mix(uBodyStart, uBodyEnd, cool) * 1.08;
  gl_FragColor = vec4(color, glow * (1.5 + uCharge * 1.3 + uProgress * 0.6) * uAppear * uGlow);
}
`

export const dustVertex = /* glsl */ `
attribute float aRelease;
attribute vec3 aDrift;
uniform float uTime;
uniform float uProgress;
uniform float uScale;
uniform float uAppear;
uniform float uPointSize;
uniform float uPixelRatio;
uniform float uTravel;
varying float vAway;
varying float vAlpha;
void main() {
  // Each grain leaves during its own slice of the session.
  float away = clamp((uProgress - aRelease) / 0.16, 0.0, 1.0);
  float eased = away * away * (3.0 - 2.0 * away);
  vec3 p = position * uScale;
  p += aDrift * eased * uTravel;
  p.xy += vec2(sin(uTime * 0.7 + aRelease * 50.0), cos(uTime * 0.6 + aRelease * 70.0)) * 0.05 * away;
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = max(1.0, mix(uPointSize * uScale, 1.6 * uPixelRatio, min(1.0, away * 3.0)));
  vAway = away;
  vAlpha = uAppear * (1.0 - smoothstep(0.35, 1.0, away));
}
`

export const dustFragment = /* glsl */ `
uniform float uProgress;
varying float vAway;
varying float vAlpha;
${PALETTE}
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  vec3 spark = mix(mix(uBodyStart, uHotStart, 0.6), mix(uBodyEnd, uHotEnd, 0.5), uProgress);
  vec3 color = mix(vec3(1.0, 0.95, 0.87), spark, min(1.0, vAway * 4.0));
  gl_FragColor = vec4(color, vAlpha * (1.0 - d * d * 0.6));
}
`

export const shardVertex = /* glsl */ `
attribute vec3 aTarget;
attribute float aSeed;
uniform float uTime;
uniform float uOrbSize;
uniform float uPixelRatio;
uniform float uCameraDistance;
uniform float uAppear;
uniform float uFlow;
uniform float uReduced;
uniform vec2 uView;
varying float vAlpha;
varying vec3 vColor;
${PALETTE}
${NOISE}
${EROSION}
void main() {
  float field = erosionField(normalize(position));
  vec3 home = position * uOrbSize;

  // Breathing out loosens some grains. The shatter then takes all of them.
  float loosened = smoothstep(0.0, 0.3, uProgress * uProgress * 0.55 - field) * (1.0 - uReduced);
  float since = max(0.0, uShatter - field * SWEEP);
  float travel = loosened * 0.45;
  travel += (1.0 - travel) * (1.0 - exp(-since * mix(0.45, 1.5, aSeed)));
  travel = mix(travel, 1.0, uReduced);

  // Out in space every grain wanders for as long as it is left alone. It wraps
  // past the edge of the page, so the page never empties.
  float heading = aSeed * 211.0;
  float nearness = clamp((aTarget.z + 12.0) / 17.0, 0.0, 1.0);
  vec2 velocity = vec2(cos(heading), sin(heading)) * mix(0.012, 0.045, nearness * nearness);
  vec3 target = aTarget;
  target.xy = mod(target.xy + velocity * uFlow + 1.15, 2.3) - 1.15;
  // Targets fill the screen at every depth, so the whole page gets covered.
  target.xy *= uView * (uCameraDistance - aTarget.z) / uCameraDistance;
  vec3 p = mix(home, target, travel);
  p.xy += vec2(sin(uTime * 0.5 + aSeed * 60.0), cos(uTime * 0.4 + aSeed * 90.0)) * 0.12 * travel;

  // Gathering: each grain spirals back to its own spot on the shell.
  float landing = (1.0 - field) * 0.9 + FLIGHT + 0.3 * fract(aSeed * 13.7);
  float pull = clamp((uGather - landing + FLIGHT) / FLIGHT, 0.0, 1.0);
  pull = pull * pull * pull * (pull * (pull * 6.0 - 15.0) + 10.0);
  float moved = pull * (1.0 - uReduced);
  float swirl = sin(moved * 3.14159) * mix(0.5, 1.3, aSeed);
  p = mix(p, home, moved);
  p.xy = mat2(cos(swirl), sin(swirl), -sin(swirl), cos(swirl)) * p.xy;

  vec4 view = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  float size = 1.3 + pow(fract(aSeed * 17.3), 6.0) * 5.0;
  gl_PointSize = min(size * uPixelRatio * uCameraDistance / max(0.5, -view.z), 14.0 * uPixelRatio);

  float free = max(step(0.0001, loosened), step(0.0001, since));
  // About half fade once the page has been still for a while. The rest stay.
  float lifetime = mix(8.0, 28.0, fract(aSeed * 7.7));
  float resting = step(0.5, fract(aSeed * 23.9));
  float dimmed = smoothstep(lifetime * 0.3, lifetime, since) * (1.0 - resting);
  dimmed *= 1.0 - smoothstep(0.0, 1.0, uGather);
  float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + aSeed * 2.0) + aSeed * 100.0);
  vAlpha = free * twinkle * (1.0 - dimmed) * uAppear;
  // Once landed, a grain hands over to the solid shell beneath it.
  vAlpha *= 1.0 - smoothstep(0.1, 0.6, uGather - landing);
  vAlpha *= mix(1.0, smoothstep(0.0, 2.0, since) * (1.0 - pull), uReduced);

  vec3 heavy = mix(uBodyStart, uHotStart, 0.1 + 0.9 * fract(aSeed * 3.1));
  vec3 light = mix(uBodyEnd, uHotEnd, 0.15 + 0.85 * fract(aSeed * 5.3));
  float cool = smoothstep(0.0, 1.0, uProgress * 1.1 - fract(aSeed * 11.9) * 0.6);
  vColor = mix(heavy, light, cool);
}
`

export const shardFragment = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vAlpha <= 0.0) discard;
  gl_FragColor = vec4(vColor, vAlpha * (1.0 - d * d));
}
`
