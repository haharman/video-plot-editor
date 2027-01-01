/** A rectangle in CSS pixels, measured from the top left of the canvas. */
export interface Box { x: number; y: number; width: number; height: number }

export interface Look {
  /** Where the picture is that spills over, which is usually outside the canvas. */
  picture: Box;
  /** Where the sheets lie, and the light falls freely. Everywhere else the glass is frosted, flat and dim. */
  room: Box;
  /** Where the header ends. The light is stronger in there. */
  head: number;
  /** One or two sheets of glass. */
  sheets: Box[];
  /** How strongly two sheets pull at each other, in pixels. 0 at rest. */
  pull: number;
  /** A light at the pointer, `glow` from 0 to 1. */
  light: { x: number; y: number; glow: number };
}

/** Width of the small copy of the picture that the glass is given. */
export const COPY = 800;

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0, 1); }`;

/*
 * The picture goes on behind the panels, mirrored at its edge and dim. On top lie sheets of smoked glass with a
 * rounded rim: there the surface is steep and bends what is behind it, a little differently for each colour.
 * Inside, the glass is ground and dark, so that text on it can be read over any picture.
 * Outside the panels, behind the header and the timeline, there is only a dim, frosted pane.
 */
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform vec2 size;
uniform float density;
uniform vec4 picture;
uniform vec4 room;
uniform float head;
uniform vec4 sheets[2];
uniform int count;
uniform float pull;
uniform vec3 light;
out vec4 result;

const float RADIUS = 18.0;
/* Width of the rounded rim, and how high the glass stands. */
const float RIM = 20.0;
const float HEIGHT = 34.0;
const float TEXEL = ${COPY.toFixed(1)};
const vec3 LUMA = vec3(.2126, .7152, .0722);

float sheet(vec2 p, vec4 box) {
  vec2 q = abs(p - box.xy - box.zw * .5) - box.zw * .5 + RADIUS;
  vec2 o = max(q, 0.0);
  /* A little fuller than a circle, so that the corner flows into the sides. */
  return pow(pow(o.x, 2.4) + pow(o.y, 2.4), 1.0 / 2.4) + min(max(q.x, q.y), 0.0) - RADIUS;
}

/* Distance to the edge of the glass, negative inside. Near each other, two sheets run together like drops. */
float field(vec2 p) {
  float a = sheet(p, sheets[0]);
  if (count < 2) return a;
  float b = sheet(p, sheets[1]);
  if (pull < .01) return min(a, b);
  float h = max(pull - abs(a - b), 0.0) / pull;
  return min(a, b) - h * h * pull * .25;
}

/* The picture behind a point, softened over a radius in pixels. */
vec3 behind(vec2 p, float radius, int taps) {
  float level = max(0.0, log2(radius * 1.1 / sqrt(float(taps)) * 2.0 * TEXEL / picture.z));
  vec3 sum = vec3(0);
  for (int i = 0; i < taps; i++) {
    /* Dense in the middle and thin outside, so that no shape keeps an edge. */
    float r = sqrt(-log(1.0 - .96 * (float(i) + .5) / float(taps))) * .62 * radius;
    float a = float(i) * 2.39996;
    vec2 uv = (p + r * vec2(cos(a), sin(a)) - picture.xy) / picture.zw;
    sum += pow(textureLod(scene, uv, level).rgb, vec3(2.2));
  }
  /* The light gets weaker on its way from the picture. */
  vec2 uv = (p - picture.xy) / picture.zw;
  float away = length(max(max(-uv, uv - 1.0), 0.0));
  return sum / float(taps) * mix(.4, 1.0, exp(-1.5 * away));
}

/* Keeps the hue, and lets brightness approach a ceiling without reaching it. */
vec3 under(vec3 c, float ceiling, float vivid) {
  float y = max(dot(c, LUMA), 1e-4);
  c = max(mix(vec3(y), c, vivid), 0.0);
  return c * ceiling * (1.0 - exp(-y * 1.1 / ceiling)) / y;
}

float grain(vec2 at) {
  return fract(52.9829189 * fract(dot(at, vec2(.06711056, .00583715))));
}

/* Light that only darkness is around: weaker and paler than in the picture. */
vec3 pale(vec3 c, float left) { return mix(vec3(dot(c, LUMA)), c, left); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * density - gl_FragCoord.y) / density;
  /* The picture itself covers its place. */
  vec2 hidden = abs(p - picture.xy - picture.zw * .5) - picture.zw * .5;
  if (max(hidden.x, hidden.y) < -2.0) { result = vec4(0, 0, 0, 1); return; }
  vec2 free = abs(p - room.xy - room.zw * .5) - room.zw * .5;
  float noise = grain(gl_FragCoord.xy) - .5;
  if (max(free.x, free.y) > 0.0) {
    vec3 wide = behind(p, 110.0, 16);
    vec3 pane = p.y < head ? under(wide, .021, 1.05) + .0085 : under(wide, .010, .6) + .0085;
    result = vec4(pow(pane, vec3(1.0 / 2.2)) + noise / 255.0, 1);
    return;
  }

  float d = field(p);
  float cover = clamp(.5 - d * density, 0.0, 1.0);
  vec3 c = vec3(0);

  if (cover < 1.0) {
    /* The picture shines on the wall beside it, and fades into the dark. */
    float off = length(max(hidden, 0.0));
    c = pale(under(behind(p, 9.0, 12), .5, 1.0), .7) * (.05 + .16 * exp(-off / 70.0)) + .003;
    /* The glass hangs above it: a deep, soft shadow, and a dark line where it nearly touches. */
    c *= 1.0 - .6 * exp(-max(field(p - vec2(0, 7)), 0.0) / 14.0);
    c *= 1.0 - .5 * exp(-max(d, 0.0) / 1.6);
  }
  if (cover > 0.0) {
    vec2 e = vec2(.75, 0);
    vec2 n = vec2(field(p + e.xy) - field(p - e.xy), field(p + e.yx) - field(p - e.yx));
    n /= max(length(n), 1e-4);
    float t = clamp(-d / RIM, 0.0, 1.0), u = 1.0 - t;
    float rise = max(1.0 - u * u * u * u, 1e-3);
    float slope = min(u * u * u / pow(rise, .75) * HEIGHT / RIM, 6.0);
    float tilt = atan(slope), depth = pow(rise, .25) * HEIGHT + 14.0;
    /* Snell's law, for a ray that falls straight down. */
    vec3 bend = tan(tilt - asin(sin(tilt) / vec3(1.47, 1.5, 1.54))) * depth;
    /* Shapes stay to be made out, as through smoked glass. Only the rim is clear. */
    float soft = mix(1.0, 16.0, t * t);
    vec3 through;
    if (t < 1.0) through = vec3(behind(p - n * bend.r, soft, 16).r, behind(p - n * bend.g, soft, 16).g, behind(p - n * bend.b, soft, 16).b);
    else through = behind(p, 16.0, 28);
    /* Dimmed evenly, so that light and dark stay apart. */
    float clear = exp(d / 4.5);
    vec3 glass = pale(under(through * mix(.05, .2, clear), mix(.045, .22, clear), 1.0), mix(.5, .8, clear)) + .0065;

    /* What stands around is mirrored where the surface gets steep. */
    vec3 around = u < .3 ? vec3(0) : pale(under(behind(p + n * 46.0, 26.0, 10), .5, 1.0), .7);
    glass += around * .07 * pow(u, 6.0);

    /* Light from above: a sheen that fades downwards, and a hairline that only the corners facing it catch. */
    float below = 1e4;
    for (int i = 0; i < count; i++) if (abs(p.x - sheets[i].x - sheets[i].z * .5) < sheets[i].z * .5) below = p.y - sheets[i].y;
    glass += .0085 * exp(-max(below, 0.0) / 75.0);
    float facing = dot(n, normalize(vec2(-.62, -.78)));
    float near = light.z * exp(-dot(p - light.xy, p - light.xy) / 14000.0);
    float line = smoothstep(1.35, .35, -d), inner = exp(-pow((-d - 2.6) / 1.1, 2.0));
    float shine = .045 + .26 * pow(max(facing, 0.0), 4.0) + .15 * pow(max(-facing, 0.0), 5.0) + near * .16;
    glass += (vec3(.55) + around * .9) * shine * line;
    /* The lower edge of the rim, seen through the glass, is darker. */
    glass *= 1.0 - .22 * inner;
    glass += (.002 + .012 * pow(abs(facing), 3.0)) * exp(d / 5.0) + near * .0035;
    /* Ground, not polished. */
    glass *= 1.0 + .14 * (grain(floor(p * 1.5) + 17.0) - .5) * t;
    c = mix(c, glass, cover);
  }
  c = pow(c, vec3(1.0 / 2.2));
  /* Long, dark gradients would show steps. */
  result = vec4(c + noise / 255.0, 1);
}`;

/** Draws the glass. Throws where WebGL 2 is missing. */
export class Liquid {
  private readonly gl: WebGL2RenderingContext;
  private readonly places: Record<string, WebGLUniformLocation | null> = {};
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL 2 is missing');
    this.canvas = canvas;
    this.gl = gl;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    for (const name of ['size', 'density', 'picture', 'room', 'head', 'sheets', 'count', 'pull', 'light']) this.places[name] = gl.getUniformLocation(program, name);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  draw(scene: HTMLCanvasElement, { picture, room, head, sheets, pull, light }: Look): void {
    const { gl, canvas, places } = this;
    const { clientWidth: width, clientHeight: height } = canvas;
    // Sharp, but never more than a few million dots.
    const density = Math.min(2, devicePixelRatio || 1, Math.sqrt(4e6 / Math.max(1, width * height)));
    const [w, h] = [Math.round(width * density), Math.round(height * density)];
    const [first] = sheets;
    if (!w || !h || !first || !picture.width || !picture.height) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
    gl.generateMipmap(gl.TEXTURE_2D);
    const flat = ({ x, y, width: across, height: down }: Box) => [x, y, across, down];
    gl.uniform2f(places.size!, width, height);
    gl.uniform1f(places.density!, density);
    gl.uniform4fv(places.picture!, flat(picture));
    gl.uniform4fv(places.room!, flat(room));
    gl.uniform1f(places.head!, head);
    gl.uniform4fv(places.sheets!, [...flat(first), ...flat(sheets[1] ?? first)]);
    gl.uniform1i(places.count!, sheets.length);
    gl.uniform1f(places.pull!, pull);
    gl.uniform3f(places.light!, light.x, light.y, light.glow);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** How long two sheets take to part or to run together. */
export const FLOW_MS = 460;

const halves = ({ x, y, width, height }: Box): [Box, Box] => [{ x, y, width: width / 2, height }, { x: x + width / 2, y, width: width / 2, height }];

/** The sheets on their way from one to two or back, `t` from 0 to 1. They swing a little too far and come to rest. */
export function flow(from: Box[], to: Box[], t: number): { sheets: Box[]; pull: number } {
  if (t >= 1 || from.length === to.length || !from[0] || !to[0]) return { sheets: to, pull: 0 };
  const start = from.length === 1 ? halves(from[0]) : from;
  const end = to.length === 1 ? halves(to[0]) : to;
  const back = 1 - t;
  const eased = 1 - back * back * back * (1 - 1.2 * t);
  const mix = (a: number, b: number) => a + (b - a) * eased;
  return {
    sheets: start.map((a, i) => {
      const b = end[i]!;
      return { x: mix(a.x, b.x), y: mix(a.y, b.y), width: mix(a.width, b.width), height: mix(a.height, b.height) };
    }),
    pull: 20 * (from.length === 1 ? back : Math.min(1, t * 3)),
  };
}
