"""Path-traced render of the homelab, to scale (1 unit = 1 cm).

Produces a transparent image: the machines are opaque, and the light they block
on the ground is stored as alpha, so the picture sits on any page colour.

    uv venv --python 3.12 .venv && uv pip install mitsuba numpy pillow
    .venv/bin/python scene.py ../../src/assets/homelab/desk.webp --screen screen.png

Add --passes 1 --width 900 for a quick draft.
"""
import argparse
import math
import os

import mitsuba as mi
import numpy as np
from PIL import Image

mi.set_variant("llvm_ad_rgb")
from mitsuba import ScalarTransform4f as T  # noqa: E402


# ---------------------------------------------------------------- geometry
def mesh(name, v, n, f, uv=None):
    tensor = lambda x: mi.TensorXf(np.ascontiguousarray(x, np.float32))  # noqa: E731
    return mi.Mesh(
        name,
        faces=mi.TensorXu(np.ascontiguousarray(f, np.uint32)),
        positions=tensor(v),
        normals=tensor(n),
        texcoords=tensor(uv) if uv is not None else mi.TensorXf(),
    )


def outline(w, d, r, seg=20):
    """Rounded rectangle, counter-clockwise, with outward normals."""
    pts, nrm = [], []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            c, s = math.cos(a), math.sin(a)
            pts.append((cx * (w / 2 - r) + r * c, cy * (d / 2 - r) + r * s))
            nrm.append((c, s))
    return np.array(pts), np.array(nrm)


def slab(w, d, h, r, bevel=0.2, bottom=None, steps=8):
    """Rounded box standing on z=0: bevelled edges, flat caps. (v, n, f)."""
    bottom = bevel if bottom is None else bottom
    rows = []  # inset, z, radial normal, vertical normal
    for i in range(steps + 1):
        a = math.radians(-90 + 90 * i / steps)
        rows.append((bottom * (1 - math.cos(a)), bottom * (1 + math.sin(a)), math.cos(a), math.sin(a)))
    for i in range(steps + 1):
        a = math.radians(90 * i / steps)
        rows.append((bevel * (1 - math.cos(a)), h - bevel * (1 - math.sin(a)), math.cos(a), math.sin(a)))
    pts, nrm = outline(w, d, r)
    k = len(pts)
    v, n, f = [], [], []
    for inset, z, nr, nz in rows:
        p = pts - nrm * inset
        v += [(x, y, z) for x, y in p]
        n += [(a * nr, b * nr, nz) for a, b in nrm]
    for j in range(len(rows) - 1):
        for i in range(k):
            a, b = j * k + i, j * k + (i + 1) % k
            f += [(a, b, b + k), (a, b + k, a + k)]
    for z, nz, inset in ((h, 1, bevel), (0, -1, bottom)):
        base = len(v)
        p = pts - nrm * inset
        v += [(0, 0, z)] + [(x, y, z) for x, y in p]
        n += [(0, 0, nz)] * (k + 1)
        for i in range(k):
            tri = (base, base + 1 + i, base + 1 + (i + 1) % k)
            f.append(tri if nz > 0 else tri[::-1])
    return np.array(v, float), np.array(n, float), np.array(f)


def lathe(profile, seg=48):
    """Surface of revolution around x from [(x, radius)]."""
    v, n, f = [], [], []
    prof = np.array(profile, float)
    tang = np.gradient(prof, axis=0)
    for (x, r), (dx, dr) in zip(prof, tang):
        length = math.hypot(dx, dr) or 1
        for i in range(seg):
            a = 2 * math.pi * i / seg
            v.append((x, r * math.cos(a), r * math.sin(a)))
            n.append((-dr / length, dx / length * math.cos(a), dx / length * math.sin(a)))
    for j in range(len(prof) - 1):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            f += [(a, b, b + seg), (a, b + seg, a + seg)]
    return np.array(v), np.array(n), np.array(f)


def place(geo, matrix):
    v, n, f = geo
    m = np.array(matrix.matrix if hasattr(matrix, "matrix") else matrix, float).reshape(4, 4)
    return v @ m[:3, :3].T + m[:3, 3], n @ m[:3, :3].T, f


def smooth(shade, open_ground, sigma=5):
    """Blur the shadow layer over open ground only: no noise, no bleeding."""
    k = np.exp(-0.5 * (np.arange(-3 * sigma, 3 * sigma + 1) / sigma) ** 2)
    blur = lambda x: np.apply_along_axis(np.convolve, 0, np.apply_along_axis(np.convolve, 1, x, k, "same"), k, "same")  # noqa: E731
    return blur(shade * open_ground) / np.maximum(blur(open_ground), 1e-4) * open_ground


class Scene:
    def __init__(self):
        self.items, self.count = {}, 0

    def add(self, geo, at, bsdf, uv=None, emitter=None):
        self.count += 1
        name = f"m{self.count:04d}"
        v, n, f = place(geo, at)
        path = f"{TMP}/{name}.ply"
        mesh(name, v, n, f, uv).write_ply(path)
        item = {"type": "ply", "filename": path, "bsdf": bsdf}
        if emitter is not None:
            item["emitter"] = emitter
        self.items[name] = item

    def front(self, w, h, r, at, x, z, depth_y, bsdf, bump=0.012, emitter=None):
        """A small rounded plate on a machine's front face (facing -y)."""
        plate = slab(w, h, bump, min(r, w / 2 - 1e-3, h / 2 - 1e-3), bump * 0.4, bump * 0.4, 3)
        self.add(plate, at @ T().translate([x, depth_y, z]) @ T().rotate([1, 0, 0], 90), bsdf, emitter=emitter)


# --------------------------------------------------------------- materials
def rgb(*c):
    return {"type": "rgb", "value": list(c)}


ALU = {"type": "principled", "base_color": rgb(0.80, 0.81, 0.825), "metallic": 0.92, "roughness": 0.36, "specular": 0.5}
ALU_DARK = {"type": "principled", "base_color": rgb(0.36, 0.37, 0.39), "metallic": 0.85, "roughness": 0.4, "specular": 0.5}
GRAPHITE = {"type": "principled", "base_color": rgb(0.030, 0.032, 0.036), "metallic": 0.35, "roughness": 0.42, "specular": 0.5}
GRAPHITE_FACE = {"type": "principled", "base_color": rgb(0.016, 0.017, 0.019), "metallic": 0.0, "roughness": 0.3, "specular": 0.5}
HOLE = {"type": "diffuse", "reflectance": rgb(0.006, 0.006, 0.007)}
KEY = {"type": "principled", "base_color": rgb(0.02, 0.02, 0.022), "metallic": 0.0, "roughness": 0.5, "specular": 0.4}
RUBBER = {"type": "diffuse", "reflectance": rgb(0.02, 0.02, 0.02)}
BEZEL = {"type": "principled", "base_color": rgb(0.008, 0.008, 0.009), "metallic": 0.0, "roughness": 0.12, "specular": 0.5}
USB_BLUE = {"type": "diffuse", "reflectance": rgb(0.03, 0.12, 0.42)}
STEEL = {"type": "principled", "base_color": rgb(0.55, 0.56, 0.58), "metallic": 1.0, "roughness": 0.25, "specular": 0.5}
WOOD = {"type": "principled", "base_color": rgb(0.36, 0.165, 0.062), "metallic": 0.0, "roughness": 0.34, "specular": 0.45, "clearcoat": 0.35, "clearcoat_gloss": 0.8}


def glow(r, g, b, k):
    return {"type": "area", "radiance": rgb(r * k, g * k, b * k)}


# ---------------------------------------------------------------- machines
def apple_box(s, at, h, studio, led):
    size, r = 19.7, 3.4
    s.add(slab(15.6, 15.6, 0.5, 7.7, 0.05), at, RUBBER)
    s.add(slab(size, size, h - 0.42, r, 0.28, 0.42), at @ T().translate([0, 0, 0.42]), ALU)
    y = -size / 2
    if studio:
        for x in (-6.1, -4.4):
            s.front(1.06, 0.46, 0.23, at, x, 2.5, y, ALU_DARK, 0.012)
            s.front(0.88, 0.29, 0.145, at, x, 2.5, y - 0.004, HOLE, 0.016)
        s.front(2.66, 0.36, 0.1, at, -1.7, 2.5, y, ALU_DARK, 0.012)
        s.front(2.46, 0.2, 0.06, at, -1.7, 2.5, y - 0.004, HOLE, 0.016)
    s.front(0.2, 0.2, 0.1, at, 6.3, 2.5 if studio else 2.05, y, HOLE, 0.014, emitter=led)


def ms_a2(s, at, led):
    w, d, h = 19.6, 18.9, 4.8
    for x in (-7.6, 7.6):
        for y in (-7.2, 7.2):
            s.add(slab(1.6, 1.6, 0.3, 0.78, 0.04), at @ T().translate([x, y, 0]), RUBBER)
    s.add(slab(w, d, h - 0.3, 1.1, 0.16, 0.16), at @ T().translate([0, 0, 0.3]), GRAPHITE)
    y, z = -d / 2, 2.55
    s.front(17.4, 3.5, 0.45, at, 0, z, y, GRAPHITE_FACE, 0.03)
    y -= 0.03
    # Ventilation slots across the right half of the face.
    for i in range(22):
        s.front(0.16, 2.3, 0.08, at, 0.7 + i * 0.36, z, y + 0.004, HOLE, 0.012)
    # Power button with its lit ring, headset jack, three USB-A ports.
    s.front(1.16, 1.16, 0.58, at, -7.5, z, y, HOLE, 0.02, emitter=led)
    s.front(1.0, 1.0, 0.5, at, -7.5, z, y - 0.012, GRAPHITE, 0.03)
    s.front(0.62, 0.62, 0.31, at, -5.9, z, y, STEEL, 0.014)
    s.front(0.4, 0.4, 0.2, at, -5.9, z, y - 0.004, HOLE, 0.018)
    for i, x in enumerate((-4.3, -2.55, -0.8)):
        s.front(1.42, 0.68, 0.06, at, x, z, y, STEEL, 0.014)
        s.front(1.26, 0.52, 0.03, at, x, z, y - 0.004, HOLE, 0.018)
        s.front(1.1, 0.17, 0.02, at, x, z + 0.1, y - 0.01, USB_BLUE if i < 2 else KEY, 0.02)


def macbook(s, at, screen, gain):
    w, d = 30.4, 21.5
    base = at @ T().translate([0, 0, 0.12])
    for x in (-13, 13):
        for y in (-8.8, 8.8):
            s.add(slab(1.3, 1.3, 0.14, 0.6, 0.03), at @ T().translate([x, y, 0]), RUBBER)
    s.add(slab(w, d, 0.68, 1.25, 0.14, 0.3), base, ALU)
    top = base @ T().translate([0, 0, 0.68])
    # Keyboard well, keys and trackpad.
    s.add(slab(27.4, 10.7, 0.012, 0.35, 0.004), top @ T().translate([0, 3.3, 0]), GRAPHITE_FACE)
    rows = [
        (0.86, [1.62] * 14),
        (1.62, [1.62] * 13 + [2.5]),
        (1.62, [2.5] + [1.62] * 13),
        (1.62, [2.95] + [1.62] * 11 + [2.95]),
        (1.62, [3.9] + [1.62] * 10 + [3.9]),
        (1.62, [1.62, 1.62, 1.62, 2.05, 8.9, 2.05, 1.62, 1.62, 1.62, 1.62]),
    ]
    y = 8.35
    for kh, widths in rows:
        gap = 0.27
        scale = (26.9 - gap * (len(widths) - 1)) / sum(widths)
        x = -13.45
        for kw in widths:
            kw *= scale
            s.add(slab(kw, kh, 0.05, 0.18, 0.02, 0.01, 2), top @ T().translate([x + kw / 2, y - kh / 2, 0.012]), KEY)
            x += kw + gap
        y -= kh + gap
    s.add(slab(12.2, 7.4, 0.01, 0.7, 0.004), top @ T().translate([0, -6.2, 0]), ALU)
    # Lid, hinged at the back edge.
    lid = top @ T().translate([0, d / 2 - 0.35, 0.02]) @ T().rotate([1, 0, 0], 104)
    s.add(slab(w, d - 0.3, 0.42, 1.25, 0.1), lid @ T().translate([0, d / 2 - 0.15, -0.42]), ALU)
    s.add(slab(w - 0.3, d - 0.6, 0.02, 1.12, 0.006), lid @ T().translate([0, d / 2 - 0.15, 0]), BEZEL)
    sw, sh = w - 1.5, (w - 1.5) * 10 / 16
    geo = slab(sw, sh, 0.012, 0.55, 0.003)
    uv = np.stack([geo[0][:, 0] / sw + 0.5, 1 - (geo[0][:, 1] / sh + 0.5)], 1)
    s.add(
        geo,
        lid @ T().translate([0, d / 2 + 0.0, 0.02]),
        BEZEL,
        uv=uv,
        emitter={"type": "area", "radiance": {"type": "bitmap", "bitmap": mi.Bitmap((np.asarray(Image.open(screen).convert("RGB"), np.float32) / 255.0) ** 2.2 * gain), "raw": True}},
    )


def drumstick(s, at):
    prof = [(0, 0.0), (0.04, 0.35), (0.16, 0.6), (0.4, 0.7), (1, 0.72), (26, 0.72)]
    prof += [(26 + i, 0.72 - 0.0034 * i * i) for i in range(1, 12)]
    prof += [(37.4, 0.29), (37.8, 0.31), (38.3, 0.42), (38.9, 0.5), (39.5, 0.5), (40.1, 0.4), (40.5, 0.22), (40.62, 0.0)]
    s.add(lathe(prof), at, WOOD)


# ------------------------------------------------------------------ lights
def studio_env(warm=1.0):
    """A soft studio: a bright overhead bank, side fills, a dark horizon."""
    h, w = 256, 512
    v = (np.arange(h) + 0.5) / h  # 0 = up
    u = (np.arange(w) + 0.5) / w
    uu, vv = np.meshgrid(u, v)
    img = np.full((h, w, 3), 0.34, np.float32)
    img *= (1.15 - 0.55 * vv)[..., None]

    def soft(cu, cv, su, sv, power, tint):
        du = np.abs((uu - cu + 0.5) % 1 - 0.5)
        a = 1 / (1 + np.exp((du - su) / 0.012)) / (1 + np.exp((np.abs(vv - cv) - sv) / 0.012))
        img[...] += a[..., None] * power * np.array(tint, np.float32)

    soft(0.50, 0.10, 0.50, 0.07, 1.5, (1.0, 0.985, 0.96))
    soft(0.36, 0.24, 0.05, 0.09, 13.0, (1.0, 0.965 * warm, 0.91 * warm))
    soft(0.72, 0.38, 0.035, 0.14, 2.6, (0.90, 0.95, 1.0))
    return mi.Bitmap(img)


def build(args, with_objects):
    s = Scene()
    led = glow(0.62, 1.0, 0.8, 9)
    if with_objects:
        at = lambda x, y, z, deg: T().translate([x, y, z]) @ T().rotate([0, 0, 1], deg)  # noqa: E731
        macbook(s, at(-45, 1.5, 0, 14), args.screen, args.screen_gain)
        ms_a2(s, at(-10.5, 1, 0, 3), led)
        ms_a2(s, at(-10.3, 1.2, 4.8, 1.5), led)
        apple_box(s, at(18.5, 1, 0, -4), 9.5, True, led)
        apple_box(s, at(47, 1, 0, -10), 3.58, False, led)
        drumstick(s, at(17.5, -20.5, 0.72, 4))
        drumstick(s, at(19.5, -17.2, 0.72, -5))
    ground = {
        "type": "rectangle",
        "to_world": T().scale([4000, 4000, 1]),
        "bsdf": {"type": "diffuse", "reflectance": rgb(*args.ground)},
    }
    env = {"type": "envmap", "bitmap": studio_env(), "to_world": T().rotate([1, 0, 0], 90), "scale": args.light}
    width = args.width
    height = round(width / args.aspect)
    target = [args.tx, 0, args.tz]
    e, dist = math.radians(args.elevation), 330
    origin = [args.tx, -dist * math.cos(e), args.tz + dist * math.sin(e)]
    to_world = T().look_at(origin=origin, target=target, up=[0, 0, 1])
    sensor = {
        "type": "perspective",
        "fov": 2 * math.degrees(math.atan(args.span / 2 / dist)),
        "fov_axis": "x",
        "to_world": to_world,
        "film": {"type": "hdrfilm", "width": width, "height": height, "rfilter": {"type": "gaussian"}, "pixel_format": "rgb"},
        "sampler": {"type": "independent", "sample_count": args.spp},
    }
    scene = mi.load_dict({"type": "scene", "integrator": {"type": "path", "max_depth": 9}, "sensor": sensor, "env": env, "ground": ground, **s.items})
    return scene, width, height


def render(scene, spp, passes):
    acc = None
    for i in range(passes):
        img = np.array(mi.render(scene, spp=spp, seed=i + 1))
        acc = img if acc is None else acc + img
    return acc / passes


def tone(x):
    """Filmic shoulder that keeps mid-tones and rolls off highlights."""
    x = np.maximum(x, 0)
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    y = np.clip((x * 0.72 * (a * x * 0.72 + b)) / (x * 0.72 * (c * x * 0.72 + d) + e), 0, 1)
    return np.where(y <= 0.0031308, 12.92 * y, 1.055 * np.power(y, 1 / 2.4) - 0.055)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("out")
    p.add_argument("--screen", required=True)
    p.add_argument("--spp", type=int, default=16)
    p.add_argument("--passes", type=int, default=25)
    p.add_argument("--width", type=int, default=2600)
    p.add_argument("--aspect", type=float, default=3.7)
    p.add_argument("--elevation", type=float, default=15)
    p.add_argument("--span", type=float, default=136)
    p.add_argument("--tx", type=float, default=3)
    p.add_argument("--tz", type=float, default=6.6)
    p.add_argument("--ground", type=float, nargs=3, default=[0.84, 0.72, 0.46])
    p.add_argument("--light", type=float, default=1.0)
    p.add_argument("--screen-gain", type=float, default=1.6)
    p.add_argument("--tmp", default="/var/tmp/homelab-render")
    args = p.parse_args()
    TMP = args.tmp
    os.makedirs(TMP, exist_ok=True)

    full, W, H = build(args, True)
    empty, *_ = build(args, False)
    beauty = render(full, args.spp, args.passes)
    plain = render(empty, max(16, args.spp // 2), args.passes)

    # Object coverage: which primary rays hit something other than the ground.
    hits = np.zeros((H, W), np.float32)
    n = 6
    for i in range(n * n):
        sx, sy = (i % n + 0.5) / n, (i // n + 0.5) / n
        yy, xx = np.mgrid[0:H, 0:W]
        ray, _ = full.sensors()[0].sample_ray(0, 0.5, mi.Point2f(mi.Float((xx.ravel() + sx) / W), mi.Float((yy.ravel() + sy) / H)), mi.Point2f(0.5))
        si = full.ray_intersect_preliminary(ray, coherent=True)
        z = np.array((ray.o + ray.d * si.t).z)
        hits += ((z > 0.004) & np.array(si.is_valid())).reshape(H, W)
    cover = hits / (n * n)

    ratio = np.clip((beauty / np.maximum(plain, 1e-4)).mean(-1), 0, 1)
    # Shadow alpha lives in display space so that black over the page matches.
    shade = 1 - np.power(ratio, 1 / 2.2)
    shade = np.clip((shade - 0.012) / (1 - 0.012), 0, 1) * (1 - cover)
    solid = (cover > 0.999).astype(np.float32)
    total, weight = np.zeros_like(beauty), np.zeros((H, W), np.float32)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            total += np.roll(beauty * solid[..., None], (dy, dx), (0, 1))
            weight += np.roll(solid, (dy, dx), (0, 1))
    near = total / np.maximum(weight, 1)[..., None]
    beauty = np.where(((cover > 0) & (solid == 0) & (weight > 0))[..., None], near, beauty)
    # Shadows fade out before the edge of the picture instead of being cut.
    fx = np.clip(np.minimum(np.arange(W), W - 1 - np.arange(W)) / (0.05 * W), 0, 1)
    fy = np.clip(np.minimum(np.arange(H), H - 1 - np.arange(H)) / (0.05 * W), 0, 1)
    shade = smooth(shade * (fy[:, None] * fx[None, :]), (cover == 0).astype(np.float32))
    colour = tone(beauty)
    alpha = cover + shade
    out = np.zeros((H, W, 4), np.float32)
    out[..., :3] = np.where(alpha[..., None] > 0, colour * (cover / np.maximum(alpha, 1e-5))[..., None], 0)
    out[..., 3] = alpha
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(args.out, quality=94, method=6)
