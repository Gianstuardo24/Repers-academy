"""Inicio de cada frase en un audio de voz sintética, sin servicios externos.
Detecta pausas por energía y elige, con programación dinámica, qué pausas separan frases:
la duración hablada de cada frase debe calzar con su número de sílabas, y las pausas largas
son mejores candidatas a fin de frase que las cortas (comas).
Uso como módulo: tiempos(mp3, frases) -> [inicio_seg por frase]"""
import re, subprocess, numpy as np

SR = 16000


def audio(p):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768


def silabas(t):
    t = t.lower()
    t = re.sub(r"\d+", lambda m: " x" * max(2, len(m.group())), t)          # cifras: aprox. 2 sílabas por dígito
    return max(1, len(re.findall(r"[aeiouáéíóúü]+", t)))


def pausas(x, min_dur=0.14):
    hop, win = 160, 400                                                     # 10 ms / 25 ms
    n = 1 + (len(x) - win) // hop
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    e = 10 * np.log10(np.mean(x[idx] ** 2, axis=1) + 1e-10)
    ref = np.percentile(e, 95)
    sil = e < ref - 32
    out, i = [], 0
    while i < n:
        if sil[i]:
            j = i
            while j < n and sil[j]:
                j += 1
            a, b = i * hop / SR, (j * hop + win) / SR
            if b - a >= min_dur:
                out.append((a, b))
            i = j
        else:
            i += 1
    return out, len(x) / SR


def tiempos(mp3, frases):
    x = audio(mp3)
    P, D = pausas(x)
    # bordes: inicio de voz tras el silencio inicial y fin de voz
    ini = P[0][1] if P and P[0][0] < 0.05 else 0.0
    fin = P[-1][0] if P and P[-1][1] > D - 0.05 else D
    cand = [(a, b) for a, b in P if a > ini + 0.2 and b < fin - 0.2]      # pausas interiores
    M, N = len(cand), len(frases)
    S = [silabas(f) for f in frases]
    habla = (fin - ini) - sum(b - a for a, b in cand) * 0.6                 # parte de las pausas son de comas
    rate = habla / sum(S)
    # nodos: 0 = inicio; 1..M = pausas; M+1 = fin. Tiempo de voz entre nodos u<v:
    ends = [ini] + [a for a, b in cand] + [fin]                            # donde termina la voz al llegar al nodo
    starts = [ini] + [b for a, b in cand] + [fin]                          # donde arranca la voz al salir del nodo
    plen = [0.0] + [b - a for a, b in cand] + [0.0]
    INF = 1e18
    cost = np.full((N + 1, M + 2), INF)
    back = np.zeros((N + 1, M + 2), int)
    cost[0][0] = 0
    for k in range(1, N + 1):
        esp = rate * S[k - 1]
        last = k == N
        for v in ([M + 1] if last else range(1, M + 1)):
            best, bu = INF, 0
            for u in range(0, v):
                if cost[k - 1][u] >= INF:
                    continue
                d = ends[v] - starts[u]
                if d <= 0:
                    continue
                c = cost[k - 1][u] + (d - esp) ** 2 / (0.35 * esp + 0.3) - (0 if last else 2.2 * min(plen[v], 0.9))
                if c < best:
                    best, bu = c, u
                if d > esp * 3 + 4:                                         # demasiado lejos: cortar la búsqueda
                    pass
            cost[k][v], back[k][v] = best, bu
    # reconstruir
    v, ruta = M + 1, []
    for k in range(N, 0, -1):
        u = back[k][v]
        ruta.append(u)
        v = u
    ruta.reverse()                                                          # nodo de partida de cada frase
    return [round(max(0.0, starts[u] - 0.04), 2) for u in ruta]
