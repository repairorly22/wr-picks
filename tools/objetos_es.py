# Genera data/objetos_es.js: nombre de cada objeto en español latino (window.OBJ_ES).
# Fuente: Data Dragon de Riot (es_MX), cruzando por id con en_US. Los objetos exclusivos de Wild Rift
# no están ahí: van en MANUAL (traducción propia, no oficial). Lo ejecuta tools/actualizar.py.
import json, pathlib, re, urllib.request

RAIZ = pathlib.Path(__file__).resolve().parent.parent
DD = "https://ddragon.leagueoflegends.com"
UA = {"User-Agent": "WRPicks/1.0 (recomendador personal de picks; actualizacion semanal)"}
VIEJAS = ["14.1.1"]  # objetos que ya no están en LoL actual (p. ej. Navori Quickblades)
MANUAL = {
    "Amaranth's Twinguard": "Guardia Gemela de Amaranto",
    "Awakened Soulstealer": "Robaalmas Despertado",
    "Boots of Dynamism": "Botas del Dinamismo",
    "Boots of Mana": "Botas de Maná",
    "Boots of Swiftness": "Botas de Rapidez",
    "Dawnshroud": "Manto del Alba",
    "Harmonic Echo": "Eco Armónico",
    "Infinity Orb": "Orbe del Infinito",
    "Lord Dominik's Regard": "Recuerdos de Lord Dominik",
    "Mantle of the Twelfth Hour": "Manto de la Duodécima Hora",
    "Oceanid's Trident": "Tridente de la Oceánide",
    "Yordle Trap": "Trampa Yordle",
}

def bajar(url):
    return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read().decode("utf-8"))

def nombres_app():
    b = (RAIZ / "data" / "builds.js").read_text(encoding="utf-8")
    builds = json.loads(re.search(r"window.BUILDS = (\{.*\});", b).group(1))
    n = set()
    for v in builds.values():
        n |= {v["botas"]} | set(v["core"]) | set(v["final"])
        for s in v["sit"]: n |= set(s[1]) | set(s[2])
    est = (RAIZ / "data" / "estadisticas.js").read_text(encoding="utf-8")
    n |= set(re.findall(r'\n    "([^"]+)": \{', est[est.find("objetos:"):]))
    n.discard(None)
    return n

def main():
    tabla = {}
    for v in [bajar(DD + "/api/versions.json")[0]] + VIEJAS:
        en = bajar(f"{DD}/cdn/{v}/data/en_US/item.json")["data"]
        es = bajar(f"{DD}/cdn/{v}/data/es_MX/item.json")["data"]
        for k, x in en.items():
            if k in es: tabla.setdefault(x["name"].lower(), es[k]["name"])
    res, faltan = {}, []
    for n in sorted(nombres_app()):
        t = MANUAL.get(n) or tabla.get(n.lower())
        if t: res[n] = t
        else: faltan.append(n)
    (RAIZ / "data" / "objetos_es.js").write_text(
        "// Nombres de objetos en español latino (generado por tools/objetos_es.py; Data Dragon es_MX + traducciones propias\n"
        "// de los objetos exclusivos de Wild Rift). Si falta alguno, la app muestra el nombre en inglés.\n"
        "window.OBJ_ES = " + json.dumps(res, ensure_ascii=False, indent=0) + ";\n", encoding="utf-8", newline="\n")
    print(f"Objetos traducidos: {len(res)}; sin traducción: {faltan}")
    return faltan

if __name__ == "__main__":
    main()
