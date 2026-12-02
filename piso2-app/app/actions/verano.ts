'use server'

import { createClient } from '@/utils/supabase/server-helper'
import { createClient as createAdminClient } from '@supabase/supabase-js'

const getAdminClient = () => createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
)

// Público (sin login): deja su contacto para que le avisen cuando abra el verano.
export async function registrarLeadVeranoAction(payload: {
    nombre: string; email?: string; telefono?: string; interes?: string
}): Promise<{ ok: boolean; error?: string }> {
    const nombre = (payload.nombre || '').trim()
    if (!nombre) return { ok: false, error: 'Poné tu nombre.' }
    const email = (payload.email || '').trim().toLowerCase()
    const telefono = (payload.telefono || '').trim()
    if (!email.includes('@') && telefono.replace(/\D/g, '').length < 6) {
        return { ok: false, error: 'Dejanos un email o un WhatsApp para poder avisarte.' }
    }
    const admin = getAdminClient()
    // Evita duplicar el mismo contacto (por email o teléfono).
    if (email) {
        const { data: ya } = await admin.from('verano_leads').select('id').eq('email', email).maybeSingle()
        if (ya) return { ok: true } // ya estaba anotado; no hace falta avisar
    }
    const { error } = await admin.from('verano_leads').insert({
        nombre, email: email || null, telefono: telefono || null, interes: payload.interes?.trim() || null,
    })
    if (error) return { ok: false, error: 'No se pudo guardar. Probá de nuevo.' }
    return { ok: true }
}

// Staff: lista de contactos anotados (para avisarles cuando lance).
export async function getLeadsVeranoAction(): Promise<{ ok: boolean; error?: string; leads: any[] }> {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { ok: false, error: 'No autorizado', leads: [] }
    const { data: p } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
    if (!['admin', 'recepcion'].includes(p?.rol || '')) return { ok: false, error: 'Sin permisos', leads: [] }
    const admin = getAdminClient()
    const { data } = await admin.from('verano_leads').select('*').order('created_at', { ascending: false })
    return { ok: true, leads: data || [] }
}
