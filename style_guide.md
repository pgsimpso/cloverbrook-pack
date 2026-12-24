# Cloverbrook Pack — Visual Style Guide & Asset Contract

## Aesthetic Target
- **Mood:** Sunlit storybook cozy village blending *Fields of Mistria*'s pastel warmth & charming 90s-RPG silhouettes with *Octopath Traveler*'s HD-2D miniature diorama depth (tilt-shift DOF, warm lantern bloom, soft shadows, crisp pixel textures).
- **Lighting Direction:** Upper-left warm golden key light; cool twilight indigo/plum shadows; warm amber emissive cottage windows and lanterns.
- **Outlines:** Colored dark espresso/chestnut outlines (`#3d2822` / `#4e3529`)—never pure `#000000`.
- **Transparency:** Strict 1-bit binary alpha (`alphaTest = 0.5`, `transparent = false`) on all world sprites; `NearestFilter` and `generateMipmaps = false` everywhere.

## Engine-Agnostic Godot 4 Portability Contract
- `public/assets/sprites/<id>.png` — 1× native crisp pixel art sprite (transparent PNG, bottom-center foot pivot).
- `public/assets/sprites/<id>_n.png` — Matching OpenGL tangent-space normal map (`+Y` up, neutral `128,128,255`, linear color space).
- `public/assets/tiles/<id>.png` & `<id>_n.png` — Seamless 64×64 1× pixel tiles mapped at `16 px = 1 world unit`.
- `public/assets/portraits/<id>.png` — 64×64 dialogue bust portraits.
- `public/assets/data/*.json` — Engine-agnostic definitions for dogs, villagers, recipes, relics, and world zones.

## Master Cozy Palette (Warm Storybook 32)
- Grass & Foliage: `#4f7d47`, `#6ea055`, `#97c46a`, `#c5dd87`, `#325338`
- Autumn & Warm Wood: `#7c4b31`, `#a76841`, `#d68c4c`, `#f0b96b`, `#523023`
- Cozy Cream & Stone: `#fff7e6`, `#f2dfc4`, `#d8bfa0`, `#a6927c`, `#7c6d63`
- Terracotta & Rose: `#b84a3e`, `#dc6d58`, `#f2a28b`, `#f6d0c0`
- Creek Water & Sky: `#3c6e85`, `#5e9cb0`, `#93c8d4`, `#cdeaf0`, `#2a3c59`
- Twilight & Shadows: `#2c2238`, `#463554`, `#6d577c`, `#f7c96e` (lantern amber)
