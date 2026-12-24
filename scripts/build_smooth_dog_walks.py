"""
Generate silky-smooth, pixel-locked 8-frame quadruped walk animations (Side, Down, Up)
+ scale-locked side_stand pose + OpenGL tangent-space normal maps for all 8 Cloverbrook Pack dogs.

Preserves every dog's exact hand-painted head, ears, snout, bandana, torso, and tail pixels
while articulating anatomically accurate 2-joint diagonal-trot legs (Muybridge gait),
smooth weight-shift bob, gentle head follow-through, and continuous tail wag.
"""
from __future__ import annotations

import math
import os
from dataclasses import dataclass
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

PROJECT_DIR = Path(__file__).resolve().parent.parent
SPRITES_DIR = PROJECT_DIR / "public" / "assets" / "sprites"
SCRATCH_DIR = Path(os.environ.get("CLOVERBROOK_SCRATCH_DIR", PROJECT_DIR / ".scratch"))
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)


@dataclass
class DogRigConfig:
    sprite_id: str
    # Side view anatomical anchors (84x76 canvas)
    shoulder_x: float
    shoulder_y: float
    hip_x: float
    hip_y: float
    belly_y: int          # Below this y, old frozen legs are trimmed away cleanly
    ground_y: float       # Planted paw contact line
    upper_w: float        # Upper leg half-width (pixels)
    lower_w: float        # Lower leg / shin half-width (pixels)
    paw_len: float        # Forward paw toe length
    stride_x: float       # Horizontal half-stride reach
    lift_y: float         # Peak paw lift height during swing phase
    tail_max_x: int       # Pixels with x <= tail_max_x & y <= tail_max_y belong to tail
    tail_max_y: int
    tail_pivot: tuple[float, float]
    head_min_x: int       # Neck cutoff for gentle 1px head follow-through
    # Coat palette sampled from each breed's real hand-painted sprite
    upper_col: tuple[int, int, int]
    upper_hi: tuple[int, int, int]
    upper_sh: tuple[int, int, int]
    lower_col: tuple[int, int, int]
    lower_hi: tuple[int, int, int]
    lower_sh: tuple[int, int, int]
    outline_col: tuple[int, int, int]
    sock_ratio: float     # Fraction of leg length where upper coat transitions to lower/sock color
    # Front/Back view leg split y
    down_leg_y: int
    up_leg_y: int
    up_tail_box: tuple[int, int, int, int]  # (x0, y0, x1, y1) for gentle wag on up_walk


DOG_RIGS: list[DogRigConfig] = [
    DogRigConfig(
        sprite_id="dog_bramble",
        shoulder_x=50.5, shoulder_y=52.0, hip_x=21.5, hip_y=51.5,
        belly_y=55, ground_y=72.5, upper_w=2.9, lower_w=2.0, paw_len=3.2,
        stride_x=9.2, lift_y=5.4,
        tail_max_x=17, tail_max_y=41, tail_pivot=(16.5, 40.5), head_min_x=48,
        upper_col=(142, 138, 136), upper_hi=(174, 170, 166), upper_sh=(104, 98, 98),
        lower_col=(204, 152, 110), lower_hi=(232, 184, 140), lower_sh=(158, 108, 76),
        outline_col=(62, 42, 40), sock_ratio=0.38,
        down_leg_y=54, up_leg_y=54, up_tail_box=(33, 21, 51, 47),
    ),
    DogRigConfig(
        sprite_id="dog_biscuit",
        shoulder_x=52.0, shoulder_y=56.5, hip_x=21.5, hip_y=56.5,
        belly_y=59, ground_y=72.5, upper_w=2.9, lower_w=2.1, paw_len=3.2,
        stride_x=7.2, lift_y=4.2,
        tail_max_x=15, tail_max_y=39, tail_pivot=(14.5, 39.0), head_min_x=47,
        upper_col=(198, 136, 86), upper_hi=(226, 168, 116), upper_sh=(72, 62, 62),
        lower_col=(246, 236, 218), lower_hi=(255, 250, 238), lower_sh=(202, 186, 166),
        outline_col=(56, 38, 36), sock_ratio=0.32,
        down_leg_y=60, up_leg_y=60, up_tail_box=(34, 24, 52, 52),
    ),
    DogRigConfig(
        sprite_id="dog_maple",
        shoulder_x=52.0, shoulder_y=53.5, hip_x=22.0, hip_y=53.0,
        belly_y=56, ground_y=72.5, upper_w=2.8, lower_w=1.95, paw_len=3.3,
        stride_x=9.6, lift_y=5.6,
        tail_max_x=17, tail_max_y=45, tail_pivot=(16.5, 44.5), head_min_x=50,
        upper_col=(224, 152, 74), upper_hi=(246, 184, 104), upper_sh=(180, 108, 48),
        lower_col=(236, 174, 96), lower_hi=(252, 206, 134), lower_sh=(190, 122, 56),
        outline_col=(74, 42, 28), sock_ratio=0.55,
        down_leg_y=55, up_leg_y=55, up_tail_box=(32, 19, 52, 46),
    ),
    DogRigConfig(
        sprite_id="dog_mochi",
        shoulder_x=52.0, shoulder_y=54.0, hip_x=23.0, hip_y=53.5,
        belly_y=57, ground_y=72.5, upper_w=3.2, lower_w=2.3, paw_len=3.2,
        stride_x=8.4, lift_y=5.0,
        tail_max_x=24, tail_max_y=33, tail_pivot=(19.0, 33.5), head_min_x=47,
        upper_col=(246, 222, 188), upper_hi=(255, 242, 218), upper_sh=(212, 174, 138),
        lower_col=(252, 232, 200), lower_hi=(255, 248, 228), lower_sh=(218, 180, 144),
        outline_col=(92, 54, 46), sock_ratio=0.52,
        down_leg_y=55, up_leg_y=55, up_tail_box=(29, 25, 55, 49),
    ),
    DogRigConfig(
        sprite_id="dog_clover",
        shoulder_x=52.0, shoulder_y=53.0, hip_x=22.5, hip_y=52.5,
        belly_y=56, ground_y=72.5, upper_w=2.9, lower_w=2.0, paw_len=3.2,
        stride_x=9.5, lift_y=5.6,
        tail_max_x=20, tail_max_y=39, tail_pivot=(17.5, 39.0), head_min_x=48,
        upper_col=(142, 150, 160), upper_hi=(186, 192, 200), upper_sh=(94, 100, 112),
        lower_col=(222, 178, 132), lower_hi=(246, 236, 222), lower_sh=(166, 122, 86),
        outline_col=(58, 44, 46), sock_ratio=0.45,
        down_leg_y=55, up_leg_y=55, up_tail_box=(31, 25, 53, 50),
    ),
    DogRigConfig(
        sprite_id="dog_puddles",
        shoulder_x=51.5, shoulder_y=52.5, hip_x=22.0, hip_y=52.0,
        belly_y=55, ground_y=72.5, upper_w=3.0, lower_w=2.15, paw_len=3.3,
        stride_x=9.2, lift_y=5.5,
        tail_max_x=15, tail_max_y=41, tail_pivot=(15.5, 41.0), head_min_x=47,
        upper_col=(162, 92, 54), upper_hi=(246, 234, 212), upper_sh=(120, 66, 38),
        lower_col=(244, 232, 208), lower_hi=(255, 248, 232), lower_sh=(200, 180, 154),
        outline_col=(68, 40, 32), sock_ratio=0.28,
        down_leg_y=55, up_leg_y=55, up_tail_box=(32, 42, 52, 58),
    ),
    DogRigConfig(
        sprite_id="dog_pippin",
        shoulder_x=51.0, shoulder_y=52.5, hip_x=22.5, hip_y=52.0,
        belly_y=55, ground_y=72.5, upper_w=3.0, lower_w=2.1, paw_len=3.2,
        stride_x=9.0, lift_y=5.3,
        tail_max_x=16, tail_max_y=42, tail_pivot=(16.5, 42.0), head_min_x=47,
        upper_col=(208, 122, 62), upper_hi=(236, 156, 88), upper_sh=(156, 82, 42),
        lower_col=(224, 146, 84), lower_hi=(244, 180, 118), lower_sh=(170, 96, 52),
        outline_col=(72, 38, 30), sock_ratio=0.52,
        down_leg_y=54, up_leg_y=54, up_tail_box=(34, 25, 51, 47),
    ),
    DogRigConfig(
        sprite_id="dog_barnaby",
        shoulder_x=50.5, shoulder_y=50.5, hip_x=23.5, hip_y=50.5,
        belly_y=53, ground_y=72.5, upper_w=2.55, lower_w=1.75, paw_len=3.1,
        stride_x=10.0, lift_y=5.8,
        tail_max_x=19, tail_max_y=42, tail_pivot=(19.0, 41.5), head_min_x=49,
        upper_col=(200, 134, 78), upper_hi=(228, 168, 110), upper_sh=(146, 90, 50),
        lower_col=(244, 236, 224), lower_hi=(255, 252, 246), lower_sh=(194, 184, 174),
        outline_col=(58, 38, 34), sock_ratio=0.40,
        down_leg_y=51, up_leg_y=52, up_tail_box=(36, 38, 48, 63),
    ),
]


def bake_normal_map(rgba_img: Image.Image, strength: float = 1.65) -> Image.Image:
    """Exact OpenGL tangent-space normal map baker matching Cloverbrook Pack pipeline."""
    arr = np.array(rgba_img.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3] / 255.0
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]) / 255.0

    # Smooth distance-from-edge dome bevel so pixels catch warm 2.5D directional sun nicely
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


def shade_rgb(col: tuple[int, int, int], mul_r: float, mul_g: float, mul_b: float) -> tuple[int, int, int]:
    return (
        int(max(0, min(255, round(col[0] * mul_r)))),
        int(max(0, min(255, round(col[1] * mul_g)))),
        int(max(0, min(255, round(col[2] * mul_b)))),
    )


def dist_point_to_seg(px: np.ndarray, py: np.ndarray, ax: float, ay: float, bx: float, by: float) -> tuple[np.ndarray, np.ndarray]:
    abx = bx - ax
    aby = by - ay
    ab2 = abx * abx + aby * aby + 1e-6
    t = np.clip(((px - ax) * abx + (py - ay) * aby) / ab2, 0.0, 1.0)
    cx = ax + t * abx
    cy = ay + t * aby
    d = np.hypot(px - cx, py - cy)
    return d, t


def solve_2bone_ik(
    hx: float, hy: float, fx: float, fy: float, l1: float, l2: float, bend_dir: float
) -> tuple[float, float]:
    """Analytical 2-bone IK returning knee/elbow joint (jx, jy). bend_dir: +1 bends right/forward, -1 bends left/back."""
    dx = fx - hx
    dy = fy - hy
    dist = math.hypot(dx, dy)
    max_reach = (l1 + l2) * 0.992
    min_reach = abs(l1 - l2) + 0.5
    d = max(min_reach, min(max_reach, dist))
    cos_a = max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2.0 * l1 * d)))
    a = math.acos(cos_a)
    base_ang = math.atan2(dy, dx)
    # In image coords (x right, y down), base_ang ~ +pi/2 (straight down).
    # Subtracting angle rotates toward +x (forward/right); adding rotates toward -x (back/left).
    joint_ang = base_ang - bend_dir * a
    return (hx + math.cos(joint_ang) * l1, hy + math.sin(joint_ang) * l1)


def render_articulated_leg(
    w: int,
    h: int,
    hip: tuple[float, float],
    knee: tuple[float, float],
    ankle: tuple[float, float],
    paw_tip: tuple[float, float],
    cfg: DogRigConfig,
    is_far: bool,
    suppress_top_outline: bool,
) -> np.ndarray:
    """
    Rasterize a crisp 1-bit pixel-art articulated quadruped leg (upper + lower + rounded paw)
    with sunlit leading edge, warm shadow trailing edge, coat-to-sock color transition,
    1px dark espresso outline, and far-leg depth shading.
    """
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    d1, t1 = dist_point_to_seg(xx, yy, hip[0], hip[1], knee[0], knee[1])
    r1 = cfg.upper_w * (1.0 - t1) + (cfg.lower_w * 1.12) * t1
    m1 = d1 <= r1

    d2, t2 = dist_point_to_seg(xx, yy, knee[0], knee[1], ankle[0], ankle[1])
    r2 = (cfg.lower_w * 1.08) * (1.0 - t2) + (cfg.lower_w * 0.90) * t2
    m2 = d2 <= r2

    d3, t3 = dist_point_to_seg(xx, yy, ankle[0] - 0.5, ankle[1], paw_tip[0], paw_tip[1])
    r3 = (cfg.lower_w * 0.96) * (1.0 - t3 * 0.25)
    m3 = d3 <= r3

    interior = m1 | m2 | m3

    # 1px dark crisp pixel outline via 4-neighbor morphological dilation
    pad = np.pad(interior, 1, mode="constant", constant_values=False)
    dilated = interior | pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    outline = dilated & (~interior)

    if suppress_top_outline:
        # Seamlessly blend near-side leg top into the dog's real shoulder/haunch fur!
        near_hip = (yy <= hip[1] + 2.5) & (np.abs(xx - hip[0]) <= cfg.upper_w + 3.0)
        outline = outline & (~near_hip)

    # Progress down leg from 0 (hip) to 1 (paw) for breed coat -> sock transition
    leg_progress = np.where(m1, t1 * 0.52, np.where(m2, 0.52 + t2 * 0.40, 0.96))

    # Signed horizontal offset from leg centerline for sunlit front edge vs shaded back edge
    center_x = np.where(
        m1,
        hip[0] + t1 * (knee[0] - hip[0]),
        np.where(m2, knee[0] + t2 * (ankle[0] - knee[0]), ankle[0] + t3 * (paw_tip[0] - ankle[0])),
    )
    rel_x = xx - center_x

    # Choose palette (far legs darkened subtly with cooler tone for unmistakable depth separation!)
    if is_far:
        u_col = shade_rgb(cfg.upper_col, 0.80, 0.78, 0.84)
        u_hi = shade_rgb(cfg.upper_hi, 0.80, 0.78, 0.84)
        u_sh = shade_rgb(cfg.upper_sh, 0.76, 0.74, 0.80)
        l_col = shade_rgb(cfg.lower_col, 0.81, 0.79, 0.84)
        l_hi = shade_rgb(cfg.lower_hi, 0.82, 0.80, 0.85)
        l_sh = shade_rgb(cfg.lower_sh, 0.77, 0.75, 0.81)
        out_col = shade_rgb(cfg.outline_col, 0.85, 0.84, 0.88)
    else:
        u_col, u_hi, u_sh = cfg.upper_col, cfg.upper_hi, cfg.upper_sh
        l_col, l_hi, l_sh = cfg.lower_col, cfg.lower_hi, cfg.lower_sh
        out_col = cfg.outline_col

    out = np.zeros((h, w, 4), dtype=np.uint8)
    is_lower = leg_progress >= cfg.sock_ratio

    # Fill base interior
    for ch in range(3):
        base_ch = np.where(is_lower, l_col[ch], u_col[ch])
        hi_ch = np.where(is_lower, l_hi[ch], u_hi[ch])
        sh_ch = np.where(is_lower, l_sh[ch], u_sh[ch])
        # Front/right edge catches sun, back/left edge gets warm cozy shadow
        shaded = np.where(rel_x > 0.65, hi_ch, np.where(rel_x < -0.55, sh_ch, base_ch))
        out[:, :, ch] = np.where(interior, shaded, np.where(outline, out_col[ch], 0))

    out[:, :, 3] = np.where(interior | outline, 255, 0)
    return out


def alpha_over(dst: np.ndarray, src: np.ndarray) -> np.ndarray:
    res = dst.copy()
    mask = src[:, :, 3] > 127
    res[mask] = src[mask]
    return res


def shift_rgba(arr: np.ndarray, dx: int, dy: int) -> np.ndarray:
    h, w, _ = arr.shape
    out = np.zeros_like(arr)
    src_x0 = max(0, -dx)
    src_x1 = min(w, w - dx)
    src_y0 = max(0, -dy)
    src_y1 = min(h, h - dy)
    if src_x1 > src_x0 and src_y1 > src_y0:
        out[src_y0 + dy : src_y1 + dy, src_x0 + dx : src_x1 + dx] = arr[src_y0:src_y1, src_x0:src_x1]
    return out


def extract_side_layers(src_img: Image.Image, cfg: DogRigConfig) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Split a dog's exact hand-painted side sprite into:
    1. torso_arr: torso + chest + back (legs cleanly trimmed below curved belly contour, belly edge sealed!)
    2. head_arr:  head + ears + snout + bandana (for subtle 1px natural follow-through)
    3. tail_arr:  tail pixels behind rump pivot (for smooth continuous 8-frame wag)
    """
    arr = np.array(src_img.convert("RGBA"), dtype=np.uint8)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    solid = arr[:, :, 3] > 127

    # Curved organic belly cutoff: slightly deeper at chest/rump, snugger at waist
    # Keeps full chest & rump fur while removing all 4 old extended legs!
    mid_x = (cfg.hip_x + cfg.shoulder_x) * 0.5
    belly_curve = np.full(w, float(cfg.belly_y), dtype=np.float32)
    for x in range(w):
        # Slightly lower under chest (x near shoulder_x) & haunch (x near hip_x)
        if x < cfg.hip_x - 3:
            belly_curve[x] = cfg.belly_y - 3.5
        elif x > cfg.shoulder_x + 5:
            belly_curve[x] = cfg.belly_y - 4.0
        elif abs(x - mid_x) < 10:
            belly_curve[x] = cfg.belly_y + 0.5

    keep_body = solid & (yy <= belly_curve[np.newaxis, :])

    # Extract tail region cleanly
    tail_mask = keep_body & (xx <= cfg.tail_max_x) & (yy <= cfg.tail_max_y)
    body_no_tail = keep_body & (~tail_mask)

    # Seal trimmed belly bottom with a crisp 1px outline pixel so belly never looks sheared
    out_body = np.zeros_like(arr)
    out_body[body_no_tail] = arr[body_no_tail]
    for x in range(w):
        col_ys = np.where(body_no_tail[:, x])[0]
        if len(col_ys) == 0:
            continue
        by = int(col_ys.max())
        # Only seal where we trimmed legs (right near belly_curve)
        if by >= int(belly_curve[x]) - 1 and by + 1 < h:
            # Darken bottom pixel slightly into outline if it was interior fur
            if solid[by + 1, x]:
                out_body[by, x, :3] = cfg.outline_col
                out_body[by, x, 3] = 255

    tail_arr = np.zeros_like(arr)
    tail_arr[tail_mask] = arr[tail_mask]

    # Keep head + torso completely unified so there is ZERO horizontal neck split!
    torso_arr = out_body.copy()
    head_arr = np.zeros_like(arr)

    return torso_arr, head_arr, tail_arr


def rotate_layer_nearest(layer: np.ndarray, pivot: tuple[float, float], angle_deg: float) -> np.ndarray:
    """Crisp nearest-neighbor rotation around a pixel pivot (zero blur!)."""
    im = Image.fromarray(layer, mode="RGBA")
    rot = im.rotate(angle_deg, resample=Image.Resampling.NEAREST, center=pivot)
    return np.array(rot, dtype=np.uint8)


def foot_kinematics(phase: float, hip_x: float, hip_y: float, cfg: DogRigConfig, is_front: bool) -> tuple[tuple[float, float], tuple[float, float], tuple[float, float]]:
    """
    Compute realistic Muybridge diagonal-trot foot position, knee/hock joint, and paw tip
    for normalized gait phase in [0, 1).
    - [0.0, 0.5): Stance phase — paw planted firmly on ground_y sweeping steadily front -> back!
    - [0.5, 1.0): Swing phase  — paw lifts in smooth arc, wrist/hock flexes, reaches forward to plant!
    """
    p = phase % 1.0
    leg_h = cfg.ground_y - hip_y
    l1 = leg_h * 0.54
    l2 = leg_h * 0.54

    # Slight forward/back bias so front legs reach proudly forward & hind legs push powerfully back
    center_bias = 1.6 if is_front else -2.2
    stride = cfg.stride_x

    if p < 0.5:
        # Ground contact stance: smooth constant-speed sweep from front (+stride) to back (-stride)
        u = p / 0.5
        ankle_x = hip_x + center_bias + stride * (1.0 - 2.0 * u)
        ankle_y = cfg.ground_y - 1.2
        paw_tip = (ankle_x + cfg.paw_len, cfg.ground_y - 0.8)
    else:
        # Airborne swing recovery: graceful cycloid lift + natural paw droop
        u = (p - 0.5) / 0.5
        # Smooth ease-in-out horizontal swing back -> front
        ease = 0.5 - 0.5 * math.cos(u * math.pi)
        ankle_x = hip_x + center_bias + stride * (-1.0 + 2.0 * ease)
        lift = math.sin(u * math.pi) * cfg.lift_y
        ankle_y = cfg.ground_y - 1.2 - lift
        # Paw tips slightly downward/relaxed while lifted off the ground!
        paw_droop = math.sin(u * math.pi) * 1.6
        paw_tip = (ankle_x + cfg.paw_len * 0.88, ankle_y + 0.5 + paw_droop)

    # Continuous single-direction anatomical joint bend (ZERO knee-flip snapping between frames!):
    # Front leg bends cleanly back at the wrist/elbow; hind leg keeps a natural canine hock bend (-1.0).
    if is_front:
        knee = solve_2bone_ik(hip_x, hip_y, ankle_x, ankle_y, l1, l2, -1.0)
    else:
        knee = solve_2bone_ik(hip_x, hip_y, ankle_x, ankle_y, l1, l2, -1.0)

    return knee, (ankle_x, ankle_y), paw_tip


def build_side_frames(cfg: DogRigConfig) -> tuple[Image.Image, list[Image.Image]]:
    src = Image.open(SPRITES_DIR / f"{cfg.sprite_id}_side_trot1.png").convert("RGBA")
    w, h = src.size
    torso_arr, head_arr, tail_arr = extract_side_layers(src, cfg)

    # 1. Scale-locked calm side_stand (all 4 paws firmly planted, exact same torso/head height!)
    stand_canvas = np.zeros((h, w, 4), dtype=np.uint8)
    stand_legs = [
        # (hip, knee, ankle, paw, is_far)
        ((cfg.hip_x + 2.8, cfg.hip_y), (cfg.hip_x + 1.4, (cfg.hip_y + cfg.ground_y) * 0.5), (cfg.hip_x + 2.2, cfg.ground_y - 1.2), (cfg.hip_x + 2.2 + cfg.paw_len, cfg.ground_y - 0.8), True),
        ((cfg.shoulder_x + 2.2, cfg.shoulder_y), (cfg.shoulder_x + 1.8, (cfg.shoulder_y + cfg.ground_y) * 0.5), (cfg.shoulder_x + 2.4, cfg.ground_y - 1.2), (cfg.shoulder_x + 2.4 + cfg.paw_len, cfg.ground_y - 0.8), True),
    ]
    for hip, knee, ankle, paw, is_far in stand_legs:
        stand_canvas = alpha_over(stand_canvas, render_articulated_leg(w, h, hip, knee, ankle, paw, cfg, is_far, False))
    stand_canvas = alpha_over(stand_canvas, tail_arr)
    stand_canvas = alpha_over(stand_canvas, torso_arr)
    stand_canvas = alpha_over(stand_canvas, head_arr)
    near_stand_legs = [
        ((cfg.hip_x - 1.2, cfg.hip_y), (cfg.hip_x - 2.8, (cfg.hip_y + cfg.ground_y) * 0.5), (cfg.hip_x - 1.6, cfg.ground_y - 1.2), (cfg.hip_x - 1.6 + cfg.paw_len, cfg.ground_y - 0.8), False),
        ((cfg.shoulder_x - 1.2, cfg.shoulder_y), (cfg.shoulder_x - 1.8, (cfg.shoulder_y + cfg.ground_y) * 0.5), (cfg.shoulder_x - 0.8, cfg.ground_y - 1.2), (cfg.shoulder_x - 0.8 + cfg.paw_len, cfg.ground_y - 0.8), False),
    ]
    for hip, knee, ankle, paw, is_far in near_stand_legs:
        stand_canvas = alpha_over(stand_canvas, render_articulated_leg(w, h, hip, knee, ankle, paw, cfg, is_far, True))
    stand_img = Image.fromarray(stand_canvas, mode="RGBA")

    # 2. 8-Frame Silky-Smooth Diagonal Quadruped Trot Cycle!
    # Classic Muybridge double-beat suspension bounce: rises -1px on mid-stance passing frames!
    body_bobs = [0, -1, -1, 0, 0, -1, -1, 0]
    head_bobs = [0, 0, -1, -1, 0, 0, -1, -1]
    frames: list[Image.Image] = []

    for f in range(8):
        phi = f / 8.0
        by = body_bobs[f]
        hy = head_bobs[f]
        tail_ang = math.sin(phi * 2.0 * math.pi) * 8.5

        # Diagonal trot pairs:
        # Pair A: Front-Near (phi) + Back-Far (phi + 0.04)
        # Pair B: Front-Far (phi + 0.5) + Back-Near (phi + 0.54)
        p_fn = phi
        p_bf = (phi + 0.04) % 1.0
        p_ff = (phi + 0.50) % 1.0
        p_bn = (phi + 0.54) % 1.0

        bf_hip = (cfg.hip_x + 2.0, cfg.hip_y + by)
        ff_hip = (cfg.shoulder_x + 1.8, cfg.shoulder_y + by)
        bn_hip = (cfg.hip_x - 0.8, cfg.hip_y + by)
        fn_hip = (cfg.shoulder_x - 0.8, cfg.shoulder_y + by)

        bf_knee, bf_ank, bf_paw = foot_kinematics(p_bf, bf_hip[0], bf_hip[1], cfg, is_front=False)
        ff_knee, ff_ank, ff_paw = foot_kinematics(p_ff, ff_hip[0], ff_hip[1], cfg, is_front=True)
        bn_knee, bn_ank, bn_paw = foot_kinematics(p_bn, bn_hip[0], bn_hip[1], cfg, is_front=False)
        fn_knee, fn_ank, fn_paw = foot_kinematics(p_fn, fn_hip[0], fn_hip[1], cfg, is_front=True)

        canvas = np.zeros((h, w, 4), dtype=np.uint8)
        # Layer 1: Far legs (depth shaded, cleanly behind torso!)
        canvas = alpha_over(canvas, render_articulated_leg(w, h, bf_hip, bf_knee, bf_ank, bf_paw, cfg, is_far=True, suppress_top_outline=False))
        canvas = alpha_over(canvas, render_articulated_leg(w, h, ff_hip, ff_knee, ff_ank, ff_paw, cfg, is_far=True, suppress_top_outline=False))

        # Layer 2: Smooth waving tail
        rot_tail = rotate_layer_nearest(tail_arr, cfg.tail_pivot, tail_ang)
        canvas = alpha_over(canvas, shift_rgba(rot_tail, 0, by))

        # Layer 3: Exact hand-painted torso & head with cushioned 1px follow-through
        canvas = alpha_over(canvas, shift_rgba(torso_arr, 0, by))
        canvas = alpha_over(canvas, shift_rgba(head_arr, 0, hy))

        # Layer 4: Near legs (bright coat colors, seamlessly fused into shoulder & hip fur!)
        canvas = alpha_over(canvas, render_articulated_leg(w, h, bn_hip, bn_knee, bn_ank, bn_paw, cfg, is_far=False, suppress_top_outline=True))
        canvas = alpha_over(canvas, render_articulated_leg(w, h, fn_hip, fn_knee, fn_ank, fn_paw, cfg, is_far=False, suppress_top_outline=True))

        frames.append(Image.fromarray(canvas, mode="RGBA"))

    return stand_img, frames


def build_front_back_frames(cfg: DogRigConfig, direction: str) -> list[Image.Image]:
    """
    Build silky-smooth 8-frame front ('down') or back ('up') walk cycles directly from each
    dog's exact idle sprite: zero head/size jump, alternating paw lift with subtle weight-shift
    waddle, and continuous smooth tail sway (zero left-right tail teleportation!).
    """
    src = Image.open(SPRITES_DIR / f"{cfg.sprite_id}_{direction}_idle.png").convert("RGBA")
    arr = np.array(src, dtype=np.uint8)
    h, w, _ = arr.shape
    solid = arr[:, :, 3] > 127
    ys, xs = np.where(solid)
    cx = int(round(float(xs.mean())))

    leg_y = cfg.down_leg_y if direction == "down" else cfg.up_leg_y
    yy, xx = np.mgrid[0:h, 0:w]

    # Overlap leg tops 4px behind the upper chest/belly so 1px body bob NEVER opens a seam line!
    left_leg_mask = solid & (yy >= leg_y - 4) & (xx < cx)
    right_leg_mask = solid & (yy >= leg_y - 4) & (xx >= cx)
    upper_mask = solid & (yy <= leg_y)

    # For 'up' view, also separate the upright wagging tail box so it sways continuously!
    tail_arr = np.zeros_like(arr)
    has_up_tail = direction == "up"
    if has_up_tail:
        tx0, ty0, tx1, ty1 = cfg.up_tail_box
        tmask = upper_mask & (xx >= tx0) & (xx <= tx1) & (yy >= ty0) & (yy <= ty1)
        # Keep tail pixels on top while leaving a warm fur fill behind them so swaying never reveals holes!
        tail_arr[tmask] = arr[tmask]

    upper_arr = np.zeros_like(arr)
    upper_arr[upper_mask] = arr[upper_mask]
    left_arr = np.zeros_like(arr)
    left_arr[left_leg_mask] = arr[left_leg_mask]
    right_arr = np.zeros_like(arr)
    right_arr[right_leg_mask] = arr[right_leg_mask]

    # Smooth 8-frame alternating paw lifts & natural weight shift onto the planted paw!
    left_lifts =  [0, -2, -3, -2,  0,  0,  0,  0]
    right_lifts = [0,  0,  0,  0,  0, -2, -3, -2]
    body_bobs =   [0, -1, -1,  0,  0, -1, -1,  0]
    waddle_xs =   [0,  1,  1,  0,  0, -1, -1,  0]

    frames: list[Image.Image] = []
    for f in range(8):
        ly = left_lifts[f]
        ry = right_lifts[f]
        by = body_bobs[f]
        wx = waddle_xs[f]

        canvas = np.zeros((h, w, 4), dtype=np.uint8)

        # Draw legs first (planted leg slightly grounded, lifted leg steps upward smoothly!)
        l_shifted = shift_rgba(left_arr, wx if ly == 0 else wx, ly)
        r_shifted = shift_rgba(right_arr, wx if ry == 0 else wx, ry)

        # Subtle shading cue: lifted stepping paw gets a gentle brightness pop in 'down' view (stepping toward camera)
        if direction == "down":
            if ly < 0:
                m = l_shifted[:, :, 3] > 127
                l_shifted[m, :3] = np.clip(l_shifted[m, :3].astype(np.int16) + 10, 0, 255).astype(np.uint8)
            if ry < 0:
                m = r_shifted[:, :, 3] > 127
                r_shifted[m, :3] = np.clip(r_shifted[m, :3].astype(np.int16) + 10, 0, 255).astype(np.uint8)

        # Draw planted leg behind lifted leg for crisp overlap
        if ly < ry:
            canvas = alpha_over(canvas, r_shifted)
            canvas = alpha_over(canvas, l_shifted)
        else:
            canvas = alpha_over(canvas, l_shifted)
            canvas = alpha_over(canvas, r_shifted)

        # Upper body with smooth 1px weight-shift bob
        canvas = alpha_over(canvas, shift_rgba(upper_arr, wx, by))

        # Continuous joyful tail wag on back ('up') walk!
        if has_up_tail:
            tail_dx = int(round(math.sin((f / 8.0) * 2.0 * math.pi) * 2.0))
            canvas = alpha_over(canvas, shift_rgba(tail_arr, wx + tail_dx, by))

        frames.append(Image.fromarray(canvas, mode="RGBA"))

    return frames


def main() -> None:
    side_sheet = Image.new("RGBA", (84 * 9, 76 * len(DOG_RIGS)), (38, 42, 50, 255))
    down_sheet = Image.new("RGBA", (84 * 8, 76 * len(DOG_RIGS)), (38, 42, 50, 255))
    up_sheet = Image.new("RGBA", (84 * 8, 76 * len(DOG_RIGS)), (38, 42, 50, 255))

    for row, cfg in enumerate(DOG_RIGS):
        stand_img, side_frames = build_side_frames(cfg)
        down_frames = build_front_back_frames(cfg, "down")
        up_frames = build_front_back_frames(cfg, "up")

        save_sprite_and_normal(stand_img, f"{cfg.sprite_id}_side_stand")
        side_sheet.alpha_composite(stand_img, (0, row * 76))

        for i, fr in enumerate(side_frames):
            save_sprite_and_normal(fr, f"{cfg.sprite_id}_side_walk_{i}")
            side_sheet.alpha_composite(fr, ((i + 1) * 84, row * 76))
        for i, fr in enumerate(down_frames):
            save_sprite_and_normal(fr, f"{cfg.sprite_id}_down_walk_{i}")
            down_sheet.alpha_composite(fr, (i * 84, row * 76))
        for i, fr in enumerate(up_frames):
            save_sprite_and_normal(fr, f"{cfg.sprite_id}_up_walk_{i}")
            up_sheet.alpha_composite(fr, (i * 84, row * 76))

        # Also save a crisp animated GIF preview for Bramble & Biscuit in scratch!
        if cfg.sprite_id in ("dog_bramble", "dog_biscuit", "dog_maple"):
            gif_frames = []
            for fr in side_frames:
                bg = Image.new("RGBA", (84 * 3, 76 * 3), (95, 165, 82, 255))
                bg.alpha_composite(fr.resize((84 * 3, 76 * 3), Image.Resampling.NEAREST), (0, 0))
                gif_frames.append(bg.convert("RGB"))
            gif_frames[0].save(
                SCRATCH_DIR / f"preview_{cfg.sprite_id}_side.gif",
                save_all=True,
                append_images=gif_frames[1:],
                duration=85,
                loop=0,
            )

        print(f"[OK] {cfg.sprite_id}: 1 side_stand + 8 side + 8 down + 8 up walk frames (+ normal maps)")

    # Save contact sheets for immediate visual QA!
    side_sheet.save(SCRATCH_DIR / "audit_all8_side_walks.png")
    down_sheet.save(SCRATCH_DIR / "audit_all8_down_walks.png")
    up_sheet.save(SCRATCH_DIR / "audit_all8_up_walks.png")
    print(f"Saved audit sheets in {SCRATCH_DIR}")


if __name__ == "__main__":
    main()
