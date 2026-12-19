"""Junta todas las imágenes de referencia del lector de capturas en un solo archivo (una sola descarga en el teléfono).

icons/ref.jpg: cuadrícula de casillas de CELDA px. data/iconos-juego.js: window.REF (qué hay en cada casilla).
Contenido: retratos reales del juego (icons/juego/retratos), arte de la cuadrícula del juego (icons/juego/<id>.jpg),
íconos de la app (icons/campeones), casillas vacías (_vacio) y los íconos de línea (_linea_<l>).
"""
import json
from pathlib import Path
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
CELDA, COLS = 48, 20
J = RAIZ / "icons" / "juego"

casillas = []  # (id, tipo, ruta)
for p in sorted((J / "retratos").glob("*.png")):
    i = p.stem.rsplit("-", 1)[0]
    casillas.append((i, "_vacio" if i.startswith("_vacio") else "r", p))
for p in sorted(J.glob("*.jpg")):
    casillas.append(("_vacio" if p.stem.startswith("_vacio") else p.stem, "v" if p.stem.startswith("_vacio") else "g", p))
for p in sorted(J.glob("_linea_*.png")):
    casillas.append(("_linea_" + p.stem[7], "l", p))
for p in sorted((RAIZ / "icons" / "campeones").glob("*.jpg")):
    casillas.append((p.stem, "w", p))

filas = (len(casillas) + COLS - 1) // COLS
hoja = Image.new("RGB", (COLS * CELDA, filas * CELDA), "black")
for n, (i, t, p) in enumerate(casillas):
    im = Image.open(p).convert("RGB").resize((CELDA, CELDA), Image.LANCZOS)
    hoja.paste(im, ((n % COLS) * CELDA, (n // COLS) * CELDA))
hoja.save(RAIZ / "icons" / "ref.jpg", quality=90, optimize=True)

juego = sorted({i for i, t, _ in casillas if t in ("r", "g")})
(RAIZ / "data" / "iconos-juego.js").write_text(
    "// generado por tools/sprite.py: referencias del lector de capturas (icons/ref.jpg)\n"
    "window.ICONOS_JUEGO = " + json.dumps(juego) + ";\n"
    "window.REF = " + json.dumps({"celda": CELDA, "cols": COLS, "c": [[i, t] for i, t, _ in casillas]}, separators=(",", ":")) + ";\n",
    encoding="utf-8")
print(len(casillas), "casillas,", filas, "filas,", (RAIZ / "icons" / "ref.jpg").stat().st_size // 1024, "KB")
