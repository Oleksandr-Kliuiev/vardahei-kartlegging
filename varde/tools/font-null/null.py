"""An open zero for Atkinson Hyperlegible Next and Mono (decision of Oleksandr 23.12).

The typeface has only a slashed zero, and «2026» reads as «2Ø26» where Ø is a letter. This takes the zero of the
bundled fonts, keeps its outer line, width and place in every weight, and gives it the counter of the capital O,
fitted to where the counter of the zero was. The result is one glyph per face, which `fonts.css` puts over the
original by `unicode-range`. Both fonts are under the SIL Open Font License 1.1, and so are these.

    python null.py <folder of node_modules/@fontsource-variable> <folder to write to> [<TypeScript file>]

The third argument is for the pages the server draws itself (front page, posters, «Sida finst ikkje»): they are one
file without other requests, so they carry the typeface inside, Latin letters only and with the open zero.

Needs fonttools and brotli. Run again only when the Fontsource packages are updated.
"""
import base64
import sys
from io import BytesIO
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.varLib.iup import iup_delta
from fontTools.varLib.models import supportScalar
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.varLib.instancer import instantiateVariableFont

PHANTOM = 4  # The four points after the outline carry the widths.


def full(font, name):
    """The outline of a glyph with its phantom points, and what each weight adds to it."""
    table, metrics = font["glyf"], font["hmtx"].metrics
    points, control = table._getCoordinatesAndControls(name, metrics)
    ends = control.endPts
    layers = []
    for v in font["gvar"].variations.get(name, []):
        delta = iup_delta(v.coordinates, points, ends) if None in v.coordinates else v.coordinates
        layers.append((v.axes, [(x, y) for x, y in delta]))
    return [(x, y) for x, y in points], list(ends), list(table[name].flags), layers


def at(points, layers, place):
    out = [list(p) for p in points]
    for axes, delta in layers:
        k = supportScalar(place, axes)
        if k:
            for p, (dx, dy) in zip(out, delta):
                p[0] += k * dx
                p[1] += k * dy
    return out


def box(points):
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    return min(xs), max(xs), min(ys), max(ys)


def fitted(zero, o, zero_ends, o_ends):
    """The outer line of the zero, and the counter of the O in the room the zero's own had."""
    outer, halves = zero[: zero_ends[0] + 1], zero[zero_ends[0] + 1 : zero_ends[-1] + 1]
    counter = o[o_ends[0] + 1 : o_ends[1] + 1]
    a, b, c, d = box(halves)
    e, f, g, h = box(counter)
    # The slash took its share of the room: the counter is centred in the outer line.
    left, right, low, high = box(outer)
    side, foot = min(a - left, right - b), min(c - low, high - d)
    a, b, c, d = left + side, right - side, low + foot, high - foot
    inner = [[a + (x - e) * (b - a) / (f - e), c + (y - g) * (d - c) / (h - g)] for x, y in counter]
    return outer + inner + zero[-PHANTOM:]


def open_zero(font):
    z, z_ends, z_flags, z_layers = full(font, "zero")
    o, o_ends, o_flags, o_layers = full(font, "O")
    flags = z_flags[: z_ends[0] + 1] + o_flags[o_ends[0] + 1 : o_ends[1] + 1]
    ends = [z_ends[0], z_ends[0] + o_ends[1] - o_ends[0]]
    build = lambda place: fitted(at(z, z_layers, place), at(o, o_layers, place), z_ends, o_ends)
    base = [[round(x), round(y)] for x, y in build({})]
    layers = []
    # From the middle out: what a weight adds is what is left when the ones before it have had their say.
    for axes, _ in sorted(z_layers, key=lambda v: [abs(t[1]) for t in v[0].values()]):
        place = {tag: peak for tag, (_, peak, _) in axes.items()}
        wanted, now = build(place), at(base, layers, place)
        layers.append((axes, [(round(w[0] - n[0]), round(w[1] - n[1])) for w, n in zip(wanted, now)]))
    glyph = font["glyf"]["zero"]
    glyph.coordinates = GlyphCoordinates([tuple(p) for p in base[:-PHANTOM]])
    glyph.flags = type(glyph.flags)(flags) if not isinstance(glyph.flags, list) else flags
    glyph.endPtsOfContours, glyph.numberOfContours = ends, len(ends)
    if hasattr(glyph, "program"):
        glyph.program.fromBytecode(b"")
    font["gvar"].variations["zero"] = [TupleVariation(axes, delta) for axes, delta in layers]
    return font


def cut(font, letters, features, family):
    """Only these letters, under a name of its own: the licence lets it change, and the name says that it did."""
    options = Options()
    options.flavor, options.layout_features = "woff2", features
    options.name_IDs, options.notdef_outline, options.hinting = ["*"], True, False
    subset = Subsetter(options)
    subset.populate(unicodes=letters)
    subset.subset(font)
    for record in font["name"].names:
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = family.replace(" ", "") if record.nameID == 6 else family
    font.flavor, font.recalcTimestamp = "woff2", False  # The same input gives the same file.
    out = BytesIO()
    font.save(out)
    return out.getvalue()


LATIN = [*range(0x20, 0x7F), *range(0xA0, 0x100), *range(0x2010, 0x2016), *range(0x2018, 0x201F), 0x2022, 0x2026, 0x2039]
LATIN += [0x203A, 0x20AC, 0x2212]
TYPESCRIPT = """// Atkinson Hyperlegible Next, Latin letters, weights 400-800, with an open zero (woff2, base64). Written by
// tools/font-null/null.py; do not edit. SIL Open Font License 1.1, see packages/ui/src/fonts/OFL.txt.
export const FONT_WOFF2_BASE64 =
  '%s';
"""

if __name__ == "__main__":
    packages, out = Path(sys.argv[1]), Path(sys.argv[2])
    source = lambda kind: packages / f"atkinson-hyperlegible-{kind}" / "files" / f"atkinson-hyperlegible-{kind}-latin-wght-normal.woff2"
    for kind, family in (("next", "Varde Null"), ("mono", "Varde Null Mono")):
        data = cut(open_zero(TTFont(source(kind), recalcTimestamp=False)), [0x30], ["tnum", "pnum"], family)
        (out / f"null-{kind}.woff2").write_bytes(data)
        print(f"null-{kind}.woff2", len(data), "bytes")
    if len(sys.argv) > 3:
        whole = BytesIO()
        instantiateVariableFont(open_zero(TTFont(source("next"), recalcTimestamp=False)), {"wght": (400, 800)}).save(whole)
        data = cut(TTFont(whole, recalcTimestamp=False), LATIN, ["kern", "mark", "ccmp", "locl", "tnum"], "Varde Tekst")
        Path(sys.argv[3]).write_text(TYPESCRIPT % base64.b64encode(data).decode())
        print(sys.argv[3], len(data), "bytes")
