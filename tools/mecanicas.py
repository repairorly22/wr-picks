# Mecánicas de cada kit que cambian quién le gana a quién (revisadas habilidad por habilidad, wiki de Wild Rift).
# Etiquetas, con un peso de 1 a 3:
#   pr  su amenaza depende de proyectiles que se pueden bloquear (básicos a distancia incluidos)
#   bp  bloquea, destruye o devuelve proyectiles (Muro de viento, Giro de espada, Inquebrantable, Impugnar)
#   eh  escudo de hechizos o bloqueo de una habilidad (Escudo de hechizos, Velo de oscuridad, Escudo negro, Réplica)
#   ac  ignora o se quita el control (imparable, limpieza, tenacidad, resiste el primer control)
#   it  se vuelve intocable o invulnerable para esquivar un combo
#   bb  anula o castiga los ataques básicos (ceguera, esquiva, menos velocidad de ataque, espinas)
#   ad  corta o castiga los deslizamientos (los interrumpe, los impide o los convierte en control)
#   dd  depende de sus deslizamientos para pelear o escapar
#   uc  todo su control es una sola habilidad esquivable o bloqueable
#   rm  su kit le da resistencia o escudo contra daño mágico
#   rf  su kit le da armadura o reducción de daño físico
#   iv  invisibilidad o camuflaje
#   nm  no muere o revive
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from mecanicas1 import M1
from mecanicas2 import M2
from mecanicas3 import M3
from mecanicas4 import M4

ETIQ = ("pr", "bp", "eh", "ac", "it", "bb", "ad", "dd", "uc", "rm", "rf", "iv", "nm")
MEC, FUERTES, DEBILES = {}, {}, {}
for parte in (M1, M2, M3, M4):
    for i, (tags, f, d) in parte.items():
        assert i not in MEC, i
        t = {k: 0 for k in ETIQ}
        for x in tags.split():
            k, v = x.rstrip("0123456789"), x[len(x.rstrip("0123456789")):]
            assert k in t, (i, x)
            t[k] = int(v or 1)
        MEC[i], FUERTES[i], DEBILES[i] = t, f, d
