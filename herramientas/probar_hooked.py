"""Prueba del tercer curso, «Hooked (Enganchado)» (modo local, con los tres cursos cargados).
Uso: python3 probar_hooked.py url carpeta_capturas
Revisa: tres categorías y tres tapas en el inicio, temario por fases con actividades cada 2 o 3 clases,
una clase en audio que suena y sigue la transcripción, una actividad, que «Continúa» siga al curso
donde avanzaste, y el teléfono sin desplazamiento horizontal."""
import sys, pathlib
from playwright.sync_api import sync_playwright

URL, OUT = sys.argv[1].rstrip("/"), pathlib.Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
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
    ok("inicio con tres categorías", cats == ["Emprendimiento / startup", "Psicología y decisiones", "Marketing y producto"], str(cats))
    tapas = pg.evaluate("[...document.querySelectorAll('.ccurso .portada')].map(t=>t.querySelector('.num').textContent+' | '+t.querySelector('small').textContent)")
    ok("tapas de los tres cursos", tapas == ["24 | Bill Aulet · MIT", "2 | Daniel Kahneman · Nobel", "4 | Nir Eyal · Modelo Hook"], str(tapas))
    ok("«Continúa» parte por Aulet si no hay avance", "la disciplina de emprender" in pg.inner_text(".seguir .eti").lower(), pg.inner_text(".seguir .eti"))

    pg.goto(URL + "/?prueba#/curso/hooked"); pg.wait_for_selector(".hero"); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "02_curso.png"), full_page=True)
    ok("título y autor del curso", pg.inner_text(".hero h1") == "Hooked (Enganchado)" and "Nir Eyal" in pg.inner_text(".hero .datos"))
    secs = pg.locator(".secc .t b").all_inner_texts()
    ok("secciones por partes del libro", secs == ["Para empezar", "La zona de hábito", "Gatilladores", "Acción", "Recompensa variable", "Inversión", "Usar el modelo"], str(secs))
    # ritmo: entre 2 y 3 clases antes de cada actividad
    filas = pg.evaluate("[...document.querySelectorAll('.filas .fila')].map(f=>f.classList.contains('es-act'))")
    seguidas, ritmo = 0, True
    for es in filas:
        if es:
            ritmo &= 2 <= seguidas <= 3; seguidas = 0
        else:
            seguidas += 1
    ok("actividad cada 2 o 3 clases", ritmo and any(filas), f"{sum(filas)} actividades en {len(filas)} filas")
    nombres = pg.locator(".filas .fila .nom").all_inner_texts()
    ok("filas con «Capítulo N · título»", any(n.startswith("Capítulo 1 · Por qué los hábitos valen oro") for n in nombres), nombres[1][:60] if len(nombres) > 1 else "")

    # clase en audio
    pg.goto(URL + "/?prueba#/clase/hk01"); pg.wait_for_selector(".rep"); pg.click(".bigplay"); pg.wait_for_timeout(4000)
    est = pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),paused:v.paused,src:v.currentSrc.split('/').slice(-3).join('/'),act:(document.querySelector('.tr span.act')||{}).textContent||''}})()")
    ok("audio del curso suena", est["t"] > 1 and not est["paused"] and est["src"] == "hooked/audio/hk01.mp3", str(est))
    ok("portada de la clase con número de capítulo", pg.evaluate("document.querySelector('.rep .portada .num')?.textContent") == "01")
    pg.locator(".tr span").nth(20).click(); pg.wait_for_timeout(1200)
    fr = pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),act:(document.querySelector('.tr span.act')||{}).textContent.slice(0,40)}})()")
    ok("clic en una frase salta en el audio", fr["t"] > 20, str(fr))
    pg.screenshot(path=str(OUT / "03_clase.png"))
    pg.click("#completar"); pg.wait_for_timeout(400)

    pg.goto(URL + "/?prueba#/clase/hk14"); pg.wait_for_selector(".rep"); pg.wait_for_timeout(300)
    ok("título con signos de pregunta", pg.inner_text(".info h1") == "¿Qué hacemos con esto?", pg.inner_text(".info h1"))

    # actividad
    pg.goto(URL + "/?prueba#/clase/hooked_act01"); pg.wait_for_selector(".actividad"); pg.wait_for_timeout(300)
    ok("actividad con sus preguntas", pg.locator(".preg-act").count() == 3, str(pg.locator(".preg-act").count()))
    pg.screenshot(path=str(OUT / "04_actividad.png"), full_page=True)

    pg.goto(URL + "/?prueba#/"); pg.wait_for_selector(".saludo"); pg.wait_for_timeout(300)
    ok("«Continúa» sigue al curso con avance reciente", "hooked" in pg.inner_text(".seguir .eti").lower(), pg.inner_text(".seguir .eti"))

    # teléfono
    tel = nueva(b, {"width": 390, "height": 844}, "light")
    tel.goto(URL + "/?prueba"); tel.wait_for_selector(".entrar")
    tel.fill("input[name=id]", "ana"); tel.fill("input[name=clave]", "repers"); tel.click("button[type=submit]")
    tel.wait_for_selector(".saludo"); tel.wait_for_timeout(300); tel.screenshot(path=str(OUT / "05_tel_inicio.png"), full_page=True)
    tel.goto(URL + "/?prueba#/curso/hooked"); tel.wait_for_selector(".hero"); tel.wait_for_timeout(300)
    tel.screenshot(path=str(OUT / "06_tel_curso.png"), full_page=False)
    ancho = tel.evaluate("document.documentElement.scrollWidth")
    ok("teléfono sin desplazamiento horizontal", ancho <= 390, str(ancho))
    tel.goto(URL + "/?prueba#/clase/hk09"); tel.wait_for_selector(".rep"); tel.wait_for_timeout(400)
    tel.screenshot(path=str(OUT / "07_tel_clase.png"), full_page=False)
    ok("teléfono: clase sin desplazamiento horizontal", tel.evaluate("document.documentElement.scrollWidth") <= 390)

    print("errores de consola:", errores[:8])
    b.close()
print("RESULTADO:", "todo bien" if not fallas and not errores else f"fallas {fallas}")
