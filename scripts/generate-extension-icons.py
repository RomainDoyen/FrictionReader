#!/usr/bin/env python3
"""Génère public/icon/{16,32,48,96,128}.png à partir de assets/FrictionReader.png."""
from pathlib import Path

try:
    from PIL import Image
except ImportError as e:
    raise SystemExit("Installez Pillow : pip install Pillow") from e

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "FrictionReader.png"
OUT = ROOT / "public" / "icon"
SIZES = (16, 32, 48, 96, 128)
# Le logo source est entouré d'un halo presque transparent qui l'aurait réduit
# à la moitié de l'icône : on recadre sur les pixels réellement visibles.
VISIBLE_ALPHA = 8
MARGIN = 0.06


def crop_to_logo(im: Image.Image) -> Image.Image:
    box = im.getchannel("A").point(lambda v: 255 if v >= VISIBLE_ALPHA else 0).getbbox()
    if box is None:
        return im
    logo = im.crop(box)
    side = round(max(logo.size) / (1 - 2 * MARGIN))
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(logo, ((side - logo.width) // 2, (side - logo.height) // 2))
    return square


def main() -> None:
    if not SRC.is_file():
        raise SystemExit(f"Fichier source introuvable : {SRC}")
    OUT.mkdir(parents=True, exist_ok=True)
    im = crop_to_logo(Image.open(SRC).convert("RGBA"))
    for s in SIZES:
        im.resize((s, s), Image.Resampling.LANCZOS).save(OUT / f"{s}.png", optimize=True)
        print(f"Écrit {OUT / f'{s}.png'}")


if __name__ == "__main__":
    main()
