-- ============================================================================
-- Piso 2 On Tour — "promover" un participante seleccionado al módulo que le toca:
--   · La Liga (beca / media beca / formación) → se le crea cuenta de alumno 2M
--     y la inscripción en el lanzamiento activo de La Liga.
--   · Talents → se le crea la cuenta de talento y se le manda el mail para que
--     complete su perfil y firme el acuerdo.
-- Marcamos cada participante para no promoverlo dos veces y dejar registro de
-- quién quedó enganchado a cada módulo.
-- Correr una vez en el SQL Editor de Supabase.
-- ============================================================================
alter table public.audicion_participantes
    add column if not exists promovido_liga   boolean not null default false,
    add column if not exists promovido_talent boolean not null default false;
