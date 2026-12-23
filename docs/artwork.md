# Puck Around artwork

Everything here is generated. You need ImageMagick, and Playwright's headless Chromium or Chrome.

```sh
npm run dev        # in one terminal
npm run artwork    # in another (add a URL if the dev server isn't on port 5173: node scripts/artwork.mjs URL)
npm run startup    # launch images, which need Pillow
```

- **The logo** (`public/assets/ui/logo.webp`) comes from `brand/logo.html`. The o in Around is the puck, and the tagline is a sewn-on label. Its cream edge keeps it readable on every table.
- **Icons** (`public/assets/ui/`) come from `brand/icon.svg`, the same puck on the centre circle. They are square and full-bleed, because iOS and Android cut their own corners.
- **The social card** (`public/assets/img/og-image.jpg`) is the logo over the Ice table, at the same moment every time. The script puts the puck and both mallets where they can be seen beside the logo. If the logo or the speeds change, look at the card again.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.
- **The fabrics** (`public/assets/textures/`) are Bobble Up's, copied. Its `scripts/textures.py` makes them. Each has a pale colour map, which the game tints, and a normal map (`_n`).

The page background, `#splash`, the launch images, the manifest and `theme-color` all use `#18202f`, and the logo is the same size in each. If you change one, change them all.
