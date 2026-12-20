"""Lee los datos de la app (archivos .js) como diccionarios de Python."""
import re, json, glob
from pathlib import Path
RAIZ = Path(__file__).resolve().parent.parent

def js2py(src):
    strs = []
    def guarda(m):
        strs.append(m.group(0)); return f'"\x00{len(strs)-1}\x00"'
    src = re.sub(r'"(?:[^"\\\n]|\\.)*"', guarda, src)
    src = re.sub(r'//[^\n]*', '', src)
    src = re.sub(r'([{,\s])([A-Za-z_$][\w$]*)\s*:', r'\1"\2":', src)
    src = re.sub(r',(\s*[}\]])', r'\1', src)
    src = re.sub(r'"\x00(\d+)\x00"', lambda m: strs[int(m.group(1))], src)
    return json.loads(src)

def objeto(ruta, desde):
    s = (RAIZ / ruta).read_text(encoding="utf-8")
    i = s.find("{", s.find(desde) + len(desde)); j = s.rfind("}")
    return js2py(s[i:j + 1])

def cargar():
    H = {}
    for f in sorted(glob.glob(str(RAIZ / "data" / "habilidades*.js"))):
        txt = Path(f).read_text(encoding="utf-8")
        H.update(objeto(f, "window.HAB || {}," if "Object.assign(window.HAB ||" in txt else "Object.assign(window.HAB,"))
    E = objeto("data/estadisticas.js", "window.ESTADISTICAS =")
    M = objeto("data/meta.js", "window.META =")
    return E, H, M

if __name__ == "__main__":
    E, H, M = cargar()
    print(len(E["campeones"]), len(H), list(M.keys()))
