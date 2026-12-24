# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.65.0", "brotli==1.2.1"]
# ///
"""Make the site's own font files: its serif, and the slanted letters of its sans, each trimmed to what the site sets.

Source Serif 4 is drawn for sizes from 8 to 60 points and in weights from 200 to 900, one file for each script. The
site sets it at 22 px and up, in one weight and in Latin, so its file keeps the optical sizes from 20 to 60, the weight
400 and the Latin characters: 31 KB in place of 122.

The SIL Open Font License asks that a modified font does not carry the name its authors reserved ("Source"): the
trimmed font is named IDTrack Serif, keeps its authors' copyright notice, and says in its own description what it was
made from.

The sans, Inter, is slanted only where a species is named or a word is stressed, in plain letters: 25 KB in place of the
52 that a first visit fetched for two words. The cut keeps every weight and the hinting, because without either a
letter is drawn a little otherwise. Inter reserves no name, so the file keeps it; the package's own file gives any other
character (src/styles/app.css).

The licences' texts lie beside the files. Run by scripts/fonts.ts (`npm run fonts`), which says where the sources are and
where the files go:

    uv run scripts/fonts.py <folder of the serif's files> <folder of the sans's files> <folder to write>
"""

import io
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

NAME = "IDTrack Serif"
WEIGHT = 400
OPTICAL_SIZES = (20, 20, 60)
FEATURES = ["kern", "liga", "ccmp", "locl", "mark", "mkmk", "tnum"]
STYLES = {"normal": ("Regular", "idtrack-serif.woff2"), "italic": ("Italic", "idtrack-serif-italic.woff2")}

SANS_ITALIC = "inter-italic-ascii.woff2"
SANS_FEATURES = ["kern", "calt", "ccmp", "tnum"]
ASCII = range(0x20, 0x7F)


def cut(source: Path, features: list[str], *, characters: range | None = None, hinting: bool = False) -> TTFont:
    """The font with the characters (all of its own by default) and the features the site sets, read whole."""
    font = TTFont(source, recalcTimestamp=False)
    options = Options()
    options.layout_features = features
    options.name_IDs = ["*"]
    options.notdef_outline = True
    options.hinting = hinting
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=font.getBestCmap().keys() if characters is None else characters)
    subsetter.subset(font)
    # The subsetter's tables are lazy: the instancer reads them from a file written out whole.
    buffer = io.BytesIO()
    font.flavor = None
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer, recalcTimestamp=False)


def rename(font: TTFont, style: str) -> None:
    """Name the font as the licence asks: its own name in every record that names it, the copyright as it was."""
    postscript = f"{NAME.replace(' ', '')}-{style}"
    table = font["name"]
    version = table.getDebugName(5)
    names = {
        1: NAME,
        2: style,
        3: f"{version};{postscript}",
        4: f"{NAME} {style}",
        6: postscript,
        10: f"Made from Source Serif 4 ({version}) for the pages of IDTrack: weight {WEIGHT}, optical sizes "
        f"{OPTICAL_SIZES[0]} to {OPTICAL_SIZES[2]}, Latin.",
    }
    for record in (7, 16, 17, 21, 22, 25):
        table.removeNames(nameID=record)
    for record, text in names.items():
        table.setName(text, record, 3, 1, 0x409)


def main() -> None:
    """Write the serif's two files and the sans's one."""
    serif, sans, target = (Path(folder) for folder in sys.argv[1:4])
    for slope, (style, file) in STYLES.items():
        font = cut(serif / f"source-serif-4-latin-opsz-{slope}.woff2", FEATURES)
        font = instantiateVariableFont(font, {"wght": WEIGHT, "opsz": OPTICAL_SIZES})
        rename(font, style)
        font.flavor = "woff2"
        font.save(target / file)
    font = cut(sans / "inter-latin-wght-italic.woff2", SANS_FEATURES, characters=ASCII, hinting=True)
    font.flavor = "woff2"
    font.save(target / SANS_ITALIC)


if __name__ == "__main__":
    main()
