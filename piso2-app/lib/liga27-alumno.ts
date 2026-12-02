// Helper compartido: busca un alumno de 2M por email; si no existe, lo crea
// (rol 'alumno'). Devuelve su profiles.id. El profiles se crea solo por trigger
// desde user_metadata. Se usa al aprobar postulaciones / dar de alta en La Liga
// y al promover participantes de On Tour a La Liga.
//
// Vive fuera de los archivos 'use server' porque recibe el admin client como
// argumento (no serializable), así lo comparten liga2027.ts y audiciones.ts.

import crypto from 'crypto'

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

export async function buscarOCrearAlumno(admin: any, datos: {
    email: string; nombre?: string; apellido?: string; telefono?: string
}): Promise<{ ok: boolean; profileId?: string; creado?: boolean; error?: string }> {
    const email = (datos.email || '').trim().toLowerCase()
    if (!emailOk(email)) return { ok: false, error: 'No hay un email válido.' }

    const { data: existente } = await admin.from('profiles').select('id').eq('email', email).maybeSingle()
    if (existente?.id) return { ok: true, profileId: existente.id, creado: false }

    // Cuenta nueva: contraseña aleatoria; el alumno la define con el link de
    // recuperación que va en la bienvenida.
    const nombre = (datos.nombre || '').trim()
    const apellido = (datos.apellido || '').trim()
    const { data, error } = await admin.auth.admin.createUser({
        email,
        password: crypto.randomBytes(12).toString('hex'),
        email_confirm: true,
        user_metadata: {
            nombre, apellido,
            nombre_completo: `${nombre} ${apellido}`.trim() || nombre,
            telefono: datos.telefono?.trim() || null,
            rol: 'alumno',
        },
    })
    if (error) {
        if (error.message.includes('already registered')) {
            const { data: ex2 } = await admin.from('profiles').select('id').eq('email', email).maybeSingle()
            if (ex2?.id) return { ok: true, profileId: ex2.id, creado: false }
        }
        return { ok: false, error: error.message }
    }
    return { ok: true, profileId: data.user.id, creado: true }
}
