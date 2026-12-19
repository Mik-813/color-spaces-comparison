# Color spaces comparison

Live: https://mik-813.github.io/color-spaces-comparison/

A small browser tool that draws a full hue sweep for each of these spaces at a matched lightness and chroma:

- okLCH
- CIELAB LCh
- CIELUV LCh
- HSLuv
- okHSL
- HSL
- HSV

Switch to monochrome to see which spaces really keep lightness constant across hues.

## Features

- Global Lightness and Chroma sliders (in okLCH units), translated into each space.
- Monochrome mode shows the relative luminance as gray.
- Gray spread per strip is the range of L* across the monochrome strip. 0 means one solid gray.
- White ticks under a strip mark hues outside sRGB that had to be clipped.
- 3D gamut viewer shows the sRGB gamut in each space's own coordinates, or with height set to perceived lightness (OKLab L). Drag to rotate.

## Run

No build and no dependencies. Open `index.html`, or serve the folder:

```sh
python3 -m http.server 8000
```

## Files

- `js/color.js` - color math (sRGB, OKLab, CIELAB, CIELUV, HSLuv, okHSL, HSL, HSV)
- `js/spaces.js` - space definitions and descriptions
- `js/app.js` - strips, metrics and the 3D viewer
