#!/usr/bin/env python3
"""
Extract authentic Don't Starve Together in-game emoji sprite sheets (fonts/emoji.zip)
and official metadata (scripts/emoji_items.lua) directly from the local Steam DST install.

Generates:
  - public/dst-assets/emoji.png   (lossless 512x512 RGBA sprite sheet decoded from Klei KTEX DXT5)
  - src/utils/dstEmojiAtlas.json  (codepoint -> sprite rect + official code/name mapping)
"""

import io
import json
import os
import re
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

CN_NAME_MAP = {
    "abigail": "阿比盖尔",
    "alchemy": "炼金引擎",
    "arcane": "奥术",
    "backpack": "背包",
    "battle": "战斗",
    "beefalo": "皮弗娄牛",
    "beehive": "蜂巢",
    "berry": "浆果",
    "carrot": "胡萝卜",
    "chest": "木箱",
    "chester": "切斯特",
    "crockpot": "烹饪锅",
    "egg": "煎蛋",
    "eyeball": "巨鹿眼球",
    "eyeplant": "眼球草",
    "faketeeth": "假牙",
    "farm": "农场",
    "fire": "火焰",
    "firepit": "石头篝火",
    "flex": "力量",
    "ghost": "幽灵",
    "gold": "金块",
    "grave": "墓碑",
    "hambat": "火腿棒",
    "hammer": "锤子",
    "heart": "生命值",
    "horn": "牛角",
    "hunger": "饥饿值",
    "lightbulb": "荧光果",
    "meat": "大肉",
    "pig": "猪人",
    "poop": "便便",
    "portal": "绚丽之门",
    "redgem": "红宝石",
    "refine": "精炼",
    "resurrection": "复活石",
    "salt": "盐瓶",
    "sanity": "理智值",
    "sciencemachine": "科学机器",
    "shadow": "暗影操控器",
    "shovel": "铲子",
    "skull": "骷髅",
    "thumbsup": "点赞",
    "tophat": "高礼帽",
    "torch": "火把",
    "trap": "陷阱",
    "trophy": "奖杯",
    "wave": "挥手",
    "web": "蜘蛛网",
    "wormhole": "虫洞",
}


def decode_rgb565(c: int) -> tuple[int, int, int]:
    r = ((c >> 11) & 0x1F) * 255 // 31
    g = ((c >> 5) & 0x3F) * 255 // 63
    b = (c & 0x1F) * 255 // 31
    return (r, g, b)


def decode_dxt5(data: bytes, width: int, height: int, flip_y: bool = True) -> bytearray:
    """Pure-Python exact BC3/DXT5 decoder returning RGBA8888 buffer."""
    out = bytearray(width * height * 4)
    bw = (width + 3) // 4
    bh = (height + 3) // 4
    offset = 0

    for by in range(bh):
        for bx in range(bw):
            # 8-byte interpolated alpha block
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

            # 8-byte color block (BC1 / DXT1 4-color mode)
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
    """Minimal lossless PNG encoder (RGBA8) using stdlib zlib."""
    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)  # Filter type 0 (None)
        raw.extend(rgba[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def parse_ktex_to_png(tex_bytes: bytes) -> tuple[bytes, int, int]:
    if tex_bytes[:4] != b"KTEX":
        raise ValueError("Not a valid KTEX file")
    flags = struct.unpack_from("<I", tex_bytes, 4)[0]
    pixel_format = (flags >> 4) & 0x1F
    num_mips = (flags >> 13) & 0x1F

    w, h, _pitch, dsize = struct.unpack_from("<HHHI", tex_bytes, 8)
    mip0_offset = 8 + num_mips * 10
    mip0_data = tex_bytes[mip0_offset : mip0_offset + dsize]

    if pixel_format == 2:  # DXT5
        rgba = decode_dxt5(mip0_data, w, h, flip_y=True)
    elif pixel_format == 4:  # RGBA8 uncompressed
        rgba = bytearray(w * h * 4)
        stride = w * 4
        for y in range(h):
            src_y = h - 1 - y
            rgba[y * stride : (y + 1) * stride] = mip0_data[src_y * stride : (src_y + 1) * stride]
    else:
        raise ValueError(f"Unsupported KTEX pixel format: {pixel_format}")

    return encode_png_rgba(rgba, w, h), w, h


def parse_emoji_items_lua(lua_text: str) -> dict[int, tuple[str, str]]:
    """Return map: codepoint -> (input_name, chinese_label)."""
    result: dict[int, tuple[str, str]] = {}
    # Match each emoji block containing input_name and utf8_str
    blocks = re.findall(r"emoji_\w+\s*=\s*\{(.*?)\n\t\},", lua_text, flags=re.S)
    for block in blocks:
        name_m = re.search(r'input_name\s*=\s*"([^"]+)"', block)
        str_m = re.search(r'utf8_str\s*=\s*"([^"]+)"', block)
        if name_m and str_m:
            input_name = name_m.group(1)
            utf8_str = str_m.group(1)
            if utf8_str:
                cp = ord(utf8_str[0])
                cn = CN_NAME_MAP.get(input_name, input_name)
                result[cp] = (input_name, cn)
    return result


def find_dst_dir() -> Path:
    if len(sys.argv) > 1:
        p = Path(sys.argv[1])
        if (p / "data" / "databundles" / "fonts.zip").exists():
            return p
    for cand in DEFAULT_DST_PATHS:
        p = Path(cand)
        if (p / "data" / "databundles" / "fonts.zip").exists():
            return p
    raise FileNotFoundError("Could not locate Don't Starve Together installation.")


def main() -> None:
    dst_dir = find_dst_dir()
    project_root = Path(__file__).resolve().parent.parent
    out_png = project_root / "public" / "dst-assets" / "emoji.png"
    out_json = project_root / "src" / "utils" / "dstEmojiAtlas.json"
    out_png.parent.mkdir(parents=True, exist_ok=True)
    out_json.parent.mkdir(parents=True, exist_ok=True)

    bundles = dst_dir / "data" / "databundles"

    # 1. Extract official emoji names from scripts/emoji_items.lua
    meta_by_cp: dict[int, tuple[str, str]] = {}
    with zipfile.ZipFile(bundles / "scripts.zip") as sz:
        if "scripts/emoji_items.lua" in sz.namelist():
            lua_txt = sz.read("scripts/emoji_items.lua").decode("utf-8", errors="replace")
            meta_by_cp = parse_emoji_items_lua(lua_txt)

    # 2. Extract font.fnt + font.tex from fonts/emoji.zip
    with zipfile.ZipFile(bundles / "fonts.zip") as fz:
        emoji_zip_bytes = fz.read("fonts/emoji.zip")

    with zipfile.ZipFile(io.BytesIO(emoji_zip_bytes)) as ez:
        fnt_xml = ez.read("font.fnt").decode("utf-8", errors="replace")
        tex_bytes = ez.read("font.tex")

    png_bytes, tex_w, tex_h = parse_ktex_to_png(tex_bytes)
    out_png.write_bytes(png_bytes)

    # 3. Parse BMFont XML glyph coordinates
    root = ET.fromstring(fnt_xml)
    common = root.find("common")
    scale_w = int(common.attrib["scaleW"]) if common is not None else tex_w
    scale_h = int(common.attrib["scaleH"]) if common is not None else tex_h

    glyphs: dict[str, dict] = {}
    for ch in root.findall("./chars/char"):
        cp = int(ch.attrib["id"])
        input_name, cn_label = meta_by_cp.get(cp, (f"u{cp:x}", f"饥荒图标 U+{cp:X}"))
        glyphs[str(cp)] = {
            "x": int(ch.attrib["x"]),
            "y": int(ch.attrib["y"]),
            "w": int(ch.attrib["width"]),
            "h": int(ch.attrib["height"]),
            "code": f":{input_name}:",
            "label": cn_label,
        }

    atlas = {
        "image": "/dst-assets/emoji.png",
        "scaleW": scale_w,
        "scaleH": scale_h,
        "count": len(glyphs),
        "glyphs": glyphs,
    }
    out_json.write_text(json.dumps(atlas, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Extracted {len(glyphs)} official DST emoji sprites ({tex_w}x{tex_h})")
    print(f"  PNG  -> {out_png} ({len(png_bytes)} bytes)")
    print(f"  JSON -> {out_json}")
    for cp_str, g in list(glyphs.items())[:10]:
        print(f"  U+{int(cp_str):X}: {g['code']} ({g['label']}) @ ({g['x']},{g['y']}) {g['w']}x{g['h']}")


if __name__ == "__main__":
    main()
