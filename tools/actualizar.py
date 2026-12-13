# Actualiza los datos que cambian con cada parche desde las guías de wildriftfire.com:
#   - data/builds.js: botas, objetos clave, build final, objetos situacionales, sinergias y parche.
#   - data/runas.js: runas, hechizos y counters por línea.
#   - data/estadisticas.js: botas y 3 objetos que simula el motor (solo si los objetos tienen estadísticas).
# Lo ejecuta cada semana .github/workflows/actualizar.yml (y se puede lanzar a mano: python tools/actualizar.py).
# Las estadísticas base y las habilidades salen de la wiki, que no admite descargas automáticas:
# los campeones nuevos o cambiados se apuntan en "pendientes" para revisarlos a mano.
import collections, datetime, html, json, pathlib, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

RAIZ = pathlib.Path(__file__).resolve().parent.parent
UA = {"User-Agent": "WRPicks/1.0 (recomendador personal de picks; actualizacion semanal)"}
LANE = {"solo": "b", "jungle": "j", "mid": "m", "dragon": "a", "duo": "a", "support": "s"}
NOMBRE_LINEA = {"b": "Barón", "j": "Jungla", "m": "Mid", "a": "ADC", "s": "Support"}
BOTAS = {"Plated Steelcaps", "Mercury's Treads", "Boots of Mana", "Ionian Boots of Lucidity", "Gluttonous Greaves",
         "Berserker's Greaves", "Boots of Dynamism", "Boots of Swiftness"}

def id_de(slug):
    return re.sub(r"[^a-z]", "", slug.replace("-amp-willump", ""))

def nombres(trozo):
    return [html.unescape(x).strip() for x in re.findall(r'<div class="name">([^<]+)</div>', trozo)]

def seccion(h, clase):
    i = h.find('<div class="section ' + clase + '">')
    if i < 0: return ""
    j = h.find('<div class="section ', i + 10)
    return h[i:j if j > 0 else i + 4000]

def bajar(url):
    for intento in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read().decode("utf-8", "replace")
        except Exception:
            time.sleep(3)
    return None

def guia(slug):
    h = bajar("https://www.wildriftfire.com/guide/" + slug)
    if not h: return id_de(slug), None
    m = re.search(r"\(Patch ([0-9][0-9a-z.]*)\)", h)
    d = {"parche": m.group(1) if m else None,
         "botas": (nombres(seccion(h, "boots")) or [None])[0], "core": nombres(seccion(h, "core"))[:3],
         "final": nombres(seccion(h, "final"))[:6], "sit": [], "sin": [], "cnt": [],
         "hech": nombres(seccion(h, "spells")), "runas": nombres(seccion(h, "runes"))}
    i = h.find("Situational Items"); j = h.find("Situational Runes", i)
    bloque = h[i:j] if i > 0 else ""
    for parte in bloque.split('class="section situation"')[1:]:
        m = re.search(r'name="situation">([^<]+)</span>', parte)
        if not m: continue
        base, _, nuevos = parte.partition("fa-chevron-right")
        viejos = nombres(base)
        # la última sección no tiene cierre claro: se queda con tantos objetos nuevos como sustituye
        d["sit"].append([html.unescape(m.group(1)).strip(), viejos, nombres(nuevos)[:max(1, len(viejos))]])
    for clase, clave in (("counters-mod synergies", "sin"), ("counters-mod counters", "cnt")):
        i = h.find(clase)
        if i < 0: continue
        fin = h.find("</div>\n\t\t\t\t\t</div>", i)
        trozo = h[i:fin if fin > 0 else i + 6000]
        for lane, cs in re.findall(r'lanes/white-([a-z]+)\.png[\s\S]*?href="/guide/([a-z\-]+)"', trozo):
            d[clave].append([id_de(cs), LANE.get(lane, lane)])
    return id_de(slug), d

def bloque_llaves(t, clave):
    """Posiciones [inicio, fin) del contenido entre las llaves de 'clave: {' (al primer nivel de window.RUNAS)."""
    i = t.index(clave + ": {") + len(clave) + 3
    prof, j = 1, i
    while prof:
        c = t[j]
        if c == "{": prof += 1
        elif c == "}": prof -= 1
        j += 1
    return i, j - 1

def js(v):
    return json.dumps(v, ensure_ascii=False).replace('", "', '", "')

def main():
    hoy = datetime.date.today().isoformat()
    portada = bajar("https://www.wildriftfire.com/")
    if not portada: sys.exit("No se pudo abrir wildriftfire.com")
    slugs = sorted(set(re.findall(r'/guide/([a-z\-]+)"', portada)))
    if len(slugs) < 100: sys.exit(f"Solo {len(slugs)} guías: la web ha cambiado, no se toca nada")
    with ThreadPoolExecutor(4) as ex:
        res = dict(ex.map(guia, slugs))
    datos = {k: v for k, v in sorted(res.items()) if v and (v["core"] or v["runas"])}
    fallos = sorted(k for k in res if k not in datos)
    if len(datos) < 100: sys.exit(f"Solo {len(datos)} guías leídas: no se toca nada")

    est_p = RAIZ / "data" / "estadisticas.js"
    est = est_p.read_text(encoding="utf-8")
    lineas_de = dict(re.findall(r'\n    ([a-z]+): \{ n: "[^"]*", l: "([a-z]+)"', est))
    campeones = set(re.findall(r"\n    ([a-z]+): \{ n: ", est))
    objetos = set(re.findall(r'\n    "([^"]+)": \{', est[est.find("objetos:"):]))
    antes = {}
    bp = RAIZ / "data" / "builds.js"
    if bp.exists():
        m = re.search(r"window.PARCHE = (\{.*?\});", bp.read_text(encoding="utf-8"))
        if m: antes = json.loads(m.group(1))

    # 1) builds.js
    parches = collections.Counter(v["parche"] for v in datos.values() if v["parche"])
    parche = parches.most_common(1)[0][0] if parches else "?"
    builds = {k: {c: v[c] for c in ("botas", "core", "final", "sit", "sin")} for k, v in datos.items()}
    nuevos_camp = sorted(k for k in datos if k not in campeones)
    sin_stats = sorted({o for v in datos.values() for o in [v["botas"]] + v["core"] if o and o not in objetos})
    info = {"parche": parche, "fecha": hoy if parche != antes.get("parche") or not antes.get("fecha") else antes["fecha"],
            "guias": len(datos),
            "pendientes": {"campeones": nuevos_camp, "objetos": sin_stats},
            "statsParche": antes.get("statsParche", "7.3g")}
    bp.write_text(
        "// Builds de wildriftfire.com (generado por tools/actualizar.py). botas, core = 3 objetos clave, final = build completa,\n"
        "// sit = [situación, objetos que se cambian, objetos recomendados], sin = sinergias [campeón, línea].\n"
        "// PARCHE: parche de las guías, fecha en que se detectó y lo que falta por añadir a mano.\n"
        "window.PARCHE = " + json.dumps(info, ensure_ascii=False) + ";\n"
        "window.BUILDS = " + json.dumps(builds, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8", newline="\n")

    # 2) runas.js: runas/hechizos por campeón y counters por línea
    rp = RAIZ / "data" / "runas.js"
    ru = rp.read_text(encoding="utf-8")
    i, j = bloque_llaves(ru, "campeones")
    viejas = dict(re.findall(r"\n    ([a-z]+): (\{ h: .*? \}),?(?=\n)", ru[i:j]))
    filas = []
    for cid in sorted(campeones):
        v = datos.get(cid)
        if v and len(v["runas"]) >= 3 and v["hech"]:
            h = ["Ignite" if x == "Smite" else x for x in v["hech"]]  # en jungla el motor vuelve a poner Smite
            filas.append(f"    {cid}: {{ h: {js(h)}, r: {js(v['runas'])} }},")
        elif cid in viejas:
            filas.append(f"    {cid}: {viejas[cid]},")
    ru = ru[:i] + "\n" + "\n".join(filas) + "\n  " + ru[j:]
    cnt = {l: collections.defaultdict(list) for l in NOMBRE_LINEA}
    for cid, v in datos.items():
        if cid not in campeones: continue
        for otro, l in v["cnt"]:
            if l in cnt and l in lineas_de.get(cid, "") and l in lineas_de.get(otro, "") and otro not in cnt[l][cid]: cnt[l][cid].append(otro)
    i, j = bloque_llaves(ru, "counters")
    partes = []
    for l, nom in NOMBRE_LINEA.items():
        items = [f"{k}: {js(v)}" for k, v in sorted(cnt[l].items())]
        lineas, act = [], ""
        for it in items:
            if len(act) + len(it) > 110: lineas.append(act.rstrip()); act = ""
            act += it + ", "
        if act: lineas.append(act.rstrip())
        partes.append(f"    {l}: {{ // {nom}\n" + "".join("      " + x + "\n" for x in lineas) + "    },")
    ru = ru[:i] + "\n" + "\n".join(partes) + "\n  " + ru[j:]
    ru = re.sub(r'fuente: "wildriftfire\.com \([^)]*\)', f'fuente: "wildriftfire.com ({parche})', ru)
    rp.write_text(ru, encoding="utf-8", newline="\n")

    # 3) estadisticas.js: botas y 3 objetos que simula el motor
    cambios = 0
    def objs(m):
        nonlocal cambios
        v = datos.get(m.group(2))
        if not v: return m.group(0)
        nuevos = list(dict.fromkeys(o for o in v["core"] + v["final"] if o in objetos and o not in BOTAS))[:3]
        if len(nuevos) < 3: return m.group(0)
        botas = v["botas"] if v["botas"] in objetos else m.group(3)
        txt = m.group(1) + f'botas: "{botas}", objs: {js(nuevos)}'
        if txt != m.group(0): cambios += 1
        return txt
    est = re.sub(r'(?m)^(    ([a-z]+): \{ n: [^\n]*?)botas: "([^"]+)", objs: \[[^\]]*\]', objs, est)
    est_p.write_text(est, encoding="utf-8", newline="\n")
    print(f"Parche {parche}: {len(datos)} guías, fallos {fallos}")
    print(f"Objetos del motor cambiados: {cambios}")
    print(f"Pendientes: campeones nuevos {nuevos_camp}; objetos sin estadísticas {sin_stats}")
    # 4) tier list por línea (calibración) y líneas nuevas de cada campeón
    try:
        import tiers
        tiers.main()
    except SystemExit as e:
        print(e)
    except Exception as e:
        print("No se pudo leer la tier list:", e)
    # 5) nombres de objetos en español latino (si Data Dragon falla, se queda la tabla anterior)
    try:
        import objetos_es
        objetos_es.main()
    except Exception as e:
        print("No se pudieron actualizar los nombres en español:", e)
    # 6) iconos de objetos nuevos (necesita Pillow)
    try:
        import iconos_obj
        iconos_obj.main()
    except Exception as e:
        print("No se pudieron bajar los iconos de objetos:", e)

if __name__ == "__main__":
    main()
