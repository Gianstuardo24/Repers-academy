"""Genera el SQL para cargar el curso en Supabase (tablas academia_*), en archivos de tamaño manejable.
Uso: python3 sql_contenido.py curso.json carpeta_salida"""
import json, sys, pathlib

c = json.load(open(sys.argv[1]))
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
J = lambda v: "$j$" + json.dumps(v, ensure_ascii=False) + "$j$::jsonb"
T = lambda v: "null" if v is None else "$t$" + str(v) + "$t$"
for v in json.dumps(c, ensure_ascii=False).split("$j$")[1:] + json.dumps(c, ensure_ascii=False).split("$t$")[1:]:
    raise SystemExit("el contenido trae un delimitador $j$/$t$")

cur = c["cursos"][0]
# «tapa» (número y etiqueta de la portada del curso) existe desde la migración 004
tc, tv, tu = (", tapa", f", {J(cur['tapa'])}", ", tapa = excluded.tapa") if cur.get("tapa") else ("", "", "")
sql = [f"""insert into public.academia_cursos (id, titulo, autor, categoria, subtitulo, descripcion, aprender, portada, secciones, orden, publicado{tc})
values ({T(cur['id'])}, {T(cur['titulo'])}, {T(cur['autor'])}, {T(cur['categoria'])}, {T(cur['subtitulo'])}, {T(cur['descripcion'])},
 {J(cur['aprender'])}, {T(cur['portada'])}, {J(cur['secciones'])}, {cur['orden']}, true{tv})
on conflict (id) do update set titulo = excluded.titulo, autor = excluded.autor, categoria = excluded.categoria, subtitulo = excluded.subtitulo,
 descripcion = excluded.descripcion, aprender = excluded.aprender, portada = excluded.portada, secciones = excluded.secciones, orden = excluded.orden{tu};"""]
(out / "00_curso.sql").write_text("\n".join(sql) + "\n")

COLS = ["id", "curso_id", "seccion_id", "orden", "numero", "titulo", "tema", "tipo", "duracion", "media", "transcripcion", "capitulos", "conceptos", "quiz", "tarjetas", "actividad"]
JS = {"media", "transcripcion", "capitulos", "conceptos", "quiz", "tarjetas", "actividad"}
lote, n, tam = [], 1, 0
for L in sorted(c["lecciones"].values(), key=lambda l: l["orden"]):
    L.setdefault("capitulos", []); L.setdefault("actividad", [])
    vals = []
    for k in COLS:
        v = L.get(k)
        vals.append(J(v) if k in JS else (str(v) if isinstance(v, (int, float)) else T(v)))
    s = (f"insert into public.academia_lecciones ({', '.join(COLS)}) values ({', '.join(vals)})\n"
         f"on conflict (id) do update set {', '.join(f'{k} = excluded.{k}' for k in COLS[1:])};")
    lote.append(s); tam += len(s.encode())
    if tam > 180_000:
        (out / f"{n:02d}_lecciones.sql").write_text("\n".join(lote) + "\n"); n += 1; lote, tam = [], 0
if lote:
    (out / f"{n:02d}_lecciones.sql").write_text("\n".join(lote) + "\n")
for f in sorted(out.glob("*.sql")):
    print(f.name, round(f.stat().st_size / 1024), "KB")
