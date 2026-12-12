-- Portada de cada curso (número grande y etiqueta), para tener más de un curso en la academia.
-- No cambia nada de lo que ya se ve: «La disciplina de emprender» queda con su portada de siempre.
alter table public.academia_cursos add column if not exists tapa jsonb;
update public.academia_cursos set tapa = '{"num": "24", "etq": "Bill Aulet · MIT"}'::jsonb where id = 'disciplina' and tapa is null;
