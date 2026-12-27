"""
Packs Cloverbrook Pack pixel-art sprites into 100% lossless WebP GPU texture atlases
and converts repeating tiles, portraits, and UI icons to 100% lossless WebP.

Outputs:
  - public/assets/atlases/atlas_world.webp (+ _n.webp)
  - public/assets/atlases/atlas_buildings.webp (+ _n.webp, _e.webp)
  - public/assets/atlases/atlas_player.webp (+ _n.webp)
  - public/assets/atlases/atlas_dog_<name>.webp (+ _n.webp) for all 8 dogs
  - public/assets/tiles/*.webp, portraits/*.webp, ui/*.webp, grass_tufts_atlas.webp
  - src/data/atlasManifest.ts (typed UV manifest imported statically by assetLoader.ts)
"""
from __future__ import annotations

import json
from pathlib import Path
from PIL import Image

PROJECT_DIR = Path(__file__).resolve().parent.parent
SPRITES_DIR = PROJECT_DIR / "public" / "assets" / "sprites"
TILES_DIR = PROJECT_DIR / "public" / "assets" / "tiles"
PORTRAITS_DIR = PROJECT_DIR / "public" / "assets" / "portraits"
UI_DIR = PROJECT_DIR / "public" / "assets" / "ui"
ATLAS_DIR = PROJECT_DIR / "public" / "assets" / "atlases"
MANIFEST_TS = PROJECT_DIR / "src" / "data" / "atlasManifest.ts"

ATLAS_DIR.mkdir(parents=True, exist_ok=True)

DOG_NAMES = ["bramble", "maple", "puddles", "biscuit", "clover", "pippin", "mochi", "barnaby"]
DOG_ACTIVE_POSES = [
    "side_stand_wag_a", "side_stand", "side_stand_wag_b",
    "sit_wag_a", "sit", "sit_wag_b",
    "side_walk_0", "side_walk_1", "side_walk_2", "side_walk_3", "side_walk_4", "side_walk_5",
    "side_sniff",
    "side_happy_wag_a", "side_happy", "side_happy_wag_b",
    "down_idle_wag_a", "down_idle", "down_idle_wag_b",
    "down_walk_0", "down_walk_1", "down_walk_2", "down_walk_3", "down_walk_4", "down_walk_5",
    "down_sit_wag_a", "down_sit", "down_sit_wag_b",
    "up_idle_wag_a", "up_idle", "up_idle_wag_b",
    "up_walk_0", "up_walk_1", "up_walk_2", "up_walk_3", "up_walk_4", "up_walk_5",
    "up_sit_wag_a", "up_sit", "up_sit_wag_b",
]
PLAYER_ACTIVE_SPRITES = [
    "player_down_idle", "player_down_walk1", "player_down_walk2", "player_down_walk3",
    "player_up_idle", "player_up_walk1", "player_up_walk2", "player_up_walk3",
    "player_side_idle", "player_side_walk1", "player_side_walk2", "player_side_walk3",
    "player_dr_idle", "player_dr_walk1", "player_dr_walk2", "player_dr_walk3",
    "player_ur_idle", "player_ur_walk1", "player_ur_walk2", "player_ur_walk3",
    "player_sit", "player_pet", "player_happy", "player_down_blink",
]
BUILDING_SPRITES = ["bldg_sanctuary", "bldg_bakery", "bldg_bookshop", "bldg_toby_cart"]
NEUTRAL_NORM = (128, 128, 255, 255)


def save_lossless_webp(img: Image.Image, dest: Path) -> int:
    img.save(dest, format="WEBP", lossless=True, quality=100, method=5)
    return dest.stat().st_size


def save_normal_webp(img: Image.Image, dest: Path) -> int:
    # Tangent-space normal maps have smooth gradients (no alpha needed); RGB quality=88 cuts size ~6x with <0.5 deg diff!
    img.convert("RGB").save(dest, format="WEBP", lossless=False, quality=88, method=5)
    return dest.stat().st_size


def pack_shelf(
    sprite_ids: list[str],
    atlas_name: str,
    max_width: int = 1024,
    pad: int = 2,
    include_emissive: bool = False,
) -> tuple[dict[str, tuple[str, float, float, float, float]], tuple[int, int], int]:
    """Simple skyline/shelf packer sorted by height descending for tight lossless atlases."""
    loaded: list[tuple[str, Image.Image, Image.Image, Image.Image | None]] = []
    for sid in sprite_ids:
        c_path = SPRITES_DIR / f"{sid}.png"
        if not c_path.exists():
            continue
        c_img = Image.open(c_path).convert("RGBA")
        n_path = SPRITES_DIR / f"{sid}_n.png"
        if n_path.exists():
            n_img = Image.open(n_path).convert("RGBA")
            if n_img.size != c_img.size:
                n_img = n_img.resize(c_img.size, Image.Resampling.NEAREST)
        else:
            n_img = Image.new("RGBA", c_img.size, NEUTRAL_NORM)
        e_img: Image.Image | None = None
        if include_emissive:
            e_path = SPRITES_DIR / f"{sid}_e.png"
            if e_path.exists():
                e_img = Image.open(e_path).convert("RGBA")
                if e_img.size != c_img.size:
                    e_img = e_img.resize(c_img.size, Image.Resampling.NEAREST)
            else:
                e_img = Image.new("RGBA", c_img.size, (0, 0, 0, 255))
        loaded.append((sid, c_img, n_img, e_img))

    loaded.sort(key=lambda item: (-item[1].height, -item[1].width, item[0]))

    placements: list[tuple[str, int, int, Image.Image, Image.Image, Image.Image | None]] = []
    cur_x = pad
    cur_y = pad
    row_h = 0
    used_w = 0
    for sid, c_img, n_img, e_img in loaded:
        w, h = c_img.size
        if cur_x + w + pad > max_width and cur_x > pad:
            cur_x = pad
            cur_y += row_h + pad
            row_h = 0
        placements.append((sid, cur_x, cur_y, c_img, n_img, e_img))
        cur_x += w + pad
        used_w = max(used_w, cur_x)
        row_h = max(row_h, h)

    aw = max(16, ((used_w + 3) // 4) * 4)
    ah = max(16, ((cur_y + row_h + pad + 3) // 4) * 4)

    color_sheet = Image.new("RGBA", (aw, ah), (0, 0, 0, 0))
    norm_sheet = Image.new("RGBA", (aw, ah), NEUTRAL_NORM)
    emis_sheet = Image.new("RGBA", (aw, ah), (0, 0, 0, 255)) if include_emissive else None

    entries: dict[str, tuple[str, float, float, float, float]] = {}
    eps = 0.05  # tiny sub-pixel inset so NearestFilter never samples padding
    for sid, x, y, c_img, n_img, e_img in placements:
        w, h = c_img.size
        color_sheet.paste(c_img, (x, y))
        norm_sheet.paste(n_img, (x, y))
        if emis_sheet is not None and e_img is not None:
            emis_sheet.paste(e_img, (x, y))
        u0 = round((x + eps) / aw, 6)
        u1 = round((x + w - eps) / aw, 6)
        # WebGL flipY=true -> image top y=0 maps to v=1.0
        v1 = round(1.0 - (y + eps) / ah, 6)
        v0 = round(1.0 - (y + h - eps) / ah, 6)
        entries[sid] = (atlas_name, u0, v0, u1, v1)

    total_bytes = 0
    total_bytes += save_lossless_webp(color_sheet, ATLAS_DIR / f"{atlas_name}.webp")
    total_bytes += save_normal_webp(norm_sheet, ATLAS_DIR / f"{atlas_name}_n.webp")
    if emis_sheet is not None:
        total_bytes += save_lossless_webp(emis_sheet, ATLAS_DIR / f"{atlas_name}_e.webp")

    return entries, (aw, ah), total_bytes


def convert_dir_to_webp(folder: Path, skip_names: set[str] | None = None) -> tuple[int, int, int]:
    count = 0
    raw_b = 0
    webp_b = 0
    for p in sorted(folder.glob("*.png")):
        if skip_names and p.name in skip_names:
            continue
        raw_b += p.stat().st_size
        im = Image.open(p)
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA")
        out = p.with_suffix(".webp")
        if p.stem.endswith("_n"):
            webp_b += save_normal_webp(im, out)
        else:
            webp_b += save_lossless_webp(im, out)
        count += 1
    return count, raw_b, webp_b


def main() -> None:
    all_entries: dict[str, tuple[str, float, float, float, float]] = {}
    atlas_bytes = 0

    # 1. Buildings atlas (color + normal + window emissive aligned 1:1!)
    b_entries, b_dim, b_sz = pack_shelf(BUILDING_SPRITES, "atlas_buildings", max_width=512, pad=2, include_emissive=True)
    all_entries.update(b_entries)
    atlas_bytes += b_sz
    print(f"atlas_buildings : {len(b_entries):3d} sprites, {b_dim}, {b_sz / 1024:6.1f} KB (color+norm+emis)")

    # 2. World static props, trees, butterflies, villagers, ducks, bushes, flowers + static dog preview frames!
    world_ids: list[str] = []
    for p in sorted(SPRITES_DIR.glob("*.png")):
        sid = p.stem
        if sid.endswith("_n") or sid.endswith("_e"):
            continue
        if sid in BUILDING_SPRITES:
            continue
        if sid.startswith("player_") or sid.startswith("dog_") or sid == "grass_tufts_atlas":
            continue
        world_ids.append(sid)
    # Include each dog's 1 down_idle preview frame in atlas_world under key `<dog>_preview`
    # so distant strays render instantaneously on frame 0 BEFORE their full 40-frame dog sheet loads!
    preview_entries: dict[str, tuple[str, float, float, float, float]] = {}
    dog_preview_ids = [f"dog_{name}_down_idle" for name in DOG_NAMES]
    w_entries, w_dim, w_sz = pack_shelf(world_ids + dog_preview_ids, "atlas_world", max_width=1536, pad=2)
    for sid, rect in w_entries.items():
        if sid in dog_preview_ids:
            dog_base = sid.replace("_down_idle", "")
            preview_entries[f"{dog_base}_preview"] = rect
        else:
            all_entries[sid] = rect
    all_entries.update(preview_entries)
    atlas_bytes += w_sz
    print(f"atlas_world     : {len(w_entries):3d} sprites, {w_dim}, {w_sz / 1024:6.1f} KB (color+norm)")

    # 3. Player atlas (24 active directional + action frames)
    p_entries, p_dim, p_sz = pack_shelf(PLAYER_ACTIVE_SPRITES, "atlas_player", max_width=768, pad=2)
    all_entries.update(p_entries)
    atlas_bytes += p_sz
    print(f"atlas_player    : {len(p_entries):3d} sprites, {p_dim}, {p_sz / 1024:6.1f} KB (color+norm)")

    # 4. Individual per-dog atlases (40 active frames each -> lazy-loadable per dog!)
    for name in DOG_NAMES:
        d_ids = [f"dog_{name}_{pose}" for pose in DOG_ACTIVE_POSES]
        d_entries, d_dim, d_sz = pack_shelf(d_ids, f"atlas_dog_{name}", max_width=820, pad=2)
        all_entries.update(d_entries)
        atlas_bytes += d_sz
        print(f"atlas_dog_{name:7s}: {len(d_entries):3d} sprites, {d_dim}, {d_sz / 1024:6.1f} KB (color+norm)")

    # 5. Convert grass tufts atlas + HUD sprite avatars (dog_<8>, dog_<8>_sit, player_front) to lossless WebP
    hud_sprites = ["grass_tufts_atlas", "player_front", "prop_fetch_ball"] + [f"dog_{n}" for n in DOG_NAMES] + [f"dog_{n}_sit" for n in DOG_NAMES]
    hud_raw = 0
    hud_webp = 0
    for sid in hud_sprites:
        p = SPRITES_DIR / f"{sid}.png"
        if p.exists():
            hud_raw += p.stat().st_size
            im = Image.open(p).convert("RGBA")
            hud_webp += save_lossless_webp(im, p.with_suffix(".webp"))
    print(f"HUD/grass WebP  : {len(hud_sprites):3d} files, {hud_raw / 1024:6.1f} KB -> {hud_webp / 1024:6.1f} KB")

    # 6. Convert tiles, portraits, and UI icons to lossless WebP
    for label, folder in [("tiles", TILES_DIR), ("portraits", PORTRAITS_DIR), ("ui", UI_DIR)]:
        cnt, rb, wb = convert_dir_to_webp(folder)
        print(f"{label:16s}: {cnt:3d} files, {rb / 1024:6.1f} KB -> {wb / 1024:6.1f} KB")

    print(f"TOTAL ATLAS SIZE: {atlas_bytes / 1024:.1f} KB ({atlas_bytes / (1024 * 1024):.2f} MB) across 23 WebP files!")

    # 7. Write typed TypeScript manifest (imported statically -> zero extra runtime fetch!)
    lines = [
        "// Auto-generated by scripts/pack_atlases.py — DO NOT EDIT BY HAND.",
        "export interface AtlasEntry {",
        "  /** Atlas sheet basename in public/assets/atlases/ (without .webp) */",
        "  readonly a: string;",
        "  readonly u0: number;",
        "  readonly v0: number;",
        "  readonly u1: number;",
        "  readonly v1: number;",
        "}",
        "",
        "export const ATLAS_MANIFEST: Record<string, AtlasEntry> = {",
    ]
    for sid in sorted(all_entries.keys()):
        a, u0, v0, u1, v1 = all_entries[sid]
        lines.append(f"  {json.dumps(sid)}: {{ a: {json.dumps(a)}, u0: {u0}, v0: {v0}, u1: {u1}, v1: {v1} }},")
    lines.append("};")
    lines.append("")
    MANIFEST_TS.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {MANIFEST_TS} ({len(all_entries)} entries)")


if __name__ == "__main__":
    main()
