"""Suma la actividad de cada capítulo (6 preguntas con ayuda) al curso y genera el SQL para cargarla en Supabase.
Uso: python3 sumar_actividad.py curso.json carpeta_preguntas salida.sql
- curso.json: el archivo que arma armar_contenido.py (se actualiza en su lugar).
- carpeta_preguntas: un <id>.json por clase, con {"preguntas": [{"q": ..., "ayuda": ...}]}.
- salida.sql: UPDATE de la columna «actividad» de cada clase, listo para el editor SQL de Supabase."""
import json, sys, pathlib

curso_p, preg_dir, sal = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
c = json.load(open(curso_p))
sql, total = [], 0
for id_, L in sorted(c["lecciones"].items(), key=lambda kv: kv[1]["orden"]):
    p = preg_dir / f"{id_}.json"
    preguntas = json.load(open(p))["preguntas"] if p.exists() else []
    act = [{"q": q["q"].strip(), "ayuda": (q.get("ayuda") or "").strip()} for q in preguntas if q.get("q", "").strip()]
    L["actividad"] = act
    total += len(act)
    j = json.dumps(act, ensure_ascii=False)
    if "$j$" in j:
        raise SystemExit(f"{id_}: el texto trae el delimitador $j$")
    sql.append(f"update public.academia_lecciones set actividad = $j${j}$j$::jsonb where id = '{id_}';")
json.dump(c, open(curso_p, "w"), ensure_ascii=False)
sal.write_text("\n".join(sql) + "\n")
print(f"{len(sql)} clases, {total} preguntas -> {sal} ({round(sal.stat().st_size / 1024)} KB)")
