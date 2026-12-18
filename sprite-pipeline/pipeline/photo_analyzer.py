"""Photo loading, real-photo head+hair segmentation, and crisp 16-bit portrait quantization."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from PIL import Image, ImageEnhance, ImageFilter, ImageOps

from .palette import (
    DEFAULT_HAIR,
    DEFAULT_PANTS,
    DEFAULT_SKIN,
    DEFAULT_TOP,
    RGB,
    color_distance_sq,
    dominant_color,
    is_hair_like,
    is_skin_like,
    nearest_palette_color,
    quantize_16bit_rgb,
)

try:
    from rembg import remove as _rembg_remove  # type: ignore

    HAS_REMBG = True
except Exception:
    _rembg_remove = None
    HAS_REMBG = False


@dataclass
class PhotoTraits:
    """Visual features extracted from an input person photo."""

    skin_rgb: RGB
    hair_rgb: RGB
    beard_rgb: RGB
    top_rgb: RGB
    pants_rgb: RGB
    subject_rgba: Image.Image
    head_crop_rgba: Image.Image
    has_photo: bool
    used_rembg: bool
    head_face_box: Optional[tuple[int, int, int, int]] = None  # face box inside head_crop_rgba


def _is_outdoor_bg(rgb: RGB) -> bool:
    """Detect common outdoor background colors (green/yellow-green foliage and blue sky)."""
    r, g, b = rgb
    # Green / sunlit yellow-green leaves
    if g >= r - 6 and g > b + 12:
        return True
    # Bright/medium blue sky
    if b > r + 24 and b > g + 8:
        return True
    return False


def _remove_background_floodfill(img_rgba: Image.Image, tolerance: int = 44) -> Image.Image:
    """Pure-PIL border floodfill for uniform studio backgrounds."""
    w, h = img_rgba.size
    rgba = img_rgba.copy()
    px = rgba.load()

    transparent_count = 0
    for y in range(0, h, max(1, h // 32)):
        for x in range(0, w, max(1, w // 32)):
            if px[x, y][3] < 200:
                transparent_count += 1
    if transparent_count > 16:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                px[x, y] = (r, g, b, 255 if a >= 128 else 0)
        return rgba

    border_samples: list[RGB] = []
    step_x = max(1, w // 16)
    step_y = max(1, h // 16)
    for x in range(0, w, step_x):
        border_samples.append(px[x, 0][:3])
        border_samples.append(px[x, h - 1][:3])
    for y in range(0, h, step_y):
        border_samples.append(px[0, y][:3])
        border_samples.append(px[w - 1, y][:3])

    bg_color = dominant_color(border_samples, (240, 240, 240))
    tol_sq = (tolerance * tolerance) * 9

    visited = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    def try_seed(x: int, y: int) -> None:
        idx = y * w + x
        if visited[idx]:
            return
        if color_distance_sq(px[x, y][:3], bg_color) <= tol_sq:
            visited[idx] = 1
            queue.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while queue:
        x, y = queue.popleft()
        r, g, b, _ = px[x, y]
        px[x, y] = (r, g, b, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx]:
                    if color_distance_sq(px[nx, ny][:3], bg_color) <= tol_sq:
                        visited[nidx] = 1
                        queue.append((nx, ny))

    return rgba


def remove_background(img: Image.Image, prefer_rembg: bool = True) -> tuple[Image.Image, bool]:
    """Remove photo background using rembg if available, otherwise pure-PIL floodfill."""
    img_rgba = img.convert("RGBA")
    if prefer_rembg and HAS_REMBG and _rembg_remove is not None:
        try:
            out = _rembg_remove(img_rgba).convert("RGBA")
            px = out.load()
            w, h = out.size
            for y in range(h):
                for x in range(w):
                    r, g, b, a = px[x, y]
                    px[x, y] = (r, g, b, 255 if a >= 128 else 0)
            return out, True
        except Exception:
            pass

    return _remove_background_floodfill(img_rgba), False


def _crop_to_opaque(img_rgba: Image.Image) -> Image.Image:
    bbox = img_rgba.getbbox()
    if bbox is None:
        return img_rgba
    return img_rgba.crop(bbox)


def _sample_region_pixels(
    img_rgba: Image.Image,
    x0_frac: float,
    y0_frac: float,
    x1_frac: float,
    y1_frac: float,
) -> list[RGB]:
    w, h = img_rgba.size
    x0 = max(0, min(w - 1, int(w * x0_frac)))
    y0 = max(0, min(h - 1, int(h * y0_frac)))
    x1 = max(x0 + 1, min(w, int(w * x1_frac)))
    y1 = max(y0 + 1, min(h, int(h * y1_frac)))
    px = img_rgba.load()
    out: list[RGB] = []
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b, a = px[x, y]
            if a >= 128:
                out.append((r, g, b))
    return out


_CASCADES: list = []


def _detect_face_opencv(img_rgba: Image.Image) -> Optional[tuple[int, int, int, int]]:
    """Real face detector (Haar cascades). Returns the largest face as (x0, y0, x1, y1) or None."""
    try:
        import cv2  # type: ignore
        import numpy as np  # type: ignore
    except Exception:
        return None

    if not _CASCADES:
        for name in ("haarcascade_frontalface_default.xml", "haarcascade_frontalface_alt2.xml"):
            c = cv2.CascadeClassifier(cv2.data.haarcascades + name)
            if not c.empty():
                _CASCADES.append(c)
    if not _CASCADES:
        return None

    gray = cv2.cvtColor(np.array(img_rgba.convert("RGB")), cv2.COLOR_RGB2GRAY)
    gray = cv2.equalizeHist(gray)
    h, w = gray.shape
    min_side = max(24, int(min(w, h) * 0.10))
    # Collect candidates from every cascade, rank by detector confidence (not just size, which
    # let large false positives on torsos/backgrounds win).
    cands: list[tuple[float, tuple[int, int, int, int]]] = []
    for cascade in _CASCADES:
        try:
            rects, _, weights = cascade.detectMultiScale3(
                gray,
                scaleFactor=1.06,
                minNeighbors=4,
                minSize=(min_side, min_side),
                outputRejectLevels=True,
            )
        except Exception:
            continue
        for (x, y, fw, fh), wt in zip(rects, weights):
            cy = (y + fh * 0.5) / float(h)
            if cy > 0.80:
                continue
            cands.append((float(wt) * (1.0 + 0.15 * (1.0 - cy)), (int(x), int(y), int(x + fw), int(y + fh))))
    if not cands:
        return None
    # Among near-top-confidence candidates prefer the larger one
    top = max(c[0] for c in cands)
    good = [c for c in cands if c[0] >= top * 0.80]
    best = max(good, key=lambda c: (c[1][2] - c[1][0]) * (c[1][3] - c[1][1]))[1]
    x0, y0, x1, y1 = best
    # Haar boxes cover brows..chin; extend slightly upward so forehead is inside the "face" box
    fh = y1 - y0
    y0 = max(0, y0 - int(fh * 0.08))
    return (max(0, x0), y0, min(w, x1), min(h, y1))


def _find_face_bbox(img_rgba: Image.Image) -> Optional[tuple[int, int, int, int]]:
    """Locate the person's face: OpenCV detector first, skin-colour clustering as fallback."""
    cv_box = _detect_face_opencv(img_rgba)
    if cv_box is not None:
        return cv_box
    return _find_face_bbox_skin(img_rgba)


def _find_face_bbox_skin(img_rgba: Image.Image) -> Optional[tuple[int, int, int, int]]:
    """Fallback: locate the face via skin-colour clustering."""
    w, h = img_rgba.size
    gw = 72
    gh = max(16, int(round(h * (gw / float(max(1, w))))))
    small = img_rgba.resize((gw, gh), Image.Resampling.BILINEAR)
    px = small.load()

    max_y = int(gh * 0.78)
    mask = bytearray(gw * gh)
    for y in range(max_y):
        for x in range(gw):
            r, g, b, a = px[x, y]
            if a >= 128 and is_skin_like((r, g, b)) and r > g + 6 and r > b + 12:
                mask[y * gw + x] = 1

    visited = bytearray(gw * gh)
    # Each component: (score, area, minx, miny, maxx, maxy)
    comps: list[tuple[float, int, int, int, int, int]] = []

    for y in range(max_y):
        for x in range(gw):
            idx = y * gw + x
            if not mask[idx] or visited[idx]:
                continue
            q: deque[tuple[int, int]] = deque([(x, y)])
            visited[idx] = 1
            minx = maxx = x
            miny = maxy = y
            area = 0
            while q:
                cx, cy = q.popleft()
                area += 1
                if cx < minx:
                    minx = cx
                if cx > maxx:
                    maxx = cx
                if cy < miny:
                    miny = cy
                if cy > maxy:
                    maxy = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < gw and 0 <= ny < max_y:
                        nidx = ny * gw + nx
                        if mask[nidx] and not visited[nidx]:
                            visited[nidx] = 1
                            q.append((nx, ny))

            bw = maxx - minx + 1
            bh = maxy - miny + 1
            if area < 14 or bw < 4 or bh < 3:
                continue
            fill_ratio = area / float(bw * bh)
            aspect = bw / float(bh)
            if not (0.40 <= aspect <= 2.60) or fill_ratio < 0.32:
                continue
            center_x = (minx + maxx) * 0.5 / gw
            center_y = (miny + maxy) * 0.5 / gh
            # Prefer centered, upper-half face blobs over side hands/arms
            center_bias = max(0.25, 1.0 - abs(center_x - 0.48) * 1.1)
            top_bias = max(0.35, 1.3 - center_y * 0.8)
            score = area * fill_ratio * center_bias * top_bias
            comps.append((score, area, minx, miny, maxx, maxy))

    if not comps:
        return None

    # Primary face anchor
    comps.sort(key=lambda c: c[0], reverse=True)
    _, _, minx, miny, maxx, maxy = comps[0]
    bw0 = max(4, maxx - minx + 1)
    cx0 = (minx + maxx) * 0.5

    # Merge vertically aligned face halves (e.g. forehead above sunglasses + cheeks/chin below sunglasses!)
    for _, area, x0, y0, x1, y1 in comps[1:]:
        cx = (x0 + x1) * 0.5
        cy = (y0 + y1) * 0.5
        cy0 = (miny + maxy) * 0.5
        bw = x1 - x0 + 1
        # Must be horizontally centered with primary face AND clearly above/below (never a hand to the side!)
        horiz_aligned = abs(cx - cx0) <= max(bw0, bw) * 0.26
        vert_separated = abs(cy - cy0) >= min(maxy - miny + 1, y1 - y0 + 1) * 0.55
        vert_gap = max(y0 - maxy, miny - y1)
        if horiz_aligned and vert_separated and vert_gap <= max(bw0, bw) * 0.55 and bw <= bw0 * 1.45:
            minx = min(minx, x0)
            miny = min(miny, y0)
            maxx = max(maxx, x1)
            maxy = max(maxy, y1)
            bw0 = maxx - minx + 1
            cx0 = (minx + maxx) * 0.5

    # Trim asymmetric side protrusions in the lower half (e.g. a raised hand/thumb touching the jaw/neck)
    bh_pre = max(4, maxy - miny + 1)
    upper_y_end = miny + max(3, int(bh_pre * 0.30))
    u_minx, u_maxx = gw, -1
    for yy in range(miny, min(max_y, upper_y_end + 1)):
        for xx in range(minx, maxx + 1):
            if mask[yy * gw + xx]:
                if xx < u_minx:
                    u_minx = xx
                if xx > u_maxx:
                    u_maxx = xx
    if u_maxx > u_minx + 3:
        u_bw = u_maxx - u_minx + 1
        pad_x = max(1, int(round(u_bw * 0.08)))
        if maxx > u_maxx + max(2, int(u_bw * 0.16)):
            maxx = min(maxx, u_maxx + pad_x)
        if minx < u_minx - max(2, int(u_bw * 0.16)):
            minx = max(minx, u_minx - pad_x)

    # Enforce natural portrait face aspect ratio so neck/chest doesn't stretch too far down
    bw_final = max(6, maxx - minx + 1)
    bh_final = max(6, maxy - miny + 1)
    if bh_final > bw_final * 1.45:
        maxy = miny + int(round(bw_final * 1.38))

    sx = w / float(gw)
    sy = h / float(gh)
    return (
        max(0, int(minx * sx)),
        max(0, int(miny * sy)),
        min(w, int((maxx + 1) * sx)),
        min(h, int((maxy + 1) * sy)),
    )


def _grabcut_head(
    img_rgba: Image.Image,
    face_box: tuple[int, int, int, int],
) -> Optional[tuple[Image.Image, tuple[int, int, int, int]]]:
    """Segment head+hair with GrabCut seeded from the detected face box. Returns tight RGBA cutout."""
    try:
        import cv2  # type: ignore
        import numpy as np  # type: ignore
    except Exception:
        return None

    sw, sh = img_rgba.size
    fx0, fy0, fx1, fy1 = face_box
    fw = max(12, fx1 - fx0)
    fh = max(12, fy1 - fy0)
    fcx = (fx0 + fx1) * 0.5

    wx0 = max(0, int(round(fcx - fw * 0.95)))
    wx1 = min(sw, int(round(fcx + fw * 0.95)))
    wy0 = max(0, int(round(fy0 - fh * 0.75)))
    wy1 = min(sh, int(round(fy1 + fh * 0.45)))
    if wx1 - wx0 < 16 or wy1 - wy0 < 16:
        return None

    rgb = np.array(img_rgba.convert("RGB"))[wy0:wy1, wx0:wx1]
    ch, cw = rgb.shape[:2]
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)

    rfx0, rfy0, rfx1, rfy1 = fx0 - wx0, fy0 - wy0, fx1 - wx0, fy1 - wy0
    rfcx = (rfx0 + rfx1) * 0.5
    rfcy = (rfy0 + rfy1) * 0.5

    mask = np.full((ch, cw), cv2.GC_BGD, np.uint8)
    # Probable foreground: generous head+hair ellipse
    cv2.ellipse(mask, (int(rfcx), int(rfcy - fh * 0.18)), (int(fw * 0.78), int(fh * 0.92)),
                0, 0, 360, cv2.GC_PR_FGD, -1)
    # Probable background ring just outside, sure background beyond (already BGD)
    # Definite foreground: core of the face
    cv2.ellipse(mask, (int(rfcx), int(rfcy)), (max(2, int(fw * 0.30)), max(2, int(fh * 0.34))),
                0, 0, 360, cv2.GC_FGD, -1)
    # Region below the chin is neck/shirt: treat as probable background so the head ends at the jaw
    chin_y = min(ch - 1, int(rfy1 + fh * 0.32))
    mask[chin_y:, :] = cv2.GC_BGD

    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(bgr, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    except Exception:
        return None

    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # Keep only the connected component containing the face centre, close small holes
    n, labels = cv2.connectedComponents(fg)
    cx_i = max(0, min(cw - 1, int(rfcx)))
    cy_i = max(0, min(ch - 1, int(rfcy)))
    lab = labels[cy_i, cx_i]
    if lab == 0:
        return None
    fg = np.where(labels == lab, 255, 0).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, kernel)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, kernel)

    # Rounded jaw: below the face centre keep only an ellipse (beard allowed, neck/shirt removed)
    yy_i, xx_i = np.mgrid[0:ch, 0:cw]
    jaw = (((xx_i - rfcx) / (0.60 * fw)) ** 2 + ((yy_i - rfcy) / (0.66 * fh)) ** 2) > 1.0
    fg[(yy_i > rfcy) & jaw] = 0

    out = Image.fromarray(rgb).convert("RGBA")
    out.putalpha(Image.fromarray(fg))

    # Remove leftover sky-blue / foliage-green pixels outside the inner face (e.g. sky seen through hair)
    opx = out.load()
    for yy in range(ch):
        for xx in range(cw):
            r, g, b, a = opx[xx, yy]
            if a < 128:
                continue
            sky = b > r + 18 and b > g - 4 and b > 110
            cloud = max(r, g, b) > 205 and (max(r, g, b) - min(r, g, b)) < 30
            leaf = g > r + 10 and g > b + 16
            if sky or leaf or cloud:
                nx_c = (xx - rfcx) / max(1.0, fw * 0.34)
                ny_c = (yy - rfcy) / max(1.0, fh * 0.30)
                if nx_c * nx_c + ny_c * ny_c > 1.0:
                    opx[xx, yy] = (r, g, b, 0)
    bb = out.getbbox()
    if bb is None:
        return None
    face_in = (rfx0 - bb[0], rfy0 - bb[1], rfx1 - bb[0], rfy1 - bb[1])
    return out.crop(bb), face_in


def _extract_clean_head_cutout(
    img_rgba: Image.Image,
    face_box: tuple[int, int, int, int],
    used_rembg: bool,
) -> tuple[Image.Image, Optional[tuple[int, int, int, int]]]:
    """Cut out the real head; returns (cutout, face_box_inside_cutout)."""
    gc = _grabcut_head(img_rgba, face_box)
    if gc is not None and gc[0].width > 6 and gc[0].height > 6:
        return gc
    legacy = _extract_clean_head_cutout_legacy(img_rgba, face_box, used_rembg)
    return legacy, None


def _extract_clean_head_cutout_legacy(
    img_rgba: Image.Image,
    face_box: tuple[int, int, int, int],
    used_rembg: bool,
) -> Image.Image:
    """Colour-based fallback cutout."""

    sw, sh = img_rgba.size
    fx0, fy0, fx1, fy1 = face_box
    fw = max(12, fx1 - fx0)
    fh = max(12, fy1 - fy0)
    fcx = (fx0 + fx1) * 0.5
    fcy = (fy0 + fy1) * 0.5

    # Tight natural head + hair crop window around the located face
    hx0 = max(0, int(round(fcx - fw * 0.62)))
    hx1 = min(sw, int(round(fcx + fw * 0.62)))
    hy0 = max(0, int(round(fy0 - fh * 0.44)))
    hy1 = min(sh, int(round(fy1 + fh * 0.08)))
    crop = img_rgba.crop((hx0, hy0, hx1, hy1)).convert("RGBA")
    cw, ch = crop.size
    if cw < 6 or ch < 6:
        return crop

    px = crop.load()

    # Relative face coordinates inside crop
    rfx0 = fx0 - hx0
    rfy0 = fy0 - hy0
    rfx1 = fx1 - hx0
    rfy1 = fy1 - hy0
    rfcx = (rfx0 + rfx1) * 0.5
    rfcy = (rfy0 + rfy1) * 0.5

    if not used_rembg:
        # Sample background colors from top corners & upper side margins of the head crop
        bg_samples: list[RGB] = []
        for x in range(cw):
            bg_samples.append(px[x, 0][:3])
            if ch > 2:
                bg_samples.append(px[x, 1][:3])
        for y in range(int(ch * 0.75)):
            bg_samples.append(px[0, y][:3])
            bg_samples.append(px[cw - 1, y][:3])

        # Cluster border colors into up to 3 background tones + outdoor foliage/sky rules
        bg_primary = dominant_color(bg_samples, (240, 240, 240))
        far_samples = [c for c in bg_samples if color_distance_sq(c, bg_primary) > 9000]
        bg_secondary = dominant_color(far_samples, bg_primary) if len(far_samples) >= 8 else bg_primary

        def is_bg_pixel(rgb: RGB, x: int, y: int) -> bool:
            # Never erase interior face core (protects eyes, sunglasses, skin, mouth!)
            nx_core = (x - rfcx) / max(1.0, fw * 0.44)
            ny_core = (y - rfcy) / max(1.0, fh * 0.46)
            if (nx_core * nx_core + ny_core * ny_core) <= 1.0:
                return False

            if _is_outdoor_bg(rgb):
                return True
            if color_distance_sq(rgb, bg_primary) <= 14500:
                return True
            if color_distance_sq(rgb, bg_secondary) <= 11500:
                return True
            return False

        # Border flood-fill from top, left, right, and lower outer corners
        visited = bytearray(cw * ch)
        queue: deque[tuple[int, int]] = deque()

        def seed(x: int, y: int) -> None:
            idx = y * cw + x
            if visited[idx]:
                return
            if is_bg_pixel(px[x, y][:3], x, y):
                visited[idx] = 1
                queue.append((x, y))

        for x in range(cw):
            seed(x, 0)
            # Bottom corners outside jaw/neck
            if x < int(rfcx - fw * 0.34) or x > int(rfcx + fw * 0.34):
                seed(x, ch - 1)
        for y in range(ch):
            seed(0, y)
            seed(cw - 1, y)

        while queue:
            x, y = queue.popleft()
            r, g, b, _ = px[x, y]
            px[x, y] = (r, g, b, 0)
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < cw and 0 <= ny < ch:
                    nidx = ny * cw + nx
                    if not visited[nidx] and is_bg_pixel(px[nx, ny][:3], nx, ny):
                        visited[nidx] = 1
                        queue.append((nx, ny))

        # Also remove trapped interior sky/foliage pockets anywhere outside the inner eyes/glasses strip
        for y in range(ch):
            for x in range(cw):
                if px[x, y][3] < 128:
                    continue
                r, g, b, _ = px[x, y]
                if (b > r + 24 and b > g + 8) or (g > r + 10 and g > b + 16):
                    nx_c = (x - rfcx) / max(1.0, fw * 0.32)
                    ny_c = (y - rfcy) / max(1.0, fh * 0.22)
                    if nx_c * nx_c + ny_c * ny_c > 1.0:
                        px[x, y] = (r, g, b, 0)

        # Trim stray shoulders / backpack / side objects outside a natural head+hair silhouette envelope
        for y in range(ch):
            for x in range(cw):
                if px[x, y][3] < 128:
                    continue
                if y < rfy0:
                    rx_lim = fw * 0.58
                    ry_lim = fh * 0.72
                    ey = rfy0 + fh * 0.12
                elif y <= rfy1 - fh * 0.16:
                    rx_lim = fw * 0.55
                    ry_lim = fh * 0.56
                    ey = rfcy
                else:
                    # Smooth tapered jaw/chin (cuts off side straps/grass/hands cleanly)
                    rx_lim = fw * 0.42
                    ry_lim = fh * 0.52
                    ey = rfcy
                dx = (x - rfcx) / max(1.0, rx_lim)
                dy = (y - ey) / max(1.0, ry_lim)
                if dx * dx + dy * dy > 1.02:
                    r, g, b, _ = px[x, y]
                    px[x, y] = (r, g, b, 0)

        # Keep only the single largest connected component anchored at face center (removes stray leaves/hand tips!)
        seed_x = max(0, min(cw - 1, int(round(rfcx))))
        seed_y = max(0, min(ch - 1, int(round(rfcy))))
        if px[seed_x, seed_y][3] >= 128:
            keep = bytearray(cw * ch)
            kq: deque[tuple[int, int]] = deque([(seed_x, seed_y)])
            keep[seed_y * cw + seed_x] = 1
            while kq:
                x, y = kq.popleft()
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < cw and 0 <= ny < ch:
                        nidx = ny * cw + nx
                        if not keep[nidx] and px[nx, ny][3] >= 128:
                            keep[nidx] = 1
                            kq.append((nx, ny))
            for y in range(ch):
                for x in range(cw):
                    if not keep[y * cw + x] and px[x, y][3] >= 128:
                        r, g, b, _ = px[x, y]
                        px[x, y] = (r, g, b, 0)

    return _crop_to_opaque(crop)


def analyze_photo(photo_path: Optional[Path], prefer_rembg: bool = True) -> PhotoTraits:
    """Load a person's photo, locate face/head, extract clean cutout & 16-bit palette."""
    if photo_path is None or not photo_path.exists():
        blank = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        return PhotoTraits(
            skin_rgb=DEFAULT_SKIN,
            hair_rgb=DEFAULT_HAIR,
            beard_rgb=DEFAULT_HAIR,
            top_rgb=DEFAULT_TOP,
            pants_rgb=DEFAULT_PANTS,
            subject_rgba=blank,
            head_crop_rgba=blank,
            has_photo=False,
            used_rembg=False,
        )

    raw = Image.open(photo_path)
    raw = ImageOps.exif_transpose(raw).convert("RGBA")

    # Fast working resolution preserving crisp facial details (~320px max side)
    max_side = 320
    if max(raw.size) > max_side:
        scale = max_side / float(max(raw.size))
        new_size = (max(16, int(raw.width * scale)), max(16, int(raw.height * scale)))
        raw = raw.resize(new_size, Image.Resampling.BILINEAR)

    segmented, used_rembg = remove_background(raw, prefer_rembg=prefer_rembg)
    subject = _crop_to_opaque(segmented)

    sample_source = subject if used_rembg else raw
    sw, sh = sample_source.size
    face_box = _find_face_bbox(sample_source)

    if face_box is not None:
        fx0, fy0, fx1, fy1 = face_box
        fw = max(8, fx1 - fx0)
        fh = max(8, fy1 - fy0)

        face_pixels = _sample_region_pixels(
            sample_source,
            (fx0 + fw * 0.12) / sw,
            (fy0 + fh * 0.12) / sh,
            (fx1 - fw * 0.12) / sw,
            (fy1 - fh * 0.12) / sh,
        )
        skin_candidates = [c for c in face_pixels if is_skin_like(c) and c[0] > c[1] + 6]
        if skin_candidates:
            by_lum = sorted(skin_candidates, key=lambda c: c[0] * 3 + c[1] * 4 + c[2])
            lit_skin = by_lum[int(len(by_lum) * 0.65) :] or by_lum
            raw_skin = dominant_color(lit_skin, DEFAULT_SKIN)
        else:
            raw_skin = dominant_color(face_pixels, DEFAULT_SKIN)
        skin_rgb = quantize_16bit_rgb(raw_skin, step=8, boost_sat=False)

        crown_pixels = _sample_region_pixels(
            sample_source,
            max(0.0, (fx0 + fw * 0.06) / sw),
            max(0.0, (fy0 - fh * 0.25) / sh),
            min(1.0, (fx1 - fw * 0.06) / sw),
            min(1.0, (fy0 + fh * 0.14) / sh),
        )
        hair_candidates = [
            c
            for c in crown_pixels
            if is_hair_like(c)
            and color_distance_sq(c, skin_rgb) > 2200
            and not _is_outdoor_bg(c)
            and not (c[0] > c[1] + 55 and c[0] > 140)
        ]
        hair_rgb = quantize_16bit_rgb(dominant_color(hair_candidates, DEFAULT_HAIR), step=8)

        jaw_pixels = _sample_region_pixels(
            sample_source,
            max(0.0, (fx0 + fw * 0.15) / sw),
            max(0.0, (fy0 + fh * 0.72) / sh),
            min(1.0, (fx1 - fw * 0.15) / sw),
            min(1.0, (fy1 + fh * 0.12) / sh),
        )
        beard_candidates = [
            c for c in jaw_pixels if is_hair_like(c) and color_distance_sq(c, skin_rgb) > 1800
        ]
        beard_rgb = (
            quantize_16bit_rgb(dominant_color(beard_candidates, hair_rgb), step=8)
            if len(beard_candidates) >= max(6, len(jaw_pixels) // 6)
            else hair_rgb
        )

        torso_pixels = _sample_region_pixels(
            sample_source,
            max(0.0, (fx0 - fw * 0.45) / sw),
            min(0.95, (fy1 + fh * 0.35) / sh),
            min(1.0, (fx1 + fw * 0.45) / sw),
            min(1.0, (fy1 + fh * 1.75) / sh),
        )
        non_skin_torso = [
            c for c in torso_pixels if color_distance_sq(c, skin_rgb) > 2400 and not _is_outdoor_bg(c)
        ]
        top_rgb = quantize_16bit_rgb(dominant_color(non_skin_torso or torso_pixels, DEFAULT_TOP), step=8)

        pants_y0 = (fy1 + fh * 2.0) / sh
        if pants_y0 < 0.88:
            pants_pixels = _sample_region_pixels(
                sample_source,
                max(0.0, (fx0 - fw * 0.35) / sw),
                pants_y0,
                min(1.0, (fx1 + fw * 0.35) / sw),
                min(1.0, pants_y0 + 0.18),
            )
            pants_rgb = quantize_16bit_rgb(dominant_color(pants_pixels, DEFAULT_PANTS), step=8)
        else:
            pants_rgb = DEFAULT_PANTS if color_distance_sq(top_rgb, DEFAULT_PANTS) > 6000 else (48, 52, 62)

        head_crop, head_face_box = _extract_clean_head_cutout(sample_source, face_box, used_rembg=used_rembg)
    else:
        sw, sh = subject.size
        aspect = sw / max(1.0, float(sh))
        head_bottom = 0.24 if aspect < 0.58 else 0.58
        face_pixels = _sample_region_pixels(subject, 0.34, head_bottom * 0.38, 0.66, head_bottom * 0.74)
        skin_candidates = [c for c in face_pixels if is_skin_like(c)]
        skin_rgb = quantize_16bit_rgb(
            dominant_color(skin_candidates or face_pixels, DEFAULT_SKIN), step=8, boost_sat=False
        )
        crown_pixels = _sample_region_pixels(subject, 0.22, 0.02, 0.78, head_bottom * 0.32)
        hair_candidates = [
            c for c in crown_pixels if is_hair_like(c) and color_distance_sq(c, skin_rgb) > 2200
        ]
        hair_rgb = quantize_16bit_rgb(dominant_color(hair_candidates or crown_pixels, DEFAULT_HAIR), step=8)
        beard_rgb = hair_rgb
        torso_pixels = _sample_region_pixels(subject, 0.22, head_bottom, 0.78, min(1.0, head_bottom + 0.34))
        top_rgb = quantize_16bit_rgb(dominant_color(torso_pixels, DEFAULT_TOP), step=8)
        pants_rgb = DEFAULT_PANTS
        head_crop = _crop_to_opaque(subject.crop((0, 0, sw, max(8, int(sh * head_bottom)))))
        head_face_box = None

    return PhotoTraits(
        skin_rgb=skin_rgb,
        hair_rgb=hair_rgb,
        beard_rgb=beard_rgb,
        top_rgb=top_rgb,
        pants_rgb=pants_rgb,
        subject_rgba=subject,
        head_crop_rgba=head_crop,
        has_photo=True,
        used_rembg=used_rembg,
        head_face_box=head_face_box,
    )


def _pixelize_real_head_16bit_old(
    head_crop_rgba: Image.Image,
    max_w: int,
    max_h: int,
    palette_colors: int = 16,
) -> Image.Image:
    """Convert a real-photo head cutout into a crisp, zero-blur 16-bit pixel-art portrait sprite.

    Preserves exact facial likeness, hair silhouette, glasses, beard, and expression on a strict
    discrete 16-bit palette with binary alpha (0 or 255) and zero dithering/antialiasing.
    """
    crop = _crop_to_opaque(head_crop_rgba)
    if crop.width <= 2 or crop.height <= 2:
        return Image.new("RGBA", (max_w, max_h), (0, 0, 0, 0))

    # Preserve aspect ratio cleanly within (max_w, max_h)
    scale = min(max_w / float(crop.width), max_h / float(crop.height))
    tw = max(8, int(round(crop.width * scale)))
    th = max(8, int(round(crop.height * scale)))

    # Boost contrast, color punch, and sharpness BEFORE downsampling so eyes/glasses/mouth stay readable!
    rgb = crop.convert("RGB")
    alpha = crop.getchannel("A")
    rgb = ImageEnhance.Brightness(rgb).enhance(1.08)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.30)
    rgb = ImageEnhance.Color(rgb).enhance(1.22)
    rgb = rgb.filter(ImageFilter.UnsharpMask(radius=1.2, percent=140, threshold=2))

    # Clean area downscale for RGB + crisp alpha resampling
    small_rgb = rgb.resize((tw, th), Image.Resampling.BOX)
    small_alpha = alpha.resize((tw, th), Image.Resampling.BOX)

    # Quantize ONLY opaque pixels to an authentic 16-bit palette (no dithering -> zero noise!)
    # Replace transparent pixels with an unused chroma key before median-cut so background doesn't waste palette slots
    a_px = small_alpha.load()
    r_px = small_rgb.load()
    opaque_pixels: list[RGB] = []
    for y in range(th):
        for x in range(tw):
            if a_px[x, y] >= 135:
                opaque_pixels.append(r_px[x, y])

    if not opaque_pixels:
        return Image.new("RGBA", (tw, th), (0, 0, 0, 0))

    # Build median-cut 16-bit palette strictly from the opaque head pixels
    strip = Image.new("RGB", (len(opaque_pixels), 1))
    strip.putdata(opaque_pixels)
    q_strip = strip.quantize(colors=palette_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    raw_pal = q_strip.getpalette() or []
    pal_rgb: list[RGB] = []
    for i in range(min(palette_colors, len(raw_pal) // 3)):
        c = (raw_pal[i * 3], raw_pal[i * 3 + 1], raw_pal[i * 3 + 2])
        pal_rgb.append(quantize_16bit_rgb(c, step=8, boost_sat=False))

    out = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    dst = out.load()
    for y in range(th):
        for x in range(tw):
            if a_px[x, y] >= 135:
                nr, ng, nb = nearest_palette_color(r_px[x, y], pal_rgb)
                dst[x, y] = (nr, ng, nb, 255)

    # Despeckle isolated 1px pixels and thin 1px dangling spikes around edges for a clean 16-bit silhouette
    cleaned = out.copy()
    for _ in range(2):
        src_p = cleaned.load()
        nxt = cleaned.copy()
        dst_p = nxt.load()
        for y in range(th):
            for x in range(tw):
                if src_p[x, y][3] < 128:
                    continue
                neighbors = 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < tw and 0 <= ny < th and src_p[nx, ny][3] >= 128:
                        neighbors += 1
                # Remove 1px tips/spikes on the lower half (chin/neck) and isolated single pixels anywhere
                if neighbors <= 1 or (y >= th * 0.65 and neighbors <= 2 and (
                    (x == 0 or src_p[x - 1, y][3] < 128) and (x == tw - 1 or src_p[x + 1, y][3] < 128)
                )):
                    dst_p[x, y] = (0, 0, 0, 0)
        cleaned = nxt

    return _crop_to_opaque(cleaned)


def _normalize_head_colors(rgb: Image.Image, alpha: Image.Image, monochrome: bool = False) -> Image.Image:
    """Give every head the same exposure/contrast/saturation so the roster looks uniform."""
    import numpy as np  # local import: numpy ships with the OpenCV install

    arr = np.asarray(rgb, dtype=np.float32)
    mask = np.asarray(alpha) >= 128
    if mask.sum() < 20:
        return rgb
    lum = arr[..., 0] * 0.299 + arr[..., 1] * 0.587 + arr[..., 2] * 0.114
    lo, hi = np.percentile(lum[mask], [4, 96])
    hi = max(hi, lo + 30)
    # Stretch to a shared target range, then pull the mean to a shared mid value
    t_lo, t_hi = 36.0, 224.0
    gain = (t_hi - t_lo) / (hi - lo)
    gain = float(np.clip(gain, 0.8, 1.7))  # don't blow out flat/monochrome photos
    arr = (arr - lo) * gain + t_lo
    arr = np.clip(arr, 0, 255)
    lum2 = arr[..., 0] * 0.299 + arr[..., 1] * 0.587 + arr[..., 2] * 0.114
    mean = float(lum2[mask].mean())
    gamma = np.log(138.0 / 255.0) / np.log(max(mean, 1.0) / 255.0)
    gamma = float(np.clip(gamma, 0.8, 1.3))
    arr = 255.0 * (arr / 255.0) ** gamma

    # Monochrome/sepia photos (single dominant hue): re-tint through a neutral skin gradient
    chroma = arr.max(axis=2) - arr.min(axis=2)
    r_, g_, b_ = arr[..., 0], arr[..., 1], arr[..., 2]
    ratio = (r_ - b_)[mask] / np.maximum(r_[mask], 1.0)
    if monochrome:
        l = (arr[..., 0] * 0.299 + arr[..., 1] * 0.587 + arr[..., 2] * 0.114) / 255.0
        dark = np.array([26.0, 18.0, 20.0])
        light = np.array([238.0, 192.0, 164.0])
        arr = dark[None, None, :] + (light - dark)[None, None, :] * l[..., None]
        out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
        return out

    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    out = ImageEnhance.Color(out).enhance(1.18)
    return out


def pixelize_real_head_16bit(
    head_crop_rgba: Image.Image,
    face_box: Optional[tuple[int, int, int, int]],
    canvas_w: int,
    canvas_h: int,
    face_px: int,
    chin_row: int,
    palette_colors: int = 16,
    monochrome: bool = False,
) -> Image.Image:
    """Uniform 16-bit head patch.

    Every head is scaled so the *face* has the same width (`face_px`), centred horizontally, with the
    chin on the same row (`chin_row`) of a fixed `canvas_w` x `canvas_h` patch. Colours are normalised.
    """
    if head_crop_rgba.width <= 2 or head_crop_rgba.height <= 2:
        return Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))

    cw, ch = head_crop_rgba.size
    if face_box is None:
        face_box = (int(cw * 0.15), int(ch * 0.25), int(cw * 0.85), int(ch * 0.85))
    fx0, fy0, fx1, fy1 = face_box
    fw = max(4, fx1 - fx0)
    fcx = (fx0 + fx1) * 0.5
    scale = face_px / float(fw)

    rgb = head_crop_rgba.convert("RGB")
    alpha = head_crop_rgba.getchannel("A")
    rgb = _normalize_head_colors(rgb, alpha, monochrome=monochrome)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.12)
    rgb = rgb.filter(ImageFilter.UnsharpMask(radius=1.2, percent=120, threshold=2))

    tw = max(4, int(round(cw * scale)))
    th = max(4, int(round(ch * scale)))
    s_rgb = rgb.resize((tw, th), Image.Resampling.BOX)
    s_a = alpha.resize((tw, th), Image.Resampling.BOX)

    # Paste onto the fixed canvas: face centre -> canvas centre, chin (face bottom) -> chin_row
    ox = int(round(canvas_w / 2.0 - fcx * scale))
    oy = int(round(chin_row - fy1 * scale))
    canvas_rgb = Image.new("RGB", (canvas_w, canvas_h), (0, 0, 0))
    canvas_a = Image.new("L", (canvas_w, canvas_h), 0)
    canvas_rgb.paste(s_rgb, (ox, oy))
    canvas_a.paste(s_a, (ox, oy))

    a_px = canvas_a.load()
    r_px = canvas_rgb.load()
    opaque = [r_px[x, y] for y in range(canvas_h) for x in range(canvas_w) if a_px[x, y] >= 135]
    if not opaque:
        return Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))

    strip = Image.new("RGB", (len(opaque), 1))
    strip.putdata(opaque)
    q = strip.quantize(colors=palette_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    raw_pal = q.getpalette() or []
    pal = [
        quantize_16bit_rgb((raw_pal[i * 3], raw_pal[i * 3 + 1], raw_pal[i * 3 + 2]), step=8, boost_sat=False)
        for i in range(min(palette_colors, len(raw_pal) // 3))
    ]

    out = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    dst = out.load()
    for y in range(canvas_h):
        for x in range(canvas_w):
            if a_px[x, y] >= 135:
                nr, ng, nb = nearest_palette_color(r_px[x, y], pal)
                dst[x, y] = (nr, ng, nb, 255)

    # Drop isolated single pixels
    src = out.copy().load()
    for y in range(canvas_h):
        for x in range(canvas_w):
            if src[x, y][3] < 128:
                continue
            n = sum(
                1
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))
                if 0 <= nx < canvas_w and 0 <= ny < canvas_h and src[nx, ny][3] >= 128
            )
            if n <= 1:
                dst[x, y] = (0, 0, 0, 0)
    return out


def pixelize_head_patch(
    head_crop_rgba: Image.Image,
    target_w: int,
    target_h: int,
    palette: list[RGB],
) -> Image.Image:
    """Legacy helper: convert cropped head into a palette-snapped patch."""
    if head_crop_rgba.width <= 1 or head_crop_rgba.height <= 1 or not palette:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    rgb = ImageEnhance.Contrast(head_crop_rgba.convert("RGB")).enhance(1.25)
    alpha = head_crop_rgba.getchannel("A")
    boosted = rgb.convert("RGBA")
    boosted.putalpha(alpha)
    small = boosted.resize((target_w, target_h), Image.Resampling.BOX)
    out = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    src_px = small.load()
    dst_px = out.load()
    for y in range(target_h):
        for x in range(target_w):
            r, g, b, a = src_px[x, y]
            if a >= 120:
                nr, ng, nb = nearest_palette_color((r, g, b), palette)
                dst_px[x, y] = (nr, ng, nb, 255)
    return out
