"""Recorrido de prueba de Repers.academy (modo local). Uso: python3 probar_web.py url carpeta_capturas"""
import sys, pathlib
from playwright.sync_api import sync_playwright

URL, OUT = sys.argv[1].rstrip("/"), pathlib.Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
errores = []


def nueva(b, vp, esquema="dark"):
    pg = b.new_page(viewport=vp, color_scheme=esquema)
    pg.on("pageerror", lambda e: errores.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errores.append("console: " + m.text) if m.type == "error" and "fonts.g" not in m.text and "ERR_TUNNEL" not in m.text else None)
    return pg


with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    pg = nueva(b, {"width": 1440, "height": 900})
    pg.goto(URL + "/?prueba"); pg.wait_for_selector(".entrar")
    pg.screenshot(path=str(OUT / "01_entrar.png"))
    pg.fill("input[name=id]", "tao"); pg.fill("input[name=clave]", "mala"); pg.click("button[type=submit]")
    pg.wait_for_timeout(300); print("error clave mala:", pg.inner_text(".error"))
    pg.fill("input[name=clave]", "repers"); pg.click("button[type=submit]")
    pg.wait_for_selector(".saludo"); pg.screenshot(path=str(OUT / "02_inicio.png"))
    pg.goto(URL + "/?prueba#/curso/disciplina"); pg.wait_for_selector(".hero"); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / "03_curso.png"), full_page=True)
    # clase en video
    pg.goto(URL + "/?prueba#/clase/05_paso04"); pg.wait_for_selector(".rep"); pg.click(".bigplay"); pg.wait_for_timeout(3500)
    est = pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),paused:v.paused,src:v.currentSrc.split('/').pop(),act:(document.querySelector('.tr span.act')||{}).textContent}})()")
    print("video:", est)
    pg.screenshot(path=str(OUT / "04_clase_video.png"))
    # clase en audio
    pg.goto(URL + "/?prueba#/clase/06_paso05"); pg.wait_for_selector(".rep"); pg.click(".bigplay"); pg.wait_for_timeout(4000)
    est = pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),paused:v.paused,src:v.currentSrc.split('/').pop(),act:(document.querySelector('.tr span.act')||{}).textContent}})()")
    print("audio:", est)
    pg.screenshot(path=str(OUT / "05_clase_audio.png"))
    # salto con clic en una frase
    pg.locator(".tr span").nth(30).click(); pg.wait_for_timeout(1200)
    print("frase 31:", pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),act:(document.querySelector('.tr span.act')||{}).textContent.slice(0,50)}})()"))
    # quiz
    pg.click("button[data-p=qu]")
    for i in range(3):
        pg.locator(f".preg[data-i='{i}'] input").first.check()
    pg.click("#comprobar"); pg.wait_for_timeout(200); print("quiz:", pg.inner_text("#puntaje"))
    pg.screenshot(path=str(OUT / "06_quiz.png"))
    pg.click("button[data-p=ta]"); pg.locator(".voltear").first.click(); pg.wait_for_timeout(600)
    pg.screenshot(path=str(OUT / "07_tarjetas.png"))
    # completar y repasar
    pg.click("#completar"); pg.wait_for_timeout(400)
    print("completada:", pg.inner_text("#completar"), "| chapa:", pg.locator(".chapa").all_inner_texts())
    pg.goto(URL + "/?prueba#/repaso"); pg.wait_for_selector(".ficha"); pg.click("#ver"); pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / "08_repaso.png"))
    pg.click(".notas button[data-n='2']"); pg.wait_for_timeout(200)
    print("repaso siguiente:", pg.inner_text(".estado"))
    # equipo
    pg.goto(URL + "/?prueba#/equipo"); pg.wait_for_selector(".tabla")
    pg.fill("input[name=usuario]", "camila"); pg.fill("input[name=nombre]", "Camila Rojas"); pg.click("form.formu button[type=submit]")
    pg.wait_for_timeout(500); print("equipo filas:", pg.locator(".tabla tbody tr").count())
    pg.screenshot(path=str(OUT / "09_equipo.png"))
    # modo integrante
    pg.click("#yoBtn"); pg.click("#mInt"); pg.wait_for_timeout(300)
    print("modo integrante, enlace equipo visible:", pg.locator("a[href='#/equipo']").count(), "| pill:", pg.locator("#volverAdmin").count())
    pg.screenshot(path=str(OUT / "10_modo_integrante.png"))
    pg.click("#volverAdmin"); pg.wait_for_timeout(200)
    # teléfono
    tel = nueva(b, {"width": 390, "height": 844}, "light")
    tel.goto(URL + "/?prueba"); tel.wait_for_selector(".entrar"); tel.screenshot(path=str(OUT / "11a_tel_entrar.png"))
    tel.fill("input[name=id]", "ana"); tel.fill("input[name=clave]", "repers"); tel.click("button[type=submit]")
    tel.wait_for_selector(".saludo"); tel.screenshot(path=str(OUT / "11_tel_inicio.png"), full_page=True)
    tel.goto(URL + "/?prueba#/clase/05_paso04"); tel.wait_for_selector(".rep"); tel.wait_for_timeout(500)
    tel.screenshot(path=str(OUT / "12_tel_clase.png"), full_page=False)
    tel.goto(URL + "/?prueba#/curso/disciplina"); tel.wait_for_selector(".hero"); tel.wait_for_timeout(300)
    tel.screenshot(path=str(OUT / "13_tel_curso.png"), full_page=False)
    print("errores:", errores[:8])
    b.close()
