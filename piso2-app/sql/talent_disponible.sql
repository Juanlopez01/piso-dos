-- Talent: disponibilidad del talento ("disponible ahora o no").
-- Lo controlan el admin (panel) y el propio talento (Mi Perfil). La vitrina lo
-- muestra como cartelito y permite filtrar por disponibles.
alter table talent_perfiles add column if not exists disponible boolean not null default true;
alter table talentos       add column if not exists disponible boolean not null default true;

-- La nacionalidad ya existe en talent_perfiles; la sumamos también a los talentos
-- curados para poder mostrarla/filtrarla de forma uniforme.
alter table talentos add column if not exists nacionalidad text;
