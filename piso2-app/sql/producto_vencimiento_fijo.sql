-- Fecha de vencimiento FIJA por producto (para packs de temporada, ej: verano).
-- Si un producto tiene vencimiento_fijo, todo pack vendido de ese producto vence
-- en esa fecha (fin del día), sin importar cuándo se compre o empiece — ignora la
-- regla normal (30 días desde la 1ª clase, tope 60 desde la compra).
-- NULL = comportamiento normal.
alter table productos add column if not exists vencimiento_fijo date;

-- Para la temporada de verano: los packs de verano valen hasta el 28/02/2027.
-- (Descomentá/ajustá si querés aplicarlo de una a los productos de verano.)
-- update productos set vencimiento_fijo = '2027-02-28'
--   where nombre ilike '%verano%';
