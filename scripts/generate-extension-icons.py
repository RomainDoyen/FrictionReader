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


def main() -> None:
    if not SRC.is_file():
        raise SystemExit(f"Fichier source introuvable : {SRC}")
    OUT.mkdir(parents=True, exist_ok=True)
    im = Image.open(SRC).convert("RGBA")
    for s in SIZES:
        im.resize((s, s), Image.Resampling.LANCZOS).save(OUT / f"{s}.png", optimize=True)
        print(f"Écrit {OUT / f'{s}.png'}")


if __name__ == "__main__":
    main()
