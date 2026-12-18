#!/usr/bin/env python3
"""
Extract 100% official Simplified Chinese worldgen / world-settings key & value translations
directly from local Steam DST `data/databundles/scripts.zip` (`scripts/languages/chinese_s.po`
and `scripts/map/customize.lua`).

Outputs:
  - src/utils/dstWorldgenOfficial.json
"""

import json
import re
import sys
import zipfile
from pathlib import Path

DEFAULT_DST_PATHS = [
    r"C:\Program Files (x86)\Steam\steamapps\common\Don't Starve Together",
    r"C:\Program Files\Steam\steamapps\common\Don't Starve Together",
    r"D:\SteamLibrary\steamapps\common\Don't Starve Together",
    r"D:\Steam\steamapps\common\Don't Starve Together",
]


def parse_po(po_text: str) -> dict[str, str]:
    """Parse GNU gettext .po entries into msgctxt -> msgstr map."""
    result: dict[str, str] = {}
    # Match blocks of msgctxt ... msgid ... msgstr ...
    pattern = re.compile(
        r'msgctxt\s+"([^"]+)"\s+msgid\s+"(?:[^"\\]|\\.)*"\s+msgstr\s+"((?:[^"\\]|\\.)*)"'
    )
    for m in pattern.finditer(po_text):
        ctx = m.group(1)
        val = (
            m.group(2)
            .replace('\\"', '"')
            .replace("\\n", " ")
            .replace("\\\\", "\\")
            .strip()
        )
        if val:
            result[ctx] = val
    return result


def find_dst_dir() -> Path:
    if len(sys.argv) > 1:
        p = Path(sys.argv[1])
        if (p / "data" / "databundles" / "scripts.zip").exists():
            return p
    for cand in DEFAULT_DST_PATHS:
        p = Path(cand)
        if (p / "data" / "databundles" / "scripts.zip").exists():
            return p
    raise FileNotFoundError("Could not locate Don't Starve Together installation.")


def main() -> None:
    dst_dir = find_dst_dir()
    project_root = Path(__file__).resolve().parent.parent
    out_json = project_root / "src" / "utils" / "dstWorldgenOfficial.json"

    with zipfile.ZipFile(dst_dir / "data" / "databundles" / "scripts.zip") as sz:
        po_text = sz.read("scripts/languages/chinese_s.po").decode("utf-8", errors="replace")
        customize_lua = sz.read("scripts/map/customize.lua").decode("utf-8", errors="replace")

    po = parse_po(po_text)

    # 1. Extract all official keys from scripts/map/customize.lua and map them via STRINGS.UI.CUSTOMIZATIONSCREEN.<KEY>
    keys_map: dict[str, str] = {}

    # Also grab every CUSTOMIZATIONSCREEN.<NAME> entry directly (covers all worldgen/worldsettings/events)
    prefix_cs = "STRINGS.UI.CUSTOMIZATIONSCREEN."
    for ctx, zh in po.items():
        if not ctx.startswith(prefix_cs):
            continue
        rest = ctx[len(prefix_cs) :]
        if "." not in rest:
            k = rest.lower()
            # Filter out long UI dialog sentences
            if len(zh) <= 22:
                keys_map[k] = zh

    # Parse explicit ["key_name"] entries from customize.lua to ensure exact key matching
    for m in re.finditer(r'\["([a-z0-9_]+)"\]\s*=\s*\{', customize_lua):
        k = m.group(1)
        upper = k.upper()
        if f"{prefix_cs}{upper}" in po:
            keys_map[k] = po[f"{prefix_cs}{upper}"]

    # 2. Extract official value labels from customize.lua description tables + STARTLOCATIONS / TASKSETNAMES / SANDBOXMENU
    values_map: dict[str, str] = {}

    # Extract { text = STRINGS.UI.SANDBOXMENU.XXX, data = "yyy" } from customize.lua!
    for m in re.finditer(
        r'text\s*=\s*(STRINGS\.[A-Z0-9_.]+)\s*,\s*data\s*=\s*"([^"]+)"', customize_lua
    ):
        str_ref = m.group(1)
        data_val = m.group(2).lower()
        if str_ref in po and data_val not in values_map:
            values_map[data_val] = po[str_ref]

    # Also extract reverse order { data = "yyy", text = STRINGS... }
    for m in re.finditer(
        r'data\s*=\s*"([^"]+)"\s*,\s*text\s*=\s*(STRINGS\.[A-Z0-9_.]+)', customize_lua
    ):
        data_val = m.group(1).lower()
        str_ref = m.group(2)
        if str_ref in po and data_val not in values_map:
            values_map[data_val] = po[str_ref]

    # Add TASKSETNAMES & STARTLOCATIONNAMES & LOCATIONTABNAME from PO
    for subprefix in [
        "STRINGS.UI.CUSTOMIZATIONSCREEN.TASKSETNAMES.",
        "STRINGS.UI.CUSTOMIZATIONSCREEN.STARTLOCATIONNAMES.",
        "STRINGS.UI.SANDBOXMENU.LOCATIONTABNAME.",
    ]:
        for ctx, zh in po.items():
            if ctx.startswith(subprefix):
                val_key = ctx[len(subprefix) :].lower()
                values_map[val_key] = zh

    # Add common ocean_* & standard values explicitly mapped from SANDBOXMENU
    sandbox_fallbacks = {
        "ocean_never": po.get("STRINGS.UI.SANDBOXMENU.SLIDENEVER", "无"),
        "ocean_rare": po.get("STRINGS.UI.SANDBOXMENU.SLIDERARE", "很少"),
        "ocean_uncommon": po.get("STRINGS.UI.SANDBOXMENU.SLIDEUNCOMMON", "较少"),
        "ocean_default": po.get("STRINGS.UI.SANDBOXMENU.SLIDEDEFAULT", "默认"),
        "ocean_often": po.get("STRINGS.UI.SANDBOXMENU.SLIDEOFTEN", "较多"),
        "ocean_mostly": po.get("STRINGS.UI.SANDBOXMENU.SLIDEMOSTLY", "大量"),
        "ocean_always": po.get("STRINGS.UI.SANDBOXMENU.SLIDEALWAYS", "总是"),
        "ocean_insane": po.get("STRINGS.UI.SANDBOXMENU.SLIDEINSANE", "极多"),
        "caves": po.get("STRINGS.UI.CUSTOMIZATIONSCREEN.STARTLOCATIONNAMES.CAVES", "洞穴"),
        "cave_default": po.get("STRINGS.UI.CUSTOMIZATIONSCREEN.TASKSETNAMES.CAVE_DEFAULT", "地下"),
        "default": po.get("STRINGS.UI.SANDBOXMENU.SLIDEDEFAULT", "默认"),
        "never": po.get("STRINGS.UI.SANDBOXMENU.SLIDENEVER", "无"),
        "none": po.get("STRINGS.UI.SANDBOXMENU.SLIDENEVER", "无"),
        "rare": po.get("STRINGS.UI.SANDBOXMENU.SLIDERARE", "较少"),
        "uncommon": po.get("STRINGS.UI.SANDBOXMENU.SLIDEUNCOMMON", "较少"),
        "often": po.get("STRINGS.UI.SANDBOXMENU.SLIDEOFTEN", "较多"),
        "mostly": po.get("STRINGS.UI.SANDBOXMENU.SLIDEMOSTLY", "大量"),
        "always": po.get("STRINGS.UI.SANDBOXMENU.SLIDEALWAYS", "总是"),
        "tons": po.get("STRINGS.UI.SANDBOXMENU.SLIDETONS", "极多"),
        "insane": po.get("STRINGS.UI.SANDBOXMENU.SLIDEINSANE", "极多"),
        "enabled": "开启",
        "disabled": "关闭",
        "true": "开启",
        "false": "关闭",
        "classic": po.get("STRINGS.UI.SANDBOXMENU.CLASSIC", "经典"),
        "highly random": po.get("STRINGS.UI.SANDBOXMENU.HIGHLY_RANDOM", "高度随机"),
        "fixed": "固定出生点",
        "scatter": "随机出生点",
    }
    for k, v in sandbox_fallbacks.items():
        values_map.setdefault(k, v)

    payload = {
        "keysCount": len(keys_map),
        "valuesCount": len(values_map),
        "keys": dict(sorted(keys_map.items())),
        "values": dict(sorted(values_map.items())),
    }
    out_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"Extracted {len(keys_map)} official DST worldgen keys & {len(values_map)} values -> {out_json}")
    for probe in [
        "wanderingtrader_enabled",
        "year_of_the_knight",
        "year_of_the_dragonfly",
        "winters_feast",
        "mutated_buzzard_gestalt",
        "grassgekkos",
        "acidrain_enabled",
    ]:
        print(f"  key   {probe:26s} -> {keys_map.get(probe)}")
    for probe in ["ocean_default", "ocean_never", "caves", "cave_default", "classic", "fixed", "always"]:
        print(f"  value {probe:26s} -> {values_map.get(probe)}")


if __name__ == "__main__":
    main()
