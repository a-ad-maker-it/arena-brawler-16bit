"""Strict integer pixel-art canvas with zero antialiasing, crisp outlines, and silhouette export."""

from __future__ import annotations

from typing import Optional

from PIL import Image

from .palette import RGBA


class PixelCanvas:
    """Crisp pixel grid with binary alpha (0 or 255) and pixel-perfect primitives."""

    def __init__(self, width: int, height: int) -> None:
        self.width = width
        self.height = height
        self._buf: list[RGBA] = [(0, 0, 0, 0)] * (width * height)

    def in_bounds(self, x: int, y: int) -> bool:
        return 0 <= x < self.width and 0 <= y < self.height

    def get(self, x: int, y: int) -> RGBA:
        if not self.in_bounds(x, y):
            return (0, 0, 0, 0)
        return self._buf[y * self.width + x]

    def set(self, x: int, y: int, color: RGBA) -> None:
        xi = int(round(x))
        yi = int(round(y))
        if not self.in_bounds(xi, yi):
            return
        if color[3] < 128:
            self._buf[yi * self.width + xi] = (0, 0, 0, 0)
        else:
            self._buf[yi * self.width + xi] = (color[0], color[1], color[2], 255)

    def is_opaque(self, x: int, y: int) -> bool:
        return self.get(x, y)[3] >= 128

    def rect(self, x: int, y: int, w: int, h: int, color: RGBA) -> None:
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.set(xx, yy, color)

    def hline(self, x0: int, x1: int, y: int, color: RGBA) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        for xx in range(x0, x1 + 1):
            self.set(xx, y, color)

    def vline(self, x: int, y0: int, y1: int, color: RGBA) -> None:
        if y0 > y1:
            y0, y1 = y1, y0
        for yy in range(y0, y1 + 1):
            self.set(x, yy, color)

    def line(self, x0: int, y0: int, x1: int, y1: int, color: RGBA) -> None:
        """Bresenham integer line (crisp pixel art, zero antialiasing)."""
        x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.set(x0, y0, color)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def capsule(
        self,
        x0: int,
        y0: int,
        x1: int,
        y1: int,
        thickness: int,
        base: RGBA,
        highlight: Optional[RGBA] = None,
        shadow: Optional[RGBA] = None,
    ) -> list[tuple[int, int]]:
        """Draw a pixel-art limb segment with 16-bit top-left highlight and bottom-right shadow."""
        pts: list[tuple[int, int]] = []
        x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
        steps = max(1, max(abs(x1 - x0), abs(y1 - y0)))
        r_lo = -(thickness - 1) // 2
        r_hi = thickness // 2

        painted: set[tuple[int, int]] = set()
        for i in range(steps + 1):
            t = i / float(steps)
            cx = int(round(x0 + (x1 - x0) * t))
            cy = int(round(y0 + (y1 - y0) * t))
            for oy in range(r_lo, r_hi + 1):
                for ox in range(r_lo, r_hi + 1):
                    px, py = cx + ox, cy + oy
                    if not self.in_bounds(px, py):
                        continue
                    # Trim corners on thicker limbs for smoother 16-bit roundness
                    if thickness >= 4 and abs(ox) == r_hi and abs(oy) == r_hi:
                        continue
                    painted.add((px, py))

        for px, py in sorted(painted):
            color = base
            if highlight is not None and (px, py - 1) not in painted:
                color = highlight
            elif shadow is not None and (px, py + 1) not in painted:
                color = shadow
            self.set(px, py, color)
            pts.append((px, py))

        return pts

    def rounded_box(
        self,
        x: int,
        y: int,
        w: int,
        h: int,
        base: RGBA,
        highlight: Optional[RGBA] = None,
        shadow: Optional[RGBA] = None,
        cut_corners: bool = True,
    ) -> None:
        """Draw a shaded 16-bit rounded rectangle."""
        for dy in range(h):
            for dx in range(w):
                if cut_corners and w >= 4 and h >= 4:
                    if (dx == 0 or dx == w - 1) and (dy == 0 or dy == h - 1):
                        continue
                color = base
                if highlight is not None and (dy == 0 or (dx == 0 and dy < h - 1)):
                    color = highlight
                elif shadow is not None and (dy == h - 1 or dx == w - 1):
                    color = shadow
                self.set(x + dx, y + dy, color)

    def blit_image(self, img: Image.Image, dest_x: int, dest_y: int, mask_only_opaque: bool = False) -> None:
        """Blit an RGBA image onto the canvas with binary alpha."""
        px = img.load()
        for y in range(img.height):
            for x in range(img.width):
                r, g, b, a = px[x, y]
                if a >= 128:
                    tx, ty = dest_x + x, dest_y + y
                    if not mask_only_opaque or self.is_opaque(tx, ty):
                        self.set(tx, ty, (r, g, b, 255))

    def apply_outline(
        self,
        outline_color: RGBA = (18, 14, 28, 255),
        selective_tint: bool = True,
    ) -> None:
        """Add a crisp 1px 4-connected pixel-art outline around all opaque pixels."""
        snapshot = list(self._buf)
        w, h = self.width, self.height

        for y in range(h):
            for x in range(w):
                if snapshot[y * w + x][3] >= 128:
                    continue
                neighbor: Optional[RGBA] = None
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        c = snapshot[ny * w + nx]
                        if c[3] >= 128:
                            neighbor = c
                            break
                if neighbor is not None:
                    if selective_tint:
                        # Blend 70% deep outline + 30% darkened neighbor for authentic 16-bit sel-out
                        r = int(outline_color[0] * 0.72 + neighbor[0] * 0.14)
                        g = int(outline_color[1] * 0.72 + neighbor[1] * 0.14)
                        b = int(outline_color[2] * 0.72 + neighbor[2] * 0.14)
                        self.set(x, y, (r, g, b, 255))
                    else:
                        self.set(x, y, outline_color)

    def to_image(self) -> Image.Image:
        img = Image.new("RGBA", (self.width, self.height))
        img.putdata(self._buf)
        return img


def make_silhouette(
    frame_img: Image.Image,
    style: str = "rimmed",
    fill_color: RGBA = (18, 15, 28, 255),
    rim_color: RGBA = (7, 5, 13, 255),
) -> Image.Image:
    """Create a crisp dark silhouette frame for impact / hit-stop / K.O. effects.

    Preserves the exact pixel-for-pixel opaque mask of the source frame.
    """
    w, h = frame_img.size
    src = frame_img.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dst = out.load()

    for y in range(h):
        for x in range(w):
            if src[x, y][3] < 128:
                continue
            if style == "flat":
                dst[x, y] = fill_color
            else:
                # Outer border pixels get deeper rim_color so the silhouette stays crisp on any background
                is_edge = False
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if not (0 <= nx < w and 0 <= ny < h) or src[nx, ny][3] < 128:
                        is_edge = True
                        break
                dst[x, y] = rim_color if is_edge else fill_color

    return out
