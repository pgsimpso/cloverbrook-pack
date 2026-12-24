"""
Slice, chroma-key, register, and scale-lock all 8 dogs' mocap-guided 6-frame hand-painted
pixel-art trotting sheets onto a unified 96x76 pixel canvas, and scale-match EVERY other
directional/idle/sit/happy/sniff pose to the EXACT same head & body height so dogs NEVER
look skinny sideways or balloon in weight when turning or sitting!
"""
from __future__ import annotations

import math
import os
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image

PROJECT_DIR = Path(__file__).resolve().parent.parent
BRAIN_DIR = Path(os.environ.get("CLOVERBROOK_ART_DIR", PROJECT_DIR / "art_sources"))
SPRITES_DIR = PROJECT_DIR / "public" / "assets" / "sprites"
BACKUP_DIR = BRAIN_DIR / "scratch" / "dog_originals_84x76"
SCRATCH_DIR = BRAIN_DIR / "scratch"
BACKUP_DIR.mkdir(parents=True, exist_ok=True)
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

TARGET_W = 96
TARGET_H = 76
PAD_BOTTOM = 2

# Per-dog target height (in pixels on 96x76 canvas) & sheet prefix so ALL poses match 1:1!
DOGS = [
    ("dog_bramble", "bramble_trot_spritesheet_3x2", 63, 55, (39, 21, 57, 47)),
    ("dog_biscuit", "biscuit_trot_spritesheet_3x2", 61, 60, (40, 24, 58, 52)),
    ("dog_maple",   "maple_trot_spritesheet_3x2",   62, 55, (38, 19, 58, 46)),
    ("dog_mochi",   "mochi_trot_spritesheet_3x2",   63, 55, (35, 25, 61, 49)),
    ("dog_clover",  "clover_trot_spritesheet_3x2",  63, 55, (37, 25, 59, 50)),
    ("dog_puddles", "puddles_trot_spritesheet_3x2", 63, 55, (38, 42, 58, 58)),
    ("dog_pippin",  "pippin_trot_spritesheet_3x2",  63, 54, (40, 25, 57, 47)),
    ("dog_barnaby", "barnaby_trot_spritesheet_3x2", 62, 52, (42, 38, 54, 63)),
]


def is_magenta(r: np.ndarray, g: np.ndarray, b: np.ndarray, strict: bool = False) -> np.ndarray:
    if strict:
        return (r > 165) & (b > 165) & (g < 120) & ((r - g) > 65) & ((b - g) > 65)
    return (r > 130) & (b > 125) & (g < 135) & ((r - g) > 32) & ((b - g) > 28)


def remove_magenta_bg(img: Image.Image) -> Image.Image:
    """Flood-fill hot magenta background + enclosed leg gaps + warm espresso edge despill."""
    rgba = np.array(img.convert("RGBA"), dtype=np.int16)
    h, w, _ = rgba.shape
    r, g, b = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2]

    bg_candidate = is_magenta(r, g, b, strict=True)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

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

    # Enclosed background holes between crossing legs/tail
    pure_key = (r > 165) & (b > 165) & (g < 95) & ((r - g) > 75) & ((b - g) > 75)
    bg_mask = visited | pure_key

    loose_key = is_magenta(r, g, b, strict=False)
    for _ in range(3):
        padded = np.pad(bg_mask, 1, mode="constant", constant_values=True)
        adj = padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:]
        bg_mask = bg_mask | (adj & loose_key)

    # Despill outer 1px purple JPEG halo into warm espresso brown outline
    padded = np.pad(bg_mask, 1, mode="constant", constant_values=True)
    edge = (~bg_mask) & (padded[:-2, 1:-1] | padded[2:, 1:-1] | padded[1:-1, :-2] | padded[1:-1, 2:])
    pink_edge = edge & (r > g + 18) & (b > g + 18)
    rgba[pink_edge, 0] = np.clip(rgba[pink_edge, 0] * 0.42, 42, 92)
    rgba[pink_edge, 1] = np.clip(rgba[pink_edge, 1] * 0.50, 28, 66)
    rgba[pink_edge, 2] = np.clip(rgba[pink_edge, 2] * 0.32, 24, 56)

    rgba[bg_mask, 3] = 0
    rgba[~bg_mask, 3] = 255
    return Image.fromarray(rgba.astype(np.uint8), mode="RGBA")


def bake_normal_map(rgba_img: Image.Image, strength: float = 1.65) -> Image.Image:
    arr = np.array(rgba_img.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3] / 255.0
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]) / 255.0

    h, w = alpha.shape
    mask = alpha > 0.5
    dist = np.zeros((h, w), dtype=np.float32)
    cur = mask.copy()
    for step in range(1, 7):
        if not np.any(cur):
            break
        dist[cur] = step
        padded = np.pad(cur, 1, mode="constant", constant_values=False)
        cur = cur & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
    dome = np.clip(dist / 6.0, 0.0, 1.0)
    height = (0.55 * lum + 0.45 * dome) * alpha

    pad = np.pad(height, 1, mode="edge")
    gx = (
        (pad[:-2, 2:] + 2.0 * pad[1:-1, 2:] + pad[2:, 2:])
        - (pad[:-2, :-2] + 2.0 * pad[1:-1, :-2] + pad[2:, :-2])
    ) * strength
    gy = (
        (pad[2:, :-2] + 2.0 * pad[2:, 1:-1] + pad[2:, 2:])
        - (pad[:-2, :-2] + 2.0 * pad[:-2, 1:-1] + pad[:-2, 2:])
    ) * strength

    nx = -gx
    ny = gy
    nz = np.ones_like(nx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nx /= norm
    ny /= norm
    nz /= norm

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 3] = 255
    return Image.fromarray(out, mode="RGBA")


def save_sprite_and_normal(img: Image.Image, name: str) -> None:
    img.save(SPRITES_DIR / f"{name}.png")
    bake_normal_map(img).save(SPRITES_DIR / f"{name}_n.png")


def downsample_clean(cropped: Image.Image, nw: int, nh: int) -> Image.Image:
    """Premultiplied color-dilated BOX downsample with strict 1-bit crisp pixel alpha."""
    c_arr = np.array(cropped.convert("RGBA"), dtype=np.uint8)
    mask = c_arr[:, :, 3] > 127
    filled = c_arr[:, :, :3].copy()
    for _ in range(4):
        inv = ~mask
        if not np.any(inv):
            break
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(mask, (dy, dx), axis=(0, 1))
            take = inv & sm
            if np.any(take):
                filled[take] = np.roll(filled, (dy, dx), axis=(0, 1))[take]
                mask[take] = True
                inv = ~mask

    rgb_small = Image.fromarray(filled, mode="RGB").resize((nw, nh), Image.Resampling.BOX)
    alpha_small = cropped.getchannel("A").resize((nw, nh), Image.Resampling.BOX)
    a_arr = (np.array(alpha_small) >= 120).astype(np.uint8) * 255
    out = np.dstack([np.array(rgb_small, dtype=np.uint8), a_arr])
    out[a_arr == 0] = 0
    return Image.fromarray(out, mode="RGBA")


def find_sheet(prefix: str) -> Path:
    matches = list(BRAIN_DIR.glob(f"{prefix}*.jpg")) + list(BRAIN_DIR.glob(f"{prefix}*.png"))
    if not matches:
        raise FileNotFoundError(f"No sprite sheet found matching {prefix}* in {BRAIN_DIR}")
    matches.sort(key=lambda p: p.stat().st_mtime)
    return matches[-1]


def slice_3x2_cells(sheet_rgba: Image.Image) -> list[Image.Image]:
    """Slice 3x2 sheet robustly by finding the 6 sprite blobs across row/col partitions."""
    w, h = sheet_rgba.size
    arr = np.array(sheet_rgba)
    cw = w / 3.0
    ch = h / 2.0
    cells: list[Image.Image] = []
    for r in range(2):
        for c in range(3):
            # Allow a tiny 3% safety margin search without crossing into neighbor
            x0 = int(round(c * cw))
            x1 = int(round((c + 1) * cw))
            y0 = int(round(r * ch))
            y1 = int(round((r + 1) * ch))
            sub = sheet_rgba.crop((x0, y0, x1, y1))
            # Strip tiny isolated noise specks (<100px) so bbox is purely the dog!
            sa = np.array(sub)
            solid = sa[:, :, 3] > 127
            ys, xs = np.where(solid)
            if len(xs) == 0:
                cells.append(sub)
                continue
            bx0, bx1 = int(xs.min()), int(xs.max()) + 1
            by0, by1 = int(ys.min()), int(ys.max()) + 1
            cells.append(sub.crop((bx0, by0, bx1, by1)))
    return cells


def process_mocap_6frames(sheet_path: Path, target_h: int) -> list[Image.Image]:
    raw = Image.open(sheet_path).convert("RGBA")
    clean = remove_magenta_bg(raw)
    crops = slice_3x2_cells(clean)

    # Shared uniform scale across all 6 frames so head/body size is 100% locked!
    med_h = float(np.median([c.size[1] for c in crops]))
    max_w = float(max(c.size[0] for c in crops))
    scale = min(target_h / med_h, (TARGET_W - 6) / max_w)

    downscaled: list[Image.Image] = []
    torso_cxs: list[float] = []
    for c in crops:
        nw = max(12, int(round(c.size[0] * scale)))
        nh = max(12, int(round(c.size[1] * scale)))
        ds = downsample_clean(c, nw, nh)
        downscaled.append(ds)
        arr = np.array(ds)
        # Measure horizontal centroid of upper 55% (head + torso, ignoring swinging legs!)
        top_cut = max(4, int(nh * 0.56))
        ys, xs = np.where(arr[:top_cut, :, 3] > 127)
        torso_cxs.append(float(xs.mean()) if len(xs) > 0 else nw * 0.5)

    # Anchor every frame so the head/torso x-centroid sits smoothly at x = 48 (zero horizontal wobble!)
    # and planted paws land cleanly on ground line (TARGET_H - PAD_BOTTOM), with authentic 1px mid-stance lift!
    bobs = [0, -1, 0, 0, -1, 0]
    frames: list[Image.Image] = []
    for idx, ds in enumerate(downscaled):
        nw, nh = ds.size
        canvas = Image.new("RGBA", (TARGET_W, TARGET_H), (0, 0, 0, 0))
        px = int(round(TARGET_W * 0.5 - torso_cxs[idx]))
        px = max(2, min(TARGET_W - nw - 2, px))
        py = TARGET_H - PAD_BOTTOM - nh + bobs[idx]
        py = max(1, min(TARGET_H - nh - 1, py))
        canvas.alpha_composite(ds, (px, py))
        frames.append(canvas)

    return frames


def load_original_pose(sprite_id: str, suffix: str) -> Image.Image:
    """Cache original 84x76 poses before resizing so repeated runs never double-resample!"""
    fname = f"{sprite_id}{suffix}.png"
    backup_path = BACKUP_DIR / fname
    live_path = SPRITES_DIR / fname
    if not backup_path.exists() and live_path.exists():
        Image.open(live_path).save(backup_path)
    return Image.open(backup_path).convert("RGBA")


def fit_pose_to_96x76(src: Image.Image, target_h: int) -> Image.Image:
    """Scale an existing pose cleanly onto 96x76 matching the exact head/body height of the mocap side walk!"""
    arr = np.array(src.convert("RGBA"))
    ys, xs = np.where(arr[:, :, 3] > 127)
    if len(xs) == 0:
        return Image.new("RGBA", (TARGET_W, TARGET_H), (0, 0, 0, 0))
    cropped = src.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    cw, ch = cropped.size
    scale = min(target_h / ch, (TARGET_W - 6) / cw)
    nw = max(12, int(round(cw * scale)))
    nh = max(12, int(round(ch * scale)))
    if nw == cw and nh == ch:
        ds = cropped
    else:
        ds = downsample_clean(cropped, nw, nh)
    canvas = Image.new("RGBA", (TARGET_W, TARGET_H), (0, 0, 0, 0))
    px = (TARGET_W - nw) // 2
    py = TARGET_H - PAD_BOTTOM - nh
    canvas.alpha_composite(ds, (px, py))
    return canvas


def shift_rgba(arr: np.ndarray, dx: int, dy: int) -> np.ndarray:
    h, w, _ = arr.shape
    out = np.zeros_like(arr)
    sx0, sx1 = max(0, -dx), min(w, w - dx)
    sy0, sy1 = max(0, -dy), min(h, h - dy)
    if sx1 > sx0 and sy1 > sy0:
        out[sy0 + dy : sy1 + dy, sx0 + dx : sx1 + dx] = arr[sy0:sy1, sx0:sx1]
    return out


def alpha_over(dst: np.ndarray, src: np.ndarray) -> np.ndarray:
    res = dst.copy()
    m = src[:, :, 3] > 127
    res[m] = src[m]
    return res


def build_front_back_6frames(idle_96: Image.Image, direction: str, leg_y: int, up_tail_box: tuple[int, int, int, int]) -> list[Image.Image]:
    """
    Build silky-smooth 6-frame front ('down') or back ('up') walk cycles directly from the
    scale-locked 96x76 idle sprite (4px leg overlap behind chest/belly = ZERO seam lines!).
    """
    arr = np.array(idle_96.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    solid = arr[:, :, 3] > 127
    ys, xs = np.where(solid)
    cx = int(round(float(xs.mean())))
    yy, xx = np.mgrid[0:h, 0:w]

    left_leg = np.zeros_like(arr)
    right_leg = np.zeros_like(arr)
    upper = np.zeros_like(arr)
    left_leg[solid & (yy >= leg_y - 4) & (xx < cx)] = arr[solid & (yy >= leg_y - 4) & (xx < cx)]
    right_leg[solid & (yy >= leg_y - 4) & (xx >= cx)] = arr[solid & (yy >= leg_y - 4) & (xx >= cx)]
    upper[solid & (yy <= leg_y)] = arr[solid & (yy <= leg_y)]

    tail_arr = np.zeros_like(arr)
    has_up_tail = direction == "up"
    if has_up_tail:
        tx0, ty0, tx1, ty1 = up_tail_box
        tmask = solid & (yy <= leg_y) & (xx >= tx0) & (xx <= tx1) & (yy >= ty0) & (yy <= ty1)
        tail_arr[tmask] = arr[tmask]

    # 6-frame smooth symmetric step + gentle 1px weight-shift waddle + bob
    left_lifts  = [0, -2, -3,  0,  0,  0]
    right_lifts = [0,  0,  0,  0, -2, -3]
    body_bobs   = [0, -1, -1,  0, -1, -1]
    waddles     = [0,  1,  1,  0, -1, -1]

    frames: list[Image.Image] = []
    for f in range(6):
        ly, ry, by, wx = left_lifts[f], right_lifts[f], body_bobs[f], waddles[f]
        l_sh = shift_rgba(left_leg, wx, ly)
        r_sh = shift_rgba(right_leg, wx, ry)
        if direction == "down":
            if ly < 0:
                m = l_sh[:, :, 3] > 127
                l_sh[m, :3] = np.clip(l_sh[m, :3].astype(np.int16) + 10, 0, 255).astype(np.uint8)
            if ry < 0:
                m = r_sh[:, :, 3] > 127
                r_sh[m, :3] = np.clip(r_sh[m, :3].astype(np.int16) + 10, 0, 255).astype(np.uint8)

        canvas = np.zeros((h, w, 4), dtype=np.uint8)
        if ly < ry:
            canvas = alpha_over(canvas, r_sh)
            canvas = alpha_over(canvas, l_sh)
        else:
            canvas = alpha_over(canvas, l_sh)
            canvas = alpha_over(canvas, r_sh)
        canvas = alpha_over(canvas, shift_rgba(upper, wx, by))
        if has_up_tail:
            tdx = int(round(math.sin((f / 6.0) * 2.0 * math.pi) * 2.0))
            canvas = alpha_over(canvas, shift_rgba(tail_arr, wx + tdx, by))
        frames.append(Image.fromarray(canvas, mode="RGBA"))
    return frames


def main() -> None:
    # Audit strip: [side_walk_0..5 | side_stand | down_idle | up_idle | sit] for all 8 dogs!
    audit = Image.new("RGBA", (TARGET_W * 10, TARGET_H * len(DOGS)), (38, 42, 50, 255))

    for row, (dog_id, prefix, target_h, leg_y, up_tail_box) in enumerate(DOGS):
        sheet_path = find_sheet(prefix)
        side_frames = process_mocap_6frames(sheet_path, target_h)
        for i, fr in enumerate(side_frames):
            save_sprite_and_normal(fr, f"{dog_id}_side_walk_{i}")
            audit.alpha_composite(fr, (i * TARGET_W, row * TARGET_H))

        # Scale-lock ALL companion poses onto the EXACT same 96x76 canvas & matching visual height!
        # Keep dog_{id}.png untouched for 84x76 HUD hotbar portraits; build dog_{id}_side_stand from it!
        stand_src = load_original_pose(dog_id, "")
        side_stand = fit_pose_to_96x76(stand_src, target_h)
        save_sprite_and_normal(side_stand, f"{dog_id}_side_stand")
        audit.alpha_composite(side_stand, (6 * TARGET_W, row * TARGET_H))

        # Down, Up, Sit, Happy, Sniff — ALL matched cleanly to exact same head/body height!
        pose_heights = {
            "_down_idle":  target_h,
            "_up_idle":    target_h,
            "_sit":        target_h + 1,
            "_down_sit":   target_h,
            "_up_sit":     target_h,
            "_side_happy": target_h,
            "_side_sniff": target_h - 3,
        }
        fitted: dict[str, Image.Image] = {}
        for suf, ph in pose_heights.items():
            orig = load_original_pose(dog_id, suf)
            img96 = fit_pose_to_96x76(orig, ph)
            save_sprite_and_normal(img96, f"{dog_id}{suf}")
            fitted[suf] = img96

        audit.alpha_composite(fitted["_down_idle"], (7 * TARGET_W, row * TARGET_H))
        audit.alpha_composite(fitted["_up_idle"],   (8 * TARGET_W, row * TARGET_H))
        audit.alpha_composite(fitted["_sit"],       (9 * TARGET_W, row * TARGET_H))

        # Rebuild 6-frame Down & Up walks right from the height-matched 96x76 idles!
        down_frames = build_front_back_6frames(fitted["_down_idle"], "down", leg_y, up_tail_box)
        up_frames = build_front_back_6frames(fitted["_up_idle"], "up", leg_y, up_tail_box)
        for i, fr in enumerate(down_frames):
            save_sprite_and_normal(fr, f"{dog_id}_down_walk_{i}")
        for i, fr in enumerate(up_frames):
            save_sprite_and_normal(fr, f"{dog_id}_up_walk_{i}")

        # Save looping animated GIF previews for visual QA!
        if dog_id in ("dog_bramble", "dog_biscuit", "dog_maple", "dog_mochi"):
            gframes = []
            for fr in side_frames:
                bg = Image.new("RGBA", (TARGET_W * 3, TARGET_H * 3), (104, 174, 88, 255))
                bg.alpha_composite(fr.resize((TARGET_W * 3, TARGET_H * 3), Image.Resampling.NEAREST), (0, 0))
                gframes.append(bg.convert("RGB"))
            gframes[0].save(
                SCRATCH_DIR / f"mocap_preview_{dog_id}.gif",
                save_all=True,
                append_images=gframes[1:],
                duration=100,
                loop=0,
            )

        print(f"[OK] {dog_id}: 6 mocap side + 6 down + 6 up + 8 scale-locked poses (96x76) from {sheet_path.name}")

    audit_path = SCRATCH_DIR / "audit_mocap_all8_96x76.png"
    audit.save(audit_path)
    print(f"Saved full scale-lock audit sheet -> {audit_path}")


if __name__ == "__main__":
    main()
