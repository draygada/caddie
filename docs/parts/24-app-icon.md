# Part 24: app icon and logo

Branch `part/24-app-icon`. Scope: `app/public/icons/`, `app/public/manifest.webmanifest`, `app/index.html`, `app/src/lib/pwa.test.ts`, `app/src/components/Home.tsx`, `app/src/components/Home.test.ts`. Depends on parts 14 and 21.

## Purpose

The app has a placeholder icon and no logo. This part replaces the icon with the Caddie mark and shows the same mark on the home page. The mark was first a silver C ring on a green square; since December 2026 it is the owner's logo: a golf ball drawn as a cardinal red arc and black dimples around a block S with a tree, on white.

## What ships

All files are cut from one source image supplied by the repository owner.

- `app/public/icons/logo-source.webp`: the source image, as supplied.
- `app/public/icons/icon-192.png`, `icon-512.png`: full-bleed squares on the logo's white, because iOS and Android apply their own corner mask. The manifest keeps exactly these two.
- `app/public/icons/apple-touch-icon.png`: 180 by 180, full-bleed, no transparency (iOS paints transparent pixels black).
- `app/public/icons/favicon.png`: 64 by 64, rounded corners, transparent outside them.
- `app/public/icons/logo.png`: 256 by 256, rounded and transparent like the favicon, for the home page.

## Slices

1. **Icons and favicon.** Replace the two manifest icons, add the apple touch icon and the favicon, and link both from `index.html`. Test: each PNG has the stated pixel size (read from its header), and every icon path in `index.html` and the manifest exists.
2. **Logo on the home page.** `Home.tsx` shows `logo.png` above the title, with empty alt text because the title beside it already names the app. Test: the exported logo path points at a file that exists.

## Done when

The browser tab shows the mark, Add to Home Screen on an iPhone shows it with no white or black corners, and the home page shows it above the title at 375 px wide.

## Pitfalls

- The icon PNGs are precached by the service worker, so an installed copy may show the old icon until it is removed from the home screen and added again.
- The favicon and the home page logo sit on a white rounded tile, so the black dimples stay visible in dark mode.
