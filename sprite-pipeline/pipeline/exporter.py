"""Sprite sheet assembler and Phaser 3 JSON Atlas / Animation / Silhouette exporter."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from .fighter_renderer import ANIMATION_SPEC, CharacterSpec, FighterPalette
from .palette import RGBA
from .pixel_canvas import make_silhouette


@dataclass
class ExportedCharacter:
    char_id: str
    name: str
    frame_size: int
    sheet_png: Path
    sheet_json: Path
    silhouette_png: Path
    silhouette_json: Path
    preview_png: Path | None
    phaser_anims: list[dict[str, Any]]
    summary: dict[str, Any]


def _assemble_sheet_and_atlas(
    prefix: str,
    image_filename: str,
    frames_by_state: dict[str, list[Image.Image]],
    frame_size: int,
    texture_key: str,
) -> tuple[Image.Image, dict[str, Any], list[dict[str, Any]]]:
    """Pack frames into a horizontal RGBA sprite sheet and build Phaser 3 JSONHash atlas + anim specs."""
    ordered: list[tuple[str, str, int, Image.Image]] = []
    for state, count, _, _ in ANIMATION_SPEC:
        state_frames = frames_by_state[state]
        if len(state_frames) != count:
            raise ValueError(f"Expected {count} frames for state {state!r}, got {len(state_frames)}")
        for idx, img in enumerate(state_frames):
            frame_name = f"{prefix}_{state}_{idx}"
            ordered.append((state, frame_name, idx, img))

    sheet_w = len(ordered) * frame_size
    sheet_h = frame_size
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (0, 0, 0, 0))

    atlas_frames: dict[str, Any] = {}
    animations_map: dict[str, Any] = {}
    phaser_anims: list[dict[str, Any]] = []

    for i, (state, frame_name, _, img) in enumerate(ordered):
        x = i * frame_size
        sheet.paste(img, (x, 0))
        atlas_frames[frame_name] = {
            "frame": {"x": x, "y": 0, "w": frame_size, "h": frame_size},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": frame_size, "h": frame_size},
            "sourceSize": {"w": frame_size, "h": frame_size},
            "anchor": {"x": 0.5, "y": 1.0},
            "pivot": {"x": 0.5, "y": 1.0},
        }

    for state, count, fps, repeat in ANIMATION_SPEC:
        anim_key = f"{prefix}_{state}"
        frame_names = [f"{prefix}_{state}_{idx}" for idx in range(count)]
        animations_map[anim_key] = {
            "key": anim_key,
            "state": state,
            "frames": frame_names,
            "frameRate": fps,
            "repeat": repeat,
        }
        phaser_anims.append(
            {
                "key": anim_key,
                "type": "frame",
                "frames": [{"key": texture_key, "frame": fn} for fn in frame_names],
                "frameRate": fps,
                "repeat": repeat,
            }
        )

    atlas_json: dict[str, Any] = {
        "frames": atlas_frames,
        "animations": animations_map,
        "meta": {
            "app": "skiradar-16bit-sprite-pipeline",
            "version": "1.0.0",
            "format": "RGBA8888",
            "image": image_filename,
            "size": {"w": sheet_w, "h": sheet_h},
            "scale": "1",
            "frameSize": frame_size,
            "pixelArt": True,
            "phaserTextureKey": texture_key,
        },
    }

    return sheet, atlas_json, phaser_anims


def _build_preview_contact_sheet(
    color_sheet: Image.Image,
    silhouette_sheet: Image.Image,
    frame_size: int,
    scale: int = 4,
) -> Image.Image:
    """Create a crisp nearest-neighbor upscaled contact sheet showing color + silhouette rows."""
    pad = 8
    header_h = 22
    sw, sh = color_sheet.size
    up_w, up_h = sw * scale, sh * scale

    out_w = up_w + pad * 2
    out_h = header_h + up_h + pad + up_h + pad * 2

    bg = Image.new("RGBA", (out_w, out_h), (28, 30, 42, 255))
    draw = ImageDraw.Draw(bg)

    # Subtle checkerboard behind sprite rows so transparency & silhouette read clearly
    cell = 8
    for row_y in (header_h, header_h + up_h + pad):
        for y in range(row_y, row_y + up_h, cell):
            for x in range(pad, pad + up_w, cell):
                alt = ((x // cell) + (y // cell)) % 2 == 0
                c = (44, 48, 64, 255) if alt else (36, 39, 54, 255)
                draw.rectangle([x, y, min(pad + up_w - 1, x + cell - 1), min(row_y + up_h - 1, y + cell - 1)], fill=c)

        # Frame dividers
        num_frames = sw // frame_size
        for i in range(1, num_frames):
            lx = pad + i * frame_size * scale
            draw.line([(lx, row_y), (lx, row_y + up_h - 1)], fill=(70, 76, 102, 255))

    # Labels across top
    labels = ["idle_0", "idle_1", "walk_0", "walk_1", "attack_0", "attack_1", "block_0"]
    for i, label in enumerate(labels):
        tx = pad + i * frame_size * scale + 6
        draw.text((tx, 5), label, fill=(215, 222, 240, 255))

    up_color = color_sheet.resize((up_w, up_h), Image.Resampling.NEAREST)
    up_sil = silhouette_sheet.resize((up_w, up_h), Image.Resampling.NEAREST)
    bg.alpha_composite(up_color, (pad, header_h))
    bg.alpha_composite(up_sil, (pad, header_h + up_h + pad))
    return bg


def export_character(
    spec: CharacterSpec,
    palette: FighterPalette,
    frames_by_state: dict[str, list[Image.Image]],
    output_dir: Path,
    frame_size: int,
    silhouette_style: str = "rimmed",
    silhouette_fill: RGBA = (18, 15, 28, 255),
    silhouette_rim: RGBA = (7, 5, 13, 255),
    write_preview: bool = True,
) -> ExportedCharacter:
    """Write PNG sprite sheets, Phaser 3 JSON atlases, and dark silhouette variant."""
    output_dir.mkdir(parents=True, exist_ok=True)

    # 1. Color sprite sheet + JSON
    sheet_png_name = f"{spec.id}.png"
    sheet_json_name = f"{spec.id}.json"
    color_sheet, color_atlas, color_anims = _assemble_sheet_and_atlas(
        prefix=spec.id,
        image_filename=sheet_png_name,
        frames_by_state=frames_by_state,
        frame_size=frame_size,
        texture_key=spec.id,
    )

    sheet_png_path = output_dir / sheet_png_name
    sheet_json_path = output_dir / sheet_json_name
    color_sheet.save(sheet_png_path, format="PNG", optimize=True)
    sheet_json_path.write_text(json.dumps(color_atlas, indent=2, ensure_ascii=False), encoding="utf-8")

    # 2. Dark silhouette variant (for impact / hit-stop / K.O. effects)
    sil_frames: dict[str, list[Image.Image]] = {}
    for state, imgs in frames_by_state.items():
        sil_frames[state] = [
            make_silhouette(im, style=silhouette_style, fill_color=silhouette_fill, rim_color=silhouette_rim)
            for im in imgs
        ]

    sil_prefix = f"{spec.id}_silhouette"
    sil_png_name = f"{sil_prefix}.png"
    sil_json_name = f"{sil_prefix}.json"
    sil_sheet, sil_atlas, sil_anims = _assemble_sheet_and_atlas(
        prefix=sil_prefix,
        image_filename=sil_png_name,
        frames_by_state=sil_frames,
        frame_size=frame_size,
        texture_key=sil_prefix,
    )

    sil_png_path = output_dir / sil_png_name
    sil_json_path = output_dir / sil_json_name
    sil_sheet.save(sil_png_path, format="PNG", optimize=True)
    sil_json_path.write_text(json.dumps(sil_atlas, indent=2, ensure_ascii=False), encoding="utf-8")

    # 3. Optional 4x nearest-neighbor visual preview
    preview_path: Path | None = None
    if write_preview:
        preview_img = _build_preview_contact_sheet(color_sheet, sil_sheet, frame_size=frame_size, scale=4)
        preview_path = output_dir / f"{spec.id}_preview_4x.png"
        preview_img.save(preview_path, format="PNG", optimize=True)

    def rgba_to_hex(c: RGBA) -> str:
        return f"#{c[0]:02x}{c[1]:02x}{c[2]:02x}"

    summary = {
        "id": spec.id,
        "name": spec.name,
        "frameSize": frame_size,
        "sheet": sheet_png_name,
        "atlas": sheet_json_name,
        "silhouetteSheet": sil_png_name,
        "silhouetteAtlas": sil_json_name,
        "preview": preview_path.name if preview_path else None,
        "animations": {
            "idle": f"{spec.id}_idle",
            "walk": f"{spec.id}_walk",
            "attack": f"{spec.id}_attack",
            "block": f"{spec.id}_block",
        },
        "silhouetteAnimations": {
            "idle": f"{sil_prefix}_idle",
            "walk": f"{sil_prefix}_walk",
            "attack": f"{sil_prefix}_attack",
            "block": f"{sil_prefix}_block",
        },
        "traits": {
            "build": spec.build,
            "hair": spec.hair_style,
            "beard": spec.beard_style,
            "glasses": spec.glasses_style,
            "tattoos": spec.tattoos,
            "headMode": spec.head_mode,
        },
        "palette": {
            "skin": rgba_to_hex(palette.skin.base),
            "hair": rgba_to_hex(palette.hair.base),
            "top": rgba_to_hex(palette.top.base),
            "pants": rgba_to_hex(palette.pants.base),
        },
    }

    return ExportedCharacter(
        char_id=spec.id,
        name=spec.name,
        frame_size=frame_size,
        sheet_png=sheet_png_path,
        sheet_json=sheet_json_path,
        silhouette_png=sil_png_path,
        silhouette_json=sil_json_path,
        preview_png=preview_path,
        phaser_anims=[*color_anims, *sil_anims],
        summary=summary,
    )


def write_global_manifests(
    exported: list[ExportedCharacter],
    output_dir: Path,
    frame_size: int,
) -> tuple[Path, Path]:
    """Write combined Phaser 3 animations JSON and pipeline manifest."""
    all_anims: list[dict[str, Any]] = []
    characters: list[dict[str, Any]] = []
    for item in exported:
        all_anims.extend(item.phaser_anims)
        characters.append(item.summary)

    phaser_anims_path = output_dir / "phaser_animations.json"
    phaser_anims_payload = {
        "anims": all_anims,
        "globalTimeScale": 1,
    }
    phaser_anims_path.write_text(
        json.dumps(phaser_anims_payload, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    manifest_path = output_dir / "manifest.json"
    manifest_payload = {
        "generator": "skiradar-16bit-sprite-pipeline",
        "frameSize": frame_size,
        "characterCount": len(characters),
        "phaserAnimations": phaser_anims_path.name,
        "characters": characters,
    }
    manifest_path.write_text(
        json.dumps(manifest_payload, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    return phaser_anims_path, manifest_path
