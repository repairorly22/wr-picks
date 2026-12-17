# Precalcula todos los duelos (5 líneas) con Chrome sin ventana y escribe data/matriz.js.
# Funciona en Windows (Chrome o Edge) y en Linux (GitHub Actions). Uso: python tools/matriz.py
import html as htmlmod, os, pathlib, shutil, subprocess, sys, tempfile

RAIZ = pathlib.Path(__file__).resolve().parent.parent

def navegador():
    cands = [shutil.which(x) for x in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome")]
    for v in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        base = os.environ.get(v)
        if base:
            cands += [os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"),
                      os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")]
    for c in cands:
        if c and os.path.exists(c): return c
    sys.exit("No encuentro Chrome ni Edge")

def main():
    url = (RAIZ / "tools" / "matriz.html").resolve().as_uri()
    with tempfile.TemporaryDirectory() as perfil:
        args = [navegador(), "--headless=new", "--disable-gpu", "--no-first-run", "--no-sandbox", f"--user-data-dir={perfil}",
                "--allow-file-access-from-files", "--virtual-time-budget=900000", "--dump-dom", url]
        html = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=1800).stdout
    i, j = html.find("MATRIZ_INICIO"), html.find("MATRIZ_FIN")
    if i < 0 or j < 0: sys.exit("No se pudo calcular la matriz: " + html[:2000])
    datos = htmlmod.unescape(html[i + 13:j])  # --dump-dom escapa < > & dentro del texto
    ms = html[j + 10:].split("<")[0]
    cab = "// Duelos precalculados por línea (tools/matriz.py). Si cambian datos, runas o motor, la firma no coincide y la app recalcula en vivo.\n"
    (RAIZ / "data" / "matriz.js").write_text(cab + "window.MATRIZ = " + datos + ";\n", encoding="utf-8", newline="\n")
    print(f"OK -> data/matriz.js ({len(datos) // 1024} KB, {ms} ms)")

if __name__ == "__main__":
    main()
