"""Corta el video maestro en partes livianas para la web (cada una < 32 MiB) y escribe partes.json.
Uso: python3 partes_web.py maestro.mp4 carpeta_salida corte1,corte2,... [alto=1080] [kbps_video=1700]
Elige los cortes en pausas de la voz (marcas por palabra) para que el salto entre partes no se note."""
import json, subprocess, sys, pathlib, re

maestro, sal = sys.argv[1], pathlib.Path(sys.argv[2])
cortes = [float(x) for x in sys.argv[3].split(",") if x]
alto = int(sys.argv[4]) if len(sys.argv) > 4 else 1080
kv = int(sys.argv[5]) if len(sys.argv) > 5 else 1700
sal.mkdir(parents=True, exist_ok=True)


def dur(p):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]).decode())


D = dur(maestro)
# los cortes van en pausas de la voz (se eligen con las marcas por palabra) y, si se puede, en un corte de escena
puntos = [0.0] + [round(round(c * 30) / 30, 3) for c in cortes] + [D]
partes = []
for i in range(len(puntos) - 1):
    s, e = puntos[i], puntos[i + 1]
    out = sal / f"p{i}.mp4"
    vf = f"scale=-2:{alto}:flags=lanczos" if alto != 1080 else "null"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{s:.3f}", "-i", maestro, "-t", f"{e - s:.3f}",
                    "-vf", vf, "-c:v", "libx264", "-preset", "medium", "-tune", "animation", "-profile:v", "high",
                    "-crf", "21", "-maxrate", f"{kv}k", "-bufsize", f"{kv * 2}k", "-g", "60", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart", str(out)], check=True)
    d = dur(str(out))
    mb = out.stat().st_size / 2 ** 20
    partes.append({"u": out.name, "s": round(s, 3), "d": round(d, 3), "mib": round(mb, 2)})
    print(f"p{i}: {s:.2f} -> {e:.2f}  ({d:.2f} s, {mb:.1f} MiB)", flush=True)
json.dump(partes, open(sal / "partes.json", "w"), indent=1)
print("cortes:", puntos)
