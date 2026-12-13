-- Llave de carga temporal: permite subir audios y videos sin sesión de administrador.
-- Solo se guarda la huella (SHA-256) de la llave, nunca la llave. Vence sola y se puede revocar:
--   update public.academia_llaves_carga set revocada = true;
create table if not exists public.academia_llaves_carga (
  huella   text primary key,
  nota     text not null default '',
  creada   timestamptz not null default now(),
  expira   timestamptz not null,
  revocada boolean not null default false
);
alter table public.academia_llaves_carga enable row level security;   -- sin políticas: solo el servidor la lee
revoke all on public.academia_llaves_carga from anon, authenticated;
