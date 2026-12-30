'use server'

// 👇 IMPORTAMOS EL LECTOR DE COOKIES
import { createClient } from '@/utils/supabase/server-helper'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { v4 as uuidv4 } from 'uuid'
import { revalidatePath } from 'next/cache'
import { autoInscribirEspecial } from '@/app/actions/_auto-inscribir-especial'
import { assertCupoPackDisponible } from '@/app/actions/_cupo-pack'
import { sincronizarCreditosDePacks } from '@/app/actions/_creditos'

// 🚀 CLIENTE DIOS: Para operaciones que requieren bypass de RLS
const getAdminClient = () => {
    return createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
    )
}

// 🚀 FUNCIÓN ANTI-FANTASMAS: Garantiza que siempre haya un nombre escrito en la caja
const getNombreSeguro = (perfil: any) => {
    if (!perfil) return 'Alumno Desconocido';
    const completo = (perfil.nombre_completo || '').trim();
    if (completo) return completo;
    const compuesto = [perfil.nombre, perfil.apellido].filter(Boolean).join(' ').trim();
    if (compuesto) return compuesto;
    return 'Alumno Desconocido';
}

export async function cambiarRolAction(usuarioId: string, nuevoRol: string) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        // Rol de quien ejecuta la acción
        const { data: actor } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
        const rolActor = actor?.rol
        if (!['admin', 'recepcion'].includes(rolActor || '')) throw new Error('No tenés permisos para cambiar roles')

        // Recepción solo maneja roles operativos: puede asignar únicamente
        // alumno / profesor / coordinador / vendedor, y no puede tocar a otro
        // staff (admin, recepción, auxiliar).
        if (rolActor === 'recepcion') {
            const ROLES_RECEP = ['alumno', 'profesor', 'coordinador', 'vendedor']
            const { data: objetivo } = await supabase.from('profiles').select('rol').eq('id', usuarioId).single()
            if (['admin', 'recepcion', 'auxiliar'].includes(objetivo?.rol || '')) {
                throw new Error('No podés modificar el rol de este usuario')
            }
            if (!ROLES_RECEP.includes(nuevoRol)) {
                throw new Error('Solo podés asignar: alumno, profesor, coordinador o vendedor')
            }
        }

        // Permisos ya validados → update con admin client (evita bloqueos de RLS)
        const admin = getAdminClient()
        const { error } = await admin.from('profiles').update({ rol: nuevoRol as any }).eq('id', usuarioId)
        if (error) throw new Error(error.message)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Solo admin. Resetea el acceso de un usuario: corrige el email (si se pasa) y/o
// setea una contraseña nueva a mano. Usa la MISMA cuenta (no crea otra), así el
// profe/alumno conserva sus clases, packs, etc.
export async function resetearAccesoAction(usuarioId: string, opts: { nuevoEmail?: string; nuevaPassword?: string }) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const { data: actor } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
        if (actor?.rol !== 'admin') throw new Error('Solo un admin puede resetear el acceso')

        const admin = getAdminClient()
        const patch: any = {}
        const email = (opts.nuevoEmail || '').trim().toLowerCase()
        const pass = (opts.nuevaPassword || '').trim()
        if (email) {
            if (!email.includes('@')) throw new Error('El email no es válido')
            patch.email = email
            patch.email_confirm = true // lo confirmamos para que pueda entrar ya
        }
        if (pass) {
            if (pass.length < 6) throw new Error('La contraseña tiene que tener al menos 6 caracteres')
            patch.password = pass
        }
        if (!Object.keys(patch).length) throw new Error('No indicaste ningún cambio')

        const { error } = await admin.auth.admin.updateUserById(usuarioId, patch)
        if (error) throw new Error(error.message)
        if (patch.email) await admin.from('profiles').update({ email: patch.email }).eq('id', usuarioId)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Solo admin. Genera un link de recuperación para que el usuario ponga su propia
// clave (sirve aunque el mail no le llegue: se lo pasás vos por WhatsApp).
export async function generarLinkRecuperacionAction(usuarioId: string) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const { data: actor } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
        if (actor?.rol !== 'admin') throw new Error('Solo un admin puede hacer esto')

        const admin = getAdminClient()
        const { data: u } = await admin.from('profiles').select('email').eq('id', usuarioId).single()
        if (!u?.email) throw new Error('El usuario no tiene email cargado (corregilo primero).')
        const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://www.piso2multiespacio.com'
        const { data, error } = await admin.auth.admin.generateLink({
            type: 'recovery', email: u.email, options: { redirectTo: `${site}/act-password` },
        })
        if (error) throw new Error(error.message)
        return { success: true, link: (data as any)?.properties?.action_link || null, email: u.email }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Permiso aditivo de Curaduría (Curaduría + Eventos lectura) sin cambiar el rol. Solo admin.
export async function toggleCuraduriaAction(usuarioId: string, valor: boolean) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const { data: actor } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
        if (actor?.rol !== 'admin') throw new Error('Solo un admin puede dar este acceso')
        const admin = getAdminClient()
        const { error } = await admin.from('profiles').update({ acceso_curaduria: valor }).eq('id', usuarioId)
        if (error) throw new Error(error.message)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Permiso aditivo de GESTIÓN de Eventos (escritura total, igual que 'jefe_sala')
// sin cambiar el rol. NO da los números ($ recaudado / liquidación). Solo admin.
export async function toggleEventosGestionAction(usuarioId: string, valor: boolean) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const { data: actor } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
        if (actor?.rol !== 'admin') throw new Error('Solo un admin puede dar este acceso')
        const admin = getAdminClient()
        const { error } = await admin.from('profiles').update({ eventos_gestion: valor }).eq('id', usuarioId)
        if (error) throw new Error(error.message)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function cambiarLigaAction(usuarioId: string, nuevoNivel: number | null) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const { data: userProfile, error: profileError } = await supabase
            .from('profiles')
            .select('nivel_liga')
            .eq('id', usuarioId)
            .single()

        if (profileError) throw new Error("Error al obtener perfil actual del usuario.")

        const nivelAnterior = userProfile.nivel_liga ? Number(userProfile.nivel_liga) : null
        const nivelNuevoParsed = nuevoNivel ? Number(nuevoNivel) : null

        const { error: updateError } = await supabase
            .from('profiles')
            .update({ nivel_liga: nivelNuevoParsed })
            .eq('id', usuarioId)

        if (updateError) throw new Error(updateError.message)

        const hoy = new Date().toISOString()

        if (nivelAnterior !== null && nivelAnterior !== nivelNuevoParsed) {
            const { data: clasesViejas } = await supabase
                .from('clases')
                .select('id')
                .gte('inicio', hoy)
                .eq('liga_nivel', nivelAnterior)

            if (clasesViejas && clasesViejas.length > 0) {
                const idsClasesViejas = clasesViejas.map(c => c.id)
                const { error: deleteError } = await supabase
                    .from('inscripciones')
                    .delete()
                    .eq('user_id', usuarioId)
                    .in('clase_id', idsClasesViejas)

                if (deleteError) console.error("Error borrando inscripciones viejas:", deleteError)
            }
        }

        if (nivelNuevoParsed !== null && nivelAnterior !== nivelNuevoParsed) {
            const { data: clasesNuevas, error: fetchError } = await supabase
                .from('clases')
                .select('id')
                .gte('inicio', hoy)
                .eq('liga_nivel', nivelNuevoParsed)
                .neq('estado', 'cancelada')

            if (fetchError) console.error("Error buscando clases nuevas:", fetchError)

            if (clasesNuevas && clasesNuevas.length > 0) {
                const idsClasesNuevas = clasesNuevas.map(c => c.id)
                const { data: inscripcionesExistentes } = await supabase
                    .from('inscripciones')
                    .select('clase_id')
                    .eq('user_id', usuarioId)
                    .in('clase_id', idsClasesNuevas)

                const idsYaAnotados = new Set(inscripcionesExistentes?.map(i => i.clase_id) || [])

                const nuevasInscripciones = idsClasesNuevas
                    .filter(claseId => !idsYaAnotados.has(claseId))
                    .map(claseId => ({
                        user_id: usuarioId,
                        clase_id: claseId
                    }))

                if (nuevasInscripciones.length > 0) {
                    const { error: insertError } = await supabase
                        .from('inscripciones')
                        .insert(nuevasInscripciones)

                    if (insertError) throw new Error(`Error al auto-inscribir: ${insertError.message}`)
                }
            }
        }

        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        console.error("Error en cambiarLigaAction:", error)
        return { success: false, error: error.message }
    }
}

export async function guardarPerfilAction(
    userId: string,
    observaciones: string,
    intereses: string[],
    becaLiga: number,
    becaCompania: number,
    permisosGrupos?: string[] // 🚀 NUEVO PARÁMETRO OPCIONAL (El Llavero)
) {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return { success: false, error: 'No autorizado' }

    const bLiga = Math.max(0, Math.min(100, becaLiga || 0));
    const bCompania = Math.max(0, Math.min(100, becaCompania || 0));

    const updatePayload: any = {
        staff_observations: observaciones,
        intereses_ritmos: intereses,
        porcentaje_beca_liga: bLiga,
        porcentaje_beca_compania: bCompania
    };

    // Si nos mandan los permisos del coordinador, los sumamos al paquete a guardar
    if (permisosGrupos !== undefined) {
        updatePayload.permisos_grupos = permisosGrupos;
    }

    const { error } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', userId)

    if (error) return { success: false, error: error.message }
    return { success: true }
}

export async function asignarPackAction(
    usuarioId: string,
    tipoClase: string,
    creditos: number,
    monto: number,
    metodoPago: string,
    productoId?: string,
    pase_referencia?: string | null
) {
    const supabase = await createClient(); // 🚀 El cliente normal para ver quién está logueado
    const supabaseAdmin = getAdminClient(); // 🚀 El cliente Dios para guardar en la BD

    try {
        // 🚀 AHORA SÍ LE PREGUNTAMOS AL CLIENTE NORMAL
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const operadoraId = session.user.id;

        // 1. Limpieza de datos
        const productoIdLimpio = (productoId && productoId.trim() !== '') ? productoId : null;
        // Cupo de ventas: si el pack es finito y ya se agotó, no se vende (ni acá ni en la Tienda).
        await assertCupoPackDisponible(supabaseAdmin, productoIdLimpio)
        const { data: perfilAlumno } = await supabaseAdmin.from('profiles').select('nombre, apellido, nombre_completo, creditos_regulares, creditos_especiales').eq('id', usuarioId).single()
        const nombreAlumno = getNombreSeguro(perfilAlumno);

        // 2. Control de Caja (🚀 FILTRO CRÍTICO APLICADO)
        let turnoActivoId = null
        if (monto > 0) {
            const { data: turno } = await supabaseAdmin
                .from('caja_turnos')
                .select('id')
                .eq('usuario_id', operadoraId) // <--- Filtro del usuario logueado
                .eq('estado', 'abierta')
                .order('fecha_apertura', { ascending: false })
                .limit(1)
                .maybeSingle()

            if (!turno) throw new Error('¡Caja Cerrada! Abrí tu caja en Finanzas para poder cobrar.')
            turnoActivoId = turno.id
        }

        // 3. Registro en Caja
        if (monto > 0 && turnoActivoId) {
            const conceptoCaja = tipoClase === 'exclusivo' ? 'Venta Pase Exclusivo' : `Venta Pack ${tipoClase.toUpperCase()}`;
            const { error: errCaja } = await supabaseAdmin.from('caja_movimientos').insert({
                turno_id: turnoActivoId,
                tipo: 'ingreso',
                concepto: `${conceptoCaja} | Alumno: ${nombreAlumno}`,
                monto: monto,
                metodo_pago: metodoPago,
                origen_referencia: 'manual'
            })
            if (errCaja) throw new Error('Error al registrar movimiento en la caja.')
        }

        // 🚀 4. EL ESTÁNDAR DE ORO: Registro en alumno_packs (FIFO Ready)
        const ahora = new Date();
        // Si el producto tiene vencimiento fijo (temporada, ej: verano), manda esa fecha.
        let vencFijoProd: string | null = null
        if (productoIdLimpio) {
            const { data: pr } = await supabaseAdmin.from('productos').select('vencimiento_fijo').eq('id', productoIdLimpio).maybeSingle()
            vencFijoProd = (pr as any)?.vencimiento_fijo || null
        }
        const { data: packManual, error: errPack } = await supabaseAdmin.from('alumno_packs').insert({
            user_id: usuarioId,
            producto_id: productoIdLimpio,
            tipo_clase: tipoClase,
            cantidad_inicial: creditos,
            creditos_restantes: creditos,
            monto_abonado: monto,
            precio_total: monto, // total pactado = lo cargado (para valor por clase del auto-inscribir)
            metodo_pago: metodoPago, // 🎯 ACÁ BLINDAMOS EL FUTURO
            fecha_compra: ahora.toISOString(),
            // Carga manual: tope 60 días (o fecha fija del producto). La vigencia real (30d) arranca en la 1ª clase.
            fecha_vencimiento: vencFijoProd
                ? new Date(`${vencFijoProd}T23:59:59-03:00`).toISOString()
                : new Date(ahora.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString(),
            estado: 'activo'
        }).select('id').single();

        if (errPack) throw new Error(`Fallo crítico al guardar el pack: ${errPack.message}`);

        // 5. Actualización de créditos en tiempo real
        if (tipoClase === 'exclusivo') {
            const { error: errPase } = await supabaseAdmin.rpc('cargar_pase_exclusivo_manual', {
                p_usuario_id: usuarioId,
                p_referencia: pase_referencia,
                p_cantidad: creditos
            })
            if (errPase) throw new Error(`Error al habilitar el pase exclusivo: ${errPase.message}`)
        } else {
            const campo = tipoClase === 'seminario' ? 'creditos_especiales' : 'creditos_regulares';
            const { error: errProf } = await supabaseAdmin.from('profiles').update({
                [campo]: ((perfilAlumno as any)[campo] || 0) + creditos
            }).eq('id', usuarioId);

            if (errProf) throw new Error(`Error al sumar los créditos al perfil: ${errProf.message}`);
        }

        // Clase especial vinculada: auto-inscribir a la(s) clase(s) del mes si el
        // producto tiene clase_id y los créditos coinciden. Best-effort.
        await autoInscribirEspecial(supabaseAdmin, {
            userId: usuarioId,
            productoId: productoIdLimpio,
            packId: packManual?.id || null,
            montoAbonado: monto,
            metodoPago: metodoPago,
        });

        // Reconciliar el contador del perfil con los packs (fuente de verdad).
        await sincronizarCreditosDePacks(supabaseAdmin, usuarioId)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        console.error("Error en asignarPackAction:", error);
        return { success: false, error: error.message }
    }
}

// Packs activos del alumno que se pueden AMPLIAR (pasar a uno más grande del
// mismo tipo). Incluye sueltas (1 clase) y packs (x4, x8, etc.).
export async function getPacksAmpliablesAction(userId: string) {
    const supabase = await createClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return []
    const admin = getAdminClient()
    const { data } = await admin.from('alumno_packs')
        .select('id, cantidad_inicial, creditos_restantes, monto_abonado, tipo_clase, estado, fecha_compra, producto:productos(nombre, tipo_clase, pase_referencia)')
        .eq('user_id', userId)
        .eq('estado', 'activo')
        .gte('cantidad_inicial', 1)
        .order('fecha_compra', { ascending: false })
    return data || []
}

// Amplía un pack (o una clase suelta) a uno más grande del mismo tipo cobrando
// solo la diferencia. Mantiene los créditos ya usados: suma (créditos del pack
// destino − créditos del pack actual) a lo que le quedaba. Ej: x4 con 2 usadas
// → x8 ⇒ quedan 2 + (8−4) = 6 disponibles.
export async function ampliarPackAction(packId: string, nuevoProductoId: string, montoDiferencia: number, metodoPago: string) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')
        const operadoraId = session.user.id

        const { data: packActual } = await supabaseAdmin.from('alumno_packs').select('*').eq('id', packId).single()
        if (!packActual) throw new Error('No se encontró el pack')
        if (packActual.estado !== 'activo') throw new Error('Solo se puede ampliar un pack activo')

        const { data: nuevoProd } = await supabaseAdmin.from('productos').select('id, nombre, tipo_clase, creditos, precio, pase_referencia, vencimiento_fijo').eq('id', nuevoProductoId).single()
        if (!nuevoProd) throw new Error('No se encontró el pack destino')
        if (nuevoProd.tipo_clase !== packActual.tipo_clase) throw new Error('El pack destino tiene que ser del mismo tipo que el actual')
        if (Number(nuevoProd.creditos) <= Number(packActual.cantidad_inicial)) throw new Error(`El pack destino tiene que ser más grande que el actual (${packActual.cantidad_inicial} ${packActual.cantidad_inicial === 1 ? 'clase' : 'clases'}).`)

        const delta = Number(nuevoProd.creditos) - Number(packActual.cantidad_inicial)
        const usuarioId = packActual.user_id

        const { data: perfil } = await supabaseAdmin.from('profiles').select('nombre, apellido, nombre_completo, creditos_regulares, creditos_especiales').eq('id', usuarioId).single()
        const nombreAlumno = getNombreSeguro(perfil)

        // Chequeo de caja ANTES de aplicar (si hay que cobrar): fallamos temprano si
        // está cerrada, así no ampliamos el pack sin registrar el cobro. El movimiento
        // se inserta AL FINAL, recién cuando los créditos ya están cargados.
        let turnoId: string | null = null
        if (Number(montoDiferencia) > 0) {
            const { data: turno } = await supabaseAdmin.from('caja_turnos').select('id')
                .eq('usuario_id', operadoraId).eq('estado', 'abierta')
                .order('fecha_apertura', { ascending: false }).limit(1).maybeSingle()
            if (!turno) throw new Error('¡Caja Cerrada! Abrí tu caja para cobrar la diferencia.')
            turnoId = turno.id
        }

        // Ampliamos el pack: créditos disponibles actuales + los que agrega el pack
        const { error: errPack } = await supabaseAdmin.from('alumno_packs').update({
            producto_id: nuevoProd.id,
            tipo_clase: nuevoProd.tipo_clase,
            cantidad_inicial: Number(nuevoProd.creditos),
            creditos_restantes: Number(packActual.creditos_restantes) + delta,
            monto_abonado: Number(packActual.monto_abonado) + Number(montoDiferencia),
            precio_total: Number(nuevoProd.precio),
            estado: 'activo',
        }).eq('id', packId)
        if (errPack) throw new Error('Error al actualizar el pack')

        // Recalcular vigencia desde la clase MÁS ANTIGUA del pack (30 días desde
        // la 1ª clase, tope compra+60). La ampliación NO reinicia la vigencia.
        // Si el producto destino tiene vencimiento fijo (temporada), manda esa fecha.
        if (nuevoProd.vencimiento_fijo) {
            await supabaseAdmin.from('alumno_packs').update({
                fecha_vencimiento: new Date(`${nuevoProd.vencimiento_fijo}T23:59:59-03:00`).toISOString(),
            }).eq('id', packId)
        } else {
            const { data: inscP } = await supabaseAdmin.from('inscripciones').select('clase:clases(inicio)').eq('pack_usado_id', packId)
            const inicios = (inscP || []).map((i: any) => (Array.isArray(i.clase) ? i.clase[0] : i.clase)?.inicio).filter(Boolean).map((s: string) => new Date(s).getTime())
            if (inicios.length) {
                const DIA = 864e5
                const primera = Math.min(...inicios)
                const compraMs = new Date(packActual.fecha_compra || new Date().toISOString()).getTime()
                const vto = new Date(Math.min(compraMs + 60 * DIA, primera + 30 * DIA)).toISOString()
                await supabaseAdmin.from('alumno_packs').update({
                    fecha_primera_asistencia: new Date(primera).toISOString(), fecha_vencimiento: vto,
                }).eq('id', packId)
            }
        }

        // Sumamos los créditos extra al alumno (mismo canal que una compra normal)
        if (nuevoProd.tipo_clase === 'exclusivo') {
            const { error } = await supabaseAdmin.rpc('cargar_pase_exclusivo_manual', {
                p_usuario_id: usuarioId, p_referencia: nuevoProd.pase_referencia, p_cantidad: delta
            })
            if (error) throw new Error('Error al sumar el pase exclusivo')
        } else {
            const campo = nuevoProd.tipo_clase === 'seminario' ? 'creditos_especiales' : 'creditos_regulares'
            const { error } = await supabaseAdmin.from('profiles').update({
                [campo]: (Number((perfil as any)?.[campo]) || 0) + delta
            }).eq('id', usuarioId)
            if (error) throw new Error('Error al sumar los créditos al perfil')
        }

        // Cobro en caja AL FINAL: recién registramos la plata una vez que el pack se
        // amplió y los créditos ya están cargados (evita cobrar sin acreditar).
        if (turnoId) {
            const { error: errCaja } = await supabaseAdmin.from('caja_movimientos').insert({
                turno_id: turnoId, tipo: 'ingreso',
                concepto: `Ampliación de pack (${nuevoProd.nombre}) | Alumno: ${nombreAlumno}`,
                monto: Number(montoDiferencia), metodo_pago: metodoPago, origen_referencia: 'manual'
            })
            if (errCaja) throw new Error('Error al registrar la diferencia en la caja')
        }

        // Reconciliar el contador del perfil con los packs (fuente de verdad).
        await sincronizarCreditosDePacks(supabaseAdmin, usuarioId)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Cambia (CORRIGE) un pack comprado por error a OTRO producto cualquiera —otro tipo,
// más chico o más grande—, SIN cobrar ni devolver nada: la plata ya abonada
// (monto_abonado) se mantiene como reserva del pack nuevo. Pensado para "compró el
// pack equivocado". Solo para packs SIN usar (créditos intactos), para no romper la
// cuenta de créditos ya consumidos. No toca la caja (la plata no se mueve): solo
// cambia a qué producto corresponde el pack.
export async function cambiarPackAction(packId: string, nuevoProductoId: string) {
    const supabase = await createClient()
    const admin = getAdminClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const { data: pack } = await admin.from('alumno_packs').select('*').eq('id', packId).single()
        if (!pack) throw new Error('No se encontró el pack')
        if (pack.estado !== 'activo') throw new Error('Solo se puede cambiar un pack activo')
        if (Number(pack.creditos_restantes) !== Number(pack.cantidad_inicial))
            throw new Error('Este pack ya tiene clases usadas; no se puede cambiar. Para ese caso usá "Ampliar pack" o contactá al administrador.')

        const { data: prod } = await admin.from('productos')
            .select('id, nombre, tipo_clase, creditos, precio, pase_referencia, vencimiento_fijo')
            .eq('id', nuevoProductoId).single()
        if (!prod) throw new Error('No se encontró el producto destino')
        if (prod.id === pack.producto_id) throw new Error('Es el mismo pack que ya tiene cargado')

        const usuarioId = pack.user_id

        // 1) Si el pack ACTUAL era exclusivo, descontar los pases que haya cargado
        //    (clampeado a 0: si fue una reserva sin pases cargados, no hace nada).
        if (pack.tipo_clase === 'exclusivo' && pack.producto_id) {
            const { data: prodViejo } = await admin.from('productos').select('pase_referencia').eq('id', pack.producto_id).maybeSingle()
            const ref = prodViejo?.pase_referencia
            if (ref) {
                const { data: pe } = await admin.from('pases_exclusivos').select('id, cantidad').eq('usuario_id', usuarioId).eq('pase_referencia', ref).maybeSingle()
                if (pe) {
                    const nueva = Math.max(0, Number(pe.cantidad) - Number(pack.cantidad_inicial))
                    await admin.from('pases_exclusivos').update({ cantidad: nueva }).eq('id', pe.id)
                }
            }
        }

        // 2) Transformar el pack al producto nuevo. monto_abonado (la reserva) y estado
        //    quedan igual; la deuda se recalcula sola (precio_total - monto_abonado).
        const { error: eUp } = await admin.from('alumno_packs').update({
            producto_id: prod.id,
            tipo_clase: prod.tipo_clase,
            cantidad_inicial: Number(prod.creditos),
            creditos_restantes: Number(prod.creditos),
            precio_total: Number(prod.precio),
            // Si el nuevo producto tiene vencimiento fijo (temporada), lo aplicamos.
            ...(prod.vencimiento_fijo ? { fecha_vencimiento: new Date(`${prod.vencimiento_fijo}T23:59:59-03:00`).toISOString() } : {}),
        }).eq('id', packId)
        if (eUp) throw new Error('Error al actualizar el pack')

        // 3) Si el pack NUEVO es exclusivo, cargar sus pases (igual que una venta normal).
        if (prod.tipo_clase === 'exclusivo' && prod.pase_referencia) {
            await admin.rpc('cargar_pase_exclusivo_manual', {
                p_usuario_id: usuarioId, p_referencia: prod.pase_referencia, p_cantidad: Number(prod.creditos)
            })
        }

        // 4) Reconciliar los contadores regular/especial del perfil desde los packs.
        await sincronizarCreditosDePacks(admin, usuarioId)
        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function cobrarLigaAction(usuarioId: string, monto: number, metodoPago: string, mes?: number, anio?: number) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const user = session.user

        // 🚀 FILTRO CRÍTICO APLICADO (Solo la caja de ESTE usuario)
        const { data: turno } = await supabase
            .from('caja_turnos')
            .select('id')
            .eq('usuario_id', user.id)
            .eq('estado', 'abierta')
            .order('fecha_apertura', { ascending: false })
            .limit(1)
            .maybeSingle()

        if (!turno && monto > 0) throw new Error('¡Caja Cerrada! Abrí tu caja en Finanzas para poder cobrar.')

        // 🚀 ACA ESTÁ EL FIX: Usamos el mes/año que manda el frontend, o el actual por defecto
        const hoy = new Date()
        const mesCobro = mes || hoy.getMonth() + 1
        const anioCobro = anio || hoy.getFullYear()

        const { data: pagoExistente } = await supabase
            .from('liga_pagos')
            .select('id, monto')
            .eq('alumno_id', usuarioId)
            .eq('mes', mesCobro)      // Usamos el mes seleccionado
            .eq('anio', anioCobro)    // Usamos el año seleccionado
            .maybeSingle()

        if (pagoExistente) {
            const { error: errUpdate } = await supabase.from('liga_pagos').update({
                monto: Number(pagoExistente.monto) + monto,
                metodo_pago: metodoPago
            }).eq('id', pagoExistente.id)
            if (errUpdate) throw new Error(errUpdate.message)
        } else {
            const { error: errInsert } = await supabase.from('liga_pagos').insert({
                alumno_id: usuarioId,
                mes: mesCobro,       // Usamos el mes seleccionado
                anio: anioCobro,     // Usamos el año seleccionado
                monto: monto,
                metodo_pago: metodoPago
            })
            if (errInsert) {
                if (errInsert.code === '23505') throw new Error('Este alumno ya tiene pagada la cuota de este mes.')
                throw new Error(errInsert.message)
            }
        }

        if (monto > 0 && turno) {
            const { data: perfilAlumno } = await supabase.from('profiles').select('nombre, apellido, nombre_completo').eq('id', usuarioId).single()
            const nombreAlumno = getNombreSeguro(perfilAlumno);

            const { error: errCaja } = await supabase.from('caja_movimientos').insert([{
                turno_id: turno.id, // Se asigna EXACTAMENTE a la caja del operador
                tipo: 'ingreso',
                concepto: `Seña/Cuota Liga (${mesCobro}/${anioCobro}): ${nombreAlumno}`, // Se anota en caja con el mes correcto
                monto: monto,
                metodo_pago: metodoPago,
                origen_referencia: 'liga'
            }])

            if (errCaja) throw new Error(`Error al registrar en caja: ${errCaja.message}`)
        }

        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function cobrarCompaniaAction(usuarioId: string, companiaId: string, monto: number, metodoPago: string, mes?: number, anio?: number) {
    const supabase = await createClient()
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        const user = session.user

        // 🚀 FILTRO CRÍTICO APLICADO
        const { data: turno } = await supabase
            .from('caja_turnos')
            .select('id')
            .eq('usuario_id', user.id) // <--- Filtro del usuario logueado
            .eq('estado', 'abierta')
            .order('fecha_apertura', { ascending: false })
            .limit(1)
            .maybeSingle()

        if (!turno && monto > 0) throw new Error('¡Caja Cerrada! Abrí tu caja en Finanzas para poder cobrar.')

        // 🚀 ACA ESTÁ EL FIX: Usamos el mes/año que manda el frontend, o el actual por defecto
        const hoy = new Date()
        const mesCobro = mes || hoy.getMonth() + 1
        const anioCobro = anio || hoy.getFullYear()

        const { data: pagoExistente } = await supabase
            .from('companias_pagos')
            .select('id, monto')
            .eq('alumno_id', usuarioId)
            .eq('compania_id', companiaId)
            .eq('mes', mesCobro)   // Usamos el mes seleccionado
            .eq('anio', anioCobro) // Usamos el año seleccionado
            .maybeSingle()

        if (pagoExistente) {
            const { error: errUpdate } = await supabase.from('companias_pagos').update({
                monto: Number(pagoExistente.monto) + monto,
                metodo_pago: metodoPago
            }).eq('id', pagoExistente.id)
            if (errUpdate) throw new Error(errUpdate.message)
        } else {
            const { error: errInsert } = await supabase.from('companias_pagos').insert({
                alumno_id: usuarioId,
                compania_id: companiaId,
                mes: mesCobro,     // Usamos el mes seleccionado
                anio: anioCobro,   // Usamos el año seleccionado
                monto: monto,
                metodo_pago: metodoPago
            })
            if (errInsert) {
                if (errInsert.code === '23505') throw new Error('Este alumno ya abonó la cuota de esta compañía este mes.')
                throw new Error(errInsert.message)
            }
        }

        if (monto > 0 && turno) {
            const { data: perfilAlumno } = await supabase.from('profiles').select('nombre, apellido, nombre_completo').eq('id', usuarioId).single()
            const nombreAlumno = getNombreSeguro(perfilAlumno); // Usa tu función auxiliar

            const { data: dataCompania } = await supabase.from('companias').select('nombre').eq('id', companiaId).single()
            const nombreCia = dataCompania?.nombre || 'Grupo'

            const { error: errCaja } = await supabase.from('caja_movimientos').insert([{
                turno_id: turno.id, // Se asigna EXACTAMENTE a la caja del operador
                tipo: 'ingreso',
                concepto: `Seña/Cuota Grupo (${mesCobro}/${anioCobro}): ${nombreCia} - ${nombreAlumno}`, // Se anota en caja con el mes correcto
                monto: monto,
                metodo_pago: metodoPago,
                origen_referencia: 'compania'
            }])

            if (errCaja) throw new Error(`Error al registrar en caja: ${errCaja.message}`)
        }

        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function crearAlumnoDesdeRecepcionAction(datos: { nombre: string, apellido: string, email: string, dni: string, telefono: string }) {
    try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

        if (!supabaseServiceKey) {
            return { success: false, error: 'Falta configurar SUPABASE_SERVICE_ROLE_KEY en las variables de entorno' }
        }

        const supabaseAdmin = createAdminClient(supabaseUrl, supabaseServiceKey, {
            auth: {
                autoRefreshToken: false,
                persistSession: false
            }
        })

        // 🚀 FIX: LIMPIAMOS EL EMAIL DE ESPACIOS INVISIBLES Y MAYÚSCULAS
        const cleanEmail = datos.email ? datos.email.trim().toLowerCase() : '';
        const cleanDni = datos.dni ? datos.dni.trim() : '';

        const { data, error } = await supabaseAdmin.auth.admin.createUser({
            email: cleanEmail,
            password: cleanDni,
            email_confirm: true,
            user_metadata: {
                nombre: datos.nombre.trim(),
                apellido: datos.apellido.trim(),
                nombre_completo: `${datos.nombre} ${datos.apellido}`.trim(),
                dni: cleanDni,
                telefono: datos.telefono?.trim() || null,
                rol: 'alumno'
            }
        })

        if (error) {
            // Hacemos el mensaje de error más amigable para la recepción
            if (error.message.includes('invalid format')) {
                return { success: false, error: `El email "${cleanEmail}" no tiene un formato válido.` }
            }
            if (error.message.includes('already registered')) {
                return { success: false, error: `Ya existe una cuenta con el email "${cleanEmail}".` }
            }
            return { success: false, error: error.message }
        }

        return { success: true, user_id: data.user.id }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// Borra un usuario por completo (para limpiar DUPLICADOS/vacíos). Solo admin.
// Por seguridad NO borra usuarios con actividad (inscripciones, packs, caja o
// compañías): esos conservan su historial; si de verdad es un duplicado sin uso,
// no va a tener nada de eso.
export async function eliminarUsuarioCompletoAction(usuarioId: string) {
    const supabase = await createClient()
    try {
        // 1. Autorización: quien ejecuta debe ser ADMIN (sesión real, no el admin-client).
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) return { success: false, error: 'No autorizado' }
        const { data: perfil } = await supabase.from('profiles').select('rol').eq('id', session.user.id).single()
        if (perfil?.rol !== 'admin') return { success: false, error: 'Solo un admin puede eliminar usuarios.' }
        if (usuarioId === session.user.id) return { success: false, error: 'No podés eliminar tu propio usuario.' }

        const supabaseAdmin = getAdminClient()

        // 2. Guarda de actividad: no borrar usuarios con historial.
        const [ins, pk, tur, comp] = await Promise.all([
            supabaseAdmin.from('inscripciones').select('id', { count: 'exact', head: true }).eq('user_id', usuarioId),
            supabaseAdmin.from('alumno_packs').select('id', { count: 'exact', head: true }).eq('user_id', usuarioId),
            supabaseAdmin.from('caja_turnos').select('id', { count: 'exact', head: true }).eq('usuario_id', usuarioId),
            supabaseAdmin.from('perfiles_companias').select('perfil_id', { count: 'exact', head: true }).eq('perfil_id', usuarioId),
        ])
        const actividad = (ins.count || 0) + (pk.count || 0) + (tur.count || 0) + (comp.count || 0)
        if (actividad > 0) {
            return { success: false, error: 'Este usuario tiene actividad (inscripciones, packs, caja o compañías). No se borra para no perder historial. Si es un duplicado sin uso, no debería tener nada de eso.' }
        }

        // 3. Borramos de Auth (cascada al profile si hay ON DELETE CASCADE).
        const { error } = await supabaseAdmin.auth.admin.deleteUser(usuarioId)
        if (error) throw error

        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        console.error("Error eliminando usuario:", error)
        return { success: false, error: error.message }
    }
}

// Un "ajuste manual" de créditos (ajustarCreditosAction) DEBE quedar respaldado
// por un pack, porque sincronizarCreditosDePacks recalcula el contador del perfil
// SOLO desde los packs activos. Si el crédito vive únicamente en profiles, la
// próxima reserva/cancelación lo borra al sincronizar. Para evitarlo mantenemos
// un pack-centinela por tipo (producto_id NULL, metodo_pago 'ajuste_manual') cuyo
// saldo completa lo que falte para llegar al total pedido, sin pisar los packs
// reales (comprados) que el alumno ya tenga.
async function ajustarPackManualDeCreditos(admin: any, userId: string, tipoPack: 'regular' | 'seminario', total: number) {
    const target = Math.max(0, Math.floor(Number(total) || 0))
    const { data: packs } = await admin.from('alumno_packs')
        .select('id, creditos_restantes, metodo_pago, producto_id')
        .eq('user_id', userId).eq('tipo_clase', tipoPack).eq('estado', 'activo').gt('creditos_restantes', 0)

    let sumReales = 0
    let packManual: any = null
    for (const p of (packs || []) as any[]) {
        const esManual = p.metodo_pago === 'ajuste_manual' && p.producto_id == null
        if (esManual && !packManual) packManual = p
        else sumReales += Number(p.creditos_restantes) || 0
    }
    // Lo que el pack manual tiene que aportar para llegar al total (nunca negativo).
    const faltante = Math.max(0, target - sumReales)

    if (packManual) {
        await admin.from('alumno_packs').update({
            creditos_restantes: faltante,
            cantidad_inicial: faltante > 0 ? faltante : 1,
            estado: faltante > 0 ? 'activo' : 'agotado'
        }).eq('id', packManual.id)
    } else if (faltante > 0) {
        const vence = new Date(); vence.setFullYear(vence.getFullYear() + 2)
        await admin.from('alumno_packs').insert({
            user_id: userId, producto_id: null, tipo_clase: tipoPack,
            cantidad_inicial: faltante, creditos_restantes: faltante,
            monto_abonado: 0, precio_total: 0, estado: 'activo',
            metodo_pago: 'ajuste_manual',
            fecha_compra: new Date().toISOString(),
            fecha_vencimiento: vence.toISOString(),
        })
    }
}

export async function ajustarCreditosAction(
    userId: string,
    regulares: number,
    especiales: number,
    pasesExclusivos: { referencia: string, cantidad: number }[] // 🚀 NUEVO PARÁMETRO
) {
    const supabase = await createClient()
    const supabaseAdmin = getAdminClient()

    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) throw new Error('No autorizado')

        // 1. Créditos regulares/especiales: respaldados por un pack de ajuste, así
        //    sobreviven a la sincronización (que recalcula el perfil desde packs).
        await ajustarPackManualDeCreditos(supabaseAdmin, userId, 'regular', regulares)
        await ajustarPackManualDeCreditos(supabaseAdmin, userId, 'seminario', especiales)

        // 2. Procesamos los pases exclusivos
        if (pasesExclusivos && pasesExclusivos.length > 0) {
            for (const pase of pasesExclusivos) {
                if (pase.cantidad > 0) {
                    // Verificamos si ya existe ese pase
                    const { data: existing } = await supabaseAdmin.from('pases_exclusivos')
                        .select('id').eq('usuario_id', userId).eq('pase_referencia', pase.referencia).maybeSingle();

                    if (existing) {
                        // Lo actualizamos
                        await supabaseAdmin.from('pases_exclusivos').update({ cantidad: pase.cantidad }).eq('id', existing.id);
                    } else {
                        // Lo creamos
                        await supabaseAdmin.from('pases_exclusivos').insert({
                            usuario_id: userId,
                            pase_referencia: pase.referencia,
                            cantidad: pase.cantidad
                        });
                    }
                } else {
                    // Si le puso 0, lo borramos directamente para limpiar la base de datos
                    await supabaseAdmin.from('pases_exclusivos')
                        .delete()
                        .eq('usuario_id', userId)
                        .eq('pase_referencia', pase.referencia);
                }
            }
        }

        // Reconciliar el contador del perfil con los packs (fuente de verdad),
        // ya incluyendo el pack de ajuste recién creado/actualizado.
        await sincronizarCreditosDePacks(supabaseAdmin, userId)

        revalidatePath('/usuarios')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

// -------------------------------------------------------------
// 1. ACTION: OBTENER ALUMNOS CON PACKS AGOTADOS (REMARKETING)
// -------------------------------------------------------------
export interface PackAgotado {
    tipo: string
    nombre: string
}

export interface AlumnoRemarketing {
    user_id: string
    nombre: string
    telefono: string | null
    packs_agotados: PackAgotado[]
}

export async function obtenerPacksAgotadosParaNotificarAction() {
    const supabase = getAdminClient()

    try {
        const hoySoloFecha = new Date()
            .toISOString()
            .split('T')[0]

        const {
            data: packsAgotados,
            error: errAgotados
        } = await supabase
            .from('alumno_packs')
            .select(`
                id,
                user_id,
                tipo_clase,
                producto_id,
                estado,
                creditos_restantes,
                fecha_vencimiento,
                profiles (
                    nombre,
                    apellido,
                    nombre_completo,
                    telefono
                ),
                productos (
                    id,
                    nombre
                )
            `)
            .or(
                `estado.eq.agotado,fecha_vencimiento.lt.${hoySoloFecha}`
            )
            .order('fecha_vencimiento', {
                ascending: false
            })
            .limit(10000)

        if (errAgotados) {
            throw new Error(
                `Error obteniendo packs agotados: ${errAgotados.message}`
            )
        }

        const {
            data: packsActivos,
            error: errActivos
        } = await supabase
            .from('alumno_packs')
            .select(`
                user_id,
                tipo_clase
            `)
            .eq('estado', 'activo')
            .gt('creditos_restantes', 0)

        if (errActivos) {
            throw new Error(
                `Error obteniendo packs activos: ${errActivos.message}`
            )
        }

        const alumnosNotificables =
            (packsAgotados || []).filter(pack => {
                const yaRenovo =
                    packsActivos?.some(
                        activo =>
                            activo.user_id ===
                            pack.user_id &&
                            activo.tipo_clase ===
                            pack.tipo_clase
                    )

                return !yaRenovo
            })

        const resultado: Record<
            string,
            AlumnoRemarketing
        > = {}

        alumnosNotificables.forEach((pack: any) => {
            const profile = Array.isArray(
                pack.profiles
            )
                ? pack.profiles[0]
                : pack.profiles

            const producto = Array.isArray(
                pack.productos
            )
                ? pack.productos[0]
                : pack.productos

            const nombreAlumno =
                profile?.nombre_completo ||
                `${profile?.nombre || ''} ${profile?.apellido || ''}`.trim() ||
                'Desconocido'

            const nombrePack =
                producto?.nombre ||
                pack.tipo_clase ||
                'Pack sin nombre'

            if (!resultado[pack.user_id]) {
                resultado[pack.user_id] = {
                    user_id: pack.user_id,
                    nombre: nombreAlumno,
                    telefono:
                        profile?.telefono || null,
                    packs_agotados: []
                }
            }

            const yaExiste =
                resultado[
                    pack.user_id
                ].packs_agotados.some(
                    p =>
                        p.tipo ===
                        pack.tipo_clase &&
                        p.nombre ===
                        nombrePack
                )

            if (!yaExiste) {
                resultado[
                    pack.user_id
                ].packs_agotados.push({
                    tipo: pack.tipo_clase,
                    nombre: nombrePack
                })
            }
        })

        return {
            success: true,
            data: Object.values(resultado)
        }
    } catch (error: any) {
        console.error(
            'Error en obtenerPacksAgotadosParaNotificarAction:',
            error
        )

        return {
            success: false,
            error:
                error?.message ||
                'Error interno del servidor'
        }
    }
}

// -------------------------------------------------------------
// ACTION: CREAR ANUNCIO MASIVO CON SEGMENTACIÓN AVANZADA
// -------------------------------------------------------------
type SegmentoAnuncio =
    | 'todos'
    | 'la_liga'
    | 'regulares'
    | string

// Registra que una recep revisó/contactó a un alumno con la cuponera vencida o
// agotada (para las métricas: "revisiones de cuponeras"). Best-effort.
export async function marcarCuponeraRevisadaAction(alumnoId: string, packId?: string) {
    const ssr = await createClient()
    const { data: { session } } = await ssr.auth.getSession()
    if (!session?.user) return { success: false as const, error: 'No autorizado' }
    const admin = getAdminClient()
    const { error } = await admin.from('cuponera_revisiones').insert({
        alumno_id: alumnoId, pack_id: packId || null, revisado_por: session.user.id,
    })
    if (error) return { success: false as const, error: error.message }
    return { success: true as const }
}

export async function crearAnuncioAction(
    titulo: string,
    mensaje: string,
    enviarComoNotificacion: boolean,
    segmento: SegmentoAnuncio
) {
    const supabase = getAdminClient()

    try {
        if (!titulo?.trim()) {
            throw new Error(
                'El título es obligatorio.'
            )
        }

        if (!mensaje?.trim()) {
            throw new Error(
                'El mensaje es obligatorio.'
            )
        }

        // Quién envía el newsletter (para las métricas de recepción).
        let creadoPor: string | null = null
        try {
            const ssr = await createClient()
            const { data: { session } } = await ssr.auth.getSession()
            creadoPor = session?.user?.id || null
        } catch { /* best-effort */ }

        const {
            data: anuncio,
            error: errAnuncio
        } = await supabase
            .from('notificaciones')
            .insert([
                {
                    titulo,
                    mensaje,
                    categoria: 'general',
                    segmento,
                    creado_por: creadoPor,
                    created_at:
                        new Date().toISOString()
                }
            ])
            .select()
            .single()

        if (errAnuncio) {
            throw new Error(
                errAnuncio.message
            )
        }

        if (enviarComoNotificacion) {
            let usuariosIds: string[] = []

            switch (segmento) {
                // ---------------------------------
                // TODOS
                // ---------------------------------
                case 'todos': {
                    const { data, error } =
                        await supabase
                            .from('profiles')
                            .select('id')

                    if (error)
                        throw new Error(
                            error.message
                        )

                    usuariosIds =
                        data?.map(
                            usuario => usuario.id
                        ) || []

                    break
                }

                // ---------------------------------
                // LA LIGA
                // ---------------------------------
                case 'la_liga': {
                    const { data, error } =
                        await supabase
                            .from('profiles')
                            .select('id')
                            .eq(
                                'es_la_liga',
                                true
                            )

                    if (error)
                        throw new Error(
                            error.message
                        )

                    usuariosIds =
                        data?.map(
                            usuario => usuario.id
                        ) || []

                    break
                }

                // ---------------------------------
                // REGULARES
                // ---------------------------------
                case 'regulares': {
                    const {
                        data: packsRegulares,
                        error
                    } = await supabase
                        .from('alumno_packs')
                        .select(`
                            user_id,
                            compania_id,
                            profiles (
                                id,
                                es_la_liga
                            )
                        `)
                        .eq('estado', 'activo')

                    if (error)
                        throw new Error(
                            error.message
                        )

                    usuariosIds = [
                        ...new Set(
                            (packsRegulares || [])
                                .filter(pack => {
                                    const profile =
                                        Array.isArray(
                                            pack.profiles
                                        )
                                            ? pack
                                                .profiles[0]
                                            : pack.profiles

                                    return (
                                        !pack.compania_id &&
                                        !profile?.es_la_liga
                                    )
                                })
                                .map(
                                    pack =>
                                        pack.user_id
                                )
                        )
                    ]

                    break
                }

                // ---------------------------------
                // UUID COMPAÑÍA
                // ---------------------------------
                default: {
                    const companiaId =
                        segmento

                    const {
                        data: alumnosCompania,
                        error
                    } = await supabase
                        .from('alumno_packs')
                        .select('user_id')
                        .eq(
                            'compania_id',
                            companiaId
                        )
                        .eq('estado', 'activo')

                    if (error)
                        throw new Error(
                            error.message
                        )

                    usuariosIds = [
                        ...new Set(
                            (
                                alumnosCompania ||
                                []
                            ).map(
                                alumno =>
                                    alumno.user_id
                            )
                        )
                    ]

                    break
                }
            }

            if (usuariosIds.length > 0) {
                const notificaciones =
                    usuariosIds.map(
                        usuarioId => ({
                            usuario_id:
                                usuarioId,
                            titulo,
                            mensaje,
                            leido: false,
                            link: null,
                            created_at:
                                new Date().toISOString()
                        })
                    )

                const chunkSize = 200

                for (
                    let i = 0;
                    i <
                    notificaciones.length;
                    i += chunkSize
                ) {
                    const lote =
                        notificaciones.slice(
                            i,
                            i + chunkSize
                        )

                    const {
                        error: errNotif
                    } = await supabase
                        .from(
                            'notificaciones'
                        )
                        .insert(lote)

                    if (errNotif) {
                        console.error(
                            `Error lote ${i}:`,
                            errNotif.message
                        )
                    }
                }
            }
        }

        return {
            success: true,
            data: anuncio
        }
    } catch (error: any) {
        console.error(
            'Error en crearAnuncioAction:',
            error
        )

        return {
            success: false,
            error:
                error?.message ||
                'Error interno del servidor.'
        }
    }
}

// -------------------------------------------------------------
// 3. ACTION: OBTENER HISTORIAL DE COMUNICADOS ENVIADOS
// -------------------------------------------------------------
export async function obtenerAnunciosAction() {
    const supabase = getAdminClient()

    try {
        const { data, error } = await supabase
            .from('notificaciones')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(50) // Traemos los últimos 50 anuncios para no sobrecargar el historial

        if (error) throw new Error(error.message)

        return { success: true, data: data || [] }
    } catch (error: any) {
        console.error("Error en obtenerAnunciosAction:", error)
        return { success: false, error: error.message }
    }
}

export interface Compania {
    id: string
    nombre: string
}

export async function obtenerCompaniasAction() {
    const supabase = getAdminClient()

    try {
        const { data, error } = await supabase
            .from('companias') // cambiar por 'estudio_companias' si corresponde
            .select(`
                id,
                nombre
            `)
            .order('nombre', {
                ascending: true
            })

        if (error) {
            throw new Error(error.message)
        }

        return {
            success: true,
            data: (data || []) as Compania[]
        }
    } catch (error: any) {
        console.error(
            'Error en obtenerCompaniasAction:',
            error
        )

        return {
            success: false,
            error:
                error?.message ||
                'Error interno del servidor'
        }
    }
}