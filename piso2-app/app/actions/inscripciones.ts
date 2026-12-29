'use server'

import { createClient } from '@/utils/supabase/server-helper'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { crearAlumnoDesdeRecepcionAction } from './usuarios'
import { sincronizarCreditosDePacks } from './_creditos'
import { assertCupoPackDisponible } from './_cupo-pack'

// 🚀 CLIENTE DIOS: Bypassea los escudos de seguridad (RLS)
const getAdminClient = () => {
    return createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
    )
}

// ============================================================================
// VIGENCIA DE PACKS: el reloj arranca en la PRIMERA clase que se usa (no en la
// compra). Vence a los 30 días de esa primera clase, pero NUNCA más de 60 días
// desde la compra (tope, por si nunca la usan o arrancan muy tarde).
// ============================================================================
const _DIA = 24 * 60 * 60 * 1000
// Si el producto tiene vencimiento_fijo (fecha de temporada, ej: verano), ese día
// (fin del día, hora Argentina) manda y se ignora la regla 30/60. Si no, vence a
// los 30 días de la 1ª clase, con tope 60 desde la compra.
function finDelDiaAR(fechaDate: string): string {
    return new Date(`${fechaDate}T23:59:59-03:00`).toISOString()
}
function calcVencimientoPack(fechaCompraISO: string, claseInicioISO: string, vencimientoFijo?: string | null): string {
    if (vencimientoFijo) return finDelDiaAR(vencimientoFijo)
    const tope = new Date(fechaCompraISO).getTime() + 60 * _DIA
    const desdeClase = new Date(claseInicioISO).getTime() + 30 * _DIA
    return new Date(Math.min(tope, desdeClase)).toISOString()
}
// Fecha de vencimiento "sin usar": el tope de 60 días desde la compra (o la fecha fija).
function vencimientoTope(fechaCompraISO: string, vencimientoFijo?: string | null): string {
    if (vencimientoFijo) return finDelDiaAR(vencimientoFijo)
    return new Date(new Date(fechaCompraISO).getTime() + 60 * _DIA).toISOString()
}
// Chequeo previo a vender un pack: ¿el alumno YA tiene un pack activo de ese
// tipo, o un saldo pendiente en esta clase? Sirve para avisarle a la recep que
// quizás tiene que COBRAR EL SALDO ("Adeuda") en vez de venderle otro pack
// (evita duplicados como el de Juana: seña + pack entero = doble cobro).
export async function checkAlumnoPackActivoAction(userId: string, claseId: string, productoId: string | null) {
    if (!userId) return { success: true as const, packActivo: null, saldoPendiente: 0 }
    const admin = getAdminClient()

    let prodTipo: string | null = null
    if (productoId) {
        const { data: prod } = await admin.from('productos').select('tipo_clase').eq('id', productoId).maybeSingle()
        prodTipo = prod?.tipo_clase ?? null
    }

    // Packs activos con crédito (del mismo tipo si sabemos el producto).
    let q = admin.from('alumno_packs')
        .select('creditos_restantes, tipo_clase')
        .eq('user_id', userId).eq('estado', 'activo').gt('creditos_restantes', 0)
    if (prodTipo) q = q.eq('tipo_clase', prodTipo)
    const { data: packs } = await q
    const cantidadPacks = (packs || []).length
    const creditos = (packs || []).reduce((a: number, p: any) => a + Number(p.creditos_restantes || 0), 0)

    // Saldo pendiente en ESTA clase (seña sin terminar de pagar).
    let saldoPendiente = 0
    if (claseId) {
        const { data: inscs } = await admin.from('inscripciones')
            .select('saldo_pendiente').eq('user_id', userId).eq('clase_id', claseId).gt('saldo_pendiente', 0)
        saldoPendiente = (inscs || []).reduce((a: number, i: any) => a + Number(i.saldo_pendiente || 0), 0)
    }

    return {
        success: true as const,
        packActivo: cantidadPacks > 0 ? { cantidadPacks, creditos } : null,
        saldoPendiente,
    }
}

// Arranca (o corrige) la vigencia de un pack en su PRIMERA clase usada.
// Toma siempre la clase más antigua entre: la que se está reservando ahora, la
// que ya estaba registrada, y cualquier clase ya inscripta con este pack. Así,
// conversiones (suelta→pack) o reservas fuera de orden no corren el vencimiento.
async function iniciarVigenciaPack(admin: any, packId: string | null | undefined, claseInicioISO: string | null | undefined) {
    if (!packId) return
    const { data: pk } = await admin.from('alumno_packs').select('fecha_compra, fecha_primera_asistencia, producto:productos(vencimiento_fijo)').eq('id', packId).maybeSingle()
    if (!pk) return
    const vencFijo = (Array.isArray(pk.producto) ? pk.producto[0] : pk.producto)?.vencimiento_fijo || null

    const candidatos: number[] = []
    if (claseInicioISO) candidatos.push(new Date(claseInicioISO).getTime())
    if (pk.fecha_primera_asistencia) candidatos.push(new Date(pk.fecha_primera_asistencia).getTime())
    const { data: insc } = await admin.from('inscripciones').select('clase:clases(inicio)').eq('pack_usado_id', packId)
    for (const i of (insc || []) as any[]) {
        const c = Array.isArray(i.clase) ? i.clase[0] : i.clase
        if (c?.inicio) candidatos.push(new Date(c.inicio).getTime())
    }
    if (!candidatos.length) return

    const minMs = Math.min(...candidatos)
    // Ya está en el mínimo → nada que hacer.
    if (pk.fecha_primera_asistencia && new Date(pk.fecha_primera_asistencia).getTime() === minMs) return

    const primera = new Date(minMs).toISOString()
    await admin.from('alumno_packs').update({
        fecha_primera_asistencia: primera,
        fecha_vencimiento: calcVencimientoPack(pk.fecha_compra || new Date().toISOString(), primera, vencFijo),
    }).eq('id', packId)
}

export async function toggleAsistenciaAction(inscripcionId: string, presente: boolean) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { success: false, error: 'No autorizado' }

    const { error } = await supabaseAdmin.from('inscripciones').update({ presente }).eq('id', inscripcionId)
    if (error) return { success: false, error: error.message }
    return { success: true }
}

export async function setEstadoAsistenciaAction(inscripcionId: string, estado: 'presente' | 'ausente' | 'media_falta' | 'justificada' | 'saf') {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { success: false, error: 'No autorizado' }

    const esPresente = estado === 'presente';

    const { data, error } = await supabaseAdmin.from('inscripciones').update({
        estado_asistencia: estado,
        presente: esPresente
    }).eq('id', inscripcionId).select()

    if (error) return { success: false, error: error.message }
    if (!data || data.length === 0) return { success: false, error: 'La base de datos ignoró el cambio' }

    return { success: true }
}

export async function eliminarInscripcionAction(inscripcionId: string) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { success: false, error: 'No autorizado' }

    const { data: inscripcionData, error: errInsc } = await supabaseAdmin
        .from('inscripciones')
        .select(`
            user_id,
            modalidad,
            pack_usado_id,
            clase:clases (
                nombre,
                tipo_clase,
                es_combinable,
                profesor:profiles!clases_profesor_id_fkey(nombre_completo)
            )
        `)
        .eq('id', inscripcionId)
        .single()

    if (errInsc || !inscripcionData) return { success: false, error: 'No se encontró la inscripción' }

    const inscripcion = inscripcionData as any;
    const claseInfo = Array.isArray(inscripcion.clase) ? inscripcion.clase[0] : inscripcion.clase;

    const tipoClaseStr = (claseInfo.tipo_clase || '').toLowerCase();
    const esExclusiva = claseInfo.es_combinable === false || tipoClaseStr === 'exclusivo';

    // 1. Borramos la inscripción primero
    const { error: errDelete } = await supabaseAdmin.from('inscripciones').delete().eq('id', inscripcionId)
    if (errDelete) return { success: false, error: 'Error al cancelar la reserva' }

    // 2. Lógica de devolución de crédito
    if (inscripcion.user_id && (inscripcion.modalidad === 'Crédito' || inscripcion.modalidad === 'Pack' || inscripcion.modalidad === 'Pase Exclusivo' || inscripcion.modalidad === 'Pase Exclusivo (Pack)')) {

        if (esExclusiva) {
            // =================================================================
            // 🚀 DEVOLUCIÓN DE EXCLUSIVAS
            // =================================================================
            const profeObj: any = claseInfo.profesor;
            const nombreProfe = Array.isArray(profeObj) ? profeObj[0]?.nombre_completo : (profeObj?.nombre_completo || 'Staff');
            // La referencia REAL del pase sale del producto del pack usado. Reconstruirla
            // desde el nombre de la clase falla si la clase se renombró después de la compra
            // (ej: "Jazz Contempo" -> "Jazz Contemporáneo"), y el crédito no vuelve.
            let llavePase = `${claseInfo.nombre}-${nombreProfe}-${claseInfo.tipo_clase}`; // fallback
            let packRefilleado = false;

            if (inscripcion.pack_usado_id) {
                const { data: pk } = await supabaseAdmin.from('alumno_packs')
                    .select('id, creditos_restantes, producto:productos(pase_referencia)')
                    .eq('id', inscripcion.pack_usado_id)
                    .maybeSingle();
                if (pk) {
                    const prod: any = Array.isArray(pk.producto) ? pk.producto[0] : pk.producto;
                    if (prod?.pase_referencia) llavePase = prod.pase_referencia;
                    // Reintegramos al pack exacto que se usó (confiable).
                    await supabaseAdmin.from('alumno_packs').update({
                        creditos_restantes: (pk.creditos_restantes || 0) + 1,
                        estado: 'activo'
                    }).eq('id', pk.id);
                    packRefilleado = true;
                }
            }

            await supabaseAdmin.rpc('cargar_pase_exclusivo_manual', {
                p_usuario_id: inscripcion.user_id,
                p_referencia: llavePase,
                p_cantidad: 1
            })

            // Si no había pack_usado_id, caemos al método viejo (detective).
            if (!packRefilleado) {
                const { data: packsExAlumno } = await supabaseAdmin.from('alumno_packs')
                    .select('id, creditos_restantes, cantidad_inicial')
                    .eq('user_id', inscripcion.user_id)
                    .eq('tipo_clase', 'exclusivo')
                    .order('fecha_compra', { ascending: false });

                if (packsExAlumno && packsExAlumno.length > 0) {
                    const packAfectado = packsExAlumno.find(p => p.creditos_restantes < p.cantidad_inicial);
                    if (packAfectado) {
                        await supabaseAdmin.from('alumno_packs').update({
                            creditos_restantes: packAfectado.creditos_restantes + 1,
                            estado: 'activo'
                        }).eq('id', packAfectado.id);
                    }
                }
            }

        } else {
            // =================================================================
            // 🚀 DEVOLUCIÓN DE REGULARES / ESPECIALES
            // =================================================================
            const isEspecial = tipoClaseStr === 'especial' || tipoClaseStr === 'seminario';
            const campoCredito = isEspecial ? 'creditos_especiales' : 'creditos_regulares';
            const tipoPack = isEspecial ? 'seminario' : 'regular';

            // 1. Devolvemos 1 crédito exacto a "profiles"
            const { data: perfil } = await supabaseAdmin.from('profiles').select(campoCredito).eq('id', inscripcion.user_id).single();
            if (perfil) {
                await supabaseAdmin.from('profiles').update({
                    [campoCredito]: ((perfil as any)[campoCredito] || 0) + 1
                }).eq('id', inscripcion.user_id);
            }

            // 2. 🚀 LÓGICA DETECTIVE: Buscamos el pack que fue "tocado"
            const { data: packsAlumno } = await supabaseAdmin.from('alumno_packs')
                .select('id, creditos_restantes, cantidad_inicial')
                .eq('user_id', inscripcion.user_id)
                .eq('tipo_clase', tipoPack)
                .order('fecha_compra', { ascending: false });

            if (packsAlumno && packsAlumno.length > 0) {
                // Encontramos el pack exacto del cual se descontó el crédito
                const packAfectado = packsAlumno.find(p => p.creditos_restantes < p.cantidad_inicial);

                if (packAfectado) {
                    await supabaseAdmin.from('alumno_packs').update({
                        creditos_restantes: packAfectado.creditos_restantes + 1,
                        estado: 'activo' // Por si el pack había llegado a 0 y estaba 'agotado'
                    }).eq('id', packAfectado.id);
                }
            }
        }
    }

    // Reconciliar el contador del perfil con los packs (fuente de verdad).
    await sincronizarCreditosDePacks(supabaseAdmin, inscripcion?.user_id)
    return { success: true }
}

export async function enviarNotificacionClaseAction(notificaciones: any[]) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { success: false, error: 'No autorizado' }

    const { error } = await supabaseAdmin.from('notificaciones').insert(notificaciones)
    if (error) return { success: false, error: error.message }
    return { success: true }
}

export async function procesarInscripcionAction(payload: any) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error("No autorizado")

        let turnoId = null;

        if (payload.p_monto_caja > 0) {
            const { data: turno } = await supabaseAdmin
                .from('caja_turnos')
                .select('id')
                .eq('usuario_id', session.user.id)
                .eq('estado', 'abierta')
                .order('fecha_apertura', { ascending: false })
                .limit(1)
                .maybeSingle()

            if (!turno) throw new Error("No tenés una caja abierta. Abrí tu caja en Finanzas para cobrar.")
            turnoId = turno.id;
        }

        if (!payload.p_clase_id) throw new Error("El sistema no recibió el ID de la clase.");

        const { data: claseDb, error: errClase } = await supabaseAdmin.from('clases')
            .select(`
                nombre, 
                tipo_clase, 
                es_combinable, 
                liga_nivel, 
                compania_id,
                inicio,
                es_audicion,
                profesor:profiles!profesor_id(nombre_completo)
            `)
            .eq('id', payload.p_clase_id)
            .maybeSingle();

        if (errClase) throw new Error(`Fallo en Supabase al buscar clase: ${errClase.message}`);
        if (!claseDb) throw new Error(`No existe clase con este ID: ${payload.p_clase_id}`);

        const tipoClaseStr = (claseDb.tipo_clase || '').toLowerCase();

        // 🚀 CORRECCIÓN CLAVE: El servidor ahora respeta a rajatabla si la clase es combinable o no
        const esExclusiva = claseDb.es_combinable === false || tipoClaseStr === 'exclusivo';

        const isEspecial = tipoClaseStr === 'especial' || tipoClaseStr === 'seminario';
        const isLiga = tipoClaseStr === 'liga';
        const isCompania = tipoClaseStr === 'compania' || tipoClaseStr === 'compañia';
        const isAudicion = claseDb.es_audicion === true;

        const tipoPackBusqueda = isEspecial ? 'seminario' : 'regular';

        const profeObj: any = claseDb.profesor;
        const nombreProfe = Array.isArray(profeObj) ? profeObj[0]?.nombre_completo : (profeObj?.nombre_completo || 'Staff');
        const paseReferencia = payload.p_pase_referencia || `${claseDb.nombre}-${nombreProfe}-${claseDb.tipo_clase}`;

        const telefonoNuevo = payload.p_telefono_comprador;
        let nombreFinal = (payload.p_alumno_nombre_real || '').trim();

        if (!nombreFinal && payload.p_user_id) {
            const { data: prof } = await supabaseAdmin.from('profiles').select('nombre_completo').eq('id', payload.p_user_id).single();
            if (prof) nombreFinal = prof.nombre_completo;
        }
        nombreFinal = nombreFinal || 'Alumno Desconocido';

        const productoIdLimpio = (payload.p_producto_id && payload.p_producto_id.trim() !== '') ? payload.p_producto_id : null;

        let valorInscripcion = 0;
        let modalidadInsc = 'Clase Suelta';
        let saldoPendienteCalculado = payload.p_saldo_pendiente || 0;
        let packUsadoId = null;

        let metodoPagoFinal = payload.p_metodo_pago || 'efectivo';

        // =========================================================================
        // 3. LÓGICA DE CLASES EXCLUSIVAS
        // =========================================================================
        if (esExclusiva) {
            if (payload.p_tipo_operacion === 'usar_credito') {
                modalidadInsc = 'Pase Exclusivo';
                if (!payload.p_user_id) throw new Error('Falta seleccionar al alumno.');

                // 🚀 El bloqueo de seguridad sigue activo para que no queden en -1
                const { data: miPase } = await supabaseAdmin.from('pases_exclusivos')
                    .select('cantidad')
                    .eq('usuario_id', payload.p_user_id)
                    .eq('pase_referencia', paseReferencia)
                    .maybeSingle();

                if (!miPase || miPase.cantidad < 1) {
                    throw new Error('El alumno no tiene pases exclusivos disponibles para esta clase.');
                }

                const { data: packActivo } = await supabaseAdmin.from('alumno_packs')
                    .select('id, creditos_restantes, cantidad_inicial, monto_abonado, metodo_pago, precio_total')
                    .eq('user_id', payload.p_user_id)
                    .eq('tipo_clase', 'exclusivo')
                    .gt('creditos_restantes', 0)
                    .order('fecha_compra', { ascending: true })
                    .limit(1)
                    .maybeSingle();

                if (packActivo && packActivo.cantidad_inicial > 0) {
                    packUsadoId = packActivo.id;
                    // Valor FIJO por clase = precio total pactado ÷ créditos (no cambia
                    // aunque el alumno pague en cuotas). Fallback a lo abonado para
                    // packs viejos sin precio_total cargado.
                    valorInscripcion = Math.round((packActivo.precio_total ?? packActivo.monto_abonado) / packActivo.cantidad_inicial);
                    metodoPagoFinal = packActivo.metodo_pago || 'efectivo';

                    const nuevosRestantes = packActivo.creditos_restantes - 1;
                    await supabaseAdmin.from('alumno_packs').update({
                        creditos_restantes: nuevosRestantes,
                        estado: nuevosRestantes === 0 ? 'agotado' : 'activo'
                    }).eq('id', packActivo.id);
                    // Si es la primera clase que usa este pack, arranca su vigencia (30d desde la clase, tope 60d).
                    await iniciarVigenciaPack(supabaseAdmin, packActivo.id, claseDb.inicio);
                }

                await supabaseAdmin.rpc('cargar_pase_exclusivo_manual', { p_usuario_id: payload.p_user_id, p_referencia: paseReferencia, p_cantidad: -1 })
            }
            else if (payload.p_tipo_operacion === 'pack') {
                modalidadInsc = 'Pase Exclusivo (Pack)';
                if (!payload.p_user_id || !productoIdLimpio) throw new Error('Faltan datos del pack.');
                await assertCupoPackDisponible(supabaseAdmin, productoIdLimpio)

                const { data: prod } = await supabaseAdmin.from('productos').select('creditos, vencimiento_fijo').eq('id', productoIdLimpio).single();
                const creditosDelPack = prod ? prod.creditos : 0;

                // Total pactado = lo que paga ahora + lo que queda a deber (seña).
                // El valor por clase sale del total, así no cambia si paga en cuotas.
                const totalPack = (payload.p_monto_caja || 0) + (saldoPendienteCalculado || 0);
                valorInscripcion = creditosDelPack > 0 ? Math.round(totalPack / creditosDelPack) : totalPack;

                if (payload.p_monto_caja > 0 && turnoId) {
                    await supabaseAdmin.from('caja_movimientos').insert({
                        turno_id: turnoId,
                        tipo: 'ingreso',
                        concepto: `Venta Pack Exclusivo (${creditosDelPack} clases) | Alumno: ${nombreFinal}`,
                        monto: payload.p_monto_caja,
                        metodo_pago: payload.p_metodo_pago,
                        origen_referencia: 'inscripcion'
                    });
                }

                const ahora = new Date();
                const { data: nuevoPack, error: errPackEx } = await supabaseAdmin.from('alumno_packs').insert({
                    user_id: payload.p_user_id,
                    producto_id: productoIdLimpio,
                    tipo_clase: 'exclusivo',
                    cantidad_inicial: creditosDelPack,
                    creditos_restantes: Math.max(0, creditosDelPack - 1),
                    monto_abonado: payload.p_monto_caja || 0,
                    precio_total: totalPack,
                    metodo_pago: payload.p_metodo_pago,
                    fecha_compra: ahora.toISOString(),
                    // Vigencia: fecha fija del producto si tiene; si no, 1ª clase +30d (tope compra+60).
                    fecha_vencimiento: calcVencimientoPack(ahora.toISOString(), claseDb.inicio, prod?.vencimiento_fijo),
                    fecha_primera_asistencia: claseDb.inicio,
                    estado: (creditosDelPack - 1) > 0 ? 'activo' : 'agotado'
                }).select().single();

                if (errPackEx) throw new Error(`Fallo al guardar el pack: ${errPackEx.message}`);
                if (nuevoPack) packUsadoId = nuevoPack.id;

                if (creditosDelPack > 1) {
                    await supabaseAdmin.rpc('cargar_pase_exclusivo_manual', {
                        p_usuario_id: payload.p_user_id,
                        p_referencia: paseReferencia,
                        p_cantidad: creditosDelPack - 1
                    })
                }
            }
            else {
                valorInscripcion = payload.p_monto_caja || 0;
                modalidadInsc = payload.p_tipo_operacion === 'invitado' ? 'Invitado' : 'Clase Suelta';

                if (payload.p_tipo_operacion === 'suelta' && payload.p_monto_caja > 0 && turnoId) {
                    await supabaseAdmin.from('caja_movimientos').insert({
                        turno_id: turnoId,
                        tipo: 'ingreso',
                        concepto: `Venta Clase Exclusiva Suelta | Alumno: ${nombreFinal}`,
                        monto: payload.p_monto_caja,
                        metodo_pago: payload.p_metodo_pago,
                        origen_referencia: 'inscripcion'
                    })
                }
            }
        }
        // =========================================================================
        // 4. LÓGICA DE CLASES REGULARES / LIGA / COMPAÑÍA
        // =========================================================================
        else {
            const campoCredito = isEspecial ? 'creditos_especiales' : 'creditos_regulares';

            if (payload.p_tipo_operacion === 'usar_credito') {
                modalidadInsc = 'Crédito';
                if (!payload.p_user_id) throw new Error('Falta seleccionar al alumno.');

                const { data: perfil } = await supabaseAdmin.from('profiles').select(campoCredito).eq('id', payload.p_user_id).single();
                if (!perfil || (perfil as any)[campoCredito] < 1) throw new Error(`Créditos insuficientes.`);

                const { data: packActivo } = await supabaseAdmin.from('alumno_packs')
                    .select('id, creditos_restantes, cantidad_inicial, monto_abonado, metodo_pago, precio_total')
                    .eq('user_id', payload.p_user_id)
                    .eq('tipo_clase', tipoPackBusqueda)
                    .gt('creditos_restantes', 0)
                    .order('fecha_compra', { ascending: true })
                    .limit(1)
                    .maybeSingle();

                if (packActivo && packActivo.cantidad_inicial > 0) {
                    packUsadoId = packActivo.id;
                    // Valor FIJO por clase = precio total pactado ÷ créditos (no cambia
                    // aunque el alumno pague en cuotas). Fallback a lo abonado para
                    // packs viejos sin precio_total cargado.
                    valorInscripcion = Math.round((packActivo.precio_total ?? packActivo.monto_abonado) / packActivo.cantidad_inicial);
                    metodoPagoFinal = packActivo.metodo_pago || 'efectivo';

                    const nuevosRestantes = packActivo.creditos_restantes - 1;
                    await supabaseAdmin.from('alumno_packs').update({
                        creditos_restantes: nuevosRestantes,
                        estado: nuevosRestantes === 0 ? 'agotado' : 'activo'
                    }).eq('id', packActivo.id);
                    // Si es la primera clase que usa este pack, arranca su vigencia (30d desde la clase, tope 60d).
                    await iniciarVigenciaPack(supabaseAdmin, packActivo.id, claseDb.inicio);
                }

                await supabaseAdmin.from('profiles').update({ [campoCredito]: (perfil as any)[campoCredito] - 1 }).eq('id', payload.p_user_id);
            }
            else if (payload.p_tipo_operacion === 'pack') {
                modalidadInsc = 'Pack';
                if (!payload.p_user_id || !productoIdLimpio) throw new Error('Faltan datos del pack.');
                await assertCupoPackDisponible(supabaseAdmin, productoIdLimpio)

                const { data: prod } = await supabaseAdmin.from('productos').select('creditos, tipo_clase, vencimiento_fijo').eq('id', productoIdLimpio).single();
                const creditosDelPack = prod ? prod.creditos : 0;
                const tipoClaseProd = prod?.tipo_clase || tipoPackBusqueda;

                // Total pactado = lo que paga ahora + lo que queda a deber (seña).
                // El valor por clase sale del total, así no cambia si paga en cuotas.
                const totalPack = (payload.p_monto_caja || 0) + (saldoPendienteCalculado || 0);
                valorInscripcion = creditosDelPack > 0 ? Math.round(totalPack / creditosDelPack) : totalPack;

                if (payload.p_monto_caja > 0 && turnoId) {
                    await supabaseAdmin.from('caja_movimientos').insert({
                        turno_id: turnoId,
                        tipo: 'ingreso',
                        concepto: `Venta Pack (${creditosDelPack} clases) | Alumno: ${nombreFinal}`,
                        monto: payload.p_monto_caja,
                        metodo_pago: payload.p_metodo_pago,
                        origen_referencia: 'inscripcion'
                    });
                }

                const ahora = new Date();
                const { data: nuevoPack, error: errPackRegular } = await supabaseAdmin.from('alumno_packs').insert({
                    user_id: payload.p_user_id,
                    producto_id: productoIdLimpio,
                    tipo_clase: tipoClaseProd,
                    cantidad_inicial: creditosDelPack,
                    creditos_restantes: Math.max(0, creditosDelPack - 1),
                    monto_abonado: payload.p_monto_caja || 0,
                    precio_total: totalPack,
                    metodo_pago: payload.p_metodo_pago,
                    fecha_compra: ahora.toISOString(),
                    // Vigencia: fecha fija del producto si tiene; si no, 1ª clase +30d (tope compra+60).
                    fecha_vencimiento: calcVencimientoPack(ahora.toISOString(), claseDb.inicio, prod?.vencimiento_fijo),
                    fecha_primera_asistencia: claseDb.inicio,
                    estado: (creditosDelPack - 1) > 0 ? 'activo' : 'agotado'
                }).select().single();

                if (errPackRegular) throw new Error(`Error al guardar el pack: ${errPackRegular.message}`);
                if (nuevoPack) packUsadoId = nuevoPack.id;

                if (creditosDelPack > 1) {
                    const { data: perfil } = await supabaseAdmin.from('profiles').select(campoCredito).eq('id', payload.p_user_id).single();
                    await supabaseAdmin.from('profiles').update({ [campoCredito]: ((perfil as any)?.[campoCredito] || 0) + (creditosDelPack - 1) }).eq('id', payload.p_user_id);
                }
            }
            else if (payload.p_tipo_operacion === 'suelta') {
                if (isLiga || isCompania) {
                    modalidadInsc = isLiga ? 'La Liga' : 'Compañía';
                    valorInscripcion = 0;
                } else if (isAudicion) {
                    modalidadInsc = 'Audición';
                    valorInscripcion = payload.p_monto_caja || 0;
                } else {
                    modalidadInsc = 'Clase Suelta';
                    valorInscripcion = payload.p_monto_caja || 0;
                }

                if (payload.p_monto_caja > 0 && turnoId) {
                    const conceptoFinal = isAudicion ? 'Inscripción Audición' : (isLiga ? 'Inscripción La Liga' : (isCompania ? 'Inscripción Compañía' : 'Venta Clase Suelta'));

                    await supabaseAdmin.from('caja_movimientos').insert({
                        turno_id: turnoId,
                        tipo: 'ingreso',
                        concepto: `${conceptoFinal} | Alumno: ${nombreFinal}`,
                        monto: payload.p_monto_caja,
                        metodo_pago: payload.p_metodo_pago,
                        origen_referencia: 'inscripcion'
                    });
                }
            }
            else if (payload.p_tipo_operacion === 'invitado') {
                modalidadInsc = 'Invitado';
                valorInscripcion = 0;
            }
        }

        // 5. INSERCIÓN DEFINITIVA EN LA TABLA
        const { error: errInsc } = await supabaseAdmin.from('inscripciones').insert({
            user_id: payload.p_user_id || null,
            clase_id: payload.p_clase_id,
            pack_usado_id: packUsadoId,
            nombre_invitado: payload.p_nombre_invitado || null,
            es_invitado: payload.p_tipo_operacion === 'invitado' || !payload.p_user_id,
            modalidad: modalidadInsc,
            valor_credito: valorInscripcion,
            saldo_pendiente: saldoPendienteCalculado,
            metodo_pago: payload.p_tipo_operacion === 'invitado' ? 'invitado' : metodoPagoFinal,
            presente: true,
            estado_asistencia: 'presente'
        });

        if (errInsc) throw new Error(`Error al anotar al alumno: ${errInsc.message}`);

        if (payload.p_user_id && telefonoNuevo) {
            await supabaseAdmin.from('profiles').update({ telefono: telefonoNuevo }).eq('id', payload.p_user_id);
        }

        if ((isLiga || isCompania) && payload.p_user_id) {
            try {
                const fechaClase = new Date(claseDb.inicio);
                const startOfMonth = new Date(fechaClase.getFullYear(), fechaClase.getMonth(), 1).toISOString();
                const endOfMonth = new Date(fechaClase.getFullYear(), fechaClase.getMonth() + 1, 0, 23, 59, 59).toISOString();

                let query = supabaseAdmin.from('clases').select('id').eq('tipo_clase', claseDb.tipo_clase).gte('inicio', startOfMonth).lte('inicio', endOfMonth).neq('id', payload.p_clase_id);
                if (isLiga) query = query.eq('liga_nivel', claseDb.liga_nivel);
                if (isCompania) query = query.eq('compania_id', claseDb.compania_id);

                const { data: clasesMes } = await query;

                if (clasesMes && clasesMes.length > 0) {
                    const claseIds = clasesMes.map(c => c.id);
                    const { data: inscExistentes } = await supabaseAdmin.from('inscripciones').select('clase_id').eq('user_id', payload.p_user_id).in('clase_id', claseIds);
                    const idsExistentes = inscExistentes?.map(i => i.clase_id) || [];
                    const idsAInscribir = claseIds.filter(id => !idsExistentes.includes(id));

                    if (idsAInscribir.length > 0) {
                        const batchInscripciones = idsAInscribir.map(id => ({
                            user_id: payload.p_user_id,
                            clase_id: id,
                            modalidad: modalidadInsc,
                            valor_credito: 0,
                            metodo_pago: metodoPagoFinal,
                            presente: false
                        }));
                        await supabaseAdmin.from('inscripciones').insert(batchInscripciones);
                    }
                }
            } catch (errBatch) { console.error("Error silencioso en Auto-Batch:", errBatch); }
        }

        // Reconciliar el contador del perfil con los packs (fuente de verdad).
        await sincronizarCreditosDePacks(supabaseAdmin, payload.p_user_id)
        return { success: true }

    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function agregarPagoInscripcionAction(inscripcionId: string, monto: number, metodoPago: string, liquidarDeuda: boolean) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const { data: insc, error: errInsc } = await supabaseAdmin
            .from('inscripciones')
            .select('*, clase:clases(nombre)')
            .eq('id', inscripcionId)
            .single()

        if (errInsc || !insc) throw new Error('No se encontró la inscripción')

        const { data: turno } = await supabaseAdmin
            .from('caja_turnos')
            .select('id')
            .eq('usuario_id', session.user.id)
            .eq('estado', 'abierta')
            .order('fecha_apertura', { ascending: false })
            .limit(1)
            .maybeSingle()

        if (!turno) throw new Error("No tenés una caja abierta. Abrí tu caja en Finanzas para cobrar la deuda.")

        // 1. EL PAGO ENTRA COMPLETO A LA CAJA
        // Nombre real: si es alumno con cuenta, lo buscamos en su perfil (antes
        // caía siempre al genérico "Alumno con cuenta" y no se sabía quién pagó).
        let nombreAlumno = insc.nombre_invitado || ''
        if (!nombreAlumno && insc.user_id) {
            const { data: perfil } = await supabaseAdmin
                .from('profiles')
                .select('nombre, apellido')
                .eq('id', insc.user_id)
                .single()
            nombreAlumno = [perfil?.nombre, perfil?.apellido].filter(Boolean).join(' ').trim()
        }
        if (!nombreAlumno) nombreAlumno = 'Alumno con cuenta'
        const { error: errCaja } = await supabaseAdmin.from('caja_movimientos').insert({
            turno_id: turno.id,
            tipo: 'ingreso',
            monto: monto,
            metodo_pago: metodoPago,
            concepto: `Cobro Deuda/Seña | Clase: ${insc.clase?.nombre || 'Clase'} | Alumno: ${nombreAlumno}`,
            origen_referencia: 'inscripcion'
        })
        if (errCaja) throw new Error('Error al registrar en caja')

        // 2. CALCULAMOS EL NUEVO VALOR POR CLASE
        // valor_credito = lo realmente cobrado por clase. Para un pack es
        // monto_abonado / cantidad (NO se le suma la fracción sobre el nominal,
        // que era el bug: 12.500 + 6.250 = 18.750 en vez de 45.000/4 = 11.250).
        let nuevoValorCredito = Number(insc.valor_credito) + Number(monto); // default: clase suelta acumula
        let packMultiId: string | null = null; // pack de +1 clase: propagamos a todas sus inscripciones

        if (insc.pack_usado_id) {
            const { data: packAfectado } = await supabaseAdmin
                .from('alumno_packs')
                .select('*')
                .eq('id', insc.pack_usado_id)
                .single();

            if (packAfectado && Number(packAfectado.cantidad_inicial) > 1) {
                const divisor = Number(packAfectado.cantidad_inicial);
                const nuevoMonto = Number(packAfectado.monto_abonado) + Number(monto);

                // Le sumamos la plata ingresada al pack maestro
                await supabaseAdmin.from('alumno_packs').update({ monto_abonado: nuevoMonto }).eq('id', packAfectado.id);

                // El valor por clase queda en línea con lo cobrado del pack
                nuevoValorCredito = Math.round(nuevoMonto / divisor);
                packMultiId = packAfectado.id;
            }
        }

        // 3. ACTUALIZAMOS LA(S) INSCRIPCIÓN(ES)
        // La deuda es del PACK, no de una clase suelta: al cobrarla, todas las
        // clases de ese pack quedan con el mismo valor por clase y el mismo
        // estado de saldo. (Antes solo se actualizaba la inscripción clickeada,
        // por eso quedaban clases con valor viejo y "adeuda" pegado.)
        const updInsc = { valor_credito: nuevoValorCredito, saldo_pendiente: liquidarDeuda ? 0 : 1 };
        const upd = packMultiId
            ? supabaseAdmin.from('inscripciones').update(updInsc).eq('pack_usado_id', packMultiId)
            : supabaseAdmin.from('inscripciones').update(updInsc).eq('id', inscripcionId);
        const { error: errUpd } = await upd;

        if (errUpd) throw new Error('Error al actualizar la inscripción')

        revalidatePath(`/clase/${insc.clase_id}`)
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function editarValorInscripcionAction(inscripcionId: string, nuevoValor: number) {
    const supabase = await createClient() // Asumiendo tu import normal del archivo

    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const { error } = await supabase
            .from('inscripciones')
            .update({ valor_credito: nuevoValor })
            .eq('id', inscripcionId)

        if (error) throw new Error(error.message)

        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Marca la deuda de una inscripción como saldada (saldo 0) SIN registrar un
// cobro nuevo. Para cuando el alumno ya pagó todo (por fuera o antes) y el
// cartel de "Adeuda" quedó pegado.
export async function saldarDeudaInscripcionAction(inscripcionId: string) {
    const supabase = await createClient()
    const admin = getAdminClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const { data: insc } = await admin.from('inscripciones').select('clase_id').eq('id', inscripcionId).single()
        const { error } = await admin.from('inscripciones').update({ saldo_pendiente: 0 }).eq('id', inscripcionId)
        if (error) throw new Error(error.message)
        if (insc?.clase_id) revalidatePath(`/clase/${insc.clase_id}`)
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// ─── Parte 3: alumnos con un pack anclado a ESTA clase, aún sin anotar ────────
// Cuando un pack está vinculado a una clase (producto.clase_id) pero sus créditos
// NO alcanzan para todas las fechas del dictado (ej: serie de 2 clases, pack de 1
// crédito), la auto-inscripción no corre y recep decide a mano. Esta acción trae
// a los que compraron ese pack y todavía no están en esta clase, para mostrarlos
// PRIMERO en el buscador de inscribir. No bloquea nada: es solo prioridad visual.
export async function getAlumnosConPackDeClaseAction(claseId: string): Promise<{
    ok: boolean
    alumnos: { user_id: string; nombre: string; email: string | null; pack_id: string; pack_nombre: string; creditos_restantes: number }[]
}> {
    try {
        const admin = getAdminClient()
        if (!claseId) return { ok: true, alumnos: [] }

        // 1) El "dictado" de esta clase: misma serie, o mismo nombre+profe en el mes.
        const { data: clase } = await admin.from('clases')
            .select('id, serie_id, nombre, profesor_id, inicio').eq('id', claseId).single()
        if (!clase) return { ok: true, alumnos: [] }

        const f = new Date(clase.inicio)
        const ini = new Date(f.getFullYear(), f.getMonth(), 1).toISOString()
        const fin = new Date(f.getFullYear(), f.getMonth() + 1, 0, 23, 59, 59).toISOString()
        let q = admin.from('clases').select('id').neq('cancelada', true).gte('inicio', ini).lte('inicio', fin)
        if (clase.serie_id) q = q.eq('serie_id', clase.serie_id)
        else { q = q.eq('nombre', clase.nombre); if (clase.profesor_id) q = q.eq('profesor_id', clase.profesor_id) }
        const { data: clasesDictado } = await q
        const idsDictado = (clasesDictado || []).map((c: any) => c.id)
        if (!idsDictado.length) return { ok: true, alumnos: [] }

        // 2) Productos anclados a alguna clase del dictado.
        const { data: prods } = await admin.from('productos').select('id, nombre').in('clase_id', idsDictado)
        const prodIds = (prods || []).map((p: any) => p.id)
        if (!prodIds.length) return { ok: true, alumnos: [] }
        const prodNombre = new Map((prods || []).map((p: any) => [p.id, p.nombre]))

        // 3) Packs activos de esos productos con crédito disponible.
        const { data: packs } = await admin.from('alumno_packs')
            .select('id, user_id, producto_id, creditos_restantes, estado')
            .in('producto_id', prodIds).eq('estado', 'activo').gt('creditos_restantes', 0)
        if (!packs?.length) return { ok: true, alumnos: [] }

        // 4) Sacar a los que YA están anotados en esta clase.
        const userIds = [...new Set(packs.map((p: any) => p.user_id).filter(Boolean))]
        const { data: yaInsc } = await admin.from('inscripciones')
            .select('user_id').eq('clase_id', claseId).in('user_id', userIds)
        const anotados = new Set((yaInsc || []).map((i: any) => i.user_id))

        // 5) Perfiles.
        const { data: perfiles } = await admin.from('profiles')
            .select('id, nombre, apellido, nombre_completo, email').in('id', userIds)
        const pm = new Map((perfiles || []).map((p: any) => [p.id, p]))

        const vistos = new Set<string>()
        const alumnos = packs
            .filter((p: any) => p.user_id && !anotados.has(p.user_id))
            .filter((p: any) => { if (vistos.has(p.user_id)) return false; vistos.add(p.user_id); return true })
            .map((p: any) => {
                const u = pm.get(p.user_id) || {}
                return {
                    user_id: p.user_id,
                    nombre: u.nombre_completo || [u.nombre, u.apellido].filter(Boolean).join(' ') || 'Alumno',
                    email: u.email || null,
                    pack_id: p.id,
                    pack_nombre: prodNombre.get(p.producto_id) || 'Pack',
                    creditos_restantes: Number(p.creditos_restantes) || 0,
                }
            })
        return { ok: true, alumnos }
    } catch (e: any) {
        console.error('getAlumnosConPackDeClaseAction:', e?.message)
        return { ok: true, alumnos: [] }
    }
}

// Packs (más de 1 clase) que se pueden elegir como destino de una conversión.
export async function getPacksConvertiblesAction() {
    const admin = getAdminClient()
    const { data } = await admin.from('productos')
        .select('id, nombre, tipo_clase, creditos, precio, pase_referencia')
        .gt('creditos', 1)
        .eq('activo', true)
        .order('tipo_clase', { ascending: true })
        .order('creditos', { ascending: true })
    return data || []
}

// Desde el panel de la clase: pasa a un asistente de "clase suelta" a un PACK.
// Si el asistente es invitado (sin cuenta), primero le crea el usuario.
// Cobra la diferencia y le deja los créditos del pack menos la clase ya usada.
export async function convertirAsistenteAPackAction(payload: {
    inscripcionId: string
    productoId: string
    yaPago: number
    diferencia: number
    metodoPago: string
    nuevoUsuario?: { nombre: string; apellido: string; email: string; dni: string; telefono: string }
}) {
    const supabase = await createClient()
    const admin = getAdminClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const operadoraId = session.user.id

        const { data: insc } = await admin.from('inscripciones')
            .select('id, user_id, pack_usado_id, nombre_invitado, clase_id')
            .eq('id', payload.inscripcionId).single()
        if (!insc) throw new Error('No se encontró la inscripción')

        const { data: prod } = await admin.from('productos')
            .select('id, nombre, tipo_clase, creditos, precio, pase_referencia, vencimiento_fijo')
            .eq('id', payload.productoId).single()
        if (!prod) throw new Error('No se encontró el pack destino')
        if (Number(prod.creditos) <= 1) throw new Error('El destino tiene que ser un pack (más de 1 clase)')

        const delta = Number(prod.creditos) - 1 // 1 clase ya usada (ésta)

        // 1. Usuario: si es invitado, lo creamos y linkeamos la inscripción
        let userId: string | null = insc.user_id
        if (!userId) {
            if (!payload.nuevoUsuario?.email?.trim()) throw new Error('Para pasar a pack hay que crear la cuenta (falta el email)')
            const r = await crearAlumnoDesdeRecepcionAction(payload.nuevoUsuario)
            if (!r.success || !r.user_id) throw new Error(r.error || 'No se pudo crear el usuario')
            userId = r.user_id
            await admin.from('inscripciones').update({ user_id: userId, es_invitado: false, nombre_invitado: null }).eq('id', insc.id)
        }

        const { data: perfil } = await admin.from('profiles')
            .select('nombre, apellido, nombre_completo, creditos_regulares, creditos_especiales').eq('id', userId).single()
        const nombreAlumno = perfil?.nombre_completo || [perfil?.nombre, perfil?.apellido].filter(Boolean).join(' ') || 'Alumno'

        const montoTotal = Number(payload.yaPago) + Number(payload.diferencia)
        const ahora = new Date()

        // 2. Validación: esta conversión es SOLO para quien tomó la clase como
        //    suelta (sin pack, o con un pack de 1 clase). Si la clase ya está
        //    cubierta por un pack de varias clases, NO aplica (antes caía en un
        //    branch que no hacía nada: cobraba y no acreditaba). Validamos ANTES
        //    de cobrar para no sacar plata sin dar créditos.
        let packConvert: any = null
        if (insc.pack_usado_id) {
            const { data: packActual } = await admin.from('alumno_packs').select('*').eq('id', insc.pack_usado_id).single()
            if (!packActual) throw new Error('No se encontró el pack de la inscripción.')
            if (Number(packActual.cantidad_inicial) !== 1)
                throw new Error(`Este asistente no tomó la clase como suelta: su clase está cubierta por un pack de ${packActual.cantidad_inicial} clases. Para venderle un pack nuevo usá "Cargar pack" desde su ficha.`)
            packConvert = packActual
        }

        // 3. Chequeo de caja ANTES de tocar nada (si hay que cobrar): fallamos
        //    temprano si está cerrada, así no creamos créditos sin registrar el cobro.
        let turnoId: string | null = null
        if (Number(payload.diferencia) > 0) {
            const { data: turno } = await admin.from('caja_turnos').select('id')
                .eq('usuario_id', operadoraId).eq('estado', 'abierta')
                .order('fecha_apertura', { ascending: false }).limit(1).maybeSingle()
            if (!turno) throw new Error('¡Caja Cerrada! Abrí tu caja para cobrar la diferencia.')
            turnoId = turno.id
        }

        // 4. Pack: convertimos el de 1 clase o creamos uno nuevo.
        if (packConvert) {
            const { error: errUp } = await admin.from('alumno_packs').update({
                producto_id: prod.id, tipo_clase: prod.tipo_clase,
                cantidad_inicial: Number(prod.creditos),
                creditos_restantes: Number(packConvert.creditos_restantes) + delta,
                monto_abonado: Number(packConvert.monto_abonado) + Number(payload.diferencia),
                precio_total: Number(prod.precio),
                estado: 'activo',
                // Si el destino tiene vencimiento fijo (temporada), lo aplicamos.
                ...(prod.vencimiento_fijo ? { fecha_vencimiento: calcVencimientoPack(ahora.toISOString(), ahora.toISOString(), prod.vencimiento_fijo) } : {}),
            }).eq('id', packConvert.id)
            if (errUp) throw new Error('Error al convertir el pack: ' + errUp.message)
        } else {
            const { data: nuevoPack, error: errNew } = await admin.from('alumno_packs').insert({
                user_id: userId, producto_id: prod.id, tipo_clase: prod.tipo_clase,
                cantidad_inicial: Number(prod.creditos), creditos_restantes: delta,
                monto_abonado: montoTotal, precio_total: Number(prod.precio),
                metodo_pago: payload.metodoPago, fecha_compra: ahora.toISOString(),
                // Nace de una suelta que ya se tomó → la vigencia arranca ahora (30d, tope 60d),
                // salvo que el producto tenga vencimiento fijo (temporada).
                fecha_vencimiento: calcVencimientoPack(ahora.toISOString(), ahora.toISOString(), prod.vencimiento_fijo),
                fecha_primera_asistencia: ahora.toISOString(),
                estado: 'activo'
            }).select('id').single()
            if (errNew || !nuevoPack?.id) throw new Error('Error al crear el pack: ' + (errNew?.message || ''))
            await admin.from('inscripciones').update({ pack_usado_id: nuevoPack.id }).eq('id', insc.id)
        }

        // 5. Sumamos los créditos extra por el canal correcto
        if (prod.tipo_clase === 'exclusivo') {
            await admin.rpc('cargar_pase_exclusivo_manual', { p_usuario_id: userId, p_referencia: prod.pase_referencia, p_cantidad: delta })
        } else {
            const campo = prod.tipo_clase === 'seminario' ? 'creditos_especiales' : 'creditos_regulares'
            await admin.from('profiles').update({ [campo]: (Number((perfil as any)?.[campo]) || 0) + delta }).eq('id', userId)
        }

        // 6. Cobro en caja AL FINAL: recién registramos la plata una vez que los
        //    créditos ya están cargados (evita cobrar sin acreditar).
        if (turnoId) {
            const { error: errCaja } = await admin.from('caja_movimientos').insert({
                turno_id: turnoId, tipo: 'ingreso',
                concepto: `Diferencia Suelta→Pack (${prod.nombre}) | Alumno: ${nombreAlumno}`,
                monto: Number(payload.diferencia), metodo_pago: payload.metodoPago, origen_referencia: 'manual'
            })
            if (errCaja) throw new Error('Error al registrar la diferencia en la caja')
        }

        // Reconciliar el contador del perfil con los packs (fuente de verdad).
        await sincronizarCreditosDePacks(admin, userId)
        revalidatePath(`/clase/${insc.clase_id}`)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}