"""
Generates a true-biomechanics 6-frame (3x2) Canine Trot/Canter Motion-Capture Pose Guide
based on Eadweard Muybridge & DeCamp sagittal-plane canine gait kinematics:
  - Forelimb: Scapula -> Humerus (elbow back) -> Radius/Ulna -> Carpus (wrist bends back on swing) -> Paw
  - Hindlimb: Pelvis -> Femur (stifle/knee forward!) -> Tibia (hock backward!) -> Metatarsus -> Paw
  - Spine: subtle organic compression/arch on gather & stretch on extension + cushioned head & wagging tail

Outputs high-clarity pose guide sheets (standard fluffy mutt + low-slung corgi) used to guide
hand-painted pixel-art sprite sheet generation so every frame has real running-dog motion,
chunky cozy proportions, locked ground baseline, and locked head/shoulder height.
"""
from __future__ import annotations

import math
import os
from pathlib import Path
from PIL import Image, ImageDraw

PROJECT_DIR = Path(__file__).resolve().parent.parent
SCRATCH_DIR = Path(os.environ.get("CLOVERBROOK_SCRATCH_DIR", PROJECT_DIR / ".scratch"))
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)


def draw_capsule(draw: ImageDraw.ImageDraw, p0: tuple[float, float], p1: tuple[float, float], r0: float, r1: float, fill: tuple[int, int, int, int]) -> None:
    x0, y0 = p0
    x1, y1 = p1
    steps = max(8, int(math.hypot(x1 - x0, y1 - y0) / 1.5))
    for i in range(steps + 1):
        t = i / steps
        x = x0 + (x1 - x0) * t
        y = y0 + (y1 - y0) * t
        r = r0 + (r1 - r0) * t
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def canine_forelimb(
    shoulder: tuple[float, float],
    phase: float,
    ground_y: float,
    leg_scale: float,
    stride_x: float,
    lift_y: float,
) -> list[tuple[float, float]]:
    """
    True 4-point canine forelimb: shoulder -> elbow -> carpus (wrist) -> paw.
    phase in [0, 1):
      0.00 = front paw reach & strike
      0.25 = mid-stance vertical weight-bearing column
      0.50 = push-off trailing behind chest
      0.75 = mid-swing folded carpus lifting smoothly forward
    """
    p = phase % 1.0
    sx, sy = shoulder
    h = (ground_y - sy) * leg_scale

    # Keyframe sagittal angles from canine trot kinematics (interpolated smoothly)
    # (elbow_dx, elbow_dy, wrist_dx, wrist_dy, paw_dx, paw_dy) as fractions of leg height h
    keys = [
        # 0: Contact / forward reach
        (-0.08, 0.34, +0.26, 0.74, +0.44, 1.00),
        # 1: Mid-stance (vertical pillar directly under shoulder)
        (-0.14, 0.36, -0.02, 0.74, +0.04, 1.00),
        # 2: Push-off / drive back
        (-0.24, 0.32, -0.34, 0.70, -0.44, 0.96),
        # 3: Early swing (carpus curls sharply back as forearm lifts!)
        (-0.18, 0.28, -0.22, 0.56, -0.44, 0.68),
        # 4: Mid swing (elbow swings forward, wrist softly tucked)
        (-0.02, 0.30, +0.16, 0.58, +0.02, 0.74),
        # 5: Late swing (reaching forward right before landing)
        (+0.02, 0.32, +0.32, 0.68, +0.44, 0.88),
    ]
    pos = p * len(keys)
    i0 = int(pos) % len(keys)
    i1 = (i0 + 1) % len(keys)
    f = pos - math.floor(pos)
    # Smooth cosine interpolation
    u = 0.5 - 0.5 * math.cos(f * math.pi)
    v = [keys[i0][j] * (1 - u) + keys[i1][j] * u for j in range(6)]

    sx_bias = stride_x / max(1.0, h * 0.44)
    elbow = (sx + v[0] * h, sy + v[1] * h)
    wrist = (sx + v[2] * h * sx_bias, sy + v[3] * h)
    paw_y = sy + v[5] * h
    if paw_y < ground_y:
        paw_y = ground_y - (ground_y - paw_y) * (lift_y / max(1.0, h * 0.32))
    paw = (sx + v[4] * h * sx_bias, min(ground_y, paw_y))
    return [shoulder, elbow, wrist, paw]


def canine_hindlimb(
    hip: tuple[float, float],
    phase: float,
    ground_y: float,
    leg_scale: float,
    stride_x: float,
    lift_y: float,
) -> list[tuple[float, float]]:
    """
    True 4-point Z-shaped canine hindlimb:
      hip -> stifle (knee forward!) -> hock (ankle backward!) -> paw
    """
    p = phase % 1.0
    hx, hy = hip
    h = (ground_y - hy) * leg_scale

    # (stifle_dx, stifle_dy, hock_dx, hock_dy, paw_dx, paw_dy)
    keys = [
        # 0: Contact / forward reach under belly (stifle forward, hock slightly back)
        (+0.26, 0.34, +0.04, 0.68, +0.26, 1.00),
        # 1: Mid-stance supporting weight
        (+0.14, 0.36, -0.14, 0.70, -0.08, 1.00),
        # 2: Powerful propulsion push-off (leg extends gracefully backward!)
        (-0.02, 0.34, -0.34, 0.66, -0.46, 0.98),
        # 3: Liftoff / early swing (hock lifts and folds up behind)
        (+0.06, 0.30, -0.26, 0.56, -0.42, 0.76),
        # 4: Mid swing (thigh pulls forward, paw clears ground cleanly)
        (+0.24, 0.28, -0.06, 0.56, -0.06, 0.74),
        # 5: Late swing (reaching forward to plant)
        (+0.30, 0.32, +0.08, 0.64, +0.24, 0.88),
    ]
    pos = p * len(keys)
    i0 = int(pos) % len(keys)
    i1 = (i0 + 1) % len(keys)
    f = pos - math.floor(pos)
    u = 0.5 - 0.5 * math.cos(f * math.pi)
    v = [keys[i0][j] * (1 - u) + keys[i1][j] * u for j in range(6)]

    sx_bias = stride_x / max(1.0, h * 0.44)
    stifle = (hx + v[0] * h, hy + v[1] * h)
    hock = (hx + v[2] * h * sx_bias, hy + v[3] * h)
    paw_y = hy + v[5] * h
    if paw_y < ground_y:
        paw_y = ground_y - (ground_y - paw_y) * (lift_y / max(1.0, h * 0.26))
    paw = (hx + v[4] * h * sx_bias, min(ground_y, paw_y))
    return [hip, stifle, hock, paw]


def build_guide_sheet(out_path: Path, corgi: bool = False) -> None:
    cw, ch = 360, 280
    sheet = Image.new("RGBA", (cw * 3, ch * 2), (245, 240, 232, 255))
    draw = ImageDraw.Draw(sheet)

    ground_y = 242.0
    body_y_base = 172.0 if corgi else 154.0
    torso_r = 40.0 if corgi else 39.0
    leg_scale = 1.0
    stride_x = 34.0 if corgi else 46.0
    lift_y = 20.0 if corgi else 28.0

    # 6 frames of a buoyant, joyful canine trot (exact diagonal pairing: FR+BL vs FL+BR!)
    # Frames 0,1,2 = first half-stride; Frames 3,4,5 = symmetric opposite half-stride!
    phases = [0 / 6, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6]
    # Natural double-beat suspension bounce across 6 frames
    bobs = [3.0, -5.0, -2.0, 3.0, -5.0, -2.0]
    labels = [
        "1: Reach & Strike (Pair A)",
        "2: Mid-Stance Lift (Pair A)",
        "3: Push-Off Drive (Pair A)",
        "4: Reach & Strike (Pair B)",
        "5: Mid-Stance Lift (Pair B)",
        "6: Push-Off Drive (Pair B)",
    ]

    for idx in range(6):
        col = idx % 3
        row = idx // 3
        ox = col * cw
        oy = row * ch

        # Cell frame & locked baseline guide
        draw.rectangle([ox, oy, ox + cw - 1, oy + ch - 1], outline=(190, 180, 168, 255), width=2)
        draw.line([(ox + 24, oy + ground_y), (ox + cw - 24, oy + ground_y)], fill=(180, 150, 120, 255), width=2)
        draw.text((ox + 12, oy + 10), labels[idx], fill=(70, 50, 40, 255))

        p = phases[idx]
        bob = bobs[idx]
        by = oy + body_y_base + bob

        hip = (ox + (120.0 if corgi else 128.0), by + 4.0)
        shoulder = (ox + (222.0 if corgi else 214.0), by + 2.0)
        head = (ox + (248.0 if corgi else 242.0), by - 46.0 + bob * 0.35)
        snout = (head[0] + 34.0, head[1] + 10.0)

        # Diagonal trot pairs:
        # Pair A = Near Front (p) + Far Back (p + 0.05)
        # Pair B = Far Front (p + 0.5) + Near Back (p + 0.55)
        fn = canine_forelimb(shoulder, p, oy + ground_y, leg_scale, stride_x, lift_y)
        bf = canine_hindlimb((hip[0] + 10, hip[1]), (p + 0.05) % 1.0, oy + ground_y, leg_scale, stride_x, lift_y)
        ff = canine_forelimb((shoulder[0] + 8, shoulder[1]), (p + 0.5) % 1.0, oy + ground_y, leg_scale, stride_x, lift_y)
        bn = canine_hindlimb(hip, (p + 0.55) % 1.0, oy + ground_y, leg_scale, stride_x, lift_y)

        far_col = (128, 118, 122, 255)
        near_col = (72, 62, 64, 255)
        body_col = (94, 82, 82, 255)
        paw_w = 11.5 if corgi else 10.5

        # Far legs (lighter cool grey so overlapping legs are unmistakable!)
        for chain in (bf, ff):
            draw_capsule(draw, chain[0], chain[1], 16, 12, far_col)
            draw_capsule(draw, chain[1], chain[2], 12, 9.5, far_col)
            draw_capsule(draw, chain[2], chain[3], 9.5, 9.0, far_col)
            draw_capsule(draw, chain[3], (chain[3][0] + 12, chain[3][1]), paw_w * 0.85, paw_w * 0.72, far_col)

        # Happy waving fluffy tail
        tail_ang = math.sin(p * 2 * math.pi) * 0.25
        tail_base = (hip[0] - 24, by - 14)
        tail_mid = (tail_base[0] - 22 * math.cos(tail_ang), tail_base[1] - 26 - 10 * math.sin(tail_ang))
        tail_tip = (tail_mid[0] - 8, tail_mid[1] - 18)
        draw_capsule(draw, tail_base, tail_mid, 14, 12, body_col)
        draw_capsule(draw, tail_mid, tail_tip, 11, 7, body_col)

        # Chunky cozy torso + chest + neck + cute round head + ears!
        draw_capsule(draw, (hip[0] - 8, by), (shoulder[0] + 8, by - 2), torso_r * 0.96, torso_r * 1.04, body_col)
        draw_capsule(draw, (shoulder[0] + 6, by - 8), head, 28, 30, body_col)
        draw.ellipse([head[0] - 34, head[1] - 32, head[0] + 34, head[1] + 32], fill=body_col)
        draw_capsule(draw, (head[0] + 16, head[1] + 6), snout, 16, 13, body_col)
        # Cute upright/bouncy ears
        ear_bob = math.sin((p - 0.15) * 4 * math.pi) * 3.0
        draw.polygon(
            [(head[0] - 18, head[1] - 22), (head[0] - 24, head[1] - 58 + ear_bob), (head[0] + 2, head[1] - 28)],
            fill=body_col,
        )
        draw.polygon(
            [(head[0] + 2, head[1] - 22), (head[0] + 10, head[1] - 54 + ear_bob), (head[0] + 22, head[1] - 24)],
            fill=far_col,
        )

        # Near legs (rich dark silhouette in foreground!)
        for chain in (bn, fn):
            draw_capsule(draw, chain[0], chain[1], 17, 13, near_col)
            draw_capsule(draw, chain[1], chain[2], 13, 10, near_col)
            draw_capsule(draw, chain[2], chain[3], 10, 9.5, near_col)
            draw_capsule(draw, chain[3], (chain[3][0] + 13, chain[3][1]), paw_w * 0.9, paw_w * 0.76, near_col)

    sheet.save(out_path)
    print(f"Saved {out_path} ({sheet.size})")


if __name__ == "__main__":
    build_guide_sheet(SCRATCH_DIR / "mocap_dog_trot_guide_3x2.png", corgi=False)
    build_guide_sheet(SCRATCH_DIR / "mocap_corgi_trot_guide_3x2.png", corgi=True)
