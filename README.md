# Repers.academy

La academia del equipo Repers: cursos con clases en video o audio, transcripción que sigue la voz, conceptos, quiz, tarjetas de repaso y progreso por persona.

## Cómo está armada

| Parte | Dónde vive |
|---|---|
| Esta web (HTML, CSS y JS, sin compilar) | GitHub Pages, desde este repo |
| Cuentas, progreso y textos de los cursos | Supabase, proyecto «Cerebro Repers», tablas `academia_*` |
| Videos y audios | Cloudflare R2, bucket `repers-academy` (privado; la web pide enlaces temporales). **Tope de 8 GB en el código** (lo gratis es 10 GB): nunca se cobra. |

- `supabase/migraciones/`: tablas y reglas de seguridad (cada integrante ve solo lo suyo; el administrador ve el avance, no las respuestas).
- `supabase/funciones/`: entrar con usuario (`academia-entrar`), administración del equipo e importación de contenido (`academia-admin`), enlaces a videos (`academia-media`) y primer administrador (`academia-inicio`).
- `herramientas/`: armar el contenido de un curso, alinear la transcripción con el audio, cortar los videos en partes para la web y probar la web de punta a punta.

## Probar en el computador

```bash
python3 -m http.server 8000
```

Luego abre `http://localhost:8000/?prueba` (modo de prueba: necesita la carpeta `dev/` con el contenido, que no se sube al repo).
