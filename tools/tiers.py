# Tier list de wildriftfire.com por línea -> data/tiers.js (window.TIERS = { línea: { campeón: nivel } }).
# Además añade a data/estadisticas.js las líneas que la tier list da a un campeón y que aún no tenía
# (nunca quita ninguna). Si cambian las líneas hay que recalcular la matriz (tools/matriz.py).
# Lo ejecuta tools/actualizar.py; también se puede lanzar solo: python tools/tiers.py
import json, pathlib, re, urllib.request

RAIZ = pathlib.Path(__file__).resolve().parent.parent
UA = {"User-Agent": "WRPicks/1.0 (recomendador personal de picks; actualizacion semanal)"}
ROL = {"Solo": "b", "Jungle": "j", "Mid": "m", "Duo": "a", "Support": "s"}
NIVEL = {"splus": "S+", "s": "S", "a": "A", "b": "B", "c": "C", "d": "D"}
ORDEN = "bjmas"

def id_de(slug):
    return re.sub(r"[^a-z]", "", slug.replace("-amp-willump", ""))

def main():
    h = urllib.request.urlopen(urllib.request.Request("https://www.wildriftfire.com/tier-list", headers=UA), timeout=40).read().decode("utf-8")
    h = h[h.find("wf-tier-list__tiers__main"):]
    tiers, tier = {l: {} for l in ORDEN}, None
    for m in re.finditer(r'<div class="tier ([a-z]+)">|href="/guide/([a-z\-]+)" class="ico-holder" data-role="([A-Za-z]+)"', h):
        if m.group(1): tier = NIVEL.get(m.group(1))
        elif tier and m.group(3) in ROL: tiers[ROL[m.group(3)]].setdefault(id_de(m.group(2)), tier)
    n = sum(len(v) for v in tiers.values())
    if n < 100: raise SystemExit(f"Tier list con solo {n} entradas: la web ha cambiado, no se toca nada")
    (RAIZ / "data" / "tiers.js").write_text(
        "// Tier list de wildriftfire.com por línea (generado por tools/tiers.py). Se usa para calibrar el motor\n"
        "// (corrige cuánto sobrevalora o infravalora a cada campeón en general) y para deducir líneas en el draft.\n"
        "window.TIERS = " + json.dumps(tiers, ensure_ascii=False, sort_keys=True) + ";\n", encoding="utf-8", newline="\n")
    # líneas nuevas en estadisticas.js
    ep = RAIZ / "data" / "estadisticas.js"
    est = ep.read_text(encoding="utf-8")
    nuevas = []
    def lineas(m):
        cid, l = m.group(2), m.group(3)
        extra = [x for x in ORDEN if cid in tiers[x] and x not in l]
        if not extra: return m.group(0)
        nuevas.append(f"{cid}+{''.join(extra)}")
        return m.group(1) + "".join(x for x in ORDEN if x in l or x in extra) + '"'
    est = re.sub(r'(\n    ([a-z]+): \{ n: "[^"]*", l: ")([a-z]+)"', lineas, est)
    ep.write_text(est, encoding="utf-8", newline="\n")
    print(f"Tier list: {n} entradas; líneas añadidas: {nuevas}")
    return nuevas

if __name__ == "__main__":
    main()
