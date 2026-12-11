-- Repers.academy · v2: actividad de cada clase.
-- Las respuestas se cifran en el navegador de cada persona antes de guardarse: aquí solo llega texto cifrado.
-- Cada persona decide, respuesta por respuesta, si la comparte con el equipo; solo entonces se guarda también en texto abierto.
-- Todo es nuevo: no cambia las tablas ni los datos que ya existen.

-- 1. Preguntas de la actividad en cada clase
alter table public.academia_lecciones add column if not exists actividad jsonb not null default '[]';

create or replace view public.academia_lecciones_lista with (security_invoker = true) as
  select id, curso_id, seccion_id, orden, numero, titulo, tema, tipo, duracion,
         jsonb_array_length(tarjetas) as ntarjetas, jsonb_array_length(actividad) as nactividad
  from public.academia_lecciones;
revoke all on public.academia_lecciones_lista from anon;

-- 2. Contraseña temporal: quien recibe una contraseña del administrador elige la suya al entrar
alter table public.academia_perfiles add column if not exists clave_temporal boolean not null default false;
grant update (clave_temporal) on public.academia_perfiles to authenticated;

-- 3. Llave de cada persona, sellada con su contraseña (PBKDF2-SHA256 y AES-GCM, en el navegador).
--    Aquí nunca llega la llave abierta ni la contraseña. «prueba» es un texto cifrado con la llave, para comprobarla.
create table if not exists public.academia_llaves (
  usuario uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  sal text not null,
  iv text not null,
  sellada text not null,
  iteraciones int not null default 310000,
  prueba text,
  actualizado timestamptz not null default now()
);

-- 4. Respuestas: siempre cifradas; con texto abierto solo si la persona la comparte
create table if not exists public.academia_respuestas (
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  leccion_id text not null references public.academia_lecciones(id) on delete cascade,
  pregunta int not null check (pregunta between 0 and 49),
  cifrada text not null check (length(cifrada) <= 40000),
  compartida boolean not null default false,
  texto text check (texto is null or length(texto) <= 8000),
  actualizado timestamptz not null default now(),
  primary key (usuario, leccion_id, pregunta),
  constraint academia_respuestas_abierta_solo_si_compartida check (compartida = (texto is not null))
);
create index if not exists academia_respuestas_compartidas on public.academia_respuestas (leccion_id) where compartida;

alter table public.academia_llaves enable row level security;
alter table public.academia_respuestas enable row level security;

-- llaves: cada uno solo la suya
create policy academia_llaves_propia on public.academia_llaves for all to authenticated
  using (usuario = auth.uid()) with check (usuario = auth.uid() and public.academia_es_miembro());

-- respuestas: las propias, completas; de los demás, solo las que compartieron. Nadie, tampoco el admin, lee las privadas.
create policy academia_respuestas_propias on public.academia_respuestas for all to authenticated
  using (usuario = auth.uid()) with check (usuario = auth.uid() and public.academia_es_miembro());
create policy academia_respuestas_equipo on public.academia_respuestas for select to authenticated
  using (compartida and public.academia_es_miembro());

revoke all on public.academia_llaves, public.academia_respuestas from anon;
