// 背景の波を描くシェーダー。
// 元の背景画像（public/images/background.svg）の構図と配色を、そのまま動く形に置き換えている。
// 上がライム、中央が濃紺、下が青。境目に細い帯が何本か流れる。
// WebGL1 でも動くよう GLSL ES 1.00 で書いている。

export const vertexSource = `
attribute vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const fragmentSource = `
precision highp float;

uniform vec2 uRes;     // 描画先の大きさ（ピクセル）
uniform float uTime;   // 経過秒
uniform vec2 uMouse;   // ポインター位置。左上が (0, 0)、右下が (1, 1)
uniform float uScroll; // スクロール量。画面 1 枚ぶんで 1
uniform float uIntro;  // 登場の進み具合。0 から 1

const vec3 NAVY_DEEP = vec3(0.031, 0.059, 0.165);
const vec3 NAVY = vec3(0.039, 0.078, 0.235);
const vec3 LIME = vec3(0.706, 0.937, 0.012);       // #B4EF03
const vec3 LIME_LIGHT = vec3(0.847, 1.000, 0.384); // #D8FF62
const vec3 BLUE = vec3(0.227, 0.267, 0.984);       // #3A44FB
const vec3 BLUE_LIGHT = vec3(0.294, 0.329, 1.000); // #4B54FF

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// ゆっくりうねる曲線。周期の違う波を 3 つ重ねて、繰り返しに見えないようにする。
float wave(float x, float t, float seed) {
  return sin(x * 1.7 + t * 0.35 + seed) * 0.55
       + sin(x * 3.1 - t * 0.22 + seed * 1.7) * 0.30
       + sin(x * 5.3 + t * 0.50 + seed * 2.3) * 0.15;
}

// 中心 c 、半分の太さ w の帯にどれだけ入っているか。
float ribbon(float y, float c, float w, float aa) {
  return (1.0 - smoothstep(w - aa, w + aa, abs(y - c))) * smoothstep(0.0, aa * 2.0, w);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  uv.y = 1.0 - uv.y;
  float aspect = uRes.x / uRes.y;
  float aa = 1.5 / uRes.y;
  float t = uTime;
  float x = uv.x;
  vec2 m = uMouse - 0.5;
  // 縦長の画面（スマホ）では 0 、横長の画面では 1 。
  float wide = smoothstep(0.55, 1.5, aspect);
  float outro = 1.0 - uIntro;

  // 濃紺の下地。中央をわずかに明るくして奥行きを出す。
  vec3 col = mix(NAVY_DEEP, NAVY, smoothstep(0.0, 1.0, uv.y));
  vec2 gp = vec2((uv.x - 0.5) * aspect, uv.y - 0.45);
  col += vec3(0.04, 0.07, 0.28) * exp(-dot(gp, gp) * 2.2) * 0.25;

  // ポインターの近くをほんのり照らす。
  vec2 mp = vec2((uv.x - uMouse.x) * aspect, uv.y - uMouse.y);
  col += vec3(0.08, 0.12, 0.42) * exp(-dot(mp, mp) * 7.0) * 0.30;

  // 奥にある半透明の波。元画像の、うっすら見える大きなうねりにあたる。
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float e = 0.34 + fi * 0.19
            + (0.07 - fi * 0.012) * wave(x * (0.9 + fi * 0.35) + m.x * 0.15, t * (0.55 + fi * 0.2), 11.0 + fi * 4.0)
            - uScroll * (0.05 + fi * 0.04);
    float below = smoothstep(-aa, aa * 6.0, uv.y - e);
    col += BLUE * (0.016 + fi * 0.006) * below;
    // 波の縁に細い光を置く。
    col += BLUE_LIGHT * 0.035 * exp(-abs(uv.y - e) * 160.0);
  }

  // 漂う光の粒。
  vec2 g = vec2(uv.x * aspect + t * 0.004, uv.y + t * 0.010 + uScroll * 0.25) * 9.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  vec2 o = (vec2(hash(id + 1.3), hash(id + 7.7)) - 0.5) * 0.7;
  float dust = (1.0 - smoothstep(0.0, 0.012 + 0.03 * h, length(f - o)))
             * step(0.62, h) * (0.5 + 0.5 * sin(t * 1.4 + h * 40.0));
  col += vec3(0.55, 0.70, 1.0) * dust * 0.28;

  // 上のライム。左が深く、右へ行くほど浅い。スクロールすると上へ逃げる。
  float slope = mix(0.18, 0.02, smoothstep(0.0, 0.62, x));
  slope = mix(slope * 0.55 + 0.03, slope, wide);
  float e1 = slope
           + 0.028 * wave(x * 1.3 + m.x * 0.25, t, 0.0)
           + m.y * 0.012
           - uScroll * 0.38
           - outro * 0.42;
  float d1 = uv.y - e1;

  // ライムの縁から濃紺へにじむ光。
  col += LIME * exp(-max(d1, 0.0) * 34.0) * 0.14;

  // ライムの面。光の筋がゆっくり横切る。
  float sheen1 = pow(0.5 + 0.5 * sin(x * 4.0 - t * 0.55 + uv.y * 7.0), 3.0);
  vec3 limeCol = mix(LIME, LIME_LIGHT, sheen1 * 0.45);
  float limeMask = 1.0 - smoothstep(-aa, aa, d1);
  col = mix(col, limeCol, limeMask);

  // ライムの中を走る濃紺の帯。
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float c = e1 - 0.030 - fi * 0.034 + 0.016 * wave(x * 2.1 + fi * 1.7, t * 1.2, 3.0 + fi * 2.0);
    float w = (0.010 - fi * 0.005) * max(0.0, sin(x * 2.6 + t * 0.25 + fi * 2.2));
    col = mix(col, NAVY_DEEP, ribbon(uv.y, c, w, aa) * limeMask * 0.92);
  }

  // 濃紺の上を走るライムの帯。
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float c = e1 + 0.024 + fi * 0.022 + 0.012 * wave(x * 1.9 + fi * 1.3, t * 1.1, 6.0 + fi * 2.0);
    float w = (0.009 - fi * 0.003) * max(0.0, sin(x * 2.3 - t * 0.2 + 1.0 + fi * 1.9));
    float streak = pow(0.5 + 0.5 * sin(x * 6.0 - t * 1.1 + fi), 8.0);
    float r = ribbon(uv.y, c, w, aa) * (1.0 - limeMask);
    col = mix(col, mix(limeCol, LIME_LIGHT, streak), r);
    col += LIME * exp(-abs(uv.y - c) * 90.0) * 0.05 * step(0.0005, w) * (1.0 - limeMask);
  }

  // 下の青。右へ行くほど少し高い。スクロールするとせり上がる。
  float e2 = 0.875 - 0.075 * smoothstep(0.45, 1.0, x)
           + 0.026 * wave(x * 1.5 - m.x * 0.2, t * 0.8, 5.0)
           + m.y * 0.010
           - uScroll * 0.16
           + outro * 0.30;
  float d2 = e2 - uv.y;

  // 青の縁から濃紺へにじむ光。
  col += BLUE_LIGHT * exp(-max(d2, 0.0) * 16.0) * 0.12;

  float sheen2 = pow(0.5 + 0.5 * sin(x * 3.4 + t * 0.45 - uv.y * 6.0), 3.0);
  vec3 blueCol = mix(BLUE, BLUE_LIGHT, sheen2 * 0.6);
  float blueMask = 1.0 - smoothstep(-aa, aa, d2);
  col = mix(col, blueCol, blueMask);

  // 青の中を走る濃紺の帯。
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float c = e2 + 0.028 + fi * 0.036 + 0.014 * wave(x * 2.0 + fi * 2.1, t * 1.1, 8.0 + fi * 2.0);
    float w = (0.008 - fi * 0.004) * max(0.0, sin(x * 2.4 - t * 0.22 + 2.0 + fi * 2.4));
    col = mix(col, NAVY * 1.3, ribbon(uv.y, c, w, aa) * blueMask * 0.75);
  }

  // 濃紺の上を走る青の帯。
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float c = e2 - 0.026 - fi * 0.028 + 0.018 * wave(x * 1.8 + fi * 1.1, t * 1.0, 9.0 + fi * 2.0);
    float w = (0.009 - fi * 0.003) * max(0.0, sin(x * 2.1 + t * 0.18 + 3.0 + fi * 1.7));
    float streak = pow(0.5 + 0.5 * sin(x * 5.0 + t * 0.9 + fi), 8.0);
    float r = ribbon(uv.y, c, w, aa) * (1.0 - blueMask);
    col = mix(col, mix(blueCol, vec3(0.50, 0.55, 1.0), streak), r);
  }

  // 色の段差（バンディング）を消すための、目に見えない程度のざらつき。
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) * (1.5 / 255.0);

  gl_FragColor = vec4(col, 1.0);
}
`;
