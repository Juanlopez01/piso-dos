'use server'

// ============================================================================
// Piso 2 On Tour — audiciones de gira (una sola cosa). Cada audición = ciudad +
// fecha. Los participantes se cargan por un LINK PÚBLICO (se inscriben solos) o
// a mano por el staff de gira. Al seleccionar a alguien se define su DESTINO:
// La Liga (formación del año próximo, con beca / media beca) o Talents (Latin).
// ============================================================================

import { createClient } from '@/utils/supabase/server-helper'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { buscarOCrearAlumno } from '@/lib/liga27-alumno'
import { hashPassword } from '@/lib/talent-session'
import { enviarMail } from '@/lib/mail'

const getAdminClient = () => createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
)

const ROLES = ['admin', 'audiciones', 'recepcion']
async function requireStaff() {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { ok: false as const, error: 'No autorizado' }
    const { data: perfil } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
    if (!perfil || !ROLES.includes(perfil.rol)) return { ok: false as const, error: 'Sin permisos' }
    return { ok: true as const, userId: session.user.id, rol: perfil.rol as string }
}

const nuevoToken = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2, 8)

export type Tipo = 'latin' | 'liga'
export type Participante = {
    id: string; audicion_id: string; numero: number | null
    nombre: string; instagram: string | null; telefono: string | null; mail: string | null
    fecha_nacimiento: string | null; ciudad_origen: string | null; altura: string | null
    aplica_a: string // 'la_liga' | 'casting' | 'ambas'
    // Puntajes 0-10 (0 = sin puntuar).
    manejo_tacos: number; sabe_jazz_heels: number; sabe_tecnica: number; sabe_urbano: number
    resultado: string; presente: boolean; notas: string | null; origen: string; created_at: string
    promovido_liga?: boolean; promovido_talent?: boolean
}

// A qué aplica el participante (Beca/Formación en La Liga, Casting latino, o las dos).
const APLICA_OK = ['la_liga', 'casting', 'ambas']
const aplicaDe = (v: any) => APLICA_OK.includes(v) ? v : 'ambas'

// Próximo número de la audición (orden de llegada).
async function siguienteNumero(admin: any, audicionId: string): Promise<number> {
    const { data } = await admin.from('audicion_participantes')
        .select('numero').eq('audicion_id', audicionId)
        .order('numero', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
    return (Number(data?.numero) || 0) + 1
}

// ---- Admin / staff ----
export async function getAudicionesAction() {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error, audiciones: [] as any[] }
    const admin = getAdminClient()
    const { data } = await admin.from('audiciones').select('*')
        .order('fecha', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
    const ids = (data || []).map((a: any) => a.id)
    const counts: Record<string, number> = {}
    if (ids.length) {
        const { data: parts } = await admin.from('audicion_participantes').select('audicion_id').in('audicion_id', ids)
        for (const p of (parts || []) as any[]) counts[p.audicion_id] = (counts[p.audicion_id] || 0) + 1
    }
    const audiciones = (data || []).map((a: any) => ({ ...a, participantes: counts[a.id] || 0 }))
    return { ok: true as const, audiciones }
}

export async function crearAudicionAction(data: { ciudad: string; lugar?: string; fecha?: string | null }) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.ciudad?.trim()) return { ok: false as const, error: 'Poné la ciudad.' }
    const admin = getAdminClient()
    const { data: a, error } = await admin.from('audiciones').insert({
        tipo: 'latin', // columna vestigial (On Tour es una sola cosa)
        ciudad: data.ciudad.trim(), lugar: data.lugar?.trim() || null,
        fecha: data.fecha || null, token: nuevoToken(), created_by: perm.userId,
    }).select('id').single()
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const, id: a.id }
}

export async function toggleAudicionEstadoAction(id: string, estado: 'abierta' | 'cerrada') {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('audiciones').update({ estado }).eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarAudicionAction(id: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('audiciones').delete().eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function getAudicionAction(id: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { data: audicion } = await admin.from('audiciones').select('*').eq('id', id).maybeSingle()
    if (!audicion) return { ok: false as const, error: 'Audición no encontrada' }
    const { data: participantes } = await admin.from('audicion_participantes').select('*')
        .eq('audicion_id', id).order('numero', { ascending: true, nullsFirst: false }).order('created_at')
    return { ok: true as const, audicion, participantes: (participantes || []) as Participante[] }
}

type PatchParticipante = {
    numero?: number | null; nombre?: string; instagram?: string | null; telefono?: string | null; mail?: string | null
    fecha_nacimiento?: string | null; ciudad_origen?: string | null; resultado?: string; presente?: boolean; notas?: string | null
    altura?: string | null; manejo_tacos?: number; sabe_jazz_heels?: number; sabe_tecnica?: number; sabe_urbano?: number
    aplica_a?: string
}

// Puntaje válido 0-10 (0 = sin puntuar).
const punt = (v: any) => Math.max(0, Math.min(10, Math.round(Number(v) || 0)))

export async function agregarParticipanteAction(audicionId: string, data: PatchParticipante) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné el nombre.' }
    const admin = getAdminClient()
    const numero = (data.numero === undefined || data.numero === null) ? await siguienteNumero(admin, audicionId) : data.numero
    const { error } = await admin.from('audicion_participantes').insert({
        audicion_id: audicionId, numero,
        nombre: data.nombre.trim(), instagram: data.instagram?.trim() || null, telefono: data.telefono?.trim() || null,
        mail: data.mail?.trim() || null, fecha_nacimiento: data.fecha_nacimiento || null, ciudad_origen: data.ciudad_origen?.trim() || null,
        altura: data.altura?.trim() || null, aplica_a: aplicaDe(data.aplica_a),
        manejo_tacos: punt(data.manejo_tacos), sabe_jazz_heels: punt(data.sabe_jazz_heels), sabe_tecnica: punt(data.sabe_tecnica), sabe_urbano: punt(data.sabe_urbano),
        notas: data.notas?.trim() || null, origen: 'recep',
    })
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function editarParticipanteAction(id: string, patch: PatchParticipante) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const row: any = {}
    const PUNTAJES = ['manejo_tacos', 'sabe_jazz_heels', 'sabe_tecnica', 'sabe_urbano']
    for (const k of ['numero', 'nombre', 'instagram', 'telefono', 'mail', 'fecha_nacimiento', 'ciudad_origen', 'resultado', 'presente', 'notas', 'altura', 'manejo_tacos', 'sabe_jazz_heels', 'sabe_tecnica', 'sabe_urbano', 'aplica_a'] as const) {
        if (patch[k] === undefined) continue
        if (PUNTAJES.includes(k)) row[k] = punt(patch[k])
        else if (k === 'aplica_a') row[k] = aplicaDe(patch[k])
        else row[k] = typeof patch[k] === 'string' ? (patch[k] as string).trim() || null : patch[k]
    }
    if (row.nombre === null) return { ok: false as const, error: 'El nombre no puede quedar vacío.' }
    const { error } = await admin.from('audicion_participantes').update(row).eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

export async function eliminarParticipanteAction(id: string) {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false as const, error: perm.error }
    const admin = getAdminClient()
    const { error } = await admin.from('audicion_participantes').delete().eq('id', id)
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const }
}

// ---- Público (sin login): el participante se inscribe con el link ----
export async function getAudicionPublicaAction(id: string, token: string) {
    const admin = getAdminClient()
    const { data } = await admin.from('audiciones').select('id, tipo, ciudad, lugar, fecha, estado, token').eq('id', id).maybeSingle()
    if (!data || data.token !== token) return { ok: false as const, error: 'Link inválido.' }
    return { ok: true as const, audicion: { tipo: data.tipo, ciudad: data.ciudad, lugar: data.lugar, fecha: data.fecha, estado: data.estado } }
}

export async function inscribirPublicoAction(id: string, token: string, data: {
    nombre: string; instagram?: string; telefono?: string; mail?: string; fecha_nacimiento?: string; ciudad_origen?: string
    altura?: string; manejo_tacos?: number; sabe_jazz_heels?: number; sabe_tecnica?: number; sabe_urbano?: number; aplica_a?: string
}) {
    const admin = getAdminClient()
    const { data: a } = await admin.from('audiciones').select('id, token, estado').eq('id', id).maybeSingle()
    if (!a || a.token !== token) return { ok: false as const, error: 'Link inválido.' }
    if (a.estado !== 'abierta') return { ok: false as const, error: 'Las inscripciones de esta audición están cerradas.' }
    if (!data.nombre?.trim()) return { ok: false as const, error: 'Poné tu nombre.' }
    const numero = await siguienteNumero(admin, id)
    const { error } = await admin.from('audicion_participantes').insert({
        audicion_id: id, numero,
        nombre: data.nombre.trim(), instagram: data.instagram?.trim() || null, telefono: data.telefono?.trim() || null,
        mail: data.mail?.trim() || null, fecha_nacimiento: data.fecha_nacimiento || null, ciudad_origen: data.ciudad_origen?.trim() || null,
        altura: data.altura?.trim() || null, aplica_a: aplicaDe(data.aplica_a),
        manejo_tacos: punt(data.manejo_tacos), sabe_jazz_heels: punt(data.sabe_jazz_heels), sabe_tecnica: punt(data.sabe_tecnica), sabe_urbano: punt(data.sabe_urbano),
        origen: 'publico',
    })
    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const, numero }
}

// ============================================================================
// PROMOVER UN PARTICIPANTE AL MÓDULO QUE LE TOCA
// Al seleccionar a alguien en la audición, el staff lo "engancha" al sistema:
//   · La Liga  → le crea cuenta de alumno 2M + inscripción en el lanzamiento
//                activo (le aparece su panel de La Liga al loguearse).
//   · Talents  → le crea la cuenta de talento y le manda el mail para que
//                complete su perfil y firme el acuerdo.
// Cada participante se marca para no promoverlo dos veces.
// ============================================================================

const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.piso2multiespacio.com').replace(/\/$/, '')
const EMAIL_OK = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)
const partirNombre = (full: string) => {
    const [n, ...rest] = (full || '').trim().split(/\s+/)
    return { nombre: n || '', apellido: rest.join(' ') }
}

async function getParticipante(admin: any, id: string) {
    const { data } = await admin.from('audicion_participantes')
        .select('id, nombre, mail, telefono, instagram, fecha_nacimiento, altura, promovido_liga, promovido_talent')
        .eq('id', id).maybeSingle()
    return data
}

// La Liga: crea/vincula el alumno y lo inscribe en el lanzamiento activo.
export async function promoverParticipanteLigaAction(participanteId: string): Promise<{ ok: boolean; error?: string; mensaje?: string; cuentaCreada?: boolean }> {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false, error: perm.error }
    const admin = getAdminClient()
    const p = await getParticipante(admin, participanteId)
    if (!p) return { ok: false, error: 'Participante no encontrado.' }
    if (!p.mail || !EMAIL_OK(p.mail)) return { ok: false, error: 'El participante no tiene un email válido. Editalo y cargá el mail antes de promoverlo.' }

    const { nombre, apellido } = partirNombre(p.nombre)
    const cuenta = await buscarOCrearAlumno(admin, { email: p.mail, nombre, apellido, telefono: p.telefono })
    if (!cuenta.ok || !cuenta.profileId) return { ok: false, error: cuenta.error || 'No se pudo crear la cuenta del alumno.' }

    const { data: lanz } = await admin.from('liga27_lanzamientos')
        .select('id').eq('activo', true).order('orden', { ascending: true }).limit(1).maybeSingle()
    if (!lanz?.id) return { ok: false, error: 'No hay un lanzamiento activo de La Liga. Activá uno antes de promover.' }

    const { data: existente } = await admin.from('liga27_inscripciones')
        .select('id').eq('profile_id', cuenta.profileId).eq('lanzamiento_id', lanz.id).maybeSingle()
    if (existente?.id) {
        await admin.from('liga27_inscripciones').update({ estado: 'aprobado' }).eq('id', existente.id)
    } else {
        const { error } = await admin.from('liga27_inscripciones').insert({
            profile_id: cuenta.profileId, lanzamiento_id: lanz.id, estado: 'aprobado', plan: null,
        })
        if (error) return { ok: false, error: error.message }
    }

    await admin.from('audicion_participantes').update({ promovido_liga: true }).eq('id', participanteId)
    return {
        ok: true, cuentaCreada: cuenta.creado,
        mensaje: cuenta.creado
            ? `${p.nombre} quedó inscripto en La Liga. Se le creó la cuenta de alumno (${p.mail}); mandale la bienvenida desde el panel de La Liga para que defina su clave.`
            : `${p.nombre} quedó inscripto en La Liga (ya tenía cuenta con ${p.mail}).`,
    }
}

// Talents: crea la cuenta de talento (o reusa la que quedó sin clave) y le manda
// el mail con sus datos de acceso + link para completar el perfil y firmar.
export async function promoverParticipanteTalentAction(participanteId: string): Promise<{ ok: boolean; error?: string; mensaje?: string; password?: string; mailEnviado?: boolean }> {
    const perm = await requireStaff()
    if (!perm.ok) return { ok: false, error: perm.error }
    const admin = getAdminClient()
    const p = await getParticipante(admin, participanteId)
    if (!p) return { ok: false, error: 'Participante no encontrado.' }
    if (!p.mail || !EMAIL_OK(p.mail)) return { ok: false, error: 'El participante no tiene un email válido. Editalo y cargá el mail antes de promoverlo.' }
    const email = p.mail.trim().toLowerCase()
    const { nombre, apellido } = partirNombre(p.nombre)

    // Alfabeto sin caracteres confusos para una clave fácil de dictar.
    const alf = 'abcdefghijkmnpqrstuvwxyz23456789'
    const password = Array.from({ length: 8 }, () => alf[Math.floor(Math.random() * alf.length)]).join('')

    const { data: existente } = await admin.from('talent_perfiles').select('id, password_hash').eq('email', email).maybeSingle()
    let passParaMail: string | null = password
    if (existente?.id) {
        if (existente.password_hash) {
            // Ya tiene cuenta: no le pisamos la clave. Solo lo marcamos y avisamos.
            await admin.from('audicion_participantes').update({ promovido_talent: true }).eq('id', participanteId)
            return { ok: true, mensaje: `${p.nombre} ya tenía cuenta de Talent (${email}). No se cambió nada.` }
        }
        const { error } = await admin.from('talent_perfiles').update({
            password_hash: hashPassword(password), updated_at: new Date().toISOString(),
            ...(nombre ? { nombre } : {}), ...(apellido ? { apellido } : {}), ...(p.telefono ? { telefono: p.telefono } : {}),
        }).eq('id', existente.id)
        if (error) return { ok: false, error: error.message }
    } else {
        const { error } = await admin.from('talent_perfiles').insert({
            email, password_hash: hashPassword(password),
            nombre: nombre || p.nombre, apellido: apellido || null, telefono: p.telefono || null,
        })
        if (error) return { ok: false, error: error.message }
    }

    // Mail con los datos de acceso + qué hacer (best-effort: si Resend está apagado,
    // devolvemos la clave para que el staff la pase a mano).
    let mailEnviado = false
    const login = `${SITE()}/talent/login`
    const perfil = `${SITE()}/talent/mi-perfil`
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#111">
        <div style="background:#000;color:#fff;padding:18px 24px;font-weight:700;letter-spacing:.15em">PISO 2 · TALENT</div>
        <div style="padding:24px;font-size:15px;line-height:1.6">
            <p style="margin:0 0 12px">¡Hola ${(nombre || p.nombre).replace(/</g, '')}!</p>
            <p style="margin:0 0 12px">Quedaste seleccionado/a en <b>Piso 2 On Tour</b> para formar parte de <b>Piso 2 Talent</b>. Te creamos tu cuenta para que completes tu perfil y firmes el acuerdo.</p>
            <div style="background:#f4f4f5;border-radius:12px;padding:16px;margin:0 0 16px">
                <p style="margin:0 0 6px"><b>Usuario:</b> ${email}</p>
                <p style="margin:0"><b>Contraseña:</b> <span style="font-family:monospace;font-size:16px">${passParaMail}</span></p>
            </div>
            <a href="${perfil}" style="display:inline-block;background:#D4E655;color:#111;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:800">Completar mi perfil</a>
            <p style="margin:16px 0 0;font-size:12px;color:#666">Ingresás desde ${login}. Por tu seguridad, cambiá la contraseña cuando entres. Si el botón no abre, copiá este link:<br>${perfil}</p>
        </div>
    </div>`
    try {
        const r = await enviarMail({ to: email, subject: 'Tu cuenta de Piso 2 Talent', html })
        mailEnviado = !!r.ok
    } catch { /* best-effort */ }

    await admin.from('audicion_participantes').update({ promovido_talent: true }).eq('id', participanteId)
    return {
        ok: true, mailEnviado, password: passParaMail,
        mensaje: mailEnviado
            ? `${p.nombre} quedó como Talent. Le mandamos el mail a ${email} con sus datos de acceso.`
            : `${p.nombre} quedó como Talent. El mail automático está apagado: pasale vos los datos — usuario ${email}, contraseña ${passParaMail}.`,
    }
}
