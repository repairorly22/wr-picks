"""Documento de campeones: fortalezas, debilidades y counters por línea, sacado de data/fichas.js.
Escribe campeones.html (se publica junto a la web). Uso: python tools/documento.py"""
import json, html
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
t = (RAIZ / "data" / "fichas.js").read_text(encoding="utf-8")
F = json.loads(t[t.index("{"):t.rindex("}") + 1])
C, MOT = F["c"], F["motivos"]
NL = {"b": "Top", "j": "Jungla", "m": "Mid", "a": "ADC", "s": "Soporte"}
e = html.escape


def motivo(m):
    if isinstance(m, str) and m.startswith("r"): return f"en partidas reales le gana ({m[1:]}% a su favor)"
    return MOT[m]


# a quién le hace counter cada uno: está entre los 6 primeros counters de ese rival, en una línea que juegan los dos
GANA = {}
for rid, rc in C.items():
    for l in rc.get("lineas", ""):
        for x in (rc.get("contra", {}).get(l) or [])[:6]:
            cid = x[0]
            if l in C[cid].get("lineas", ""):
                GANA.setdefault(cid, {}).setdefault(l, []).append((rid, x[1], x[2] if len(x) > 2 else []))

partes = []
ids = sorted(C, key=lambda i: C[i]["n"].lower())
indice = " · ".join(f'<a href="#{i}">{e(C[i]["n"])}</a>' for i in ids)
for i in ids:
    c = C[i]
    lin = c.get("lineas", "")
    p = [f'<section id="{i}"><h2><img src="icons/campeones/{i}.jpg" alt="">{e(c["n"])}'
         f'<small>{e(c["rol"])} · {" · ".join(NL[l] for l in lin) or "—"}</small></h2>']
    p.append('<div class="fd"><div><h3>💪 Fortalezas</h3><ul>' + "".join(f"<li>{e(x)}</li>" for x in c.get("fu", [])) + "</ul></div>")
    p.append('<div><h3>⚠️ Debilidades</h3><ul>' + "".join(f"<li>{e(x)}</li>" for x in c.get("de", [])) + "</ul></div></div>")
    for l in lin:
        con = [x for x in (c.get("contra", {}).get(l) or [])[:5]]
        gan = sorted(GANA.get(i, {}).get(l, []), key=lambda t: -t[1])[:8]
        if not con and not gan: continue
        p.append(f'<h3 class="ln">{NL[l]}</h3><div class="cc">')
        p.append('<div><h4>Le hacen counter</h4><ul>' + ("".join(
            f'<li><b>{e(C[x[0]]["n"])}</b>: {e("; ".join(motivo(m) for m in x[2]))}</li>' for x in con) or "<li>—</li>") + "</ul></div>")
        p.append('<div><h4>Le hace counter a</h4><ul>' + ("".join(
            f'<li><b>{e(C[r]["n"])}</b>: {e("; ".join(motivo(m) for m in mot[:2]))}</li>' if mot else f'<li><b>{e(C[r]["n"])}</b></li>'
            for r, sc, mot in gan) or "<li>—</li>") + "</ul></div></div>")
    p.append("</section>")
    partes.append("".join(p))

doc = f"""<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Campeones: fortalezas, debilidades y counters · WR Picks</title>
<style>
body{{margin:0;background:#0f1420;color:#e6ebf5;font:15px/1.45 system-ui,sans-serif}}
main{{max-width:900px;margin:0 auto;padding:12px}}
h1{{font-size:20px;margin:8px 0}} .nota{{color:#9aa6bd;font-size:13px}}
.idx{{font-size:13px;line-height:1.9;color:#9aa6bd}} .idx a{{color:#9fd0ff;text-decoration:none}}
section{{background:#171e2e;border:1px solid #26314a;border-radius:12px;padding:10px 12px;margin:12px 0}}
h2{{display:flex;align-items:center;gap:8px;font-size:18px;margin:0 0 6px}} h2 img{{width:36px;height:36px;border-radius:50%}}
h2 small{{font-weight:400;font-size:12.5px;color:#9aa6bd}}
h3{{font-size:14px;margin:6px 0 2px}} h4{{font-size:13px;margin:4px 0 2px;color:#9aa6bd}}
h3.ln{{border-top:1px solid #26314a;padding-top:6px;color:#ffd27a}}
ul{{margin:2px 0 4px;padding-left:18px}} li{{margin:2px 0;font-size:13.5px}}
.fd,.cc{{display:grid;grid-template-columns:1fr 1fr;gap:10px}}
.cc>div:first-child h4{{color:#ffb3b3}} .cc>div:last-child h4{{color:#9fe6b8}}
@media (max-width:600px){{.fd,.cc{{grid-template-columns:1fr;gap:0}}}}
</style></head><body><main>
<h1>Campeones de Wild Rift: fortalezas, debilidades y counters</h1>
<p class="nota">Fortalezas y debilidades sacadas de lo que hace cada habilidad (pasiva, Q, W, E y R).
Counters por línea, solo entre campeones que de verdad se juegan en esa línea: mezclan las mecánicas de los kits
(Muro de viento, escudos de hechizos, cegueras, cortes de saltos…), las medidas 1-10 de cada ficha y las partidas reales de SeeMeta.
“Le hace counter a” = aparece entre los 6 primeros counters de ese rival. Es un cálculo, no una verdad absoluta: la habilidad de cada jugador pesa más.</p>
<p class="idx">{indice}</p>
{"".join(partes)}
</main></body></html>
"""
(RAIZ / "campeones.html").write_text(doc, encoding="utf-8")
print("OK -> campeones.html", len(doc) // 1024, "KB,", len(ids), "campeones")
