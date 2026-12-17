-- ============================================================================
-- FIX · La Liga 2027 — el bloqueo por mora solo debe correr DENTRO del rango de
-- cuotas (marzo a diciembre 2027). La versión anterior bloqueaba por la cuota del
-- MES ACTUAL sin chequear el rango, así que en diciembre 2026 bloqueó a TODAS las
-- inscripciones por una "Cuota 12/2026 impaga" que no existe (las cuotas arrancan
-- en marzo 2027). Esto re-crea la función con el guard de rango.
--
-- Correr una vez en el SQL Editor. Reemplaza la función; el cron sigue igual.
-- ============================================================================
create or replace function public.liga27_bloquear_morosos()
returns void language plpgsql security definer as $$
declare
    v_mes  int := extract(month from now());
    v_anio int := extract(year  from now());
begin
    -- Las cuotas van de MARZO a DICIEMBRE 2027. Fuera de ese rango no hay cuota
    -- vencida: no se bloquea a nadie (evita bloqueos fantasma por meses sin cuota).
    if not (v_anio = 2027 and v_mes between 3 and 12) then
        return;
    end if;

    update public.liga27_inscripciones i
       set estado = 'bloqueado',
           bloqueado_motivo = 'Cuota ' || v_mes || '/' || v_anio || ' impaga'
     where i.estado = 'aprobado'
       and not exists (
            select 1 from public.liga27_pagos p
             where p.inscripcion_id = i.id
               and p.concepto = 'cuota'
               and p.mes = v_mes and p.anio = v_anio
               and p.estado = 'pagado'
       );
end $$;
