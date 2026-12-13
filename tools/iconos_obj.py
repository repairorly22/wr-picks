# Descarga los iconos de los objetos de Wild Rift (wildriftfire.com/images/items/<slug>.png) a icons/obj/<slug>.jpg (56x56).
# Solo baja los que faltan. Lo ejecuta tools/actualizar.py; también se puede lanzar a mano.
import io, json, pathlib, re, urllib.request

RAIZ = pathlib.Path(__file__).resolve().parent.parent
UA = {"User-Agent": "WRPicks/1.0 (recomendador personal de picks; actualizacion semanal)"}
DEST = RAIZ / "icons" / "obj"

def slug(n):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", n.lower().replace("'", "").replace(".", ""))).strip("-")

def nombres():
    b = (RAIZ / "data" / "builds.js").read_text(encoding="utf-8")
    builds = json.loads(re.search(r"window.BUILDS = (\{.*\});", b).group(1))
    n = set()
    for v in builds.values():
        n |= {v["botas"]} | set(v["core"]) | set(v["final"])
        for s in v["sit"]: n |= set(s[1]) | set(s[2])
    est = (RAIZ / "data" / "estadisticas.js").read_text(encoding="utf-8")
    n |= set(re.findall(r'\n    "([^"]+)": \{', est[est.find("objetos:"):]))
    n |= set(re.findall(r'botas: "([^"]+)"', est))
    n.discard(None)
    return sorted(x for x in n if x)

def main():
    from PIL import Image
    DEST.mkdir(parents=True, exist_ok=True)
    nuevos, faltan = 0, []
    for n in nombres():
        f = DEST / (slug(n) + ".jpg")
        if f.exists(): continue
        try:
            req = urllib.request.Request("https://www.wildriftfire.com/images/items/" + slug(n) + ".png", headers=UA)
            im = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=30).read())).convert("RGBA")
            fondo = Image.new("RGBA", im.size, (11, 14, 19, 255)); fondo.alpha_composite(im)
            fondo.convert("RGB").resize((56, 56), Image.LANCZOS).save(f, "JPEG", quality=85)
            nuevos += 1
        except Exception as e:
            faltan.append(n)
    print(f"Iconos de objetos nuevos: {nuevos}; sin icono: {faltan}")
    return faltan

if __name__ == "__main__":
    main()
