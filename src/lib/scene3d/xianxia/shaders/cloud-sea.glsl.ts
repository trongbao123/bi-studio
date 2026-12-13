export const CLOUD_SEA_VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Một lớp biển mây phong cảnh: mặt phẳng nằm ngang, mật độ là nhiễu fbm cong vênh trôi chậm theo `uTime`.
 * Mép khối sáng ở phía mặt trời (so mật độ tại điểm với mật độ lùi về phía mặt trời `uSun`), thân mây chuyển từ `uBottom` lên `uTop` theo mật độ,
 * xa dần hoà vào màu sương chân trời `uHaze`. `uStrength` là độ đục tổng của lớp (mật độ hạt hạ thì mỏng đi).
 */
export const CLOUD_SEA_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uStrength;
uniform float uBrightness;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uRim;
uniform vec3 uHaze;
uniform vec2 uSun;
uniform vec2 uFade;
uniform float uScale;
uniform float uRelief;
varying vec3 vWorld;

float cloudHash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7)) + uSeed) * 43758.5453);
}

float cloudNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 eased = local * local * (3.0 - 2.0 * local);
  float bottom = mix(cloudHash(cell), cloudHash(cell + vec2(1.0, 0.0)), eased.x);
  float top = mix(cloudHash(cell + vec2(0.0, 1.0)), cloudHash(cell + vec2(1.0, 1.0)), eased.x);
  return mix(bottom, top, eased.y);
}

float cloudFbm(vec2 point, int octaves) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    if (octave >= octaves) break;
    sum += amplitude * cloudNoise(point);
    point = mat2(1.6, 1.2, -1.2, 1.6) * point;
    amplitude *= 0.5;
  }
  return sum / 0.96875;
}

void main() {
  vec2 point = vWorld.xz * uScale + vec2(uTime * 0.012, -uTime * 0.007);
  vec2 warp = vec2(cloudFbm(point * 0.6 + 3.1, 3), cloudFbm(point * 0.6 + 8.7, 3)) - 0.5;
  point += warp * 0.9;
  float height = cloudFbm(point, 5);
  float body = smoothstep(0.4, 0.72, height);
  float toward = cloudFbm(point + uSun * 0.08, 3);
  float lit = clamp((height - toward) * uRelief + 0.4, 0.0, 1.0);
  float crest = smoothstep(0.52, 0.9, height);
  vec3 color = mix(uBottom, uTop, clamp(height * 1.35 - 0.15, 0.0, 1.0));
  color += uRim * lit * body * (0.3 + 0.7 * crest);
  color *= uBrightness;
  float reach = distance(vWorld, cameraPosition);
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, reach);
  color = mix(uHaze, color, max(fade, 0.0));
  float alpha = body * uStrength * mix(0.55, 1.0, max(fade, 0.0));
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
