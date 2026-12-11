"""Arma el contenido del curso «La disciplina de emprender» para Repers.academy.
Lee: guiones (/home/claude/audio/guion), material de estudio (/home/claude/audio/study), audios (gclean),
     y el video del Paso 4 (partes web + transcripción con tiempos + capítulos).
Escribe: contenido/curso.json  (curso + secciones + lecciones completas)
Uso: python3 armar_contenido.py salida.json"""
import json, re, subprocess, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from alinear_frases import tiempos

AUD = pathlib.Path("/home/claude/audio")
CAP4 = pathlib.Path("/home/claude/academy/cap04pro")
sal = pathlib.Path(sys.argv[1])

IDS = ["00_intro", "01_paso00"] + [f"{i + 2:02d}_paso{i + 1:02d}" for i in range(24)] + ["26_epilogo"]

# temas del libro (Aulet agrupa los 24 pasos en seis preguntas)
TEMAS = {
    "Tema 1 · ¿Quién es tu cliente?": ["02_paso01", "03_paso02", "04_paso03", "05_paso04", "06_paso05", "10_paso09"],
    "Tema 2 · ¿Qué puedes hacer por tu cliente?": ["07_paso06", "08_paso07", "09_paso08", "11_paso10", "12_paso11"],
    "Tema 3 · ¿Cómo adquiere tu cliente el producto?": ["13_paso12", "14_paso13", "19_paso18"],
    "Tema 4 · ¿Cómo obtienes dinero con tu producto?": ["16_paso15", "17_paso16", "18_paso17", "20_paso19"],
    "Tema 5 · ¿Cómo diseñas y fabricas tu producto?": ["21_paso20", "22_paso21", "23_paso22", "24_paso23"],
    "Tema 6 · ¿Cómo consigues que tu empresa sea escalable?": ["15_paso14", "25_paso24"],
}
TEMA_DE = {i: t for t, ids in TEMAS.items() for i in ids}

# secciones en el orden del libro (pasos 0 a 24)
SECCIONES = [
    ("s0", "Para empezar", "Introducción y paso 0", ["00_intro", "01_paso00"]),
    ("s1", "Tu cliente", "Pasos 1 a 5", IDS[2:7]),
    ("s2", "Lo que haces por tu cliente", "Pasos 6 a 8", IDS[7:10]),
    ("s3", "Tus primeros clientes y tu ventaja", "Pasos 9 a 11", IDS[10:13]),
    ("s4", "Cómo te compran y hacia dónde creces", "Pasos 12 a 14", IDS[13:16]),
    ("s5", "Cómo ganas dinero", "Pasos 15 a 19", IDS[16:21]),
    ("s6", "Prueba, lanza y planifica", "Pasos 20 a 24", IDS[21:26]),
    ("s7", "Para cerrar", "Epílogo", ["26_epilogo"]),
]
NUM = {"cero": "0", "uno": "1", "dos": "2"}


def dur(p):
    return round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]).decode()), 2)


def titulo(id_, primera):
    s = primera.strip().removeprefix("Capítulo:").strip().rstrip(".")
    m = re.match(r"Paso (\w+)\. (.+)", s)
    if m:
        n = NUM.get(m.group(1), m.group(1))
        return f"Paso {n}", m.group(2).strip()
    a, b = s.split(".", 1)
    return a.strip(), b.strip()


def frases_de(texto):
    """Párrafos -> frases [{t, p}] (corta en . ? ! seguidos de espacio y mayúscula/«¿¡)."""
    out = []
    for p, par in enumerate([x.strip() for x in texto.split("\n\n") if x.strip()]):
        for f in re.split(r"(?<=[.?!:])\s+(?=[A-ZÁÉÍÓÚÑ¿¡«0-9])", par):
            if f.strip():
                out.append({"t": f.strip(), "p": p})
    return out


lecciones, orden = {}, 0
for sid, stit, ssub, ids in SECCIONES:
    for id_ in ids:
        orden += 1
        texto = (AUD / "guion" / f"{id_}.txt").read_text()
        primera, cuerpo = texto.split("\n", 1)
        numero, tit = titulo(id_, primera)
        est = json.load(open(AUD / "study" / f"{id_}.json"))
        L = {"id": id_, "curso_id": "disciplina", "seccion_id": sid, "orden": orden, "numero": numero, "titulo": tit,
             "tema": TEMA_DE.get(id_, ""), "tipo": "audio", "duracion": dur(AUD / "gclean" / f"{id_}.mp3"),
             "media": {"audio": f"disciplina/audio/{id_}.mp3"},
             "transcripcion": frases_de(texto), "conceptos": est["conceptos"], "quiz": est["quiz"], "tarjetas": est["flashcards"],
             "actividad": json.load(open(AUD / "study" / "reflex" / f"{id_}.json"))["preguntas"] if (AUD / "study" / "reflex" / f"{id_}.json").exists() else []}
        for f, s in zip(L["transcripcion"], tiempos(AUD / "gclean" / f"{id_}.mp3", [f["t"] for f in L["transcripcion"]])):
            f["s"] = s
        lecciones[id_] = L

# Paso 4: video profesional + transcripción con tiempos + capítulos del video
d = json.load(open(CAP4 / "datos.json"))
partes = json.load(open(CAP4 / "web_v2/partes.json" if (CAP4 / "web_v2/partes.json").exists() else CAP4 / "pagina/web/partes.json"))
sents = json.load(open("/home/claude/academy/cap04/sentences.json"))
bloques, j, tr = d["frases"], 0, []
norm = lambda s: re.sub(r"[^a-z0-9áéíóúñü]", "", s.lower())
for s in sents:
    obj, acc, ini = norm(s["t"]), "", None
    while j < len(bloques) and len(acc) < len(obj):
        ini = bloques[j]["a"] if ini is None else ini
        acc += norm(bloques[j]["t"]); j += 1
    tr.append({"t": s["t"], "p": s["p"], "s": round(ini, 2)})
nombres = re.findall(r'capitulo="([^"]+)"', (CAP4 / "b.py").read_text())
caps = [{"t": round(d["T"][f"b{i}"], 2), "n": n} for i, n in enumerate(nombres) if f"b{i}" in d["T"]]
L = lecciones["05_paso04"]
L.update({"tipo": "video", "duracion": round(d["T"]["fin"], 2), "transcripcion": tr, "capitulos": caps,
          "media": {"partes": [{"path": f"disciplina/video/05_paso04/{p['u']}", "s": p["s"], "d": p["d"]} for p in partes],
                    "poster": "disciplina/img/05_paso04_poster.jpg", "audio": "disciplina/audio/05_paso04.mp3"}})

curso = {
    "id": "disciplina", "titulo": "La disciplina de emprender", "autor": "Bill Aulet",
    "categoria": "Emprendimiento / startup", "orden": 1,
    "subtitulo": "Los 24 pasos del MIT para crear una empresa desde cero, capítulo a capítulo.",
    "descripcion": "Basado en el libro de Bill Aulet, profesor del MIT. Cada capítulo trae su clase en audio o video, "
                   "la transcripción, los conceptos clave, un quiz, tarjetas para tu repaso y una actividad para aplicarlo en Repers.",
    "aprender": ["Elegir un mercado inicial y describir a tu cliente con precisión",
                 "Calcular cuánto dinero hay en juego (TAM) con cifras creíbles",
                 "Diseñar tu producto a partir de lo que gana tu cliente",
                 "Entender cómo compra tu cliente y cuánto cuesta conseguirlo",
                 "Armar tu modelo de negocio y tu política de precios",
                 "Probar tus supuestos clave y lanzar un producto mínimo que se pague"],
    "portada": "disciplina/img/portada.jpg",
    "secciones": [{"id": s, "titulo": t, "sub": u, "lecciones": ids} for s, t, u, ids in SECCIONES],
}
sal.parent.mkdir(parents=True, exist_ok=True)
json.dump({"cursos": [curso], "lecciones": lecciones}, open(sal, "w"), ensure_ascii=False)
tot = sum(l["duracion"] for l in lecciones.values())
print("ok", sal, "lecciones", len(lecciones), "duración total", round(tot / 60, 1), "min",
      "frases", sum(len(l["transcripcion"]) for l in lecciones.values()), "KB", round(sal.stat().st_size / 1024))
