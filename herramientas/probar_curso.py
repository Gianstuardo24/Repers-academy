"""Prueba genérica de un curso nuevo en modo local (?prueba).
Uso: python3 probar_curso.py <curso_armado.json> <carpeta_audios_mp3> <url_local> <carpeta_capturas>
1) Suma el curso armado a /home/claude/academy/web/dev/curso.json (reemplaza si ya estaba) y copia sus audios
   a dev/media/<curso>/audio.
2) Revisa: el curso aparece en su categoría con su tapa, título y autor, secciones del temario, actividad cada
   2 o 3 clases, una clase que suena y salta al tocar una frase, una actividad con sus preguntas y el teléfono
   sin desplazamiento horizontal."""
import sys, json, shutil, pathlib
from playwright.sync_api import sync_playwright

ARMADO, AUDIOS, URL, OUT = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3].rstrip("/"), pathlib.Path(sys.argv[4])
DEV = pathlib.Path("/home/claude/academy/web/dev")
OUT.mkdir(parents=True, exist_ok=True)

nuevo = json.loads(ARMADO.read_text())
curso = nuevo["cursos"][0]
CID = curso["id"]
dev = json.loads((DEV / "curso.json").read_text())
dev["cursos"] = [c for c in dev["cursos"] if c["id"] != CID] + [curso]
dev["lecciones"].update(nuevo["lecciones"])
(DEV / "curso.json").write_text(json.dumps(dev, ensure_ascii=False))
dst = DEV / "media" / CID / "audio"
dst.mkdir(parents=True, exist_ok=True)
for mp3 in AUDIOS.glob("*.mp3"):
    shutil.copy2(mp3, dst / mp3.name)

ids = [i for s in curso["secciones"] for i in s["lecciones"]]
clases = [i for i in ids if not nuevo["lecciones"][i].get("actividad") and "_act" not in i]
acts = [i for i in ids if i not in clases]
errores, fallas = [], []


def ok(nombre, cond, extra=""):
    print("OK   " if cond else "FALLA", nombre, extra)
    if not cond:
        fallas.append(nombre)


def nueva(b, vp, esquema="dark"):
    pg = b.new_page(viewport=vp, color_scheme=esquema)
    pg.on("pageerror", lambda e: errores.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errores.append("console: " + m.text) if m.type == "error" and "fonts.g" not in m.text and "ERR_TUNNEL" not in m.text else None)
    return pg


with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    pg = nueva(b, {"width": 1440, "height": 900})
    pg.goto(URL + "/?prueba"); pg.wait_for_selector(".entrar")
    pg.evaluate("localStorage.clear()"); pg.goto(URL + "/?prueba"); pg.wait_for_selector(".entrar")
    pg.fill("input[name=id]", "tao"); pg.fill("input[name=clave]", "repers"); pg.click("button[type=submit]")
    pg.wait_for_selector(".saludo"); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "01_inicio.png"), full_page=True)
    cats = pg.locator(".bloque h2").all_inner_texts()
    ok("categoría del curso en el inicio", curso["categoria"] in cats, str(cats))
    tapas = pg.evaluate("[...document.querySelectorAll('.ccurso .portada')].map(t=>t.querySelector('.num').textContent+' | '+t.querySelector('small').textContent)")
    tapa = curso["tapa"]
    ok("tapa del curso", f'{tapa["num"]} | {tapa["etq"]}' in tapas, str(tapas))

    pg.goto(URL + f"/?prueba#/curso/{CID}"); pg.wait_for_selector(".hero"); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "02_curso.png"), full_page=True)
    ok("título y autor", pg.inner_text(".hero h1") == curso["titulo"] and curso["autor"].split(" y ")[0] in pg.inner_text(".hero .datos"), pg.inner_text(".hero h1"))
    secs = pg.locator(".secc .t b").all_inner_texts()
    ok("secciones del temario", secs == [s["titulo"] for s in curso["secciones"]], str(secs))
    filas = pg.evaluate("[...document.querySelectorAll('.filas .fila')].map(f=>f.classList.contains('es-act'))")
    seguidas, ritmo = 0, True
    for es in filas:
        if es:
            ritmo &= 2 <= seguidas <= 3; seguidas = 0
        else:
            seguidas += 1
    ok("actividad cada 2 o 3 clases", ritmo and sum(filas) == len(acts), f"{sum(filas)} actividades en {len(filas)} filas")

    c1 = clases[1] if len(clases) > 1 else clases[0]
    pg.goto(URL + f"/?prueba#/clase/{c1}"); pg.wait_for_selector(".rep"); pg.click(".bigplay"); pg.wait_for_timeout(4000)
    est = pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),paused:v.paused,src:v.currentSrc.split('/').slice(-3).join('/')}})()")
    ok("audio de la clase suena", est["t"] > 1 and not est["paused"] and est["src"] == f"{CID}/audio/{c1}.mp3", str(est))
    pg.locator(".tr span").nth(20).click(); pg.wait_for_timeout(1200)
    t = pg.evaluate("+document.querySelector('.rep video').currentTime.toFixed(1)")
    ok("clic en una frase salta en el audio", t > 20, str(t))
    pg.screenshot(path=str(OUT / "03_clase.png"))

    a1 = acts[0]
    pg.goto(URL + f"/?prueba#/clase/{a1}"); pg.wait_for_selector(".actividad"); pg.wait_for_timeout(300)
    n = pg.locator(".preg-act").count()
    ok("actividad con sus preguntas", n >= 2, str(n))
    pg.screenshot(path=str(OUT / "04_actividad.png"), full_page=True)

    tel = nueva(b, {"width": 390, "height": 844}, "light")
    tel.goto(URL + "/?prueba"); tel.wait_for_selector(".entrar")
    tel.fill("input[name=id]", "ana"); tel.fill("input[name=clave]", "repers"); tel.click("button[type=submit]")
    tel.wait_for_selector(".saludo"); tel.wait_for_timeout(300)
    tel.goto(URL + f"/?prueba#/curso/{CID}"); tel.wait_for_selector(".hero"); tel.wait_for_timeout(300)
    tel.screenshot(path=str(OUT / "05_tel_curso.png"))
    ok("teléfono: curso sin desplazamiento horizontal", tel.evaluate("document.documentElement.scrollWidth") <= 390)
    tel.goto(URL + f"/?prueba#/clase/{clases[-1]}"); tel.wait_for_selector(".rep"); tel.wait_for_timeout(400)
    tel.screenshot(path=str(OUT / "06_tel_clase.png"))
    ok("teléfono: clase sin desplazamiento horizontal", tel.evaluate("document.documentElement.scrollWidth") <= 390)

    print("errores de consola:", errores[:8])
    b.close()
print("RESULTADO:", "todo bien" if not fallas and not errores else f"fallas {fallas}")
