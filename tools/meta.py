# Datos de partidas reales de Wild Rift desde SeeMeta (clasificatorias Diamante+ del servidor chino)
# -> data/meta.js (window.META). Una página por campeón, con pausa entre pedidos (robots.txt lo permite).
# Uso: python tools/meta.py
import html, json, pathlib, re, sys, time, urllib.request

RAIZ = pathlib.Path(__file__).resolve().parent.parent
BASE = "https://seemeta.com/es/wild-rift"
UA = {"User-Agent": "WRPicks/1.0 (recomendador personal de picks; actualizacion semanal)"}
LINEA = {"Línea del Barón": "b", "Jungla": "j", "Línea central": "m", "Línea del Dragón": "a", "Soporte": "s"}
ESPECIAL = {"nunu-willump": "nunu", "nunu-and-willump": "nunu", "monkey-king": "wukong", "master-yi": "masteryi"}


def bajar(url):
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read().decode("utf-8")
        except Exception as e:
            if i == 2: raise
            time.sleep(5)


def texto(h):
    t = re.sub(r"<(script|style).*?</\1>", "", h, flags=re.S)
    t = html.unescape(re.sub(r"<[^>]+>", "|", t))
    t = re.sub(r"\s+", " ", t)
    return re.sub(r"(\| ?)+", "|", t)


def sets_linea(h, nombre, c):
    i = h.find(f"Build de {nombre}<")
    if i < 0: i = h.find(f">Build de {nombre}")
    j = h.find("Las opciones más comunes", i)
    if i < 0 or j < 0: return
    s = re.sub(r"<(script|style).*?</\1>", "", h[i:j], flags=re.S)
    s = re.sub(r'<img[^>]*alt="([^"]*)"[^>]*>', r"|IMG:\1|", s)
    toks = [x.strip() for x in html.unescape(re.sub(r"<[^>]+>", "|", s)).split("|") if x.strip()]
    linea, parte, imgs, wr = None, None, [], None
    for t in toks:
        if t in LINEA: linea = LINEA[t]; continue
        if t in ("Objetos principales", "Runas", "Hechizos de invocador"): parte = {"Objetos principales": "builds", "Runas": "runasS", "Hechizos de invocador": "sumsS"}[t]; imgs, wr = [], None; continue
        if t.startswith("IMG:"):
            if t[4:].strip(): imgs.append(t[4:].strip())
            continue
        m = re.fullmatch(r"([0-9.]+)%", t)
        if m: wr = float(m.group(1)); continue
        m = re.fullmatch(r"([0-9.]+)% de las partidas", t)
        if m and imgs and wr is not None and linea in c["l"] and parte:
            c["l"][linea].setdefault(parte, []).append([imgs, wr, float(m.group(1))])
            imgs, wr = [], None


def mejor_set(sets, base, k=20.0, minimo=8.0):
    # winrate ajustado por cuántas partidas lo respaldan: un set raro con 60% no gana a uno usado con 55%
    ok = [x for x in sets if x[2] >= minimo] or sets
    return max(ok, key=lambda x: (x[1] * x[2] + base * k) / (x[2] + k)) if ok else None


def id_de(slug):
    return ESPECIAL.get(slug, re.sub(r"[^a-z0-9]", "", slug))


def main():
    tier_h = bajar(BASE + "/tier-list")
    slugs = sorted(set(re.findall(r'href="/es/wild-rift/champions/([a-z0-9-]+)"', tier_h)))
    if len(slugs) < 100: raise SystemExit(f"Solo {len(slugs)} campeones en la tier list: la web cambió, no se toca nada")
    t = texto(tier_h)
    parche = (re.search(r"\|Parche\|([0-9.a-z]+)\|", t) or [None, ""])[1]
    fecha = (re.search(r"Estadísticas del \|([^|]+)\|", t) or [None, ""])[1]

    campeones, nombres = {}, {}
    for k, slug in enumerate(slugs):
        h = bajar(f"{BASE}/champions/{slug}")
        tt = texto(h)
        cid = id_de(slug)
        m = re.search(r"\|Campeones\|([^|]+)\|Build y counters de \1\|", tt)
        nombre = m.group(1).strip() if m else slug
        nombres[nombre] = cid
        tm = re.search(r"\|" + re.escape(nombre) + r"\|([^|]+)\|, \|", tt)
        c = {"n": nombre, "t": tm.group(1).strip() if tm else "", "l": {}, "hab": []}
        # líneas: tier, winrate y selección
        for lm in re.finditer(r"(Línea del Barón|Jungla|Línea central|Línea del Dragón|Soporte): tier ([A-Z+]+), winrate ([0-9.]+)%, tasa de selección ([0-9.]+)%", tt):
            c["l"][LINEA[lm.group(1)]] = {"t": lm.group(2), "wr": float(lm.group(3)), "pr": float(lm.group(4)), "dif": [], "fac": []}
        # enfrentamientos (nombre, winrate, esperado)
        i = tt.find(f"|Counters de {nombre}|")
        j = tt.find("|Winrate del campeón contra", i)
        if i >= 0 and j > i:
            linea, lado = None, None
            for parte in re.finditer(r"\|(Línea del Barón|Jungla|Línea central|Línea del Dragón|Soporte|Enfrentamientos más difíciles|Enfrentamientos más fáciles)(?=\|)|\|([^|]+)\|([0-9.]+)%\|esperado ([0-9.]+)%", tt[i:j]):
                if parte.group(1):
                    g = parte.group(1)
                    if g in LINEA: linea = LINEA[g]
                    else: lado = "dif" if "difíciles" in g else "fac"
                elif linea and lado and linea in c["l"]:
                    c["l"][linea][lado].append([parte.group(2).strip(), float(parte.group(3)), float(parte.group(4))])
        # build más común por línea (preguntas frecuentes)
        bm = re.search(r"¿Cuál es la mejor build de [^?]+\?\|(.+?)\|", tt)
        if bm:
            for lm in re.finditer(r"(Línea del Barón|Jungla|Línea central|Línea del Dragón|Soporte): objetos principales (.+?)\. Runas: (.+?)\. Hechizos de invocador: (.+?)\.", bm.group(1)):
                l = LINEA[lm.group(1)]
                if l in c["l"]:
                    c["l"][l]["obj"] = [x.strip() for x in lm.group(2).split(",")]
                    c["l"][l]["runas"] = [x.strip() for x in lm.group(3).split(",")][:2]
                    c["l"][l]["sums"] = [x.strip() for x in lm.group(4).split(",")]
        # builds completas por línea: sets de 3 objetos, de runas y de hechizos, cada uno con su winrate y % de partidas
        sets_linea(h, nombre, c)
        # habilidades con su enfriamiento
        i = tt.find(f"|Habilidades de {nombre}|")
        j = tt.find("|Preguntas frecuentes|", i)
        if i >= 0 and j > i:
            for hm in re.finditer(r"\|([^|]+)\|(Pasiva|Habilidad 1|Habilidad 2|Habilidad 3|Definitiva)\|(?:(Enfriamiento [^|]*?)\|)?([^|]+)", tt[i:j]):
                tecla = {"Pasiva": "P", "Habilidad 1": "1", "Habilidad 2": "2", "Habilidad 3": "3", "Definitiva": "R"}[hm.group(2)]
                cd = re.search(r"Enfriamiento ([0-9./]+) s", hm.group(3) or "")
                c["hab"].append({"k": tecla, "n": hm.group(1).strip(), "cd": cd.group(1) if cd else "", "d": hm.group(4).strip()})
        campeones[cid] = c
        print(f"{k + 1}/{len(slugs)} {cid}: líneas {''.join(c['l'])}, hab {len(c['hab'])}", flush=True)
        time.sleep(1.2)

    # si la web cambió y no se leyó bien, no se toca nada
    con_counters = sum(1 for c in campeones.values() if any(x["dif"] for x in c["l"].values()))
    con_hab = sum(1 for c in campeones.values() if c["hab"])
    if con_counters < len(campeones) * 0.8 or con_hab < len(campeones) * 0.8:
        raise SystemExit(f"Lectura incompleta ({con_counters} con counters, {con_hab} con habilidades de {len(campeones)}): la web cambió, no se toca nada")
    # la build que se muestra: el set completo con mejor winrate ajustado (no el más común de cada casilla por separado)
    for c in campeones.values():
        for l, x in c["l"].items():
            b = mejor_set(x.get("builds", []), x["wr"])
            if b: x["obj"] = b[0]
            r = mejor_set(x.get("runasS", []), x["wr"])
            if r: x["runas"] = r[0]
            sm = mejor_set(x.get("sumsS", []), x["wr"], k=40.0, minimo=15.0)
            if sm: x["sums"] = sm[0]
    # nombres de rivales -> id
    sin = set()
    for c in campeones.values():
        for l in c["l"].values():
            for lado in ("dif", "fac"):
                out = []
                for n, wr, esp in l[lado]:
                    if n in nombres: out.append([nombres[n], wr, esp])
                    else: sin.add(n)
                l[lado] = out
    # tier list por línea, de mejor a peor
    tiers = {l: [] for l in "bjmas"}
    for cid, c in campeones.items():
        for l, x in c["l"].items(): tiers[l].append([cid, x["t"], x["wr"], x["pr"]])
    orden = {"S+": 0, "S": 1, "A": 2, "B": 3, "C": 4, "D": 5}
    for l in tiers: tiers[l].sort(key=lambda r: (orden.get(r[1], 9), -r[2]))
    # nombres de objetos, runas y hechizos como salen en el juego en español latino (tools/nombres-latam.json)
    lat = json.loads((RAIZ / "tools" / "nombres-latam.json").read_text(encoding="utf-8"))
    def latam(x):
        if isinstance(x, str):
            if x.endswith(" (secundaria)") and x[:-13] in lat: return lat[x[:-13]] + " (secundaria)"
            return lat.get(x, x)
        if isinstance(x, list): return [latam(y) for y in x]
        if isinstance(x, dict): return {k: latam(v) for k, v in x.items()}
        return x
    campeones = latam(campeones)
    meta = {"fuente": "SeeMeta · clasificatorias Diamante+ del servidor chino", "url": BASE, "parche": parche, "fecha": fecha, "tiers": tiers, "c": campeones}
    (RAIZ / "data" / "meta.js").write_text(
        "// Generado por tools/meta.py desde SeeMeta (Diamante+, servidor chino). No editar a mano.\n"
        "window.META = " + json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8", newline="\n")
    print(f"Listo: {len(campeones)} campeones, parche {parche}, {fecha}. Rivales sin id: {sorted(sin)}")


if __name__ == "__main__":
    main()
