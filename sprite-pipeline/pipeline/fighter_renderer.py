"""16-bit horizontal beat-'em-up fighter sprite renderer (48x48 and 32x32, zero antialiasing)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional

from PIL import Image

from .palette import (
    DEFAULT_ACCENT,
    DEFAULT_GLASSES,
    DEFAULT_SHOES,
    DEFAULT_TATTOO,
    ColorRamp,
    RGB,
    RGBA,
    hex_to_rgb,
    make_16bit_ramp,
    rgb_to_rgba,
)
from .photo_analyzer import PhotoTraits, pixelize_head_patch, pixelize_real_head_16bit
from .pixel_canvas import PixelCanvas

# Canonical animation layout required for Phaser 3 beat-'em-up export
ANIMATION_SPEC: list[tuple[str, int, int, int]] = [
    # (state_name, frame_count, default_fps, default_repeat)
    ("idle", 2, 4, -1),
    ("walk", 2, 7, -1),
    ("attack", 2, 10, 0),
    ("block", 1, 6, 0),
]

BUILD_ALIASES = {
    "slim": "slim",
    "esile": "slim",
    "magro": "slim",
    "snello": "slim",
    "average": "average",
    "media": "average",
    "normale": "average",
    "athletic": "athletic",
    "atletico": "athletic",
    "muscoloso": "athletic",
    "fit": "athletic",
    "stocky": "stocky",
    "robusto": "stocky",
    "compatto": "stocky",
    "heavy": "heavy",
    "pesante": "heavy",
    "corpulento": "heavy",
    "grosso": "heavy",
}

HAIR_ALIASES = {
    "short": "short",
    "corti": "short",
    "long": "long",
    "lunghi": "long",
    "spiky": "spiky",
    "a_punta": "spiky",
    "punta": "spiky",
    "curly": "curly",
    "ricci": "curly",
    "bald": "bald",
    "calvo": "bald",
    "rasato": "bald",
    "ponytail": "ponytail",
    "coda": "ponytail",
    "mohawk": "mohawk",
    "cresta": "mohawk",
    "afro": "afro",
    "bob": "bob",
    "caschetto": "bob",
    "voluminous": "voluminous",
    "molti": "voluminous",
    "folti": "voluminous",
    "nest": "nest",
    "nido": "nest",
}

BEARD_ALIASES = {
    "none": "none",
    "nessuna": "none",
    "stubble": "stubble",
    "incolta": "stubble",
    "short": "short",
    "corta": "short",
    "full": "full",
    "lunga": "full",
    "folta": "full",
    "goatee": "goatee",
    "pizzetto": "goatee",
    "mustache": "mustache",
    "baffi": "mustache",
}

GLASSES_ALIASES = {
    "none": "none",
    "nessuno": "none",
    "square": "square",
    "quadrati": "square",
    "vista": "square",
    "round": "round",
    "tondi": "round",
    "sunglasses": "sunglasses",
    "sole": "sunglasses",
    "visor": "visor",
    "visiera": "visor",
}

TATTOO_ALIASES = {
    "right_arm": "front_arm",
    "front_arm": "front_arm",
    "braccio_dx": "front_arm",
    "left_arm": "back_arm",
    "back_arm": "back_arm",
    "braccio_sx": "back_arm",
    "arms": "both_arms",
    "both_arms": "both_arms",
    "braccia": "both_arms",
    "forearm": "forearm",
    "avambraccio": "forearm",
    "neck": "neck",
    "collo": "neck",
    "chest": "chest",
    "petto": "chest",
    "face": "face",
    "viso": "face",
}


@dataclass
class CharacterSpec:
    """Normalized visual specification for one fighter."""

    id: str
    name: str
    build: str = "average"  # slim, average, athletic, stocky, heavy
    hair_style: str = "short"
    hair_color: Optional[str] = None  # "auto" or "#rrggbb"
    beard_style: str = "none"
    beard_color: Optional[str] = None
    glasses_style: str = "none"
    glasses_color: Optional[str] = None
    tattoos: list[str] = field(default_factory=list)
    tattoo_color: Optional[str] = None
    skin_tone: Optional[str] = None
    top_color: Optional[str] = None
    sleeves: str = "auto"  # auto, short, long, sleeveless
    pants_color: Optional[str] = None
    shoes_color: Optional[str] = None
    accent_color: Optional[str] = None
    head_mode: str = "photo_portrait"  # photo_portrait, hybrid, pixel_art, photo_head
    attack_fx: bool = True
    tall: bool = False
    monochrome: bool = False
    aquiline_nose: bool = False

    @classmethod
    def from_dict(cls, char_id: str, raw: dict[str, Any]) -> "CharacterSpec":
        hair_raw = raw.get("hair", raw.get("capelli", {}))
        if isinstance(hair_raw, str):
            hair_style, hair_color = hair_raw, None
        elif isinstance(hair_raw, dict):
            hair_style = str(hair_raw.get("style", hair_raw.get("stile", "short")))
            hair_color = hair_raw.get("color", hair_raw.get("colore"))
        else:
            hair_style, hair_color = "short", None

        beard_raw = raw.get("beard", raw.get("barba", "none"))
        if isinstance(beard_raw, str):
            beard_style, beard_color = beard_raw, None
        elif isinstance(beard_raw, dict):
            beard_style = str(beard_raw.get("style", beard_raw.get("stile", "none")))
            beard_color = beard_raw.get("color", beard_raw.get("colore"))
        else:
            beard_style, beard_color = "none", None

        glasses_raw = raw.get("glasses", raw.get("occhiali", "none"))
        if isinstance(glasses_raw, str):
            glasses_style, glasses_color = glasses_raw, None
        elif isinstance(glasses_raw, dict):
            glasses_style = str(glasses_raw.get("style", glasses_raw.get("stile", "none")))
            glasses_color = glasses_raw.get("color", glasses_raw.get("colore"))
        elif isinstance(glasses_raw, bool):
            glasses_style, glasses_color = ("square" if glasses_raw else "none"), None
        else:
            glasses_style, glasses_color = "none", None

        tattoos_raw = raw.get("tattoos", raw.get("tatuaggi", []))
        tattoo_color = raw.get("tattoo_color")
        tattoos_list: list[str] = []
        if isinstance(tattoos_raw, str):
            tattoos_list = [tattoos_raw]
        elif isinstance(tattoos_raw, list):
            tattoos_list = [str(t) for t in tattoos_raw]
        elif isinstance(tattoos_raw, dict):
            locs = tattoos_raw.get("locations", tattoos_raw.get("zone", []))
            tattoos_list = [str(t) for t in locs] if isinstance(locs, list) else [str(locs)]
            tattoo_color = tattoos_raw.get("color", tattoos_raw.get("colore", tattoo_color))

        norm_tattoos: list[str] = []
        for t in tattoos_list:
            mapped = TATTOO_ALIASES.get(t.strip().lower(), t.strip().lower())
            if mapped == "both_arms":
                norm_tattoos.extend(["front_arm", "back_arm"])
            elif mapped:
                norm_tattoos.append(mapped)

        outfit = raw.get("outfit", raw.get("abbigliamento", {}))
        if not isinstance(outfit, dict):
            outfit = {}

        build_raw = str(raw.get("build", raw.get("corporatura", "average"))).strip().lower()
        build = BUILD_ALIASES.get(build_raw, "average")

        return cls(
            id=char_id,
            name=str(raw.get("name", raw.get("nome", char_id.title()))),
            build=build,
            hair_style=HAIR_ALIASES.get(hair_style.strip().lower(), "short"),
            hair_color=None if (not hair_color or str(hair_color).lower() == "auto") else str(hair_color),
            beard_style=BEARD_ALIASES.get(beard_style.strip().lower(), "none"),
            beard_color=None if (not beard_color or str(beard_color).lower() == "auto") else str(beard_color),
            glasses_style=GLASSES_ALIASES.get(glasses_style.strip().lower(), "none"),
            glasses_color=None
            if (not glasses_color or str(glasses_color).lower() == "auto")
            else str(glasses_color),
            tattoos=sorted(set(norm_tattoos)),
            tattoo_color=None
            if (not tattoo_color or str(tattoo_color).lower() == "auto")
            else str(tattoo_color),
            skin_tone=None
            if (not raw.get("skin_tone") or str(raw.get("skin_tone")).lower() == "auto")
            else str(raw.get("skin_tone")),
            top_color=outfit.get("top_color", raw.get("top_color")),
            sleeves=str(outfit.get("sleeves", raw.get("sleeves", "auto"))).strip().lower(),
            pants_color=outfit.get("pants_color", raw.get("pants_color")),
            shoes_color=outfit.get("shoes_color", raw.get("shoes_color")),
            accent_color=outfit.get("accent_color", raw.get("accent_color")),
            head_mode=str(raw.get("head_mode", "photo_portrait")).strip().lower(),
            attack_fx=bool(raw.get("attack_fx", True)),
            tall=bool(raw.get("tall", raw.get("alto", False))),
            monochrome=bool(raw.get("monochrome", False)),
            aquiline_nose=bool(raw.get("aquiline_nose", raw.get("naso_aquilino", False))),
        )


@dataclass(frozen=True)
class FighterPalette:
    skin: ColorRamp
    hair: ColorRamp
    beard: ColorRamp
    top: ColorRamp
    pants: ColorRamp
    shoes: ColorRamp
    accent: ColorRamp
    glasses_frame: RGBA
    glasses_lens: RGBA
    glasses_glint: RGBA
    tattoo: RGBA
    tattoo_dark: RGBA
    outline: RGBA


def resolve_palette(spec: CharacterSpec, photo: PhotoTraits) -> FighterPalette:
    def pick(override: Optional[str], fallback: RGB) -> RGB:
        if override and override.lower() != "auto":
            return hex_to_rgb(override)
        return fallback

    skin_rgb = pick(spec.skin_tone, photo.skin_rgb)
    hair_rgb = pick(spec.hair_color, photo.hair_rgb)
    beard_rgb = pick(spec.beard_color, photo.beard_rgb if spec.beard_color is None else hair_rgb)
    if spec.hair_color and not spec.beard_color:
        beard_rgb = hair_rgb
    top_rgb = pick(spec.top_color, photo.top_rgb)
    pants_rgb = pick(spec.pants_color, photo.pants_rgb)
    shoes_rgb = pick(spec.shoes_color, DEFAULT_SHOES)
    accent_rgb = pick(spec.accent_color, DEFAULT_ACCENT)
    glasses_rgb = pick(spec.glasses_color, DEFAULT_GLASSES)
    tattoo_rgb = pick(spec.tattoo_color, DEFAULT_TATTOO)

    if spec.glasses_style == "sunglasses":
        lens = (20, 24, 38, 255)
        glint = (190, 224, 255, 255)
    elif spec.glasses_style == "visor":
        lens = (232, 64, 72, 255)
        glint = (255, 232, 180, 255)
    else:
        lens = (164, 214, 244, 255)
        glint = (244, 252, 255, 255)

    return FighterPalette(
        skin=make_16bit_ramp(skin_rgb, natural_skin=True),
        hair=make_16bit_ramp(hair_rgb),
        beard=make_16bit_ramp(beard_rgb),
        top=make_16bit_ramp(top_rgb),
        pants=make_16bit_ramp(pants_rgb),
        shoes=make_16bit_ramp(shoes_rgb),
        accent=make_16bit_ramp(accent_rgb),
        glasses_frame=rgb_to_rgba(glasses_rgb),
        glasses_lens=lens,
        glasses_glint=glint,
        tattoo=rgb_to_rgba(tattoo_rgb),
        tattoo_dark=(
            max(0, tattoo_rgb[0] - 18),
            max(0, tattoo_rgb[1] - 18),
            max(0, tattoo_rgb[2] - 18),
            255,
        ),
        outline=(18, 14, 28, 255),
    )


@dataclass(frozen=True)
class BuildMetrics:
    """Proportion metrics tuned per resolution (48 or 32) and build (corporatura)."""

    head_w: int
    head_h: int
    torso_w: int
    shoulder_extra: int
    torso_h: int
    leg_h: int
    leg_thick: int
    arm_thick: int
    fist_size: int
    foot_w: int
    foot_h: int
    belly_extra: int = 0


def get_build_metrics(frame_size: int, build: str, tall: bool = False) -> BuildMetrics:
    if frame_size <= 32:
        table_32 = {
            "slim": BuildMetrics(7, 7, 6, 0, 8, 8, 2, 2, 3, 4, 2, 0),
            "average": BuildMetrics(8, 7, 7, 1, 8, 8, 3, 2, 3, 4, 2, 0),
            "athletic": BuildMetrics(8, 7, 8, 2, 8, 8, 3, 3, 3, 4, 2, 0),
            "stocky": BuildMetrics(8, 7, 9, 1, 8, 7, 3, 3, 3, 4, 2, 1),
            "heavy": BuildMetrics(8, 7, 10, 1, 9, 7, 3, 3, 4, 5, 2, 2),
        }
        m = table_32.get(build, table_32["average"])
        if tall:
            return BuildMetrics(
                m.head_w, m.head_h, m.torso_w, m.shoulder_extra,
                m.torso_h + 1, m.leg_h + 1, m.leg_thick, m.arm_thick,
                m.fist_size, m.foot_w, m.foot_h, m.belly_extra,
            )
        return m

    # Native 48x48 hero proportions
    table_48 = {
        "slim": BuildMetrics(10, 10, 8, 0, 12, 12, 3, 3, 4, 5, 3, 0),
        "average": BuildMetrics(11, 11, 10, 1, 12, 12, 4, 3, 4, 6, 3, 0),
        "athletic": BuildMetrics(11, 11, 11, 3, 12, 12, 4, 4, 5, 6, 3, 0),
        "stocky": BuildMetrics(11, 11, 12, 2, 12, 10, 5, 4, 5, 6, 3, 1),
        "heavy": BuildMetrics(12, 11, 14, 2, 13, 10, 5, 4, 5, 7, 3, 2),
    }
    m = table_48.get(build, table_48["average"])
    if tall:
        return BuildMetrics(
            m.head_w, m.head_h, m.torso_w, m.shoulder_extra,
            m.torso_h + 1, m.leg_h + 2, m.leg_thick, m.arm_thick,
            m.fist_size, m.foot_w, m.foot_h, m.belly_extra,
        )
    return m


@dataclass(frozen=True)
class PoseParams:
    """Articulated pose offsets relative to neutral character anchor."""

    body_dx: int
    body_dy: int
    head_dx: int
    head_dy: int
    lean_x: int
    # Legs: foot x-offset from center, knee bend forward offset, foot lift y
    front_foot_dx: int
    front_foot_lift: int
    front_knee_dx: int
    back_foot_dx: int
    back_foot_lift: int
    back_knee_dx: int
    # Arms: elbow & hand offsets relative to shoulder
    front_elbow: tuple[int, int]
    front_hand: tuple[int, int]
    back_elbow: tuple[int, int]
    back_hand: tuple[int, int]
    expression: str  # "neutral", "fierce", "brace"
    front_arm_over_face: bool = False
    punch_fx: bool = False


def get_pose(state: str, frame_idx: int, frame_size: int) -> PoseParams:
    """Return crisp hand-tuned fighting poses for 48x48 and 32x32 grids."""
    s = 1.0 if frame_size >= 48 else (32.0 / 48.0)

    def sc(v: int) -> int:
        if v == 0:
            return 0
        sign = 1 if v > 0 else -1
        return sign * max(1, int(round(abs(v) * s)))

    if state == "idle":
        if frame_idx == 0:
            return PoseParams(
                body_dx=0,
                body_dy=0,
                head_dx=0,
                head_dy=0,
                lean_x=0,
                front_foot_dx=sc(5),
                front_foot_lift=0,
                front_knee_dx=sc(3),
                back_foot_dx=sc(-5),
                back_foot_lift=0,
                back_knee_dx=sc(-2),
                front_elbow=(sc(-3), sc(5)),
                front_hand=(sc(3), sc(2)),
                back_elbow=(sc(4), sc(4)),
                back_hand=(sc(8), sc(-1)),
                expression="neutral",
            )
        return PoseParams(
            body_dx=0,
            body_dy=1,
            head_dx=0,
            head_dy=1,
            lean_x=0,
            front_foot_dx=sc(5),
            front_foot_lift=0,
            front_knee_dx=sc(4),
            back_foot_dx=sc(-5),
            back_foot_lift=0,
            back_knee_dx=sc(-3),
            front_elbow=(sc(-3), sc(6)),
            front_hand=(sc(4), sc(3)),
            back_elbow=(sc(4), sc(5)),
            back_hand=(sc(8), sc(0)),
            expression="neutral",
        )

    if state == "walk":
        if frame_idx == 0:
            return PoseParams(
                body_dx=sc(1),
                body_dy=0,
                head_dx=sc(1),
                head_dy=0,
                lean_x=1,
                front_foot_dx=sc(7),
                front_foot_lift=0,
                front_knee_dx=sc(5),
                back_foot_dx=sc(-7),
                back_foot_lift=1,
                back_knee_dx=sc(-3),
                front_elbow=(sc(-5), sc(5)),
                front_hand=(sc(-3), sc(8)),
                back_elbow=(sc(5), sc(4)),
                back_hand=(sc(9), sc(1)),
                expression="neutral",
            )
        return PoseParams(
            body_dx=0,
            body_dy=-1,
            head_dx=sc(1),
            head_dy=-1,
            lean_x=1,
            front_foot_dx=sc(-5),
            front_foot_lift=1,
            front_knee_dx=sc(-1),
            back_foot_dx=sc(6),
            back_foot_lift=0,
            back_knee_dx=sc(4),
            front_elbow=(sc(4), sc(5)),
            front_hand=(sc(8), sc(1)),
            back_elbow=(sc(-7), sc(4)),
            back_hand=(sc(-6), sc(7)),
            expression="neutral",
        )

    if state == "attack":
        if frame_idx == 0:
            # Wind-up / chambered strike
            return PoseParams(
                body_dx=sc(-2),
                body_dy=1,
                head_dx=sc(-1),
                head_dy=1,
                lean_x=-1,
                front_foot_dx=sc(5),
                front_foot_lift=0,
                front_knee_dx=sc(4),
                back_foot_dx=sc(-6),
                back_foot_lift=0,
                back_knee_dx=sc(-4),
                front_elbow=(sc(-6), sc(4)),
                front_hand=(sc(-3), sc(5)),
                back_elbow=(sc(4), sc(3)),
                back_hand=(sc(8), sc(-1)),
                expression="fierce",
            )
        # Full forward punch / strike (colpo in avanti)
        return PoseParams(
            body_dx=sc(3),
            body_dy=1,
            head_dx=sc(4),
            head_dy=1,
            lean_x=2,
            front_foot_dx=sc(9),
            front_foot_lift=0,
            front_knee_dx=sc(7),
            back_foot_dx=sc(-7),
            back_foot_lift=0,
            back_knee_dx=sc(-4),
            front_elbow=(sc(7), sc(0)),
            front_hand=(sc(15), sc(-1)),
            back_elbow=(sc(-5), sc(4)),
            back_hand=(sc(-4), sc(7)),
            expression="fierce",
            punch_fx=True,
        )

    # Block (guardia/parata)
    return PoseParams(
        body_dx=sc(-1),
        body_dy=sc(2),
        head_dx=sc(-1),
        head_dy=sc(2),
        lean_x=-1,
        front_foot_dx=sc(4),
        front_foot_lift=0,
        front_knee_dx=sc(5),
        back_foot_dx=sc(-5),
        back_foot_lift=0,
        back_knee_dx=sc(-4),
        front_elbow=(sc(2), sc(4)),
        front_hand=(sc(5), sc(-5)),
        back_elbow=(sc(5), sc(3)),
        back_hand=(sc(8), sc(-5)),
        expression="brace",
        front_arm_over_face=True,
    )


class FighterRenderer:
    """Renders all 4 beat-'em-up states for a single character at 32x32 or 48x48."""

    def __init__(self, spec: CharacterSpec, photo: PhotoTraits, frame_size: int = 48) -> None:
        if frame_size not in (32, 48):
            raise ValueError(f"Unsupported frame_size {frame_size}; use 32 or 48.")
        self.spec = spec
        self.photo = photo
        self.frame_size = frame_size
        self.pal = resolve_palette(spec, photo)
        self.use_real_photo_head = (
            spec.head_mode in ("photo_portrait", "photo_head")
            and photo.has_photo
            and photo.head_crop_rgba.width > 4
        )
        base_metrics = get_build_metrics(frame_size, spec.build, tall=spec.tall)
        if self.use_real_photo_head:
            # Classic 16-bit Pocket Fighter / Super Deformed proportions:
            # big high-likeness 16-bit photo head (~22x24px) on a punchy animated beat-'em-up body!
            if frame_size >= 48:
                self.metrics = BuildMetrics(
                    head_w=23,
                    head_h=26,
                    torso_w=base_metrics.torso_w,
                    shoulder_extra=base_metrics.shoulder_extra,
                    torso_h=11,
                    leg_h=10 + (1 if spec.tall else 0),
                    leg_thick=base_metrics.leg_thick,
                    arm_thick=base_metrics.arm_thick,
                    fist_size=base_metrics.fist_size,
                    foot_w=base_metrics.foot_w,
                    foot_h=3,
                    belly_extra=base_metrics.belly_extra,
                )
            else:
                self.metrics = BuildMetrics(
                    head_w=17,
                    head_h=18,
                    torso_w=base_metrics.torso_w,
                    shoulder_extra=base_metrics.shoulder_extra,
                    torso_h=7,
                    leg_h=6,
                    leg_thick=base_metrics.leg_thick,
                    arm_thick=base_metrics.arm_thick,
                    fist_size=base_metrics.fist_size,
                    foot_w=base_metrics.foot_w,
                    foot_h=2,
                    belly_extra=base_metrics.belly_extra,
                )
        else:
            self.metrics = base_metrics

        self.sleeves = self._resolve_sleeves()
        self._photo_face_patch: Optional[Image.Image] = None
        if self.use_real_photo_head:
            self._photo_face_patch = pixelize_real_head_16bit(
                photo.head_crop_rgba,
                photo.head_face_box,
                canvas_w=self.metrics.head_w,
                canvas_h=self.metrics.head_h,
                face_px=12 if frame_size >= 48 else 8,
                chin_row=19 if frame_size >= 48 else 12,
                palette_colors=18 if frame_size >= 48 else 14,
                monochrome=spec.monochrome,
            )
            self._chin_row = 19 if frame_size >= 48 else 12
        elif spec.head_mode == "hybrid" and photo.has_photo:
            self._photo_face_patch = self._build_photo_face_patch()

    def _resolve_sleeves(self) -> str:
        if self.spec.sleeves in ("short", "long", "sleeveless"):
            return self.spec.sleeves
        # Auto: if user specified arm/forearm tattoos, default to short sleeves so tattoos show clearly!
        if any(t in self.spec.tattoos for t in ("front_arm", "back_arm", "forearm")):
            return "short"
        return "short"

    def _build_photo_face_patch(self) -> Optional[Image.Image]:
        if self.photo.head_crop_rgba.width <= 2:
            return None
        fw = max(4, self.metrics.head_w - 2)
        fh = max(4, self.metrics.head_h - 2)
        face_palette = [
            self.pal.skin.highlight[:3],
            self.pal.skin.base[:3],
            self.pal.skin.shadow[:3],
            self.pal.hair.base[:3],
            self.pal.hair.shadow[:3],
            self.pal.beard.base[:3],
        ]
        return pixelize_head_patch(self.photo.head_crop_rgba, fw, fh, face_palette)

    def render_all_frames(self) -> dict[str, list[Image.Image]]:
        """Render all 4 animation states in canonical order."""
        frames: dict[str, list[Image.Image]] = {}
        for state, count, _, _ in ANIMATION_SPEC:
            frames[state] = [self.render_frame(state, idx) for idx in range(count)]
        return frames

    def render_frame(self, state: str, frame_idx: int) -> Image.Image:
        canvas = PixelCanvas(self.frame_size, self.frame_size)
        pose = get_pose(state, frame_idx, self.frame_size)
        m = self.metrics
        pal = self.pal

        # Anchor: slightly left of center so forward punch extends freely right
        ground_y = self.frame_size - 2
        cx = (21 if self.frame_size >= 48 else 14) + pose.body_dx

        # Vertical stack anchored from feet upward
        hip_y = ground_y - m.leg_h - m.foot_h + 1 + pose.body_dy
        torso_top_y = hip_y - m.torso_h + 1
        shoulder_y = torso_top_y + (2 if self.frame_size >= 48 else 1)
        head_bottom_y = torso_top_y - (1 if self.frame_size >= 48 else 0) + pose.head_dy - pose.body_dy
        head_top_y = head_bottom_y - m.head_h
        head_cx = cx + pose.lean_x + (pose.head_dx - pose.body_dx)

        # Shoulder pivot points
        torso_half = m.torso_w // 2
        front_shoulder = (cx - max(1, torso_half - 2) + pose.lean_x, shoulder_y)
        back_shoulder = (cx + max(1, torso_half - 1) + pose.lean_x, shoulder_y)

        # 1. Back hair layer (skip when rendering the actual photo head cutout, which already has real hair!)
        if not self.use_real_photo_head:
            self._draw_hair_back(canvas, head_cx, head_top_y, m)

        # 2. Back arm (depth-shaded)
        self._draw_arm(
            canvas,
            shoulder=back_shoulder,
            elbow_off=pose.back_elbow,
            hand_off=pose.back_hand,
            is_front=False,
            has_arm_tattoo=("back_arm" in self.spec.tattoos),
            has_forearm_tattoo=("forearm" in self.spec.tattoos and "back_arm" in self.spec.tattoos),
            is_punch=False,
        )

        # 3. Back leg (depth-shaded)
        self._draw_leg(
            canvas,
            hip_x=cx + 1,
            hip_y=hip_y,
            foot_x=cx + pose.back_foot_dx,
            foot_y=ground_y - pose.back_foot_lift,
            knee_dx=pose.back_knee_dx,
            is_front=False,
        )

        # 4. Torso + neck + belt + chest/neck tattoos
        self._draw_torso(canvas, cx, torso_top_y, hip_y, head_cx, head_bottom_y, pose.lean_x)

        # 5. Front leg
        self._draw_leg(
            canvas,
            hip_x=cx - 1,
            hip_y=hip_y,
            foot_x=cx + pose.front_foot_dx,
            foot_y=ground_y - pose.front_foot_lift,
            knee_dx=pose.front_knee_dx,
            is_front=True,
        )

        # 6. Head (real quantized 16-bit photo portrait OR stylized pixel head)
        if self.use_real_photo_head and self._photo_face_patch is not None:
            pw, ph = self._photo_face_patch.size
            dest_x = head_cx - pw // 2
            # Align chin cleanly onto neck/collar top (with 1px overlap so head connects seamlessly)
            dest_y = head_bottom_y - self._chin_row - 2
            canvas.blit_image(self._photo_face_patch, dest_x, dest_y, mask_only_opaque=False)
        else:
            self._draw_head(canvas, head_cx, head_top_y, pose.expression)

        # 7. Front arm (drawn over torso, and over lower face when blocking)
        fist_pos = self._draw_arm(
            canvas,
            shoulder=front_shoulder,
            elbow_off=pose.front_elbow,
            hand_off=pose.front_hand,
            is_front=True,
            has_arm_tattoo=("front_arm" in self.spec.tattoos),
            has_forearm_tattoo=("forearm" in self.spec.tattoos),
            is_punch=(state == "attack" and frame_idx == 1),
        )

        # 8. Crisp 16-bit forward strike motion lines (attack_1)
        if pose.punch_fx and self.spec.attack_fx:
            self._draw_punch_fx(canvas, fist_pos[0], fist_pos[1])

        # 9. Crisp 1px pixel-art chromatic outline around entire sprite
        canvas.apply_outline(pal.outline, selective_tint=True)

        return canvas.to_image()

    def _draw_leg(
        self,
        canvas: PixelCanvas,
        hip_x: int,
        hip_y: int,
        foot_x: int,
        foot_y: int,
        knee_dx: int,
        is_front: bool,
    ) -> None:
        m = self.metrics
        pants = self.pal.pants
        shoes = self.pal.shoes

        ankle_y = foot_y - m.foot_h + 1
        knee_x = (hip_x + foot_x) // 2 + (knee_dx // 2)
        knee_y = (hip_y + ankle_y) // 2

        if is_front:
            leg_base, leg_hi, leg_sh = pants.base, pants.highlight, pants.shadow
            shoe_base, shoe_hi, shoe_sh = shoes.base, shoes.highlight, shoes.shadow
        else:
            leg_base, leg_hi, leg_sh = pants.shadow, pants.base, pants.outline
            shoe_base, shoe_hi, shoe_sh = shoes.shadow, shoes.base, shoes.outline

        # Upper leg (thigh)
        canvas.capsule(hip_x, hip_y, knee_x, knee_y, m.leg_thick, leg_base, leg_hi, leg_sh)
        # Lower leg (shin)
        shin_thick = max(2, m.leg_thick - (1 if m.leg_thick >= 5 else 0))
        canvas.capsule(knee_x, knee_y, foot_x, ankle_y, shin_thick, leg_base, leg_hi, leg_sh)

        # Shoe / sneaker facing right
        shoe_x = foot_x - (m.foot_w // 3)
        shoe_y = foot_y - m.foot_h + 1
        canvas.rounded_box(
            shoe_x,
            shoe_y,
            m.foot_w,
            m.foot_h,
            shoe_base,
            highlight=shoe_hi,
            shadow=shoe_sh,
            cut_corners=False,
        )
        # Crisp bright sole / toe detail on 48x48
        if self.frame_size >= 48:
            canvas.hline(shoe_x, shoe_x + m.foot_w - 1, foot_y, self.pal.outline if not is_front else shoe_sh)
            canvas.set(shoe_x + m.foot_w - 2, shoe_y, (236, 238, 244, 255) if is_front else shoe_hi)

    def _draw_torso(
        self,
        canvas: PixelCanvas,
        cx: int,
        torso_top_y: int,
        hip_y: int,
        head_cx: int,
        head_bottom_y: int,
        lean_x: int,
    ) -> None:
        m = self.metrics
        pal = self.pal
        torso_h = max(4, hip_y - torso_top_y + 1)

        # Neck connecting head to torso
        neck_w = 3 if self.frame_size >= 48 else 2
        neck_x = head_cx - neck_w // 2
        for ny in range(head_bottom_y - 1, torso_top_y + 2):
            for nx in range(neck_x, neck_x + neck_w):
                c = pal.skin.shadow if ny == head_bottom_y - 1 else pal.skin.base
                canvas.set(nx, ny, c)
        if "neck" in self.spec.tattoos:
            canvas.set(neck_x + neck_w - 1, torso_top_y, pal.tattoo)
            if self.frame_size >= 48:
                canvas.set(neck_x + neck_w - 2, torso_top_y + 1, pal.tattoo_dark)

        # Draw sculpted torso row-by-row for distinct corporatura silhouette
        for row in range(torso_h):
            y = torso_top_y + row
            t = row / float(max(1, torso_h - 1))
            row_lean = int(round(lean_x * (1.0 - t)))

            w = m.torso_w
            if row <= 2:
                w += m.shoulder_extra
            if m.belly_extra > 0 and 0.45 <= t <= 0.90:
                w += m.belly_extra
            if self.spec.build == "athletic" and t > 0.65:
                w = max(5, w - 2)

            x0 = cx + row_lean - w // 2
            x1 = x0 + w - 1

            for x in range(x0, x1 + 1):
                if row == 0:
                    c = pal.top.highlight
                elif x <= x0 + 1:
                    c = pal.top.shadow
                elif x == x1:
                    c = pal.top.highlight if row < torso_h - 2 else pal.top.shadow
                elif row >= torso_h - 2:
                    c = pal.top.shadow
                else:
                    c = pal.top.base
                canvas.set(x, y, c)

        # Subtle pectoral / shirt crease shading on 48x48
        if self.frame_size >= 48:
            crease_y = torso_top_y + torso_h // 2
            canvas.hline(cx - m.torso_w // 4, cx + m.torso_w // 4, crease_y, pal.top.shadow)

        # Collar / neckline (V-neck skin + chest tattoo visibility)
        collar_w = 4 if self.frame_size >= 48 else 2
        collar_x = head_cx - collar_w // 2 + 1
        canvas.hline(collar_x, collar_x + collar_w - 1, torso_top_y, pal.skin.base)
        if self.frame_size >= 48:
            canvas.hline(collar_x + 1, collar_x + collar_w - 2, torso_top_y + 1, pal.skin.shadow)
            if "chest" in self.spec.tattoos:
                canvas.set(collar_x + 1, torso_top_y + 1, pal.tattoo)
                canvas.set(collar_x + 2, torso_top_y + 2, pal.tattoo)
        elif "chest" in self.spec.tattoos:
            canvas.set(collar_x + 1, torso_top_y, pal.tattoo)

        # Belt / waistband accent separating shirt from pants
        belt_y = hip_y - 1
        belt_w = m.torso_w + (m.belly_extra if m.belly_extra else 0)
        bx0 = cx - belt_w // 2
        canvas.hline(bx0, bx0 + belt_w - 1, belt_y, pal.pants.outline)
        # Belt buckle highlight facing right
        buckle_x = cx + 1
        canvas.set(buckle_x, belt_y, pal.accent.highlight)
        if self.frame_size >= 48:
            canvas.set(buckle_x + 1, belt_y, pal.accent.base)

        # Pelvis / upper pants block
        canvas.hline(bx0, bx0 + belt_w - 1, hip_y, pal.pants.base)

    def _draw_arm(
        self,
        canvas: PixelCanvas,
        shoulder: tuple[int, int],
        elbow_off: tuple[int, int],
        hand_off: tuple[int, int],
        is_front: bool,
        has_arm_tattoo: bool,
        has_forearm_tattoo: bool,
        is_punch: bool,
    ) -> tuple[int, int]:
        m = self.metrics
        pal = self.pal

        sx, sy = shoulder
        ex, ey = sx + elbow_off[0], sy + elbow_off[1]
        hx, hy = sx + hand_off[0], sy + hand_off[1]

        skin_b = pal.skin.base if is_front else pal.skin.shadow
        skin_h = pal.skin.highlight if is_front else pal.skin.base
        skin_s = pal.skin.shadow if is_front else pal.skin.outline

        top_b = pal.top.base if is_front else pal.top.shadow
        top_h = pal.top.highlight if is_front else pal.top.base
        top_s = pal.top.shadow if is_front else pal.top.outline

        # Upper arm (sleeve or bare skin depending on sleeves)
        if self.sleeves == "sleeveless":
            upper_pts = canvas.capsule(sx, sy, ex, ey, m.arm_thick, skin_b, skin_h, skin_s)
        elif self.sleeves == "long":
            upper_pts = canvas.capsule(sx, sy, ex, ey, m.arm_thick, top_b, top_h, top_s)
        else:
            # Short sleeve: upper half sleeve, lower half bare skin
            mx = (sx + ex) // 2
            my = (sy + ey) // 2
            canvas.capsule(sx, sy, mx, my, m.arm_thick + (1 if self.frame_size >= 48 else 0), top_b, top_h, top_s)
            upper_pts = canvas.capsule(mx, my, ex, ey, m.arm_thick, skin_b, skin_h, skin_s)

        # Forearm
        forearm_thick = max(2, m.arm_thick - (1 if m.arm_thick >= 4 and not is_punch else 0))
        if self.sleeves == "long":
            fore_pts = canvas.capsule(ex, ey, hx, hy, forearm_thick, top_b, top_h, top_s)
        else:
            fore_pts = canvas.capsule(ex, ey, hx, hy, forearm_thick, skin_b, skin_h, skin_s)

        # Apply crisp pixel tattoos onto exposed arm pixels so they animate coherently!
        if self.sleeves != "long":
            if has_arm_tattoo and upper_pts:
                self._paint_tattoo_pattern(canvas, upper_pts, pal.tattoo, pal.tattoo_dark)
            if (has_arm_tattoo or has_forearm_tattoo) and fore_pts:
                self._paint_tattoo_pattern(canvas, fore_pts, pal.tattoo, pal.tattoo_dark)

        # Internal separation pixel at elbow/armpit on front arm for beat-'em-up readability
        if is_front and self.frame_size >= 48 and not is_punch:
            canvas.set(ex - 1, ey + 1, pal.outline)

        # Clenched fist (slightly larger on full punch for classic 16-bit impact!)
        fsize = m.fist_size + (1 if is_punch else 0)
        fx = hx - fsize // 2
        fy = hy - fsize // 2
        canvas.rounded_box(
            fx,
            fy,
            fsize,
            fsize,
            skin_b,
            highlight=skin_h,
            shadow=skin_s,
            cut_corners=(fsize >= 4),
        )
        # Knuckle / wrist tape accent pixel
        if is_front:
            canvas.set(fx + fsize - 1, fy + 1, skin_h)
            if is_punch and self.frame_size >= 48:
                # Subtle knuckle line
                canvas.vline(fx + fsize - 2, fy + 1, fy + fsize - 2, pal.skin.shadow)

        return (hx + fsize // 2, hy)

    @staticmethod
    def _paint_tattoo_pattern(
        canvas: PixelCanvas,
        pts: list[tuple[int, int]],
        ink: RGBA,
        ink_dark: RGBA,
    ) -> None:
        """Render crisp high-contrast pixel-art tattoo bands along a limb's painted pixels."""
        if not pts:
            return
        # Deduplicate while keeping spatial order along the limb
        unique = list(dict.fromkeys(pts))
        n = len(unique)
        # Draw 2-3 crisp tribal/ink motifs along the middle of the limb
        for idx, (x, y) in enumerate(unique):
            if n <= 4:
                if idx == n // 2:
                    canvas.set(x, y, ink)
            else:
                if (x + y) % 3 == 0 and (n // 5) <= idx <= (n * 4 // 5):
                    canvas.set(x, y, ink if (idx % 2 == 0) else ink_dark)

    def _draw_hair_back(
        self,
        canvas: PixelCanvas,
        head_cx: int,
        head_top_y: int,
        m: BuildMetrics,
    ) -> None:
        style = self.spec.hair_style
        hair = self.pal.hair
        hx0 = head_cx - m.head_w // 2
        hy1 = head_top_y + m.head_h

        if style == "long":
            # Flowing hair hanging down the back of the head & behind the shoulder
            w = 4 if self.frame_size >= 48 else 3
            extra_h = 8 if self.frame_size >= 48 else 5
            canvas.rounded_box(
                hx0 - w + 2,
                head_top_y + 2,
                w + 1,
                m.head_h + extra_h - 2,
                hair.shadow,
                highlight=hair.base,
                shadow=hair.outline,
                cut_corners=True,
            )
        elif style == "ponytail":
            # Ponytail streaming back behind the head
            tail_x = hx0 - (5 if self.frame_size >= 48 else 3)
            tail_y = head_top_y + (3 if self.frame_size >= 48 else 2)
            canvas.capsule(
                hx0,
                tail_y,
                tail_x,
                tail_y + (5 if self.frame_size >= 48 else 3),
                3 if self.frame_size >= 48 else 2,
                hair.base,
                hair.highlight,
                hair.shadow,
            )
            # Hair tie accent
            canvas.set(hx0 - 1, tail_y, self.pal.accent.highlight)
        elif style == "bob":
            w = 3 if self.frame_size >= 48 else 2
            canvas.rounded_box(
                hx0 - w + 1,
                head_top_y + 2,
                w + 1,
                m.head_h,
                hair.shadow,
                highlight=hair.base,
                shadow=hair.outline,
                cut_corners=False,
            )
        elif style == "afro":
            pad = 3 if self.frame_size >= 48 else 2
            canvas.rounded_box(
                hx0 - pad,
                head_top_y - pad,
                m.head_w + pad * 2 - 1,
                m.head_h + pad,
                hair.base,
                highlight=hair.highlight,
                shadow=hair.shadow,
                cut_corners=True,
            )

    def _draw_head(
        self,
        canvas: PixelCanvas,
        head_cx: int,
        head_top_y: int,
        expression: str,
    ) -> None:
        m = self.metrics
        pal = self.pal
        hx0 = head_cx - m.head_w // 2
        hx1 = hx0 + m.head_w - 1
        hy0 = head_top_y
        hy1 = head_top_y + m.head_h - 1

        # Base head shape (3/4 profile facing right)
        canvas.rounded_box(
            hx0,
            hy0,
            m.head_w,
            m.head_h,
            pal.skin.base,
            highlight=pal.skin.highlight,
            shadow=pal.skin.shadow,
            cut_corners=True,
        )

        # Optional hybrid photo face texture (strictly quantized to the 16-bit palette, zero blur!)
        if self._photo_face_patch is not None:
            if self.spec.head_mode == "photo_head":
                canvas.blit_image(self._photo_face_patch, hx0 + 1, hy0 + 1, mask_only_opaque=True)
            elif self.spec.head_mode == "hybrid":
                # Subtle cheek/forehead tone transfer while keeping clean 16-bit eyes/jaw
                px = self._photo_face_patch.load()
                pw, ph = self._photo_face_patch.size
                for py in range(1, ph - 1):
                    for px_i in range(1, pw - 1):
                        r, g, b, a = px[px_i, py]
                        if a >= 128 and (r, g, b) in (
                            pal.skin.highlight[:3],
                            pal.skin.base[:3],
                            pal.skin.shadow[:3],
                        ):
                            canvas.set(hx0 + 1 + px_i, hy0 + 1 + py, (r, g, b, 255))

        # Back ear (left side of head since fighter faces right)
        ear_y = hy0 + m.head_h // 2
        canvas.set(hx0 - 1, ear_y, pal.skin.base)
        if self.frame_size >= 48:
            canvas.set(hx0 - 1, ear_y + 1, pal.skin.shadow)

        # Face tattoo (optional)
        if "face" in self.spec.tattoos:
            canvas.set(hx0 + 3, hy0 + m.head_h // 2 + 1, pal.tattoo)
            if self.frame_size >= 48:
                canvas.set(hx0 + 4, hy0 + m.head_h // 2 + 2, pal.tattoo_dark)

        # Eyes & expression (3/4 profile facing right)
        eye_y = hy0 + (5 if self.frame_size >= 48 else 3)
        eye_left_x = hx1 - (6 if self.frame_size >= 48 else 3)
        eye_right_x = hx1 - (1 if self.frame_size >= 48 else 1)

        if self.frame_size >= 48:
            # Sclera + dark pupil facing right (with clean 2px nose bridge between eyes)
            canvas.set(eye_left_x, eye_y, (244, 246, 252, 255))
            canvas.set(eye_left_x + 1, eye_y, pal.outline)
            canvas.set(eye_right_x - 1, eye_y, (244, 246, 252, 255))
            canvas.set(eye_right_x, eye_y, pal.outline)

            # Eyebrows driven by combat state
            brow_color = pal.hair.outline
            if expression == "fierce":
                canvas.set(eye_left_x, eye_y - 2, brow_color)
                canvas.set(eye_left_x + 1, eye_y - 1, brow_color)
                canvas.set(eye_right_x - 1, eye_y - 1, brow_color)
                canvas.set(eye_right_x, eye_y - 2, brow_color)
            elif expression == "brace":
                canvas.hline(eye_left_x, eye_left_x + 1, eye_y - 1, brow_color)
                canvas.hline(eye_right_x - 1, eye_right_x, eye_y - 1, brow_color)
            else:
                canvas.hline(eye_left_x, eye_left_x + 1, eye_y - 2, brow_color)
                canvas.hline(eye_right_x - 1, eye_right_x, eye_y - 2, brow_color)

            # Subtle nose highlight + mouth (or prominent aquiline nose!)
            nose_x = (eye_left_x + 1 + eye_right_x - 1) // 2
            if self.spec.aquiline_nose:
                # Prominent hooked/aquiline nose extending right across profile
                canvas.set(nose_x, eye_y + 1, pal.skin.highlight)
                canvas.set(hx1, eye_y + 1, pal.skin.base)
                canvas.set(hx1 + 1, eye_y + 1, pal.skin.highlight)
                canvas.set(hx1 + 1, eye_y + 2, pal.skin.base)
                canvas.set(hx1, eye_y + 2, pal.skin.shadow)
            else:
                canvas.set(nose_x, eye_y + 1, pal.skin.highlight)
            mouth_y = hy1 - 2
            if expression == "fierce":
                # Shouting / gritted teeth during punch
                canvas.hline(eye_left_x + 1, eye_right_x - 1, mouth_y, (244, 240, 236, 255))
                canvas.set(eye_left_x + 1, mouth_y + 1, pal.outline)
            else:
                canvas.hline(eye_left_x + 1, eye_right_x - 1, mouth_y, pal.skin.shadow)
        else:
            # Crisp 32x32 eyes
            canvas.set(eye_left_x, eye_y, pal.outline)
            canvas.set(eye_right_x, eye_y, pal.outline)
            if expression == "fierce":
                canvas.set(eye_left_x, eye_y - 1, pal.hair.outline)
                canvas.set(eye_right_x, eye_y - 1, pal.hair.outline)
            if self.spec.aquiline_nose:
                canvas.set(hx1 + 1, eye_y + 1, pal.skin.base)
                canvas.set(hx1, eye_y + 1, pal.skin.shadow)
            canvas.set(eye_right_x - 1, hy1 - 1, pal.skin.shadow)

        # Beard (drawn cleanly over lower jaw/chin)
        self._draw_beard(canvas, hx0, hx1, hy0, hy1, eye_y, eye_left_x, eye_right_x)

        # Front / Crown Hair
        self._draw_hair_front(canvas, hx0, hx1, hy0, hy1)

        # Glasses (drawn on top of eyes/nose bridge so frames & lenses read cleanly!)
        self._draw_glasses(canvas, eye_left_x, eye_right_x, eye_y, hx0)

    def _draw_beard(
        self,
        canvas: PixelCanvas,
        hx0: int,
        hx1: int,
        hy0: int,
        hy1: int,
        eye_y: int,
        eye_left_x: int,
        eye_right_x: int,
    ) -> None:
        style = self.spec.beard_style
        if style == "none":
            return
        b = self.pal.beard
        mouth_y = hy1 - (2 if self.frame_size >= 48 else 1)

        if style == "stubble":
            for y in range(mouth_y, hy1 + 1):
                for x in range(hx0 + 2, hx1 + 1):
                    if (x + y) % 2 == 0:
                        canvas.set(x, y, b.base)
        elif style == "mustache":
            canvas.hline(eye_left_x, eye_right_x, mouth_y - 1, b.base)
            if self.frame_size >= 48:
                canvas.set(eye_left_x, mouth_y, b.shadow)
                canvas.set(eye_right_x, mouth_y, b.shadow)
        elif style == "goatee":
            # Crisp mustache + chin goatee framing the mouth
            gx0 = eye_left_x + 1
            gx1 = eye_right_x
            canvas.hline(gx0, gx1, mouth_y - 1, b.shadow)
            canvas.set(gx0, mouth_y, b.shadow)
            canvas.set(gx1, mouth_y, b.shadow)
            canvas.hline(gx0, gx1, hy1 - 1, b.base)
            canvas.hline(gx0 + 1, gx1 - 1, hy1, b.shadow)
            if self.frame_size >= 48:
                canvas.hline(gx0 + 1, gx1 - 1, hy1 + 1, b.shadow)
        elif style == "short":
            # Jawline + chin + mustache
            for y in range(mouth_y - 1, hy1 + 1):
                for x in range(hx0 + 2, hx1 + 1):
                    if y == mouth_y and eye_left_x + 1 <= x <= eye_right_x - 1:
                        continue  # leave mouth peek
                    c = b.shadow if y == hy1 else b.base
                    canvas.set(x, y, c)
            # Sideburn connecting up to hair
            canvas.vline(hx0 + 2, eye_y, mouth_y, b.base)
        elif style == "full":
            # Thick full beard extending below chin!
            extra = 3 if self.frame_size >= 48 else 2
            for y in range(mouth_y - 1, hy1 + extra + 1):
                inset = max(0, y - hy1)
                x_start = hx0 + 2 + inset
                x_end = hx1 - max(0, inset - 1)
                for x in range(x_start, x_end + 1):
                    if y == mouth_y and eye_left_x + 1 <= x <= eye_right_x - 1:
                        continue
                    if y >= hy1 + extra - 1:
                        c = b.shadow
                    elif y == mouth_y - 1:
                        c = b.highlight
                    else:
                        c = b.base
                    canvas.set(x, y, c)
            canvas.vline(hx0 + 2, eye_y - 1, mouth_y, b.base)
            if self.frame_size >= 48:
                canvas.vline(hx0 + 3, eye_y, mouth_y, b.highlight)

    def _draw_hair_front(
        self,
        canvas: PixelCanvas,
        hx0: int,
        hx1: int,
        hy0: int,
        hy1: int,
    ) -> None:
        style = self.spec.hair_style
        h = self.pal.hair
        w = hx1 - hx0 + 1

        if style == "bald":
            # Glossy 16-bit specular shine on scalp!
            canvas.set(hx0 + 3, hy0 + 1, (255, 245, 232, 255))
            if self.frame_size >= 48:
                canvas.set(hx0 + 4, hy0 + 1, self.pal.skin.highlight)
            return

        if style == "mohawk":
            # Tall central crest with shaved sides
            crest_h = 4 if self.frame_size >= 48 else 3
            for dy in range(crest_h):
                canvas.hline(hx0 + 1, hx1 - 1, hy0 - dy, h.highlight if dy == crest_h - 1 else h.base)
            canvas.hline(hx0, hx0 + 2, hy0 + 1, h.shadow)
            canvas.vline(hx0, hy0, hy0 + 3, h.shadow)
            return

        if style == "spiky":
            # Crown base + dynamic anime/beat-'em-up spikes
            canvas.rect(hx0, hy0 - 1, w, 3 if self.frame_size >= 48 else 2, h.base)
            canvas.hline(hx0 + 1, hx1 - 1, hy0 - 1, h.highlight)
            # Spikes along top
            spikes = [hx0, hx0 + 3, hx0 + 6, hx1 - 1] if self.frame_size >= 48 else [hx0, hx0 + 3, hx1 - 1]
            for sx in spikes:
                canvas.set(sx, hy0 - 2, h.highlight)
                canvas.set(sx + 1, hy0 - 2, h.base)
                canvas.set(sx, hy0 - 3, h.highlight)
            # Back nape
            canvas.rect(hx0 - 1, hy0 + 1, 3, 4 if self.frame_size >= 48 else 3, h.shadow)
            return

        if style == "curly":
            # Full voluminous curly crown & sides
            pad = 2 if self.frame_size >= 48 else 1
            canvas.rounded_box(
                hx0 - pad,
                hy0 - (3 if self.frame_size >= 48 else 2),
                w + pad * 2,
                5 if self.frame_size >= 48 else 3,
                h.base,
                h.highlight,
                h.shadow,
            )
            for bx in range(hx0 - pad, hx1 + pad + 1, 2):
                canvas.set(bx, hy0 - (4 if self.frame_size >= 48 else 3), h.highlight)
                canvas.set(bx, hy0 + 1, h.shadow)
            canvas.rect(hx0 - pad, hy0 + 1, 4 if self.frame_size >= 48 else 2, 6 if self.frame_size >= 48 else 4, h.shadow)
            canvas.set(hx0 - pad, hy0 + 3, h.base)
            return

        if style == "voluminous":
            # Big fluffy/voluminous mane ("molti capelli") billowing over top & sides
            if self.frame_size >= 48:
                canvas.rounded_box(hx0 - 3, hy0 - 4, w + 5, 6, h.base, h.highlight, h.shadow, cut_corners=True)
                # Sculpted wavy tufts on top
                canvas.hline(hx0 - 1, hx0 + 2, hy0 - 5, h.highlight)
                canvas.hline(hx0 + 4, hx1 - 1, hy0 - 5, h.highlight)
                canvas.hline(hx0 - 2, hx1 + 1, hy0 - 2, h.highlight)
                # Lush side locks framing ear & cheek
                canvas.rect(hx0 - 3, hy0 + 1, 4, 6, h.base)
                canvas.vline(hx0 - 3, hy0 + 1, hy0 + 6, h.shadow)
                canvas.rect(hx1 - 1, hy0 + 1, 2, 2, h.shadow)
            else:
                canvas.rounded_box(hx0 - 2, hy0 - 3, w + 4, 4, h.base, h.highlight, h.shadow, cut_corners=True)
                canvas.rect(hx0 - 2, hy0, 3, 4, h.shadow)
            return

        if style == "nest":
            # Hair with iconic golden straw bird's nest ("nido tra i capelli") on top!
            straw_hi = (232, 198, 114, 255)
            straw_base = (196, 152, 76, 255)
            straw_sh = (134, 96, 44, 255)
            if self.frame_size >= 48:
                # Base brown hair rim + sides
                canvas.rounded_box(hx0 - 1, hy0 - 1, w + 2, 4, h.base, h.highlight, h.shadow, cut_corners=True)
                canvas.rect(hx0 - 1, hy0 + 1, 3, 5, h.shadow)
                # Raised woven nest bowl on crown
                nx0, nx1 = hx0, hx1
                canvas.hline(nx0, nx1, hy0 - 2, straw_sh)
                canvas.hline(nx0, nx1, hy0 - 3, straw_base)
                # Nest side walls with hollow bowl dip in center
                canvas.rect(nx0 - 1, hy0 - 5, 3, 3, h.base)
                canvas.rect(nx1 - 1, hy0 - 5, 3, 3, h.base)
                canvas.set(nx0, hy0 - 5, straw_hi)
                canvas.set(nx1, hy0 - 5, straw_hi)
                canvas.hline(nx0 + 2, nx1 - 2, hy0 - 3, straw_hi)
                canvas.hline(nx0 + 2, nx1 - 2, hy0 - 4, straw_base)
                # Tiny eggs / twigs peek inside nest
                canvas.set(nx0 + 4, hy0 - 4, (242, 246, 252, 255))
                canvas.set(nx0 + 6, hy0 - 4, (216, 238, 250, 255))
            else:
                canvas.rounded_box(hx0 - 1, hy0 - 1, w + 2, 3, h.base, h.highlight, h.shadow)
                canvas.rect(hx0 - 1, hy0 - 3, 2, 2, h.base)
                canvas.rect(hx1, hy0 - 3, 2, 2, h.base)
                canvas.hline(hx0 + 1, hx1 - 1, hy0 - 2, straw_hi)
                canvas.hline(hx0, hx1, hy0 - 1, straw_base)
            return

        if style == "afro":
            # Top curls framing forehead
            canvas.hline(hx0 + 1, hx1 - 1, hy0, h.base)
            canvas.hline(hx0 + 2, hx1 - 2, hy0 - 1, h.highlight)
            canvas.vline(hx0, hy0, hy0 + 4, h.shadow)
            return

        # Standard cap for short, long, ponytail, bob
        cap_h = 3 if self.frame_size >= 48 else 2
        canvas.rounded_box(hx0 - 1, hy0 - 1, w + 1, cap_h + 1, h.base, h.highlight, h.shadow, cut_corners=True)
        # Bangs / hairline variation
        if self.frame_size >= 48:
            canvas.hline(hx0 + 1, hx1 - 1, hy0, h.highlight)
            canvas.set(hx1 - 2, hy0 + 2, h.base)
            canvas.set(hx1 - 1, hy0 + 2, h.shadow)
        # Side hair covering back of head above ear
        side_h = 5 if self.frame_size >= 48 else 3
        canvas.rect(hx0 - 1, hy0 + 1, 3 if self.frame_size >= 48 else 2, side_h, h.base)
        canvas.vline(hx0 - 1, hy0 + 1, hy0 + side_h, h.shadow)

    def _draw_glasses(
        self,
        canvas: PixelCanvas,
        eye_left_x: int,
        eye_right_x: int,
        eye_y: int,
        hx0: int,
    ) -> None:
        style = self.spec.glasses_style
        if style == "none":
            return
        frame = self.pal.glasses_frame
        lens = self.pal.glasses_lens
        glint = self.pal.glasses_glint

        if style == "visor":
            # Cyber/sport wraparound visor across eyes
            vx0 = eye_left_x - 1
            vx1 = eye_right_x + 1
            h = 3 if self.frame_size >= 48 else 2
            canvas.rect(vx0, eye_y - 1, vx1 - vx0 + 1, h, lens)
            canvas.hline(vx0, vx1, eye_y - 1, frame)
            canvas.hline(hx0, vx0, eye_y, frame)
            canvas.set(vx0 + 1, eye_y, glint)
            canvas.set(vx1 - 1, eye_y, glint)
            return

        if self.frame_size >= 48:
            # Two cleanly separated lenses with a distinct 1px nose bridge in between
            lx0, lx1 = eye_left_x - 1, eye_left_x + 2
            rx0, rx1 = eye_right_x - 2, eye_right_x + 1
            # Ensure at least 1px bridge gap between left and right lens outer frames
            if rx0 <= lx1:
                lx1 = eye_left_x + 1
                rx0 = eye_right_x - 1
            ty, by = eye_y - 1, eye_y + 1

            # Temple arm to ear & nose bridge
            canvas.hline(hx0, lx0, eye_y, frame)
            canvas.hline(lx1, rx0, eye_y, frame)

            if style == "sunglasses":
                canvas.rect(lx0, ty, lx1 - lx0 + 1, by - ty + 1, frame)
                canvas.rect(rx0, ty, rx1 - rx0 + 1, by - ty + 1, frame)
                canvas.hline(lx0 + 1, lx1 - 1, eye_y, lens)
                canvas.hline(rx0 + 1, rx1 - 1, eye_y, lens)
                canvas.set(lx0 + 1, ty, glint)
                canvas.set(rx0 + 1, ty, glint)
            elif style == "round":
                # Crisp translucent round lenses keeping pupils visible!
                for fx0, fx1 in ((lx0, lx1), (rx0, rx1)):
                    canvas.hline(fx0 + 1, fx1 - 1, ty, frame)
                    canvas.hline(fx0 + 1, fx1 - 1, by, frame)
                    canvas.set(fx0, eye_y, frame)
                    canvas.set(fx1, eye_y, frame)
                canvas.set(eye_left_x, eye_y, lens)
                canvas.set(eye_right_x - 1, eye_y, lens)
                canvas.set(eye_left_x, ty, glint)
            else:
                # Crisp square eyeglasses with bright blue lens sheen + visible dark pupils
                for fx0, fx1 in ((lx0, lx1), (rx0, rx1)):
                    canvas.hline(fx0, fx1, ty, frame)
                    canvas.hline(fx0, fx1, by, frame)
                    canvas.set(fx0, eye_y, frame)
                    canvas.set(fx1, eye_y, frame)
                canvas.set(eye_left_x, eye_y, lens)
                canvas.set(eye_right_x - 1, eye_y, lens)
                canvas.set(eye_left_x, ty + 1, glint)
        else:
            # Ultra-crisp 32x32 glasses
            canvas.hline(hx0, eye_left_x - 1, eye_y, frame)
            if style == "sunglasses":
                canvas.hline(eye_left_x - 1, eye_right_x + 1, eye_y, frame)
                canvas.set(eye_left_x, eye_y, glint)
                canvas.set(eye_right_x, eye_y, glint)
            else:
                canvas.set(eye_left_x - 1, eye_y, frame)
                canvas.set(eye_left_x + 1, eye_y, frame)
                canvas.set(eye_right_x + 1, eye_y, frame)
                canvas.hline(eye_left_x, eye_right_x, eye_y - 1, frame)

    def _draw_punch_fx(self, canvas: PixelCanvas, tip_x: int, tip_y: int) -> None:
        """Draw crisp 16-bit arcade motion/impact lines right ahead of the extended fist."""
        bright = (255, 248, 210, 255)
        accent = self.pal.accent.highlight
        if self.frame_size >= 48:
            # Crisp 3-line kinetic impact burst right in front of the fist
            canvas.hline(tip_x + 1, tip_x + 4, tip_y, bright)
            canvas.hline(tip_x + 1, tip_x + 3, tip_y - 2, accent)
            canvas.hline(tip_x + 1, tip_x + 3, tip_y + 2, accent)
        else:
            canvas.hline(tip_x + 1, tip_x + 2, tip_y, bright)
            canvas.set(tip_x + 1, tip_y - 1, accent)
            canvas.set(tip_x + 1, tip_y + 1, accent)
