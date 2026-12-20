# -*- coding: utf-8 -*-
"""Correcciones a las habilidades para las fichas, sacadas de la wiki de Wild Rift
(wiki.leagueoflegends.com, páginas <Campeón>/WR y WR:<Campeón>, descargadas el 2026-12-19).

Los datos de la app (data/habilidades*.js) se armaron para el duelo de línea 1 contra 1: les faltan
cosas que importan en una pelea de equipo (la R de Bard o de Shen) y algunos controles condicionales.
Aquí van solo cosas que la wiki dice textualmente; no se inventa nada.

Formato por campeón y ranura (P, Q, W, E, R):
  cc:    lista de (tipo, duración, condicional)  condicional=True cuenta la mitad (depende de pared, forma, recarga...)
  dash:  (distancia, condicional)
  inm:   segundos de intocable / inmune / escudo de hechizos (condicional cuenta la mitad)
  escudo: dict como en los datos (b, ap, mhp, bhp, lv)
  cd:    enfriamiento correcto (reemplaza)
  nueva: dict de habilidad completa cuando la ranura no existe en los datos
"""

C = {
    "aatrox": {"W": {"cc": [("pull", 0.5, True)]}},          # si no rompe la cadena, lo jala al centro
    "akshan": {"P": {"escudo": {"lv": [40, 300]}}},           # 3er golpe a campeón: escudo 40-300 (+40% AD adicional)
    "aurelionsol": {"E": {"cc": [("pull", 1.0, True)]}},      # el agujero negro arrastra hacia el centro
    "aurora": {"R": {"dash": (400, False)}},                  # salta en la dirección elegida
    "bard": {"R": {"nueva": {"cd": [110, 95, 80], "rango": 3400, "lanz": 0.5, "ss": True,
                             "cc": {"t": "stun", "dur": 2.5}}, "cond_cc": True}},  # estasis 2,5 s (también a aliados)
    "blitzcrank": {"E": {"cc": [("knock", 1.0, False)]}},     # Puño Poderoso: levanta 1 s
    "braum": {"W": {"dash": (600, True)}},                    # salta hacia un aliado
    "camille": {"R": {"inm": (0.75, False), "cc": [("root", 2.0, True)]}},  # intocable al saltar; lo encierra en el hexágono
    "diana": {"R": {"cc": [("pull", 0.5, False)]}},
    "draven": {"E": {"cc": [("knock", 0.5, False)]}},         # los aparta
    "ekko": {"R": {"inm": (0.5, False)}},                     # estasis durante el retroceso
    "evelynn": {"R": {"dash": (600, False)}},                 # se teletransporta hacia atrás
    "fiddlesticks": {"P": {"cc": [("fear", 2.0, True)]}},     # el espantapájaros asusta 2 s
    "fiora": {"W": {"cc": [("stun", 1.0, True)]}},            # aturde si bloquea un control
    "galio": {"R": {"nueva": {"cd": [180, 160, 140], "rango": 4000, "usar": "equipo",
                              "cc": {"t": "knock", "dur": 0.75}}, "inm": (1.0, False), "dash": (1500, True)},
              "W": {"escudo": {"mhp": [0.08, 0.12, 0.16, 0.2]}}},  # escudo pasivo contra daño mágico
    "gnar": {"W": {"cc": [("stun", 1.25, True)]}},            # forma Mega
    "gwen": {"W": {"inm": (1.5, True)}},                      # intocable para los que están fuera de la niebla
    "jarvaniv": {"R": {"cc": [("root", 1.5, True)]}},         # arena de terreno: los encierra
    "kayn": {"W": {"cc": [("knock", 1.0, True)]}},            # forma Darkin
    "ksante": {"Q": {"cc": [("stun", 0.8, True)]}},           # 3ª Q: jala y aturde
    "leesin": {"W": {"dash": (700, False)}},                  # en Wild Rift salta a un lugar, sin guardián
    "lillia": {"W": {"nueva": {"cd": [14, 13, 12, 11], "rango": 500, "dash": 500,
                               "d": [{"t": "m", "b": [70, 110, 150, 190], "ap": 0.35}]}}},
    "lissandra": {"R": {"inm": (2.5, True)}},                 # sobre sí misma: estasis
    "lulu": {"E": {"nueva": {"cd": [10, 9, 8, 7], "rango": 650,
                             "d": [{"t": "m", "b": [80, 120, 160, 200], "ap": 0.4}],
                             "escudo": {"b": [60, 100, 140, 180], "ap": 0.6}}}},
    "maokai": {"W": {"inm": (0.4, False)}},                   # intocable durante el salto
    "nilah": {"R": {"cc": [("pull", 0.5, False)]}},
    "nocturne": {"W": {"inm": (1.5, False)}},                 # escudo de hechizos
    "nunu": {"R": {"cd": [70, 65, 60], "escudo": {"b": [65, 75, 85], "ap": 1.8, "bhp": [0.35, 0.45, 0.55]}}},
    "ornn": {"Q": {"cc": [("knock", 0.3, True)]}},
    "ashe": {"W": {"cd": [15, 12, 9, 6]}},
    "pantheon": {"R": {"dash": (1500, True)}},                # salto desde lejos
    "poppy": {"W": {"cc": [("knock", 0.5, True)]}},           # tumba al que intenta saltar cerca
    "pyke": {"R": {"dash": (300, True)}},                     # salta al centro de la X si mata
    "rakan": {"E": {"dash": (750, True)}},                    # salta hacia un aliado
    "rell": {"Q": {"nueva": {"cd": [11, 10.5, 10, 9.5], "rango": 520, "lanz": 0.4, "ss": True,
                             "d": [{"t": "m", "b": [60, 100, 140, 180], "ap": 0.6}],
                             "cc": {"t": "stun", "dur": 0.65}}}},
    "rengar": {"E": {"cc": [("root", 1.75, True)]}},          # con Ferocidad
    "ryze": {"W": {"cc": [("root", 1.5, True)]}},             # con Flujo
    "samira": {"P": {"dash": (300, True)}},
    "seraphine": {"E": {"cc": [("root", 1.0, True)]}},        # si ya estaba ralentizado
    "sett": {"W": {"escudo": {"mhp": 0.25}}},                 # escudo igual al Temple gastado (hasta 50% vida)
    "shen": {"R": {"nueva": {"cd": [110, 100, 90], "rango": 99999, "usar": "equipo",
                             "escudo": {"b": [170, 340, 510], "ap": 1.35, "bhp": 0.15}}, "dash": (2000, True)}},
    "sivir": {"E": {"inm": (2.0, False)}},                    # escudo de hechizos
    "taliyah": {"E": {"cc": [("stun", 0.75, True)]}, "R": {"dash": (1000, True)}},
    "talon": {"E": {"dash": (725, False)}},                   # salta paredes
    "teemo": {"W": {"dash": (300, False)}},                   # en Wild Rift la W es un pequeño impulso
    "twistedfate": {"R": {"dash": (1500, True)}},
    "urgot": {"R": {"cc": [("supp", 1.5, True)]}},            # si baja del 25% lo arrastra (supresión)
    "xinzhao": {"R": {"inm": (2.0, True)}},                   # invulnerable a los campeones lejanos
    "yuumi": {"W": {"nueva": {"cd": 10, "rango": 700, "usar": "equipo"}, "inm": (4.0, False), "dash": (700, True)}},
    "ziggs": {"W": {"dash": (825, False)}},                   # se impulsa con su propia carga
    # pasivas con control (tipo que falta en los datos)
    "annie": {"P": {"cc_tipo": "stun"}},
    "vex": {"P": {"cc_tipo": "fear"}},
}
