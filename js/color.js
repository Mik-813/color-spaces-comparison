// Color math for every space in the comparison. No dependencies.
// All "to linear" functions return linear sRGB [r, g, b], unclipped.
(function (root) {
  "use strict";

  const TAU = Math.PI * 2;
  const EPS = 216 / 24389;
  const KAPPA = 24389 / 27;

  // D65 matrices, same values HSLuv uses so CIELUV and HSLuv agree exactly.
  const M_XYZ_RGB = [
    [3.240969941904521, -1.537383177570093, -0.498610760293],
    [-0.96924363628087, 1.87596750150772, 0.041555057407175],
    [0.055630079696993, -0.20397695888897, 1.056971514242878],
  ];
  const M_RGB_XYZ = [
    [0.41239079926595, 0.35758433938387, 0.18048078840183],
    [0.21263900587151, 0.71516867876775, 0.072192315360733],
    [0.019330818715591, 0.11919477979462, 0.95053215224966],
  ];
  const WHITE = [0.95045592705167, 1.0, 1.089057750759878];
  const REF_U = 0.19783000664283;
  const REF_V = 0.46831999493879;

  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const mul = (m, v) => [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
  const luminance = (lin) => 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const inGamut = (lin, tol = 1e-4) =>
    lin[0] >= -tol && lin[0] <= 1 + tol && lin[1] >= -tol && lin[1] <= 1 + tol && lin[2] >= -tol && lin[2] <= 1 + tol;
  const clipLin = (lin) => [clamp01(lin[0]), clamp01(lin[1]), clamp01(lin[2])];

  // ---------- OKLab ----------
  function oklabToLin(L, a, b) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }
  function linToOklab(c) {
    const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
    const m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
    const s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  const oklch = (h, L, C) => oklabToLin(L, C * Math.cos(h * TAU / 360), C * Math.sin(h * TAU / 360));

  // ---------- CIE L* helpers ----------
  const yToL = (Y) => (Y <= EPS ? Y * KAPPA : 116 * Math.cbrt(Y) - 16);
  const lToY = (L) => (L <= 8 ? L / KAPPA : Math.pow((L + 16) / 116, 3));

  // ---------- CIELAB ----------
  function labToLin(L, a, b) {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
    const inv = (f) => (f * f * f > EPS ? f * f * f : (116 * f - 16) / KAPPA);
    return mul(M_XYZ_RGB, [inv(fx) * WHITE[0], lToY(L), inv(fz) * WHITE[2]]);
  }
  function linToLab(c) {
    const xyz = mul(M_RGB_XYZ, c);
    const f = (t) => (t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116);
    const fx = f(xyz[0] / WHITE[0]), fy = f(xyz[1]), fz = f(xyz[2] / WHITE[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  const cielch = (h, L, C) => labToLin(L, C * Math.cos(h * TAU / 360), C * Math.sin(h * TAU / 360));

  // ---------- CIELUV ----------
  function luvToLin(L, u, v) {
    if (L <= 1e-8) return [0, 0, 0];
    const Y = lToY(L);
    const up = u / (13 * L) + REF_U, vp = v / (13 * L) + REF_V;
    const X = Y * 9 * up / (4 * vp);
    const Z = Y * (12 - 3 * up - 20 * vp) / (4 * vp);
    return mul(M_XYZ_RGB, [X, Y, Z]);
  }
  function linToLuv(c) {
    const [X, Y, Z] = mul(M_RGB_XYZ, c);
    const d = X + 15 * Y + 3 * Z;
    const L = yToL(Y);
    if (L <= 1e-8 || d === 0) return [0, 0, 0];
    return [L, 13 * L * (4 * X / d - REF_U), 13 * L * (9 * Y / d - REF_V)];
  }
  const cieluvlch = (h, L, C) => luvToLin(L, C * Math.cos(h * TAU / 360), C * Math.sin(h * TAU / 360));

  // ---------- HSLuv ----------
  function hsluvBounds(L) {
    const sub1 = Math.pow(L + 16, 3) / 1560896;
    const sub2 = sub1 > EPS ? sub1 : L / KAPPA;
    const out = [];
    for (const [m1, m2, m3] of M_XYZ_RGB) {
      for (let t = 0; t < 2; t++) {
        const top1 = (284517 * m1 - 94839 * m3) * sub2;
        const top2 = (838422 * m3 + 769860 * m2 + 731718 * m1) * L * sub2 - 769860 * t * L;
        const bottom = (632260 * m3 - 126452 * m2) * sub2 + 126452 * t;
        out.push([top1 / bottom, top2 / bottom]);
      }
    }
    return out;
  }
  function hsluvMaxChroma(L, h) {
    const hr = h * TAU / 360;
    let min = Infinity;
    for (const [slope, icept] of hsluvBounds(L)) {
      const len = icept / (Math.sin(hr) - slope * Math.cos(hr));
      if (len >= 0 && len < min) min = len;
    }
    return min;
  }
  function hsluv(h, S, L) {
    if (L > 99.9999999) return [1, 1, 1];
    if (L < 1e-8) return [0, 0, 0];
    return cieluvlch(h, L, hsluvMaxChroma(L, h) / 100 * S);
  }
  function linToHsluv(c) {
    const [L, u, v] = linToLuv(c);
    const C = Math.hypot(u, v);
    let h = Math.atan2(v, u) * 360 / TAU;
    if (h < 0) h += 360;
    if (L > 99.9999999 || L < 1e-8) return [h, 0, L];
    return [h, Math.min(100, C / hsluvMaxChroma(L, h) * 100), L];
  }

  // ---------- HSV / HSL (gamma-encoded, like every color picker) ----------
  function hsvGamma(h, s, v) {
    const f = (n) => {
      const k = (n + h / 60) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)];
  }
  function hslGamma(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return [f(0), f(8), f(4)];
  }
  const gammaToLin = (g) => [toLinear(g[0]), toLinear(g[1]), toLinear(g[2])];
  const hsv = (h, s, v) => gammaToLin(hsvGamma(h, s, v));
  const hsl = (h, s, l) => gammaToLin(hslGamma(h, s, l));
  function gammaHue(r, g, b, max, d) {
    if (d === 0) return 0;
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    return h < 0 ? h + 360 : h;
  }
  function linToHsv(c) {
    const [r, g, b] = c.map(toGamma);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    return [gammaHue(r, g, b, max, d), max === 0 ? 0 : d / max, max];
  }
  function linToHsl(c) {
    const [r, g, b] = c.map(toGamma);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return [gammaHue(r, g, b, max, d), Math.min(1, s), l];
  }

  // ---------- okHSL (Bjorn Ottosson, 2021) ----------
  const K1 = 0.206, K2 = 0.03, K3 = (1 + K1) / (1 + K2);
  const toe = (x) => 0.5 * (K3 * x - K1 + Math.sqrt((K3 * x - K1) ** 2 + 4 * K2 * K3 * x));
  const toeInv = (x) => (x * x + K1 * x) / (K3 * (x + K2));

  function maxSaturation(a, b) {
    let k0, k1, k2, k3, k4, wl, wm, ws;
    if (-1.88170328 * a - 0.80936493 * b > 1) {
      [k0, k1, k2, k3, k4] = [1.19086277, 1.76576728, 0.59662641, 0.75515197, 0.56771245];
      [wl, wm, ws] = [4.0767416621, -3.3077115913, 0.2309699292];
    } else if (1.81444104 * a - 1.19445276 * b > 1) {
      [k0, k1, k2, k3, k4] = [0.73956515, -0.45954404, 0.08285427, 0.1254107, 0.14503204];
      [wl, wm, ws] = [-1.2684380046, 2.6097574011, -0.3413193965];
    } else {
      [k0, k1, k2, k3, k4] = [1.35733652, -0.00915799, -1.1513021, -0.50559606, 0.00692167];
      [wl, wm, ws] = [-0.0041960863, -0.7034186147, 1.707614701];
    }
    let S = k0 + k1 * a + k2 * b + k3 * a * a + k4 * a * b;
    const kl = 0.3963377774 * a + 0.2158037573 * b;
    const km = -0.1055613458 * a - 0.0638541728 * b;
    const ks = -0.0894841775 * a - 1.291485548 * b;
    const l_ = 1 + S * kl, m_ = 1 + S * km, s_ = 1 + S * ks;
    const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
    const ldS = 3 * kl * l_ * l_, mdS = 3 * km * m_ * m_, sdS = 3 * ks * s_ * s_;
    const ldS2 = 6 * kl * kl * l_, mdS2 = 6 * km * km * m_, sdS2 = 6 * ks * ks * s_;
    const f = wl * l + wm * m + ws * s;
    const f1 = wl * ldS + wm * mdS + ws * sdS;
    const f2 = wl * ldS2 + wm * mdS2 + ws * sdS2;
    return S - f * f1 / (f1 * f1 - 0.5 * f * f2);
  }
  function findCusp(a, b) {
    const S = maxSaturation(a, b);
    const rgb = oklabToLin(1, S * a, S * b);
    const L = Math.cbrt(1 / Math.max(rgb[0], rgb[1], rgb[2]));
    return [L, L * S];
  }
  function gamutIntersection(a, b, L1, C1, L0, cusp) {
    const [cL, cC] = cusp;
    let t;
    if ((L1 - L0) * cC - (cL - L0) * C1 <= 0) {
      t = cC * L0 / (C1 * cL + cC * (L0 - L1));
    } else {
      t = cC * (L0 - 1) / (C1 * (cL - 1) + cC * (L0 - L1));
      const dL = L1 - L0, dC = C1;
      const kl = 0.3963377774 * a + 0.2158037573 * b;
      const km = -0.1055613458 * a - 0.0638541728 * b;
      const ks = -0.0894841775 * a - 1.291485548 * b;
      const ldt = dL + dC * kl, mdt = dL + dC * km, sdt = dL + dC * ks;
      const L = L0 * (1 - t) + t * L1, C = t * C1;
      const l_ = L + C * kl, m_ = L + C * km, s_ = L + C * ks;
      const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
      const l1 = 3 * ldt * l_ * l_, m1 = 3 * mdt * m_ * m_, s1 = 3 * sdt * s_ * s_;
      const l2 = 6 * ldt * ldt * l_, m2 = 6 * mdt * mdt * m_, s2 = 6 * sdt * sdt * s_;
      const step = (w0, w1, w2) => {
        const f = w0 * l + w1 * m + w2 * s - 1;
        const f1 = w0 * l1 + w1 * m1 + w2 * s1;
        const f2 = w0 * l2 + w1 * m2 + w2 * s2;
        const u = f1 / (f1 * f1 - 0.5 * f * f2);
        return u >= 0 ? -f * u : Infinity;
      };
      t += Math.min(
        step(4.0767416621, -3.3077115913, 0.2309699292),
        step(-1.2684380046, 2.6097574011, -0.3413193965),
        step(-0.0041960863, -0.7034186147, 1.707614701)
      );
    }
    return t;
  }
  function okhslCs(L, a, b) {
    const cusp = findCusp(a, b);
    const Cmax = gamutIntersection(a, b, L, 1, L, cusp);
    const Smax = cusp[1] / cusp[0], Tmax = cusp[1] / (1 - cusp[0]);
    const k = Cmax / Math.min(L * Smax, (1 - L) * Tmax);
    const Smid = 0.11516993 + 1 / (7.4477897 + 4.1590124 * b + a * (-2.19557347 + 1.75198401 * b +
      a * (-2.13704948 - 10.02301043 * b + a * (-4.24894561 + 5.38770819 * b + 4.69891013 * a))));
    const Tmid = 0.11239642 + 1 / (1.6132032 - 0.68124379 * b + a * (0.40370612 + 0.90148123 * b +
      a * (-0.27087943 + 0.6122399 * b + a * (0.00299215 - 0.45399568 * b - 0.14661872 * a))));
    const Ca = L * Smid, Cb = (1 - L) * Tmid;
    const Cmid = 0.9 * k * Math.sqrt(Math.sqrt(1 / (1 / Ca ** 4 + 1 / Cb ** 4)));
    const C0a = L * 0.4, C0b = (1 - L) * 0.8;
    const C0 = Math.sqrt(1 / (1 / (C0a * C0a) + 1 / (C0b * C0b)));
    return [C0, Cmid, Cmax];
  }
  function okhsl(h, s, l) {
    if (l >= 1) return [1, 1, 1];
    if (l <= 0) return [0, 0, 0];
    const a = Math.cos(h * TAU / 360), b = Math.sin(h * TAU / 360);
    const L = toeInv(l);
    const [C0, Cmid, Cmax] = okhslCs(L, a, b);
    let C;
    if (s < 0.8) {
      const t = 1.25 * s, k1 = 0.8 * C0, k2 = 1 - k1 / Cmid;
      C = t * k1 / (1 - k2 * t);
    } else {
      const t = (s - 0.8) / 0.2;
      const k1 = 0.2 * Cmid * Cmid * 1.5625 / C0, k2 = 1 - k1 / (Cmax - Cmid);
      C = Cmid + t * k1 / (1 - k2 * t);
    }
    return oklabToLin(L, C * a, C * b);
  }
  function linToOkhsl(c) {
    const [L, A, B] = linToOklab(c);
    const C = Math.hypot(A, B);
    let h = Math.atan2(B, A) * 360 / TAU;
    if (h < 0) h += 360;
    const l = toe(L);
    if (C < 1e-7 || L <= 1e-6 || L >= 0.99999) return [h, 0, l];
    const [C0, Cmid, Cmax] = okhslCs(L, A / C, B / C);
    let s;
    if (C < Cmid) {
      const k1 = 0.8 * C0, k2 = 1 - k1 / Cmid;
      s = 0.8 * (C / (k1 + k2 * C));
    } else {
      const k1 = 0.2 * Cmid * Cmid * 1.5625 / C0, k2 = 1 - k1 / (Cmax - Cmid);
      const t = (C - Cmid) / (k1 + k2 * (C - Cmid));
      s = 0.8 + 0.2 * t;
    }
    return [h, Math.min(1, Math.max(0, s)), l];
  }

  root.Color = {
    TAU, clamp01, toGamma, toLinear, luminance, inGamut, clipLin, yToL, lToY,
    oklabToLin, linToOklab, oklch, labToLin, linToLab, cielch, luvToLin, linToLuv, cieluvlch,
    hsluv, linToHsluv, hsluvMaxChroma, hsv, hsl, hsvGamma, hslGamma, linToHsv, linToHsl,
    toe, toeInv, findCusp, okhsl, linToOkhsl,
  };
  if (typeof module !== "undefined") module.exports = root.Color;
})(typeof window !== "undefined" ? window : globalThis);
