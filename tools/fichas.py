"""Fichas de campeón: 43 medidas del 1 al 10 (10 = el mejor de Wild Rift en eso) + reparto de daño.

Cómo se calcula cada medida:
- Medidas objetivas (alcance, aguante, control, daño, movilidad, curas, escudos, tiempos): salen de los
  datos de la app (estadísticas base de la wiki, modelos de habilidades y el armado real de cada campeón)
  y se pasan a 1-10 por posición entre los 144 campeones (percentil), salvo el alcance, que es lineal.
- Medidas de criterio (área, ayuda a aliados, mejoras, objetivos, dificultad, anticuración): tablas a mano
  en tools/fichas_criterio.py.
- Fichas revisadas a mano (Rammus) pisan el cálculo con los valores aprobados.
Salida: data/fichas.js (window.FICHAS).
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import datos
from fichas_criterio import DESPLAZAMIENTOS, RANGO_TARDIO, ESCALADO_EXTRA, AREA, ALIADOS, MEJORAS, OBJETIVOS, DIFICULTAD, ANTICURA_INNATA, UNA_HAB, IMPACTO_EXTRA, REVISADAS, COUNTERS

E, H, META = datos.cargar()
from correcciones_wiki import C as CORR_WIKI
from mecanicas import MEC, FUERTES, DEBILES


def _corregir():
    """Aplica lo que confirma la wiki de Wild Rift y falta en los datos del duelo (ver correcciones_wiki.py)."""
    for i, slots in CORR_WIKI.items():
        h = H.setdefault(i, {})
        for k, c in slots.items():
            if "nueva" in c and not isinstance(h.get(k), dict): h[k] = dict(c["nueva"])
            a = h.setdefault(k, {}) if isinstance(h.get(k), dict) else h.setdefault(k, {})
            if a is None: a = h[k] = {}
            if "cd" in c: a["cd"] = c["cd"]
            if "escudo" in c and not a.get("escudo"): a["escudo"] = c["escudo"]
            if "cc" in c: a["ccx"] = [{"t": t, "dur": d, "cond": cnd} for t, d, cnd in c["cc"]]
            if "dash" in c and not a.get("dash"): a["dashx"] = c["dash"]
            if "inm" in c: a["inmx"] = c["inm"]
            if "cc_tipo" in c and isinstance(a.get("marcasHab"), dict):
                a["marcasHab"].setdefault("cc", {}).setdefault("t", c["cc_tipo"])


_corregir()
C = E["campeones"]
_OW = json.loads((datos.RAIZ / "tools" / "objetos_wr.json").read_text(encoding="utf-8"))
O = {k: v["stats"] for k, v in _OW["objetos"].items()}
O.update({k: v for k, v in E["objetos"].items() if k not in O})
IDS = sorted(C)


def buildDe(i):
    """Build más jugada de su línea principal (SeeMeta, Diamante+ del servidor chino: no hay datos públicos de LAN ni
    de Europa). Si no hay datos, la recomendada de la wiki. Devuelve (objetos en inglés, fuente)."""
    m = (META["c"].get(i) or {}).get("l") or {}
    lan = BUILDS_LAN.get(i) or {}
    if lan:  # primero la de LAN que cargaste tú (línea principal, o cualquiera)
        lin = max(m, key=lambda l: m[l].get("pr", 0)) if m else None
        b = lan.get(lin) or lan.get("*") or next(iter(lan.values()))
        en = [_OW["es"].get(x) or (x if x in O else None) for x in b.get("obj", []) if not x.startswith("Botas")]
        en = [x for x in en if x]  # un nombre que no conozca se salta (no tumba toda la build)
        if len(en) >= 2: return en, f"LAN (cargada a mano, {b.get('fecha', '')})"
    if m:
        lin = max(m, key=lambda l: m[l].get("pr", 0))
        bs = m[lin].get("builds") or []
        if bs:
            b = max(bs, key=lambda x: x[2])[0]
            en = [_OW["es"].get(x) for x in b]
            if all(en): return en, f"SeeMeta {lin}: build más jugada ({max(bs, key=lambda x: x[2])[2]}%)"
        if m[lin].get("obj"):
            en = [_OW["es"].get(x) for x in m[lin]["obj"]]
            if all(en): return en, f"SeeMeta {lin}: objetos principales"
    return C[i].get("objs", []), "wiki: recomendada"


_bl = (datos.RAIZ / "data" / "builds-lan.js")
BUILDS_LAN = datos.objeto(str(_bl), "window.BUILDS_LAN =") if _bl.exists() else {}
BUILD = {i: buildDe(i) for i in IDS}

MEDIDAS = [  # id, nombre, grupo, descripción corta (qué es 10)
    ("pct", "Daño porcentual", "dano", "10 = casi todo su daño es por % de vida"),
    ("total", "Daño total", "dano", "daño en una pelea de ~6 s"),
    ("rafaga", "Ráfaga / combo", "dano", "matar de golpe en ~2 s"),
    ("dps", "Daño sostenido", "dano", "daño por segundo en pelea larga"),
    ("poke", "Poke", "dano", "daño desde lejos sin entrar"),
    ("area", "Daño en área", "dano", "pega a varios a la vez"),
    ("tanques", "Daño a tanques", "dano", "rompe objetivos con mucha vida y armadura"),
    ("devuelto", "Daño devuelto", "dano", "daña al que le pega"),
    ("basicos", "Depende de básicos", "dano", "10 = todo por autoataques"),
    ("escalado", "Escalado", "dano", "cuánto crece con nivel y objetos"),
    ("aguante", "Aguante general", "aguante", "vida y resistencias con su armado"),
    ("afis", "Aguante vs físico", "aguante", ""),
    ("amag", "Aguante vs mágico", "aguante", ""),
    ("cura", "Curación propia", "aguante", ""),
    ("escudo", "Escudos propios", "aguante", ""),
    ("duro", "Control duro", "control", "aturdir, levantar, burla, miedo, raíz"),
    ("blando", "Control blando", "control", "ralentizar, silenciar, cegar"),
    ("acierto", "Facilidad para acertar", "control", "10 = control asegurado"),
    ("abas", "Alcance de básicos", "mov", "lineal: 150 = 1, 700 = 10"),
    ("ahab", "Alcance de habilidades", "mov", ""),
    ("persec", "Persecución", "mov", "pegarse al rival"),
    ("movil", "Movilidad", "mov", "saltos y desplazamientos"),
    ("escape", "Escape", "mov", "salir de una pelea mala"),
    ("inicia", "Iniciar peleas", "mov", ""),
    ("deseng", "Desenganche", "mov", "alejar o frenar al que entra"),
    ("aliados", "Cura y escudo a aliados", "equipo", ""),
    ("mejoras", "Mejoras a aliados", "equipo", ""),
    ("objetivos", "Torres y objetivos", "equipo", "dragón, barón, empujar"),
    ("temprana", "Fuerza temprana", "tiempo", "niveles 1-5"),
    ("medio", "Fuerza a medio juego", "tiempo", ""),
    ("tardia", "Fuerza tardía", "tiempo", ""),
    ("oro", "Dependencia de oro", "tiempo", ""),
    ("dificultad", "Dificultad", "tiempo", ""),
    ("anticura", "Anticuración", "extra", "aplica heridas graves"),
    ("unahab", "Depende de una habilidad", "extra", "sin ella pierde casi todo"),
    ("impacto", "Impacto / carry", "extra", "capacidad de ganar la partida solo"),
    ("vcontrol", "Vulnerable al control", "debil", "más alto = peor"),
    ("vpoke", "Vulnerable al poke", "debil", "más alto = peor"),
    ("vdive", "Vulnerable a que le salten", "debil", "más alto = peor"),
]
GRUPOS = {"dano": "Daño", "aguante": "Aguante", "control": "Control", "mov": "Alcance y movimiento",
          "equipo": "Equipo", "tiempo": "Tiempos", "extra": "Clave", "debil": "Debilidades"}

HARD = {"stun": 1, "knock": 1, "charm": 1, "fear": 1, "sleep": 1, "taunt": 1, "suppress": 1.2, "supp": 1.2, "polymorph": 1, "pull": 0.8, "root": 0.7, "ground": 0.4}
SOFT = {"silence": 0.6, "blind": 0.5}


def val(x, r, L):
    if isinstance(x, dict) and "lv" in x:
        a, b = x["lv"]; return a + (b - a) * (L - 1) / 14
    if isinstance(x, list):
        if not x: return 0
        if isinstance(x[0], (int, float)): return x[max(0, min(len(x) - 1, r - 1))]
    return x if isinstance(x, (int, float)) else 0


def rangos(h, L):
    r = {"Q": 0, "W": 0, "E": 0, "R": 0}
    maxB = 5 if h.get("rangos5") else 4
    for n in range(1, L + 1):
        if not h.get("rangos5") and n in (5, 9, 13): r["R"] += 1; continue
        if n <= 3: r[h["inicio"][n - 1]] += 1; continue
        cap = math.ceil(n / 2); ok = False
        for k in h["max"]:
            if r[k] < maxB and r[k] < cap: r[k] += 1; ok = True; break
        if not ok:
            for k in "QWE":
                if r[k] < maxB: r[k] += 1; break
    return r


def estado(i, L, nObj):
    c = C[i]; s = c["s"]; h = H[i]
    objs = ([c["botas"]] if nObj and c.get("botas") else []) + BUILD[i][0][:nObj]
    it = {}
    for o in objs:
        for k, v in O.get(o, {}).items(): it[k] = it.get(k, 0) + v
    hp0, ad0, ar0, mr0 = s[0] + s[1] * (L - 1), s[4] + s[5] * (L - 1), s[6] + s[7] * (L - 1), s[8] + s[9] * (L - 1)
    st = dict(L=L, hp=hp0 + it.get("hp", 0), bhp=it.get("hp", 0), ad=ad0 + it.get("ad", 0), bad=it.get("ad", 0),
              ap=it.get("ap", 0), armor=ar0 + it.get("armor", 0), barm=it.get("armor", 0), mr=mr0 + it.get("mr", 0),
              bmr=it.get("mr", 0), crit=min(1, it.get("crit", 0) / 100), ls=it.get("lifesteal", 0) / 100,
              armpen=it.get("armpen", 0) / 100, leth=it.get("armpenflat", 0), mpen=it.get("mpen", 0) / 100,
              mpenf=it.get("mpenflat", 0), ms=s[14] + it.get("msflat", 0), asb=it.get("as", 0) / 100,
              objs=set(objs), adb0=ad0, melee=c["melee"])
    P = h.get("P") or {}
    if P.get("adPct"): st["ad"] *= 1 + val(P["adPct"], 1, L)
    st["as"] = min(2.5, s[10] + s[11] * (s[12] / 100 * (L - 1) + st["asb"]))
    st["r"] = rangos(h, L)
    return st


DUMMY = {"blando": dict(hp=2200, armor=75, mr=55), "tanque": dict(hp=4200, armor=210, mr=130)}


def comp(c, st, r, T, acc):
    L = st["L"]
    v = val(c.get("b", 0), r, L) + val(c.get("lv", 0), r, L) if not isinstance(c.get("lv"), list) else val(c.get("b", 0), r, L) + (c["lv"][0] + (c["lv"][1] - c["lv"][0]) * (L - 1) / 14)
    v += val(c.get("ad", 0), r, L) * st["ad"] + val(c.get("bad", 0), r, L) * st["bad"] + val(c.get("ap", 0), r, L) * st["ap"]
    v += val(c.get("mhp", 0), r, L) * st["hp"] + val(c.get("bhp", 0), r, L) * st["bhp"]
    v += val(c.get("arm", 0), r, L) * st["armor"] + val(c.get("barm", 0), r, L) * st["barm"] + val(c.get("bmr", 0), r, L) * st["bmr"]
    pv = val(c.get("thp", 0), r, L) * T["hp"] + val(c.get("tcur", 0), r, L) * T["hp"] * 0.65 + val(c.get("tmiss", 0), r, L) * T["hp"] * 0.35
    pv += val(c.get("apThp", 0), r, L) * st["ap"] / 100 * T["hp"] + val(c.get("tbhp", 0), r, L) * T["hp"] * 0.4
    v += pv
    t = c.get("t", "f")
    if t == "f": m = 100 / (100 + max(0, T["armor"] * (1 - st["armpen"]) - st["leth"]))
    elif t == "m": m = 100 / (100 + max(0, T["mr"] * (1 - st["mpen"]) - st["mpenf"]))
    else: m = 1
    d = max(0, v) * m
    acc[t] = acc.get(t, 0) + d
    acc["pct"] = acc.get("pct", 0) + pv * m
    return d


def danoHab(a, st, r, T, acc, ventana=None):
    """Daño de una habilidad. ventana (s): solo lo que alcanza a pegar en ese tiempo (canales y auras)."""
    if not r or not isinstance(a, dict): return 0
    L = st["L"]
    n = val((a.get("ticks") or {}).get("n", 1), r, L) or 1
    if ventana and a.get("ticks"):
        cada = val((a.get("ticks") or {}).get("cada", 0), r, L) or 0
        if cada: n = min(n, max(1, ventana / cada))
    rep = val(a.get("veces", 1), r, L) or 1
    esc = a.get("escala")
    mult = n * (sum(esc) / len(esc) * rep if esc else rep) if rep else n
    tot = sum(comp(c, st, r, T, acc) for c in a.get("d", [])) * mult
    if a.get("segundo"): tot += sum(comp(c, st, r, T, acc) for c in a["segundo"].get("d", []))
    if a.get("pared"): tot += a["pared"].get("p", 0.3) * sum(comp(c, st, r, T, acc) for c in a["pared"].get("d", []))
    if a.get("aa"): tot += sum(comp(c, st, r, T, acc) for c in a["aa"].get("d", []))
    for b in (a.get("buff"), a.get("buff2")):  # auras que dañan mientras dura el efecto (R de Swain)
        if isinstance(b, dict) and isinstance(b.get("aura"), dict):
            veces = min(val(b.get("dur", 1), r, L), ventana or 1e9) / max(0.25, b["aura"].get("cada", 1))
            tot += veces * sum(comp(c, st, r, T, acc) for c in b["aura"].get("d", []))
    return tot


def basico(st, T, acc):
    mf = 100 / (100 + max(0, T["armor"] * (1 - st["armpen"]) - st["leth"]))
    mm = 100 / (100 + max(0, T["mr"] * (1 - st["mpen"]) - st["mpenf"]))
    d = st["ad"] * (1 + st["crit"] * 0.75) * mf
    acc["f"] = acc.get("f", 0) + d
    # objetos que dañan al golpear (mismos valores que src/motor.js)
    o, L, x = st["objs"], st["L"], {}
    if "Blade of the Ruined King" in o: x["f"] = x.get("f", 0) + max(15, (0.09 if st["melee"] else 0.06) * T["hp"] * 0.7) * mf
    if "Wit's End" in o: x["m"] = x.get("m", 0) + (15 + 65 * (L - 1) / 14) * mm
    if "Nashor's Tooth" in o: x["m"] = x.get("m", 0) + (15 + 0.2 * st["ap"]) * mm
    if "Guinsoo's Rageblade" in o: x["m"] = x.get("m", 0) + 30 * mm
    if "Kraken Slayer" in o: x["v"] = x.get("v", 0) + (60 + 0.45 * st["bad"]) / 3
    if "Statikk Shiv" in o: x["m"] = x.get("m", 0) + 100 / 4 * mm
    for t, v in x.items(): acc[t] = acc.get(t, 0) + v; d += v
    return d


# Veneno de Singed (Q): es un rastro detrás de él, no un aura; el rival lo pisa ~1/3 del tiempo al perseguirlo
RASTRO = {("singed", "Q"): 0.35}
MIGHT = [32, 40, 48, 56, 68, 80, 92, 104, 122, 140, 158, 176, 196, 216, 236]


def analizar(i, L, nObj, T):
    """Devuelve daño por tipo en una ventana de 6 s, ráfaga (2 s), dps, poke y desglose."""
    h, st = H[i], estado(i, L, nObj)
    acc, accB = {}, {}
    hab, cds, poke = {}, {}, 0
    raf2, dps1 = {}, {}
    for k in "QWER":
        a = h.get(k)
        if not a: continue
        r = st["r"][k]
        if not r: continue
        sub = {}
        cd = max(1, val(a.get("cd", 10), r, L))
        d = danoHab(a, st, r, T, sub, ventana=6)  # en una pelea de 6 s
        d2s = danoHab(a, st, r, T, {}, ventana=2)  # lo que llega de golpe
        dcd = danoHab(a, st, r, T, {}, ventana=cd)  # por uso, para el daño sostenido
        if (i, k) in RASTRO:  # daño que deja en el suelo: el rival solo lo pisa una parte del tiempo
            f_ = RASTRO[(i, k)]; d *= f_; d2s *= f_; dcd *= f_; sub = {t: v * f_ for t, v in sub.items()}
        if a.get("sombraMult") and isinstance(h.get("W"), dict) and st["r"].get("W"):  # golpea también desde su sombra
            m_ = 1 + (a["sombraMult"] - 1) * 0.6
            d *= m_; d2s *= m_; dcd *= m_; sub = {t: v * m_ for t, v in sub.items()}
        hab[k] = (d, sub)
        raf2[k] = (d2s, {t: v * d2s / max(1e-9, d) for t, v in sub.items()} if d else {})
        dps1[k] = dcd / cd
        cds[k] = cd
        if d and (a.get("rango", 0) >= 650) and not a.get("dash") and k != "R":
            poke += d / cd * min(1, (a["rango"] - 550) / 450)
    # básicos y efectos al golpear
    oh = 0
    P = h.get("P") or {}
    ohs = []
    for src in [P] + [h[k].get("buff", {}) for k in "QWER" if h.get(k) and st["r"][k]] + [h[k].get("pasiva", {}) for k in "QWER" if h.get(k) and st["r"][k]]:
        for c in src.get("onhit", []) if isinstance(src, dict) else []: ohs.append((c, 1))
    for key in ("cadaN", "golpes3", "pasivaN", "autos"):
        for src in [P] + [h[k] for k in "QWER" if h.get(k)]:
            x = src.get(key) if isinstance(src, dict) else None
            if isinstance(x, dict) and x.get("d"):
                for c in x["d"]: ohs.append((c, 1 / max(1, x.get("n", 3))))
    aa1 = basico(st, T, accB)
    for c, f in ohs: aa1 += f * comp(c, st, 4, T, accB)
    ls = st["ls"] * aa1 * st["as"]
    dpsB = aa1 * st["as"]
    # pasivas con enfriamiento
    pas = 0
    if isinstance(P.get("cdAuto"), dict):
        x = P["cdAuto"]; cd = max(2, val(x.get("cd", 8), 1, L))
        sub = {}; pas = sum(comp(c, st, 4, T, sub) for c in x.get("d", [])) / cd
        for t, v in sub.items(): accB[t] = accB.get(t, 0) + v / cd
    if isinstance(P.get("veneno"), dict):
        sub = {}; pas += sum(comp(c, st, 4, T, sub) for c in P["veneno"].get("d", [])) / 3
        for t, v in sub.items(): accB[t] = accB.get(t, 0) + v / 3
    # pasivas que el modelo de habilidades marca como simuladas aparte (esp), con los mismos valores que src/motor.js
    esp, mf = h.get("esp"), 100 / (100 + max(0, T["armor"] * (1 - st["armpen"]) - st["leth"]))
    if esp == "fiora":  # vitales: daño verdadero por % de vida máxima cada ~3.5 s
        v = (0.035 + 0.0005 * st["bad"]) * T["hp"] / 3.5
        pas += v; accB["v"] = accB.get("v", 0) + v; acc["pct"] = acc.get("pct", 0) + v * 6
    if esp == "darius":  # Hemorragia a 5 acumulaciones + Poder noxiano (daño de ataque extra) la mitad del tiempo
        v = 5 * (3.6 + (9.2 - 3.6) * (L - 1) / 14 + 0.08 * st["bad"]) * mf + 0.5 * MIGHT[L - 1] * st["as"] * mf
        pas += v; accB["f"] = accB.get("f", 0) + v
    dpsH = sum(dps1.values())
    rafaga = sum(d for d, _ in raf2.values()) + 2 * aa1
    # marca que devuelve parte del daño (R de Zed): AD extra más un % de lo que le pegó
    for k in "QWER":
        b2 = (h.get(k) or {}).get("buff2") if st["r"].get(k) else None
        if isinstance(b2, dict) and b2.get("eco"):
            r_ = st["r"][k]; ext = val(b2.get("ecoAd", 0), r_, L) * st["ad"] * mf + val(b2["eco"], r_, L) * rafaga
            rafaga += ext; raf2[k] = (raf2.get(k, (0, {}))[0] + ext, {"f": ext})
    ventana = 0
    for k, (d, sub) in hab.items():
        veces = 1 + (1 if cds[k] <= 6 else 0)
        ventana += d * veces
        for t, v in sub.items(): acc[t] = acc.get(t, 0) + v * veces
    tAA = 6 * 0.6
    ventana += (dpsB + pas) * tAA
    for t, v in accB.items(): acc[t] = acc.get(t, 0) + v * st["as"] * tAA
    return dict(st=st, total=ventana, rafaga=rafaga, dps=dpsH + dpsB + pas, dpsB=dpsB, poke=poke, acc=acc,
                ls=ls, hab=hab, cds=cds, raf2=raf2, aa1=aa1)


def aguante(i, L, nObj):
    h, st = H[i], estado(i, L, nObj)
    armB = mrB = esc = cura = dr = 0
    inm = 0
    for k in "QWER":
        a = h.get(k)
        if not a or not st["r"][k]: continue
        r = st["r"][k]
        cd = max(1, val(a.get("cd", 10), r, L))
        for b in (a.get("buff"), a.get("buff2")):
            if isinstance(b, dict):
                up = min(1, val(b.get("dur", 0), r, L) / cd) if b.get("dur") else 0.3
                armB += val(b.get("armor", 0), r, L) * max(up, 0.5)
                mrB += val(b.get("mr", 0), r, L) * max(up, 0.5)
                dr = max(dr, val(b.get("dr", 0), r, L) * min(1, up * 1.5))
                if b.get("inmune"): inm += val(b.get("dur", 1), r, L) / cd * 6
                cura += val(b.get("regenFlat", 0), r, L) * val(b.get("dur", 0), r, L) + val(b.get("regenMhp", 0), r, L) * st["hp"] * val(b.get("dur", 0), r, L)
        e = a.get("escudo")
        if isinstance(e, dict):
            esc += val(e.get("b", 0), r, L) + val(e.get("ap", 0), r, L) * st["ap"] + val(e.get("mhp", 0), r, L) * st["hp"] + val(e.get("bhp", 0), r, L) * st["bhp"] + val(e.get("ad", 0), r, L) * st["ad"] + val(e.get("lv", 0), r, L)
        cu = a.get("cura")
        if isinstance(cu, dict):
            cura += val(cu.get("b", 0), r, L) + val(cu.get("ap", 0), r, L) * st["ap"] + val(cu.get("mhp", 0), r, L) * st["hp"] + val(cu.get("bhp", 0), r, L) * st["bhp"] + val(cu.get("thp", 0), r, L) * 2500 + val(cu.get("miss", 0), r, L) * st["hp"] * 3 + val(cu.get("lv", 0), r, L)
            if cu.get("dmgPct"): cura += 0  # se suma abajo con el daño
    P = h.get("P") or {}
    for k in ("escudo", "escudoInicio"):
        e = P.get(k)
        if isinstance(e, dict): esc += val(e.get("b", 0), 1, L) + val(e.get("mhp", 0), 1, L) * st["hp"] + val(e.get("lv", 0), 1, L)
    if isinstance(P.get("cdAuto"), dict) and isinstance(P["cdAuto"].get("escudo"), dict):
        e = P["cdAuto"]["escudo"]; esc += val(e.get("mhp", 0), 1, L) * st["hp"]
    if isinstance(P.get("trasHabEscudo"), dict):
        e = P["trasHabEscudo"]["escudo"]
        esc += (val(e.get("lv", 0), 1, L) + val(e.get("ap", 0), 1, L) * st["ap"] + val(e.get("bhp", 0), 1, L) * st["bhp"]) * 1.5
    if P.get("regenMhp"): cura += val(P["regenMhp"], 1, L) * st["hp"] * 6
    if isinstance(P.get("porVidaPerdida"), dict): cura += 0.2 * st["hp"] * 0.5
    return st, armB, mrB, esc, cura, dr, inm


def ccDe(i, L):
    h, st = H[i], estado(i, L, 3)
    duro = blando = acHard = acTot = dDash = dRango = 0
    for k in "QWER":
        a = h.get(k)
        if not a or not st["r"][k]: continue
        r = st["r"][k]
        cd = max(1, val(a.get("cd", 10), r, L))
        rep = 1 + (0.5 if cd <= 6 else 0)
        lista = [a.get("cc"), a.get("cc2")] + [(a.get(x) or {}).get("cc") for x in ("segundo", "pared", "aa")]
        lista += [((a.get("buff") or {}).get("antiDash") or {}).get("cc")]
        lista += [x for x in a.get("ccx", [])]
        cada = (a.get("ccCada") or {})
        if isinstance(cada.get("cc"), dict): lista.append(dict(cada["cc"], cada=cada.get("n", 3)))
        for cc in lista:
            if not isinstance(cc, dict): continue
            t = cc.get("t"); dur = val(cc.get("dur", 0.5), r, L) or 0.5
            p = (a.get("pared") or {}).get("p", 1) if cc is (a.get("pared") or {}).get("cc") else 1
            if cc.get("cond"): p *= 0.5
            if cc.get("cada"): p *= min(1, 3 / (cc["cada"] * max(1, cd)) * 2)
            if t in HARD:
                w = HARD[t] * dur * rep * p * (0.5 if k == "R" else 1) ** 0  # la R cuenta igual
                duro += w
                seguro = 0.6 if a.get("dash") else (0.45 if a.get("ss") else 1)
                acHard += w * seguro; acTot += w
                if a.get("dash"): dDash += w
                else: dRango += w * min(1, (a.get("rango") or 300) / 700) * (1.3 if t in ("knock", "fear", "charm", "stun") else 1)
            elif t == "slow":
                blando += val(cc.get("v", 0.3), r, L) * dur * rep * 2
                acTot += 0.3 * val(cc.get("v", 0.3), r, L) * dur
                acHard += 0.3 * val(cc.get("v", 0.3), r, L) * dur * (0.5 if a.get("ss") else 1)
                dRango += 0.3 * val(cc.get("v", 0.3), r, L) * dur
            elif t in SOFT:
                blando += SOFT[t] * dur * rep * 2
    # pasivas con control: cada N habilidades, cada N golpes o un golpe cada tanto
    P = h.get("P") or {}
    for key, cada in (("marcasHab", None), ("golpes3", None), ("onhitCd", None)):
        b = P.get(key)
        if not isinstance(b, dict) or not isinstance(b.get("cc"), dict): continue
        t = b["cc"].get("t", "stun"); dur = val(b["cc"].get("dur", 0.5), 1, L) or 0.5
        n = b.get("n", 3) if key != "onhitCd" else 1
        frec = 0.8 if key == "onhitCd" else min(1, 3 / n)
        for x in P.get("ccx", []):
            pass
        if t in HARD:
            w = HARD[t] * dur * frec; duro += w; acHard += w * 0.8; acTot += w; dRango += w * 0.5
    for x in P.get("ccx", []):
        if x["t"] in HARD:
            w = HARD[x["t"]] * x["dur"] * (0.5 if x.get("cond") else 1) * 0.6; duro += w; acHard += w * 0.6; acTot += w
    ac = acHard / acTot if acTot else None
    return duro, blando, ac, dDash, dRango


def movil(i):
    h, st = H[i], estado(i, 13, 3)
    dash = n = msB = inm = 0
    for k in "QWER":
        a = h.get(k)
        if not a: continue
        r = max(1, st["r"][k])
        cd = max(1, val(a.get("cd", 10), r, 13))
        if not a.get("dash") and (a.get("segundo") or {}).get("dash"):
            dash += val(a["segundo"]["dash"], r, 13) * min(1.5, 10 / cd) ** 0.5; n += 1
        if a.get("dash"):
            v = val(a.get("veces", 1), r, 13) or 1
            f = 1.4 if a.get("reset") else 1
            dash += val(a["dash"], r, 13) * v * f * min(1.5, 10 / cd) ** 0.5
            n += v
        for b in (a.get("buff"), a.get("buff2")):
            if isinstance(b, dict):
                msB += val(b.get("ms", 0), r, 13) * min(1, val(b.get("dur", 1), r, 13) / 4)
                if b.get("inmune"): inm += 1
                if b.get("inmuneCC"): inm += 0.6
        if a.get("limpia"): inm += 0.5
        if a.get("dashx"):
            dist, cnd = a["dashx"]
            dist = min(dist, 700)  # un salto global (a un aliado) no sirve más para escapar que uno largo
            dash += dist * (0.5 if cnd else 1) * min(1.5, 10 / cd) ** 0.5; n += 1
        if a.get("inmx"):
            d, cnd = a["inmx"]
            inm += min(1.2, d / 1.5) * (0.5 if cnd else 1) * min(1, 20 / cd) ** 0.5  # una vez por pelea vale menos
    for k, dist, veces in DESPLAZAMIENTOS.get(i, []):
        a = h.get(k) or {}
        cd = max(1, val(a.get("cd", 4), 4, 13)) if k != "P" else 4
        dash += dist * veces * min(1.5, 10 / cd) ** 0.5; n += veces
    P = h.get("P") or {}
    if P.get("dashx"): dash += P["dashx"][0] * (0.5 if P["dashx"][1] else 1); n += 1
    if P.get("noMorir") or any((h.get(k) or {}).get("buff", {}).get("noMorir") for k in "QWER" if isinstance((h.get(k) or {}).get("buff"), dict)): inm += 0.7
    if P.get("msPct"): msB += val(P["msPct"], 1, 13)
    return dash, n, msB, inm


def pctl(vals, invert=False, ceros_a_1=True):
    ks = list(vals)
    xs = sorted(vals[k] for k in ks)
    out = {}
    nz = [x for x in xs if x > 0] if ceros_a_1 else xs
    for k in ks:
        v = vals[k]
        if ceros_a_1 and v <= 0: out[k] = 1.0; continue
        menor = sum(1 for x in nz if x < v); igual = sum(1 for x in nz if x == v)
        p = (menor + (igual - 1) / 2) / max(1, len(nz) - 1)
        out[k] = 1 + 9 * p if not ceros_a_1 else 1.5 + 8.5 * p
    if invert: out = {k: 11 - v for k, v in out.items()}
    return out


def lineal(v, a, b):
    return max(1, min(10, 1 + 9 * (v - a) / (b - a)))


LINEAS = "bjmas"


def lineasDe(i):
    """Líneas donde se juega de verdad: las que tienen al menos 0,5% de partidas en SeeMeta.
    La wiki lista líneas posibles que casi nadie juega (Amumu o Warwick en top): solo se usa si no hay datos reales."""
    s = {l for l, d in ((META["c"].get(i) or {}).get("l") or {}).items() if d.get("pr", 0) >= 0.5}
    return s or set(C[i].get("l") or "")


DEBUG, DEBUG_Y = False, set()
EX = {}  # por campeón: ráfaga a nivel 5 por tipo (sin mitigar), vida y resistencias a nivel 5, habilidad clave y su enfriamiento
FASES = (("temprana", "al inicio"), ("medio", "en el medio juego"), ("tardia", "al final"))


def habClave(i):
    """La habilidad de la que depende para entrar o salir (desplazamiento o control duro) y su enfriamiento a rango 1."""
    h, mejor = H[i], None
    for k in "QWE":
        a = h.get(k)
        if not isinstance(a, dict): continue
        mov = a.get("dash") or a.get("blink") or a.get("salto")
        cc = any(isinstance(c, dict) and HARD.get(c.get("t"), 0) >= 0.7 for c in (a.get("cc"), a.get("cc2")))
        if not (mov or cc): continue
        cd = val(a.get("cd", 0), 1, 5) or 0
        if cd and (not mejor or cd > mejor[1]): mejor = (k, cd)
    if not mejor: return None
    nm = {"Q": "1", "W": "2", "E": "3"}[mejor[0]]
    hb = next((x for x in (META["c"].get(i) or {}).get("hab") or [] if str(x.get("k")) == nm), None)
    return (mejor[0], mejor[1], hb["n"] if hb else mejor[0])
# Counters generales conocidos (dato del usuario, jugador de top): le ganan la línea a la mayoría.
# Sus medidas los infravaloran (la rabia de Gnar, la R y la parada de Fiora, el aturdimiento de 3 marcas de Kennen).
GENERALES = {"b": {"fiora", "gnar", "kennen", "malphite"}, "m": {"galio", "malphite"}}


def counters(x, V, out, INM, lin=None):
    """Candidatos que le hacen counter a x. Cada factor vale 0-1 y trae su motivo en texto.
    Lógica (la de Rammus): llegarle sin que él te llegue, pegarle donde no aguanta, no darle lo que castiga,
    frenar o esquivar su control, y tener con qué matarlo sin quedar vendido tras el combo.
    Y las mecánicas de cada kit (tools/mecanicas.py): bloqueos de proyectiles, escudos de hechizos, cortes de
    deslizamientos, bloqueo de básicos, inmunidad al control, invulnerabilidad, resistencias del kit."""
    X, rx = V[x], out[x]["rep"]
    mx = MEC[x]
    t3 = lambda v: v / 3
    n = lambda v: max(0, min(1, (v - 1) / 9))
    w = lambda v: n(v) ** 1.5  # cuánto pesa una debilidad: poco si es baja, mucho si es alta
    # Solo el sistema propio (fichas + mecánicas de los kits + counters generales): sin estadísticas de partidas.
    res = []
    for y in V:
        if y == x or (lin and lin not in LIN_DE[y]): continue
        Y, ry = V[y], out[y]["rep"]
        my = MEC[y]
        f = []
        mag, fis, ver = ry[1] / 100, ry[0] / 100, ry[2] / 100
        # 1) alcance: le pega desde lejos y él es de corto alcance (y no queda atrapado: escape o desenganche)
        ventaja = (Y["abas"] - X["abas"]) / 9
        # si x bloquea proyectiles y la distancia de y vive de proyectiles, esa ventaja casi desaparece
        ventaja *= 1 - 0.75 * t3(mx["bp"]) * t3(my["pr"])
        if ventaja > 0: f.append((1.2, ventaja * n(max(Y["escape"], Y["deseng"])) * 1.3, "le pega desde lejos y no deja que se acerque"))
        # 2) daño donde no aguanta, o que ignora resistencias
        hueco = (X["afis"] - X["amag"]) / 9
        if hueco > 0: f.append((1.3, hueco * mag * 1.6, "su daño es mágico, justo donde menos aguanta"))
        if hueco < 0: f.append((1.3, -hueco * fis * 1.6, "su daño es físico, justo donde menos aguanta"))
        tanque = w(X["aguante"]) * (1 - 0.7 * n(max(X["dps"], X["total"])))  # tanque de verdad: mucho aguante y poco daño
        f.append((1.3, tanque * n(Y["tanques"]) * min(1, 0.6 + Y["pct"] / 15 + ver), "rompe tanques: daño por % de vida o verdadero"))
        # 3) no darle lo que castiga
        f.append((1.0, w(X["devuelto"]) * (1 - n(Y["basicos"])), "no usa básicos: no recibe el daño devuelto"))
        # 4) si x vive de sus básicos: tanque contra físico, daño devuelto o control seguro
        f.append((1.1, w(X["basicos"]) * (n(Y["devuelto"]) * 0.5 + n(Y["afis"]) * 0.3 + n(Y["duro"]) * n(Y["acierto"]) * 0.5) * (1 if fis >= 0 else 1), "castiga al que pega con básicos: aguanta lo físico y lo controla"))
        # 5) su control: inmunidad o escape
        f.append((1.0, w(X["duro"]) * max(n(Y["escape"]), INM[y] / 10), "esquiva o anula su control"))
        # 6) lo frena, lo desgasta o lo mata de golpe según su debilidad
        f.append((1.0, w(X["vcontrol"]) * n(Y["duro"] * 0.7 + Y["blando"] * 0.3) * (0.6 + 0.4 * n(Y["acierto"])), "lo frena con control cuando intenta entrar"))
        f.append((0.8, w(X["vpoke"]) * n(Y["poke"]), "lo desgasta con poke antes de la pelea"))
        f.append((0.9, w(X["vdive"]) * n((Y["inicia"] + Y["movil"]) / 2) * n(Y["rafaga"]), "le salta encima y lo mata de golpe"))
        f.append((0.8, w(X["inicia"]) * n(max(Y["deseng"], Y["escape"])), "frena o esquiva su entrada"))
        f.append((0.9, w(X["rafaga"]) * (1 - n(X["dps"])) * n(Y["aguante"] * 0.5 + Y["cura"] * 0.25 + Y["escudo"] * 0.25), "aguanta su combo y gana la pelea larga"))
        f.append((0.8, w(X["cura"]) * n(Y["anticura"]), "le corta la curación"))
        # mecánicas de los kits
        if my["bp"] and mx["pr"]:  # el poke móvil todavía puede ganarle temprano: cuenta un poco menos
            f.append((1.4, t3(my["bp"]) * t3(mx["pr"]) * (1 - 0.35 * n(X["movil"])), "bloquea los proyectiles de los que vive"))
        if my["eh"]:
            f.append((1.1, t3(my["eh"]) * max(t3(mx["uc"]), n(X["unahab"]) * 0.8 if X["unahab"] >= 7 else 0, w(X["duro"]) * 0.7), "bloquea su habilidad clave o su control"))
        # cuerpo a cuerpo contra cuerpo a cuerpo: quién gana el intercambio largo
        if X["abas"] <= 3 and Y["abas"] <= 3:
            duelo = lambda Z: Z["dps"] * 0.45 + Z["rafaga"] * 0.2 + Z["aguante"] * 0.25 + Z["cura"] * 0.1
            dif = duelo(Y) - duelo(X)
            if dif > 0 and not (Y["basicos"] <= 2 and Y["area"] >= 7): f.append((1.15, min(1, dif / 2.5), "le gana el intercambio cuerpo a cuerpo"))
        if Y["temprana"] > X["temprana"]: f.append((0.8, min(1, (Y["temprana"] - X["temprana"]) / 4), "es más fuerte en la línea temprana"))
        if my["bb"]: f.append((1.25, t3(my["bb"]) * w(X["basicos"]), "anula sus básicos (ceguera, esquiva o menos velocidad de ataque)"))
        if my["ad"] and mx["dd"]: f.append((1.2, t3(my["ad"]) * t3(mx["dd"]), "le corta los deslizamientos de los que depende"))
        if my["it"]: f.append((0.9, t3(my["it"]) * max(w(X["rafaga"]), n(X["unahab"])) * 0.9, "se vuelve intocable y le hace fallar el combo"))
        if my["ac"] and X["duro"] >= 5: f.append((0.9, t3(my["ac"]) * w(X["duro"]), "ignora su control"))
        if my["rm"]: f.append((1.1, t3(my["rm"]) * n(1 + 9 * rx[1] / 100), "su kit aguanta su daño mágico"))
        if my["rf"]: f.append((1.0, t3(my["rf"]) * n(1 + 9 * rx[0] / 100) * (0.6 + 0.4 * w(X["basicos"])), "su kit aguanta su daño físico"))
        if my["nm"]: f.append((0.6, t3(my["nm"]) * w(X["rafaga"]), "no muere aunque le acierte todo el combo"))
        if my["iv"]: f.append((0.5, t3(my["iv"]) * (1 - n(X["escape"])) * (1 - n(X["area"])), "lo embosca invisible"))
        # ---- ejes de precisión (números del kit, no puntuaciones) ----
        ex, ey = EX.get(x), EX.get(y)
        if ex and ey and lin in ("b", "m", "a", "s", "j"):
            # a) amenaza de muerte a nivel 5: cuánto de su vida real le quita su combo (con su armadura y resistencia mágica)
            dmg = ey["bf"] / (1 + ex["arm"] / 100) + ey["bm"] / (1 + ex["mr"] / 100) + ey["bv"]
            pct = dmg / max(1, ex["hp"] + ex["esc"] + 0.3 * ex["cura"])
            pct *= 0.45 + 0.55 * n(Y["rafaga"])  # solo cuenta lo que llega de golpe (no venenos en el suelo ni acúmulos)
            if pct >= 0.5:
                f.append((1.25, min(1, (pct - 0.45) / 0.4), f"a nivel 5 su combo le quita cerca del {min(99, round(pct * 100 / 5) * 5)}% de la vida"))
            # b) ventana de castigo: cuando gasta su habilidad clave queda vendido esos segundos
            hc = ex.get("clave")
            if hc and hc[1] >= 9 and (X["unahab"] >= 6 or X["abas"] <= 3):
                golpe = n(max(Y["rafaga"], Y["poke"], Y["dps"] * 0.8))
                f.append((0.8, min(1, (hc[1] - 7) / 10) * golpe * (0.55 + 0.45 * n(Y["abas"])), f"cada vez que gasta su {hc[2]} (≈{round(hc[1])} s de enfriamiento) queda vendido y lo castiga"))
        # c) le gana justo en su mejor momento (le roba su ventana de poder)
        pk, txt = max(FASES, key=lambda fz: X[fz[0]])
        dif = Y[pk] - X[pk]
        if X[pk] >= 6 and dif >= 1.5: f.append((0.95, min(1, dif / 4), f"le gana justo cuando él es más fuerte ({txt})"))
        # d) prioridad de oleada: limpia más rápido y no lo deja rotar ni ayudar a su jungla
        if lin in ("b", "m") and Y["area"] >= 7 and X["area"] <= 4:
            f.append((0.7, (Y["area"] - X["area"]) / 7, "limpia la oleada más rápido: le quita la prioridad y no lo deja rotar"))
        if lin and y in GENERALES.get(lin, ()):
            f.append((1.3, 1.0, "counter general de la línea: le gana a la mayoría"))
        # tener con qué matarlo sin quedar vendido: contra un rival con aguante cuenta más el daño sostenido que el combo
        ofensa = Y["dps"] * 0.5 + Y["total"] * 0.3 + Y["rafaga"] * 0.2 if X["aguante"] >= 5 else max(Y["dps"], Y["rafaga"], Y["total"])
        mata = n(ofensa - X["aguante"] * 0.35 + 3)
        vive = 1 - n(max(X["rafaga"], X["dps"]) - Y["aguante"] * 0.4 - Y["escape"] * 0.4 + 3) * 0.6
        f.sort(key=lambda t: -t[0] * t[1])
        base = sum(p * v for p, v, _ in f[:5])
        # contra uno de cuerpo a cuerpo, otro de cuerpo a cuerpo tiene que llegarle y aguantarle: cuenta menos
        if X["abas"] <= 2 and Y["abas"] <= 2: base *= 0.88
        sc = base * (0.45 + 0.55 * mata) * (0.5 + 0.5 * vive) * (0.85 + 0.15 * Y["impacto"] / 10)
        # y sufre las mecánicas de x: si x le bloquea los proyectiles, le corta los saltos o le anula los básicos, y deja de ser counter
        sc *= (1 - 0.55 * t3(mx["bp"]) * t3(my["pr"])) * (1 - 0.4 * t3(mx["ad"]) * t3(my["dd"])) * (1 - 0.45 * t3(mx["bb"]) * w(Y["basicos"]))
        if mx["eh"] and my["uc"]: sc *= 1 - 0.35 * t3(mx["eh"]) * t3(my["uc"])
        if lin and y in GENERALES.get(lin, ()): sc *= 1.2
        if DEBUG and y in DEBUG_Y: print(f"   {x}<-{y} base={base:.2f} mata={mata:.2f} vive={vive:.2f} sc={sc:.2f}", [(m[:28], round(p * v, 2)) for p, v, m in f[:6]])
        por = [m for p, v, m in f if p * v >= 0.2][:3]
        if por: res.append((y, sc, por))
    res.sort(key=lambda t: -t[1])
    return res


def main():
    R = {}
    tard = {i: analizar(i, 13, 3, DUMMY["blando"]) for i in IDS}
    tanq = {i: analizar(i, 13, 3, DUMMY["tanque"]) for i in IDS}
    early = {i: analizar(i, 5, 0, DUMMY["blando"]) for i in IDS}
    mid = {i: analizar(i, 9, 1, DUMMY["blando"]) for i in IDS}
    late = {i: analizar(i, 15, 3, DUMMY["blando"]) for i in IDS}
    ag = {i: aguante(i, 13, 3) for i in IDS}
    ag5 = {i: aguante(i, 5, 0) for i in IDS}
    ag9 = {i: aguante(i, 9, 1) for i in IDS}
    cc = {i: ccDe(i, 13) for i in IDS}
    mv = {i: movil(i) for i in IDS}
    for i in IDS:
        e5 = early[i]; bf = bm = bv = 0
        for k, (d, sub) in e5["raf2"].items():
            tot = sum(sub.get(t, 0) for t in "fmv") or 1
            bf += d * sub.get("f", 0) / tot; bm += d * sub.get("m", 0) / tot; bv += d * sub.get("v", 0) / tot
        bf += 2 * e5["aa1"]
        st5, armB, mrB, esc, cura, dr, _ = ag5[i]
        T = DUMMY["blando"]
        EX[i] = {"bf": bf * (1 + T["armor"] / 100), "bm": bm * (1 + T["mr"] / 100), "bv": bv,
                 "hp": st5["hp"] / (1 - min(0.5, dr)), "arm": st5["armor"] + armB, "mr": st5["mr"] + mrB, "esc": esc, "cura": cura,
                 "clave": habClave(i)}

    def ehp(a, tipo):
        st, armB, mrB, esc, cura, dr, inm = a
        res = (st["armor"] + armB) if tipo == "f" else (st["mr"] + mrB)
        return (st["hp"] + esc + cura * 0.5) * (1 + res / 100) / (1 - min(0.6, dr))

    raw = {m[0]: {} for m in MEDIDAS}
    reparto = {}
    for i in IDS:
        a = tard[i]; acc = a["acc"]
        tot = sum(acc.get(t, 0) for t in "fmv") or 1
        reparto[i] = [round(100 * acc.get(t, 0) / tot) for t in "fmv"]
        raw["pct"][i] = acc.get("pct", 0) / tot
        raw["total"][i] = a["total"]
        raw["rafaga"][i] = a["rafaga"]
        raw["dps"][i] = a["dps"]
        raw["poke"][i] = a["poke"]
        raw["tanques"][i] = tanq[i]["dps"]
        raw["basicos"][i] = a["dpsB"] / max(1, a["dps"])
        pw = lambda x, g: math.sqrt(max(1, x["total"]) * (ehp(g, "f") + ehp(g, "m")) / 2)
        raw["temprana"][i] = pw(early[i], ag5[i])
        raw["medio"][i] = pw(mid[i], ag9[i])
        raw["tardia"][i] = pw(late[i], ag[i])
        raw["escalado"][i] = (late[i]["total"] / max(1, early[i]["total"])) ** 0.7 * (ehp(ag[i], "f") / ehp(ag5[i], "f")) ** 0.3
        raw["afis"][i] = ehp(ag[i], "f")
        raw["amag"][i] = ehp(ag[i], "m")
        raw["aguante"][i] = (raw["afis"][i] + raw["amag"][i]) / 2
        st, armB, mrB, esc, cura, dr, inm = ag[i]
        dmgCura = 0
        for k, (d, _) in a["hab"].items():
            cu = (H[i].get(k) or {}).get("cura")
            if isinstance(cu, dict) and cu.get("dmgPct"): dmgCura += d * val(cu["dmgPct"], 4, 13)
        P = H[i].get("P") or {}
        if isinstance(P.get("cdAuto"), dict) and isinstance(P["cdAuto"].get("cura"), dict): dmgCura += a["dps"] * 2
        if P.get("onhitCura"): dmgCura += a["dpsB"] * 6 * 0.1
        vamp = 0
        if isinstance(P.get("porVidaPerdida"), dict): vamp = 0.2
        enc = "Enchanter" in C[i]["rol"] or ALIADOS.get(i, 1) >= 5
        raw["cura"][i] = (cura * (0.4 if enc else 1) + dmgCura + a["ls"] * 6 + vamp * a["dps"] * 6) / st["hp"]
        raw["escudo"][i] = esc / st["hp"]
        duro, blando, ac, dDash, dRango = cc[i]
        raw["duro"][i] = duro; raw["blando"][i] = blando
        raw["acierto"][i] = ac if ac is not None else 0
        rngs = []
        for k in "QWER":
            a2 = H[i].get(k) or {}
            rg = a2.get("rango", 0) or 0
            if not (a2.get("d") or a2.get("cc")) or (k == "R" and rg > 2000): continue
            rngs.append(min(1500, rg) * (0.7 if a2.get("dash") else 1))
        rngs.sort(reverse=True)
        raw["ahab"][i] = (0.6 * rngs[0] + 0.4 * (rngs[1] if len(rngs) > 1 else 0)) if rngs else 0
        dash, n, msB, inmv = mv[i]
        rng = C[i]["s"][13]
        raw["movil"][i] = dash + 200 * msB
        raw["persec"][i] = (C[i]["s"][14] - 320) * 2 + dash * 0.5 + 600 * msB + 25 * blando + rng * 0.15
        raw["escape"][i] = dash + 400 * msB + 260 * inmv + rng * 0.4 + 30 * dRango
        raw["inicia"][i] = 90 * dDash + 30 * duro + 0.25 * dash + raw["aguante"][i] / 40
        raw["deseng"][i] = 100 * dRango + 12 * blando + rng * 0.2
        raw["inmunidad"] = raw.get("inmunidad", {}); raw["inmunidad"][i] = inmv
    S = {}
    for k in ("total", "rafaga", "dps", "poke", "tanques", "escalado", "aguante", "afis", "amag", "cura", "escudo",
              "duro", "blando", "ahab", "persec", "movil", "escape", "inicia", "deseng", "temprana", "medio", "tardia"):
        S[k] = pctl(raw[k], ceros_a_1=k in ("poke", "cura", "escudo", "duro", "blando", "movil"))
    S["pct"] = {i: (1 if raw["pct"][i] < 0.01 else lineal(raw["pct"][i], 0, 0.45)) for i in IDS}
    S["basicos"] = {i: lineal(raw["basicos"][i], 0.05, 0.85) for i in IDS}
    def acierto(i):
        if not raw["acierto"][i]: return 1
        peso = min(1, (raw["duro"][i] + 0.3 * raw["blando"][i]) / 2.5)
        return 5 + (lineal(raw["acierto"][i], 0.4, 1) - 5) * peso
    S["acierto"] = {i: acierto(i) for i in IDS}
    S["abas"] = {i: lineal(RANGO_TARDIO.get(i, C[i]["s"][13]), 150, 700) for i in IDS}
    tablas = {"area": AREA, "aliados": ALIADOS, "mejoras": MEJORAS, "dificultad": DIFICULTAD}
    defecto = {"area": 4, "aliados": 1, "mejoras": 1, "dificultad": 5}
    for k, t in tablas.items(): S[k] = {i: t.get(i, defecto[k]) for i in IDS}
    S["devuelto"] = {i: (10 if i == "rammus" else 3 if "Thornmail" in BUILD[i][0] else 1) for i in IDS}
    obj = pctl({i: tard[i]["dpsB"] for i in IDS})
    S["objetivos"] = {i: OBJETIVOS.get(i, round(1 + (obj[i] - 1) * 0.75)) for i in IDS}
    oroClase = lambda r: 9 if "Marksman" in r else 7 if any(x in r for x in ("Assassin", "Burst", "Battlemage", "Artillery")) else 6 if "Skirmisher" in r else 3 if any(x in r for x in ("Enchanter", "Catcher")) else 4 if any(x in r for x in ("Vanguard", "Warden")) else 5
    S["escalado"] = {i: min(10, S["escalado"][i] + ESCALADO_EXTRA.get(i, 0)) for i in IDS}
    d5, d9, d15 = (pctl({i: x[i]["total"] for i in IDS}) for x in (early, mid, late))
    e5, e9, e15 = (pctl({i: (ehp(x[i], "f") + ehp(x[i], "m")) / 2 for i in IDS}) for x in (ag5, ag9, ag))
    S["temprana"] = {i: 0.45 * d5[i] + 0.35 * e5[i] + 0.2 * (11 - S["escalado"][i]) for i in IDS}
    S["medio"] = {i: 0.5 * d9[i] + 0.5 * e9[i] for i in IDS}
    S["tardia"] = {i: 0.5 * d15[i] + 0.2 * e15[i] + 0.3 * S["escalado"][i] for i in IDS}
    S["oro"] = {i: 0.6 * oroClase(C[i]["rol"]) + 0.4 * S["escalado"][i] for i in IDS}
    anti = {}
    for i in IDS:
        objs = BUILD[i][0]
        v = ANTICURA_INNATA.get(i, 1)
        if any(o in objs for o in ("Mortal Reminder", "Morellonomicon", "Chempunk Chainsword", "Oblivion Orb")): v = max(v, 8)
        elif "Thornmail" in objs: v = max(v, 6)
        anti[i] = v
    S["anticura"] = anti
    # dependencia de una sola habilidad: cuánto del daño y control sale de la mejor habilidad
    una = {}
    for i in IDS:
        hab = tard[i]["hab"]; tot = sum(d for d, _ in hab.values()) or 1
        def ccH(a):
            x = 0
            for c in [a.get("cc"), a.get("cc2"), (a.get("segundo") or {}).get("cc")]:
                if isinstance(c, dict): x += HARD.get(c.get("t"), 0.25) * (val(c.get("dur", 0.5), 4, 13) or 0.5)
            return x
        hs = {k: H[i][k] for k in "QWER" if isinstance(H[i].get(k), dict)}
        ccT = sum(ccH(a) for a in hs.values()) or 1
        dsT = sum(val(a.get("dash", 0), 4, 13) for a in hs.values()) or 1
        best = max([((hab.get(k, (0, 0))[0] / tot) + ccH(a) / ccT + val(a.get("dash", 0), 4, 13) / dsT) / 3 for k, a in hs.items()] or [0])
        una[i] = UNA_HAB.get(i, lineal(best, 0.3, 0.75))
    S["unahab"] = una
    # debilidades (más alto = más vulnerable)
    inm = pctl(raw["inmunidad"], ceros_a_1=True)
    S["vcontrol"] = pctl({i: -(0.4 * S["escape"][i] + 0.25 * S["aguante"][i] + 0.5 * inm[i] + 0.3 * S["abas"][i]) + (0.35 * S["basicos"][i] if C[i]["melee"] else 0) for i in IDS}, ceros_a_1=False)
    S["vpoke"] = pctl({i: -(0.45 * S["abas"][i] + 0.3 * S["cura"][i] + 0.3 * S["aguante"][i] + 0.2 * S["escape"][i] + 0.2 * S["poke"][i]) for i in IDS}, ceros_a_1=False)
    S["vdive"] = pctl({i: -(0.4 * S["deseng"][i] + 0.3 * S["escape"][i] + 0.45 * S["aguante"][i] + 0.25 * S["duro"][i]) for i in IDS}, ceros_a_1=False)
    # impacto: capacidad de cargar la partida (daño tardío, escalado, daño sostenido o de golpe)
    dl = pctl({i: late[i]["total"] for i in IDS}); dsl = pctl({i: late[i]["dps"] for i in IDS})
    imp = {i: 0.35 * dl[i] + 0.25 * max(dsl[i], S["rafaga"][i]) + 0.2 * S["escalado"][i] + 0.2 * S["tanques"][i] for i in IDS}
    S["impacto"] = {i: min(10, max(1, v + IMPACTO_EXTRA.get(i, 0))) for i, v in pctl(imp).items()}

    out = {}
    for i in IDS:
        v = {m[0]: round(min(10, max(1, S[m[0]][i]))) for m in MEDIDAS}
        rep = reparto[i]
        rv = REVISADAS.get(i)
        if rv:
            v.update({k: x for k, x in rv.items() if k in v})
            rep = rv.get("reparto", rep)
        lin = "".join(l for l in C[i].get("l", ""))
        out[i] = {"n": (META["c"].get(i) or {}).get("n") or C[i]["n"], "rol": C[i]["rol"], "l": lin, "melee": C[i]["melee"], "rango": C[i]["s"][13],
                  "rep": rep, "v": [v[m[0]] for m in MEDIDAS], "build": BUILD[i][0], "bfuente": BUILD[i][1], "rev": bool(rv), "conf": H[i].get("conf", "medio")}
        if i in COUNTERS: out[i]["counters"] = COUNTERS[i]
    # ---------- counters: lo fuerte de Y contra lo débil de X, sin que Y quede vendido ----------
    V = {i: dict(zip([m[0] for m in MEDIDAS], out[i]["v"])) for i in IDS}
    INM = {i: inm[i] for i in IDS}
    # counters por línea: en cada línea, entre los que la juegan. Lo que vale es lo específico: a cada candidato
    # se le resta parte de su media en esa línea (si no, los fuertes en general salen de counter de todos)
    global LIN_DE
    LIN_DE = {i: lineasDe(i) for i in IDS}
    MOT = []
    def mot(t):
        if t.startswith("en partidas reales"): return "r" + "".join(ch for ch in t.split("(")[1] if ch.isdigit())
        if t not in MOT: MOT.append(t)
        return MOT.index(t)
    for i in IDS: out[i]["contra"] = {}
    for l in LINEAS:
        todos = {i: counters(i, V, out, INM, l) for i in IDS}
        jug = [i for i in IDS if l in LIN_DE[i]]
        media = {y: sum(sc for i in IDS for yy, sc, _ in todos[i] if yy == y) / len(IDS) for y in jug}
        for i in IDS:
            lst = sorted(((y, sc - 0.25 * media[y], por) for y, sc, por in todos[i]), key=lambda t: -t[1])
            lst = [t for t in lst if t[1] > 0][:10]
            out[i]["contra"][l] = [[y, round(sc, 2), [mot(m) for m in por[:3]]] if k < 6 else [y, round(sc, 2)] for k, (y, sc, por) in enumerate(lst)]
    for i in IDS: out[i]["lineas"] = "".join(l for l in LINEAS if l in LIN_DE[i])
    for i in IDS: out[i]["fu"], out[i]["de"] = FUERTES[i], DEBILES[i]
    doc = {"motivos": MOT, "medidas": [{"id": a, "n": b, "g": c, "d": d} for a, b, c, d in MEDIDAS], "grupos": GRUPOS, "c": out}
    txt = ("// Generado por tools/fichas.py: ficha de cada campeón, medidas del 1 al 10 (10 = el mejor del juego).\n"
           "// rep = reparto del daño [% físico, % mágico, % verdadero]. rev = ficha revisada a mano.\n"
           "window.FICHAS = " + json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + ";\n")
    (datos.RAIZ / "data" / "fichas.js").write_text(txt, encoding="utf-8")
    return out, raw


if __name__ == "__main__":
    out, raw = main()
    ks = [m[0] for m in MEDIDAS]
    for i in sys.argv[1:] or ["rammus", "masteryi"]:
        print(out[i]["n"], out[i]["rep"], {k: x for k, x in zip(ks, out[i]["v"])})
