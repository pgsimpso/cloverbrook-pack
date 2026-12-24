"""
Generate crisp, zero-artifact pixel-art tail-wagging frames (*_wag_a.png & *_wag_b.png + *_n.png)
for all 8 Cloverbrook Pack dogs across all 7 static poses:
  - side_stand, sit, side_happy, down_idle, down_sit, up_idle, up_sit

Uses each dog's EXACT hand-painted tail pixels with pivot overlap & morphological gap-sealing
so tail wags are 100% cohesive with the dog's hand-painted fur and have zero seams or holes!
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
import numpy as np
from PIL import Image

PROJECT_DIR = Path(__file__).resolve().parent.parent
SPRITES_DIR = PROJECT_DIR / "public" / "assets" / "sprites"
SCRATCH_DIR = Path(os.environ.get("CLOVERBROOK_SCRATCH_DIR", PROJECT_DIR / ".scratch"))
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)


@dataclass
class TailSpec:
    # Bounding box (x0, y0, x1, y1) and rotation pivot (px, py) on 96x76 canvas
    box: tuple[int, int, int, int]
    pivot: tuple[float, float]
    angle_a: float
    angle_b: float
    dx_a: int = 0
    dx_b: int = 0


@dataclass
class DogTailConfig:
    dog_id: str
    side_stand: TailSpec
    sit: TailSpec
    side_happy: TailSpec
    up_idle: TailSpec
    up_sit: TailSpec
    # Where the peeking tail tip anchors behind the hip in front-facing down_idle / down_sit
    down_hip_y: int
    down_hip_dx: int
    # Optional existing peeking tail box to clear in down_idle/down_sit before placing oscillating tail
    down_idle_clear: tuple[int, int, int, int] | None = None
    down_sit_clear: tuple[int, int, int, int] | None = None


TAIL_CONFIGS: list[DogTailConfig] = [
    DogTailConfig(
        dog_id="dog_bramble",
        side_stand=TailSpec((12, 16, 26, 42), (25.5, 40.5), -14.0, +14.0),
        sit=TailSpec((16, 46, 32, 69), (31.0, 64.5), -15.0, +13.0),
        side_happy=TailSpec((12, 10, 27, 37), (25.0, 34.5), -17.0, +16.0),
        up_idle=TailSpec((39, 22, 57, 46), (48.0, 44.0), -14.0, +14.0, -2, +2),
        up_sit=TailSpec((42, 50, 66, 73), (52.0, 64.0), -13.0, +13.0, -2, +2),
        down_hip_y=52, down_hip_dx=14,
        down_idle_clear=(59, 30, 72, 48),
        down_sit_clear=(58, 48, 72, 68),
    ),
    DogTailConfig(
        dog_id="dog_biscuit",
        side_stand=TailSpec((10, 18, 24, 41), (22.5, 39.5), -15.0, +14.0),
        sit=TailSpec((12, 44, 29, 68), (28.0, 63.5), -15.0, +13.0),
        side_happy=TailSpec((10, 18, 24, 42), (22.5, 40.5), -18.0, +17.0),
        up_idle=TailSpec((40, 26, 56, 52), (48.0, 48.0), -15.0, +15.0, -2, +2),
        up_sit=TailSpec((42, 51, 57, 70), (48.0, 64.0), -15.0, +15.0, -2, +2),
        down_hip_y=55, down_hip_dx=14,
    ),
    DogTailConfig(
        dog_id="dog_maple",
        side_stand=TailSpec((10, 18, 25, 45), (24.5, 43.0), -14.0, +14.0),
        sit=TailSpec((12, 44, 31, 70), (30.0, 64.5), -14.0, +13.0),
        side_happy=TailSpec((10, 16, 25, 43), (23.5, 41.5), -17.0, +16.0),
        up_idle=TailSpec((38, 21, 56, 47), (47.0, 44.0), -14.0, +14.0, -2, +2),
        up_sit=TailSpec((41, 46, 61, 71), (49.0, 63.0), -14.0, +14.0, -2, +2),
        down_hip_y=53, down_hip_dx=14,
        down_sit_clear=(24, 46, 37, 68),
    ),
    DogTailConfig(
        dog_id="dog_mochi",
        side_stand=TailSpec((8, 13, 30, 38), (27.5, 36.5), -12.0, +12.0),
        sit=TailSpec((10, 43, 32, 70), (31.0, 63.5), -13.0, +12.0),
        side_happy=TailSpec((10, 15, 29, 41), (26.0, 39.5), -15.0, +15.0),
        up_idle=TailSpec((36, 24, 60, 49), (48.0, 45.0), -11.0, +11.0, -2, +2),
        up_sit=TailSpec((37, 48, 61, 72), (49.0, 64.0), -11.0, +11.0, -2, +2),
        down_hip_y=53, down_hip_dx=16,
        down_sit_clear=(60, 49, 73, 68),
    ),
    DogTailConfig(
        dog_id="dog_clover",
        side_stand=TailSpec((9, 15, 27, 43), (26.0, 41.5), -14.0, +13.0),
        sit=TailSpec((11, 39, 31, 69), (30.0, 63.0), -14.0, +12.0),
        side_happy=TailSpec((10, 15, 27, 43), (25.5, 41.5), -16.0, +16.0),
        up_idle=TailSpec((37, 25, 59, 50), (48.0, 46.0), -13.0, +13.0, -2, +2),
        up_sit=TailSpec((36, 48, 59, 72), (48.0, 64.0), -13.0, +13.0, -2, +2),
        down_hip_y=52, down_hip_dx=15,
        down_sit_clear=(24, 43, 37, 68),
    ),
    DogTailConfig(
        dog_id="dog_puddles",
        side_stand=TailSpec((10, 18, 25, 43), (23.5, 41.5), -14.0, +14.0),
        sit=TailSpec((13, 44, 29, 68), (28.0, 63.5), -15.0, +13.0),
        side_happy=TailSpec((10, 17, 24, 43), (23.0, 41.5), -17.0, +16.0),
        up_idle=TailSpec((39, 41, 60, 58), (48.0, 49.0), -13.0, +13.0, -2, +2),
        up_sit=TailSpec((42, 50, 66, 72), (51.0, 63.0), -12.0, +12.0, -2, +2),
        down_hip_y=53, down_hip_dx=15,
        down_sit_clear=(60, 49, 72, 68),
    ),
    DogTailConfig(
        dog_id="dog_pippin",
        side_stand=TailSpec((11, 18, 25, 44), (23.5, 43.0), -15.0, +14.0),
        sit=TailSpec((15, 46, 30, 69), (28.5, 64.0), -15.0, +13.0),
        side_happy=TailSpec((12, 24, 26, 48), (24.5, 46.5), -17.0, +16.0),
        up_idle=TailSpec((40, 26, 56, 47), (48.0, 45.0), -15.0, +15.0, -2, +2),
        up_sit=TailSpec((43, 52, 59, 70), (49.0, 64.0), -14.0, +14.0, -2, +2),
        down_hip_y=53, down_hip_dx=14,
        down_sit_clear=(58, 48, 70, 67),
    ),
    DogTailConfig(
        dog_id="dog_barnaby",
        side_stand=TailSpec((10, 38, 27, 56), (26.5, 44.5), -15.0, +15.0),
        sit=TailSpec((12, 49, 31, 71), (30.5, 65.5), -14.0, +13.0),
        side_happy=TailSpec((11, 17, 25, 43), (24.5, 41.5), -17.0, +16.0),
        up_idle=TailSpec((42, 38, 54, 62), (48.0, 44.0), -15.0, +15.0, -2, +2),
        up_sit=TailSpec((44, 52, 66, 73), (50.0, 64.0), -13.0, +13.0, -2, +2),
        down_hip_y=52, down_hip_dx=13,
        down_sit_clear=(25, 51, 37, 68),
    ),
]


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
    gx = ((pad[:-2, 2:] + 2.0 * pad[1:-1, 2:] + pad[2:, 2:]) - (pad[:-2, :-2] + 2.0 * pad[1:-1, :-2] + pad[2:, :-2])) * strength
    gy = ((pad[2:, :-2] + 2.0 * pad[2:, 1:-1] + pad[2:, 2:]) - (pad[:-2, :-2] + 2.0 * pad[:-2, 1:-1] + pad[:-2, 2:])) * strength
    nx, ny, nz = -gx, gy, np.ones_like(gx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz / norm * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 3] = 255
    return Image.fromarray(out, mode="RGBA")


def save_sprite_and_normal(img: Image.Image, name: str) -> None:
    img.save(SPRITES_DIR / f"{name}.png")
    bake_normal_map(img).save(SPRITES_DIR / f"{name}_n.png")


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


def seal_1px_holes(arr: np.ndarray) -> np.ndarray:
    """Fill isolated 1px transparent pinholes that can occur during nearest-neighbor rotation."""
    out = arr.copy()
    solid = out[:, :, 3] > 127
    pad = np.pad(solid, 1, mode="constant", constant_values=False)
    n_count = (
        pad[:-2, 1:-1].astype(np.int32)
        + pad[2:, 1:-1].astype(np.int32)
        + pad[1:-1, :-2].astype(np.int32)
        + pad[1:-1, 2:].astype(np.int32)
    )
    holes = (~solid) & (n_count >= 3)
    ys, xs = np.where(holes)
    for y, x in zip(ys, xs):
        nbrs = []
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < arr.shape[0] and 0 <= nx < arr.shape[1] and solid[ny, nx]:
                nbrs.append(arr[ny, nx, :3])
        if nbrs:
            out[y, x, :3] = np.mean(nbrs, axis=0).astype(np.uint8)
            out[y, x, 3] = 255
    return out


def make_side_wag_pair(src: Image.Image, spec: TailSpec) -> tuple[Image.Image, Image.Image]:
    """Rotate side-facing tail cleanly around its rump root with 2px overlap so zero crack ever opens."""
    arr = np.array(src.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    solid = arr[:, :, 3] > 127
    x0, y0, x1, y1 = spec.box

    # Tail mask (include 2px overlap into rump so rotated tail stays firmly anchored!)
    tail_mask = solid & (xx >= x0) & (xx <= x1 + 2) & (yy >= y0) & (yy <= y1)
    # Remove only the exterior tail strictly outside the rump root (x <= x1 - 1)
    cut_mask = solid & (xx >= x0) & (xx <= x1 - 1) & (yy >= y0) & (yy <= y1)

    body = arr.copy()
    body[cut_mask] = 0
    tail = np.zeros_like(arr)
    tail[tail_mask] = arr[tail_mask]
    tail_img = Image.fromarray(tail, mode="RGBA")

    out_pair: list[Image.Image] = []
    for ang, dx in ((spec.angle_a, spec.dx_a), (spec.angle_b, spec.dx_b)):
        rot = np.array(tail_img.rotate(ang, resample=Image.Resampling.NEAREST, center=spec.pivot), dtype=np.uint8)
        if dx != 0:
            rot = shift_rgba(rot, dx, 0)
        rot = seal_1px_holes(rot)
        # Composite tail BEHIND body root so rump fur/outline stays crisp and seamless!
        comp = alpha_over(rot, body)
        out_pair.append(Image.fromarray(comp, mode="RGBA"))
    return out_pair[0], out_pair[1]


def make_up_wag_pair(src: Image.Image, spec: TailSpec) -> tuple[Image.Image, Image.Image]:
    """Sway back-facing upright/curled tail left and right smoothly over inpainted rump fur."""
    arr = np.array(src.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    solid = arr[:, :, 3] > 127
    x0, y0, x1, y1 = spec.box

    tail_mask = solid & (xx >= x0) & (xx <= x1) & (yy >= y0) & (yy <= y1)
    tail = np.zeros_like(arr)
    tail[tail_mask] = arr[tail_mask]
    tail_img = Image.fromarray(tail, mode="RGBA")

    # Keep body intact behind the tail so swaying 2px left/right never leaves a black hole!
    # For pixels right along the outer boundary of the tail box, keep body underneath naturally.
    out_pair: list[Image.Image] = []
    for ang, dx in ((spec.angle_a, spec.dx_a), (spec.angle_b, spec.dx_b)):
        rot = np.array(tail_img.rotate(ang, resample=Image.Resampling.NEAREST, center=spec.pivot), dtype=np.uint8)
        if dx != 0:
            rot = shift_rgba(rot, dx, 0)
        rot = seal_1px_holes(rot)
        comp = alpha_over(arr, rot)
        out_pair.append(Image.fromarray(comp, mode="RGBA"))
    return out_pair[0], out_pair[1]


def extract_reusable_tail_sprite(side_stand: Image.Image, spec: TailSpec) -> Image.Image:
    """Extract the dog's exact hand-painted tail from side_stand to reuse for front-facing peeks!"""
    arr = np.array(side_stand.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    solid = arr[:, :, 3] > 127
    x0, y0, x1, y1 = spec.box
    m = solid & (xx >= x0) & (xx <= x1) & (yy >= y0) & (yy <= y1)
    ys, xs = np.where(m)
    if len(xs) == 0:
        return Image.new("RGBA", (12, 16), (0, 0, 0, 0))
    tail = np.zeros_like(arr)
    tail[m] = arr[m]
    crop = Image.fromarray(tail, mode="RGBA").crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    # Slightly compact so it peeks adorably behind the hip in front view
    tw, th = crop.size
    nw = max(7, int(round(tw * 0.85)))
    nh = max(9, int(round(th * 0.85)))
    return crop.resize((nw, nh), Image.Resampling.NEAREST)


def make_down_wag_pair(
    src: Image.Image,
    reusable_tail: Image.Image,
    hip_y: int,
    hip_dx: int,
    clear_box: tuple[int, int, int, int] | None,
) -> tuple[Image.Image, Image.Image]:
    """
    Create adorable front-facing wag_a (peeking left behind hip) and wag_b (peeking right behind hip)
    using the dog's OWN real hand-painted tail fur tucked behind the body!
    """
    arr = np.array(src.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    solid = arr[:, :, 3] > 127
    _, xs = np.where(solid)
    cx = int(round(float(xs.mean()))) if len(xs) > 0 else w // 2

    # Clean off static one-sided peeking tail if present so wag alternates symmetrically left <-> right!
    body = arr.copy()
    if clear_box is not None:
        yy, xx = np.mgrid[0:h, 0:w]
        x0, y0, x1, y1 = clear_box
        body[(xx >= x0) & (xx <= x1) & (yy >= y0) & (yy <= y1)] = 0

    tw, th = reusable_tail.size
    tail_left = np.array(reusable_tail.rotate(10, resample=Image.Resampling.NEAREST, expand=True), dtype=np.uint8)
    tail_right = np.array(reusable_tail.transpose(Image.Transpose.FLIP_LEFT_RIGHT).rotate(-10, resample=Image.Resampling.NEAREST, expand=True), dtype=np.uint8)

    # Place left-peeking tail strictly BEHIND body on the left hip
    c_left = np.zeros((h, w, 4), dtype=np.uint8)
    lx = max(1, cx - hip_dx - tail_left.shape[1] + 5)
    ly = max(1, min(h - tail_left.shape[0] - 2, hip_y - tail_left.shape[0] + 6))
    c_left[ly : ly + tail_left.shape[0], lx : lx + tail_left.shape[1]] = tail_left
    wag_a = Image.fromarray(alpha_over(c_left, body), mode="RGBA")

    # Place right-peeking tail strictly BEHIND body on the right hip
    c_right = np.zeros((h, w, 4), dtype=np.uint8)
    rx = min(w - tail_right.shape[1] - 1, cx + hip_dx - 5)
    ry = max(1, min(h - tail_right.shape[0] - 2, hip_y - tail_right.shape[0] + 6))
    c_right[ry : ry + tail_right.shape[0], rx : rx + tail_right.shape[1]] = tail_right
    wag_b = Image.fromarray(alpha_over(c_right, body), mode="RGBA")

    return wag_a, wag_b


def main() -> None:
    # Build audit contact sheet showing [stand_a, stand_b, sit_a, sit_b, happy_a, happy_b, down_a, down_b, up_a, up_b]
    audit = Image.new("RGBA", (96 * 10, 76 * len(TAIL_CONFIGS)), (38, 42, 50, 255))

    for row, cfg in enumerate(TAIL_CONFIGS):
        side_stand = Image.open(SPRITES_DIR / f"{cfg.dog_id}_side_stand.png").convert("RGBA")
        sit = Image.open(SPRITES_DIR / f"{cfg.dog_id}_sit.png").convert("RGBA")
        side_happy = Image.open(SPRITES_DIR / f"{cfg.dog_id}_side_happy.png").convert("RGBA")
        down_idle = Image.open(SPRITES_DIR / f"{cfg.dog_id}_down_idle.png").convert("RGBA")
        down_sit = Image.open(SPRITES_DIR / f"{cfg.dog_id}_down_sit.png").convert("RGBA")
        up_idle = Image.open(SPRITES_DIR / f"{cfg.dog_id}_up_idle.png").convert("RGBA")
        up_sit = Image.open(SPRITES_DIR / f"{cfg.dog_id}_up_sit.png").convert("RGBA")

        # Use upright happy tail for Barnaby's front-facing wag so it peeks cheerfully upward!
        tail_src_img = side_happy if cfg.dog_id == "dog_barnaby" else side_stand
        tail_src_spec = cfg.side_happy if cfg.dog_id == "dog_barnaby" else cfg.side_stand
        reusable_tail = extract_reusable_tail_sprite(tail_src_img, tail_src_spec)

        ss_a, ss_b = make_side_wag_pair(side_stand, cfg.side_stand)
        sit_a, sit_b = make_side_wag_pair(sit, cfg.sit)
        hap_a, hap_b = make_side_wag_pair(side_happy, cfg.side_happy)
        di_a, di_b = make_down_wag_pair(down_idle, reusable_tail, cfg.down_hip_y, cfg.down_hip_dx, cfg.down_idle_clear)
        ds_a, ds_b = make_down_wag_pair(down_sit, reusable_tail, cfg.down_hip_y + 9, cfg.down_hip_dx + 1, cfg.down_sit_clear)
        ui_a, ui_b = make_up_wag_pair(up_idle, cfg.up_idle)
        us_a, us_b = make_up_wag_pair(up_sit, cfg.up_sit)

        pairs = [
            ("side_stand", ss_a, ss_b),
            ("sit", sit_a, sit_b),
            ("side_happy", hap_a, hap_b),
            ("down_idle", di_a, di_b),
            ("down_sit", ds_a, ds_b),
            ("up_idle", ui_a, ui_b),
            ("up_sit", us_a, us_b),
        ]
        for suf, wa, wb in pairs:
            save_sprite_and_normal(wa, f"{cfg.dog_id}_{suf}_wag_a")
            save_sprite_and_normal(wb, f"{cfg.dog_id}_{suf}_wag_b")

        preview_cols = [ss_a, ss_b, sit_a, sit_b, hap_a, hap_b, di_a, di_b, ui_a, ui_b]
        for col, im in enumerate(preview_cols):
            audit.alpha_composite(im, (col * 96, row * 76))

        print(f"[OK] {cfg.dog_id}: 14 tail-wag frames (+ 14 normal maps)")

    out_audit = SCRATCH_DIR / "audit_all8_tail_wags.png"
    audit.save(out_audit)
    print("Saved tail wag audit sheet ->", out_audit)


if __name__ == "__main__":
    main()
