#!/usr/bin/env python3
"""CLI pipeline: transform a folder of person photos into 16-bit Phaser 3 beat-'em-up sprite sheets.

Usage:
    python generate_sprites.py --input input --output output --size 48
    python generate_sprites.py --input input --output output --size 32 --head-mode pixel_art
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from pipeline.exporter import ExportedCharacter, export_character, write_global_manifests
from pipeline.fighter_renderer import CharacterSpec, FighterRenderer
from pipeline.palette import hex_to_rgb, rgb_to_rgba
from pipeline.photo_analyzer import HAS_REMBG, analyze_photo

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}


def sanitize_id(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_]+", "_", raw.strip().lower()).strip("_")
    return cleaned or "fighter"


def load_roster_config(input_dir: Path, roster_path: Path | None) -> dict[str, dict[str, Any]]:
    """Load roster traits from roster.json and/or per-image <id>.json sidecars."""
    entries: dict[str, dict[str, Any]] = {}

    candidate = roster_path or (input_dir / "roster.json")
    if candidate.exists():
        data = json.loads(candidate.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "characters" in data and isinstance(data["characters"], list):
            for item in data["characters"]:
                if isinstance(item, dict):
                    cid = sanitize_id(str(item.get("id", item.get("photo", "fighter"))))
                    entries[cid] = item
        elif isinstance(data, list):
            for item in data:
                if isinstance(item, dict):
                    cid = sanitize_id(str(item.get("id", item.get("photo", "fighter"))))
                    entries[cid] = item
        elif isinstance(data, dict):
            for k, v in data.items():
                if isinstance(v, dict):
                    entries[sanitize_id(k)] = v

    # Per-character sidecar JSON overrides (<id>.json next to <id>.jpg)
    for json_file in sorted(input_dir.glob("*.json")):
        if json_file.name.lower() == "roster.json":
            continue
        cid = sanitize_id(json_file.stem)
        try:
            sidecar = json.loads(json_file.read_text(encoding="utf-8"))
            if isinstance(sidecar, dict):
                merged = dict(entries.get(cid, {}))
                merged.update(sidecar)
                entries[cid] = merged
        except Exception as exc:
            print(f"[WARN] Could not parse sidecar {json_file.name}: {exc}", file=sys.stderr)

    return entries


def discover_jobs(
    input_dir: Path,
    roster: dict[str, dict[str, Any]],
) -> list[tuple[str, Path | None, dict[str, Any]]]:
    """Pair every photo in input_dir with its trait specification."""
    photos_by_id: dict[str, Path] = {}
    photos_by_name: dict[str, Path] = {}

    if input_dir.exists():
        for p in sorted(input_dir.iterdir()):
            if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
                photos_by_id[sanitize_id(p.stem)] = p
                photos_by_name[p.name.lower()] = p

    jobs: list[tuple[str, Path | None, dict[str, Any]]] = []
    seen_ids: set[str] = set()

    # 1. Roster-ordered entries first
    for cid, cfg in roster.items():
        photo_field = cfg.get("photo", cfg.get("file", cfg.get("image")))
        photo_path: Path | None = None
        if isinstance(photo_field, str) and photo_field.strip():
            direct = input_dir / photo_field
            if direct.exists():
                photo_path = direct
            elif photo_field.lower() in photos_by_name:
                photo_path = photos_by_name[photo_field.lower()]
        if photo_path is None:
            photo_path = photos_by_id.get(cid)
        jobs.append((cid, photo_path, cfg))
        seen_ids.add(cid)

    # 2. Any extra photos in input_dir not listed in roster.json
    for cid, photo_path in photos_by_id.items():
        if cid not in seen_ids:
            jobs.append((cid, photo_path, {"id": cid, "name": photo_path.stem.replace("_", " ").title()}))

    return jobs


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert a folder of person photos into crisp 16-bit Phaser 3 beat-'em-up sprite sheets."
    )
    parser.add_argument(
        "--input",
        "-i",
        type=Path,
        default=Path("input"),
        help="Folder containing person photos and optional roster.json / <id>.json sidecars (default: input)",
    )
    parser.add_argument(
        "--output",
        "-o",
        type=Path,
        default=Path("output"),
        help="Output directory for PNG sprite sheets, Phaser 3 JSON atlases, and silhouettes (default: output)",
    )
    parser.add_argument(
        "--roster",
        "-r",
        type=Path,
        default=None,
        help="Optional explicit path to roster.json (default: <input>/roster.json)",
    )
    parser.add_argument(
        "--size",
        "-s",
        type=int,
        choices=[32, 48],
        default=48,
        help="Frame size in pixels: 32 (32x32) or 48 (48x48). Default: 48.",
    )
    parser.add_argument(
        "--head-mode",
        choices=["photo_portrait", "hybrid", "pixel_art", "photo_head"],
        default=None,
        help="Override head rendering mode for all characters (default: per-character or 'photo_portrait').",
    )
    parser.add_argument(
        "--no-rembg",
        action="store_true",
        help="Disable rembg even if installed and always use pure-PIL segmentation.",
    )
    parser.add_argument(
        "--silhouette-style",
        choices=["rimmed", "flat"],
        default="rimmed",
        help="Dark silhouette style for impact/K.O. effects (default: rimmed).",
    )
    parser.add_argument(
        "--silhouette-color",
        default="#120f1c",
        help="Hex fill color for the dark silhouette variant (default: #120f1c).",
    )
    parser.add_argument(
        "--no-preview",
        action="store_true",
        help="Skip generating 4x nearest-neighbor contact sheet previews.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    input_dir: Path = args.input
    output_dir: Path = args.output

    if not input_dir.exists():
        print(f"[ERROR] Input directory not found: {input_dir.resolve()}", file=sys.stderr)
        return 1

    roster = load_roster_config(input_dir, args.roster)
    jobs = discover_jobs(input_dir, roster)
    if not jobs:
        print(
            f"[ERROR] No photos or roster entries found in {input_dir.resolve()}.\n"
            "Add .png/.jpg/.webp photos or create input/roster.json.",
            file=sys.stderr,
        )
        return 1

    sil_rgb = hex_to_rgb(args.silhouette_color)
    sil_fill = rgb_to_rgba(sil_rgb)
    sil_rim = (max(0, sil_rgb[0] - 11), max(0, sil_rgb[1] - 10), max(0, sil_rgb[2] - 15), 255)

    print(
        f"16-bit Sprite Pipeline | size={args.size}x{args.size} | "
        f"rembg={'enabled' if (HAS_REMBG and not args.no_rembg) else 'PIL-fallback'} | "
        f"characters={len(jobs)}"
    )

    exported: list[ExportedCharacter] = []
    for cid, photo_path, raw_cfg in jobs:
        spec = CharacterSpec.from_dict(cid, raw_cfg)
        if args.head_mode:
            spec.head_mode = args.head_mode

        photo_traits = analyze_photo(photo_path, prefer_rembg=not args.no_rembg)
        renderer = FighterRenderer(spec, photo_traits, frame_size=args.size)
        frames = renderer.render_all_frames()

        result = export_character(
            spec=spec,
            palette=renderer.pal,
            frames_by_state=frames,
            output_dir=output_dir,
            frame_size=args.size,
            silhouette_style=args.silhouette_style,
            silhouette_fill=sil_fill,
            silhouette_rim=sil_rim,
            write_preview=not args.no_preview,
        )
        exported.append(result)

        photo_label = photo_path.name if photo_path else "(no photo -> palette from roster)"
        print(
            f"  [OK] {spec.id:14s} <- {photo_label:24s} | "
            f"build={spec.build}, hair={spec.hair_style}, beard={spec.beard_style}, "
            f"glasses={spec.glasses_style}, tattoos={spec.tattoos or 'none'}"
        )

    anims_path, manifest_path = write_global_manifests(exported, output_dir, frame_size=args.size)
    print(f"\nExported {len(exported)} sprite sheets + dark silhouettes to: {output_dir.resolve()}")
    print(f"Phaser 3 animations: {anims_path.name} | Manifest: {manifest_path.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
