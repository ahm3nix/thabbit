/**
 * The page curl's shader, kept apart from `PageCurl` so a test can compile it
 * without React Native: the first build used a `shader` parameter, which SkSL
 * refuses, and nothing short of compiling it showed that — the reader crashed
 * on open (2026-10-28). `pageCurlShader.test.ts` compiles it with CanvasKit.
 */

/**
 * s runs from the spine outwards along the turning leaf, in page widths, and
 * the leaf's paper lies between g and 1+g (g is half the gutter). Paper with
 * u < c lies flat; past the line c it wraps a cylinder of radius r and comes
 * back over the top, showing its back. In one page the spine is the page's
 * right edge, the leaf leaves the screen, and its back is plain paper.
 * `spineW` is the width of the line down a spread's gutter, 0 for none.
 */
export const SKSL = `
uniform shader curR;
uniform shader curL;
uniform shader nxtR;
uniform shader nxtL;
uniform float2 origin;
uniform float2 leaf;
uniform float g;
uniform float c;
uniform float r;
uniform float dir;
uniform float tilt;
uniform float single;
uniform float3 ground;
uniform float3 paper;
uniform float3 spineRgb;
uniform float spineW;

const float PI = 3.14159265;

// SkSL takes no \`shader\` as a function parameter, so each sample is written
// out as \`X.eval(uv(col, row))\` and only the arithmetic is shared.
float2 uv(float col, float row) {
  return float2(col * leaf.x, row * leaf.y);
}

half4 main(float2 xy) {
  float2 l = xy - origin;
  float row = l.y / leaf.y;
  if (row < 0.0 || row > 1.0) return half4(half3(ground), 1.0);
  float aspect = leaf.y / leaf.x;
  float s;
  if (single > 0.5) s = 1.0 - l.x / leaf.x;
  else {
    float spine = leaf.x * (1.0 + g);
    s = dir > 0.0 ? (spine - l.x) / leaf.x : (l.x - spine) / leaf.x;
  }
  float2 d = normalize(float2(1.0, tilt));
  float2 P = float2(s, (row - 0.5) * aspect);
  float x = dot(P, d);

  half3 col = half3(ground);
  if (single > 0.5) {
    if (s >= 0.0 && s <= 1.0) col = nxtL.eval(uv(1.0 - s, row)).rgb;
  } else if (s >= g && s <= 1.0 + g) {
    col = dir > 0.0 ? nxtL.eval(uv(1.0 - (s - g), row)).rgb : nxtR.eval(uv(s - g, row)).rgb;
  } else if (s <= -g && s >= -1.0 - g) {
    col = dir > 0.0 ? curR.eval(uv(-s - g, row)).rgb : curL.eval(uv(1.0 - (-s - g), row)).rgb;
  } else if (abs(s) * leaf.x <= spineW * 0.5) {
    col = half3(spineRgb);
  }
  float sh = x > c + r ? clamp(1.0 - (x - c - r) / 0.12, 0.0, 1.0) * 0.38 * min(1.0, r * 14.0) : 0.0;
  col *= half(1.0 - sh);

  float u = -1.0; float light = 1.0;
  if (x <= c) { u = x; }
  else if (r > 0.0 && x <= c + r) { float th = asin((x - c) / r); u = c + r * th; light = 1.0 - 0.35 * (th / (PI * 0.5)); }
  float2 Q = P + d * (u - x);
  bool frontIn = u >= g && Q.x >= g && Q.x <= 1.0 + g && abs(Q.y) <= 0.5 * aspect;

  float ub = -1.0; float bl = 1.0;
  if (r > 0.0 && x > c && x <= c + r) { float th = asin((x - c) / r); ub = c + r * (PI - th); bl = 0.78 + 0.22 * (th / (PI * 0.5)); }
  else if (x <= c) { ub = c + PI * r + (c - x); bl = 0.93; }
  float2 B = P + d * (ub - x);
  bool backIn = ub >= g && B.x >= g && B.x <= 1.0 + g && abs(B.y) <= 0.5 * aspect;

  if (backIn) {
    float bc = B.x - g; float br = B.y / aspect + 0.5;
    half3 b;
    if (single > 0.5) b = mix(half3(paper), curL.eval(uv(bc, br)).rgb, 0.12);
    else b = dir > 0.0 ? nxtR.eval(uv(bc, br)).rgb : nxtL.eval(uv(1.0 - bc, br)).rgb;
    col = b * half(bl);
  } else if (frontIn) {
    float fc = Q.x - g; float fr = Q.y / aspect + 0.5;
    half3 f = (dir > 0.0 || single > 0.5) ? curL.eval(uv(1.0 - fc, fr)).rgb : curR.eval(uv(fc, fr)).rgb;
    col = f * half(light);
  }
  return half4(col, 1.0);
}`;
