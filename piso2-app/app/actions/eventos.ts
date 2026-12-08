'use server'

import { createClient } from '@/utils/supabase/server-helper'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { montoServicio } from '@/utils/servicio'

// ============================================================================
// PISO2E · Ticketera (Fase 1 interna). Gestión de eventos (muestras/shows),
// tipos de entrada con cupo, y registro de ventas desde recepción.
// ============================================================================

const getAdminClient = () => createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
)

// El curador (Chifle) tiene acceso de SOLO LECTURA: puede ver, no editar.
// Permisos de Eventos (PISO2E):
//  - Escritura (crear/editar funciones, entradas, precios): admin, recepción, jefe de sala.
//  - Lectura: los de escritura + curador + técnica + flag acceso_curaduria.
//  - Dinero ($ recaudado, liquidación): SOLO flag admin_finanzas (Nico/Santi).
const ROLES_WRITE = ['admin', 'recepcion', 'jefe_sala']
const ROLES_READ = [...ROLES_WRITE, 'curador', 'tecnica']

async function requireStaff(soloLectura = false) {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { ok: false as const, error: 'No autorizado' }
    const { data: perfil } = await supabase.from('profiles').select('rol, acceso_curaduria, admin_finanzas, eventos_gestion').eq('id', session.user.id).single()
    const rolesOk = soloLectura ? ROLES_READ : ROLES_WRITE
    // El flag acceso_curaduria da lectura de Eventos (igual que un curador), no escritura.
    // El flag eventos_gestion da escritura total (igual que un 'jefe_sala'), sin cambiar el rol.
    const ok = perfil && (rolesOk.includes(perfil.rol) || perfil.eventos_gestion || (soloLectura && perfil.acceso_curaduria))
    if (!ok) return { ok: false as const, error: 'Sin permisos' }
    return { ok: true as const, userId: session.user.id, rol: perfil!.rol as string, finanzas: !!perfil!.admin_finanzas }
}

// Control de puerta (check-in): escanear entradas y deshacer un check-in.
// NO es "editar el evento" (precios, entradas, etc.): es operar la puerta.
// Lo pueden hacer el staff de escritura + quien tenga el flag acceso_curaduria
// (p. ej. una alumna a cargo de controlar las entradas de una obra), sin
// necesidad de ser recepción.
async function requireCheckin() {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { ok: false as const, error: 'No autorizado' }
    const { data: perfil } = await supabase.from('profiles').select('rol, acceso_curaduria, eventos_gestion').eq('id', session.user.id).single()
    const ok = perfil && (ROLES_WRITE.includes(perfil.rol) || perfil.eventos_gestion || perfil.acceso_curaduria)
    if (!ok) return { ok: false as const, error: 'Sin permisos' }
    return { ok: true as const, userId: session.user.id }
}

// Escritura de la ficha técnica: además del staff de escritura, las TÉCNICAS.
// (El curador queda en solo lectura, como hasta ahora.)
async function requireFichaWrite() {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { ok: false as const, error: 'No autorizado' }
    const { data: perfil } = await supabase.from('profiles').select('rol, eventos_gestion').eq('id', session.user.id).single()
    const ok = perfil && ([...ROLES_WRITE, 'tecnica'].includes(perfil.rol) || perfil.eventos_gestion)
    if (!ok) return { ok: false as const, error: 'Sin permisos' }
    return { ok: true as const, userId: session.user.id }
}

// IDs de las obras vinculadas a un evento (relación muchos-a-muchos: evento_obras).
async function obraIdsDeEvento(admin: any, eventoId: string): Promise<string[]> {
    const { data } = await admin.from('evento_obras').select('obra_id').eq('evento_id', eventoId)
    return (data || []).map((r: any) => r.obra_id)
}

// Suma de entradas vendidas (confirmadas) por entrada_id, para un evento.
async function vendidasPorEntrada(admin: any, eventoId: string): Promise<Record<string, number>> {
    const { data: ventas } = await admin.from('evento_ventas').select('id').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const ids = (ventas || []).map((v: any) => v.id)
    const acc: Record<string, number> = {}
    if (!ids.length) return acc
    const { data: items } = await admin.from('evento_venta_items').select('entrada_id, cantidad').in('venta_id', ids)
    for (const it of (items || []) as any[]) acc[it.entrada_id] = (acc[it.entrada_id] || 0) + (it.cantidad || 0)
    return acc
}

// Total de entradas confirmadas de un evento (para controlar el AFORO total).
async function vendidasTotalEvento(admin: any, eventoId: string): Promise<number> {
    const vp = await vendidasPorEntrada(admin, eventoId)
    return Object.values(vp).reduce((a, n) => a + (n || 0), 0)
}

// ---- Lectura ----------------------------------------------------------------

export async function getEventosAction() {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, eventos: [] as any[] }
    const admin = getAdminClient()

    const { data: eventos } = await admin.from('eventos')
        .select('id, nombre, fecha, lugar, estado, venta_online, created_at').order('fecha', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })

    const ids = (eventos || []).map((e: any) => e.id)
    const recaudado: Record<string, number> = {}
    const vendidas: Record<string, number> = {}
    if (ids.length) {
        const { data: ventas } = await admin.from('evento_ventas').select('evento_id, total, id').eq('estado', 'confirmada').in('evento_id', ids)
        const ventaIds = (ventas || []).map((v: any) => v.id)
        for (const v of (ventas || []) as any[]) recaudado[v.evento_id] = (recaudado[v.evento_id] || 0) + Number(v.total || 0)
        if (ventaIds.length) {
            const { data: items } = await admin.from('evento_venta_items').select('venta_id, cantidad').in('venta_id', ventaIds)
            const ventaEvento: Record<string, string> = {}
            for (const v of (ventas || []) as any[]) ventaEvento[v.id] = v.evento_id
            for (const it of (items || []) as any[]) { const ev = ventaEvento[it.venta_id]; if (ev) vendidas[ev] = (vendidas[ev] || 0) + (it.cantidad || 0) }
        }
    }
    // El $ recaudado solo lo ve quien tiene finanzas (Nico/Santi). El resto ve la
    // cantidad vendida, nunca los montos.
    const conStats = (eventos || []).map((e: any) => ({
        ...e,
        recaudado: perm.finanzas ? (recaudado[e.id] || 0) : null,
        vendidas: vendidas[e.id] || 0,
    }))
    return { ok: true as const, eventos: conStats, finanzas: perm.finanzas }
}

// Obras (funciones) para la Agenda general: cada evento con fecha dentro de la
// ventana, no borrador y no cancelado. Se muestran junto a clases y alquileres.
export async function getObrasAgendaAction(startISO: string, endISO: string) {
    // La Agenda es info operativa del estudio: las obras ahí las ven admin,
    // recepción y auxiliar (no profes/visitantes, ni el staff de 2E, que las ve
    // en /eventos).
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { ok: false as const, error: 'No autorizado', obras: [] as any[] }
    const { data: perfil } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
    if (!['admin', 'recepcion', 'auxiliar'].includes(perfil?.rol || '')) {
        return { ok: false as const, error: 'Sin permisos', obras: [] as any[] }
    }
    const admin = getAdminClient()
    const { data } = await admin.from('eventos')
        .select('id, nombre, fecha, lugar, estado, cancelado')
        .gte('fecha', startISO).lte('fecha', endISO)
        .neq('estado', 'borrador').eq('cancelado', false)
        .order('fecha', { ascending: true })
    const obras = (data || []).filter((e: any) => e.fecha)
    return { ok: true as const, obras }
}

export async function getEventoAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()

    const { data: evento } = await admin.from('eventos').select('*').eq('id', eventoId).single()
    if (!evento) return { ok: false as const, error: 'Evento no encontrado' }

    // Si pertenece a un ciclo, adjuntamos su nombre + slug (para el link público).
    if (evento.ciclo_id) {
        const { data: ciclo } = await admin.from('evento_ciclos').select('nombre, slug').eq('id', evento.ciclo_id).maybeSingle()
        ;(evento as any).ciclo = ciclo || null
    }

    const { data: entradas } = await admin.from('evento_entradas').select('*').eq('evento_id', eventoId).order('orden')
    const vendidas = await vendidasPorEntrada(admin, eventoId)
    const entradasConDisp = (entradas || []).map((e: any) => ({
        ...e, vendidas: vendidas[e.id] || 0, disponible: Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0)),
    }))

    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, comprador_nombre, comprador_contacto, medio_pago, total, estado, canal, reembolsada, created_at')
        .eq('evento_id', eventoId).order('created_at', { ascending: false })
    const ventaIds = (ventas || []).map((v: any) => v.id)
    let itemsByVenta: Record<string, any[]> = {}
    if (ventaIds.length) {
        const { data: items } = await admin.from('evento_venta_items').select('venta_id, entrada_id, cantidad, precio_unit').in('venta_id', ventaIds)
        const nombreEntrada: Record<string, string> = {}
        for (const e of (entradas || []) as any[]) nombreEntrada[e.id] = e.nombre
        for (const it of (items || []) as any[]) {
            (itemsByVenta[it.venta_id] ||= []).push({ ...it, nombre: nombreEntrada[it.entrada_id] || 'Entrada' })
        }
    }
    // Los montos ($ total y precios unitarios) solo se mandan a quien tiene finanzas.
    const ventasConItems = (ventas || []).map((v: any) => ({
        ...v,
        total: perm.finanzas ? v.total : null,
        items: (itemsByVenta[v.id] || []).map((it: any) => ({ ...it, precio_unit: perm.finanzas ? it.precio_unit : null })),
    }))

    return { ok: true as const, evento, entradas: entradasConDisp, ventas: ventasConItems, finanzas: perm.finanzas }
}

// Carga TODO el detalle de un evento en UNA sola llamada (una autenticación +
// consultas en paralelo): evento, entradas, ventas, equipo, invitados, obras del
// programa, obras disponibles para sumar, carritos y fechas hermanas. La
// liquidación (borderaux) se pide aparte porque solo la ve administración.
export async function getEventoDetalleAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const finanzas = perm.finanzas
    const canWrite = ROLES_WRITE.includes(perm.rol)

    const obraIdsEv = await obraIdsDeEvento(admin, eventoId)

    const [
        { data: evento },
        { data: entradas },
        vendidas,
        { data: ventas },
        { data: equipoData },
        { data: invitadosData },
        { data: obrasData },
        { data: obrasAll },
        { data: ventasPend },
    ] = await Promise.all([
        admin.from('eventos').select('*').eq('id', eventoId).single(),
        admin.from('evento_entradas').select('*').eq('evento_id', eventoId).order('orden'),
        vendidasPorEntrada(admin, eventoId),
        admin.from('evento_ventas').select('id, comprador_nombre, comprador_contacto, medio_pago, total, estado, canal, reembolsada, reembolso_ref, reembolso_at, created_at, token').eq('evento_id', eventoId).order('created_at', { ascending: false }),
        admin.from('evento_equipo').select('id, nombre, rol, monto, notas, created_at').eq('evento_id', eventoId).order('created_at'),
        admin.from('evento_invitados').select('id, nombre, contacto, cantidad, notas, presente, created_at').eq('evento_id', eventoId).order('created_at'),
        obraIdsEv.length ? admin.from('obra_propuestas').select('id, titulo, director, compania, duracion_min, descripcion, imagenes, flyer_url').in('id', obraIdsEv).eq('estado', 'aceptada').order('created_at') : Promise.resolve({ data: [] as any[] }),
        canWrite ? admin.from('obra_propuestas').select('id, titulo, compania').eq('estado', 'aceptada').order('created_at', { ascending: false }) : Promise.resolve({ data: [] as any[] }),
        admin.from('evento_ventas').select('id, comprador_nombre, comprador_contacto, total, created_at').eq('evento_id', eventoId).eq('estado', 'pendiente').order('created_at', { ascending: false }),
    ])
    if (!evento) return { ok: false as const, error: 'Evento no encontrado' }

    if (evento.ciclo_id) {
        const { data: ciclo } = await admin.from('evento_ciclos').select('nombre, slug').eq('id', evento.ciclo_id).maybeSingle()
        ;(evento as any).ciclo = ciclo || null
    }

    const entradasConDisp = (entradas || []).map((e: any) => ({
        ...e, vendidas: vendidas[e.id] || 0, disponible: Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0)),
    }))

    const nombreEntrada: Record<string, string> = {}
    for (const e of (entradas || []) as any[]) nombreEntrada[e.id] = e.nombre
    const allVentaIds = [...(ventas || []).map((v: any) => v.id), ...(ventasPend || []).map((v: any) => v.id)]
    const itemsByVenta: Record<string, any[]> = {}
    if (allVentaIds.length) {
        const { data: items } = await admin.from('evento_venta_items').select('venta_id, entrada_id, cantidad, precio_unit').in('venta_id', allVentaIds)
        for (const it of (items || []) as any[]) (itemsByVenta[it.venta_id] ||= []).push({ ...it, nombre: nombreEntrada[it.entrada_id] || 'Entrada' })
    }

    // Los montos solo a quien tiene finanzas.
    const ventasConItems = (ventas || []).map((v: any) => ({
        ...v, total: finanzas ? v.total : null,
        items: (itemsByVenta[v.id] || []).map((it: any) => ({ ...it, precio_unit: finanzas ? it.precio_unit : null })),
    }))

    const equipo = (equipoData || []) as any[]
    const totalEquipo = equipo.reduce((a, m) => a + Number(m.monto || 0), 0)
    const invitados = (invitadosData || []) as any[]
    const totalInvitados = invitados.reduce((a, i) => a + Number(i.cantidad || 1), 0)
    const presentes = invitados.filter(i => i.presente).reduce((a, i) => a + Number(i.cantidad || 1), 0)
    const obras = (obrasData || []) as any[]
    // Disponibles = todas las obras aceptadas que NO están ya en esta función
    // (una obra puede estar en varias funciones; solo la ocultamos de ESTA).
    const obrasDisp = (obrasAll || []).filter((o: any) => !obraIdsEv.includes(o.id))
    const carritos = (ventasPend || []).map((v: any) => ({
        id: v.id, nombre: v.comprador_nombre || 'Sin nombre', contacto: v.comprador_contacto || '',
        detalle: (itemsByVenta[v.id] || []).map((it: any) => `${it.cantidad}× ${it.nombre}`).join(' · '),
        total: finanzas ? Number(v.total || 0) : null, created_at: v.created_at,
    }))

    let fechasHermanas: any[] = []
    if (evento.ciclo_id) {
        const { data } = await admin.from('eventos').select('id, fecha, lugar').eq('ciclo_id', evento.ciclo_id).neq('id', eventoId).eq('cancelado', false).order('fecha')
        fechasHermanas = data || []
    }

    return {
        ok: true as const, evento, entradas: entradasConDisp, ventas: ventasConItems,
        equipo, totalEquipo, invitados, totalInvitados, presentes,
        obras, obrasDisp, carritos, fechasHermanas, finanzas,
    }
}

// ---- Eventos ----------------------------------------------------------------

// La fecha viene de un <input datetime-local> (hora "de pared", sin zona). La
// guardamos con el offset de Argentina (-03:00) para que no se corra 3hs al
// mostrarla (si no, 20:00 se guardaba como UTC y se veía 17:00).
function fechaArg(f?: string | null): string | null {
    if (!f) return null
    const s = String(f).trim()
    if (!s) return null
    if (/[zZ]$/.test(s) || /[+-]\d{2}:?\d{2}$/.test(s)) return s // ya trae zona → respetar
    const base = s.length === 16 ? s + ':00' : s                  // "YYYY-MM-DDTHH:mm" -> +segundos
    return base + '-03:00'
}

export async function crearEventoAction(data: { nombre: string; descripcion?: string; fecha?: string | null; fecha_fin?: string | null; sala_id?: string | null; lugar?: string; flyer_url?: string; obra_ids?: string[]; aforo?: number | null }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné un nombre al evento.' }
    const admin = getAdminClient()
    const { data: ev, error } = await admin.from('eventos').insert({
        nombre: data.nombre.trim(),
        descripcion: data.descripcion?.trim() || null,
        fecha: fechaArg(data.fecha),
        fecha_fin: fechaArg(data.fecha_fin),
        sala_id: data.sala_id || null,
        lugar: data.lugar?.trim() || null,
        flyer_url: data.flyer_url?.trim() || null,
        aforo: (data.aforo == null || Number(data.aforo) <= 0) ? null : Math.floor(Number(data.aforo)),
        created_by: perm.userId,
    }).select('id').single()
    if (error) return { ok: false as const, error: error.message }

    // Obras elegidas al crear → se vinculan a esta función (muchos-a-muchos).
    const obraIds = (data.obra_ids || []).filter(Boolean)
    if (obraIds.length) {
        await admin.from('evento_obras').upsert(obraIds.map(id => ({ evento_id: ev.id, obra_id: id })), { onConflict: 'evento_id,obra_id' })
    }
    return { ok: true as const, id: ev.id }
}

export async function editarEventoAction(eventoId: string, patch: { nombre?: string; descripcion?: string; fecha?: string | null; fecha_fin?: string | null; sala_id?: string | null; lugar?: string; flyer_url?: string | null; aforo?: number | null }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const upd: any = {}
    if (patch.nombre !== undefined) upd.nombre = patch.nombre.trim()
    if (patch.descripcion !== undefined) upd.descripcion = patch.descripcion?.trim() || null
    if (patch.fecha !== undefined) upd.fecha = fechaArg(patch.fecha)
    if (patch.fecha_fin !== undefined) upd.fecha_fin = fechaArg(patch.fecha_fin)
    if (patch.sala_id !== undefined) upd.sala_id = patch.sala_id || null
    if (patch.lugar !== undefined) upd.lugar = patch.lugar?.trim() || null
    if (patch.flyer_url !== undefined) upd.flyer_url = patch.flyer_url || null
    if (patch.aforo !== undefined) upd.aforo = (patch.aforo == null || Number(patch.aforo) <= 0) ? null : Math.floor(Number(patch.aforo))
    const { error } = await admin.from('eventos').update(upd).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function cambiarEstadoEventoAction(eventoId: string, estado: 'borrador' | 'activo' | 'finalizado') {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('eventos').update({ estado }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarEventoAction(eventoId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    // Con ventas CONFIRMADAS no se borra (hay dinero cobrado): mejor finalizarlo.
    const { count } = await admin.from('evento_ventas').select('id', { count: 'exact', head: true }).eq('evento_id', eventoId).eq('estado', 'confirmada')
    if ((count || 0) > 0) return { ok: false as const, error: 'No se puede borrar: el evento ya tiene ventas. Marcalo como finalizado.' }

    // Borramos los hijos en orden (los venta_items apuntan a las entradas, así que
    // hay que sacarlos antes de que la cascada intente borrar las entradas).
    const { data: ventas } = await admin.from('evento_ventas').select('id').eq('evento_id', eventoId)
    const ventaIds = (ventas || []).map((v: any) => v.id)
    if (ventaIds.length) {
        await admin.from('evento_tickets').delete().in('venta_id', ventaIds)
        await admin.from('evento_venta_items').delete().in('venta_id', ventaIds)
    }
    await admin.from('evento_ventas').delete().eq('evento_id', eventoId)
    await admin.from('evento_entradas').delete().eq('evento_id', eventoId)
    await admin.from('evento_gastos').delete().eq('evento_id', eventoId)
    await admin.from('evento_equipo').delete().eq('evento_id', eventoId)
    await admin.from('evento_invitados').delete().eq('evento_id', eventoId)
    // Desvinculamos las obras de esta función (las obras no se borran, pueden
    // estar en otras funciones).
    await admin.from('evento_obras').delete().eq('evento_id', eventoId)

    const { error } = await admin.from('eventos').delete().eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Tipos de entrada -------------------------------------------------------

export async function guardarEntradaAction(data: { id?: string; evento_id: string; nombre: string; precio: number; cupo: number; orden?: number; oculta?: boolean; codigo_promo?: string; obra_id?: string | null }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné un nombre a la entrada.' }
    const admin = getAdminClient()
    const oculta = !!data.oculta
    const row = {
        evento_id: data.evento_id,
        nombre: data.nombre.trim(),
        precio: Number(data.precio) || 0,
        cupo: Math.max(0, Math.floor(Number(data.cupo) || 0)),
        orden: Number(data.orden) || 0,
        oculta,
        // Solo las ocultas usan código de promo; para las visibles lo limpiamos.
        codigo_promo: oculta ? (data.codigo_promo?.trim() || null) : null,
        // A qué obra pertenece esta entrada (para liquidar por compañía). NULL = general.
        obra_id: data.obra_id || null,
    }
    if (data.id) {
        const { error } = await admin.from('evento_entradas').update(row).eq('id', data.id)
        if (error) return { ok: false as const, error: error.message }
        return { ok: true as const }
    }
    const { error } = await admin.from('evento_entradas').insert(row)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarEntradaAction(entradaId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { count } = await admin.from('evento_venta_items').select('id', { count: 'exact', head: true }).eq('entrada_id', entradaId)
    if ((count || 0) > 0) return { ok: false as const, error: 'No se puede borrar: ya tiene ventas. Podés poner el cupo en 0.' }
    const { error } = await admin.from('evento_entradas').delete().eq('id', entradaId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Ventas -----------------------------------------------------------------

export async function registrarVentaAction(data: {
    evento_id: string
    comprador_nombre?: string
    comprador_contacto?: string
    comprador_email?: string
    medio_pago?: string
    items: { entrada_id: string; cantidad: number }[]
}) {
    // Registrar una venta en mostrador es operar la puerta: lo puede hacer el
    // staff de escritura o quien controla las entradas (flag acceso_curaduria),
    // igual que el check-in. No crea movimiento de caja (va a evento_ventas).
    const perm = await requireCheckin()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()

    const items = (data.items || []).filter(i => i.entrada_id && Number(i.cantidad) > 0)
    if (!items.length) return { ok: false as const, error: 'Elegí al menos una entrada.' }

    const { data: evChk } = await admin.from('eventos').select('cancelado, aforo').eq('id', data.evento_id).maybeSingle()
    if (evChk?.cancelado) return { ok: false as const, error: 'Esta función está cancelada.' }

    // Traer entradas + validar cupo disponible
    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre, precio, cupo').eq('evento_id', data.evento_id)
    const mapa: Record<string, any> = {}
    for (const e of (entradas || []) as any[]) mapa[e.id] = e
    const vendidas = await vendidasPorEntrada(admin, data.evento_id)

    let total = 0, totalCant = 0
    const rows: any[] = []
    for (const it of items) {
        const e = mapa[it.entrada_id]
        if (!e) return { ok: false as const, error: 'Entrada inválida.' }
        const disp = Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0))
        const cant = Math.floor(Number(it.cantidad))
        if (cant > disp) return { ok: false as const, error: `No hay cupo suficiente de "${e.nombre}" (quedan ${disp}).` }
        total += cant * Number(e.precio || 0)
        totalCant += cant
        rows.push({ entrada_id: e.id, cantidad: cant, precio_unit: Number(e.precio || 0) })
    }
    // Control de AFORO total del evento (además del cupo por tipo de entrada).
    const aforo = Number(evChk?.aforo || 0)
    if (aforo > 0) {
        const yaVend = Object.values(vendidas).reduce((a: number, n: any) => a + (n || 0), 0)
        const libres = Math.max(0, aforo - yaVend)
        if (totalCant > libres) return { ok: false as const, error: `No hay lugar: el aforo del evento es ${aforo} y quedan ${libres}.` }
    }
    // El 10% de servicio se suma arriba del valor de las entradas.
    const totalFinal = total + montoServicio(total)
    const token = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36))

    const { data: venta, error } = await admin.from('evento_ventas').insert({
        evento_id: data.evento_id,
        comprador_nombre: data.comprador_nombre?.trim() || null,
        comprador_contacto: data.comprador_contacto?.trim() || null,
        comprador_email: data.comprador_email?.trim() || null,
        medio_pago: data.medio_pago || 'efectivo',
        total: totalFinal,
        estado: 'confirmada', canal: 'mostrador', token,
        vendido_por: perm.userId,
    }).select('id').single()
    if (error || !venta) return { ok: false as const, error: error?.message || 'No se pudo registrar la venta.' }

    const { error: errItems } = await admin.from('evento_venta_items').insert(rows.map(r => ({ ...r, venta_id: venta.id })))
    if (errItems) {
        await admin.from('evento_ventas').delete().eq('id', venta.id) // rollback best-effort
        return { ok: false as const, error: errItems.message }
    }

    // Generamos un ticket con QR por cada unidad, para que el check-in valga
    // también para las ventas de mostrador (mismo formato que las online).
    const ticketsMostrador: any[] = []
    for (const r of rows) {
        for (let n = 0; n < r.cantidad; n++) {
            ticketsMostrador.push({
                venta_id: venta.id, entrada_id: r.entrada_id,
                codigo: `E-${String(venta.id).slice(0, 8)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
            })
        }
    }
    if (ticketsMostrador.length) await admin.from('evento_tickets').insert(ticketsMostrador)

    // Si dejó email, le mandamos la entrada+QR por mail (si Resend está prendido).
    const emailMostrador = data.comprador_email?.trim()
    if (emailMostrador && emailMostrador.includes('@')) {
        try {
            const { data: evNom } = await admin.from('eventos').select('nombre').eq('id', data.evento_id).maybeSingle()
            const { enviarMail, mailEntradaHTML } = await import('@/lib/mail')
            await enviarMail({
                to: emailMostrador, subject: `Tus entradas · ${evNom?.nombre || 'Evento'}`,
                html: mailEntradaHTML({ comprador: data.comprador_nombre, evento: evNom?.nombre || 'Evento', ventaId: venta.id, token, cantidad: ticketsMostrador.length }),
            })
        } catch { /* mail best-effort */ }
    }

    return { ok: true as const, id: venta.id, total: totalFinal, token }
}

export async function anularVentaAction(ventaId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('evento_ventas').update({ estado: 'anulada' }).eq('id', ventaId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Reembolsos / devoluciones ----------------------------------------------

// Devuelve el pago en Mercado Pago (refund total). Idempotente por venta.
async function reembolsarPagoMP(paymentId: string, ventaId: string): Promise<{ ok: boolean; refundId?: string; error?: string }> {
    try {
        const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}/refunds`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.MP_ACCESS_TOKEN || ''}`,
                'Content-Type': 'application/json',
                'X-Idempotency-Key': `refund-${ventaId}`,
            },
            body: JSON.stringify({}), // sin amount = reembolso total
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) return { ok: false, error: data?.message || `MP respondió ${res.status}` }
        return { ok: true, refundId: String(data?.id ?? '') }
    } catch (e: any) {
        return { ok: false, error: e?.message || 'No se pudo contactar a Mercado Pago' }
    }
}

// Reembolsa UNA venta: online -> refund por MP; mostrador -> devolución en mano.
// En ambos casos la venta queda 'anulada' (libera cupo + invalida sus QR).
export async function reembolsarVentaAction(ventaId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()

    const { data: v } = await admin.from('evento_ventas')
        .select('id, estado, canal, mp_payment_id, total, reembolsada').eq('id', ventaId).maybeSingle()
    if (!v) return { ok: false as const, error: 'Venta no encontrada.' }
    if (v.reembolsada) return { ok: false as const, error: 'Esta venta ya fue reembolsada.' }

    let ref = 'manual'
    if (v.canal === 'online' && v.mp_payment_id) {
        const r = await reembolsarPagoMP(v.mp_payment_id, v.id)
        if (!r.ok) return { ok: false as const, error: `No se pudo reembolsar en Mercado Pago: ${r.error}` }
        ref = r.refundId || 'mp'
    }

    const { error } = await admin.from('evento_ventas')
        .update({ estado: 'anulada', reembolsada: true, reembolso_at: new Date().toISOString(), reembolso_ref: ref })
        .eq('id', ventaId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const, canal: v.canal, total: Number(v.total || 0), viaMP: ref !== 'manual' }
}

// Cancela la función entera: reembolsa todas las ventas confirmadas, marca la
// función cancelada (corta ventas nuevas) y devuelve la lista de compradores
// (con contacto) para avisarles + un mensaje listo.
export async function cancelarEventoAction(eventoId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()

    const { data: ev } = await admin.from('eventos').select('id, nombre, fecha, cancelado').eq('id', eventoId).maybeSingle()
    if (!ev) return { ok: false as const, error: 'Función no encontrada.' }

    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, comprador_nombre, comprador_contacto, canal, mp_payment_id, total, reembolsada')
        .eq('evento_id', eventoId).eq('estado', 'confirmada')

    const afectados: any[] = []
    let reembolsadasOk = 0, fallidas = 0, montoTotal = 0
    for (const v of (ventas || []) as any[]) {
        let ref = 'manual', okRef = true, err = ''
        if (v.canal === 'online' && v.mp_payment_id && !v.reembolsada) {
            const r = await reembolsarPagoMP(v.mp_payment_id, v.id)
            if (r.ok) ref = r.refundId || 'mp'; else { okRef = false; err = r.error || 'Error MP' }
        }
        if (okRef) {
            await admin.from('evento_ventas').update({
                estado: 'anulada', reembolsada: true, reembolso_at: new Date().toISOString(), reembolso_ref: ref,
            }).eq('id', v.id)
            reembolsadasOk++; montoTotal += Number(v.total || 0)
        } else {
            // No pudimos reembolsar en MP: la dejamos confirmada para reintentar a mano.
            fallidas++
        }
        afectados.push({
            nombre: v.comprador_nombre || 'Sin nombre', contacto: v.comprador_contacto || '',
            canal: v.canal || 'mostrador', total: Number(v.total || 0), reembolso: okRef ? (ref === 'manual' ? 'en mano' : 'MP') : `FALLÓ (${err})`,
        })
    }

    await admin.from('eventos').update({
        cancelado: true, cancelado_at: new Date().toISOString(), estado: 'finalizado', venta_online: false,
    }).eq('id', eventoId)

    // Aviso a recep/admin (los compradores no son suscriptores de ManyChat:
    // el aviso a ellos se manda a mano con la lista que devolvemos).
    try {
        const { data: staff } = await admin.from('profiles').select('id').in('rol', ['admin', 'recepcion'])
        if (staff?.length) await admin.from('notificaciones').insert(staff.map((s: any) => ({
            usuario_id: s.id, titulo: '⛔ Función cancelada',
            mensaje: `Se canceló "${ev.nombre}". ${reembolsadasOk} venta(s) reembolsada(s)${fallidas ? `, ${fallidas} con error de MP` : ''}.`,
            link: '/eventos', categoria: 'evento',
        })))
    } catch { /* best-effort */ }

    return { ok: true as const, nombre: ev.nombre, reembolsadasOk, fallidas, montoTotal, afectados }
}

export async function toggleVentaOnlineAction(eventoId: string, valor: boolean) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('eventos').update({ venta_online: valor }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function toggleOcultoCarteleraAction(eventoId: string, valor: boolean) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('eventos').update({ oculto_cartelera: valor }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ============================================================================
// PÚBLICO — venta online de entradas (sin cuenta)
// ============================================================================

// Una función está "caducada" cuando su DÍA (hora Argentina, UTC-3) ya pasó. Una
// función de HOY se sigue vendiendo todo el día (aunque su fecha sea 00:00); recién
// se corta a partir del día siguiente. Sin fecha cargada, no se bloquea.
function funcionCaducada(fecha?: string | null): boolean {
    if (!fecha) return false
    const ev = new Date(new Date(fecha).getTime() - 3 * 3600_000)
    const hoy = new Date(Date.now() - 3 * 3600_000)
    const evDia = Date.UTC(ev.getUTCFullYear(), ev.getUTCMonth(), ev.getUTCDate())
    const hoyDia = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate())
    return evDia < hoyDia
}

// Evento + entradas disponibles, SOLO si está activo, con venta online habilitada
// y la función no pasó (día en hora Argentina).
export async function getEventoPublicoAction(eventoId: string, promo?: string) {
    const admin = getAdminClient()
    const { data: evento } = await admin.from('eventos')
        .select('id, nombre, descripcion, fecha, lugar, estado, venta_online, flyer_url').eq('id', eventoId).maybeSingle()
    if (!evento || !evento.venta_online || evento.estado !== 'activo' || funcionCaducada(evento.fecha)) return null

    const { data: entradas } = await admin.from('evento_entradas').select('*').eq('evento_id', eventoId).eq('activo', true).order('orden')
    const vendidas = await vendidasPorEntrada(admin, eventoId)
    const promoCode = (promo || '').trim()
    const entradasDisp = (entradas || [])
        // Las ocultas solo aparecen si el link trae su código de promo.
        .filter((e: any) => !e.oculta || (!!promoCode && e.codigo_promo === promoCode))
        .map((e: any) => ({
            id: e.id, nombre: e.nombre, precio: Number(e.precio),
            disponible: Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0)),
        }))
    // Programa: obras vinculadas a la función (para lucir cada compañía en público).
    const obraIdsPub = await obraIdsDeEvento(admin, eventoId)
    const { data: obrasProg } = obraIdsPub.length ? await admin.from('obra_propuestas')
        .select('id, titulo, compania, director, duracion_min, descripcion, imagenes, flyer_url')
        .in('id', obraIdsPub).eq('estado', 'aceptada').order('created_at') : { data: [] as any[] }
    const obras = (obrasProg || []).map((o: any) => {
        // Todas las imágenes de la obra (flyer primero, después el carrusel), sin repetir.
        const imagenes = [...new Set([o.flyer_url, ...(o.imagenes || [])].filter(Boolean))] as string[]
        return {
            id: o.id, titulo: o.titulo, compania: o.compania || null, director: o.director || null,
            duracion_min: o.duracion_min || null, descripcion: o.descripcion || null,
            imagen: imagenes[0] || null, imagenes,
        }
    })

    return {
        id: evento.id, nombre: evento.nombre, descripcion: evento.descripcion,
        fecha: evento.fecha, lugar: evento.lugar, flyer_url: evento.flyer_url, entradas: entradasDisp, obras,
    }
}

// Crea la orden (venta pendiente) online y devuelve el id + token para el pago.
export async function crearOrdenEventoAction(payload: {
    evento_id: string
    comprador_nombre: string
    comprador_email: string
    comprador_contacto?: string
    items: { entrada_id: string; cantidad: number }[]
    cia?: string // obra/compañía que refirió la venta (del link ?cia=); null = Piso 2
}) {
    const admin = getAdminClient()
    const { data: evento } = await admin.from('eventos').select('id, estado, venta_online, aforo, fecha').eq('id', payload.evento_id).maybeSingle()
    if (!evento || !evento.venta_online || evento.estado !== 'activo') return { ok: false as const, error: 'El evento no está disponible para compra online.' }
    if (funcionCaducada(evento.fecha)) return { ok: false as const, error: 'Esta función ya pasó: no se pueden comprar entradas.' }
    if (!payload.comprador_nombre?.trim()) return { ok: false as const, error: 'Completá tu nombre.' }
    if (!payload.comprador_email?.includes('@')) return { ok: false as const, error: 'Completá un email válido.' }

    const items = (payload.items || []).filter(i => i.entrada_id && Number(i.cantidad) > 0)
    if (!items.length) return { ok: false as const, error: 'Elegí al menos una entrada.' }

    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre, precio, cupo').eq('evento_id', payload.evento_id)
    const mapa: Record<string, any> = {}
    for (const e of (entradas || []) as any[]) mapa[e.id] = e
    const vendidas = await vendidasPorEntrada(admin, payload.evento_id)

    let total = 0, totalCant = 0
    const filas: any[] = []
    for (const it of items) {
        const e = mapa[it.entrada_id]
        if (!e) return { ok: false as const, error: 'Entrada inválida.' }
        const disp = Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0))
        const cant = Math.floor(Number(it.cantidad))
        if (cant > disp) return { ok: false as const, error: `No hay cupo suficiente de "${e.nombre}" (quedan ${disp}).` }
        total += cant * Number(e.precio || 0)
        totalCant += cant
        filas.push({ entrada_id: e.id, cantidad: cant, precio_unit: Number(e.precio || 0) })
    }
    if (total <= 0) return { ok: false as const, error: 'El total debe ser mayor a 0.' }
    // Control de AFORO total.
    const aforo = Number(evento?.aforo || 0)
    if (aforo > 0) {
        const yaVend = Object.values(vendidas).reduce((a: number, n: any) => a + (n || 0), 0)
        const libres = Math.max(0, aforo - yaVend)
        if (totalCant > libres) return { ok: false as const, error: `No hay lugar: quedan ${libres} de ${aforo}.` }
    }
    // Atribución por compañía: validamos que la obra del link esté en este evento.
    let obraOrigen: string | null = null
    if (payload.cia) {
        const { data: ob } = await admin.from('evento_obras').select('obra_id').eq('evento_id', payload.evento_id).eq('obra_id', payload.cia).maybeSingle()
        obraOrigen = ob?.obra_id || null
    }
    // El 10% de servicio se suma arriba del valor de las entradas.
    const totalFinal = total + montoServicio(total)

    const token = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36))
    const { data: venta, error } = await admin.from('evento_ventas').insert({
        evento_id: payload.evento_id,
        comprador_nombre: payload.comprador_nombre.trim(),
        comprador_contacto: payload.comprador_contacto?.trim() || payload.comprador_email.trim(),
        comprador_email: payload.comprador_email.trim(),
        medio_pago: 'mercadopago', total: totalFinal, estado: 'pendiente', canal: 'online', token,
        obra_origen: obraOrigen,
    }).select('id').single()
    if (error || !venta) return { ok: false as const, error: error?.message || 'No se pudo crear la orden.' }

    const { error: errItems } = await admin.from('evento_venta_items').insert(filas.map(f => ({ ...f, venta_id: venta.id })))
    if (errItems) { await admin.from('evento_ventas').delete().eq('id', venta.id); return { ok: false as const, error: errItems.message } }

    return { ok: true as const, ventaId: venta.id, token, total: totalFinal }
}

// ============================================================================
// CHECK-IN (Fase 3) — escaneo del QR en la puerta + reportes
// ============================================================================

// Lógica de validación de un ticket (compartida por el check-in del staff y el
// de la puerta externa). Recibe el admin ya resuelto.
async function validarTicketConAdmin(admin: any, eventoId: string, codigo: string) {
    const cod = (codigo || '').trim()
    if (!cod) return { estado: 'error' as const, msg: 'Código vacío' }

    const { data: tk } = await admin.from('evento_tickets').select('id, venta_id, entrada_id, usado, usado_at').eq('codigo', cod).maybeSingle()
    if (!tk) return { estado: 'invalida' as const, msg: 'Entrada no encontrada' }

    const { data: venta } = await admin.from('evento_ventas').select('evento_id, comprador_nombre, estado').eq('id', tk.venta_id).maybeSingle()
    if (!venta || venta.evento_id !== eventoId) return { estado: 'otro_evento' as const, msg: 'Esta entrada es de otro evento' }
    if (venta.estado === 'anulada') return { estado: 'anulada' as const, msg: 'La venta de esta entrada fue anulada' }

    const { data: ent } = await admin.from('evento_entradas').select('nombre').eq('id', tk.entrada_id).maybeSingle()
    const info = { entrada: ent?.nombre || 'Entrada', comprador: venta.comprador_nombre || 'Sin nombre' }

    if (tk.usado) return { estado: 'usada' as const, msg: 'Esta entrada YA fue usada', usadoAt: tk.usado_at, ...info }

    await admin.from('evento_tickets').update({ usado: true, usado_at: new Date().toISOString() }).eq('id', tk.id)
    return { estado: 'valida' as const, msg: '¡Adelante!', ...info }
}

// Valida un ticket por su código (lo que trae el QR) para un evento dado.
// Si es válido y no usado, lo marca usado. Devuelve el resultado para la UI.
export async function validarTicketAction(eventoId: string, codigo: string) {
    const perm = await requireCheckin()
    if (!perm.ok) return { estado: 'error' as const, msg: perm.error || 'Sin permisos' }
    const admin = getAdminClient()
    return await validarTicketConAdmin(admin, eventoId, codigo)
}

// Deshace un check-in (por si escanearon de más).
export async function desmarcarTicketAction(codigo: string) {
    const perm = await requireCheckin()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('evento_tickets').update({ usado: false, usado_at: null }).eq('codigo', (codigo || '').trim())
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// Progreso de check-in de un evento (usadas / total de entradas confirmadas).
export async function getCheckinStatsAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, nombre: '', total: 0, usados: 0 }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('nombre').eq('id', eventoId).maybeSingle()
    const { data: ventas } = await admin.from('evento_ventas').select('id').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const ids = (ventas || []).map((v: any) => v.id)
    if (!ids.length) return { ok: true as const, nombre: ev?.nombre || 'Evento', total: 0, usados: 0 }
    const { data: tks } = await admin.from('evento_tickets').select('usado').in('venta_id', ids)
    const total = (tks || []).length
    const usados = (tks || []).filter((t: any) => t.usado).length
    return { ok: true as const, nombre: ev?.nombre || 'Evento', total, usados }
}

// Reporte completo de un evento: desglose por tipo/canal/medio, check-in y
// listado de compradores (para ver en pantalla y exportar a CSV).
export async function getReporteEventoAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!perm.finanzas) return { ok: false as const, error: 'Solo administración puede ver los montos.' }
    const admin = getAdminClient()

    const { data: evento } = await admin.from('eventos').select('nombre, fecha, lugar').eq('id', eventoId).maybeSingle()
    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre, precio, cupo, orden').eq('evento_id', eventoId).order('orden')
    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, comprador_nombre, comprador_contacto, medio_pago, total, canal, created_at, obra_origen')
        .eq('evento_id', eventoId).eq('estado', 'confirmada').order('created_at', { ascending: false })

    // Nombre de cada obra/compañía del evento (para atribuir ventas por compañía).
    const obraIdsRep = await obraIdsDeEvento(admin, eventoId)
    const { data: obrasEv } = obraIdsRep.length ? await admin.from('obra_propuestas').select('id, titulo, compania').in('id', obraIdsRep) : { data: [] as any[] }
    // Etiqueta = nombre de la OBRA; si además tiene compañía cargada (no "-"), la
    // sumamos. Así nunca queda vacío aunque la compañía no esté puesta.
    const nombreObra: Record<string, string> = {}
    for (const o of (obrasEv || []) as any[]) {
        const tit = (o.titulo || '').trim()
        const comp = (o.compania || '').trim()
        const compOk = comp && comp !== '-'
        nombreObra[o.id] = tit ? (compOk ? `${tit} · ${comp}` : tit) : (compOk ? comp : 'Obra')
    }

    const ventaIds = (ventas || []).map((v: any) => v.id)
    let items: any[] = [], tickets: any[] = []
    if (ventaIds.length) {
        const [it, tk] = await Promise.all([
            admin.from('evento_venta_items').select('venta_id, entrada_id, cantidad, precio_unit').in('venta_id', ventaIds),
            admin.from('evento_tickets').select('venta_id, usado').in('venta_id', ventaIds),
        ])
        items = it.data || []; tickets = tk.data || []
    }

    const nombreEnt: Record<string, string> = {}
    for (const e of (entradas || []) as any[]) nombreEnt[e.id] = e.nombre

    // Por tipo de entrada
    const porTipo = (entradas || []).map((e: any) => {
        const its = items.filter(i => i.entrada_id === e.id)
        const vendidas = its.reduce((s, i) => s + (i.cantidad || 0), 0)
        const recaudado = its.reduce((s, i) => s + (i.cantidad || 0) * Number(i.precio_unit || 0), 0)
        return { nombre: e.nombre, precio: Number(e.precio), cupo: e.cupo || 0, vendidas, disponible: Math.max(0, (e.cupo || 0) - vendidas), recaudado }
    })

    // Por canal y medio de pago
    const porCanal: Record<string, { cant: number; monto: number }> = {}
    const porMedio: Record<string, { cant: number; monto: number }> = {}
    for (const v of (ventas || []) as any[]) {
        const c = v.canal || 'mostrador', m = v.medio_pago || 'efectivo'
        porCanal[c] = { cant: (porCanal[c]?.cant || 0) + 1, monto: (porCanal[c]?.monto || 0) + Number(v.total || 0) }
        porMedio[m] = { cant: (porMedio[m]?.cant || 0) + 1, monto: (porMedio[m]?.monto || 0) + Number(v.total || 0) }
    }

    // Por compañía (atribución): quién trajo cada venta. Sin obra_origen = Piso 2.
    const cantPorVenta: Record<string, number> = {}
    for (const it of items) cantPorVenta[it.venta_id] = (cantPorVenta[it.venta_id] || 0) + (it.cantidad || 0)
    const porCompania: Record<string, { cant: number; monto: number }> = {}
    for (const v of (ventas || []) as any[]) {
        const nom = v.obra_origen ? (nombreObra[v.obra_origen] || 'Compañía') : 'Piso 2 (directo)'
        porCompania[nom] = {
            cant: (porCompania[nom]?.cant || 0) + (cantPorVenta[v.id] || 0),
            monto: (porCompania[nom]?.monto || 0) + Number(v.total || 0),
        }
    }

    // Check-in
    const totalTickets = tickets.length
    const usados = tickets.filter(t => t.usado).length

    // Filas (listado de compradores) para pantalla / CSV
    const filas = (ventas || []).map((v: any) => {
        const its = items.filter(i => i.venta_id === v.id)
        const tks = tickets.filter(t => t.venta_id === v.id)
        return {
            comprador: v.comprador_nombre || 'Sin nombre',
            contacto: v.comprador_contacto || '',
            detalle: its.map(i => `${i.cantidad}× ${nombreEnt[i.entrada_id] || 'Entrada'}`).join(' · '),
            entradas: its.reduce((s, i) => s + (i.cantidad || 0), 0),
            total: Number(v.total || 0),
            canal: v.canal || 'mostrador',
            medio: v.medio_pago || 'efectivo',
            ingresados: `${tks.filter(t => t.usado).length}/${tks.length}`,
            fecha: v.created_at,
        }
    })

    const recaudado = (ventas || []).reduce((s: number, v: any) => s + Number(v.total || 0), 0)
    const vendidasTot = porTipo.reduce((s, t) => s + t.vendidas, 0)
    const cupoTot = porTipo.reduce((s, t) => s + t.cupo, 0)

    return {
        ok: true as const,
        evento: { nombre: evento?.nombre || 'Evento', fecha: evento?.fecha || null, lugar: evento?.lugar || null },
        totales: { recaudado, vendidas: vendidasTot, cupo: cupoTot, ventas: (ventas || []).length, ingresados: usados, tickets: totalTickets },
        porTipo, porCanal, porMedio, porCompania, filas,
    }
}

// ============================================================================
// ACCESO DE LA COMPAÑÍA — link propio por función; el elenco ve SUS ventas en
// vivo, sin acceso al resto del sistema.
// ============================================================================

// Admin: obtiene (o genera) el token del link de la compañía para un evento.
export async function getLinkCompaniaAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('token_compania').eq('id', eventoId).maybeSingle()
    if (!ev) return { ok: false as const, error: 'Evento no encontrado' }
    let token = ev.token_compania
    if (!token) {
        token = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36))
        await admin.from('eventos').update({ token_compania: token }).eq('id', eventoId)
    }
    return { ok: true as const, token }
}

// Público (por token): ventas del evento en vivo, SOLO agregados (sin datos de
// los compradores ni acceso a otra cosa).
export async function getVentasCompaniaAction(eventoId: string, token: string) {
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('nombre, fecha, lugar, token_compania').eq('id', eventoId).maybeSingle()
    if (!ev || !token || ev.token_compania !== token) return { ok: false as const, error: 'Link inválido' }

    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre, precio, cupo, orden').eq('evento_id', eventoId).order('orden')
    const { data: ventas } = await admin.from('evento_ventas').select('id, total').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const vids = (ventas || []).map((v: any) => v.id)
    let items: any[] = []
    if (vids.length) { const { data } = await admin.from('evento_venta_items').select('entrada_id, cantidad, precio_unit').in('venta_id', vids); items = data || [] }

    const porTipo = (entradas || []).map((e: any) => {
        const its = items.filter(i => i.entrada_id === e.id)
        const vend = its.reduce((s, i) => s + (i.cantidad || 0), 0)
        return { nombre: e.nombre, precio: Number(e.precio), cupo: e.cupo || 0, vendidas: vend, disponible: Math.max(0, (e.cupo || 0) - vend), recaudado: its.reduce((s, i) => s + (i.cantidad || 0) * Number(i.precio_unit || 0), 0) }
    })
    // Recaudación que ve la compañía = valor de las entradas (base), SIN el 10%
    // de servicio (ese cargo es de Piso 2 y no forma parte del reparto).
    const recaudado = porTipo.reduce((s, t) => s + t.recaudado, 0)
    const vendidas = porTipo.reduce((s, t) => s + t.vendidas, 0)
    const cupo = porTipo.reduce((s, t) => s + t.cupo, 0)
    return {
        ok: true as const,
        evento: { nombre: ev.nombre, fecha: ev.fecha, lugar: ev.lugar },
        porTipo, recaudado, vendidas, cupo, soldOut: cupo > 0 && vendidas >= cupo,
    }
}

// Entradas (con su código para el QR) de una venta pagada — página pública por token.
export async function getEntradasPublicasAction(ventaId: string, token: string) {
    const admin = getAdminClient()
    const { data: venta } = await admin.from('evento_ventas')
        .select('id, evento_id, comprador_nombre, estado, total, token').eq('id', ventaId).maybeSingle()
    if (!venta || !token || venta.token !== token) return { ok: false as const, error: 'Entradas no encontradas.' }

    const { data: evento } = await admin.from('eventos').select('nombre, fecha, lugar').eq('id', venta.evento_id).maybeSingle()
    const { data: tickets } = await admin.from('evento_tickets')
        .select('codigo, entrada_id, usado').eq('venta_id', ventaId).order('created_at')
    const entradaIds = [...new Set((tickets || []).map((t: any) => t.entrada_id))]
    const nombreEntrada: Record<string, string> = {}
    if (entradaIds.length) {
        const { data: ents } = await admin.from('evento_entradas').select('id, nombre').in('id', entradaIds)
        for (const e of (ents || []) as any[]) nombreEntrada[e.id] = e.nombre
    }
    return {
        ok: true as const,
        estado: venta.estado, comprador: venta.comprador_nombre, total: Number(venta.total),
        evento: { nombre: evento?.nombre || 'Evento', fecha: evento?.fecha || null, lugar: evento?.lugar || null },
        tickets: (tickets || []).map((t: any) => ({ codigo: t.codigo, entrada: nombreEntrada[t.entrada_id] || 'Entrada', usado: t.usado })),
    }
}

// ---- Ficha técnica (Fase 2) -------------------------------------------------
// El "perfil vivo" de la obra: sonido, luces, proyecciones, armado, datos de
// función y acuerdo de sala. Se guarda como JSON en el evento y el equipo la
// edita las veces que haga falta.

export async function getFichaTecnicaAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { data: evento } = await admin.from('eventos')
        .select('id, nombre, ficha_tecnica').eq('id', eventoId).single()
    if (!evento) return { ok: false as const, error: 'Evento no encontrado' }

    // Necesidades que cargaron las compañías al postularse (viven en la ficha de
    // cada obra vinculada a esta función). Las mostramos para que la técnica las
    // tenga a mano al armar la ficha.
    const { data: obras } = await admin.from('obra_propuestas')
        .select('titulo, compania, ficha_tecnica').eq('evento_id', eventoId).eq('estado', 'aceptada')
    const necesidadesCompania = (obras || [])
        .map((o: any) => ({ titulo: o.titulo, compania: o.compania || null, texto: (o.ficha_tecnica?.necesidades_compania || '').trim() }))
        .filter((o: any) => o.texto)

    return { ok: true as const, nombre: evento.nombre, ficha: evento.ficha_tecnica || {}, necesidadesCompania }
}

export async function guardarFichaTecnicaAction(eventoId: string, ficha: Record<string, any>) {
    const perm = await requireFichaWrite()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const payload = { ...(ficha || {}), _updated_at: new Date().toISOString(), _updated_by: perm.userId }
    const { error } = await admin.from('eventos').update({ ficha_tecnica: payload }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Equipo de función ------------------------------------------------------
// Quién trabajó en la función y su cachet. Son los gastos que alimentan el Borderaux.

export async function getEquipoAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, equipo: [] as any[], totalEquipo: 0 }
    const admin = getAdminClient()
    const { data } = await admin.from('evento_equipo')
        .select('id, nombre, rol, monto, notas, created_at').eq('evento_id', eventoId).order('created_at')
    const equipo = (data || []) as any[]
    const totalEquipo = equipo.reduce((a, m) => a + Number(m.monto || 0), 0)
    return { ok: true as const, equipo, totalEquipo }
}

export async function guardarMiembroEquipoAction(data: { id?: string; evento_id: string; nombre: string; rol?: string; monto?: number; notas?: string }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné el nombre de quien trabajó.' }
    const admin = getAdminClient()
    const row = {
        evento_id: data.evento_id,
        nombre: data.nombre.trim(),
        rol: data.rol?.trim() || null,
        monto: Math.max(0, Number(data.monto) || 0),
        notas: data.notas?.trim() || null,
    }
    if (data.id) {
        const { error } = await admin.from('evento_equipo').update(row).eq('id', data.id)
        if (error) return { ok: false as const, error: error.message }
        return { ok: true as const }
    }
    const { error } = await admin.from('evento_equipo').insert({ ...row, created_by: perm.userId })
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarMiembroEquipoAction(id: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('evento_equipo').delete().eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Borderaux / liquidación ------------------------------------------------
// Ingresos (ventas confirmadas) menos deducciones (equipo de función + gastos)
// y reparto del neto entre compañía y Piso 2 según un % configurable.
// Pendiente (para el final): tratamiento del 10% de servicio.

export async function getBorderauxAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!perm.finanzas) return { ok: false as const, error: 'Solo administración puede ver la liquidación.' }
    const admin = getAdminClient()

    const { data: ev } = await admin.from('eventos')
        .select('nombre, reparto_compania_pct, borderaux_incluir_equipo').eq('id', eventoId).single()
    if (!ev) return { ok: false as const, error: 'Evento no encontrado' }

    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, total, estado, obra_origen').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const ingresos = (ventas || []).reduce((a: number, v: any) => a + Number(v.total || 0), 0)
    const ventasCount = (ventas || []).length

    // La atribución a cada compañía es POR EL LINK con que entró la venta
    // (evento_ventas.obra_origen). Sin link = Piso 2. Acumulamos base (valor de
    // las entradas, sin el 10% de servicio) y unidades por compañía de origen.
    const ventaIds = (ventas || []).map((v: any) => v.id)
    const origenDeVenta: Record<string, string | null> = {}
    for (const v of (ventas || []) as any[]) origenDeVenta[v.id] = v.obra_origen || null

    let baseEntradas = 0
    const basePorObraOrigen: Record<string, number> = {}   // clave: obra_origen o '' (Piso 2)
    const vendidasPorObraOrigen: Record<string, number> = {}
    if (ventaIds.length) {
        const { data: items } = await admin.from('evento_venta_items').select('venta_id, cantidad, precio_unit').in('venta_id', ventaIds)
        for (const it of (items || []) as any[]) {
            const sub = Number(it.cantidad || 0) * Number(it.precio_unit || 0)
            baseEntradas += sub
            const k = origenDeVenta[it.venta_id] || ''
            basePorObraOrigen[k] = (basePorObraOrigen[k] || 0) + sub
            vendidasPorObraOrigen[k] = (vendidasPorObraOrigen[k] || 0) + Number(it.cantidad || 0)
        }
    }
    const servicio = Math.max(0, ingresos - baseEntradas)

    const { data: equipoRows } = await admin.from('evento_equipo').select('monto').eq('evento_id', eventoId)
    const totalEquipo = (equipoRows || []).reduce((a: number, m: any) => a + Number(m.monto || 0), 0)

    const { data: gastos } = await admin.from('evento_gastos')
        .select('id, concepto, monto, created_at').eq('evento_id', eventoId).order('created_at')
    const totalGastos = (gastos || []).reduce((a: number, g: any) => a + Number(g.monto || 0), 0)

    const incluirEquipo = ev.borderaux_incluir_equipo !== false
    const deducido = totalGastos + (incluirEquipo ? totalEquipo : 0)
    // El reparto se hace sobre el VALOR BASE de las entradas (sin el servicio).
    const neto = baseEntradas - deducido
    const pct = Number(ev.reparto_compania_pct ?? 70)
    const compania = Math.round(neto * pct) / 100
    const piso2Reparto = neto - compania
    // El 10% de servicio va entero a Piso 2, aparte del reparto.
    const piso2 = piso2Reparto + servicio

    // ---- Liquidación POR OBRA (programa con varias compañías) ----------------
    // A cada compañía se le paga: base de SUS entradas × su %. Los gastos internos
    // (equipo/gastos que paga Piso 2) NO se reparten: quedan en la admin general y
    // los absorbe Piso 2. La base sin obra asignada también va a Piso 2.
    const obraIdsBord = await obraIdsDeEvento(admin, eventoId)
    const { data: obrasEv } = obraIdsBord.length ? await admin.from('obra_propuestas')
        .select('id, titulo, compania, reparto_pct').in('id', obraIdsBord).eq('estado', 'aceptada') : { data: [] as any[] }

    // A cada compañía se le liquida la base de las ventas que entraron por SU link.
    const porObra = (obrasEv || []).map((o: any) => {
        const base = basePorObraOrigen[o.id] || 0
        const vendidas = vendidasPorObraOrigen[o.id] || 0
        const pctObra = (o.reparto_pct === null || o.reparto_pct === undefined) ? pct : Number(o.reparto_pct)
        const aPagar = Math.round(base * pctObra) / 100
        return { obraId: o.id, titulo: o.titulo, compania: o.compania || null, pct: pctObra, vendidas, base, aPagar }
    })
    // Ventas directas (sin link de compañía): van enteras a Piso 2.
    const baseSinObra = basePorObraOrigen[''] || 0
    const vendidasSinObra = vendidasPorObraOrigen[''] || 0
    const companiasTotal = porObra.reduce((a, o) => a + o.aPagar, 0)
    // Piso 2 cuando hay obras: lo que no se llevan las compañías + servicio − gastos internos.
    const piso2ConObras = (baseEntradas - companiasTotal) + servicio - deducido

    return {
        ok: true as const,
        nombre: ev.nombre,
        ingresos, ventasCount,
        baseEntradas, servicio,
        totalEquipo, incluirEquipo,
        gastos: (gastos || []) as any[], totalGastos,
        deducido, neto, pct, compania, piso2Reparto, piso2,
        // Programa multi-obra
        tieneObras: porObra.length > 0,
        porObra,
        sinObra: (baseSinObra > 0 || vendidasSinObra > 0) ? { base: baseSinObra, vendidas: vendidasSinObra } : null,
        companiasTotal, piso2ConObras,
    }
}

export async function setRepartoPctAction(eventoId: string, pct: number) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const p = Math.max(0, Math.min(100, Number(pct) || 0))
    const admin = getAdminClient()
    const { error } = await admin.from('eventos').update({ reparto_compania_pct: p }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function toggleIncluirEquipoAction(eventoId: string, valor: boolean) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('eventos').update({ borderaux_incluir_equipo: !!valor }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function guardarGastoAction(data: { id?: string; evento_id: string; concepto: string; monto?: number }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.concepto?.trim()) return { ok: false as const, error: 'Poné un concepto al gasto.' }
    const admin = getAdminClient()
    const row = { evento_id: data.evento_id, concepto: data.concepto.trim(), monto: Math.max(0, Number(data.monto) || 0) }
    if (data.id) {
        const { error } = await admin.from('evento_gastos').update(row).eq('id', data.id)
        if (error) return { ok: false as const, error: error.message }
        return { ok: true as const }
    }
    const { error } = await admin.from('evento_gastos').insert({ ...row, created_by: perm.userId })
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarGastoAction(id: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('evento_gastos').delete().eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Listas de invitados ----------------------------------------------------
// Cupos sin cargo por función. El jefe de sala marca "presente" al ingresar.

export async function getInvitadosAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, invitados: [] as any[], totalInvitados: 0, presentes: 0 }
    const admin = getAdminClient()
    const { data } = await admin.from('evento_invitados')
        .select('id, nombre, contacto, cantidad, notas, presente, created_at').eq('evento_id', eventoId).order('created_at')
    const invitados = (data || []) as any[]
    const totalInvitados = invitados.reduce((a, i) => a + Number(i.cantidad || 1), 0)
    const presentes = invitados.filter(i => i.presente).reduce((a, i) => a + Number(i.cantidad || 1), 0)
    return { ok: true as const, invitados, totalInvitados, presentes }
}

export async function guardarInvitadoAction(data: { id?: string; evento_id: string; nombre: string; contacto?: string; cantidad?: number; notas?: string }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné el nombre del invitado.' }
    const admin = getAdminClient()
    const row = {
        evento_id: data.evento_id,
        nombre: data.nombre.trim(),
        contacto: data.contacto?.trim() || null,
        cantidad: Math.max(1, Math.floor(Number(data.cantidad) || 1)),
        notas: data.notas?.trim() || null,
    }
    if (data.id) {
        const { error } = await admin.from('evento_invitados').update(row).eq('id', data.id)
        if (error) return { ok: false as const, error: error.message }
        return { ok: true as const }
    }
    const { error } = await admin.from('evento_invitados').insert({ ...row, created_by: perm.userId })
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function togglePresenteInvitadoAction(id: string, valor: boolean) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('evento_invitados').update({ presente: !!valor }).eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarInvitadoAction(id: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('evento_invitados').delete().eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Carritos abandonados ---------------------------------------------------
// Órdenes online que iniciaron el checkout (estado 'pendiente') y no se pagaron.
// Ya tienen nombre + contacto + qué eligieron: sirve para recuperarlas.

export async function getCarritosAbandonadosAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, carritos: [] as any[] }
    const admin = getAdminClient()

    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, comprador_nombre, comprador_contacto, total, created_at')
        .eq('evento_id', eventoId).eq('estado', 'pendiente').order('created_at', { ascending: false })
    const ids = (ventas || []).map((v: any) => v.id)
    if (!ids.length) return { ok: true as const, carritos: [] as any[] }

    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre').eq('evento_id', eventoId)
    const nombreEnt: Record<string, string> = {}
    for (const e of (entradas || []) as any[]) nombreEnt[e.id] = e.nombre
    const { data: items } = await admin.from('evento_venta_items').select('venta_id, entrada_id, cantidad').in('venta_id', ids)
    const itemsByVenta: Record<string, string[]> = {}
    for (const it of (items || []) as any[]) {
        (itemsByVenta[it.venta_id] ||= []).push(`${it.cantidad}× ${nombreEnt[it.entrada_id] || 'Entrada'}`)
    }
    const carritos = (ventas || []).map((v: any) => ({
        id: v.id,
        nombre: v.comprador_nombre || 'Sin nombre',
        contacto: v.comprador_contacto || '',
        detalle: (itemsByVenta[v.id] || []).join(' · '),
        total: Number(v.total || 0),
        created_at: v.created_at,
    }))
    return { ok: true as const, carritos }
}

export async function descartarCarritoAction(ventaId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    // Solo se descartan órdenes que nunca se pagaron.
    const { data: v } = await admin.from('evento_ventas').select('estado').eq('id', ventaId).maybeSingle()
    if (!v) return { ok: false as const, error: 'Orden no encontrada.' }
    if (v.estado !== 'pendiente') return { ok: false as const, error: 'Esta orden ya no está pendiente.' }
    await admin.from('evento_venta_items').delete().eq('venta_id', ventaId)
    const { error } = await admin.from('evento_ventas').delete().eq('id', ventaId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Ciclos de varias fechas ------------------------------------------------
// Un ciclo agrupa varias funciones (cada una es un evento hermano). El público
// entra por /ciclo/[slug] y elige la fecha.

function slugCiclo(nombre: string) {
    const base = (nombre || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'ciclo'
    return `${base}-${Math.random().toString(36).slice(2, 6)}`
}

export async function getCiclosEventoAction() {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, ciclos: [] as any[] }
    const admin = getAdminClient()
    const { data } = await admin.from('evento_ciclos').select('id, nombre, slug, flyer_url, activo, created_at').order('created_at', { ascending: false })
    return { ok: true as const, ciclos: (data || []) as any[] }
}

// Crea un ciclo. Si viene eventoId, ata esa función al ciclo recién creado.
export async function crearCicloEventoAction(data: { nombre: string; descripcion?: string; flyer_url?: string; eventoId?: string }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné un nombre al ciclo.' }
    const admin = getAdminClient()
    const slug = slugCiclo(data.nombre)
    const { data: c, error } = await admin.from('evento_ciclos').insert({
        nombre: data.nombre.trim(), descripcion: data.descripcion?.trim() || null,
        flyer_url: data.flyer_url?.trim() || null, slug, created_by: perm.userId,
    }).select('id, slug').single()
    if (error || !c) return { ok: false as const, error: error?.message || 'No se pudo crear el ciclo.' }
    if (data.eventoId) await admin.from('eventos').update({ ciclo_id: c.id }).eq('id', data.eventoId)
    return { ok: true as const, id: c.id, slug: c.slug }
}

export async function asignarCicloAction(eventoId: string, cicloId: string | null) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('eventos').update({ ciclo_id: cicloId }).eq('id', eventoId)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// Duplica una función a otra fecha (mismo ciclo), clonando sus tipos de entrada.
// La copia queda en borrador para revisarla antes de activarla.
export async function duplicarEventoAction(eventoId: string, fecha: string | null) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('*').eq('id', eventoId).single()
    if (!ev) return { ok: false as const, error: 'Función no encontrada.' }

    const { data: nueva, error } = await admin.from('eventos').insert({
        nombre: ev.nombre, descripcion: ev.descripcion, lugar: ev.lugar,
        ciclo_id: ev.ciclo_id, flyer_url: ev.flyer_url, fecha: fecha || null, aforo: ev.aforo ?? null,
        estado: 'borrador', venta_online: ev.venta_online, created_by: perm.userId,
    }).select('id').single()
    if (error || !nueva) return { ok: false as const, error: error?.message || 'No se pudo duplicar.' }

    const { data: entradas } = await admin.from('evento_entradas').select('nombre, precio, cupo, orden, oculta, codigo_promo, activo').eq('evento_id', eventoId)
    if (entradas?.length) {
        await admin.from('evento_entradas').insert(entradas.map((e: any) => ({ ...e, evento_id: nueva.id })))
    }
    // Copiamos las obras vinculadas (una obra puede estar en varias funciones).
    const obraIdsOrig = await obraIdsDeEvento(admin, eventoId)
    if (obraIdsOrig.length) {
        await admin.from('evento_obras').upsert(obraIdsOrig.map(id => ({ evento_id: nueva.id, obra_id: id })), { onConflict: 'evento_id,obra_id' })
    }
    return { ok: true as const, id: nueva.id }
}

// Público (por slug): el ciclo + sus fechas activas (para elegir cuál comprar).
export async function getCicloPublicoAction(slug: string) {
    const admin = getAdminClient()
    const { data: c } = await admin.from('evento_ciclos')
        .select('id, nombre, descripcion, flyer_url, activo, slug').eq('slug', slug).maybeSingle()
    if (!c || !c.activo) return null

    const { data: eventos } = await admin.from('eventos')
        .select('id, fecha, lugar, venta_online')
        .eq('ciclo_id', c.id).eq('estado', 'activo').eq('cancelado', false)
        .order('fecha', { ascending: true, nullsFirst: false })

    const fechas: any[] = []
    for (const e of (eventos || []) as any[]) {
        const { data: ents } = await admin.from('evento_entradas').select('id, cupo').eq('evento_id', e.id).eq('activo', true)
        const vendidas = await vendidasPorEntrada(admin, e.id)
        const cupo = (ents || []).reduce((a: number, x: any) => a + (x.cupo || 0), 0)
        const vend = (ents || []).reduce((a: number, x: any) => a + (vendidas[x.id] || 0), 0)
        fechas.push({
            id: e.id, fecha: e.fecha, lugar: e.lugar,
            comprable: !!e.venta_online, agotado: cupo > 0 && vend >= cupo,
        })
    }
    return { nombre: c.nombre, descripcion: c.descripcion, flyer_url: c.flyer_url, slug: c.slug, fechas }
}

// ---- Traspaso de fecha de entradas (#7) -------------------------------------
// Mueve una venta confirmada a otra función del mismo ciclo (mapeando los tipos
// de entrada por nombre y validando cupo en el destino).

export async function getFechasHermanasAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, fechas: [] as any[] }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('ciclo_id').eq('id', eventoId).maybeSingle()
    if (!ev?.ciclo_id) return { ok: true as const, fechas: [] as any[] }
    const { data } = await admin.from('eventos')
        .select('id, fecha, lugar').eq('ciclo_id', ev.ciclo_id).neq('id', eventoId).eq('cancelado', false).order('fecha')
    return { ok: true as const, fechas: (data || []) as any[] }
}

export async function traspasarVentaAction(ventaId: string, destinoEventoId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()

    const { data: venta } = await admin.from('evento_ventas').select('id, evento_id, estado').eq('id', ventaId).maybeSingle()
    if (!venta) return { ok: false as const, error: 'Venta no encontrada.' }
    if (venta.estado !== 'confirmada') return { ok: false as const, error: 'Solo se traspasan ventas confirmadas.' }
    if (venta.evento_id === destinoEventoId) return { ok: false as const, error: 'Ya es la misma fecha.' }

    const { data: origen } = await admin.from('eventos').select('ciclo_id').eq('id', venta.evento_id).maybeSingle()
    const { data: destino } = await admin.from('eventos').select('id, ciclo_id, cancelado').eq('id', destinoEventoId).maybeSingle()
    if (!destino || destino.cancelado) return { ok: false as const, error: 'La fecha de destino no está disponible.' }
    if (!origen?.ciclo_id || origen.ciclo_id !== destino.ciclo_id) return { ok: false as const, error: 'Solo se traspasa entre fechas del mismo ciclo.' }

    const { data: items } = await admin.from('evento_venta_items').select('id, entrada_id, cantidad').eq('venta_id', ventaId)
    const { data: entOrigen } = await admin.from('evento_entradas').select('id, nombre').eq('evento_id', venta.evento_id)
    const { data: entDestino } = await admin.from('evento_entradas').select('id, nombre, cupo').eq('evento_id', destinoEventoId)
    const nombreDeOrigen: Record<string, string> = {}
    for (const e of (entOrigen || []) as any[]) nombreDeOrigen[e.id] = e.nombre
    const destinoPorNombre: Record<string, any> = {}
    for (const e of (entDestino || []) as any[]) destinoPorNombre[e.nombre] = e
    const vendidasDestino = await vendidasPorEntrada(admin, destinoEventoId)

    const mapeo: { itemId: string; nuevaEntrada: string }[] = []
    for (const it of (items || []) as any[]) {
        const nombre = nombreDeOrigen[it.entrada_id]
        const dest = destinoPorNombre[nombre]
        if (!dest) return { ok: false as const, error: `La fecha de destino no tiene el tipo "${nombre}".` }
        const disp = Math.max(0, (dest.cupo || 0) - (vendidasDestino[dest.id] || 0))
        if (it.cantidad > disp) return { ok: false as const, error: `No hay cupo de "${nombre}" en la fecha destino (quedan ${disp}).` }
        mapeo.push({ itemId: it.id, nuevaEntrada: dest.id })
    }

    await admin.from('evento_ventas').update({ evento_id: destinoEventoId }).eq('id', ventaId)
    for (const m of mapeo) await admin.from('evento_venta_items').update({ entrada_id: m.nuevaEntrada }).eq('id', m.itemId)
    const { data: tks } = await admin.from('evento_tickets').select('id, entrada_id').eq('venta_id', ventaId)
    for (const t of (tks || []) as any[]) {
        const dest = destinoPorNombre[nombreDeOrigen[t.entrada_id]]
        if (dest) await admin.from('evento_tickets').update({ entrada_id: dest.id, usado: false, usado_at: null }).eq('id', t.id)
    }
    return { ok: true as const }
}

// ---- Link de puerta para gente externa (#9) ---------------------------------
// Un token por evento habilita /puerta/[eventoId]?t=token para leer QR + cargar
// ventas en la puerta, sin cuenta. Autoriza por token (no por sesión).

async function puertaAutorizada(admin: any, eventoId: string, token: string) {
    if (!token) return false
    const { data: ev } = await admin.from('eventos').select('token_puerta').eq('id', eventoId).maybeSingle()
    return !!ev && ev.token_puerta === token
}

export async function getLinkPuertaAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('token_puerta').eq('id', eventoId).maybeSingle()
    if (!ev) return { ok: false as const, error: 'Evento no encontrado' }
    let token = ev.token_puerta
    if (!token) {
        token = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36))
        await admin.from('eventos').update({ token_puerta: token }).eq('id', eventoId)
    }
    return { ok: true as const, token }
}

export async function getPuertaDataAction(eventoId: string, token: string) {
    const admin = getAdminClient()
    if (!(await puertaAutorizada(admin, eventoId, token))) return { ok: false as const, error: 'Link inválido' }
    const { data: ev } = await admin.from('eventos').select('nombre, fecha, lugar, cancelado').eq('id', eventoId).maybeSingle()
    if (!ev || ev.cancelado) return { ok: false as const, error: 'Este evento no está disponible.' }
    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre, precio, cupo').eq('evento_id', eventoId).eq('activo', true).order('orden')
    const vendidas = await vendidasPorEntrada(admin, eventoId)
    const ents = (entradas || []).map((e: any) => ({ id: e.id, nombre: e.nombre, precio: Number(e.precio), disponible: Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0)) }))
    const { data: ventas } = await admin.from('evento_ventas').select('id').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const ids = (ventas || []).map((v: any) => v.id)
    let total = 0, usados = 0
    if (ids.length) { const { data: tks } = await admin.from('evento_tickets').select('usado').in('venta_id', ids); total = (tks || []).length; usados = (tks || []).filter((t: any) => t.usado).length }
    return { ok: true as const, nombre: ev.nombre, fecha: ev.fecha, lugar: ev.lugar, entradas: ents, stats: { total, usados } }
}

export async function validarTicketPuertaAction(eventoId: string, token: string, codigo: string) {
    const admin = getAdminClient()
    if (!(await puertaAutorizada(admin, eventoId, token))) return { estado: 'error' as const, msg: 'Link inválido' }
    return await validarTicketConAdmin(admin, eventoId, codigo)
}

// Progreso de check-in para la puerta (solo total/usados). Liviano: lo usa el
// refresco periódico para reconciliar el contador entre varios dispositivos.
export async function getPuertaStatsAction(eventoId: string, token: string) {
    const admin = getAdminClient()
    if (!(await puertaAutorizada(admin, eventoId, token))) return { ok: false as const }
    const { data: ventas } = await admin.from('evento_ventas').select('id').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const ids = (ventas || []).map((v: any) => v.id)
    if (!ids.length) return { ok: true as const, total: 0, usados: 0 }
    const { data: tks } = await admin.from('evento_tickets').select('usado').in('venta_id', ids)
    return { ok: true as const, total: (tks || []).length, usados: (tks || []).filter((t: any) => t.usado).length }
}

// Buscar compradores por nombre/email/contacto para ingresar sin escanear (ej.
// perdió el QR). Devuelve sus entradas con el estado de uso de cada una.
export async function buscarEntradasPuertaAction(eventoId: string, token: string, q: string) {
    const admin = getAdminClient()
    if (!(await puertaAutorizada(admin, eventoId, token))) return { ok: false as const, error: 'Link inválido', resultados: [] }
    const term = (q || '').trim()
    if (term.length < 2) return { ok: true as const, resultados: [] }
    const like = `%${term}%`
    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, comprador_nombre, comprador_email, comprador_contacto')
        .eq('evento_id', eventoId).eq('estado', 'confirmada')
        .or(`comprador_nombre.ilike.${like},comprador_email.ilike.${like},comprador_contacto.ilike.${like}`)
        .order('created_at', { ascending: false }).limit(15)
    const ids = (ventas || []).map((v: any) => v.id)
    if (!ids.length) return { ok: true as const, resultados: [] }
    const { data: tks } = await admin.from('evento_tickets').select('codigo, entrada_id, usado, venta_id').in('venta_id', ids)
    const entIds = [...new Set((tks || []).map((t: any) => t.entrada_id))]
    const entNom: Record<string, string> = {}
    if (entIds.length) { const { data: ents } = await admin.from('evento_entradas').select('id, nombre').in('id', entIds); for (const e of (ents || []) as any[]) entNom[e.id] = e.nombre }
    const porVenta: Record<string, any[]> = {}
    for (const t of (tks || []) as any[]) (porVenta[t.venta_id] ||= []).push({ codigo: t.codigo, entrada: entNom[t.entrada_id] || 'Entrada', usado: !!t.usado })
    const resultados = (ventas || []).map((v: any) => ({
        ventaId: v.id, comprador: v.comprador_nombre || v.comprador_email || v.comprador_contacto || 'Sin nombre',
        tickets: (porVenta[v.id] || []),
    })).filter((r: any) => r.tickets.length)
    return { ok: true as const, resultados }
}

// Deshace el último check-in desde la puerta (por si escanearon de más).
export async function desmarcarTicketPuertaAction(eventoId: string, token: string, codigo: string) {
    const admin = getAdminClient()
    if (!(await puertaAutorizada(admin, eventoId, token))) return { ok: false as const, error: 'Link inválido' }
    const { error } = await admin.from('evento_tickets').update({ usado: false, usado_at: null }).eq('codigo', (codigo || '').trim())
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function registrarVentaPuertaAction(payload: { eventoId: string; token: string; comprador_nombre?: string; medio_pago?: string; items: { entrada_id: string; cantidad: number }[] }) {
    const admin = getAdminClient()
    if (!(await puertaAutorizada(admin, payload.eventoId, payload.token))) return { ok: false as const, error: 'Link inválido' }
    const { data: evChk } = await admin.from('eventos').select('cancelado').eq('id', payload.eventoId).maybeSingle()
    if (evChk?.cancelado) return { ok: false as const, error: 'Esta función está cancelada.' }

    const items = (payload.items || []).filter(i => i.entrada_id && Number(i.cantidad) > 0)
    if (!items.length) return { ok: false as const, error: 'Elegí al menos una entrada.' }
    const { data: entradas } = await admin.from('evento_entradas').select('id, nombre, precio, cupo').eq('evento_id', payload.eventoId)
    const mapa: Record<string, any> = {}
    for (const e of (entradas || []) as any[]) mapa[e.id] = e
    const vendidas = await vendidasPorEntrada(admin, payload.eventoId)
    let total = 0
    const rows: any[] = []
    for (const it of items) {
        const e = mapa[it.entrada_id]
        if (!e) return { ok: false as const, error: 'Entrada inválida.' }
        const disp = Math.max(0, (e.cupo || 0) - (vendidas[e.id] || 0))
        const cant = Math.floor(Number(it.cantidad))
        if (cant > disp) return { ok: false as const, error: `No hay cupo de "${e.nombre}" (quedan ${disp}).` }
        total += cant * Number(e.precio || 0)
        rows.push({ entrada_id: e.id, cantidad: cant, precio_unit: Number(e.precio || 0) })
    }
    const totalFinal = total + montoServicio(total)
    const tk = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36))
    const { data: venta, error } = await admin.from('evento_ventas').insert({
        evento_id: payload.eventoId, comprador_nombre: payload.comprador_nombre?.trim() || null,
        medio_pago: payload.medio_pago || 'efectivo', total: totalFinal, estado: 'confirmada', canal: 'puerta', token: tk,
    }).select('id').single()
    if (error || !venta) return { ok: false as const, error: error?.message || 'No se pudo registrar la venta.' }
    await admin.from('evento_venta_items').insert(rows.map(r => ({ ...r, venta_id: venta.id })))
    const tickets: any[] = []
    for (const r of rows) for (let n = 0; n < r.cantidad; n++) tickets.push({ venta_id: venta.id, entrada_id: r.entrada_id, codigo: `E-${String(venta.id).slice(0, 8)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}` })
    if (tickets.length) await admin.from('evento_tickets').insert(tickets)
    return { ok: true as const, id: venta.id, token: tk, total: totalFinal }
}

// ---- Cartelera pública de Escena (obras/funciones a la venta) ---------------
// Muestra los eventos activos (agrupando los ciclos en una sola tarjeta).
// Sin login. Si no hay nada, el front muestra "Próximamente".
export async function getCarteleraEscenaAction() {
    const admin = getAdminClient()
    const { data: eventos } = await admin.from('eventos')
        .select('*')
        .eq('estado', 'activo').eq('cancelado', false)
        .order('fecha', { ascending: true, nullsFirst: false })

    const cicloIds = [...new Set((eventos || []).map((e: any) => e.ciclo_id).filter(Boolean))]
    const ciclos: Record<string, any> = {}
    if (cicloIds.length) {
        const { data } = await admin.from('evento_ciclos').select('id, nombre, slug, flyer_url, activo').in('id', cicloIds)
        for (const c of (data || []) as any[]) ciclos[c.id] = c
    }

    const cards: any[] = []
    const ciclosVistos = new Set<string>()
    for (const e of (eventos || []) as any[]) {
        if (e.oculto_cartelera) continue
        if (e.ciclo_id && ciclos[e.ciclo_id]?.activo) {
            if (ciclosVistos.has(e.ciclo_id)) continue // el ciclo se muestra una sola vez
            ciclosVistos.add(e.ciclo_id)
            const c = ciclos[e.ciclo_id]
            cards.push({
                tipo: 'ciclo', titulo: c.nombre, fecha: e.fecha, lugar: e.lugar,
                flyer: c.flyer_url || e.flyer_url || null,
                href: `/ciclo/${c.slug}`, comprable: true,
            })
        } else {
            cards.push({
                tipo: 'evento', titulo: e.nombre, fecha: e.fecha, lugar: e.lugar,
                flyer: e.flyer_url || null,
                href: e.venta_online ? `/evento/${e.id}` : null, comprable: !!e.venta_online,
            })
        }
    }
    return { cards }
}

// ============================================================================
// FASE RETENCIÓN: base de compradores + reseñas + mails
// ============================================================================

// Base de compradores: agrupa todas las ventas confirmadas (no reembolsadas)
// por email (o contacto), con lo que gastó, cuántas entradas, y en qué eventos.
export async function getCompradoresAction() {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, compradores: [] as any[] }
    const admin = getAdminClient()

    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, evento_id, comprador_nombre, comprador_email, comprador_contacto, total, created_at, reembolsada')
        .eq('estado', 'confirmada')
    const confirmadas = (ventas || []).filter((v: any) => v.reembolsada !== true)
    const ventaIds = confirmadas.map((v: any) => v.id)

    // Entradas por venta (suma de cantidades de items).
    const entradasPorVenta: Record<string, number> = {}
    if (ventaIds.length) {
        const { data: items } = await admin.from('evento_venta_items').select('venta_id, cantidad').in('venta_id', ventaIds)
        for (const it of (items || []) as any[]) entradasPorVenta[it.venta_id] = (entradasPorVenta[it.venta_id] || 0) + Number(it.cantidad || 0)
    }
    // Nombres de eventos.
    const { data: evs } = await admin.from('eventos').select('id, nombre')
    const evNombre: Record<string, string> = {}
    for (const e of (evs || []) as any[]) evNombre[e.id] = e.nombre

    const mapa = new Map<string, any>()
    for (const v of confirmadas as any[]) {
        const email = (v.comprador_email || ((v.comprador_contacto || '').includes('@') ? v.comprador_contacto : '') || '').trim().toLowerCase()
        const key = email || `c:${(v.comprador_contacto || '').trim()}` || `n:${(v.comprador_nombre || '').trim()}` || `v:${v.id}`
        if (!mapa.has(key)) mapa.set(key, {
            nombre: v.comprador_nombre || 'Sin nombre', email: email || null,
            contacto: v.comprador_contacto || null, compras: 0, entradas: 0, gastado: 0,
            eventos: new Set<string>(), ultima: v.created_at,
        })
        const c = mapa.get(key)
        c.compras += 1
        c.entradas += entradasPorVenta[v.id] || 0
        c.gastado += Number(v.total || 0)
        if (evNombre[v.evento_id]) c.eventos.add(evNombre[v.evento_id])
        if (new Date(v.created_at) > new Date(c.ultima)) c.ultima = v.created_at
        if (!c.nombre || c.nombre === 'Sin nombre') c.nombre = v.comprador_nombre || c.nombre
    }
    const compradores = [...mapa.values()]
        .map(c => ({ ...c, eventos: [...c.eventos] }))
        .sort((a, b) => b.gastado - a.gastado)
    return { ok: true as const, compradores }
}

// PÚBLICO: deja una reseña de una función (form anónimo, sin cuenta).
export async function crearResenaAction(eventoId: string, data: { nombre?: string; rating: number; comentario?: string }) {
    const admin = getAdminClient()
    const rating = Math.round(Number(data.rating))
    if (!eventoId) return { ok: false as const, error: 'Falta el evento.' }
    if (!(rating >= 1 && rating <= 5)) return { ok: false as const, error: 'Elegí de 1 a 5 estrellas.' }
    // Validar que el evento exista (evita spam a ids random).
    const { data: ev } = await admin.from('eventos').select('id').eq('id', eventoId).maybeSingle()
    if (!ev) return { ok: false as const, error: 'Función no encontrada.' }
    const { error } = await admin.from('evento_resenas').insert({
        evento_id: eventoId, nombre: (data.nombre || '').trim() || null,
        rating, comentario: (data.comentario || '').trim() || null,
    })
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// Reseñas de un evento (staff): lista + promedio.
export async function getResenasAction(eventoId: string) {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, resenas: [] as any[], promedio: 0, total: 0 }
    const admin = getAdminClient()
    const { data } = await admin.from('evento_resenas')
        .select('id, nombre, rating, comentario, created_at').eq('evento_id', eventoId).order('created_at', { ascending: false })
    const resenas = (data || []) as any[]
    const total = resenas.length
    const promedio = total ? Math.round((resenas.reduce((a, r) => a + Number(r.rating || 0), 0) / total) * 10) / 10 : 0
    return { ok: true as const, resenas, promedio, total }
}

// Nombre público del evento (para el form de reseña, sin auth).
export async function getEventoNombrePublicoAction(eventoId: string) {
    const admin = getAdminClient()
    const { data } = await admin.from('eventos').select('nombre, fecha, lugar').eq('id', eventoId).maybeSingle()
    return { ok: !!data, nombre: data?.nombre || null, fecha: data?.fecha || null, lugar: data?.lugar || null }
}

// Manda la encuesta post-función por mail a los compradores (con email) del evento.
export async function enviarEncuestaEventoAction(eventoId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const { mailEnabled, enviarMail, mailEncuestaHTML } = await import('@/lib/mail')
    if (!mailEnabled()) return { ok: false as const, error: 'El envío de mails no está configurado (falta cargar RESEND_API_KEY + MAIL_FROM en Vercel).' }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('nombre').eq('id', eventoId).maybeSingle()
    if (!ev) return { ok: false as const, error: 'Evento no encontrado.' }
    const { data: ventas } = await admin.from('evento_ventas')
        .select('comprador_nombre, comprador_email, comprador_contacto, reembolsada, estado').eq('evento_id', eventoId).eq('estado', 'confirmada')
    const vistos = new Set<string>()
    const destinatarios: { email: string; nombre: string | null }[] = []
    for (const v of (ventas || []) as any[]) {
        if (v.reembolsada === true) continue
        const email = (v.comprador_email || ((v.comprador_contacto || '').includes('@') ? v.comprador_contacto : '') || '').trim().toLowerCase()
        if (!email || vistos.has(email)) continue
        vistos.add(email)
        destinatarios.push({ email, nombre: v.comprador_nombre || null })
    }
    if (!destinatarios.length) return { ok: false as const, error: 'No hay compradores con email en esta función.' }
    let enviados = 0
    for (const d of destinatarios.slice(0, 300)) {
        const r = await enviarMail({ to: d.email, subject: `¿Cómo estuvo ${ev.nombre}? Dejanos tu reseña ⭐`, html: mailEncuestaHTML({ comprador: d.nombre, evento: ev.nombre, eventoId }) })
        if (r.ok) enviados++
    }
    return { ok: true as const, enviados, total: destinatarios.length }
}

// ============================================================================
// AGENDA DE FUNCIONES — calendario del equipo PISO2E con las funciones ACTIVAS
// y CONFIRMADAS (estado 'activo', no canceladas). Solo lectura, sin montos.
// ============================================================================
export async function getFuncionesAgendaAction() {
    const perm = await requireStaff(true)
    if (!perm.ok) return { ok: false as const, error: perm.error, funciones: [] as any[] }
    const admin = getAdminClient()

    // Funciones confirmadas = publicadas (activo) y no canceladas, con fecha puesta.
    const { data: eventos } = await admin.from('eventos')
        .select('id, nombre, fecha, lugar, estado, venta_online, cancelado')
        .eq('estado', 'activo').eq('cancelado', false).not('fecha', 'is', null)
        .order('fecha', { ascending: true })

    const ids = (eventos || []).map((e: any) => e.id)
    const obrasPorEvento: Record<string, { titulo: string; compania: string | null }[]> = {}
    if (ids.length) {
        // Vínculos evento<->obra (muchos-a-muchos) y datos de cada obra.
        const { data: links } = await admin.from('evento_obras').select('evento_id, obra_id').in('evento_id', ids)
        const obraIds = [...new Set((links || []).map((l: any) => l.obra_id))]
        const infoObra: Record<string, { titulo: string; compania: string | null }> = {}
        if (obraIds.length) {
            const { data: obras } = await admin.from('obra_propuestas').select('id, titulo, compania').in('id', obraIds).eq('estado', 'aceptada')
            for (const o of (obras || []) as any[]) infoObra[o.id] = { titulo: o.titulo, compania: o.compania || null }
        }
        for (const l of (links || []) as any[]) {
            const info = infoObra[l.obra_id]
            if (info) (obrasPorEvento[l.evento_id] ||= []).push(info)
        }
    }

    const funciones = (eventos || []).map((e: any) => ({
        id: e.id, nombre: e.nombre, fecha: e.fecha, lugar: e.lugar || null,
        ventaOnline: !!e.venta_online, obras: obrasPorEvento[e.id] || [],
    }))
    return { ok: true as const, funciones }
}

// Reenvía la entrada+QR por mail para una venta puntual (desde compradores/detalle).
// Reenvía la entrada por mail a TODOS los compradores confirmados (no reembolsados)
// de una función que tengan email. Útil cuando hay que que vuelvan a abrir su
// entrada (ej. se corrigió el horario). Devuelve cuántos se enviaron.
export async function reenviarEntradasEventoAction(eventoId: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error, enviados: 0, total: 0 }
    const { mailEnabled, enviarMail, mailEntradaHTML } = await import('@/lib/mail')
    if (!mailEnabled()) return { ok: false as const, error: 'El envío de mails no está configurado (falta RESEND_API_KEY + MAIL_FROM).', enviados: 0, total: 0 }
    const admin = getAdminClient()
    const { data: ev } = await admin.from('eventos').select('nombre').eq('id', eventoId).maybeSingle()
    const { data: ventas } = await admin.from('evento_ventas')
        .select('id, comprador_nombre, comprador_email, comprador_contacto, token')
        .eq('evento_id', eventoId).eq('estado', 'confirmada').eq('reembolsada', false)
    const destinatarios = (ventas || []).map((v: any) => ({
        ...v, email: (v.comprador_email || ((v.comprador_contacto || '').includes('@') ? v.comprador_contacto : '') || '').trim(),
    })).filter((v: any) => v.email.includes('@'))
    if (!destinatarios.length) return { ok: false as const, error: 'No hay compradores con email en esta función.', enviados: 0, total: 0 }

    // Cantidad de tickets por venta (para el texto del mail).
    const ids = destinatarios.map((d: any) => d.id)
    const { data: tks } = await admin.from('evento_tickets').select('venta_id').in('venta_id', ids)
    const cant: Record<string, number> = {}
    for (const t of (tks || []) as any[]) cant[t.venta_id] = (cant[t.venta_id] || 0) + 1

    let enviados = 0
    for (const d of destinatarios.slice(0, 500)) {
        const r = await enviarMail({
            to: d.email, subject: `Tu entrada actualizada · ${ev?.nombre || 'Evento'}`,
            html: mailEntradaHTML({ comprador: d.comprador_nombre, evento: ev?.nombre || 'Evento', ventaId: d.id, token: d.token, cantidad: cant[d.id] || 1 }),
        })
        if (r.ok) enviados++
    }
    return { ok: true as const, enviados, total: destinatarios.length }
}

export async function reenviarEntradaAction(ventaId: string, emailOverride?: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const { mailEnabled, enviarMail, mailEntradaHTML } = await import('@/lib/mail')
    if (!mailEnabled()) return { ok: false as const, error: 'El envío de mails no está configurado (falta RESEND_API_KEY + MAIL_FROM).' }
    const admin = getAdminClient()
    const { data: v } = await admin.from('evento_ventas')
        .select('id, evento_id, comprador_nombre, comprador_email, comprador_contacto, token, estado').eq('id', ventaId).maybeSingle()
    if (!v || v.estado !== 'confirmada') return { ok: false as const, error: 'Venta no confirmada.' }
    const email = (emailOverride || v.comprador_email || ((v.comprador_contacto || '').includes('@') ? v.comprador_contacto : '') || '').trim()
    if (!email.includes('@')) return { ok: false as const, error: 'Esta venta no tiene email.' }
    const { count } = await admin.from('evento_tickets').select('*', { count: 'exact', head: true }).eq('venta_id', ventaId)
    const { data: ev } = await admin.from('eventos').select('nombre').eq('id', v.evento_id).maybeSingle()
    const r = await enviarMail({ to: email, subject: `Tus entradas · ${ev?.nombre || 'Evento'}`, html: mailEntradaHTML({ comprador: v.comprador_nombre, evento: ev?.nombre || 'Evento', ventaId: v.id, token: v.token, cantidad: count || 1 }) })
    if (!r.ok) return { ok: false as const, error: r.error || 'No se pudo enviar.' }
    return { ok: true as const }
}
