(function (root) {
  const C = root.Color || require('./color.js');

  const CHROMA_MAX = 0.25;

  // Solve for the HSV value / HSL lightness whose mean luminance across hues matches Y.
  function solveMeanY(fn, s, targetY) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      let sum = 0;
      for (let h = 0; h < 360; h += 15) sum += C.luminance(fn(h, s, mid));
      if (sum / 24 < targetY) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  function lstar(L) { return Math.max(0, Math.min(100, 116 * L - 16)); }

  const polar = (L, a, b, cMax) => {
    const h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    return [h, Math.hypot(a, b) / cMax, L];
  };

  // Each space: build(L, C) -> (h) => linear sRGB, plus coords(lin) -> [hueDeg, radius 0-1, height 0-1].
  const SPACES = [
    {
      id: 'oklch', name: 'okLCH', year: '2020',
      flat: 'Mostly', clips: 'Yes',
      param: (L, Ch) => 'L ' + L.toFixed(2) + '  C ' + Ch.toFixed(3),
      build: (L, Ch) => (h) => C.oklch(h, L, Ch),
      coords: (lin) => { const o = C.linToOklab(lin); return polar(o[0], o[1], o[2], 0.33); },
      text: 'Perceptual and modern. Lightness and hue stay put, and equal steps look roughly equal. The catch: sRGB cannot show high chroma in every hue, so the strip clips first in blue and cyan.',
    },
    {
      id: 'cielab', name: 'CIELAB LCh', year: '1976',
      flat: 'Mostly', clips: 'Yes',
      param: (L, Ch) => 'L* ' + lstar(L).toFixed(0) + '  C* ' + (Ch * 350).toFixed(0),
      build: (L, Ch) => (h) => C.cielch(h, lstar(L), Ch * 350),
      coords: (lin) => { const o = C.linToLab(lin); return polar(o[0] / 100, o[1], o[2], 135); },
      text: 'The classic perceptual space. L* tracks luminance well, so monochrome stays flat until colors clip. Hue bends, though: saturated blues drift toward purple, and the gamut is lopsided.',
    },
    {
      id: 'cieluv', name: 'CIELUV LCh', year: '1976',
      flat: 'Mostly', clips: 'Yes',
      param: (L, Ch) => 'L* ' + lstar(L).toFixed(0) + '  C* ' + (Ch * 455).toFixed(0),
      build: (L, Ch) => (h) => C.cieluvlch(h, lstar(L), Ch * 455),
      coords: (lin) => { const o = C.linToLuv(lin); return polar(o[0] / 100, o[1], o[2], 180); },
      text: 'Same L* as CIELAB, built for mixing lights, so straight lines blend cleanly. Hue spacing is uneven: the reds and greens get wide bands and the cyans get squeezed.',
    },
    {
      id: 'hsluv', name: 'HSLuv', year: '2015',
      flat: 'Yes', clips: 'No',
      param: (L, Ch) => 'L ' + lstar(L).toFixed(0) + '  S ' + Math.min(100, Ch / CHROMA_MAX * 100).toFixed(0),
      build: (L, Ch) => { const S = Math.min(100, Ch / CHROMA_MAX * 100); const l = lstar(L); return (h) => C.hsluv(h, S, l); },
      coords: (lin) => { const o = C.linToHsluv(lin); return [o[0], o[1] / 100, o[2] / 100]; },
      text: 'CIELUV stretched to fill sRGB. Monochrome is always one flat gray and nothing ever clips. The cost: S 100 means a different real chroma in every hue, so vivid strips look uneven.',
    },
    {
      id: 'okhsl', name: 'okHSL', year: '2021',
      flat: 'Mostly', clips: 'No',
      param: (L, Ch) => 'l ' + C.toe(L).toFixed(2) + '  s ' + Math.min(1, Ch / CHROMA_MAX).toFixed(2),
      build: (L, Ch) => { const s = Math.min(1, Ch / CHROMA_MAX); const l = C.toe(L); return (h) => C.okhsl(h, s, l); },
      coords: (lin) => { const o = C.linToOkhsl(lin); return [o[0], o[1], o[2]]; },
      text: 'OKLab reshaped to fill sRGB, the okLCH answer to HSLuv. Lightness is close to flat, nothing clips, and hue is OKLab hue. Saturation is relative to each hue edge, like HSLuv.',
    },
    {
      id: 'hsl', name: 'HSL', year: '1978',
      flat: 'No', clips: 'No',
      param: (L, Ch, st) => 'L ' + st.hslL.toFixed(2) + '  S ' + Math.min(1, Ch * 4).toFixed(2),
      build: (L, Ch, st) => { const s = Math.min(1, Ch * 4); return (h) => C.hsl(h, s, st.hslL); },
      coords: (lin) => { const o = C.linToHsl(lin); return [o[0], o[1], o[2]]; },
      text: 'A double cone over the RGB cube. L 0.5 holds both pure yellow and pure blue, which differ hugely in brightness, so the monochrome strip turns into stripes.',
    },
    {
      id: 'hsv', name: 'HSV', year: '1978',
      flat: 'No', clips: 'No',
      param: (L, Ch, st) => 'V ' + st.hsvV.toFixed(2) + '  S ' + Math.min(1, Ch * 4).toFixed(2),
      build: (L, Ch, st) => { const s = Math.min(1, Ch * 4); return (h) => C.hsv(h, s, st.hsvV); },
      coords: (lin) => { const o = C.linToHsv(lin); return [o[0], o[1], o[2]]; },
      text: 'The color picker standard: the RGB cube tipped onto its corner. Cheap to compute and easy to grasp, but V is not brightness at all. Blue and yellow at the same V look nothing alike.',
    },
  ];

  // Derived state shared by spaces that need a solved parameter.
  function derive(L, Ch) {
    const targetY = Math.pow(L, 3);
    const s = Math.min(1, Ch * 4);
    return { hsvV: solveMeanY(C.hsv, s, targetY), hslL: solveMeanY(C.hsl, s, targetY) };
  }

  const api = { SPACES, CHROMA_MAX, derive };
  root.Spaces = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
