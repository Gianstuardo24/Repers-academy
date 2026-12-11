"""Prueba de la actividad cifrada (modo local). Uso: python3 probar_actividad.py url carpeta_capturas
Recorre: responder privado y compartido, que nada privado quede legible en el navegador, Mis actividades y descarga,
muro del equipo, cuenta nueva con contraseña temporal, contraseña restablecida (recuperar y empezar de nuevo)
y cambio de contraseña en Mi cuenta."""
import sys, json, pathlib
from playwright.sync_api import sync_playwright

URL, OUT = sys.argv[1].rstrip("/"), pathlib.Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
errores, fallas = [], []
P1 = "Mi respuesta privada: contar narices en gimnasios de Viña."
P2 = "Compartida: puedo armar la planilla de proporciones."


def ok(cond, msg):
    print(("OK   " if cond else "FALLA") + " " + msg)
    if not cond:
        fallas.append(msg)


def nueva(b, vp=None, esquema="dark"):
    ctx = b.new_context(viewport=vp or {"width": 1360, "height": 900}, color_scheme=esquema, accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errores.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errores.append("console: " + m.text) if m.type == "error" and "fonts.g" not in m.text and "ERR_TUNNEL" not in m.text else None)
    return pg


def entrar(pg, u, c):
    pg.goto(URL + "/?prueba#/"); pg.wait_for_selector(".entrar")
    pg.fill("input[name=id]", u); pg.fill("input[name=clave]", c); pg.click("button[type=submit]")


def salir(pg):
    pg.click("#yoBtn"); pg.click("#mSalir"); pg.wait_for_selector(".entrar")


def actividad(pg, lid="disciplina_act01"):
    pg.goto(URL + f"/?prueba#/clase/{lid}"); pg.wait_for_selector(".panel .actividad, .panel .llave", timeout=15000)


def escribir(pg, i, texto, compartir=False):
    ta = pg.locator(f".preg-act[data-i='{i}'] textarea")
    ta.fill(texto)
    if compartir:
        pg.click(f".preg-act[data-i='{i}'] .compartir")
    pg.wait_for_function(f"document.querySelector(\".preg-act[data-i='{i}'] .estado\").textContent.includes('guardada')", timeout=8000)


def llaves_idb(pg):
    return pg.evaluate("""() => new Promise(r => { const q = indexedDB.open('ra_llaves', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('llaves');
      q.onsuccess = () => { const tx = q.result.transaction('llaves'); const c = tx.objectStore('llaves').count(); c.onsuccess = () => { r(c.result); q.result.close(); }; }; })""")


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = nueva(b)
    # 1. Tao responde: una privada y una compartida
    entrar(pg, "tao", "repers"); pg.wait_for_selector(".saludo")
    ok(llaves_idb(pg) == 1, "al entrar se crea la llave y queda abierta en este navegador")
    actividad(pg)
    ok(pg.locator(".preg-act").count() == 3, "la actividad del inicio es un ítem propio con 3 preguntas")
    escribir(pg, 0, P1)
    escribir(pg, 1, P2, compartir=True)
    pg.screenshot(path=str(OUT / "a1_actividad.png"), full_page=True)
    ls = pg.evaluate("() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])))")
    ok(P1 not in ls, "la respuesta privada no aparece legible en el almacenamiento del navegador")
    filas = json.loads(json.loads(ls)["ra_resp"])
    f0 = next(f for f in filas if f["pregunta"] == 0); f1 = next(f for f in filas if f["pregunta"] == 1)
    ok(f0["texto"] is None and not f0["compartida"] and len(f0["cifrada"]) > 40, "privada: solo texto cifrado")
    ok(f1["texto"] == P2 and f1["compartida"], "compartida: texto abierto para el equipo")
    # 1b. Temario: Paso 4 es podcast, sin pestaña Actividad; la actividad se completa sola al responderla entera
    pg.goto(URL + "/?prueba#/clase/05_paso04"); pg.wait_for_selector(".rep"); pg.click(".bigplay"); pg.wait_for_timeout(1500)
    src = pg.evaluate("(document.querySelector('.rep video')||{}).currentSrc||''")
    ok(src.endswith("05_paso04.mp3") and pg.locator("button[data-p=ac]").count() == 0, f"Paso 4 vuelve a ser podcast y las clases no tienen pestaña Actividad ({src.split('/')[-1]})")
    filas = pg.locator(".indice .fila.es-act").count()
    ok(filas == 11, f"el temario muestra 11 actividades como ítems propios ({filas})")
    actividad(pg); escribir(pg, 2, "Tercera respuesta: así se completa.")
    pg.wait_for_timeout(800)
    ok("Completada" in pg.inner_text("#completar"), "al responder todas las preguntas, la actividad queda completada")
    # 2. Al recargar, se descifra con la llave guardada en el navegador
    pg.reload(); pg.wait_for_selector(".panel .actividad")
    ok(pg.input_value(".preg-act[data-i='0'] textarea") == P1, "al recargar, la privada se abre sin pedir contraseña")
    # 3. Mis actividades y descarga
    pg.goto(URL + "/?prueba#/actividades"); pg.wait_for_selector(".mis-act .clase-act")
    with pg.expect_download() as d:
        pg.click("#bajar")
    md = open(d.value.path(), encoding="utf-8").read()
    ok(P1 in md and P2 in md and "(compartida)" in md, "Mis actividades descarga el .md con ambas respuestas")
    pg.screenshot(path=str(OUT / "a2_mis_actividades.png"), full_page=True)
    # 4. Curso: contador de actividades
    pg.goto(URL + "/?prueba#/curso/disciplina"); pg.wait_for_selector(".mi-avance")
    ok("1 de 11" in pg.inner_text(".mi-avance"), "el curso cuenta 1 de 11 actividades respondidas")
    # 4b. Inicio: si lo que sigue es una actividad, la tarjeta «Continúa» la ofrece
    pg.goto(URL + "/?prueba#/clase/00_intro"); pg.wait_for_selector("#completar"); pg.click("#completar"); pg.wait_for_timeout(300)
    pg.goto(URL + "/?prueba#/clase/01_paso00"); pg.wait_for_selector("#completar"); pg.click("#completar"); pg.wait_for_timeout(300)
    pg.goto(URL + "/?prueba#/"); pg.wait_for_selector(".saludo")
    ok(pg.locator(".seguir .mini-act").count() == 0 and "3 clases" not in pg.inner_text(".cifras"), "con la actividad hecha, «Continúa» sigue con las clases y la cifra cuenta solo clases")
    pg.screenshot(path=str(OUT / "a2b_inicio.png"))
    salir(pg)
    ok(llaves_idb(pg) == 0, "al salir se borra la llave del navegador")
    # 5. Ana ve solo lo compartido
    entrar(pg, "ana", "repers"); pg.wait_for_selector(".saludo"); actividad(pg)
    muro = pg.inner_text(".muro")
    ok(P2 in muro and P1 not in muro and "Tao" in muro, "Ana ve la respuesta compartida de Tao y no la privada")
    escribir(pg, 0, "Ana privada")
    escribir(pg, 2, "Ana compartida", compartir=True)
    pg.screenshot(path=str(OUT / "a3_muro_ana.png"), full_page=True)
    salir(pg)
    # 6. Cuenta nueva: contraseña temporal y primer ingreso
    entrar(pg, "tao", "repers"); pg.wait_for_selector(".saludo")
    pg.goto(URL + "/?prueba#/equipo"); pg.wait_for_selector(".tabla")
    pg.fill("input[name=usuario]", "camila"); pg.fill("input[name=nombre]", "Camila Rojas")
    temp = pg.input_value("input[name=clave]"); pg.click("form.formu button[type=submit]")
    pg.wait_for_selector(".cuenta-nueva")
    ok(temp in pg.inner_text(".cuenta-nueva"), "Equipo deja a la vista la contraseña temporal de la cuenta nueva")
    pg.screenshot(path=str(OUT / "a4_cuenta_nueva.png"))
    salir(pg)
    entrar(pg, "camila", temp); pg.wait_for_selector("text=Elige tu contraseña")
    pg.screenshot(path=str(OUT / "a5_elegir_clave.png"))
    pg.fill("input[name=a]", "camila-propia-1"); pg.fill("input[name=b]", "camila-propia-1"); pg.click("button[type=submit]")
    pg.wait_for_selector(".saludo")
    ok(True, "con la contraseña temporal se pide elegir una propia y luego entra")
    actividad(pg); escribir(pg, 0, "Camila privada"); escribir(pg, 1, "Camila compartida", compartir=True)
    salir(pg)
    entrar(pg, "camila", temp); pg.wait_for_timeout(500)
    ok(pg.locator(".error").inner_text().strip() != "", "la contraseña temporal ya no sirve")
    # 7. El admin le da una contraseña nueva: Camila la recupera con su contraseña anterior
    entrar(pg, "tao", "repers"); pg.wait_for_selector(".saludo")
    pg.goto(URL + "/?prueba#/equipo"); pg.wait_for_selector(".tabla")
    pg.locator("tr", has_text="Camila").locator("button[data-a=clave]").click()
    temp2 = pg.locator("tr", has_text="Camila").locator(".clave-nueva").inner_text()
    salir(pg)
    entrar(pg, "camila", temp2); pg.wait_for_selector("text=Elige tu contraseña")
    pg.fill("input[name=a]", "camila-propia-2"); pg.fill("input[name=b]", "camila-propia-2"); pg.click("button[type=submit]")
    pg.wait_for_selector(".saludo"); actividad(pg)
    ok("contraseña anterior" in pg.inner_text(".llave"), "tras el restablecimiento, la actividad ofrece recuperar con la contraseña anterior")
    pg.screenshot(path=str(OUT / "a6_recuperar.png"))
    pg.fill(".llave input[name=c]", "mala-1234"); pg.click(".llave button[type=submit]"); pg.wait_for_timeout(1500)
    ok("tampoco" in pg.inner_text(".llave .error"), "una contraseña anterior equivocada no abre nada")
    pg.fill(".llave input[name=c]", "camila-propia-1"); pg.click(".llave button[type=submit]"); pg.wait_for_selector(".panel .actividad")
    ok(pg.input_value(".preg-act[data-i='0'] textarea") == "Camila privada", "con la contraseña anterior recupera su respuesta privada")
    salir(pg)
    entrar(pg, "camila", "camila-propia-2"); pg.wait_for_selector(".saludo"); actividad(pg)
    ok(pg.locator(".panel .actividad").count() == 1 and pg.input_value(".preg-act[data-i='0'] textarea") == "Camila privada", "la llave quedó sellada con la contraseña nueva")
    # 8. Mi cuenta: cambiar contraseña pide la actual y vuelve a sellar la llave
    pg.goto(URL + "/?prueba#/cuenta"); pg.wait_for_selector("#fC")
    pg.fill("#fC input[name=actual]", "equivocada"); pg.fill("#fC input[name=a]", "camila-propia-3"); pg.fill("#fC input[name=b]", "camila-propia-3")
    pg.click("#fC button"); pg.wait_for_timeout(800)
    ok("no es tu contraseña" in pg.inner_text("#fC .error"), "Mi cuenta rechaza una contraseña actual equivocada")
    pg.fill("#fC input[name=actual]", "camila-propia-2"); pg.click("#fC button"); pg.wait_for_timeout(2500)
    ok(pg.inner_text("#fC .error").strip() == "", "Mi cuenta cambia la contraseña")
    salir(pg)
    entrar(pg, "camila", "camila-propia-3"); pg.wait_for_selector(".saludo"); actividad(pg)
    ok(pg.input_value(".preg-act[data-i='0'] textarea") == "Camila privada", "tras cambiarla, la nueva contraseña abre las respuestas")
    salir(pg)
    # 9. Ana olvida su contraseña y empieza de nuevo: pierde lo privado, conserva lo compartido
    entrar(pg, "tao", "repers"); pg.wait_for_selector(".saludo")
    pg.goto(URL + "/?prueba#/equipo"); pg.wait_for_selector(".tabla")
    pg.locator("tr", has_text="Ana").locator("button[data-a=clave]").click()
    temp3 = pg.locator("tr", has_text="Ana").locator(".clave-nueva").inner_text()
    salir(pg)
    entrar(pg, "ana", temp3); pg.wait_for_selector("text=Elige tu contraseña")
    pg.fill("input[name=a]", "ana-nueva-123"); pg.fill("input[name=b]", "ana-nueva-123"); pg.click("button[type=submit]")
    pg.wait_for_selector(".saludo"); actividad(pg)
    pg.click("#deNuevo"); pg.click("#deNuevo"); pg.wait_for_selector(".panel .actividad")
    ok(pg.input_value(".preg-act[data-i='0'] textarea") == "" and pg.input_value(".preg-act[data-i='2'] textarea") == "Ana compartida",
       "empezar de nuevo borra lo privado y conserva lo compartido")
    salir(pg)
    # 10. Teléfono
    tel = nueva(b, {"width": 390, "height": 844}, "light")
    entrar(tel, "tao", "repers"); tel.wait_for_selector(".saludo"); actividad(tel)
    tel.screenshot(path=str(OUT / "a7_tel_actividad.png"), full_page=True)
    ancho = tel.evaluate("document.documentElement.scrollWidth")
    ok(ancho <= 390, f"en el teléfono no hay desplazamiento horizontal ({ancho}px)")
    b.close()

print("errores de consola:", errores[:10])
print("RESULTADO:", "todo bien" if not fallas and not errores else f"{len(fallas)} fallas, {len(errores)} errores")
