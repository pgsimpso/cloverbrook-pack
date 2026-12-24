"""
Deterministic pixel-art asset processor for Cloverbrook Pack.
Slices Nano Banana source sheets, strips #FF00FF chroma-key + JPEG halo fringes,
snaps to crisp 1x pixel grids with 1-bit binary alpha & bottom-center foot pivots,
bakes OpenGL tangent-space normal maps (*_n.png), and creates an emissive window mask.
"""
from __future__ import annotations

import json
import os
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

PROJECT_DIR = Path(__file__).resolve().parent.parent
BRAIN_DIR = Path(os.environ.get("CLOVERBROOK_ART_DIR", PROJECT_DIR / "art_sources"))
OUT_SPRITES = PROJECT_DIR / "public" / "assets" / "sprites"
OUT_TILES = PROJECT_DIR / "public" / "assets" / "tiles"
OUT_PORTRAITS = PROJECT_DIR / "public" / "assets" / "portraits"
OUT_UI = PROJECT_DIR / "public" / "assets" / "ui"

for d in (OUT_SPRITES, OUT_TILES, OUT_PORTRAITS, OUT_UI):
    d.mkdir(parents=True, exist_ok=True)


def is_magenta(r: np.ndarray, g: np.ndarray, b: np.ndarray, strict: bool = False) -> np.ndarray:
    """Detect hot-magenta chroma key including JPEG compression fringes."""
    if strict:
        return (r > 165) & (b > 165) & (g < 120) & ((r - g) > 65) & ((b - g) > 65)
    # Looser fringe detector used only adjacent to background
    return (r > 130) & (b > 125) & (g < 135) & ((r - g) > 32) & ((b - g) > 28)


def remove_magenta_bg(img: Image.Image, despill_foliage: bool = False, despill_gold: bool = False) -> Image.Image:
    """Flood-fill magenta background from edges + defringe 2px outer halo."""
    rgba = np.array(img.convert("RGBA"), dtype=np.int16)
    h, w, _ = rgba.shape
    r, g, b = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2]

    bg_candidate = is_magenta(r, g, b, strict=True)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    # Seed from image border
    for x in range(w):
        for y in (0, h - 1):
            if bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_candidate[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # Also catch interior enclosed background holes (e.g. between arms/torso or dog legs!)
    # Pure/JPEG-compressed hot magenta always has high R & B and low G (distinct from warm pink tongues/lotuses)
    pure_key = (r > 165) & (b > 165) & (g < 95) & ((r - g) > 75) & ((b - g) > 75)
    bg_mask = visited | pure_key

    # Dilate 3 passes into adjacent magenta-tinted JPEG compression halo
    loose_key = is_magenta(r, g, b, strict=False)
    for _ in range(3):
        padded = np.pad(bg_mask, 1, mode="constant", constant_values=True)
        adj = (
            padded[:-2, 1:-1]
            | padded[2:, 1:-1]
            | padded[1:-1, :-2]
            | padded[1:-1, 2:]
        )
        bg_mask = bg_mask | (adj & loose_key)

    # Despill any remaining 1px purple tint on silhouette edge
    padded = np.pad(bg_mask, 1, mode="constant", constant_values=True)
    edge = (~bg_mask) & (
        padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]
    )
    pink_edge = edge & (r > g + 20) & (b > g + 20)
    if despill_foliage:
        # Neutralize ALL magenta-tinted fringe pixels on foliage (where both R & B exceed G)
        any_pink = (~bg_mask) & (r > g + 12) & (b > g + 12)
        rgba[any_pink, 0] = np.clip(rgba[any_pink, 1] * 0.78, 56, 128)
        rgba[any_pink, 1] = np.clip(rgba[any_pink, 1] * 1.08, 92, 174)
        rgba[any_pink, 2] = np.clip(rgba[any_pink, 1] * 0.48, 40, 82)
    elif despill_gold:
        # Keep glowing golden/cream sparkles radiant without dark espresso outline fringes!
        any_pink = (~bg_mask) & (r > g + 10) & (b > 90) & ((r - g) > 12)
        rgba[any_pink, 0] = 255
        rgba[any_pink, 1] = np.clip(rgba[any_pink, 1] + 45, 195, 245)
        rgba[any_pink, 2] = np.clip(rgba[any_pink, 2] * 0.55, 85, 150)
    else:
        # Neutralize magenta spill on outline pixels toward warm espresso brown
        rgba[pink_edge, 0] = np.clip(rgba[pink_edge, 0] * 0.45, 45, 95)
        rgba[pink_edge, 1] = np.clip(rgba[pink_edge, 1] * 0.55, 32, 70)
        rgba[pink_edge, 2] = np.clip(rgba[pink_edge, 2] * 0.35, 28, 60)

    rgba[bg_mask, 3] = 0
    rgba[~bg_mask, 3] = 255
    return Image.fromarray(rgba.astype(np.uint8), mode="RGBA")


def snap_and_pivot_sprite(
    rgba_img: Image.Image, target_w: int, target_h: int, pad_bottom: int = 2
) -> Image.Image:
    """
    Crop to tight alpha bbox, downsample cleanly to native 1x pixel art grid,
    enforce strict 1-bit binary alpha, and anchor bottom-center (foot pivot).
    """
    arr = np.array(rgba_img)
    ys, xs = np.where(arr[:, :, 3] > 127)
    if len(xs) == 0:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = rgba_img.crop((x0, y0, x1, y1))

    # Preserve aspect ratio within (target_w - 4, target_h - pad_bottom - 2)
    max_w = target_w - 4
    max_h = target_h - pad_bottom - 2
    cw, ch = cropped.size
    scale = min(max_w / cw, max_h / ch)
    nw = max(8, int(round(cw * scale)))
    nh = max(8, int(round(ch * scale)))

    # Premultiplied-alpha style clean downscale: resize RGB & Alpha separately, then threshold alpha
    rgb_only = cropped.convert("RGB")
    alpha_only = cropped.getchannel("A")

    # Fill transparent RGB pixels with nearest solid outline color before downscaling
    # so zero black/magenta bleeding occurs at pixel edges
    c_arr = np.array(cropped, dtype=np.uint8)
    mask = c_arr[:, :, 3] > 127
    filled = c_arr[:, :, :3].copy()
    # Simple 4-pass morphological color dilation into transparent area
    for _ in range(4):
        inv = ~mask
        if not np.any(inv):
            break
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            shifted_m = np.roll(mask, (dy, dx), axis=(0, 1))
            take = inv & shifted_m
            if np.any(take):
                shifted_c = np.roll(filled, (dy, dx), axis=(0, 1))
                filled[take] = shifted_c[take]
                mask[take] = True
                inv = ~mask

    rgb_clean = Image.fromarray(filled, mode="RGB").resize((nw, nh), Image.Resampling.BOX)
    alpha_small = alpha_only.resize((nw, nh), Image.Resampling.BOX)

    # Strict 1-bit binary alpha threshold (anti-blur for true pixel art)
    a_arr = (np.array(alpha_small) >= 120).astype(np.uint8) * 255
    rgb_arr = np.array(rgb_clean, dtype=np.uint8)
    out_small = np.dstack([rgb_arr, a_arr])
    out_small[a_arr == 0] = 0

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    paste_x = (target_w - nw) // 2
    paste_y = target_h - pad_bottom - nh
    canvas.paste(Image.fromarray(out_small, mode="RGBA"), (paste_x, paste_y))
    return canvas


def snap_with_fixed_scale(
    rgba_img: Image.Image, target_w: int, target_h: int, scale: float, pad_bottom: int = 2
) -> Image.Image:
    """
    Downsample sprite using a SHARED uniform scale factor across an entire character's
    animation set so head/body height NEVER pumps or drifts between walk/idle/sit/dir frames!
    """
    arr = np.array(rgba_img)
    ys, xs = np.where(arr[:, :, 3] > 127)
    if len(xs) == 0:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = rgba_img.crop((x0, y0, x1, y1))
    cw, ch = cropped.size

    # Clamp only if an extreme limb would exceed target bounds
    eff_scale = min(scale, (target_w - 4) / cw, (target_h - pad_bottom - 2) / ch)
    nw = max(8, int(round(cw * eff_scale)))
    nh = max(8, int(round(ch * eff_scale)))

    c_arr = np.array(cropped, dtype=np.uint8)
    mask = c_arr[:, :, 3] > 127
    filled = c_arr[:, :, :3].copy()
    for _ in range(4):
        inv = ~mask
        if not np.any(inv):
            break
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            shifted_m = np.roll(mask, (dy, dx), axis=(0, 1))
            take = inv & shifted_m
            if np.any(take):
                shifted_c = np.roll(filled, (dy, dx), axis=(0, 1))
                filled[take] = shifted_c[take]
                mask[take] = True
                inv = ~mask

    alpha_only = cropped.getchannel("A")
    rgb_clean = Image.fromarray(filled, mode="RGB").resize((nw, nh), Image.Resampling.BOX)
    alpha_small = alpha_only.resize((nw, nh), Image.Resampling.BOX)

    a_arr = (np.array(alpha_small) >= 120).astype(np.uint8) * 255
    rgb_arr = np.array(rgb_clean, dtype=np.uint8)
    out_small = np.dstack([rgb_arr, a_arr])
    out_small[a_arr == 0] = 0

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    paste_x = (target_w - nw) // 2
    paste_y = target_h - pad_bottom - nh
    canvas.paste(Image.fromarray(out_small, mode="RGBA"), (paste_x, paste_y))
    return canvas


def find_grid_cuts(alpha_mask: np.ndarray, count: int, axis: int) -> list[int]:
    """
    Find optimal pure-background gutter cuts near expected uniform grid splits
    so overhanging tails, ears, or boots NEVER get clipped by rigid integer division!
    """
    length = alpha_mask.shape[axis]
    # Project ink along the orthogonal axis: ink[i] = number of foreground pixels at slice i
    ink = alpha_mask.sum(axis=1 - axis)
    cuts = [0]
    for k in range(1, count):
        expected = int(round((k * length) / count))
        search_r = max(8, int(length / (count * 6)))
        lo = max(cuts[-1] + 10, expected - search_r)
        hi = min(length - 10, expected + search_r)
        window = ink[lo:hi]
        min_val = int(window.min())
        # Pick the midpoint of all minimum-ink (pure background) positions closest to expected
        zeros = np.where(window == min_val)[0] + lo
        if len(zeros) > 0:
            best = int(zeros[len(zeros) // 2])
        else:
            best = expected
        cuts.append(best)
    cuts.append(length)
    return cuts


def slice_locked_animation_sheets(
    sheet_jobs: list[tuple[Path, int, int, list[str]]],
    target_w: int,
    target_h: int,
    n_strength: float = 1.3,
    bevel: float = 0.5,
) -> list[tuple[str, Image.Image, Image.Image]]:
    """
    Slice one or more sprite sheets for the SAME character using gutter-snapped cells
    and ONE unified scale factor across every direction & animation frame (anti-boil / zero pumping!).
    """
    extracted: list[tuple[str, Image.Image, int, int]] = []
    for src_path, cols, rows, names in sheet_jobs:
        img = Image.open(src_path)
        full_clean = remove_magenta_bg(img)
        alpha_mask = np.array(full_clean)[:, :, 3] > 127
        x_cuts = find_grid_cuts(alpha_mask, cols, axis=1)
        y_cuts = find_grid_cuts(alpha_mask, rows, axis=0)

        for idx, name in enumerate(names):
            r, c = divmod(idx, cols)
            cell = full_clean.crop((x_cuts[c], y_cuts[r], x_cuts[c + 1], y_cuts[r + 1]))
            arr = np.array(cell)
            ys, xs = np.where(arr[:, :, 3] > 127)
            cw = int(xs.max() - xs.min() + 1) if len(xs) else 1
            ch = int(ys.max() - ys.min() + 1) if len(ys) else 1
            extracted.append((name, cell, cw, ch))

    # Compute ONE shared scale across all cells in this character's animation set!
    max_cw = max(cw for _, _, cw, _ in extracted)
    max_ch = max(ch for _, _, _, ch in extracted)
    shared_scale = min((target_w - 4) / max_cw, (target_h - 5) / max_ch)

    results = []
    for name, cell, _, _ in extracted:
        snapped = snap_with_fixed_scale(cell, target_w, target_h, shared_scale, pad_bottom=2)
        normal = bake_normal_map(snapped, strength=n_strength, bevel_weight=bevel, tileable=False)
        snapped.save(OUT_SPRITES / f"{name}.png")
        normal.save(OUT_SPRITES / f"{name}_n.png")
        results.append((name, snapped, normal))
    return results


def bake_normal_map(
    img: Image.Image, strength: float = 1.6, bevel_weight: float = 0.55, tileable: bool = False
) -> Image.Image:
    """
    Bake OpenGL tangent-space normal map (+Y up, neutral 128,128,255).
    Combines pixel luminance detail with silhouette bevel so 3D lanterns wrap softly.
    """
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    lum = (0.299 * rgba[:, :, 0] + 0.587 * rgba[:, :, 1] + 0.114 * rgba[:, :, 2]) / 255.0
    alpha = (rgba[:, :, 3] > 127).astype(np.float32)

    # Simple soft silhouette distance bevel for sprites
    height = lum.copy()
    if not tileable and bevel_weight > 0:
        dist = alpha.copy()
        for _ in range(6):
            p = np.pad(dist, 1, mode="constant", constant_values=0)
            dist = np.minimum(
                dist + 1.0,
                np.minimum(np.minimum(p[:-2, 1:-1], p[2:, 1:-1]), np.minimum(p[1:-1, :-2], p[1:-1, 2:])) + 1.0,
            ) * alpha
        bevel = np.clip(dist / 6.0, 0.0, 1.0)
        # Smooth bevel once
        pb = np.pad(bevel, 1, mode="edge")
        bevel = (
            pb[:-2, :-2] + pb[:-2, 1:-1] + pb[:-2, 2:]
            + pb[1:-1, :-2] + pb[1:-1, 1:-1] * 2 + pb[1:-1, 2:]
            + pb[2:, :-2] + pb[2:, 1:-1] + pb[2:, 2:]
        ) / 10.0
        height = (1.0 - bevel_weight) * lum + bevel_weight * bevel

    pad_mode = "wrap" if tileable else "edge"
    hp = np.pad(height, 1, mode=pad_mode)

    # Sobel X and Y (OpenGL +Y up means positive dy points upward => invert screen Y)
    dx = (
        (hp[:-2, 2:] + 2.0 * hp[1:-1, 2:] + hp[2:, 2:])
        - (hp[:-2, :-2] + 2.0 * hp[1:-1, :-2] + hp[2:, :-2])
    )
    dy = (
        (hp[:-2, :-2] + 2.0 * hp[:-2, 1:-1] + hp[:-2, 2:])
        - (hp[2:, :-2] + 2.0 * hp[2:, 1:-1] + hp[2:, 2:])
    )

    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(nx)

    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 3] = 255

    # Neutral normal on transparent areas
    if not tileable:
        trans = rgba[:, :, 3] <= 127
        out[trans] = [128, 128, 255, 0]

    return Image.fromarray(out, mode="RGBA")


def slice_grid_sprites(
    src_path: Path,
    cols: int,
    rows: int,
    specs: list[tuple[str, int, int, float, float]],
) -> list[tuple[str, Image.Image, Image.Image]]:
    """Slice a grid sheet, clean magenta bg, snap to 1x pixel art, bake normal maps."""
    img = Image.open(src_path)
    w, h = img.size
    cw, ch = w // cols, h // rows
    results = []
    for idx, (name, tw, th, n_strength, bevel) in enumerate(specs):
        r, c = divmod(idx, cols)
        cell = img.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
        cleaned = remove_magenta_bg(cell)
        snapped = snap_and_pivot_sprite(cleaned, tw, th)
        normal = bake_normal_map(snapped, strength=n_strength, bevel_weight=bevel, tileable=False)
        snapped.save(OUT_SPRITES / f"{name}.png")
        normal.save(OUT_SPRITES / f"{name}_n.png")
        results.append((name, snapped, normal))
    return results


def slice_tiles(src_path: Path, names: list[str], size: int = 96) -> None:
    img = Image.open(src_path).convert("RGB")
    w, h = img.size
    hw, hh = w // 2, h // 2
    inset = 4  # trim tiny JPEG seam along quadrant center
    coords = [
        (0, 0, hw - inset, hh - inset),
        (hw + inset, 0, w, hh - inset),
        (0, hh + inset, hw - inset, h),
        (hw + inset, hh + inset, w, h),
    ]
    for name, box in zip(names, coords):
        tile = img.crop(box).resize((size, size), Image.Resampling.BOX)
        tile.save(OUT_TILES / f"{name}.png")
        normal = bake_normal_map(tile, strength=1.8, bevel_weight=0.0, tileable=True).convert("RGB")
        normal.save(OUT_TILES / f"{name}_n.png")

        if name == "cottage_window":
            # Extract warm glowing amber glass pixels for emissive bloom map!
            arr = np.array(tile, dtype=np.float32)
            r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
            # Warm bright golden glass panes (high R & G, lower B, bright luminance)
            glow_mask = (r > 200) & (g > 145) & ((r - b) > 45)
            # Keep only inner leaded-glass window panes (exclude outer stucco walls & flower box)
            yy, xx = np.ogrid[:size, :size]
            inner_window = (xx > int(size * 0.25)) & (xx < int(size * 0.75)) & (yy > int(size * 0.25)) & (yy < int(size * 0.67))
            emissive = np.zeros((size, size, 3), dtype=np.uint8)
            sel = glow_mask & inner_window
            emissive[sel] = arr[sel].astype(np.uint8)
            Image.fromarray(emissive, mode="RGB").save(OUT_TILES / "cottage_window_emissive.png")


def save_seamless_tile(src_path: Path, name: str, size: int = 128, normal_strength: float = 0.85) -> None:
    """Downsample a square pixel-art tile cleanly, ensure wrap-safe edges, and bake a tileable normal map."""
    img = Image.open(src_path).convert("RGB").resize((size, size), Image.Resampling.BOX)
    arr = np.array(img, dtype=np.float32)

    # Gentle 6px edge crossfade using a half-tile roll so opposite borders wrap seamlessly on long 3D hedge walls
    pad = 6
    rolled_x = np.roll(arr, size // 2, axis=1)
    for i in range(pad):
        t = (i + 1) / (pad + 1)
        w = 0.5 * (1.0 - t)
        arr[:, i] = arr[:, i] * (1.0 - w) + rolled_x[:, i] * w
        arr[:, size - 1 - i] = arr[:, size - 1 - i] * (1.0 - w) + rolled_x[:, size - 1 - i] * w
    rolled_y = np.roll(arr, size // 2, axis=0)
    for i in range(pad):
        t = (i + 1) / (pad + 1)
        w = 0.5 * (1.0 - t)
        arr[i, :] = arr[i, :] * (1.0 - w) + rolled_y[i, :] * w
        arr[size - 1 - i, :] = arr[size - 1 - i, :] * (1.0 - w) + rolled_y[size - 1 - i, :] * w

    tile = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    tile.save(OUT_TILES / f"{name}.png")
    normal = bake_normal_map(tile, strength=normal_strength, bevel_weight=0.0, tileable=True).convert("RGB")
    normal.save(OUT_TILES / f"{name}_n.png")


def slice_portraits(src_path: Path, names: list[str], size: int = 128) -> None:
    img = Image.open(src_path).convert("RGB")
    w, h = img.size
    hw, hh = w // 2, h // 2
    inset = 10  # remove hairline divider cleanly
    coords = [
        (inset, inset, hw - inset, hh - inset),
        (hw + inset, inset, w - inset, hh - inset),
        (inset, hh + inset, hw - inset, h - inset),
        (hw + inset, hh + inset, w - inset, h - inset),
    ]
    for name, box in zip(names, coords):
        crop = img.crop(box).resize((size, size), Image.Resampling.BOX)
        crop.save(OUT_PORTRAITS / f"{name}.png")


def main() -> None:
    all_sprites = []

    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "stray_mutt_dogs_sprite_sheet_1797877049334.jpg",
        2, 2,
        [
            ("dog_bramble", 72, 72, 1.35, 0.55),
            ("dog_maple", 72, 72, 1.35, 0.55),
            ("dog_puddles", 72, 72, 1.35, 0.55),
            ("dog_biscuit", 72, 72, 1.35, 0.55),
        ],
    )

    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "stray_dogs_sprite_sheet_1797877056481.jpg",
        2, 2,
        [
            ("dog_clover", 72, 72, 1.35, 0.55),
            ("dog_pippin", 72, 72, 1.35, 0.55),
            ("dog_mochi", 72, 72, 1.35, 0.55),
            ("dog_barnaby", 72, 72, 1.35, 0.55),
        ],
    )

    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "village_rpg_character_spritesheet_1797877052677.jpg",
        3, 2,
        [
            ("player_old_front", 72, 84, 1.4, 0.5),
            ("player_old_walk", 72, 84, 1.4, 0.5),
            ("npc_maren", 72, 84, 1.4, 0.5),
            ("npc_sal", 72, 84, 1.4, 0.5),
            ("npc_jun", 72, 84, 1.4, 0.5),
            ("npc_toby", 72, 84, 1.4, 0.5),
        ],
    )

    # Custom protagonist — FULL 8-DIRECTIONAL (5 unique angles x flip) + sit/pet/wave/blink (24 scale-locked frames!)
    protag_frames = slice_locked_animation_sheets(
        [
            (
                BRAIN_DIR / "protagonist_walk_4x3_sheet_v3_1797886162805.jpg",
                4, 3,
                [
                    "player_down_idle", "player_down_walk1", "player_down_walk2", "player_down_walk3",
                    "player_up_idle", "player_up_walk1", "player_up_walk2", "player_up_walk3",
                    "player_side_idle", "player_side_walk1", "player_side_walk2", "player_side_walk3",
                ],
            ),
            (
                BRAIN_DIR / "protagonist_4x3_sheet_final_1797886184677.jpg",
                4, 3,
                [
                    "player_dr_idle", "player_dr_walk1", "player_dr_walk2", "player_dr_walk3",
                    "player_ur_idle", "player_ur_walk1", "player_ur_walk2", "player_ur_walk3",
                    "player_sit", "player_pet", "player_happy", "player_down_blink",
                ],
            ),
        ],
        target_w=80,
        target_h=92,
        n_strength=1.35,
        bevel=0.5,
    )
    all_sprites += protag_frames

    # Keep player_front.png synced with exact player_down_idle.png so Welcome Screen & Valley Map match 1:1!
    for name, spr, norm in protag_frames:
        if name == "player_down_idle":
            spr.save(OUT_SPRITES / "player_front.png")
            norm.save(OUT_SPRITES / "player_front_n.png")
        elif name == "player_pet":
            spr.save(OUT_SPRITES / "player_crouch.png")
            norm.save(OUT_SPRITES / "player_crouch_n.png")

    # Multi-directional 4x3 scale-locked animation sheets for ALL 8 PACK DOGS (96 new frames!)
    dog_4dir_sheets = [
        ("bramble", "bramble_4x3_sprite_sheet_v2_1797886145253.jpg"),
        ("maple", "maple_dog_sprite_sheet_4x3_1797886117891.jpg"),
        ("puddles", "puddles_sprite_sheet_4x3_1797886114024.jpg"),
        ("biscuit", "biscuit_sprite_sheet_4x3_v2_1797886137715.jpg"),
        ("clover", "clover_sprite_sheet_4x3_1797886137142.jpg"),
        ("pippin", "pippin_sprite_sheet_4x3_v2_1797886156594.jpg"),
        ("mochi", "mochi_sprite_sheet_4x3_v2_1797886160369.jpg"),
        ("barnaby", "barnaby_sprite_sheet_1797886136656.jpg"),
    ]
    dog_anim_preview: list[tuple[str, Image.Image, Image.Image]] = []
    for dog_id, filename in dog_4dir_sheets:
        frames = slice_locked_animation_sheets(
            [
                (
                    BRAIN_DIR / filename,
                    4, 3,
                    [
                        f"dog_{dog_id}_down_idle", f"dog_{dog_id}_down_trot1", f"dog_{dog_id}_down_trot2", f"dog_{dog_id}_down_sit",
                        f"dog_{dog_id}_up_idle", f"dog_{dog_id}_up_trot1", f"dog_{dog_id}_up_trot2", f"dog_{dog_id}_up_sit",
                        f"dog_{dog_id}_side_trot1", f"dog_{dog_id}_side_trot2", f"dog_{dog_id}_side_sniff", f"dog_{dog_id}_side_happy",
                    ],
                )
            ],
            target_w=84,
            target_h=76,
            n_strength=1.3,
            bevel=0.5,
        )
        all_sprites += frames
        dog_anim_preview += frames

    # Dedicated animation QA contact sheet (Protagonist 24 frames + Bramble & Maple sample 24 frames)
    qa_frames = protag_frames + dog_anim_preview[:24]
    qa_cols = 8
    qa_cell = 96
    qa_rows = (len(qa_frames) + qa_cols - 1) // qa_cols
    qa_sheet = Image.new("RGB", (qa_cols * qa_cell, qa_rows * qa_cell), (44, 52, 70))
    for i, (_n, spr, _norm) in enumerate(qa_frames):
        r, c = divmod(i, qa_cols)
        sw, sh = spr.size
        bg = Image.new("RGBA", (qa_cell, qa_cell), (54, 68, 86, 255) if (r + c) % 2 == 0 else (42, 54, 72, 255))
        bg.alpha_composite(spr, ((qa_cell - sw) // 2, qa_cell - 4 - sh))
        qa_sheet.paste(bg.convert("RGB"), (c * qa_cell, r * qa_cell))
    qa_sheet.save(BRAIN_DIR / "scratch" / "anim_sheets_preview.png")

    # Multi-frame dog animation poses (sit, trot1, trot2) for all 8 mutts!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "bramble_maple_animation_sheet_v3_1797880628687.jpg",
        3, 2,
        [
            ("dog_bramble_sit", 72, 72, 1.3, 0.5),
            ("dog_bramble_trot1", 72, 72, 1.3, 0.5),
            ("dog_bramble_trot2", 72, 72, 1.3, 0.5),
            ("dog_maple_sit", 72, 72, 1.3, 0.5),
            ("dog_maple_trot1", 72, 72, 1.3, 0.5),
            ("dog_maple_trot2", 72, 72, 1.3, 0.5),
        ],
    )

    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "puddles_biscuit_anim_sheet_1797880580794.jpg",
        3, 2,
        [
            ("dog_puddles_sit", 72, 72, 1.3, 0.5),
            ("dog_puddles_trot1", 72, 72, 1.3, 0.5),
            ("dog_puddles_trot2", 72, 72, 1.3, 0.5),
            ("dog_biscuit_sit", 72, 72, 1.3, 0.5),
            ("dog_biscuit_trot1", 72, 72, 1.3, 0.5),
            ("dog_biscuit_trot2", 72, 72, 1.3, 0.5),
        ],
    )

    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "clover_pippin_anim_sheet_v2_1797880589497.jpg",
        3, 2,
        [
            ("dog_clover_sit", 72, 72, 1.3, 0.5),
            ("dog_clover_trot1", 72, 72, 1.3, 0.5),
            ("dog_clover_trot2", 72, 72, 1.3, 0.5),
            ("dog_pippin_sit", 72, 72, 1.3, 0.5),
            ("dog_pippin_trot1", 72, 72, 1.3, 0.5),
            ("dog_pippin_trot2", 72, 72, 1.3, 0.5),
        ],
    )

    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "mochi_barnaby_anim_sheet_v2_1797880610504.jpg",
        3, 2,
        [
            ("dog_mochi_sit", 72, 72, 1.3, 0.5),
            ("dog_mochi_trot1", 72, 72, 1.3, 0.5),
            ("dog_mochi_trot2", 72, 72, 1.3, 0.5),
            ("dog_barnaby_sit", 72, 72, 1.3, 0.5),
            ("dog_barnaby_trot1", 72, 72, 1.3, 0.5),
            ("dog_barnaby_trot2", 72, 72, 1.3, 0.5),
        ],
    )

    # New biome & puzzle props!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "rpg_env_props_sheet_1797880562645.jpg",
        3, 2,
        [
            ("prop_stone_lantern", 72, 88, 1.4, 0.45),
            ("prop_rune_stone", 76, 92, 1.5, 0.5),
            ("prop_bramble", 84, 72, 0.6, 0.25),
            ("tree_willow", 120, 120, 0.45, 0.22),
            ("tree_pine", 112, 128, 0.45, 0.22),
            ("prop_signpost", 72, 84, 1.35, 0.45),
        ],
    )

    # Save custom player portrait
    p_img = Image.open(BRAIN_DIR / "fields_of_mistria_portrait_1797880567063.jpg").convert("RGB")
    p_img.resize((160, 160), Image.Resampling.BOX).save(OUT_PORTRAITS / "portrait_player.png")

    # Note: lower normal strength on foliage (0.55) to prevent HD-2D shiny plastic canopy blobs!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "nature_yard_prop_spritesheet_1797877052487.jpg",
        3, 2,
        [
            ("tree_oak", 112, 112, 0.55, 0.25),
            ("tree_autumn", 112, 112, 0.55, 0.25),
            ("bush_berry", 72, 64, 0.55, 0.25),
            ("flowers_meadow", 72, 64, 0.45, 0.2),
            ("prop_bench", 84, 72, 1.4, 0.45),
            ("prop_dogbed", 76, 68, 1.25, 0.45),
        ],
    )

    # New ducks, aquatic flora, mill sluice lever & apple basket!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "pastel_farm_river_spritesheet_1797883428245.jpg",
        3, 2,
        [
            ("duck_swim", 64, 56, 1.15, 0.45),
            ("duck_walk", 64, 64, 1.2, 0.45),
            ("prop_lilypads", 84, 64, 0.5, 0.2),
            ("prop_reeds", 76, 84, 0.5, 0.22),
            ("prop_sluice_lever", 76, 76, 1.35, 0.45),
            ("prop_apple_basket", 72, 72, 1.25, 0.45),
        ],
    )

    # New Sanctuary yard & forage pixel-art props!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "dog_garden_sprite_sheet_clean_1797883445763.jpg",
        3, 2,
        [
            ("prop_splash_tub", 84, 84, 1.25, 0.45),
            ("prop_toy_basket", 80, 76, 1.25, 0.45),
            ("prop_treat_table", 88, 72, 1.3, 0.45),
            ("prop_lantern_post", 72, 96, 1.25, 0.45),
            ("prop_pumpkins", 80, 68, 1.1, 0.4),
            ("prop_oats", 76, 76, 0.55, 0.22),
        ],
    )

    # Cozy Sanctuary Porch Bell Post (combines brass dinner bell + warm lantern!)
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "sanctuary_porch_bell_post_1797887336265.jpg",
        1, 1,
        [("prop_porch_bell", 80, 100, 1.3, 0.45)],
    )

    # Cozy Pixel-Art Dig Mounds, Mossy Root Burrow & Luminous 4-Point Treasure Sparkles!
    dig_src = Image.open(BRAIN_DIR / "cozy_dig_spots_and_sparkles_sheet_v2_1797890329259.jpg")
    dw_s, dh_s = dig_src.size
    dcw, dch = dw_s // 2, dh_s // 2
    dig_cells = [
        ("prop_dig_mound", 0, 0, 96, 64, False, 2, 1.4, 0.45),
        ("prop_root_burrow", 1, 0, 96, 76, False, 2, 1.4, 0.45),
        ("prop_dig_sparkle_1", 0, 1, 48, 48, True, 0, 0.6, 0.2),
        ("prop_dig_sparkle_2", 1, 1, 48, 48, True, 0, 0.6, 0.2),
    ]
    for name, cx, cy, tw, th, is_gold, pad_b, n_str, bev in dig_cells:
        cell = dig_src.crop((cx * dcw, cy * dch, (cx + 1) * dcw, (cy + 1) * dch))
        cleaned = remove_magenta_bg(cell, despill_gold=is_gold)
        if is_gold:
            # Center sparkles vertically & horizontally inside 48x48 so pulsing/twinkling never jumps!
            arr = np.array(cleaned)
            ys, xs = np.where(arr[:, :, 3] > 127)
            cropped = cleaned.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
            sc = min((tw - 4) / cropped.width, (th - 4) / cropped.height)
            nw, nh = max(8, int(round(cropped.width * sc))), max(8, int(round(cropped.height * sc)))
            small = cropped.resize((nw, nh), Image.Resampling.BOX)
            sa = np.array(small)
            sa[:, :, 3] = np.where(sa[:, :, 3] >= 100, 255, 0)
            sa[sa[:, :, 3] == 0] = 0
            snapped = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
            snapped.paste(Image.fromarray(sa, mode="RGBA"), ((tw - nw) // 2, (th - nh) // 2))
        else:
            snapped = snap_and_pivot_sprite(cleaned, tw, th, pad_bottom=pad_b)
        normal = bake_normal_map(snapped, strength=n_str, bevel_weight=bev, tileable=False)
        snapped.save(OUT_SPRITES / f"{name}.png")
        normal.save(OUT_SPRITES / f"{name}_n.png")
        all_sprites.append((name, snapped, normal))

    # Cozy Building Interior Furniture (Fireplace, Bed, Bakery Display, Bookshop Case)
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "cozy_furniture_spritesheet_2x2_1797891518973.jpg",
        2, 2,
        [
            ("prop_hearth_fireplace", 96, 92, 1.35, 0.45),
            ("prop_cozy_bed", 92, 92, 1.3, 0.45),
            ("prop_bakery_display", 96, 84, 1.3, 0.42),
            ("prop_bookshelf", 88, 108, 1.35, 0.45),
        ],
    )

    # Puzzle Consoles, Museum Pedestal & Overlook Spyglass
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "cozy_rpg_props_sheet_1797891517762.jpg",
        2, 2,
        [
            ("prop_museum_pedestal", 76, 92, 1.35, 0.45),
            ("prop_clockwork_gears", 92, 92, 1.45, 0.45),
            ("prop_sluice_console", 92, 92, 1.45, 0.45),
            ("prop_brass_spyglass", 88, 92, 1.35, 0.42),
        ],
    )

    # Maze Aroma Pedestal, Starlight Constellation Easel, Reading Lectern & Fetch Ball!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "cozy_props_spritesheet_2x2_1797891537321.jpg",
        2, 2,
        [
            ("prop_spice_pedestal", 80, 96, 1.35, 0.42),
            ("prop_star_chart", 92, 96, 1.35, 0.42),
            ("prop_reading_desk", 88, 92, 1.35, 0.45),
            ("prop_fetch_ball", 44, 44, 1.2, 0.55),
        ],
    )

    # River Stepping Stones, Carved Paw Pressure Slab & Wooden Minnow Bucket!
    all_sprites += slice_grid_sprites(
        BRAIN_DIR / "cozy_river_sprites_2x2_1797897022655.jpg",
        2, 2,
        [
            ("prop_stepping_stone_1", 84, 68, 1.25, 0.45),
            ("prop_stepping_stone_2", 84, 68, 1.25, 0.45),
            ("prop_pressure_slab", 84, 84, 1.35, 0.48),
            ("prop_fish_bucket", 72, 80, 1.3, 0.45),
        ],
    )

    # Scale-locked 4-frame Cozy Pixel Town Campfire (zero stone-ring jitter across animation frames!)
    cf_src = Image.open(BRAIN_DIR / "campfire_spritesheet_v2_1797897044248.jpg").convert("RGB")
    cf_w, cf_h = cf_src.size
    cf_cw, cf_ch = cf_w // 2, cf_h // 2
    cf_names = ["prop_campfire_unlit", "prop_campfire_lit_1", "prop_campfire_lit_2", "prop_campfire_lit_3"]
    cf_cleaned: list[Image.Image] = []
    # Measure union bounding box in cell-local coordinates so stone ring stays pixel-locked across all 4 frames!
    ux0, uy0, ux1, uy1 = cf_cw, cf_ch, 0, 0
    for idx in range(4):
        r, c = divmod(idx, 2)
        crop = cf_src.crop((c * cf_cw, r * cf_ch, (c + 1) * cf_cw, (r + 1) * cf_ch))
        clean = remove_magenta_bg(crop, despill_gold=False)
        cf_cleaned.append(clean)
        arr = np.array(clean)
        ys, xs = np.where(arr[:, :, 3] > 127)
        if len(xs) > 0:
            ux0 = min(ux0, int(xs.min()))
            ux1 = max(ux1, int(xs.max()) + 1)
            uy0 = min(uy0, int(ys.min()))
            uy1 = max(uy1, int(ys.max()) + 1)
    uw_cf = max(1, ux1 - ux0)
    uh_cf = max(1, uy1 - uy0)
    cf_tw, cf_th = 96, 96
    cf_scale = min((cf_tw - 4) / uw_cf, (cf_th - 4) / uh_cf)
    cf_nw = max(1, int(round(uw_cf * cf_scale)))
    cf_nh = max(1, int(round(uh_cf * cf_scale)))
    cf_ox = (cf_tw - cf_nw) // 2
    cf_oy = cf_th - cf_nh - 2
    cf_preview = Image.new("RGB", (4 * 108, 108), (44, 52, 70))
    for idx, cname in enumerate(cf_names):
        cropped_u = cf_cleaned[idx].crop((ux0, uy0, ux1, uy1))
        resized = cropped_u.resize((cf_nw, cf_nh), Image.Resampling.NEAREST)
        rarr = np.array(resized)
        rarr[:, :, 3] = np.where(rarr[:, :, 3] > 127, 255, 0)
        resized = Image.fromarray(rarr, mode="RGBA")
        out_img = Image.new("RGBA", (cf_tw, cf_th), (0, 0, 0, 0))
        out_img.alpha_composite(resized, (cf_ox, cf_oy))
        normal = bake_normal_map(out_img, strength=1.25, bevel_weight=0.4, tileable=False)
        out_img.save(OUT_SPRITES / f"{cname}.png")
        normal.save(OUT_SPRITES / f"{cname}_n.png")
        all_sprites.append((cname, out_img, normal))
        bg_c = Image.new("RGBA", (108, 108), (54, 68, 86, 255) if idx % 2 == 0 else (42, 54, 72, 255))
        bg_c.alpha_composite(out_img, (6, 6))
        cf_preview.paste(bg_c.convert("RGB"), (idx * 108, 0))
    cf_preview.save(BRAIN_DIR / "scratch" / "campfire_preview.png")

    # Build clean 128x128 2x2 pixel-art wind-grass tuft atlas (4 variants, bottom-anchored!)
    tuft_src = Image.open(BRAIN_DIR / "foliage_sprite_sheet_1797883429069.jpg")
    tw_src, th_src = tuft_src.size
    tcw, tch = tw_src // 2, th_src // 2
    grass_atlas = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    for idx in range(4):
        r, c = divmod(idx, 2)
        cell = tuft_src.crop((c * tcw, r * tch, (c + 1) * tcw, (r + 1) * tch))
        cleaned = remove_magenta_bg(cell, despill_foliage=True)
        snapped = snap_and_pivot_sprite(cleaned, 64, 64, pad_bottom=1)
        grass_atlas.paste(snapped, (c * 64, r * 64))
    grass_atlas.save(OUT_SPRITES / "grass_tufts_atlas.png")

    slice_tiles(
        BRAIN_DIR / "rpg_texture_atlas_2x2_1797877051545.jpg",
        ["grass_meadow", "cobble_lane", "dirt_trail", "wood_planks"],
        size=96,
    )

    slice_tiles(
        BRAIN_DIR / "cottage_architecture_atlas_v2_1797877068370.jpg",
        ["roof_terracotta", "wall_stucco", "cottage_window", "roof_slate"],
        size=96,
    )

    save_seamless_tile(
        BRAIN_DIR / "garden_hedge_foliage_tile_v3_1797885760875.jpg",
        "hedge_foliage",
        size=128,
        normal_strength=0.95,
    )

    save_seamless_tile(
        BRAIN_DIR / "cozy_cliff_rock_wall_seamless_tile_1797886778134.jpg",
        "cliff_rock",
        size=128,
        normal_strength=1.4,
    )

    slice_portraits(
        BRAIN_DIR / "villager_portrait_sheet_1797877054780.jpg",
        ["portrait_maren", "portrait_sal", "portrait_jun", "portrait_toby"],
        size=128,
    )

    # Slice 4x4 Cozy Pixel RPG UI Icon Sheet into crisp 32x32 centered 1-bit-alpha PNGs
    ui_sheet_path = BRAIN_DIR / "cozy_ui_icons_4x4_sheet_1797893069663.jpg"
    ui_names = [
        "icon_sun", "icon_rain", "icon_moon", "icon_bed",
        "icon_star", "icon_sparkle", "icon_paw", "icon_heart",
        "icon_map", "icon_book", "icon_oven", "icon_yard",
        "icon_board", "icon_camera", "icon_whistle", "icon_door",
    ]
    ui_sheet = Image.open(ui_sheet_path).convert("RGB")
    uw, uh = ui_sheet.size
    cw, ch = uw // 4, uh // 4
    ui_preview = Image.new("RGB", (4 * 48, 4 * 48), (243, 232, 214))
    for idx, uname in enumerate(ui_names):
        r, c = divmod(idx, 4)
        crop = ui_sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
        clean = remove_magenta_bg(crop, despill_gold=(uname in ("icon_sun", "icon_sparkle", "icon_star", "icon_moon")))
        arr = np.array(clean)
        ys, xs = np.where(arr[:, :, 3] > 127)
        icon_out = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
        if len(xs) > 0:
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            tight = clean.crop((x0, y0, x1, y1))
            tw, th = tight.size
            scale = min(28 / max(1, tw), 28 / max(1, th))
            nw = max(1, int(round(tw * scale)))
            nh = max(1, int(round(th * scale)))
            resized = tight.resize((nw, nh), Image.Resampling.NEAREST)
            # Enforce strict binary alpha
            rarr = np.array(resized)
            rarr[:, :, 3] = np.where(rarr[:, :, 3] > 127, 255, 0)
            resized = Image.fromarray(rarr, mode="RGBA")
            icon_out.alpha_composite(resized, ((32 - nw) // 2, (32 - nh) // 2))
        icon_out.save(OUT_UI / f"{uname}.png")
        bg_cell = Image.new("RGBA", (48, 48), (252, 246, 236, 255) if (r + c) % 2 == 0 else (238, 224, 200, 255))
        bg_cell.alpha_composite(icon_out, (8, 8))
        ui_preview.paste(bg_cell.convert("RGB"), (c * 48, r * 48))
    ui_preview_path = BRAIN_DIR / "scratch" / "ui_icons_preview.png"
    ui_preview_path.parent.mkdir(parents=True, exist_ok=True)
    ui_preview.save(ui_preview_path)

    # Build a verification contact sheet on checkerboard + dark navy so we catch ANY pink fringe!
    cols = 5
    cell = 116
    rows = (len(all_sprites) + cols - 1) // cols
    preview = Image.new("RGB", (cols * cell, rows * cell), (44, 52, 70))
    for i, (name, spr, _norm) in enumerate(all_sprites):
        r, c = divmod(i, cols)
        # Paste centered at 1x/scaled nicely
        sw, sh = spr.size
        bg = Image.new("RGBA", (cell, cell), (54, 68, 86, 255) if (r + c) % 2 == 0 else (42, 54, 72, 255))
        bg.alpha_composite(spr, ((cell - sw) // 2, (cell - sh) // 2))
        preview.paste(bg.convert("RGB"), (c * cell, r * cell))

    preview_path = BRAIN_DIR / "scratch" / "processed_sprites_preview.png"
    preview_path.parent.mkdir(parents=True, exist_ok=True)
    preview.save(preview_path)

    # Write engine-agnostic Godot-compatible manifest
    manifest = {
        "pixelPerUnit": 16,
        "normalSpace": "OpenGL (+Y up)",
        "sprites": [name for name, _, _ in all_sprites],
        "tiles": [
            "grass_meadow", "cobble_lane", "dirt_trail", "wood_planks",
            "roof_terracotta", "wall_stucco", "cottage_window", "roof_slate",
            "hedge_foliage", "cliff_rock"
        ],
        "portraits": ["portrait_maren", "portrait_sal", "portrait_jun", "portrait_toby"],
    }
    (PROJECT_DIR / "public" / "assets" / "assets.json").write_text(json.dumps(manifest, indent=2))
    print(f"Processed {len(all_sprites)} sprites (+ normal maps), 8 tiles (+ normal maps + window emissive), 4 portraits.")
    print(f"Preview contact sheet: {preview_path}")


if __name__ == "__main__":
    main()
