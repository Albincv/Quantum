/**
 * The evening's particles: one point cloud, one draw call, behind the whole
 * home page. It reads `evening` (state.ts) every frame and morphs between the
 * room's screen up close, the room seen from inside, the games' signs,
 * tonight's hours, the stars, the cup and the galaxy.
 *
 * Plain three.js, loaded on demand (see evening.tsx).
 */

import * as THREE from "three";
import { SIGNS } from "@/components/home/signs";
import { buildShapes, ROOM_SCALE, signCloud } from "./shapes";
import {
  evening,
  exitEye,
  fromEye,
  heroBox,
  heroEye,
  lensFor,
  mixEye,
  mixPose,
  poseFor,
  SCREEN,
  STAGE,
  walkEye,
  type Eye,
  type Pose,
} from "./state";

const VERT = /* glsl */ `
uniform float uTime;
uniform float uFrom;
uniform float uTo;
uniform float uMix;
uniform float uGlow;
uniform float uSize;
uniform float uDpr;
uniform float uAssemble;
uniform float uMotion;
uniform float uBreath;
uniform float uSwirl;
uniform vec2 uPointer;
uniform float uPointerPower;
uniform vec2 uView;
uniform vec2 uShift;
uniform float uFirst;
uniform float uMetre;
uniform float uFocal;
uniform vec4 uRipple;
uniform vec4 uPartA;
uniform vec2 uPartB;
uniform vec4 uHourA;
uniform vec4 uHourB;
uniform vec4 uArcA;
uniform vec4 uArcB;
uniform float uLights;
uniform float uOpen;
uniform float uPicture;
uniform float uSignMix;
uniform float uSignDir;
uniform float uPulse;

attribute vec3 aDust;
attribute vec3 aRing;
attribute vec3 aCup;
attribute vec3 aGalaxy;
attribute vec3 aScreen;
attribute vec3 aSignA;
attribute vec3 aSignB;
attribute vec4 aSeed;
attribute vec3 aMeta;

varying float vAlpha;
varying float vWarm;
varying float vHot;
varying float vBlue;
varying float vSign;
varying float vFlash;

// The games' sign as it re-forms, and the screen up close as it switches
// on (both set at the top of main).
vec3 gSign;
vec3 gScreen;

// The middle of the room's screen, in the room's own units (see shapes.ts).
const vec3 SCREEN = vec3(0.0, 0.245, -0.661);

vec3 shape(float s) {
  if (s < 0.5) return position;
  if (s < 1.5) return gSign;
  if (s < 2.5) return aRing;
  if (s < 3.5) return aDust;
  if (s < 4.5) return aCup;
  if (s < 5.5) return aGalaxy;
  return gScreen;
}

// 1 when s is stage k.
float is(float s, float k) {
  return 1.0 - step(0.5, abs(s - k));
}

float pick4(vec4 v, float i) {
  vec4 hot = 1.0 - step(0.5, abs(vec4(i) - vec4(0.0, 1.0, 2.0, 3.0)));
  return dot(v, hot);
}

float hourValue(vec4 lo, vec4 hi, float h) {
  return pick4(lo, h) + pick4(hi, h - 4.0);
}

// How much of the lamp's amber a point carries in a stage.
float warmth(float s, vec3 p, float state, float arc) {
  if (s < 1.5 || s > 5.5) return 0.0;
  if (s < 2.5) return step(2.5, state) * (0.7 + 0.3 * arc);
  if (s < 3.5) return 0.1 * step(0.9, aSeed.y);
  if (s < 4.5) return 0.85;
  return smoothstep(0.6, 0.0, length(p.xz)) * 0.9;
}

// How present a point is in a stage: on the dial, free hours burn brightest.
float presence(float s, float hour, float state, float arc) {
  if (s > 1.5 && s < 2.5) {
    if (hour < -0.5) return 0.42;
    float base = state < 0.5 ? 0.55 : (state < 1.5 ? 0.34 : (state < 2.5 ? 0.14 : 1.0));
    return base + arc * 0.7;
  }
  return 1.0;
}

void main() {
  float part = aMeta.x;
  float hour = aMeta.y;
  float grid = aMeta.z;
  float state = hour < -0.5 ? 0.0 : hourValue(uHourA, uHourB, hour);
  float arc = hour < -0.5 ? 0.0 : hourValue(uArcA, uArcB, hour);

  // A new sign forms from the side the swipe came from, each point hopping
  // a little the way the cards went.
  float lead = 0.5 - 0.5 * uSignDir * clamp(aSignB.x, -1.0, 1.0);
  float st = clamp((uSignMix - lead * 0.45 - aSeed.w * 0.15) / 0.4, 0.0, 1.0);
  st = st * st * (3.0 - 2.0 * st);
  gSign = mix(aSignA, aSignB, st);
  float hop = sin(st * 3.14159) * uMotion;
  gSign.x -= uSignDir * hop * (0.16 + 0.12 * aSeed.x);
  gSign.y += hop * 0.06 * sin(aSeed.z * 6.28 + gSign.x * 3.0);

  // The screen up close: as it switches on, its picture opens out of a
  // bright line across its middle.
  gScreen = aScreen;
  gScreen.y = mix(SCREEN.y, aScreen.y, mix(1.0, uOpen, grid));

  // Each point leaves on its own beat, so a morph ripples across. Out of
  // the screen into the room, the points bound for the far side of the room
  // leave last, so the room builds from the screen out towards the eye.
  float pair = (is(uFrom, 6.0) + is(uFrom, 0.0)) * (is(uTo, 6.0) + is(uTo, 0.0));
  float far = clamp((position.z * 3.1 + 2.1) / 4.2, 0.0, 1.0);
  float order = mix(aSeed.w, 0.8 * far + 0.2 * aSeed.w, pair);
  float spread = mix(0.42, 0.6, pair) * uMotion;
  float t = clamp((uMix - order * spread) / (1.0 - spread), 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  vec3 a = shape(uFrom);
  vec3 b = shape(uTo);
  vec3 p = mix(a, b, t);

  // A loose swirl mid-flight.
  float flight = sin(t * 3.14159) * uMotion;
  vec3 swirl = vec3(
    sin(p.y * 3.1 + aSeed.z * 6.28 + uTime * 0.7),
    cos(p.x * 2.7 + aSeed.y * 6.28 + uTime * 0.6),
    sin(p.x * 2.3 + p.y * 1.9 + aSeed.z * 3.0)
  );
  p += swirl * flight * (0.16 + 0.24 * aSeed.x) * uSwirl;

  // On the way into the cup, the points spiral up round its stem.
  float vortex = flight * is(uTo, 4.0) * (1.0 - is(uFrom, 4.0));
  if (vortex > 0.0) {
    float turn = vortex * (2.4 + 2.0 * aSeed.x);
    float c = cos(turn);
    float s = sin(turn);
    p = vec3(c * p.x - s * p.z, p.y - vortex * (1.0 - t) * 0.6, s * p.x + c * p.z);
  }

  // Breathing: every point drifts a hair (less the closer the camera is).
  p += uBreath * uMotion * vec3(
    sin(uTime * (0.6 + aSeed.y) + aSeed.z * 40.0),
    cos(uTime * (0.5 + aSeed.x) + aSeed.z * 23.0),
    sin(uTime * (0.4 + aSeed.w) + aSeed.z * 11.0)
  );

  // The first load: points gather out of a loose cloud. The screen up close
  // switches on instead.
  float screenness = mix(is(uFrom, 6.0), is(uTo, 6.0), t);
  float arrive = clamp((uAssemble - aSeed.w * 0.45) / 0.55, 0.0, 1.0);
  arrive = mix(1.0 - pow(1.0 - arrive, 3.0), 1.0, screenness);
  p = mix(aDust * 1.8, p, arrive);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = -mv.z;
  // Inside the room: how far away the point is, in metres.
  float metres = depth / uMetre;

  // A tap on the screen sends a ring out through the points round it.
  vec2 seen = mv.xy / (max(depth, 1e-3) * uView) + uShift;
  vec2 off = (seen - uRipple.xy) * vec2(uView.x / uView.y, 1.0);
  float wave = exp(-pow((length(off) - uRipple.z * 1.1) / 0.07, 2.0)) * uRipple.w * uMotion;
  mv.xy += normalize(off + vec2(1e-4)) * wave * 0.03 * uView.y * depth;
  vFlash = wave;

  // The pointer parts the points, in screen space at each point's own depth.
  vec2 pv = uPointer * uView * depth;
  vec2 d = mv.xy - pv;
  float radius = 0.16 * uView.y * depth;
  float near = 1.0 - smoothstep(0.0, radius, length(d));
  near *= near;
  mv.xy += normalize(d + vec2(1e-4)) * near * radius * (0.16 + 0.55 * uPointerPower) * uMotion;
  vHot = near * uMotion;

  gl_Position = projectionMatrix * mv;

  // The walk lights one part of the room; the rest steps back.
  float roomness = mix(is(uFrom, 0.0), is(uTo, 0.0), t);
  float focus = (pick4(uPartA, part) + pick4(vec4(uPartB, 0.0, 0.0), part - 4.0)) * roomness;
  float anyFocus = max(max(uPartA.y, uPartA.z), max(uPartA.w, max(uPartB.x, uPartB.y))) * roomness;

  // The screen, switched on: its points go blue and bright, a slow band runs
  // down it as if something is playing, and its light falls on the floor
  // and the sofa. Up close, the whole grid is its picture.
  float pixel = max(is(part, 1.0) * step(0.02, position.y), grid * screenness);
  vec3 toScreen = position - SCREEN;
  float spill = (1.0 - pixel) * exp(-dot(toScreen, toScreen) / 0.45);
  float rise = mix(position.y, gScreen.y, screenness);
  float band = smoothstep(0.12, 0.0, abs(fract(-uTime * 0.09) - clamp((rise - 0.026) / 0.44, 0.0, 1.0))) * pixel;
  float lit = uLights * max(roomness, screenness);
  vBlue = lit * (pixel * 0.9 + spill * 0.5);

  vWarm = mix(warmth(uFrom, a, state, arc), warmth(uTo, b, state, arc), t);
  vSign = mix(is(uFrom, 1.0), is(uTo, 1.0), t);
  float here = mix(presence(uFrom, hour, state, arc), presence(uTo, hour, state, arc), t);

  float ringness = mix(is(uFrom, 2.0), is(uTo, 2.0), t);
  float starness = mix(is(uFrom, 3.0), is(uTo, 3.0), t);
  // Inside the room a point is a fleck that shrinks with its distance, a
  // little less steeply than a real one would, so near things stay crisp and
  // the far side of the room still shows. Up close the screen's dots are all
  // one size, like a screen's.
  float persp = mix(10.0 / depth, min(uFocal * 0.5 * pow(2.0 / max(metres, 0.05), 0.65), 6.0), uFirst);
  float even = grid * screenness;
  float jitter = mix(0.55 + aSeed.x * 0.9, 0.7 + aSeed.x * 0.6, uFirst);
  float size = uSize * uDpr * mix(jitter, 0.8, even) * persp * mix(1.0, 2.5, uGlow);
  size *= 1.0 + focus * mix(0.75, 0.15, uFirst) + arc * ringness * 0.6 + lit * pixel * 0.35 + uPulse * starness * 0.5;
  gl_PointSize = clamp(size, 1.0, 22.0 * uDpr);

  // Far points fade into the evening. Close to the camera points stay small
  // and fade, so it can pass through the room.
  float fog = mix(1.0 - smoothstep(9.0, 12.5, depth) * 0.6, 1.0 - smoothstep(4.5, 8.0, metres) * 0.45, uFirst);
  float close = mix(smoothstep(0.35, 1.7, depth), smoothstep(0.12, 0.55, metres), uFirst);
  float twinkle = mix(1.0, 0.55 + 0.45 * sin(uTime * (0.8 + aSeed.y * 2.2) + aSeed.z * 50.0), uGlow * uMotion * 0.8);
  float recede = 1.0 - anyFocus * (1.0 - focus) * 0.74;
  vAlpha = mix(0.6, 0.5, uGlow) * fog * close * twinkle * recede * here * (0.65 + 0.35 * aSeed.y) * arrive;
  vAlpha *= 1.0 + focus * 0.5;
  vAlpha *= 1.0 + lit * (pixel * (0.7 + 0.8 * band) + spill * 0.3);
  // Up close the grid is the screen's picture: dark until the screen is on,
  // and never brighter than uPicture, so the words on it read.
  vAlpha *= mix(1.0, (0.04 + 0.96 * min(uLights, 1.0)) * uPicture, grid * screenness);
  vAlpha *= 1.0 + uPulse * starness * 0.9;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uLamp;
uniform vec3 uScreen;
uniform vec3 uAccent;
uniform float uGlow;
uniform float uDim;
uniform float uFade;

varying float vAlpha;
varying float vWarm;
varying float vHot;
varying float vBlue;
varying float vSign;
varying float vFlash;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  // By day a crisp ink dot; at night a soft point of light.
  float crisp = 1.0 - smoothstep(0.3, 0.5, d);
  float soft = exp(-d * d * 16.0);
  float body = mix(crisp, soft, uGlow);
  vec3 col = mix(uColor, uLamp, clamp(vWarm, 0.0, 1.0));
  col = mix(col, uAccent, vSign * 0.85);
  col = mix(col, uScreen, clamp(vBlue, 0.0, 1.0));
  // A tap's ring catches the light as it passes.
  col = mix(col, vec3(0.9, 0.95, 1.0), clamp(vFlash, 0.0, 1.0) * 0.7);
  // At night the pointer is a torch.
  col = mix(col, vec3(1.0, 0.93, 0.82), vHot * uGlow * 0.55);
  float a = body * vAlpha * uDim * uFade * (1.0 + vHot * uGlow * 0.9) * (1.0 + vFlash * 1.2);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
}
`;

export type EveningScene = {
  resize: () => void;
  frame: (dt: number) => void;
  dispose: () => void;
};

const CAMERA_Z = 10;
const RAD = Math.PI / 180;
const LAMP = new THREE.Color("#ffb054");
/** The screen's light: the brand's screen blue, lifted to read on the dusk. */
const SCREEN_LIGHT = new THREE.Color("#a6c6ff");

/** True while a dialog covers the page: nothing behind it needs drawing. */
function pageLocked() {
  const html = document.documentElement.style;
  const body = document.body.style;
  return /hidden|clip/.test(`${html.overflow} ${html.overflowY} ${body.overflow} ${body.overflowY}`);
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
/** Frame-rate independent easing toward a target. */
const follow = (rate: number, dt: number) => 1 - Math.pow(1 - rate, dt * 60);

/** How long a turned room rests before it turns home (ms), and how fast a
 *  spin it is let go with runs down (per second). */
const TURN_REST = 2600;
const TURN_FRICTION = 3.2;

/** Where the pointer is taken to be when there is none (well off screen, in
 *  the shader's -1 to 1 screen units), so nothing parts round it. */
const AWAY = 4;

/** How long a new sign takes to form (s). */
const SIGN_TIME = 1.15;

/** How much each stage follows the phone's tilt, in shader order: the dial
 *  barely, so its hour buttons stay on their arcs. */
const TILT = [1, 1, 0.2, 0.8, 0.8, 0.6, 1];

/** The walk's lights, in the room's own units (see shapes.ts), in the order
 *  of its stops: the screen, the VR corner, the seats, the drinks and the
 *  controllers. */
const SPOTS: [number, number, number][] = [
  [0, 0.245, -0.661],
  [0.653, -0.226, -0.331],
  [0, -0.097, 0.458],
  [-0.858, 0.032, -0.387],
  [0.081, -0.129, -0.613],
];

/** The part of the room each stop lights (PART in shapes.ts). */
const STOP_PART = [1, 4, 2, 5, 3];

/** How fast the walk may go round (stops a second): a flick down the page
 *  never spins the room. */
const WALK_SPEED = 1.6;

/** The screen's top and bottom edges, in the room's own units. */
const SCREEN_TOP = (SCREEN.y + SCREEN.h / 2 - 0.9) * ROOM_SCALE;
const SCREEN_FOOT = (SCREEN.y - SCREEN.h / 2 - 0.9) * ROOM_SCALE;
const SCREEN_FACE = (SCREEN.z + 0.006) * ROOM_SCALE;

/** The pull back from the screen: quick to start, so the first scroll moves
 *  the camera, and settling gently behind the sofa. */
const dolly = (t: number) => 1 - (1 - t) * (1 - t);

/** Gentle motion each shape keeps while it is on screen. The room's own is
 *  in its camera. */
function sway(stage: number, time: number) {
  switch (stage) {
    case STAGE.room:
    case STAGE.screen:
      return { yaw: 0, pitch: 0 };
    case STAGE.dust:
      return { yaw: Math.sin(time * 0.23) * 0.14, pitch: Math.sin(time * 0.19) * 0.04 };
    case STAGE.stars:
      return { yaw: Math.sin(time * 0.05) * 0.35, pitch: Math.sin(time * 0.07) * 0.05 };
    case STAGE.ring:
      return { yaw: Math.sin(time * 0.3) * 0.04, pitch: Math.sin(time * 0.23) * 0.025 };
    case STAGE.cup:
      return { yaw: Math.sin(time * 0.32) * 0.85, pitch: 0 };
    default:
      return { yaw: Math.sin(time * 0.06) * 0.5, pitch: Math.sin(time * 0.11) * 0.04 };
  }
}

const ON = { open: 1, light: 1 };

/** The screen switching on, `g` of the way through (0–1): how far its
 *  picture has opened out of a line across its middle, and how bright it is.
 *  On a first visit it comes on like a television: a bright line opens into
 *  the picture, which catches twice before it stays on. */
function switchOn(g: number, first: boolean) {
  if (!first) return { open: smooth(clamp01(g / 0.7)), light: smooth(g) };
  if (g < 0.1) return { open: 0, light: 0 };
  if (g < 0.18) return { open: 0.004, light: 1.8 * smooth((g - 0.1) / 0.08) };
  if (g < 0.42) {
    const k = (g - 0.18) / 0.24;
    return { open: 0.004 + 0.996 * (1 - Math.pow(1 - k, 3)), light: 1.8 - 0.8 * k };
  }
  if (g < 0.47) return { open: 1, light: 0.14 };
  if (g < 0.54) return { open: 1, light: 1 };
  if (g < 0.58) return { open: 1, light: 0.32 };
  return { open: 1, light: 0.32 + 0.68 * smooth(clamp01((g - 0.58) / 0.16)) };
}

/** Builds the shapes (in short steps), then the renderer. Throws without WebGL. */
export async function createScene(host: HTMLElement, opts: { count: number; reduced: boolean }): Promise<EveningScene> {
  const shapes = await buildShapes(opts.count);
  const count = shapes.count;
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  camera.position.set(0, 0, CAMERA_Z);

  // The games' signs: built when first asked for, and kept.
  const signs = new Map<number, Float32Array>();
  const signPoints = (i: number) => {
    const index = ((i % SIGNS.length) + SIGNS.length) % SIGNS.length;
    let made = signs.get(index);
    if (!made) {
      made = signCloud(SIGNS[index].paths, count, 4100 + index);
      signs.set(index, made);
    }
    return made;
  };
  const signA = new Float32Array(signPoints(evening.sign.index));
  const signB = new Float32Array(signA);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(shapes.room, 3));
  geometry.setAttribute("aDust", new THREE.BufferAttribute(shapes.dust, 3));
  geometry.setAttribute("aRing", new THREE.BufferAttribute(shapes.ring, 3));
  geometry.setAttribute("aCup", new THREE.BufferAttribute(shapes.cup, 3));
  geometry.setAttribute("aGalaxy", new THREE.BufferAttribute(shapes.galaxy, 3));
  geometry.setAttribute("aScreen", new THREE.BufferAttribute(shapes.screen, 3));
  const signAttrA = new THREE.BufferAttribute(signA, 3).setUsage(THREE.DynamicDrawUsage);
  const signAttrB = new THREE.BufferAttribute(signB, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aSignA", signAttrA);
  geometry.setAttribute("aSignB", signAttrB);
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(shapes.seed, 4));
  geometry.setAttribute("aMeta", new THREE.BufferAttribute(shapes.meta, 3));

  const motion = opts.reduced ? 0 : 1;
  // Inside the room each point is a fleck about this many metres across
  // (times uSize): a little bigger where there are fewer points.
  const fleck = 0.0075 * Math.sqrt(12000 / count);
  const firstRgb = evening.sign.rgb;
  const uniforms = {
    uTime: { value: 0 },
    uFrom: { value: 0 },
    uTo: { value: 0 },
    uMix: { value: 0 },
    uGlow: { value: 0 },
    uSize: { value: 2.1 },
    uDpr: { value: dpr },
    uAssemble: { value: opts.reduced ? 1 : 0 },
    uMotion: { value: motion },
    uBreath: { value: 0.005 },
    uSwirl: { value: 1 },
    uPointer: { value: new THREE.Vector2(AWAY, AWAY) },
    uPointerPower: { value: 0 },
    uView: { value: new THREE.Vector2(1, 1) },
    uShift: { value: new THREE.Vector2(0, 0) },
    uFirst: { value: 0 },
    uMetre: { value: 1 },
    uFocal: { value: 1 },
    uRipple: { value: new THREE.Vector4(0, 0, 10, 0) },
    uPartA: { value: new THREE.Vector4() },
    uPartB: { value: new THREE.Vector2() },
    uHourA: { value: new THREE.Vector4() },
    uHourB: { value: new THREE.Vector4() },
    uArcA: { value: new THREE.Vector4() },
    uArcB: { value: new THREE.Vector4() },
    uLights: { value: opts.reduced ? 1 : 0 },
    uOpen: { value: opts.reduced ? 1 : 0 },
    uPicture: { value: 0.5 },
    uSignMix: { value: 1 },
    uSignDir: { value: 1 },
    uPulse: { value: 0 },
    uColor: { value: new THREE.Color("#141a22") },
    uLamp: { value: LAMP.clone() },
    uScreen: { value: SCREEN_LIGHT.clone() },
    uAccent: { value: new THREE.Color(firstRgb[0] / 255, firstRgb[1] / 255, firstRgb[2] / 255) },
    uDim: { value: 1 },
    uFade: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const inner = new THREE.Group();
  inner.add(points);
  const rig = new THREE.Group();
  rig.add(inner);
  scene.add(rig);

  // The lens as last set: a change of lens or of the window's shape sets the
  // projection again; the shift is written into it straight after.
  const lens = { fov: -1, aspect: -1, sx: Number.NaN, sy: Number.NaN };
  const setLens = (fov: number, sx: number, sy: number) => {
    if (Math.abs(fov - lens.fov) > 1e-4 || camera.aspect !== lens.aspect) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      lens.fov = fov;
      lens.aspect = camera.aspect;
      lens.sx = Number.NaN;
    }
    if (sx !== lens.sx || sy !== lens.sy) {
      const e = camera.projectionMatrix.elements;
      e[8] = -sx;
      e[9] = -sy;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      lens.sx = sx;
      lens.sy = sy;
    }
  };

  let width = 1;
  let height = 1;
  const resize = () => {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Smaller points on a phone, where the cloud is drawn smaller too.
    uniforms.uSize.value = width < 640 ? 1.8 : 2.1;
  };
  resize();

  // Smoothed copies of what the controller asks for.
  const now = {
    glow: evening.glow,
    dim: evening.dim,
    ink: new THREE.Color(`rgb(${evening.ink.join(",")})`),
    accent: uniforms.uAccent.value.clone(),
    px: AWAY,
    py: AWAY,
    tx: 0,
    ty: 0,
    power: 0,
    yaw: 0,
    lookYaw: 0,
    lookPitch: 0,
    pulse: 0,
    rp: evening.rp,
    arc: new Float32Array(8),
    parts: new Float32Array(6),
  };
  const targetInk = new THREE.Color();
  const targetAccent = new THREE.Color();
  const place = new THREE.Vector3();
  let time = 0;
  let gathered = opts.reduced ? 1 : 0;
  const longIntro = evening.intro && !opts.reduced;
  let signShown = evening.sign.serial;
  let signMix = 1;
  let signDir = evening.sign.dir;
  // What the words on the hero's screen were last given.
  const words = { transform: "", opacity: "" };

  /** Where every sign point is right now becomes the next morph's start. */
  const settleSign = () => {
    if (signMix >= 1) {
      signA.set(signB);
      return;
    }
    const seed = shapes.seed;
    for (let i = 0; i < count; i++) {
      const lead = 0.5 - 0.5 * signDir * Math.max(-1, Math.min(1, signB[i * 3]));
      const s = smooth(clamp01((signMix - lead * 0.45 - seed[i * 4 + 3] * 0.15) / 0.4));
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        signA[j] += (signB[j] - signA[j]) * s;
      }
    }
  };

  /** Where a section has kept a box for its shape, the shape fills it. */
  const anchored = (stage: number, pose: Pose): Pose => {
    const box =
      stage === STAGE.dust
        ? evening.anchors.sign
        : stage === STAGE.ring
          ? evening.anchors.ring
          : stage === STAGE.cup
            ? evening.anchors.cup
            : null;
    if (!box) return pose;
    const size =
      stage === STAGE.dust
        ? Math.min(box.w / 2.3, box.h / 2.8)
        : stage === STAGE.ring
          ? box.w * 0.36
          : Math.min(box.h / 2.1, box.w / 1.9);
    return { ...pose, x: box.x, y: box.y, size };
  };

  /** A point of the room (in its own units) in the camera's space, in place
   *  (`place`): in front of the camera when its z is below -near. */
  const viewed = (x: number, y: number, z: number) => {
    place.set(x, y, z);
    points.localToWorld(place);
    return place.applyMatrix4(camera.matrixWorldInverse);
  };
  /** The point in `place`, in the camera's space, on screen (pixels). */
  const toPixels = () => {
    place.applyMatrix4(camera.projectionMatrix);
    return { x: (place.x * 0.5 + 0.5) * width, y: (-place.y * 0.5 + 0.5) * height };
  };

  const frame = (dt: number) => {
    const step = Math.min(dt, 0.05);
    time += step * motion;
    if (gathered < 1) {
      // Hurried: the screen skips its catches and comes straight on.
      if (evening.skipIntro && longIntro) gathered = Math.max(gathered, 0.58);
      const span = evening.skipIntro ? 0.35 : longIntro ? 1.4 : 0.8;
      gathered = Math.min(1, gathered + step / span);
    }
    const on = opts.reduced ? ON : switchOn(gathered, longIntro);
    uniforms.uAssemble.value = opts.reduced ? 1 : 1 - Math.pow(1 - gathered, 2);
    uniforms.uLights.value = on.light * evening.lights;
    uniforms.uOpen.value = on.open;

    if (pageLocked()) return;

    const k = follow(0.08, step);
    now.glow += (evening.glow - now.glow) * follow(0.12, step);
    now.dim += (evening.dim - now.dim) * k;
    targetInk.setRGB(evening.ink[0] / 255, evening.ink[1] / 255, evening.ink[2] / 255);
    now.ink.lerp(targetInk, k);

    // A new sign: it forms from wherever the points are now.
    if (evening.sign.serial !== signShown) {
      signShown = evening.sign.serial;
      settleSign();
      signB.set(signPoints(evening.sign.index));
      signDir = evening.sign.dir >= 0 ? 1 : -1;
      signMix = opts.reduced ? 1 : 0;
      signAttrA.needsUpdate = true;
      signAttrB.needsUpdate = true;
    }
    if (signMix < 1) signMix = Math.min(1, signMix + step / SIGN_TIME);
    const rgb = evening.sign.rgb;
    targetAccent.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    now.accent.lerp(targetAccent, opts.reduced ? 1 : follow(0.06, step));

    // Pointer, eased; how fast it moves sets how hard it pushes. A finger
    // landing or lifting jumps there instead of sweeping across the scan, and
    // with no pointer on the page nothing parts the points. The shape leans
    // a little towards the pointer, and sits level without one.
    const p = evening.pointer;
    const px = p.seen ? p.x : AWAY;
    const py = p.seen ? p.y : AWAY;
    if (p.snap) {
      now.px = px;
      now.py = py;
      p.snap = false;
    }
    const lx = now.px;
    const ly = now.py;
    now.px += (px - now.px) * follow(0.14, step);
    now.py += (py - now.py) * follow(0.14, step);
    const speed = Math.hypot(now.px - lx, now.py - ly) / Math.max(step, 1e-3);
    now.power += (Math.min(1, speed * 0.35) - now.power) * follow(0.1, step);
    now.tx += ((p.seen ? p.x : 0) - now.tx) * follow(0.14, step);
    now.ty += ((p.seen ? p.y : 0) - now.ty) * follow(0.14, step);

    // The phone's tilt, eased.
    now.lookYaw += (evening.look.yaw - now.lookYaw) * follow(0.1, step);
    now.lookPitch += (evening.look.pitch - now.lookPitch) * follow(0.1, step);

    // The stars' brightening at a new tier dies away.
    if (evening.pulse > 0.001) {
      now.pulse = Math.max(now.pulse, evening.pulse);
      evening.pulse = 0;
    }
    now.pulse *= Math.exp(-step * 1.8);

    // The drag's turn: it follows the finger, keeps the spin it is let go
    // with until that runs down, rests, then turns home the short way round.
    const turn = evening.turn;
    if (!turn.held) {
      if (opts.reduced) turn.spin = 0;
      if (Math.abs(turn.spin) > 0.03) {
        turn.yaw += turn.spin * step;
        turn.spin *= Math.exp(-TURN_FRICTION * step);
        turn.at = performance.now();
      } else {
        turn.spin = 0;
        if (turn.yaw !== 0 && performance.now() - turn.at > TURN_REST) {
          const home = Math.atan2(Math.sin(turn.yaw), Math.cos(turn.yaw));
          now.yaw -= turn.yaw - home;
          turn.yaw = Math.abs(home) < 1e-3 ? 0 : home * Math.exp(-1.5 * step);
        }
      }
    }
    now.yaw += (turn.yaw - now.yaw) * follow(turn.held ? 0.3 : 0.16, step);

    // The walk follows the scroll, but never faster than a walk.
    if (opts.reduced) now.rp = evening.rp;
    else {
      const most = WALK_SPEED * step;
      now.rp += Math.max(-most, Math.min(most, (evening.rp - now.rp) * follow(0.2, step)));
    }

    // The morph: reduced motion swaps shapes at the halfway mark, unseen,
    // and the camera cuts from the screen to the room the same way.
    const mix = opts.reduced ? (evening.mix < 0.5 ? 0 : 1) : evening.mix;
    const t = smooth(mix);
    const pull = opts.reduced ? (evening.pull < 0.5 ? 0 : 1) : evening.pull;

    const aspect = width / height;
    const tall = aspect < 0.85;
    const fov = lensFor(aspect);
    const inside = (stage: number) => stage === STAGE.room || stage === STAGE.screen;
    // How much of the view is the room's; the rest is another shape's.
    const roomWeight = (inside(evening.from) ? 1 - t : 0) + (inside(evening.to) ? t : 0);

    // The room's camera: up close to the screen in the hero, pulling back to
    // stand behind the sofa, round the walk, and on into the games.
    const hero = heroEye(evening.anchors.screen ?? heroBox(tall), fov, tall);
    const walkLens = { fov, sx: evening.view.x, sy: evening.view.y };
    const back = dolly(pull);
    let eye: Eye = pull < 1 ? mixEye(hero, walkEye(0, walkLens), back) : walkEye(now.rp, walkLens);
    // On into the games the eye goes up close to the screen as the room pours
    // back into it (cut at the middle with reduced motion, as the morph is).
    const exit = smooth(opts.reduced ? (evening.exit < 0.5 ? 0 : 1) : evening.exit);
    if (exit > 0) eye = mixEye(eye, exitEye(fov, tall), exit);
    // Looking round. Up close the eye moves a little round the screen, so the
    // shelf slides against it; in the room the head turns, and a drag looks
    // round with the finger.
    const pivot = pull < 1 ? 1 - back : exit;
    const lean = TILT[STAGE.screen] * (0.35 + 0.65 * (1 - pivot));
    const dYaw = (Math.sin(time * 0.21) * 0.012 + now.tx * 0.08 + now.lookYaw * lean) * motion - now.yaw * (1 - pivot);
    const dPitch = (Math.sin(time * 0.17) * 0.006 - now.ty * 0.04 + now.lookPitch * lean) * motion;
    const inRoom = fromEye(eye, dYaw, dPitch, pivot);

    const poseOf = (stage: number) => (inside(stage) ? inRoom : anchored(stage, poseFor(stage, tall)));
    const pose = mixPose(poseOf(evening.from), poseOf(evening.to), t);
    const sa = sway(evening.from, time);
    const sb = sway(evening.to, time);
    const tilt = (TILT[evening.from] ?? 1) * (1 - t) + (TILT[evening.to] ?? 1) * t;
    const other = 1 - roomWeight;

    setLens(pose.fov, pose.sx, pose.sy);
    const tanHalf = Math.tan((pose.fov / 2) * RAD);
    uniforms.uView.value.set(tanHalf * camera.aspect, tanHalf);
    // Inside the room: how big a fleck (see VERT) is, in points per metre away.
    uniforms.uFocal.value = (fleck * height) / (2 * tanHalf);
    uniforms.uShift.value.set(pose.sx, pose.sy);
    const halfH = tanHalf * CAMERA_Z;
    const halfW = halfH * camera.aspect;
    const scale = pose.size * 2 * halfH;
    rig.position.set((pose.x * 2 - 1) * halfW, -(pose.y * 2 - 1) * halfH, 0);
    rig.scale.setScalar(scale);
    rig.rotation.set(
      pose.pitch + (sa.pitch + (sb.pitch - sa.pitch) * t + (-now.ty * 0.05 + now.lookPitch * tilt) * other) * motion,
      pose.yaw + (sa.yaw + (sb.yaw - sa.yaw) * t + (now.tx * 0.1 + now.lookYaw * tilt) * other) * motion,
      0,
      "XYZ",
    );
    inner.position.set(-pose.cx, -pose.cy, -pose.cz);
    uniforms.uFirst.value = roomWeight;
    uniforms.uMetre.value = scale * ROOM_SCALE;
    // A close look holds still enough to read small things (the controllers).
    uniforms.uBreath.value = 0.005 * Math.min(1, 0.32 / pose.size);
    // Between the screen and the room the points fly straight to their places.
    uniforms.uSwirl.value = inside(evening.from) && inside(evening.to) ? 0.1 : 1;

    // The walk's stop in focus, once the camera is in the room.
    const walked = smooth(clamp01((pull - 0.8) / 0.2));
    for (let i = 0; i < STOP_PART.length; i++) {
      const part = STOP_PART[i];
      const w = Math.max(0, 1 - Math.abs(now.rp - (i + 1)) * 1.7) * walked;
      now.parts[part] += (w - now.parts[part]) * k;
    }
    uniforms.uPartA.value.set(0, now.parts[1], now.parts[2], now.parts[3]);
    uniforms.uPartB.value.set(now.parts[4], now.parts[5]);

    for (let i = 0; i < 8; i++) now.arc[i] += (evening.arc[i] - now.arc[i]) * follow(0.15, step);
    const h = evening.hours;
    uniforms.uHourA.value.set(h[0], h[1], h[2], h[3]);
    uniforms.uHourB.value.set(h[4], h[5], h[6], h[7]);
    uniforms.uArcA.value.set(now.arc[0], now.arc[1], now.arc[2], now.arc[3]);
    uniforms.uArcB.value.set(now.arc[4], now.arc[5], now.arc[6], now.arc[7]);

    // A tap's ring runs out for 1.8 s.
    const ripple = evening.ripple;
    const age = (performance.now() - ripple.at) / 1000;
    uniforms.uRipple.value.set(ripple.x, ripple.y, age, age > 1.8 ? 0 : Math.pow(1 - age / 1.8, 2));

    uniforms.uTime.value = time;
    uniforms.uFrom.value = evening.from;
    uniforms.uTo.value = evening.to;
    uniforms.uMix.value = mix;
    uniforms.uGlow.value = now.glow;
    uniforms.uColor.value.copy(now.ink);
    uniforms.uAccent.value.copy(now.accent);
    uniforms.uDim.value = now.dim;
    // The pointer, measured from the lens's own centre.
    uniforms.uPointer.value.set(now.px - pose.sx, now.py - pose.sy);
    uniforms.uPointerPower.value = now.power;
    uniforms.uSignMix.value = signMix;
    uniforms.uSignDir.value = signDir;
    uniforms.uPulse.value = now.pulse;

    // Ink dots blend normally on the light sky, points of light add up on the
    // night. The switch happens while the points are faded out.
    const night = now.glow > 0.5;
    material.blending = night ? THREE.AdditiveBlending : THREE.NormalBlending;
    uniforms.uFade.value = smooth(Math.min(1, Math.abs(now.glow - 0.5) / 0.22));

    renderer.render(scene, camera);

    // The walk's lights over the parts they stand for. One out of view waits
    // at the side of the screen to turn to; the space the dock leaves is the
    // view's (centred on the lens's shift).
    const showSpots = evening.spotsShow * roomWeight;
    const freeX0 = ((pose.sx - (1 - Math.abs(pose.sx))) * 0.5 + 0.5) * width;
    const freeY0 = (-(pose.sy + (1 - Math.abs(pose.sy))) * 0.5 + 0.5) * height;
    const freeY1 = (-(pose.sy - (1 - Math.abs(pose.sy))) * 0.5 + 0.5) * height;
    for (let i = 0; i < Math.min(evening.spots.length, SPOTS.length); i++) {
      const el = evening.spots[i];
      if (!el) continue;
      let shown = 0;
      let edge = "";
      if (showSpots > 0.02) {
        shown = showSpots;
        const v = viewed(SPOTS[i][0], SPOTS[i][1], SPOTS[i][2]);
        const right = v.x > 0;
        const ahead = v.z < -camera.near;
        const at = ahead ? toPixels() : null;
        const top = freeY0 + height * 0.1;
        const bottom = Math.max(top, freeY1 - height * 0.05);
        let x: number;
        let y: number;
        if (at && at.x > freeX0 + 24 && at.x < width - 24 && at.y > top && at.y < bottom) {
          x = at.x;
          y = at.y;
        } else if (at && at.y >= bottom && at.x > freeX0 && at.x < width) {
          // Under the dock: it waits until the view comes round to it.
          shown = 0;
          x = at.x;
          y = at.y;
        } else if (at && at.y <= top && at.x > freeX0 + 24 && at.x < width - 24) {
          // Ahead but above the top (a short phone, or looking down): held
          // at the top, over its part, never sent to a side.
          x = at.x;
          y = top;
        } else {
          edge = right ? "right" : "left";
          x = right ? width - 10 : freeX0 + 10;
          y = at ? Math.max(top, Math.min(bottom, at.y)) : (top + bottom) / 2;
        }
        const anchor = edge === "left" ? "translate(0, -50%)" : edge === "right" ? "translate(-100%, -50%)" : "translate(-50%, -50%)";
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ${anchor}`;
      }
      if ((el.dataset.edge ?? "") !== edge) {
        if (edge) el.dataset.edge = edge;
        else delete el.dataset.edge;
      }
      const visible = shown > 0.02 ? "visible" : "hidden";
      if (el.style.visibility !== visible) el.style.visibility = visible;
      el.style.opacity = shown.toFixed(3);
    }

    // The hero's words stay on the screen as the camera pulls back, shrinking
    // with it, and fade before their layer lets go of the top of the page.
    const wordsEl = evening.words;
    if (wordsEl) {
      const fade = 1 - smooth(clamp01((evening.pull - 0.015) / 0.13));
      let transform = "";
      if (!opts.reduced && fade > 0.001 && evening.pull > 0.0005) {
        const box = evening.anchors.screen ?? heroBox(tall);
        const before = (SCREEN.h / (2 * hero.dist * Math.tan((fov / 2) * RAD))) * height;
        const a = viewed(0, SCREEN_TOP, SCREEN_FACE).z < -camera.near ? toPixels() : null;
        const b = viewed(0, SCREEN_FOOT, SCREEN_FACE).z < -camera.near ? toPixels() : null;
        if (a && b && before > 1) {
          const k = Math.max(0.05, (b.y - a.y) / before);
          const dx = (a.x + b.x) / 2 - box.x * width;
          const dy = (a.y + b.y) / 2 - box.y * height;
          transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${k.toFixed(4)})`;
        }
      }
      if (transform !== words.transform) {
        wordsEl.style.transform = transform;
        words.transform = transform;
      }
      const opacity = fade.toFixed(3);
      if (opacity !== words.opacity) {
        wordsEl.style.opacity = opacity;
        words.opacity = opacity;
      }
    }
  };

  const dispose = () => {
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    for (const el of evening.spots) {
      if (!el) continue;
      el.style.visibility = "hidden";
      el.style.opacity = "0";
      delete el.dataset.edge;
    }
    if (evening.words) {
      evening.words.style.removeProperty("transform");
      evening.words.style.removeProperty("opacity");
    }
  };

  return { resize, frame, dispose };
}
