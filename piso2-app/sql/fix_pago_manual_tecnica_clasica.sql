-- ==========================================================================
-- FIX: pago manual de TECNICA CLASICA a Sol Pereyra
-- El pago fue anotado manualmente en caja (caja_movimientos) pero la clase
-- quedó sin marcar como pagada (pagado_profe = false) porque la app lo
-- bloqueaba. Este script marca la clase como pagada.
-- ==========================================================================

-- PASO 1: Encontrar la clase sin pagar.
SELECT c.id, c.nombre, c.inicio, c.pagado_profe, c.valor_acuerdo,
       p.nombre_completo AS profesor
FROM clases c
JOIN profiles p ON p.id = c.profesor_id
WHERE c.nombre ILIKE '%tecnica clasica%'
  AND p.nombre_completo ILIKE '%sol%pereyra%'
  AND c.pagado_profe = false
ORDER BY c.inicio DESC;

-- PASO 2: Verificar que el egreso ya existe en caja.
SELECT id, concepto, monto, metodo_pago, tipo, created_at
FROM caja_movimientos
WHERE (concepto ILIKE '%sol%pereyra%' OR concepto ILIKE '%tecnica clasica%')
  AND tipo = 'egreso'
ORDER BY created_at DESC
LIMIT 10;

-- PASO 3: Marcar la clase como pagada.
-- ⚠️ Reemplazá '<ID_DE_LA_CLASE>' con el id del PASO 1 y descomentá.
--
-- UPDATE clases
-- SET pagado_profe = true
-- WHERE id = '<ID_DE_LA_CLASE>'
--   AND pagado_profe = false;
