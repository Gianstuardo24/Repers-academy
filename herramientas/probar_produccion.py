"""Prueba la web contra Supabase y R2 de verdad (sin escribir datos salvo la posición de reproducción).
Uso: python3 probar_produccion.py url usuario clave carpeta_capturas"""
import sys, pathlib
from playwright.sync_api import sync_playwright

URL, USR, CLAVE, OUT = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3], pathlib.Path(sys.argv[4])
OUT.mkdir(parents=True, exist_ok=True)
errores = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    pg = b.new_page(viewport={"width": 1440, "height": 900}, color_scheme="dark")
    pg.on("pageerror", lambda e: errores.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errores.append("console: " + m.text) if m.type == "error" and "fonts.g" not in m.text else None)
    pg.goto(URL + "/"); pg.wait_for_selector(".entrar", timeout=30000)
    pg.fill("input[name=id]", USR); pg.fill("input[name=clave]", CLAVE); pg.click("button[type=submit]")
    pg.wait_for_selector(".saludo", timeout=30000); pg.screenshot(path=str(OUT / "p1_inicio.png"))
    print("inicio ok:", pg.inner_text(".saludo h1"))
    pg.goto(URL + "/#/curso/disciplina"); pg.wait_for_selector(".hero"); pg.wait_for_timeout(500)
    print("clases en el curso:", pg.locator("#secs .fila").count(), "| secciones:", pg.locator("#secs .secc").count())
    pg.goto(URL + "/#/clase/05_paso04"); pg.wait_for_selector(".rep", timeout=30000); pg.click(".bigplay"); pg.wait_for_timeout(5000)
    print("video:", pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),paused:v.paused,host:new URL(v.currentSrc).host,act:(document.querySelector('.tr span.act')||{}).textContent}})()"))
    pg.screenshot(path=str(OUT / "p2_video.png"))
    pg.goto(URL + "/#/clase/12_paso11"); pg.wait_for_selector(".rep", timeout=30000); pg.click(".bigplay"); pg.wait_for_timeout(5000)
    print("audio:", pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),paused:v.paused,act:(document.querySelector('.tr span.act')||{}).textContent}})()"))
    pg.locator(".tr span").nth(40).click(); pg.wait_for_timeout(2500)
    print("salto a frase 41:", pg.evaluate("(()=>{const v=document.querySelector('.rep video');return {t:+v.currentTime.toFixed(1),act:((document.querySelector('.tr span.act')||{}).textContent||'').slice(0,50)}})()"))
    pg.screenshot(path=str(OUT / "p3_audio.png"))
    pg.goto(URL + "/#/equipo"); pg.wait_for_selector(".tabla", timeout=30000); pg.wait_for_timeout(2500)
    print("equipo:", pg.locator(".tabla tbody tr").count(), "| uso:", pg.inner_text("#uso").replace("\n", " · "))
    pg.screenshot(path=str(OUT / "p4_equipo.png"))
    print("errores:", errores[:8])
    b.close()
