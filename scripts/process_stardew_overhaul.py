"""
Slices & bakes the neo-16-bit Stardew-inspired Cloverbrook Pack overhaul assets:
  - 4 3/4 oblique pixel-art village buildings (bldg_sanctuary, bldg_bakery, bldg_bookshop, bldg_toby_cart)
    + auto-extracted warm golden window emissive masks (*_e.png) so cottages glow warmly at dusk/night!
  - 9 trees & village props (tree_sakura, tree_apple_blossom, tree_winter_pine, prop_brick_oven,
    prop_notice_board, prop_wishing_well, prop_flower_box, prop_wildflower_patch, prop_doghouse)
  - 4 garden accents (prop_picket_fence, prop_sunflowers, prop_harvest_pumpkins, prop_rose_arch)
  - 4 lush seamless ground tiles (grass_meadow, dirt_trail, cobble_lane, snow_meadow) + normal maps!
  - 16 expressive villager dialogue portraits (4 expressions x 4 villagers: neutral, happy, blush, excited)
  - 16 crisp Stardew UI/season/binder/ingredient/treat icons (public/assets/ui/sd_*.png)
"""
from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image

from process_assets import (
    BRAIN_DIR,
    OUT_PORTRAITS,
    OUT_SPRITES,
    OUT_TILES,
    OUT_UI,
    bake_normal_map,
    find_grid_cuts,
    remove_magenta_bg,
    snap_and_pivot_sprite,
)


def newest(pattern: str) -> Path:
    matches = sorted(BRAIN_DIR.glob(pattern), key=lambda p: p.stat().st_mtime)
    if not matches:
        raise FileNotFoundError(f"No asset matching {pattern} in {BRAIN_DIR}")
    return matches[-1]


def make_tile_seamless(img: Image.Image, target: int = 128) -> Image.Image:
    """Resize quadrant cleanly to 1x pixel tile grid and cross-blend 10% borders for seamless tiling."""
    tile = img.convert("RGB").resize((target, target), Image.Resampling.BOX)
    arr = np.array(tile, dtype=np.float32)
    # Mirror-free soft edge crossfade (only 6px seam zone) to eliminate any residual seam lines
    pad = 8
    rolled_x = np.roll(arr, target // 2, axis=1)
    out = arr.copy()
    for i in range(pad):
        t = (i + 1) / (pad + 1)
        w = 0.5 * (1.0 - t)
        out[:, i] = arr[:, i] * (1.0 - w) + arr[:, target - 1 - i] * w
        out[:, target - 1 - i] = arr[:, target - 1 - i] * (1.0 - w) + arr[:, i] * w
    arr2 = out.copy()
    for i in range(pad):
        t = (i + 1) / (pad + 1)
        w = 0.5 * (1.0 - t)
        arr2[i, :] = out[i, :] * (1.0 - w) + out[target - 1 - i, :] * w
        arr2[target - 1 - i, :] = out[target - 1 - i, :] * (1.0 - w) + out[i, :] * w
    _ = rolled_x
    return Image.fromarray(np.clip(arr2, 0, 255).astype(np.uint8), mode="RGB")


def extract_warm_window_emissive(rgba_img: Image.Image, name: str) -> Image.Image:
    """
    Create a crisp emissive glow mask targeting ONLY glowing golden window panes & hearth fire
    inside pixel-art cottages/ovens so windows glow warmly at twilight/night while plaster walls stay natural!
    """
    arr = np.array(rgba_img.convert("RGBA"), dtype=np.int16)
    h, w, _ = arr.shape
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    yy, xx = np.mgrid[0:h, 0:w]
    nx = xx / max(1, w - 1)
    ny = yy / max(1, h - 1)

    if name == "prop_brick_oven":
        # Arched fire opening in center of oven
        roi = (nx > 0.34) & (nx < 0.66) & (ny > 0.50) & (ny < 0.74)
        is_glow = roi & (a > 128) & (r > 205) & (g > 110) & (b < 140)
    elif name == "bldg_sanctuary":
        # Upper gable window + left & right lower paned windows
        w1 = (nx > 0.42) & (nx < 0.58) & (ny > 0.40) & (ny < 0.52)
        w2 = (nx > 0.21) & (nx < 0.35) & (ny > 0.65) & (ny < 0.79)
        w3 = (nx > 0.65) & (nx < 0.79) & (ny > 0.65) & (ny < 0.79)
        roi = w1 | w2 | w3
        is_glow = roi & (a > 128) & (r > 190) & (g > 165) & (b < 160)
    elif name == "bldg_bakery":
        # Upper attic window + door glass + left & right pastry showcase windows
        w1 = (nx > 0.44) & (nx < 0.56) & (ny > 0.39) & (ny < 0.51)
        w2 = (nx > 0.44) & (nx < 0.56) & (ny > 0.70) & (ny < 0.82)
        w3 = (nx > 0.14) & (nx < 0.34) & (ny > 0.67) & (ny < 0.87)
        w4 = (nx > 0.66) & (nx < 0.86) & (ny > 0.67) & (ny < 0.87)
        roi = w1 | w2 | w3 | w4
        is_glow = roi & (a > 128) & (r > 195) & (g > 145) & (b < 155)
    elif name == "bldg_bookshop":
        # Upper arched window + hanging lantern + left & right arched book bay windows
        w1 = (nx > 0.44) & (nx < 0.56) & (ny > 0.54) & (ny < 0.66)
        w2 = (nx > 0.58) & (nx < 0.66) & (ny > 0.68) & (ny < 0.79)
        w3 = (nx > 0.18) & (nx < 0.35) & (ny > 0.72) & (ny < 0.90)
        w4 = (nx > 0.66) & (nx < 0.83) & (ny > 0.72) & (ny < 0.90)
        roi = w1 | w2 | w3 | w4
        is_glow = roi & (a > 128) & (r > 180) & (g > 125) & (b < 145)
    else:
        is_glow = (a > 128) & (r > 230) & (g > 185) & (b < 120)

    out = np.zeros((h, w, 3), dtype=np.uint8)
    out[is_glow, 0] = np.clip(r[is_glow], 215, 255)
    out[is_glow, 1] = np.clip(g[is_glow], 165, 235)
    out[is_glow, 2] = np.clip(b[is_glow] * 0.65, 40, 105)
    return Image.fromarray(out, mode="RGB")


def process_ground_tiles() -> None:
    src = Image.open(newest("stardew_ground_tiles_2x2_*.jpg")).convert("RGB")
    w, h = src.size
    hw, hh = w // 2, h // 2
    # Trim 4px off quadrant boundaries to guarantee zero cross-quadrant JPEG bleed
    m = 6
    quads = {
        "grass_meadow": src.crop((m, m, hw - m, hh - m)),
        "dirt_trail": src.crop((hw + m, m, w - m, hh - m)),
        "cobble_lane": src.crop((m, hh + m, hw - m, h - m)),
        "snow_meadow": src.crop((hw + m, hh + m, w - m, h - m)),
    }
    for name, qimg in quads.items():
        tile = make_tile_seamless(qimg, target=128)
        tile.save(OUT_TILES / f"{name}.png")
        norm = bake_normal_map(tile.convert("RGBA"), strength=0.85, bevel_weight=0.0)
        norm.save(OUT_TILES / f"{name}_n.png")
        print(f"  [tile] {name}.png + _n.png (128x128)")


def process_grid_sprites(
    pattern: str,
    rows: int,
    cols: int,
    names: list[str],
    target_w: int,
    target_h: int,
    out_dir: Path,
    make_normals: bool = True,
    make_emissive: set[str] | None = None,
    despill_foliage_set: set[str] | None = None,
    pad_bottom: int = 2,
) -> None:
    src = Image.open(newest(pattern)).convert("RGBA")
    cleaned = remove_magenta_bg(src)
    alpha_mask = (np.array(cleaned)[:, :, 3] > 127).astype(np.uint8)
    y_cuts = find_grid_cuts(alpha_mask, rows, axis=0)
    x_cuts = find_grid_cuts(alpha_mask, cols, axis=1)

    idx = 0
    for r in range(rows):
        for c in range(cols):
            name = names[idx]
            idx += 1
            cell_raw = src.crop((x_cuts[c], y_cuts[r], x_cuts[c + 1], y_cuts[r + 1]))
            fol = bool(despill_foliage_set and name in despill_foliage_set)
            cell_clean = remove_magenta_bg(cell_raw, despill_foliage=fol)
            snapped = snap_and_pivot_sprite(cell_clean, target_w, target_h, pad_bottom=pad_bottom)
            snapped.save(out_dir / f"{name}.png")
            if make_normals:
                norm = bake_normal_map(snapped, strength=1.05, bevel_weight=0.45)
                norm.save(out_dir / f"{name}_n.png")
            if make_emissive and name in make_emissive:
                em = extract_warm_window_emissive(snapped, name)
                em.save(out_dir / f"{name}_e.png")
            print(f"  [{out_dir.name}] {name}.png ({target_w}x{target_h})")


def process_expression_portraits(pattern: str, row_chars: tuple[str, str]) -> None:
    src = Image.open(newest(pattern)).convert("RGB")
    w, h = src.size
    rh = h // 2
    cw = w // 4
    moods = ["neutral", "happy", "blush", "excited"]

    for r_idx, char_id in enumerate(row_chars):
        y0 = r_idx * rh
        y1 = (r_idx + 1) * rh if r_idx == 0 else h
        for c_idx, mood in enumerate(moods):
            x0 = c_idx * cw
            x1 = (c_idx + 1) * cw if c_idx < 3 else w
            cell = src.crop((x0, y0, x1, y1))
            # Center-crop cleanly to a square bust framing (keeping full character + generous warm cream margin)
            tw, th = cell.size
            side = min(tw, th)
            cx = (tw - side) // 2
            cy = (th - side) // 2
            sq = cell.crop((cx, cy, cx + side, cy + side)).resize((128, 128), Image.Resampling.BOX)
            out_name = f"portrait_{char_id}_{mood}.png"
            sq.save(OUT_PORTRAITS / out_name)
            if mood == "neutral":
                # Also upgrade base portrait_{char_id}.png so everywhere gets crisp neo-16-bit style!
                sq.save(OUT_PORTRAITS / f"portrait_{char_id}.png")
            print(f"  [portrait] {out_name} (128x128)")


def main() -> None:
    print("== Processing Stardew Overhaul Ground Tiles ==")
    process_ground_tiles()

    print("== Processing Stardew 3/4 Oblique Village Buildings ==")
    process_grid_sprites(
        "stardew_cottages_2x2_*.jpg",
        rows=2,
        cols=2,
        names=["bldg_sanctuary", "bldg_bakery", "bldg_bookshop", "bldg_toby_cart"],
        target_w=192,
        target_h=192,
        out_dir=OUT_SPRITES,
        make_normals=True,
        make_emissive={"bldg_sanctuary", "bldg_bakery", "bldg_bookshop"},
        pad_bottom=2,
    )

    print("== Processing Stardew Trees & Village Props (3x3) ==")
    process_grid_sprites(
        "stardew_cozy_props_3x3_*.jpg",
        rows=3,
        cols=3,
        names=[
            "tree_sakura",
            "tree_apple_blossom",
            "tree_winter_pine",
            "prop_brick_oven",
            "prop_notice_board",
            "prop_wishing_well",
            "prop_flower_box",
            "prop_wildflower_patch",
            "prop_doghouse",
        ],
        target_w=128,
        target_h=128,
        out_dir=OUT_SPRITES,
        make_normals=True,
        make_emissive={"prop_brick_oven"},
        despill_foliage_set={"tree_apple_blossom", "tree_winter_pine"},
        pad_bottom=2,
    )

    if list(BRAIN_DIR.glob("stardew_garden_accents_2x2_*.jpg")):
        print("== Processing Stardew Garden Accents (2x2) ==")
        process_grid_sprites(
            "stardew_garden_accents_2x2_*.jpg",
            rows=2,
            cols=2,
            names=["prop_picket_fence", "prop_sunflowers", "prop_harvest_pumpkins", "prop_rose_arch"],
            target_w=112,
            target_h=112,
            out_dir=OUT_SPRITES,
            make_normals=True,
            despill_foliage_set={"prop_sunflowers"},
            pad_bottom=2,
        )

    print("== Processing Expressive Shifting Villager Portraits (4x4) ==")
    process_expression_portraits("stardew_portraits_maren_jun_2x4_*.jpg", ("maren", "jun"))
    process_expression_portraits("stardew_portraits_sal_toby_2x4_*.jpg", ("sal", "toby"))

    print("== Processing 16 Stardew UI, Season, Binder & Item Icons (4x4) ==")
    process_grid_sprites(
        "stardew_ui_binder_icons_4x4_*.jpg",
        rows=4,
        cols=4,
        names=[
            "sd_season_spring",
            "sd_season_summer",
            "sd_season_fall",
            "sd_season_winter",
            "sd_tab_pack",
            "sd_tab_kitchen",
            "sd_tab_social",
            "sd_tab_collections",
            "sd_ing_oats",
            "sd_ing_apple",
            "sd_ing_honey",
            "sd_ing_minnows",
            "sd_treat_oat",
            "sd_treat_apple",
            "sd_treat_pumpkin",
            "sd_treat_pretzel",
        ],
        target_w=48,
        target_h=48,
        out_dir=OUT_UI,
        make_normals=False,
        pad_bottom=4,
    )
    print("ALL STARDEW OVERHAUL ASSETS PROCESSED SUCCESSFULLY!")


if __name__ == "__main__":
    main()
