"""Builds e2e/fixtures/test-font.ttf: a tiny, original font for the UI tests.

Every letter is a plain box, and boxes are much wider than ordinary letters, so a
test can tell from a text box's width that the font is in use. Needs fontTools:
    pip install fonttools && python e2e/fixtures/make-test-font.py
"""

import os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM = 1000
chars = [chr(c) for c in range(0x20, 0x7F)]
names = [".notdef"] + [f"uni{ord(c):04X}" for c in chars]


def box(w, h, inset=60):
    pen = TTGlyphPen(None)
    if w > 0:
        pen.moveTo((inset, 0))
        pen.lineTo((inset, h))
        pen.lineTo((w - inset, h))
        pen.lineTo((w - inset, 0))
        pen.closePath()
    return pen.glyph()


glyphs = {".notdef": box(600, 700)}
metrics = {".notdef": (600, 60)}
for c, n in zip(chars, names[1:]):
    if c == " ":
        glyphs[n] = box(0, 0)
        metrics[n] = (500, 0)
    else:
        glyphs[n] = box(1100, 720 if c.isupper() else 520)
        metrics[n] = (1100, 60)

fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(names)
fb.setupCharacterMap({ord(c): n for c, n in zip(chars, names[1:])})
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=800, descent=-200)
fb.setupNameTable({"familyName": "Whitey Test Blocks", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
fb.setupPost()
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "test-font.ttf")
fb.save(out)
print("wrote", out, os.path.getsize(out), "bytes")
