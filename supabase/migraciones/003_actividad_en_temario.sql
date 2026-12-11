-- Repers.academy · las actividades pasan a ser ítems propios del temario (cada 2 o 3 clases), como en Udemy.
-- Una actividad es una fila de academia_lecciones con tipo «actividad»: sin audio ni video, solo sus preguntas.
alter table public.academia_lecciones drop constraint if exists academia_lecciones_tipo_check;
alter table public.academia_lecciones add constraint academia_lecciones_tipo_check check (tipo in ('video', 'audio', 'actividad'));
