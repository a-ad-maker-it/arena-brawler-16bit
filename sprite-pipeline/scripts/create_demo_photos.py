#!/usr/bin/env python3
"""Generate 4 synthetic portrait photos in input/ for immediate end-to-end pipeline verification."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw


def draw_portrait(
    out_path: Path,
    bg_rgb: tuple[int, int, int],
    skin_rgb: tuple[int, int, int],
    hair_rgb: tuple[int, int, int],
    top_rgb: tuple[int, int, int],
    has_beard: bool = False,
    bald: bool = False,
) -> None:
    w, h = 220, 260
    img = Image.new("RGB", (w, h), bg_rgb)
    d = ImageDraw.Draw(img)

    # Shoulders & shirt
    d.rounded_rectangle([32, 165, 188, 260], radius=34, fill=top_rgb)
    # Neck
    d.rectangle([92, 138, 128, 178], fill=skin_rgb)
    # Head oval
    d.ellipse([64, 42, 156, 154], fill=skin_rgb)

    if not bald:
        # Hair cap
        d.chord([60, 32, 160, 120], start=180, end=360, fill=hair_rgb)
        d.rectangle([62, 68, 74, 108], fill=hair_rgb)
        d.rectangle([146, 68, 158, 108], fill=hair_rgb)

    # Eyes
    d.ellipse([84, 88, 96, 98], fill=(35, 32, 36))
    d.ellipse([124, 88, 136, 98], fill=(35, 32, 36))

    if has_beard:
        d.chord([68, 96, 152, 158], start=0, end=180, fill=hair_rgb)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")


def main() -> None:
    base = Path(__file__).resolve().parent.parent / "input"
    draw_portrait(
        base / "marco.png",
        bg_rgb=(228, 232, 238),
        skin_rgb=(218, 166, 128),
        hair_rgb=(58, 38, 28),
        top_rgb=(188, 46, 54),
        has_beard=True,
    )
    draw_portrait(
        base / "elena.png",
        bg_rgb=(235, 228, 224),
        skin_rgb=(234, 192, 164),
        hair_rgb=(156, 74, 34),
        top_rgb=(42, 138, 126),
        has_beard=False,
    )
    draw_portrait(
        base / "gino.png",
        bg_rgb=(218, 226, 222),
        skin_rgb=(168, 114, 78),
        hair_rgb=(36, 32, 34),
        top_rgb=(214, 152, 38),
        has_beard=True,
        bald=True,
    )
    draw_portrait(
        base / "luca.png",
        bg_rgb=(224, 228, 240),
        skin_rgb=(226, 180, 146),
        hair_rgb=(194, 152, 66),
        top_rgb=(56, 92, 188),
        has_beard=False,
    )
    print(f"Created 4 demo portraits in: {base}")


if __name__ == "__main__":
    main()
