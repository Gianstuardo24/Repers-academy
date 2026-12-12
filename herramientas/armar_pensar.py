"""Arma el contenido del curso «Pensar rápido, pensar despacio» (Daniel Kahneman) para Repers.academy.
Lee: guiones (/home/claude/kahneman/guion), material de estudio (study), audios (gclean)
     y las actividades por bloque de 2 o 3 clases (actividades_pensar.json, junto a este archivo).
Todas las clases son podcast (audio). Las actividades son ítems propios del temario (tipo «actividad»).
Escribe: curso.json (curso + secciones + lecciones completas), con el mismo formato que armar_contenido.py.
Uso: python3 armar_pensar.py salida.json   (con --parcial arma solo las clases que ya tienen audio, para pruebas)"""
import json, re, subprocess, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from alinear_frases import tiempos

K = pathlib.Path("/home/claude/kahneman")
sal = pathlib.Path(sys.argv[1])
PARCIAL = "--parcial" in sys.argv
CURSO = "pensar"

IDS = ["pr00_intro"] + [f"pr{i:02d}" for i in range(1, 39)] + ["pr39_conclusiones"]
SECCIONES = [
    ("s0", "Para empezar", "Introducción", IDS[0:1]),
    ("s1", "Dos sistemas", "Capítulos 1 a 9", IDS[1:10]),
    ("s2", "Heurísticas y sesgos", "Capítulos 10 a 18", IDS[10:19]),
    ("s3", "Exceso de confianza", "Capítulos 19 a 24", IDS[19:25]),
    ("s4", "Elecciones", "Capítulos 25 a 34", IDS[25:35]),
    ("s5", "Dos yo", "Capítulos 35 a 38", IDS[35:39]),
    ("s6", "Para cerrar", "Conclusiones", IDS[39:40]),
]
UNID = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"]
ESP = {"diez": 10, "once": 11, "doce": 12, "trece": 13, "catorce": 14, "quince": 15, "dieciséis": 16, "diecisiete": 17,
       "dieciocho": 18, "diecinueve": 19, "veinte": 20, "veintiuno": 21, "veintidós": 22, "veintitrés": 23,
       "veinticuatro": 24, "veinticinco": 25, "veintiséis": 26, "veintisiete": 27, "veintiocho": 28,
       "veintinueve": 29, "treinta": 30}
ESP.update({u: i for i, u in enumerate(UNID) if u})
ESP.update({f"treinta y {u}": 30 + i for i, u in enumerate(UNID) if u})


def dur(p):
    return round(float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]).decode()), 2)


def titulo(primera):
    """«Capítulo veintidós. La intuición experta: ¿...?» -> («Capítulo 22», «La intuición experta: ¿...?»)."""
    a, b = primera.strip().split(". ", 1)
    b = b.strip()
    if b.endswith(".") and not re.search(r"\b[A-Z]\.$", b):          # conserva iniciales como «Tom W.»
        b = b[:-1]
    m = re.match(r"Capítulo (.+)", a)
    if m:
        a = f"Capítulo {ESP[m.group(1)]}"
    return a, b


def frases_de(texto):
    """Párrafos -> frases [{t, p}] (corta en . ? ! : seguidos de espacio y mayúscula/«¿¡)."""
    out = []
    for p, par in enumerate([x.strip() for x in texto.split("\n\n") if x.strip()]):
        for f in re.split(r"(?<=[.?!:])\s+(?=[A-ZÁÉÍÓÚÑ¿¡«0-9])", par):
            if f.strip():
                out.append({"t": f.strip(), "p": p})
    return out


lecciones = {}
for sid, stit, ssub, ids in SECCIONES:
    for id_ in ids:
        mp3 = K / "gclean" / f"{id_}.mp3"
        if PARCIAL and not mp3.exists():
            continue
        texto = (K / "guion" / f"{id_}.txt").read_text()
        numero, tit = titulo(texto.split("\n", 1)[0])
        est = json.load(open(K / "study" / f"{id_}.json"))
        L = {"id": id_, "curso_id": CURSO, "seccion_id": sid, "orden": 0, "numero": numero, "titulo": tit,
             "tema": "", "tipo": "audio", "duracion": dur(mp3), "media": {"audio": f"{CURSO}/audio/{id_}.mp3"},
             "transcripcion": frases_de(texto), "conceptos": est["conceptos"], "quiz": est["quiz"],
             "tarjetas": est["flashcards"], "actividad": []}
        for f, s in zip(L["transcripcion"], tiempos(mp3, [f["t"] for f in L["transcripcion"]])):
            f["s"] = s
        lecciones[id_] = L

# Actividades: un ítem propio del temario después de cada bloque de 2 o 3 clases
ACTS = json.load(open(pathlib.Path(__file__).parent / "actividades_pensar.json"))
despues = {a["despues_de"]: a for a in ACTS}
secciones = []
for sid, stit, ssub, ids in SECCIONES:
    lista = []
    for id_ in ids:
        if id_ not in lecciones:
            continue
        lista.append(id_)
        a = despues.get(id_)
        if a:
            lecciones[a["id"]] = {"id": a["id"], "curso_id": CURSO, "seccion_id": sid, "orden": 0, "numero": a["numero"],
                                  "titulo": a["titulo"], "tema": a["tema"], "tipo": "actividad", "duracion": 0, "media": {},
                                  "transcripcion": [], "capitulos": [], "conceptos": [], "quiz": [], "tarjetas": [],
                                  "actividad": a["preguntas"]}
            lista.append(a["id"])
    if lista:
        secciones.append((sid, stit, ssub, lista))
orden = 0
for _, _, _, lista in secciones:
    for id_ in lista:
        orden += 1
        lecciones[id_]["orden"] = orden
if not PARCIAL:
    assert len(lecciones) == len(IDS) + len(ACTS), "faltan clases o alguna actividad apunta a una clase que no existe"
    # ritmo pedido: entre 2 y 3 clases antes de cada actividad
    seguidas = 0
    for _, _, _, lista in secciones:
        for id_ in lista:
            if lecciones[id_]["tipo"] == "actividad":
                assert 2 <= seguidas <= 3, f"{id_}: {seguidas} clases antes de la actividad"
                seguidas = 0
            else:
                seguidas += 1

curso = {
    "id": CURSO, "titulo": "Pensar rápido, pensar despacio", "autor": "Daniel Kahneman",
    "categoria": "Psicología y decisiones", "orden": 2,
    "tapa": {"num": "2", "etq": "Daniel Kahneman · Nobel"},
    "subtitulo": "Los dos sistemas que gobiernan cómo pensamos, dónde se equivocan y cómo decidir mejor, capítulo a capítulo.",
    "descripcion": "Basado en el libro de Daniel Kahneman, premio Nobel de Economía. Cada capítulo trae su clase en audio, "
                   "la transcripción, los conceptos clave, un quiz y tarjetas para tu repaso; cada 2 o 3 clases, una actividad "
                   "para aplicarlo en Repers. Donde la investigación posterior corrigió algo del libro, la clase lo comenta en ese momento.",
    "aprender": ["Distinguir el pensamiento rápido e intuitivo del lento y deliberado, y saber cuándo confiar en cada uno",
                 "Reconocer los sesgos más comunes: anclas, disponibilidad, efecto halo y exceso de confianza",
                 "Hacer planes y pronósticos más realistas con la visión desde fuera y el premortem",
                 "Entender cómo pesan las ganancias, las pérdidas y las probabilidades en tus decisiones",
                 "Usar marcos, opciones por defecto y políticas para decidir mejor en equipo",
                 "Distinguir la experiencia del recuerdo para diseñar mejores productos y una vida mejor"],
    "portada": f"{CURSO}/img/portada.jpg",
    "secciones": [{"id": s, "titulo": t, "sub": u, "lecciones": ids} for s, t, u, ids in secciones],
}
sal.parent.mkdir(parents=True, exist_ok=True)
json.dump({"cursos": [curso], "lecciones": lecciones}, open(sal, "w"), ensure_ascii=False)
tot = sum(l["duracion"] for l in lecciones.values())
print("ok", sal, "lecciones", len(lecciones), "actividades", sum(l["tipo"] == "actividad" for l in lecciones.values()),
      "duración total", round(tot / 60, 1), "min", "frases", sum(len(l["transcripcion"]) for l in lecciones.values()),
      "KB", round(sal.stat().st_size / 1024))
