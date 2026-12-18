"""16-bit color palette utilities, hue-shifted shading ramps, and color quantization."""

from __future__ import annotations

import colorsys
from dataclasses import dataclass
from typing import Iterable, Sequence

RGBA = tuple[int, int, int, int]
RGB = tuple[int, int, int]


@dataclass(frozen=True)
class ColorRamp:
    """Four-tone 16-bit shading ramp with hue shifting (highlight -> base -> shadow -> outline)."""

    highlight: RGBA
    base: RGBA
    shadow: RGBA
    outline: RGBA


def clamp(val: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, val))


def hex_to_rgb(hex_str: str) -> RGB:
    cleaned = hex_str.strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) != 6:
        raise ValueError(f"Invalid hex color: {hex_str!r}")
    return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))


def rgb_to_rgba(rgb: RGB, alpha: int = 255) -> RGBA:
    return (int(rgb[0]), int(rgb[1]), int(rgb[2]), int(alpha))


def quantize_16bit_rgb(rgb: RGB, step: int = 16, boost_sat: bool = True) -> RGB:
    """Snap RGB values toward a punchy 16-bit SNES/Mega Drive color grid (5-bit-like steps)."""
    r, g, b = rgb
    # Boost saturation slightly on outfits/hair so photos don't look muddy in pixel art
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    if boost_sat and s > 0.08:
        s = clamp(s * 1.12, 0.0, 0.94)
    v = clamp(v * 1.02, 0.06, 0.98)
    rr, gg, bb = colorsys.hsv_to_rgb(h, s, v)

    def snap(c: float) -> int:
        val = int(round((c * 255.0) / step) * step)
        return max(0, min(255, val))

    return (snap(rr), snap(gg), snap(bb))


def make_16bit_ramp(base_rgb: RGB, outline_darkness: float = 0.28, natural_skin: bool = False) -> ColorRamp:
    """Build a hue-shifted 4-tone 16-bit ramp from a base RGB color.

    Highlights shift slightly toward warm yellow; shadows shift slightly toward cool violet/blue.
    """
    q_base = quantize_16bit_rgb(base_rgb, step=8, boost_sat=not natural_skin)
    h, s, v = colorsys.rgb_to_hsv(q_base[0] / 255.0, q_base[1] / 255.0, q_base[2] / 255.0)

    def shift_hue_toward(hue: float, target: float, amount: float) -> float:
        # Shortest arc on [0, 1)
        diff = ((target - hue + 0.5) % 1.0) - 0.5
        return (hue + diff * amount) % 1.0

    # Warm highlight (toward yellow 0.14)
    hi_h = shift_hue_toward(h, 0.12 if natural_skin else 0.14, 0.08 if natural_skin else 0.12) if s > 0.08 else h
    hi_s = clamp(s * (0.78 if natural_skin else 0.84), 0.0, 1.0)
    hi_v = clamp(v + (1.0 - v) * (0.28 if natural_skin else 0.34) + 0.06, 0.18, 0.99)

    # Cool shadow (toward warm-rose for skin, cool indigo/purple for clothes/hair)
    sh_target = 0.96 if natural_skin else 0.70
    sh_h = shift_hue_toward(h, sh_target, 0.14) if s > 0.06 else 0.68
    sh_s = clamp(s * (1.14 if natural_skin else 1.16) + 0.04, 0.0, 0.94) if s > 0.04 else 0.16
    sh_v = clamp(v * (0.72 if natural_skin else 0.64), 0.08, 0.82)

    # Deep chromatic outline
    out_h = shift_hue_toward(h, 0.72, 0.25) if s > 0.05 else 0.70
    out_s = clamp(max(s * 0.95, 0.25), 0.18, 0.85)
    out_v = clamp(v * outline_darkness, 0.06, 0.24)

    def to_rgba(hh: float, ss: float, vv: float) -> RGBA:
        r, g, b = colorsys.hsv_to_rgb(hh, ss, vv)
        return (int(round(r * 255)), int(round(g * 255)), int(round(b * 255)), 255)

    return ColorRamp(
        highlight=to_rgba(hi_h, hi_s, hi_v),
        base=rgb_to_rgba(q_base),
        shadow=to_rgba(sh_h, sh_s, sh_v),
        outline=to_rgba(out_h, out_s, out_v),
    )


def color_distance_sq(a: RGB, b: RGB) -> int:
    # Weighted perceptual Euclidean approximation
    dr = a[0] - b[0]
    dg = a[1] - b[1]
    db = a[2] - b[2]
    return dr * dr * 2 + dg * dg * 4 + db * db * 3


def nearest_palette_color(rgb: RGB, palette: Sequence[RGB]) -> RGB:
    return min(palette, key=lambda c: color_distance_sq(rgb, c))


def dominant_color(pixels: Iterable[RGB], default: RGB) -> RGB:
    """Compute a clean representative color using quantized frequency buckets."""
    buckets: dict[RGB, list[int]] = {}
    for r, g, b in pixels:
        key = (r // 24, g // 24, b // 24)
        entry = buckets.get(key)
        if entry is None:
            buckets[key] = [r, g, b, 1]
        else:
            entry[0] += r
            entry[1] += g
            entry[2] += b
            entry[3] += 1

    if not buckets:
        return default

    # Pick the largest cluster; if multiple exist, average its true pixels
    best = max(buckets.values(), key=lambda x: x[3])
    count = best[3]
    return (best[0] // count, best[1] // count, best[2] // count)


def is_skin_like(rgb: RGB) -> bool:
    """Heuristic skin detector spanning light, olive, brown, and deep skin tones."""
    r, g, b = rgb
    if r < 45 or g < 28 or b < 18:
        return False
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    hue_deg = h * 360.0
    # Skin hues lie in red-orange-yellow range (0..48 deg or 345..360 deg)
    in_hue = (hue_deg <= 48.0) or (hue_deg >= 345.0)
    in_sat = 0.12 <= s <= 0.78
    in_val = 0.22 <= v <= 0.96
    return in_hue and in_sat and in_val and (r >= g >= b - 10)


def is_hair_like(rgb: RGB) -> bool:
    """Broad detector for natural and dyed hair tones excluding near-white backgrounds."""
    r, g, b = rgb
    _, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    # Exclude bright neutral background pixels
    if v > 0.90 and s < 0.12:
        return False
    return True


# Standard 16-bit fallback palette presets
DEFAULT_SKIN: RGB = (224, 172, 134)
DEFAULT_HAIR: RGB = (68, 46, 34)
DEFAULT_TOP: RGB = (58, 108, 184)
DEFAULT_PANTS: RGB = (52, 60, 86)
DEFAULT_SHOES: RGB = (44, 42, 52)
DEFAULT_ACCENT: RGB = (226, 178, 64)
DEFAULT_TATTOO: RGB = (30, 54, 72)
DEFAULT_GLASSES: RGB = (28, 30, 40)
