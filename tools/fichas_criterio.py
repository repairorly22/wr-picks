"""Medidas de criterio para tools/fichas.py: lo que los datos de la app no traen.

Los modelos de habilidades no marcan si un daño es en área, si una cura o un escudo va a un aliado, ni la
dificultad del campeón. Estas tablas lo ponen a mano (1-10); la página las marca como "criterio".
Lo que no está en una tabla usa el valor por defecto de tools/fichas.py.
"""

# Daño en área (10 = pega a muchos a la vez; 1 = un solo objetivo)
AREA = dict(
    missfortune=10, ziggs=9, brand=9, orianna=9, amumu=9, kennen=9, fiddlesticks=9, katarina=9,
    malphite=8, seraphine=8, hwei=8, zyra=8, rumble=8, aurelionsol=8,
    gragas=7, yasuo=7, sion=7, viktor=7, swain=7, galio=7, lissandra=7, diana=7, velkoz=7, lux=7, annie=7,
    taliyah=7, smolder=7, sivir=7, varus=7, samira=7, lillia=7, ornn=7, gnar=7, singed=7, vladimir=7,
    heimerdinger=7, wukong=7, rell=7,
    morgana=6, veigar=6, sona=6, jinx=6, xayah=6, jhin=6, corki=6, twitch=6, zeri=6, nilah=6, hecarim=6,
    nunu=6, shyvana=6, aatrox=6, mordekaiser=6, riven=6, gwen=6, renekton=6, sett=6, kayle=6, chogath=6,
    maokai=6, zed=6, talon=6, fizz=6, yone=6, sylas=6, vex=6, ryze=6, mel=6, aurora=6, norra=6, jarvaniv=6,
    leona=6, alistar=6, rakan=6,
    rammus=5, darius=5, garen=5, irelia=5, urgot=5, jayce=5, teemo=5, akali=5, ekko=5, kassadin=5, ahri=5,
    twistedfate=5, kayn=5, graves=5, leesin=5, ambessa=5, nautilus=5, thresh=5, pyke=5, janna=5, karma=5,
    nami=5, kogmaw=5, ashe=5, volibear=5, yunara=5,
    jax=4, nasus=4, olaf=4, tryndamere=4, poppy=4, ksante=4, pantheon=4, evelynn=4, xinzhao=4, reksai=4,
    skarner=4, viego=4, braum=4, bard=4, zilean=4, kaisa=4, ezreal=4, tristana=4, senna=4,
    shen=3, camille=3, drmundo=3, zoe=3, nocturne=3, kindred=3, masteryi=3, vi=3, lulu=3, soraka=3, milio=3,
    caitlyn=3, draven=3, lucian=3,
    fiora=2, warwick=2, khazix=2, rengar=2, blitzcrank=2, yuumi=2,
    vayne=1,
)

# Curación y escudos a aliados (10 = la mejor curadora/protectora)
ALIADOS = dict(
    soraka=10, yuumi=9, lulu=9, milio=9, janna=8, sona=8, nami=8, karma=7, seraphine=7, senna=7,
    rakan=6, zilean=6, shen=6, orianna=6, thresh=6, bard=5, braum=5, kayle=5, lux=5, morgana=5,
    alistar=4, galio=4, rell=3, taliyah=2, ivern=1,
)

# Mejoras a aliados: velocidad, daño, resistencias, invulnerabilidad (10 = la mejor)
MEJORAS = dict(
    lulu=10, zilean=9, milio=8, yuumi=8, sona=8, janna=7, nami=7, karma=7, bard=6, seraphine=6,
    rakan=5, orianna=5, braum=5, kayle=6, shen=5, taric=5, senna=4, soraka=3, galio=3, lux=2, rell=4,
    jarvaniv=3, alistar=2, leona=2, nautilus=2, thresh=4,
)

# Torres y objetivos (dragón, barón, empujar solo). Lo que no está sale del daño de básicos.
OBJETIVOS = dict(
    tristana=10, nunu=9, ziggs=9, heimerdinger=8, nasus=8, tryndamere=8, fiora=8, jax=8, masteryi=8,
    shyvana=8, jinx=8, kogmaw=8, vayne=7, twitch=7, kayle=7, camille=7, kindred=7, graves=7, sivir=7,
    caitlyn=7, draven=7, corki=7, sion=6, olaf=6, warwick=6, xinzhao=6, hecarim=6, gwen=6, irelia=6,
    riven=6, jayce=6, zeri=6, smolder=6, varus=6, xayah=6, kaisa=6, lucian=6, ashe=6, teemo=5,
    soraka=1, yuumi=1, janna=1, lulu=1, sona=1, milio=1, nami=1, karma=2, rakan=1, bard=2, braum=1,
    alistar=1, leona=1, nautilus=1, thresh=1, blitzcrank=1, pyke=2, rell=1, zilean=1, seraphine=2,
)

# Dificultad mecánica (10 = muy difícil). No hay dato oficial en las fuentes de la app.
DIFICULTAD = dict(
    leesin=9, riven=9, yasuo=9, irelia=9, nidalee=9, hwei=9,
    akali=8, zed=8, katarina=8, fiora=8, draven=8, kalista=8, thresh=8, jayce=8, ksante=8, samira=8,
    zeri=8, zoe=8,
    yone=7, aurora=7, camille=7, gnar=7, sylas=7, vayne=7, ezreal=7, viego=7, rengar=7, talon=7, ekko=7,
    orianna=7, ryze=7, pyke=7, rakan=7, bard=7, akshan=7, kindred=7, aatrox=7, ambessa=7,
    fizz=6, kennen=6, syndra=6, kassadin=6, vladimir=6, twistedfate=6, aurelionsol=6, taliyah=6, mel=6,
    lucian=6, khazix=6, evelynn=6, gragas=6, blitzcrank=6, senna=6, xayah=6, kaisa=6, nilah=6, corki=6,
    jhin=6, graves=6, lillia=6, kayn=6, reksai=6, gwen=6, rumble=6, viktor=6,
    ahri=5, lissandra=5, velkoz=5, heimerdinger=5, jax=5, shen=5, poppy=5, ornn=5, urgot=5, alistar=5,
    nami=5, zilean=5, zyra=5, kogmaw=5, twitch=5, varus=5, yunara=5, jarvaniv=5, skarner=5, fiddlesticks=5,
    singed=5, galio=5, nasus=2,
    ziggs=4, brand=4, lux=4, swain=4, renekton=4, sion=4, braum=4, lulu=4, janna=4, seraphine=4, karma=4,
    smolder=4, jinx=4, caitlyn=4, tristana=4, kayle=4, wukong=4, vi=4, hecarim=4, diana=4, nunu=4,
    pantheon=4, vex=4,
    veigar=3, teemo=3, darius=3, mordekaiser=3, olaf=3, tryndamere=3, sett=3, volibear=3, leona=3,
    nautilus=3, sona=3, milio=3, morgana=3, sivir=3, missfortune=3, xinzhao=3, nocturne=3, shyvana=3,
    chogath=3, maokai=3, amumu=3, masteryi=3, soraka=3,
    annie=2, malphite=2, rammus=2, yuumi=2, ashe=2, warwick=2,
    garen=1, drmundo=1,
)

# Anticuración propia del kit: no se pone a mano sin una fuente; solo cuenta la de los objetos del armado.
ANTICURA_INNATA = {}

# Dependencia de una sola habilidad (lo que no está sale de cuánto daño aporta su mejor habilidad)
UNA_HAB = dict(rammus=9, blitzcrank=10, malphite=8, amumu=7)

# Desplazamientos del kit que el modelo de habilidades no marca como salto: (habilidad, distancia, veces)
# Ezreal E (parpadeo), Maestro Yi Q (salta entre objetivos), Kalista (salta tras cada básico),
# Caitlyn E (retrocede al disparar la red), Zoe R (parpadea y vuelve)
DESPLAZAMIENTOS = dict(ezreal=[("E", 475, 1)], masteryi=[("Q", 600, 1)], kalista=[("P", 250, 3)],
                       caitlyn=[("E", 390, 1)], zoe=[("R", 575, 0.5)])

# Alcance de básicos cuando cambia en la partida (dato de las notas del modelo de habilidades):
# Kayle es cuerpo a cuerpo hasta el nivel 4 y desde el 13 ataca a 575.
RANGO_TARDIO = dict(kayle=575)

# Escalado por cargas que se acumulan toda la partida (el modelo solo ve nivel y objetos):
# Veigar (PH por cargas), Nasus (cargas de la Q), Senna (almas), Smolder (cargas de la Q),
# Kayle (se transforma con el nivel), Kassadin (su R y su forma completa llegan tarde)
ESCALADO_EXTRA = dict(veigar=3, nasus=3, senna=3, smolder=3, kayle=3, kassadin=2)

# Ajuste del impacto: solo para efectos que los modelos no cuentan (cargas que se acumulan toda la partida)
IMPACTO_EXTRA = {}

# Fichas revisadas y aprobadas a mano: pisan el cálculo
REVISADAS = dict(
    rammus=dict(pct=2, total=3, rafaga=3, dps=4, poke=1, area=5, tanques=2, devuelto=10, basicos=5, escalado=6,
                aguante=5, afis=10, amag=4, cura=1, escudo=1, duro=7, blando=7, acierto=7, abas=1, ahab=4,
                persec=9, movil=7, escape=6, inicia=9, deseng=6, aliados=1, mejoras=1, objetivos=3, temprana=6,
                medio=8, tardia=5, oro=5, dificultad=2, anticura=6, unahab=9, impacto=4, vcontrol=7, vpoke=6,
                vdive=3, reparto=[45, 55, 0]),
)

COUNTERS = dict(
    rammus=[["morgana", "Su escudo la hace inmune a todo su control y su raíz le corta la Q desde lejos"],
            ["ahri", "Tres saltos con la R, el encanto le corta la Q y el regreso de su Q es daño verdadero"],
            ["aurora", "Daño por % de vida, salto invisible y su R lo encierra sin dejarlo escapar"],
            ["lissandra", "Se vuelve intocable cuando él llega, lo enraíza y se desliza para irse"],
            ["swain", "No usa básicos y le drena vida sin parar: gana la pelea larga"]],
)
