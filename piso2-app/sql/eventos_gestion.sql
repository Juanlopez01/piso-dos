-- ============================================================================
-- Permiso aditivo de GESTIÓN DE EVENTOS (PISO2E), sin cambiar el rol.
--   Da escritura total de Eventos (igual que un 'jefe_sala'): crear/editar
--   funciones, entradas, precios, invitados, equipo, ficha técnica, check-in.
--   NO da los números ($ recaudado / liquidación): eso sigue siendo admin_finanzas.
--   Se lo activa el admin desde /usuarios. Sirve para darle gestión de Eventos
--   a alguien que además es alumno/profe sin sacarle su rol (ej. Tiziana).
-- ============================================================================
alter table profiles add column if not exists eventos_gestion boolean not null default false;
