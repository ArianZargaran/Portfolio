"""Crop rects of the hero clips, from hero-rects.json (the one source, also read by the player)."""
import json, os
_J = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hero-rects.json")))
def _t(r): return (r["x"], r["y"], r["w"], r["h"])
DEFAULT = _t(_J["default"])
FAMILIES = {k: _t(v) for k, v in _J["families"].items()}
def rect_for(family=None):
    """(x, y, w, h) for an action family, the default rect when it has none of its own."""
    return FAMILIES.get(family, DEFAULT) if family else DEFAULT
def box(r): return (r[0], r[1], r[0] + r[2], r[1] + r[3])
