-- ==========================================================================
-- FIX: pago manual de TECNICA CLASICA a Sol Pereyra
-- El pago fue registrado manualmente (pagado_profe = true) pero sin el
-- egreso correspondiente en caja_movimientos. Este script resetea la clase
-- para que se pueda re-registrar correctamente desde la app.
-- ==========================================================================

-- PASO 1: Encontrar la clase. Corré esto primero para verificar cuál es.
SELECT c.id, c.nombre, c.inicio, c.pagado_profe, c.valor_acuerdo,
       p.nombre_completo AS profesor
FROM clases c
JOIN profiles p ON p.id = c.profesor_id
WHERE c.nombre ILIKE '%tecnica clasica%'
  AND p.nombre_completo ILIKE '%sol%pereyra%'
  AND c.pagado_profe = true
ORDER BY c.inicio DESC;

-- PASO 2: Verificar si existe un egreso en caja para ese pago.
-- Si no devuelve nada, confirma que el pago fue solo manual en la clase.
SELECT *
FROM caja_movimientos
WHERE concepto ILIKE '%sol%pereyra%'
  AND concepto ILIKE '%tecnica clasica%'
  AND tipo = 'egreso'
ORDER BY created_at DESC;

-- PASO 3: Si el PASO 2 no devolvió nada (no hay egreso en caja),
-- resetear pagado_profe para que se re-registre desde la app.
-- ⚠️ DESCOMENTAR SOLO DESPUÉS DE VERIFICAR LOS PASOS 1 Y 2.
--
-- UPDATE clases
-- SET pagado_profe = false
-- WHERE id = '<ID_DE_LA_CLASE_DEL_PASO_1>'
--   AND pagado_profe = true;
