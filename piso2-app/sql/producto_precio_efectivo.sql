-- Precio efectivo (informativo) por producto.
-- La web SIEMPRE vende al precio de transferencia (columna `precio`).
-- `precio_efectivo` es solo de referencia (lo cobra recepción en mano).
-- Vacío/null = no se muestra referencia de efectivo.
alter table productos add column if not exists precio_efectivo numeric;
