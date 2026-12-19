"""Saca retratos reales del juego de capturas del draft (con su texto leído) para que la app los reconozca mejor.

Uso: python tools/retratos.py <carpeta con capturas .jpg y su texto .json>
- Retrato de cada aliado y rival con su nombre escrito (campeón elegido): icons/juego/retratos/<id>-<n>.png
- Arte de la cuadrícula de campeones (con su nombre debajo): icons/juego/<id>.jpg (si no estaba)
- Casillas vacías (ban sin elegir, rival sin elegir): icons/juego/retratos/_vacio-<n>.png
Guarda hasta 2 retratos por campeón (de partidas distintas) y luego arma el sprite (tools/sprite.py).
"""
import json, re, sys, unicodedata
from pathlib import Path
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
SAL = RAIZ / "icons" / "juego" / "retratos"
FILA = lambda k: 0.187 + 0.1339 * k
FA = [0.1707 + 0.1339 * k for k in range(5)]
FR = [0.1685 + 0.1339 * k for k in range(5)]
GX = [0.3535, 0.426, 0.499, 0.572, 0.645]
GY = [0.2576, 0.424, 0.59, 0.7576]
BANS = [0.0835, 0.12, 0.157, 0.194, 0.2305, 0.769, 0.8055, 0.8425, 0.8795, 0.916]


def limpio(t):
    t = unicodedata.normalize("NFD", t)
    return re.sub(r"[^a-z]", "", "".join(c for c in t if unicodedata.category(c) != "Mn").lower())


def nombres():
    """nombre limpio → id, de los datos de la app (español, inglés e id)."""
    return json.loads((RAIZ / "tools" / "nombres.json").read_text(encoding="utf-8"))


def lev(a, b):
    f = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        prev, f[0] = f[0], i
        for j in range(1, len(b) + 1):
            t = f[j]
            f[j] = min(f[j] + 1, f[j - 1] + 1, prev + (a[i - 1] != b[j - 1]))
            prev = t
    return f[len(b)]


def por_nombre(t, NOM):
    q = limpio(t)
    if len(q) < 2:
        return None
    if q in NOM:
        return NOM[q]
    mejor, md = None, 9
    for n, i in NOM.items():
        if abs(len(n) - len(q)) <= 2:
            d = lev(n, q)
            if d < md:
                md, mejor = d, i
    return mejor if md <= (2 if len(q) >= 7 else 1 if len(q) >= 5 else 0) else None


def recorte(im, cx, cy, r, tam=64):
    W, H = im.size
    return im.crop((round(cx * W - r), round(cy * H - r), round(cx * W + r), round(cy * H + r))).resize((tam, tam), Image.LANCZOS)


def distinto(a, b):
    pa, pb = list(a.resize((16, 16)).getdata()), list(b.resize((16, 16)).getdata())
    return sum(abs(x - y) for p, q in zip(pa, pb) for x, y in zip(p, q)) / (16 * 16 * 3) > 6


def main(carpeta, verdad=None):
    NOM = nombres()
    SAL.mkdir(parents=True, exist_ok=True)
    ya = {}
    for p in SAL.glob("*.png"):
        ya.setdefault(p.stem.rsplit("-", 1)[0], []).append(p)
    for f in sorted(Path(carpeta).glob("*.jpg")):
        js = f.with_suffix(".json")
        if not js.exists():
            continue
        lineas = json.loads(js.read_text(encoding="utf-8-sig"))
        im = Image.open(f).convert("RGB")
        W, H = im.size
        tapa = (verdad or {}).get(f.stem, {}).get("tapa", [])
        cubre = lambda x, y: any(a - 0.02 < x < a + w + 0.02 and b - 0.03 < y < b + h + 0.03 for a, b, w, h in tapa)
        for l in lineas:
            t = re.sub(r"^[^A-Za-zÁÉÍÓÚÑ]+", "", l["t"])
            if re.search(r"JUGADOR|CARRIL|JUNGLA|SOPORTE", t, re.I) or t != t.upper():
                continue
            cx, cy = l["x"] + l["w"] / 2, l["y"] + l["h"] / 2
            i = por_nombre(t, NOM)
            if not i:
                continue
            if cx < 0.3 and cy > 0.09:
                k = next((k for k, y in enumerate(FA) if abs(y - cy) < 0.02), None)
                pos = None if k is None else (0.1285, FILA(k))
            elif cx > 0.7 and cy > 0.09:
                k = next((k for k, y in enumerate(FR) if abs(y - cy) < 0.02), None)
                pos = None if k is None else (0.9025, FILA(k))
            else:
                pos = None
            if pos and not cubre(*pos) and len(ya.get(i, [])) < 2:
                c = recorte(im, pos[0], pos[1], 0.023 * W)
                # la misma partida repetida (casi idéntica) no aporta: se busca variedad
                if all(distinto(c, Image.open(q).convert("RGB")) for q in ya.get(i, [])):
                    dest = SAL / f"{i}-{len(ya.get(i, []))}.png"
                    c.save(dest)
                    ya.setdefault(i, []).append(dest)
            # arte de la cuadrícula: el nombre va debajo de cada casilla
            if not tapa and 0.3 < cx < 0.7:
                gx = next((x for x in GX if abs(x - cx) < 0.035), None)
                gy = next((y for y in GY if abs(y + 0.079 - cy) < 0.02), None)
                dest = RAIZ / "icons" / "juego" / f"{i}.jpg"
                if gx and gy and not dest.exists():
                    c = recorte(im, gx, gy, 0.0285 * W * 0.92)
                    # las casillas en gris (baneado o no disponible) no sirven
                    px = list(c.crop((8, 8, 56, 56)).getdata())
                    if sum(max(p) - min(p) for p in px) / len(px) >= 25:
                        c.save(dest, quality=88)
    print(sum(len(v) for v in ya.values()), "retratos;", len(ya), "campeones")


if __name__ == "__main__":
    main(sys.argv[1])
