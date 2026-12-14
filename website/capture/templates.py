"""Crops the template screenshots from templates.cjs into website/media/use-*.jpg (1000x750).

The story card is the Story planner with the Story timeline laid on top like a second sheet.
The fic card reuses the top of website/media/fic.jpg (the Fic planner feature shot).
"""
import os
import tempfile
from PIL import Image, ImageFilter

RAW = os.path.join(tempfile.gettempdir(), "whitey-templates")
OUT = os.path.join(os.path.dirname(__file__), "..", "media")
SIZE = (1000, 750)


def save(im, name):
    im.convert("RGB").resize(SIZE, Image.LANCZOS).save(
        os.path.join(OUT, f"use-{name}.jpg"), quality=84, optimize=True, progressive=True)


def raw(name):
    return Image.open(os.path.join(RAW, f"{name}.png"))


for name in ("character", "mood"):
    save(raw(name), name)
save(raw("webtoon").crop((440, 240, 1360, 930)), "webtoon")
save(Image.open(os.path.join(OUT, "fic.jpg")).crop((28, 148, 778, 710)), "fic")

# Story planner with the timeline on top
base = raw("story").convert("RGB").resize(SIZE, Image.LANCZOS).convert("RGBA")
t = raw("timeline").convert("RGB").crop((60, 440, 2360, 1340))
t = t.resize((560, int(t.height * 560 / t.width)), Image.LANCZOS)
sheet = Image.new("RGB", (t.width + 20, t.height + 20), "white")
sheet.paste(t, (10, 10))
sheet = sheet.convert("RGBA").rotate(-2, expand=True, resample=Image.BICUBIC)
shadow = Image.new("RGBA", (sheet.width + 60, sheet.height + 60), (0, 0, 0, 0))
dark = Image.new("RGBA", sheet.size, (60, 40, 20, 255))
dark.putalpha(sheet.split()[3].point(lambda a: int(a * 0.3)))
shadow.paste(dark, (30, 40), dark)
shadow = shadow.filter(ImageFilter.GaussianBlur(14))
x, y = SIZE[0] - sheet.width - 18, SIZE[1] - sheet.height - 14
base.alpha_composite(shadow, (x - 30, y - 30))
base.alpha_composite(sheet, (x, y))
save(base, "story")
print("wrote website/media/use-*.jpg")
