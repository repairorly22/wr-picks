# Descarga las guías de wildriftfire y genera data/builds.js:
# botas, 3 objetos clave, build final, objetos situacionales y sinergias de cada campeón.
# Uso: python tools/builds.py
import html, json, pathlib, re, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

RAIZ = pathlib.Path(__file__).resolve().parent.parent
LANE = {"solo": "b", "jungle": "j", "mid": "m", "dragon": "a", "duo": "a", "support": "s"}

def id_de(slug):
    return re.sub(r"[^a-z]", "", slug.replace("-amp-willump", ""))

def nombres(trozo):
    return [html.unescape(x).strip() for x in re.findall(r'<div class="name">([^<]+)</div>', trozo)]

def seccion(h, clase):
    i = h.find('<div class="section ' + clase + '">')
    if i < 0: return ""
    j = h.find('<div class="section ', i + 10)
    return h[i:j if j > 0 else i + 4000]

def guia(slug):
    req = urllib.request.Request("https://www.wildriftfire.com/guide/" + slug, headers={"User-Agent": "Mozilla/5.0"})
    for intento in range(3):
        try:
            h = urllib.request.urlopen(req, timeout=40).read().decode("utf-8", "replace")
            break
        except Exception:
            time.sleep(2)
    else:
        return slug, None
    d = {"botas": (nombres(seccion(h, "boots")) or [None])[0], "core": nombres(seccion(h, "core"))[:3],
         "final": nombres(seccion(h, "final"))[:6], "sit": [], "sin": []}
    i = h.find("Situational Items"); j = h.find("Situational Runes", i)
    bloque = h[i:j] if i > 0 else ""
    for parte in bloque.split('class="section situation"')[1:]:
        m = re.search(r'name="situation">([^<]+)</span>', parte)
        if not m: continue
        base, _, nuevos = parte.partition("fa-chevron-right")
        viejos = nombres(base)
        # la última sección no tiene cierre claro: se queda con tantos objetos nuevos como sustituye
        d["sit"].append([html.unescape(m.group(1)).strip(), viejos, nombres(nuevos)[:max(1, len(viejos))]])
    i = h.find("counters-mod synergies")
    if i > 0:
        trozo = h[i:h.find("</div>\n\t\t\t\t\t</div>", i) if h.find("</div>\n\t\t\t\t\t</div>", i) > 0 else i + 6000]
        for lane, cs in re.findall(r'lanes/white-([a-z]+)\.png[\s\S]*?href="/guide/([a-z\-]+)"', trozo):
            d["sin"].append([id_de(cs), LANE.get(lane, lane)])
    return id_de(slug), d

def main():
    portada = urllib.request.urlopen(urllib.request.Request("https://www.wildriftfire.com/", headers={"User-Agent": "Mozilla/5.0"}), timeout=40).read().decode("utf-8", "replace")
    slugs = sorted(set(re.findall(r'/guide/([a-z\-]+)"', portada)))
    with ThreadPoolExecutor(6) as ex:
        res = dict(ex.map(guia, slugs))
    fallos = [k for k, v in res.items() if not v]
    datos = {k: v for k, v in sorted(res.items()) if v}
    txt = ("// Builds de wildriftfire.com (generado por tools/builds.py). botas, core = 3 objetos clave, final = build completa,\n"
           "// sit = [situación, objetos que se cambian, objetos recomendados], sin = sinergias [campeón, línea].\n"
           "window.BUILDS = " + json.dumps(datos, ensure_ascii=False, separators=(",", ":")) + ";\n")
    (RAIZ / "data" / "builds.js").write_text(txt, encoding="utf-8")
    sits = sorted({s[0] for v in datos.values() for s in v["sit"]})
    print(len(datos), "guías; fallos:", fallos)
    print("situaciones:", sits)
    print("ejemplo:", json.dumps(datos.get("amumu"), ensure_ascii=False))

main()
