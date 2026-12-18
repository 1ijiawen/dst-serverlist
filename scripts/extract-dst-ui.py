#!/usr/bin/env python3
"""
Extract authentic Don't Starve Together Redux in-game UI textures directly from
local Steam `data/databundles/images.zip` into `public/dst-assets/ui/`.

Extracts:
  - Background spiral (`bg_spiral.png`)
  - Assembled 9-slice curly-horn frame (`frame_curly.png`, `frame_rect.png`) + top/bottom crowns
  - Notched golden parchment buttons (`btn_long_*.png`, `btn_square_*.png`)
  - Tapered Redux tabs (`tab_normal.png`, `tab_hover.png`, `tab_selected.png`)
  - Spinner backgrounds & arrows (`spinner_*.png`, `arrow_*.png`)
  - Server list row backgrounds (`row_normal.png`, `row_hover.png`, `row_selected.png`)
  - Gold parchment textboxes, radio buttons, favorite stars
  - Composited hand-drawn server attribute icons (`icon_dedicated.png`, `icon_mods.png`,
    `icon_password.png`, `icon_pvp.png`, `icon_paused.png`, `icon_official.png`,
    `icon_friend.png`, `icon_clan.png`, `icon_local.png`, `icon_players.png`,
    `icon_search.png`, `icon_refresh.png`, `icon_reset.png`)
"""

import base64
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


def decode_rgb565(c: int) -> tuple[int, int, int]:
    return (
        ((c >> 11) & 0x1F) * 255 // 31,
        ((c >> 5) & 0x3F) * 255 // 63,
        (c & 0x1F) * 255 // 31,
    )


def decode_dxt1(data: bytes, width: int, height: int, flip_y: bool = True) -> bytearray:
    out = bytearray(width * height * 4)
    bw = (width + 3) // 4
    bh = (height + 3) // 4
    offset = 0
    for by in range(bh):
        for bx in range(bw):
            c0, c1, bits = struct.unpack_from("<HHI", data, offset)
            offset += 8
            r0, g0, b0 = decode_rgb565(c0)
            r1, g1, b1 = decode_rgb565(c1)
            if c0 > c1:
                colors = [
                    (r0, g0, b0, 255),
                    (r1, g1, b1, 255),
                    ((2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3, 255),
                    ((r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3, 255),
                ]
            else:
                colors = [
                    (r0, g0, b0, 255),
                    (r1, g1, b1, 255),
                    ((r0 + r1) // 2, (g0 + g1) // 2, (b0 + b1) // 2, 255),
                    (0, 0, 0, 0),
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
                    idx = (bits >> (2 * (py * 4 + px))) & 0x3
                    p = row_base + x * 4
                    out[p : p + 4] = bytes(colors[idx])
    return out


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
                    p = row_base + x * 4
                    out[p] = r
                    out[p + 1] = g
                    out[p + 2] = b
                    out[p + 3] = alphas[a_idx]
    return out


def decode_ktex_rgba(tex_bytes: bytes) -> tuple[bytearray, int, int]:
    if tex_bytes[:4] != b"KTEX":
        raise ValueError("Not a KTEX file")
    flags = struct.unpack_from("<I", tex_bytes, 4)[0]
    pixel_format = (flags >> 4) & 0x1F
    num_mips = (flags >> 13) & 0x1F
    w, h, _pitch, dsize = struct.unpack_from("<HHHI", tex_bytes, 8)
    mip0_offset = 8 + num_mips * 10
    mip0_data = tex_bytes[mip0_offset : mip0_offset + dsize]
    if pixel_format == 0:
        return decode_dxt1(mip0_data, w, h, flip_y=True), w, h
    if pixel_format == 2:
        return decode_dxt5(mip0_data, w, h, flip_y=True), w, h
    if pixel_format == 4:
        rgba = bytearray(w * h * 4)
        stride = w * 4
        for y in range(h):
            src_y = h - 1 - y
            rgba[y * stride : (y + 1) * stride] = mip0_data[src_y * stride : (src_y + 1) * stride]
        return rgba, w, h
    raise ValueError(f"Unsupported KTEX pixel_format={pixel_format}")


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
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def crop(src: bytearray, sw: int, x: int, y: int, w: int, h: int) -> bytearray:
    out = bytearray(w * h * 4)
    for row in range(h):
        s = ((y + row) * sw + x) * 4
        d = row * w * 4
        out[d : d + w * 4] = src[s : s + w * 4]
    return out


def blit(dst: bytearray, dw: int, dh: int, src: bytearray, sw: int, sh: int, dx: int, dy: int) -> None:
    for row in range(sh):
        ty = dy + row
        if ty < 0 or ty >= dh:
            continue
        copy_w = min(sw, dw - dx)
        if copy_w <= 0:
            continue
        s = row * sw * 4
        d = (ty * dw + dx) * 4
        dst[d : d + copy_w * 4] = src[s : s + copy_w * 4]


def alpha_over_centered(bg: bytearray, bw: int, bh: int, fg: bytearray, fw: int, fh: int) -> bytearray:
    out = bytearray(bg)
    ox = (bw - fw) // 2
    oy = (bh - fh) // 2
    for fy in range(fh):
        dy = oy + fy
        if dy < 0 or dy >= bh:
            continue
        for fx in range(fw):
            dx = ox + fx
            if dx < 0 or dx >= bw:
                continue
            si = (fy * fw + fx) * 4
            sa = fg[si + 3]
            if sa == 0:
                continue
            di = (dy * bw + dx) * 4
            if sa == 255:
                out[di : di + 4] = fg[si : si + 4]
                continue
            da = out[di + 3]
            inv = 255 - sa
            oa = sa + (da * inv) // 255
            if oa == 0:
                continue
            out[di] = (fg[si] * sa + out[di] * da * inv // 255) // oa
            out[di + 1] = (fg[si + 1] * sa + out[di + 1] * da * inv // 255) // oa
            out[di + 2] = (fg[si + 2] * sa + out[di + 2] * da * inv // 255) // oa
            out[di + 3] = oa
    return out


def tint_rgba(src: bytearray, r_mul: float, g_mul: float, b_mul: float, a_mul: float = 1.0) -> bytearray:
    out = bytearray(src)
    for i in range(0, len(out), 4):
        out[i] = min(255, int(out[i] * r_mul))
        out[i + 1] = min(255, int(out[i + 1] * g_mul))
        out[i + 2] = min(255, int(out[i + 2] * b_mul))
        out[i + 3] = min(255, int(out[i + 3] * a_mul))
    return out


def resize_nearest(src: bytearray, sw: int, sh: int, dw: int, dh: int) -> bytearray:
    out = bytearray(dw * dh * 4)
    for y in range(dh):
        sy = (y * sh) // dh
        for x in range(dw):
            sx = (x * sw) // dw
            si = (sy * sw + sx) * 4
            di = (y * dw + x) * 4
            out[di : di + 4] = src[si : si + 4]
    return out


class KleiAtlas:
    def __init__(self, zf: zipfile.ZipFile | None, xml_path: str, loose_dir: Path | None = None):
        if zf is not None:
            xml_txt = zf.read(xml_path).decode("utf-8", errors="replace")
            root = ET.fromstring(xml_txt)
            tex_name = root.find("Texture").attrib["filename"]
            tex_path = str(Path(xml_path).parent.as_posix() + "/" + tex_name)
            tex_bytes = zf.read(tex_path)
        else:
            assert loose_dir is not None
            xml_txt = (loose_dir / xml_path).read_text(encoding="utf-8", errors="replace")
            root = ET.fromstring(xml_txt)
            tex_name = root.find("Texture").attrib["filename"]
            tex_bytes = (loose_dir / tex_name).read_bytes()
        self.rgba, self.w, self.h = decode_ktex_rgba(tex_bytes)
        self.rects: dict[str, tuple[int, int, int, int]] = {}
        for el in root.findall("./Elements/Element"):
            u1, u2 = float(el.attrib["u1"]), float(el.attrib["u2"])
            v1, v2 = float(el.attrib["v1"]), float(el.attrib["v2"])
            x1 = int(round(u1 * self.w))
            x2 = int(round(u2 * self.w))
            y1 = int(round((1.0 - v2) * self.h))
            y2 = int(round((1.0 - v1) * self.h))
            self.rects[el.attrib["name"]] = (x1, y1, max(1, x2 - x1), max(1, y2 - y1))

    def get(self, name: str) -> tuple[bytearray, int, int]:
        x, y, w, h = self.rects[name]
        return crop(self.rgba, self.w, x, y, w, h), w, h

    def save(self, name: str, out_path: Path) -> tuple[int, int]:
        buf, w, h = self.get(name)
        out_path.write_bytes(encode_png_rgba(buf, w, h))
        return w, h


def tile_fill(dst: bytearray, dw: int, dh: int, src: bytearray, sw: int, sh: int, x: int, y: int, w: int, h: int) -> None:
    """Fill a rectangle (x,y,w,h) by tiling/stretching nearest pixel from src (sw,sh)."""
    for ry in range(h):
        sy = (ry * sh) // h
        ty = y + ry
        if ty < 0 or ty >= dh:
            continue
        for rx in range(w):
            sx = (rx * sw) // w
            tx = x + rx
            if tx < 0 or tx >= dw:
                continue
            si = (sy * sw + sx) * 4
            di = (ty * dw + tx) * 4
            dst[di : di + 4] = src[si : si + 4]


def assemble_9slice(
    atlas: KleiAtlas, out_path: Path, clear_sides: bool = False
) -> tuple[int, int, tuple[int, int, int, int]]:
    """Stitch Klei's 9 separate slice elements into one valid CSS border-image PNG."""
    tl, w_tl, h_tl = atlas.get("topleft.tex")
    t, w_t, h_t = atlas.get("top.tex")
    tr, w_tr, h_tr = atlas.get("topright.tex")
    l, w_l, h_l = atlas.get("left.tex")
    c, w_c, h_c = atlas.get("center.tex")
    r, w_r, h_r = atlas.get("right.tex")
    bl, w_bl, h_bl = atlas.get("bottomleft.tex")
    b, w_b, h_b = atlas.get("bottom.tex")
    br, w_br, h_br = atlas.get("bottomright.tex")

    col_l = max(w_tl, w_l, w_bl)
    col_c = max(w_t, w_c, w_b, 64)
    col_r = max(w_tr, w_r, w_br)
    row_t = max(h_tl, h_t, h_tr)
    row_m = max(h_l, h_c, h_r, 64)
    row_b = max(h_bl, h_b, h_br)

    tw = col_l + col_c + col_r
    th = row_t + row_m + row_b
    sheet = bytearray(tw * th * 4)

    if not clear_sides:
        tile_fill(sheet, tw, th, c, w_c, h_c, col_l - 2, row_t - 2, col_c + 4, row_m + 4)
        tile_fill(sheet, tw, th, l, w_l, h_l, 0, row_t - 2, col_l, row_m + 4)
        tile_fill(sheet, tw, th, r, w_r, h_r, col_l + col_c, row_t - 2, col_r, row_m + 4)

    # Top & bottom bronze curly bars (extend 2px under corners for seamless join)
    tile_fill(sheet, tw, th, t, w_t, h_t, col_l - 2, 0, col_c + 4, row_t)
    tile_fill(sheet, tw, th, b, w_b, h_b, col_l - 2, row_t + row_m, col_c + 4, row_b)
    # 4 Corners placed crisp without distortion
    blit(sheet, tw, th, tl, w_tl, h_tl, 0, 0)
    blit(sheet, tw, th, tr, w_tr, h_tr, tw - w_tr, 0)
    blit(sheet, tw, th, bl, w_bl, h_bl, 0, th - h_bl)
    blit(sheet, tw, th, br, w_br, h_br, tw - w_br, th - h_br)

    out_path.write_bytes(encode_png_rgba(sheet, tw, th))
    return tw, th, (row_t, col_r, row_b, col_l)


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
    out_dir = Path(__file__).resolve().parent.parent / "public" / "dst-assets" / "ui"
    out_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(dst_dir / "data" / "databundles" / "images.zip") as iz:
        # 1. Spiral background (tinted deep dark sepia like in-game login & lobby backdrop)
        spiral = KleiAtlas(iz, "images/bg_spiral.xml")
        sp_name = next(iter(spiral.rects.keys()))
        sp_buf, sp_w, sp_h = spiral.get(sp_name)
        sp_dark = tint_rgba(sp_buf, 0.16, 0.13, 0.10, 1.0)
        (out_dir / "bg_spiral.png").write_bytes(encode_png_rgba(sp_dark, sp_w, sp_h))
        print(f"bg_spiral.png: {sp_w}x{sp_h}")

        # 2. Curly-horn & Rect 9-slice frames + crowns
        curly = KleiAtlas(iz, "images/dialogcurly_9slice.xml")
        cw, ch, cslices = assemble_9slice(curly, out_dir / "frame_curly.png")
        print(f"frame_curly.png: {cw}x{ch} slices(T,R,B,L)={cslices}")
        curly.save("crown-top.tex", out_dir / "crown_top.png")
        curly.save("crown-bottom-fg.tex", out_dir / "crown_bottom.png")

        rect = KleiAtlas(iz, "images/dialogrect_9slice.xml")
        rw, rh, rslices = assemble_9slice(rect, out_dir / "frame_rect.png", clear_sides=True)
        print(f"frame_rect.png: {rw}x{rh} slices(T,R,B,L)={rslices}")

        # 3. Frontend Redux (tabs & server rows)
        fe = KleiAtlas(iz, "images/frontend_redux.xml")
        for src_name, dst_name in [
            ("list_tabs_normal.tex", "tab_normal.png"),
            ("list_tabs_hover.tex", "tab_hover.png"),
            ("list_tabs_selected.tex", "tab_selected.png"),
            ("serverlist_listitem_normal.tex", "row_normal.png"),
            ("serverlist_listitem_hover.tex", "row_hover.png"),
            ("serverlist_listitem_selected.tex", "row_selected.png"),
        ]:
            sz = fe.save(src_name, out_dir / dst_name)
            print(f"{dst_name}: {sz}")

        # 4. Global Redux (buttons, spinners, arrows, inputs, radios, stars, scrollbar)
        gl = KleiAtlas(iz, "images/global_redux.xml")
        for src_name, dst_name in [
            ("button_carny_long_normal.tex", "btn_long_normal.png"),
            ("button_carny_long_hover.tex", "btn_long_hover.png"),
            ("button_carny_long_down.tex", "btn_long_down.png"),
            ("button_carny_square_normal.tex", "btn_square_normal.png"),
            ("button_carny_square_hover.tex", "btn_square_hover.png"),
            ("arrow2_left.tex", "arrow_left.png"),
            ("arrow2_left_over.tex", "arrow_left_hover.png"),
            ("arrow2_right.tex", "arrow_right.png"),
            ("arrow2_right_over.tex", "arrow_right_hover.png"),
            ("spinner_background_normal.tex", "spinner_normal.png"),
            ("spinner_background_hover.tex", "spinner_hover.png"),
            ("spinner_background_edited.tex", "spinner_edited.png"),
            ("textbox3_gold_normal.tex", "textbox_normal.png"),
            ("textbox3_gold_focus.tex", "textbox_focus.png"),
            ("radiobutton_gold_off.tex", "radio_off.png"),
            ("radiobutton_gold_on.tex", "radio_on.png"),
            ("star_uncheck.tex", "star_off.png"),
            ("star_checked.tex", "star_on.png"),
            ("scrollbar_handle.tex", "scroll_handle.png"),
            ("scrollbar_arrow_up.tex", "scroll_up.png"),
            ("scrollbar_arrow_down.tex", "scroll_down.png"),
        ]:
            sz = gl.save(src_name, out_dir / dst_name)
            print(f"{dst_name}: {sz}")

        # 5. Server attribute icons (composited onto Klei's authentic square tiles!)
        si = KleiAtlas(iz, "images/servericons.xml")
        icon_specs = [
            ("dedicated.tex", "bg_beige.tex", "icon_dedicated.png"),
            ("password.tex", "bg_rust.tex", "icon_password.png"),
            ("mods.tex", "bg_brown.tex", "icon_mods.png"),
            ("pvp.tex", "bg_rust.tex", "icon_pvp.png"),
            ("paused.tex", "bg_beige.tex", "icon_paused.png"),
            ("kleiofficial.tex", "bg_yellow.tex", "icon_official.png"),
            ("friend.tex", "bg_green.tex", "icon_friend.png"),
            ("clan.tex", "bg_blue.tex", "icon_clan.png"),
            ("local.tex", "bg_grey.tex", "icon_local.png"),
            ("cloud.tex", "bg_teal.tex", "icon_cloud.png"),
        ]
        for fg_name, bg_name, out_name in icon_specs:
            bg_buf, bw, bh = si.get(bg_name)
            fg_buf, fw, fh = si.get(fg_name)
            comp = alpha_over_centered(bg_buf, bw, bh, fg_buf, fw, fh)
            (out_dir / out_name).write_bytes(encode_png_rgba(comp, bw, bh))
            print(f"{out_name}: {bw}x{bh}")

        si.save("players.tex", out_dir / "icon_players.png")
        si.save("search.tex", out_dir / "icon_search.png")

        # 6. Action button icons (refresh, reset/undo, steam, info, world)
        bi = KleiAtlas(iz, "images/button_icons.xml")
        for src_name, dst_name in [
            ("refresh.tex", "icon_refresh.png"),
            ("undo.tex", "icon_reset.png"),
            ("steam.tex", "icon_steam.png"),
            ("info.tex", "icon_info.png"),
            ("world.tex", "icon_world.png"),
        ]:
            sz = bi.save(src_name, out_dir / dst_name)
            print(f"{dst_name}: {sz}")

        # 7. Real Klei Seasonal Boss icons (Bearger=Autumn, Deerclops=Winter, MooseGoose=Spring, Dragonfly=Summer — matching dst.liuyh.com & DST community standard!)
        loose_img_dir = dst_dir / "data" / "images"
        if (loose_img_dir / "worldsettings_customization.xml").exists():
            wsc = KleiAtlas(None, "worldsettings_customization.xml", loose_dir=loose_img_dir)
            season_specs = [
                ("bearger.tex", "season_autumn.png"),
                ("deerclops.tex", "season_winter.png"),
                ("goosemoose.tex", "season_spring.png"),
                ("dragonfly.tex", "season_summer.png"),
            ]
            for src_name, out_name in season_specs:
                sz = wsc.save(src_name, out_dir / out_name)
                print(f"{out_name}: {sz}")

        bg_unk, bw, bh = si.get("bg_brown.tex")
        fg_info, fw, fh = bi.get("info.tex")
        if fw != bw or fh != bh:
            fg_info = resize_nearest(fg_info, fw, fh, int(bw * 0.8), int(bh * 0.8))
            fw, fh = int(bw * 0.8), int(bh * 0.8)
        (out_dir / "season_unknown.png").write_bytes(
            encode_png_rgba(alpha_over_centered(bg_unk, bw, bh, fg_info, fw, fh), bw, bh)
        )
        print(f"season_unknown.png: {bw}x{bh}")

        # Steam hand-drawn platform tile (crisp dark ink logo on bright parchment beige tile)
        bg_st, bw, bh = si.get("bg_beige.tex")
        fg_st, fw, fh = bi.get("steam.tex")
        tw, th = int(bw * 0.78), int(bh * 0.78)
        (out_dir / "platform_steam.png").write_bytes(
            encode_png_rgba(alpha_over_centered(bg_st, bw, bh, resize_nearest(fg_st, fw, fh, tw, th), tw, th), bw, bh)
        )
        print(f"platform_steam.png: {bw}x{bh}")

        # Official platform icon tiles (WeGame/Rail, PSN, Xbox, Switch) composited on real Klei servericons wood-grain tiles
        platform_svg_specs = [
            (
                "platform_rail.svg",
                "bg_brown.tex",
                "#ffc024",
                "#120d08",
                "M21.458 11.005c-.024-.179-.078-.632-.165-1.08a8 8 0 0 0-.255-1.006l-.005-.015a2 2 0 0 0-.151-.315a1.2 1.2 0 0 0-.317-.354a1.57 1.57 0 0 0-1.412-.138a2.03 2.03 0 0 0-.861 1.064c-.238.465-.475.93-.742 1.378a2.6 2.6 0 0 1-.572.7a1.3 1.3 0 0 1-.367.215c-.534.2-.91-.08-1.321-.403c-.438-.342-.824-.744-1.274-1.073a1.85 1.85 0 0 0-.983-.43c-.637-.003-1.195.619-1.544 1.078c-.195.258-.577.779-.775 1.033a3.4 3.4 0 0 1-.454.458a1.2 1.2 0 0 1-.196.138a1.1 1.1 0 0 1-.48.136a1.57 1.57 0 0 1-.869-.263a3 3 0 0 1-.288-.183l-.035-.027a.469.469 0 0 0-.734.428a.4.4 0 0 0 .024.136l.004.008a.4.4 0 0 0 .093.14c.608.897 1.47 1.55 2.303 1.564a1.5 1.5 0 0 0 .635-.124c.646-.285 1.13-.903 1.67-1.334a1.3 1.3 0 0 1 .776-.33a1.04 1.04 0 0 1 .63.215a2 2 0 0 1 .189.144a9 9 0 0 1 .742.753a10 10 0 0 0 .9.85a2.53 2.53 0 0 0 1.146.56q.069.01.136.014a1.52 1.52 0 0 0 1.002-.314a4.2 4.2 0 0 0 .745-.689a6 6 0 0 0 .463-.664c.07-.112.143-.19.2-.308a6 6 0 0 1-.065.953a10 10 0 0 1-.212 1.288q-.062.253-.135.503q-.116.397-.262.786a2 2 0 0 1-.072.188l-.003.007q-.088.23-.192.453a7.005 7.005 0 0 1-12.74-.01q-.106-.225-.195-.459l-.004-.009a10.9 10.9 0 0 1 .426-9.024a13 13 0 0 1 1.635-2.396a8.4 8.4 0 0 1 2.132-1.946l.086-.055a4.17 4.17 0 0 1 4.57 0l.086.055a11.3 11.3 0 0 1 1.795 1.588l.002.002l.052.053a1.2 1.2 0 0 0 .296.212a1.36 1.36 0 0 0 1.493-.211a1.29 1.29 0 0 0 .137-1.672q-.063-.075-.121-.15a8 8 0 0 0-.722-.763A14 14 0 0 0 15.375.9l-.118-.071A6.1 6.1 0 0 0 12.118 0a5.75 5.75 0 0 0-3.033.841l-.117.071A12.2 12.2 0 0 0 6.003 3.39l-.024.025a15.48 15.48 0 0 0-3.578 9.8a16.6 16.6 0 0 0 .359 3.444a9.487 9.487 0 0 0 18.478.017l.028-.13l.002-.012l.02-.103a16 16 0 0 0 .286-2.235q.026-.454.026-.91a18 18 0 0 0-.142-2.28z",
            ),
            (
                "platform_psn.svg",
                "bg_blue.tex",
                "#f7eedc",
                "#120d08",
                "M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991c.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152c0-3.237-1.126-4.675-4.438-5.827c-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818c-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661c1.848.601 2.04 1.472 1.576 2.072c-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32c.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826c.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073c-1.939.331-3.996.196-6.038-.479z",
            ),
            (
                "platform_xbox.svg",
                "bg_green.tex",
                "#f7eedc",
                "#120d08",
                "M4.102 21.033A11.95 11.95 0 0 0 12 24a11.96 11.96 0 0 0 7.902-2.967c1.877-1.912-4.316-8.709-7.902-11.417c-3.582 2.708-9.779 9.505-7.898 11.417m11.16-14.406c2.5 2.961 7.484 10.313 6.076 12.912A11.94 11.94 0 0 0 24 12.004a11.95 11.95 0 0 0-3.57-8.536s-.027-.022-.082-.042a.8.8 0 0 0-.281-.045c-.592 0-1.985.434-4.805 3.246M3.654 3.426c-.057.02-.082.041-.086.042A11.96 11.96 0 0 0 0 12.004c0 2.854.998 5.473 2.661 7.533c-1.401-2.605 3.579-9.951 6.08-12.91c-2.82-2.813-4.216-3.245-4.806-3.245a.7.7 0 0 0-.281.046zM12 3.551S9.055 1.828 6.755 1.746c-.903-.033-1.454.295-1.521.339C7.379.646 9.659 0 11.984 0H12c2.334 0 4.605.646 6.766 2.085c-.068-.046-.615-.372-1.52-.339C14.946 1.828 12 3.545 12 3.545z",
            ),
            (
                "platform_switch.svg",
                "bg_rust.tex",
                "#f7eedc",
                "#120d08",
                "M10.04 20.4H7.12c-.93 0-1.82-.4-2.48-1.04C4 18.7 3.6 17.81 3.6 16.88V7.12c0-.93.4-1.82 1.04-2.48C5.3 4 6.19 3.62 7.12 3.62h2.92zM7.12 2A5.12 5.12 0 0 0 2 7.12v9.76C2 19.71 4.29 22 7.12 22h4.53V2zM5.11 8c0 1.04.84 1.88 1.89 1.88c1.03 0 1.87-.84 1.87-1.88S8.03 6.12 7 6.12c-1.05 0-1.89.84-1.89 1.88m12.5 3c1.11 0 2.01.89 2.01 2c0 1.12-.9 2-2.01 2s-2.03-.88-2.03-2c0-1.11.92-2 2.03-2m-.73 11A5.12 5.12 0 0 0 22 16.88V7.12C22 4.29 19.71 2 16.88 2h-3.23v20z",
            ),
        ]
        for out_name, bg_name, fill_col, stroke_col, svg_path in platform_svg_specs:
            bg_b, pbw, pbh = si.get(bg_name)
            bg_b64 = base64.b64encode(encode_png_rgba(bg_b, pbw, pbh)).decode("ascii")
            svg_txt = (
                f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {pbw} {pbh}" width="{pbw}" height="{pbh}">'
                f'<image href="data:image/png;base64,{bg_b64}" width="{pbw}" height="{pbh}"/>'
                f'<g transform="translate({pbw * 0.16:.2f} {pbh * 0.16:.2f}) scale({(pbw * 0.68) / 24:.4f})">'
                f'<path d="{svg_path}" fill="{fill_col}" stroke="{stroke_col}" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke fill"/>'
                f'</g></svg>'
            )
            (out_dir / out_name).write_text(svg_txt, encoding="utf-8")
            print(f"{out_name}: {pbw}x{pbh}")

        # 8. Real Klei Game Mode & Caves icons from data/images/serverplaystyles.xml
        if (loose_img_dir / "serverplaystyles.xml").exists():
            ps = KleiAtlas(None, "serverplaystyles.xml", loose_dir=loose_img_dir)
            mode_specs = [
                ("survival_small.tex", "bg_teal.tex", "mode_survival.png"),
                ("endless_small.tex", "bg_blue.tex", "mode_endless.png"),
                ("wilderness_small.tex", "bg_orange.tex", "mode_wilderness.png"),
                ("relaxed_small.tex", "bg_green.tex", "mode_relaxed.png"),
                ("lightsout_small.tex", "bg_eggplant.tex", "mode_lightsout.png"),
            ]
            for fg_name, bg_name, out_name in mode_specs:
                bg_b, bw, bh = si.get(bg_name)
                fg_b, fw, fh = ps.get(fg_name)
                # Scale icon neatly to 86% of tile so border stays crisp
                tw, th = int(bw * 0.86), int(bh * 0.86)
                fg_s = resize_nearest(fg_b, fw, fh, tw, th)
                comp = alpha_over_centered(bg_b, bw, bh, fg_s, tw, th)
                (out_dir / out_name).write_bytes(encode_png_rgba(comp, bw, bh))
                print(f"{out_name}: {bw}x{bh}")

            ps.save("caves.tex", out_dir / "icon_caves.png")
            print("icon_caves.png saved")

        # Lavaarena (Forge) & Quagmire (Gorge) mode icons
        inv2 = KleiAtlas(iz, "images/inventoryimages2.xml")
        bg_r, bw, bh = si.get("bg_rust.tex")
        fg_l, fw, fh = inv2.get("firepit_lava.tex")
        tw, th = int(bw * 0.82), int(bh * 0.82)
        (out_dir / "mode_lavaarena.png").write_bytes(
            encode_png_rgba(alpha_over_centered(bg_r, bw, bh, resize_nearest(fg_l, fw, fh, tw, th), tw, th), bw, bh)
        )
        inv3 = KleiAtlas(iz, "images/inventoryimages3.xml")
        bg_p, bw, bh = si.get("bg_plum.tex")
        fg_q, fw, fh = inv3.get("quagmire_pot_syrup.tex")
        (out_dir / "mode_quagmire.png").write_bytes(
            encode_png_rgba(alpha_over_centered(bg_p, bw, bh, resize_nearest(fg_q, fw, fh, tw, th), tw, th), bw, bh)
        )
        print("mode_lavaarena.png & mode_quagmire.png saved")

        # 9. World Progression Filter Picker icons from data/images/worldprogressionfilters.xml
        if (loose_img_dir / "worldprogressionfilters.xml").exists():
            wp = KleiAtlas(None, "worldprogressionfilters.xml", loose_dir=loose_img_dir)
            wp_dir = out_dir / "wp"
            wp_dir.mkdir(parents=True, exist_ok=True)

            # Frame, backgrounds, and status stamps (resize 256->128 for fast web load)
            for tex_name in [
                "frame.tex",
                "bg_any.tex",
                "bg_must.tex",
                "bg_cant.tex",
                "icon_any.tex",
                "icon_must.tex",
                "icon_cant.tex",
            ]:
                buf, w, h = wp.get(tex_name)
                if w > 128 or h > 128:
                    buf = resize_nearest(buf, w, h, w // 2, h // 2)
                    w, h = w // 2, h // 2
                out_name = tex_name.replace(".tex", ".png")
                (wp_dir / out_name).write_bytes(encode_png_rgba(buf, w, h))

            wp_tags = [
                "celestial_orb_found",
                "celestial_portal_built",
                "crabby_hermit_happy",
                "lunar_rifts_active",
                "atrium_key_found",
                "archives_energized",
                "shadow_rifts_active",
                "vault_key_found",
            ]
            for tag in wp_tags:
                for suffix in ("", "_bw"):
                    tex_name = f"{tag}{suffix}.tex"
                    if tex_name in wp.rects:
                        buf, w, h = wp.get(tex_name)
                        if w > 128 or h > 128:
                            buf = resize_nearest(buf, w, h, 128, 128)
                            w, h = 128, 128
                        (wp_dir / f"{tag}{suffix}.png").write_bytes(encode_png_rgba(buf, w, h))
            print(f"World progression icons extracted to {wp_dir}")

    print(f"\nAll official DST Redux UI assets extracted to {out_dir}")


if __name__ == "__main__":
    main()
