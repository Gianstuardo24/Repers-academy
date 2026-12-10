-- Repers.academy · tablas propias (prefijo academia_), separadas de lo que ya existe en el proyecto.
-- Seguridad: solo integrantes (con perfil) leen el contenido; cada uno ve y escribe solo su progreso,
-- su repaso y sus quiz; el administrador ve el avance de todos, nunca las respuestas.

create table if not exists public.academia_perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  usuario text unique not null check (usuario ~ '^[a-z0-9._-]{3,30}$'),
  nombre text not null default '',
  rol text not null default 'integrante' check (rol in ('admin', 'integrante')),
  creado timestamptz not null default now()
);

create table if not exists public.academia_cursos (
  id text primary key,
  titulo text not null,
  autor text,
  categoria text,
  subtitulo text,
  descripcion text,
  aprender jsonb not null default '[]',
  portada text,
  secciones jsonb not null default '[]',
  orden int not null default 1,
  publicado boolean not null default true
);

create table if not exists public.academia_lecciones (
  id text primary key,
  curso_id text not null references public.academia_cursos(id) on delete cascade,
  seccion_id text,
  orden int not null,
  numero text,
  titulo text not null,
  tema text,
  tipo text not null check (tipo in ('video', 'audio')),
  duracion numeric not null,
  media jsonb not null default '{}',
  transcripcion jsonb not null default '[]',
  capitulos jsonb not null default '[]',
  conceptos jsonb not null default '[]',
  quiz jsonb not null default '[]',
  tarjetas jsonb not null default '[]'
);

create or replace view public.academia_lecciones_lista with (security_invoker = true) as
  select id, curso_id, seccion_id, orden, numero, titulo, tema, tipo, duracion, jsonb_array_length(tarjetas) as ntarjetas
  from public.academia_lecciones;

create table if not exists public.academia_progreso (
  usuario uuid not null references auth.users(id) on delete cascade,
  leccion_id text not null references public.academia_lecciones(id) on delete cascade,
  segundos numeric not null default 0,
  completada boolean not null default false,
  actualizado timestamptz not null default now(),
  primary key (usuario, leccion_id)
);

create table if not exists public.academia_repaso (
  usuario uuid not null references auth.users(id) on delete cascade,
  tarjeta_id text not null,
  leccion_id text not null references public.academia_lecciones(id) on delete cascade,
  caja int not null default 0,
  vence date not null default current_date,
  veces int not null default 0,
  actualizado timestamptz not null default now(),
  primary key (usuario, tarjeta_id)
);

create table if not exists public.academia_quiz (
  id bigint generated always as identity primary key,
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  leccion_id text not null references public.academia_lecciones(id) on delete cascade,
  puntaje int not null,
  total int not null,
  creado timestamptz not null default now()
);

create or replace function public.academia_es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.academia_perfiles where id = auth.uid());
$$;

create or replace function public.academia_es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.academia_perfiles where id = auth.uid() and rol = 'admin');
$$;

revoke execute on function public.academia_es_miembro() from anon;
revoke execute on function public.academia_es_admin() from anon;

alter table public.academia_perfiles enable row level security;
alter table public.academia_cursos enable row level security;
alter table public.academia_lecciones enable row level security;
alter table public.academia_progreso enable row level security;
alter table public.academia_repaso enable row level security;
alter table public.academia_quiz enable row level security;

-- perfiles: los integrantes ven nombres del equipo; cada uno solo cambia su nombre (el rol lo cambia el admin por la función del servidor)
create policy academia_perfiles_leer on public.academia_perfiles for select to authenticated using (public.academia_es_miembro());
create policy academia_perfiles_nombre on public.academia_perfiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.academia_perfiles from anon, authenticated;
grant update (nombre) on public.academia_perfiles to authenticated;

-- contenido: solo integrantes
create policy academia_cursos_leer on public.academia_cursos for select to authenticated using (public.academia_es_miembro());
create policy academia_lecciones_leer on public.academia_lecciones for select to authenticated using (public.academia_es_miembro());
revoke insert, update, delete on public.academia_cursos, public.academia_lecciones from anon, authenticated;

-- progreso: propio; el admin lo puede leer (para ver el avance del equipo)
create policy academia_progreso_propio on public.academia_progreso for all to authenticated
  using (usuario = auth.uid()) with check (usuario = auth.uid() and public.academia_es_miembro());
create policy academia_progreso_admin on public.academia_progreso for select to authenticated using (public.academia_es_admin());

-- repaso y quiz: solo de cada uno
create policy academia_repaso_propio on public.academia_repaso for all to authenticated
  using (usuario = auth.uid()) with check (usuario = auth.uid() and public.academia_es_miembro());
create policy academia_quiz_propio on public.academia_quiz for all to authenticated
  using (usuario = auth.uid()) with check (usuario = auth.uid() and public.academia_es_miembro());

revoke all on public.academia_perfiles, public.academia_cursos, public.academia_lecciones,
  public.academia_progreso, public.academia_repaso, public.academia_quiz from anon;
revoke all on public.academia_lecciones_lista from anon;

-- Los videos y audios no van en este proyecto: se guardan en Cloudflare R2 y la web pide enlaces temporales (función academia-media).
