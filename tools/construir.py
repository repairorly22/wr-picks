"""Empaqueta la app. Uso: python tools/construir.py

Genera dos versiones:
  dist/wr-picks.html  -> un solo archivo con todo (iconos incluidos). Se abre sin servidor.
  dist/sitio/         -> versión instalable (PWA). Sube esta carpeta a un hosting con HTTPS
                         (GitHub Pages, Netlify, Cloudflare Pages...) y el móvil ofrecerá "Instalar".
"""
import base64
import hashlib
import json
import re
import shutil
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DIST = RAIZ / "dist"
SITIO = DIST / "sitio"


def html_en_linea():
    html = (RAIZ / "index.html").read_text(encoding="utf-8")
    css = (RAIZ / "src" / "estilos.css").read_text(encoding="utf-8")
    html = html.replace('<link rel="stylesheet" href="src/estilos.css">', "<style>\n" + css + "\n</style>")

    def incrustar(m):
        codigo = (RAIZ / m.group(1)).read_text(encoding="utf-8").replace("</script>", "<\\/script>")
        return "<script>\n" + codigo + "\n</script>"

    return re.sub(r'<script src="([^"]+)"></script>', incrustar, html)


iconos = sorted((RAIZ / "icons" / "campeones").glob("*.jpg"))
iconos_obj = sorted((RAIZ / "icons" / "obj").glob("*.jpg"))
iconos_runa = sorted((RAIZ / "icons" / "runas").glob("*.png"))
base = html_en_linea()

# 1) Archivo único: iconos en base64 y sin manifest/service worker (no aplican fuera de un servidor)
datos = {p.stem: "data:image/jpeg;base64," + base64.b64encode(p.read_bytes()).decode() for p in iconos}
app_icono = "data:image/png;base64," + base64.b64encode((RAIZ / "icons" / "app-192.png").read_bytes()).decode()
unico = base.replace('<link rel="manifest" href="manifest.webmanifest">\n', "")
unico = unico.replace('href="icons/app-192.png"', f'href="{app_icono}"')
datos_runa = {p.stem: "data:image/png;base64," + base64.b64encode(p.read_bytes()).decode() for p in iconos_runa}
datos_obj = {p.stem: "data:image/jpeg;base64," + base64.b64encode(p.read_bytes()).decode() for p in iconos_obj}
unico = unico.replace("<script>\n// Interfaz", "<script>window.ICONOS = " + json.dumps(datos) + "; window.ICONOS_OBJ = " + json.dumps(datos_obj) + "; window.ICONOS_RUNA = " + json.dumps(datos_runa) + ";</script>\n<script>\n// Interfaz", 1)
DIST.mkdir(exist_ok=True)
(DIST / "wr-picks.html").write_text(unico, encoding="utf-8")
print(f"OK -> dist/wr-picks.html ({len(unico) // 1024} KB)")

# 2) Sitio instalable
if SITIO.exists():
    shutil.rmtree(SITIO)
(SITIO / "icons" / "campeones").mkdir(parents=True)
(SITIO / "icons" / "obj").mkdir(parents=True)
(SITIO / "icons" / "runas").mkdir(parents=True)
for p in iconos_runa:
    shutil.copy(p, SITIO / "icons" / "runas")
# versión de la página: la app la compara con ver-web.txt y se recarga sola si hay una más nueva
ver_web = hashlib.sha1(base.encode("utf-8")).hexdigest()[:10]
(SITIO / "index.html").write_text(base.replace("__WEBVER__", ver_web), encoding="utf-8")
(SITIO / "ver-web.txt").write_text(ver_web, encoding="utf-8")
shutil.copy(RAIZ / "manifest.webmanifest", SITIO)
# letra IBM Plex Sans (la misma de CleanFix y Mis Finanzas); el CSS va dentro del index y la pide en fuentes/
shutil.copytree(RAIZ / "src" / "fuentes", SITIO / "fuentes")
for p in (RAIZ / "icons").glob("app-*.png"):
    shutil.copy(p, SITIO / "icons")
for p in iconos:
    shutil.copy(p, SITIO / "icons" / "campeones")
for p in iconos_obj:
    shutil.copy(p, SITIO / "icons" / "obj")
# el lector de capturas usa una sola hoja con todas sus referencias (tools/sprite.py la arma desde icons/juego)
shutil.copy(RAIZ / "icons" / "ref.jpg", SITIO / "icons")
# arte grande de los campeones (pestaña Campeones y fichas): se baja al verlo, no entra en la caché inicial
shutil.copytree(RAIZ / "icons" / "arte", SITIO / "icons" / "arte")
# caras y habilidades HD (wiki de Wild Rift): también se bajan al verlas
for d in ("cara", "hab"):
    if (RAIZ / "icons" / d).exists():
        shutil.copytree(RAIZ / "icons" / d, SITIO / "icons" / d)
# fichas de campeones (página aparte que lee data/fichas.js)
(SITIO / "data").mkdir(exist_ok=True)
shutil.copy(RAIZ / "data" / "fichas.js", SITIO / "data")
shutil.copy(RAIZ / "fichas.html", SITIO)
shutil.copy(RAIZ / "campeones.html", SITIO)
archivos = ["./", "index.html", "manifest.webmanifest"] + [
    p.relative_to(SITIO).as_posix() for p in sorted((SITIO / "fuentes").glob("*.ttf"))] + [
    p.relative_to(SITIO).as_posix() for p in sorted((SITIO / "icons").rglob("*.*")) if not {"arte", "cara", "hab"} & set(p.relative_to(SITIO).parts)]
h = hashlib.sha1()
for a in archivos[1:]:
    h.update((SITIO / a).read_bytes())
sw = (RAIZ / "sw.js").read_text(encoding="utf-8")
sw = sw.replace("__VERSION__", "wr-" + h.hexdigest()[:10]).replace("__ARCHIVOS__", json.dumps(archivos))
(SITIO / "sw.js").write_text(sw, encoding="utf-8")
total = sum(p.stat().st_size for p in SITIO.rglob("*") if p.is_file())
print(f"OK -> dist/sitio/ ({len(archivos)} archivos en caché, {total // 1024} KB)")

# 3) Zip del sitio (rutas con "/"), listo para subir a Netlify Drop u otro hosting
import zipfile
with zipfile.ZipFile(DIST / "wr-picks-instalable.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for p in sorted(SITIO.rglob("*")):
        if p.is_file():
            z.write(p, p.relative_to(SITIO).as_posix())
print("OK -> dist/wr-picks-instalable.zip")
