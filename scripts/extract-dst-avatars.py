#!/usr/bin/env python3
"""
Extract authentic Don't Starve Together character portrait avatars from
Steam `data/databundles/images.zip` (`images/avatars.xml` + `images/avatars.tex`).

Composites each character head onto Klei's official `avatar_bg.tex` backdrop and packs
all character avatars + `mod` + `unknown` into a compact lossless RGBA sprite sheet:
  - public/dst-assets/avatars.png
  - src/utils/dstAvatarAtlas.json
"""

import json
import math
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

DEFAULT_DST_PATHS = [
    r"C:\Program Files (x86)\Steam\steamapps\common\Don't Starve Together",
    r"C:\Program Files\Steam\steamapps\common\Don't Starve Together",
    r"D:\SteamLibrary\steamapps\common\Don't Starve Together",
    r"D:\Steam\steamapps\common\Don't Starve Together",
]

WANTED_AVATARS = [
    "wilson",
    "willow",
    "wolfgang",
    "wendy",
    "wx78",
    "wickerbottom",
    "woodie",
    "wes",
    "waxwell",
    "wathgrithr",
    "webber",
    "winona",
    "warly",
    "wortox",
    "wormwood",
    "wurt",
    "walter",
    "wanda",
    "wonkey",
    "mod",
    "unknown",
]


def decode_rgb565(c: int) -> tuple[int, int, int]:
    r = ((c >> 11) & 0x1F) * 255 // 31
    g = ((c >> 5) & 0x3F) * 255 // 63
    b = (c & 0x1F) * 255 // 31
    return (r, g, b)


def decode_dxt5(data: bytes, width: int, height: int, flip_y: bool = True) -> bytearray:
    out = bytearray(width * height * 4)
    bw = (width + 3) // 4
    bh = (height + 3) // 4
    offset = 0

    for by in range(bh):
        for bx in range(bw):
            a0 = data[offset]
            a1 = data[offset + 1]
            alpha_bits = int.from_bytes(data[offset + 2 : offset + 8], "little")
            offset += 8

            alphas = [a0, a1, 0, 0, 0, 0, 0, 0]
            if a0 > a1:
                alphas[2] = (6 * a0 + 1 * a1) // 7
                alphas[3] = (5 * a0 + 2 * a1) // 7
                alphas[4] = (4 * a0 + 3 * a1) // 7
                alphas[5] = (3 * a0 + 4 * a1) // 7
                alphas[6] = (2 * a0 + 5 * a1) // 7
                alphas[7] = (1 * a0 + 6 * a1) // 7
            else:
                alphas[2] = (4 * a0 + 1 * a1) // 5
                alphas[3] = (3 * a0 + 2 * a1) // 5
                alphas[4] = (2 * a0 + 3 * a1) // 5
                alphas[5] = (1 * a0 + 4 * a1) // 5
                alphas[6] = 0
                alphas[7] = 255

            c0, c1, color_bits = struct.unpack_from("<HHI", data, offset)
            offset += 8

            r0, g0, b0 = decode_rgb565(c0)
            r1, g1, b1 = decode_rgb565(c1)
            colors = [
                (r0, g0, b0),
                (r1, g1, b1),
                ((2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3),
                ((r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3),
            ]

            for py in range(4):
                y = by * 4 + py
                if y >= height:
                    continue
                dst_y = (height - 1 - y) if flip_y else y
                row_base = dst_y * width * 4
                for px in range(4):
                    x = bx * 4 + px
                    if x >= width:
                        continue
                    pix_idx = py * 4 + px
                    a_idx = (alpha_bits >> (3 * pix_idx)) & 0x7
                    c_idx = (color_bits >> (2 * pix_idx)) & 0x3
                    r, g, b = colors[c_idx]
                    a = alphas[a_idx]
                    p = row_base + x * 4
                    out[p] = r
                    out[p + 1] = g
                    out[p + 2] = b
                    out[p + 3] = a

    return out


def encode_png_rgba(rgba: bytes, width: int, height: int) -> bytes:
    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def decode_ktex_rgba(tex_bytes: bytes) -> tuple[bytearray, int, int]:
    if tex_bytes[:4] != b"KTEX":
        raise ValueError("Not a valid KTEX file")
    flags = struct.unpack_from("<I", tex_bytes, 4)[0]
    pixel_format = (flags >> 4) & 0x1F
    num_mips = (flags >> 13) & 0x1F
    w, h, _pitch, dsize = struct.unpack_from("<HHHI", tex_bytes, 8)
    mip0_offset = 8 + num_mips * 10
    mip0_data = tex_bytes[mip0_offset : mip0_offset + dsize]

    if pixel_format == 2:
        return decode_dxt5(mip0_data, w, h, flip_y=True), w, h
    if pixel_format == 4:
        rgba = bytearray(w * h * 4)
        stride = w * 4
        for y in range(h):
            src_y = h - 1 - y
            rgba[y * stride : (y + 1) * stride] = mip0_data[src_y * stride : (src_y + 1) * stride]
        return rgba, w, h
    raise ValueError(f"Unsupported KTEX pixel format: {pixel_format}")


def crop_rgba(src: bytearray, sw: int, x: int, y: int, w: int, h: int) -> bytearray:
    out = bytearray(w * h * 4)
    for row in range(h):
        s_off = ((y + row) * sw + x) * 4
        d_off = row * w * 4
        out[d_off : d_off + w * 4] = src[s_off : s_off + w * 4]
    return out


def alpha_over(dst: bytearray, src: bytearray, w: int, h: int) -> bytearray:
    """Alpha composite `src` over `dst` (both w*h RGBA8888). Handles premultiplied or straight cleanly."""
    out = bytearray(dst)
    for i in range(0, w * h * 4, 4):
        sa = src[i + 3]
        if sa == 0:
            continue
        if sa == 255:
            out[i] = src[i]
            out[i + 1] = src[i + 1]
            out[i + 2] = src[i + 2]
            out[i + 3] = 255
            continue
        da = out[i + 3]
        inv_sa = 255 - sa
        out_a = sa + (da * inv_sa) // 255
        if out_a == 0:
            continue
        out[i] = (src[i] * sa + out[i] * da * inv_sa // 255) // out_a
        out[i + 1] = (src[i + 1] * sa + out[i + 1] * da * inv_sa // 255) // out_a
        out[i + 2] = (src[i + 2] * sa + out[i + 2] * da * inv_sa // 255) // out_a
        out[i + 3] = out_a
    return out


def blit_rgba(sheet: bytearray, sheet_w: int, tile: bytearray, tx: int, ty: int, tw: int, th: int) -> None:
    for row in range(th):
        s_off = row * tw * 4
        d_off = ((ty + row) * sheet_w + tx) * 4
        sheet[d_off : d_off + tw * 4] = tile[s_off : s_off + tw * 4]


def find_dst_dir() -> Path:
    if len(sys.argv) > 1:
        p = Path(sys.argv[1])
        if (p / "data" / "databundles" / "images.zip").exists():
            return p
    for cand in DEFAULT_DST_PATHS:
        p = Path(cand)
        if (p / "data" / "databundles" / "images.zip").exists():
            return p
    raise FileNotFoundError("Could not locate Don't Starve Together installation.")


def main() -> None:
    dst_dir = find_dst_dir()
    project_root = Path(__file__).resolve().parent.parent
    out_png = project_root / "public" / "dst-assets" / "avatars.png"
    out_json = project_root / "src" / "utils" / "dstAvatarAtlas.json"
    out_png.parent.mkdir(parents=True, exist_ok=True)
    out_json.parent.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(dst_dir / "data" / "databundles" / "images.zip") as iz:
        xml_txt = iz.read("images/avatars.xml").decode("utf-8", errors="replace")
        tex_bytes = iz.read("images/avatars.tex")

    atlas_rgba, aw, ah = decode_ktex_rgba(tex_bytes)
    print(f"Decoded images/avatars.tex: {aw}x{ah}")

    root = ET.fromstring(xml_txt)
    rects: dict[str, tuple[int, int, int, int]] = {}
    for el in root.findall("./Elements/Element"):
        name = el.attrib["name"]
        u1 = float(el.attrib["u1"])
        u2 = float(el.attrib["u2"])
        v1 = float(el.attrib["v1"])
        v2 = float(el.attrib["v2"])
        x1 = int(round(u1 * aw))
        x2 = int(round(u2 * aw))
        y1 = int(round((1.0 - v2) * ah))
        y2 = int(round((1.0 - v1) * ah))
        rects[name] = (x1, y1, x2 - x1, y2 - y1)

    bg_rect = rects.get("avatar_bg.tex")
    if not bg_rect:
        raise ValueError("avatar_bg.tex not found in images/avatars.xml")

    tile_w, tile_h = bg_rect[2], bg_rect[3]
    bg_tile = crop_rgba(atlas_rgba, aw, *bg_rect)
    frame_rect = rects.get("avatar_frame_white.tex")
    frame_tile = crop_rgba(atlas_rgba, aw, *frame_rect) if frame_rect else None

    # Tint frame slightly warm gold-parchment or keep crisp dark border via CSS; let's inspect bg + head!
    present = [k for k in WANTED_AVATARS if f"avatar_{k}.tex" in rects]
    cols = 7
    rows = math.ceil(len(present) / cols)
    sheet_w = cols * tile_w
    sheet_h = rows * tile_h
    sheet = bytearray(sheet_w * sheet_h * 4)

    avatars_map: dict[str, dict] = {}
    for idx, key in enumerate(present):
        r = rects[f"avatar_{key}.tex"]
        head = crop_rgba(atlas_rgba, aw, r[0], r[1], tile_w, tile_h)
        comp = alpha_over(bg_tile, head, tile_w, tile_h)
        cx = (idx % cols) * tile_w
        cy = (idx // cols) * tile_h
        blit_rgba(sheet, sheet_w, comp, cx, cy, tile_w, tile_h)
        avatars_map[key] = {"x": cx, "y": cy, "w": tile_w, "h": tile_h}

    png_bytes = encode_png_rgba(sheet, sheet_w, sheet_h)
    out_png.write_bytes(png_bytes)

    meta = {
        "image": "/dst-assets/avatars.png",
        "scaleW": sheet_w,
        "scaleH": sheet_h,
        "tileW": tile_w,
        "tileH": tile_h,
        "count": len(avatars_map),
        "avatars": avatars_map,
    }
    out_json.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Packed {len(avatars_map)} DST character avatars ({tile_w}x{tile_h} each) -> {sheet_w}x{sheet_h}")
    print(f"  PNG  -> {out_png} ({len(png_bytes)} bytes)")
    print(f"  JSON -> {out_json}")
    missing = [k for k in WANTED_AVATARS if k not in avatars_map]
    if missing:
        print("  Missing:", missing)


if __name__ == "__main__":
    main()
