"""
Hand-crafted 24x24 pixel-art animated butterfly sprites (4 cozy pastoral species x 4 flap frames)
with crisp dark-espresso outlines, patterned upper forewings & rounded lower hindwings,
slender body & delicate antennae, plus tangent-space normal maps for 2.5D lighting.

Species:
  - bfly_monarch : Sunset Monarch (rich orange, espresso margins, cream-white dots)
  - bfly_morpho  : Sky Blue Morpho (luminous sky blue, aqua inner shine, cocoa rim)
  - bfly_yellow  : Meadow Swallowtail (sunny buttercup gold, warm amber accents)
  - bfly_pink    : Blossom Rose (soft sakura pink, creamy inner glow, plum-brown rim)

Frames (3/4 oblique view facing right, mirrored automatically when flying left):
  0 = Wings spread wide (classic iconic butterfly silhouette)
  1 = Wings angled mid-upstroke
  2 = Wings folded high above body (side-profile clap apex)
  3 = Wings sweeping mid-downstroke
"""
from __future__ import annotations

import os
from pathlib import Path
import numpy as np
from PIL import Image

PROJECT_DIR = Path(__file__).resolve().parent.parent
SPRITES_DIR = PROJECT_DIR / "public" / "assets" / "sprites"
SCRATCH_DIR = Path(os.environ.get("CLOVERBROOK_SCRATCH_DIR", PROJECT_DIR / ".scratch"))
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

# 24x24 crisp hand-authored pixel grids for 3/4 oblique flying butterfly (facing RIGHT!)
# Legend:
#   '.' = transparent
#   'O' = crisp dark espresso outline / body / antennae
#   'D' = deep shaded wing border / far-wing tone
#   'M' = main vibrant wing color
#   'L' = sunlit inner wing highlight
#   'S' = delicate cream/white marginal dot or pattern sparkle
#   'B' = warm dark body highlight

FRAMES_ASCII: list[list[str]] = [
    # Frame 0: 3/4 wide-open wings (classic Stardew oblique view facing right, full near wing + angled far wing + tiny antennae!)
    [
        "........................",
        "........................",
        "........................",
        ".............O.O........",
        ".....OOOO...O.O.........",
        "...OODMMDO..OO..OOOO....",
        "..ODSMLLMMO.OBOODMMDO...",
        "..ODMLLLLMMOOBOOMLLMSDO.",
        "..ODMMLLMMMOOBOOMLLMMDO.",
        "...ODMMMMMMOOBOOMMMMDO..",
        "....OODMMMOOBOOMMMDOO...",
        "....ODMMMLOOBOOMMMDO....",
        "...ODSMMMOOBO.ODMMO.....",
        "...OODMMMOOBO..OOO......",
        "....OODDD.OO............",
        "......OOO...............",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
    ],
    # Frame 1: Mid-upstroke (both wings angled gracefully upward, compact cute antennae!)
    [
        "........................",
        "........................",
        "......OOOO...OOO........",
        "....OODMMO..ODMD0.......".replace("0", "O"),
        "....ODSMLLO.ODLLDO......",
        "....ODMLLMMOODMLMDO.....",
        ".....ODMMMMOODMMMDO.....",
        "......ODMMMOODMMOO.O.O..",
        ".......OODMOODDMO.O.O...",
        ".......OODMMOBOOOO......",
        "......ODMMMLOBBOO.......",
        "......ODSMM.OBOO........",
        ".......OODD.OO..........",
        "........OO..............",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
    ],
    # Frame 2: Wings folded high together at apex (graceful rounded forewing + lower hindwing lobe!)
    [
        "........................",
        ".......OOOO.............",
        "......ODMMDO............",
        ".....ODSMLLMO...........",
        ".....ODMLLLLMO..........",
        ".....ODMMLLMMO..........",
        "......ODMMMMMO..........",
        ".....OODMMLLMO...O.O....",
        "....ODSMMMMMMO..O.O.....",
        ".....OODMMMMMO.OO.......",
        ".......OODMMOOBOO.......",
        "........OOOBBBOO........",
        ".........OOOOO..........",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
    ],
    # Frame 3: Mid-downstroke (wings sweeping cleanly downward & forward to lift the body!)
    [
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "..............O.O.......",
        ".............O.O........",
        "....OOOO....OOO.........",
        "..OODMMDO..OBBBOO.......",
        ".ODSMLLMMOOBOODMMDO.....",
        ".ODMLLLLMMOBOOMLLMSDO...",
        "..ODMMLLMMOBOOMLLMMDO...",
        "...ODMMMMMOBOOMMMMDO....",
        "....OODMMOOBOOODMMO.....",
        "....ODMMMOOBO..OOO......",
        "....ODSMM.OO............",
        ".....OODD...............",
        "......OO................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
    ],
]

# Re-center vertical content smoothly on the 24x24 grid so bob stays natural & centered!
def center_ascii(grid: list[str], target_cy: int = 12) -> list[str]:
    rows = [i for i, r in enumerate(grid) if any(ch != "." for ch in r)]
    if not rows:
        return grid
    cy = (rows[0] + rows[-1]) // 2
    shift = target_cy - cy
    out = ["." * 24 for _ in range(24)]
    for y, row in enumerate(grid):
        ny = y + shift
        if 0 <= ny < 24:
            out[ny] = row
    return out


SPECIES_PALETTES: dict[str, dict[str, tuple[int, int, int, int]]] = {
    "bfly_monarch": {
        "O": (54, 30, 22, 255),
        "B": (96, 62, 46, 255),
        "D": (196, 86, 28, 255),
        "M": (244, 142, 42, 255),
        "L": (255, 204, 88, 255),
        "S": (255, 248, 228, 255),
    },
    "bfly_morpho": {
        "O": (44, 32, 54, 255),
        "B": (82, 74, 108, 255),
        "D": (56, 134, 212, 255),
        "M": (106, 196, 248, 255),
        "L": (182, 236, 255, 255),
        "S": (244, 252, 255, 255),
    },
    "bfly_yellow": {
        "O": (68, 44, 26, 255),
        "B": (118, 84, 52, 255),
        "D": (222, 168, 48, 255),
        "M": (252, 222, 92, 255),
        "L": (255, 244, 166, 255),
        "S": (255, 252, 232, 255),
    },
    "bfly_pink": {
        "O": (76, 38, 48, 255),
        "B": (124, 72, 82, 255),
        "D": (222, 114, 146, 255),
        "M": (248, 164, 188, 255),
        "L": (255, 214, 226, 255),
        "S": (255, 248, 240, 255),
    },
}


def bake_normal_map(rgba_img: Image.Image, strength: float = 1.1) -> Image.Image:
    arr = np.array(rgba_img.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3] / 255.0
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]) / 255.0
    height = lum * alpha
    pad = np.pad(height, 1, mode="edge")
    gx = ((pad[:-2, 2:] + 2 * pad[1:-1, 2:] + pad[2:, 2:]) - (pad[:-2, :-2] + 2 * pad[1:-1, :-2] + pad[2:, :-2])) * strength
    gy = ((pad[2:, :-2] + 2 * pad[2:, 1:-1] + pad[2:, 2:]) - (pad[:-2, :-2] + 2 * pad[:-2, 1:-1] + pad[:-2, 2:])) * strength
    nx, ny, nz = -gx, gy, np.ones_like(gx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    out = np.zeros((*alpha.shape, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx / norm * 0.5 + 0.5) * 255, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny / norm * 0.5 + 0.5) * 255, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz / norm * 0.5 + 0.5) * 255, 0, 255).astype(np.uint8)
    out[:, :, 3] = 255
    return Image.fromarray(out, mode="RGBA")


def main() -> None:
    centered_frames = [
        center_ascii(FRAMES_ASCII[0], 12),
        center_ascii(FRAMES_ASCII[1], 11),
        center_ascii(FRAMES_ASCII[2], 10),
        center_ascii(FRAMES_ASCII[3], 13),
    ]

    zoom = 6
    audit = Image.new("RGBA", (24 * zoom * 4, 24 * zoom * len(SPECIES_PALETTES)), (76, 132, 66, 255))

    for row, (species, pal) in enumerate(SPECIES_PALETTES.items()):
        for f_idx, grid in enumerate(centered_frames):
            arr = np.zeros((24, 24, 4), dtype=np.uint8)
            for y, line in enumerate(grid):
                for x, ch in enumerate(line[:24]):
                    if ch in pal:
                        arr[y, x] = pal[ch]
            img = Image.fromarray(arr, mode="RGBA")
            img.save(SPRITES_DIR / f"{species}_{f_idx}.png")
            bake_normal_map(img).save(SPRITES_DIR / f"{species}_{f_idx}_n.png")
            audit.alpha_composite(img.resize((24 * zoom, 24 * zoom), Image.Resampling.NEAREST), (f_idx * 24 * zoom, row * 24 * zoom))
        print(f"[OK] {species}: 4 animated pixel frames + normal maps")

    out_audit = SCRATCH_DIR / "audit_pixel_butterflies.png"
    audit.save(out_audit)
    print("Saved audit sheet ->", out_audit)


if __name__ == "__main__":
    main()
