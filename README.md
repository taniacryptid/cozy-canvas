# Pixel Hearth

Pixel Hearth is a small, cozy web studio for making pixel art from your own reference pictures. You can pick a detail level from 8-bit (8×8) up to 64-bit (64×64), or any custom size up to 128×128. Upload a photo or drawing as your reference, then draw with guidance on lines, colour, shading and animation.

## Features

- **Detail levels:** 8×8, 16×16, 32×32 and 64×64 presets, each with a suggested colour budget, plus custom sizes.
- **Reference tools:** show your picture beside the canvas, trace over it at adjustable opacity, click it to sample colours, pull a starter palette out of it (median cut), or do a rough block-in to start from.
- **Drawing tools:** pencil, eraser (or right-click), fill, line, rectangle (hold Shift to fill it), ellipse and eyedropper. Pixel-perfect strokes, mirror drawing, a grid with 8-pixel guides, zoom, undo and redo.
- **Palette helpers:** hue-shifted ramp generator, colour editing, and a way to remove unused colours.
- **Checks:** colour count against the level's budget, stray-pixel highlighting, and live 1× and 2× previews.
- **Animation:** frames, onion skin, FPS control, reordering, horizontal flip, and a playing preview.
- **Export:** PNG, sprite sheet or animated GIF, scaled by whole numbers.
- **Guide:** short tips written in our own words. They credit and link to [Derek Yu's Pixel Art Tutorial](https://www.derekyu.com/makegames/pixelart.html) and [Pedro Medeiros (saint11)'s tutorials](https://saint11.art/).
- **Private studio:** work autosaves to a private studio tied to your browser. A studio key lets you open the same studio on another device.

## Tech

- React 19 + Vite (single-page app, plain CSS)
- Netlify Server (Hono) for the `/api/*` endpoints
- Netlify Database (Postgres) with Drizzle ORM for artworks
- Netlify Blobs for uploaded reference pictures
- `gifenc` for GIF export

## Running locally

Netlify Server needs Node.js 24 or newer.

```bash
npm install
npx netlify dev --port 8889
```

Then open http://localhost:8889. `netlify dev` runs the Vite frontend, the server, and local emulation of Netlify Database and Blobs together.

After changing `db/schema.ts`, generate a migration:

```bash
npx drizzle-kit generate --name <describe_change>
```

Netlify applies migrations automatically on deploy.
