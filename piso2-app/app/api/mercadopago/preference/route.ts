import { MercadoPagoConfig, Preference } from 'mercadopago'
import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server-helper'
import { createClient as createAdminClient } from '@supabase/supabase-js'

const client = new MercadoPagoConfig({
    accessToken: process.env.MP_ACCESS_TOKEN || ''
})

const getAdminClient = () => createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
)

export async function POST(request: Request) {
    try {
        const body = await request.json()
        const { productoId, cuponId, tipo_pago, mes, anio, pase_referencia, precio, venta_id, cliente, destino } = body
        let { userId } = body

        // ==========================================
        // 0. VENTA EXTERNA (la genera un vendedor y la paga un prospecto)
        //    El cliente puede no tener cuenta: lo identificamos por mail acá.
        // ==========================================
        let ventaRow: any = null
        let ventaItems: any[] = []

        if (venta_id) {
            const admin = getAdminClient()

            const { data: venta } = await admin
                .from('ventas_externas')
                .select('id, producto_id, cantidad, monto_total, estado, expira_at, producto_nombre')
                .eq('id', venta_id)
                .maybeSingle()

            if (!venta) return NextResponse.json({ error: "La venta no existe" }, { status: 404 })
            if (venta.estado === 'pagado') return NextResponse.json({ error: "Esta venta ya fue pagada" }, { status: 400 })
            if (venta.estado === 'cancelado') return NextResponse.json({ error: "Esta venta fue cancelada" }, { status: 400 })
            if (venta.estado === 'vencido' || new Date(venta.expira_at) < new Date()) {
                return NextResponse.json({ error: "Esta venta venció" }, { status: 400 })
            }

            // Ítems del carrito → líneas de Mercado Pago. La entrega de cada uno
            // la resuelve el webhook leyendo ventas_items.
            const { data: items } = await admin
                .from('ventas_items')
                .select('producto_nombre, cantidad, precio_unitario, subtotal')
                .eq('venta_id', venta_id)
            if (!items || !items.length) return NextResponse.json({ error: "La venta no tiene productos" }, { status: 400 })

            const emailLimpio = String(cliente?.email || '').trim().toLowerCase()
            if (!emailLimpio || !emailLimpio.includes('@')) {
                return NextResponse.json({ error: "Falta un email válido" }, { status: 400 })
            }

            // Mismo criterio que /api/admin/create-user: si ya existe, lo reusamos.
            const { data: perfilExistente } = await admin
                .from('profiles')
                .select('id')
                .eq('email', emailLimpio)
                .maybeSingle()

            if (perfilExistente) {
                userId = perfilExistente.id
            } else {
                const dni = String(cliente?.dni || '').trim()
                if (!dni) return NextResponse.json({ error: "Falta el DNI" }, { status: 400 })

                const { data: authData, error: authError } = await admin.auth.admin.createUser({
                    email: emailLimpio,
                    password: dni, // Igual que en el alta manual: la clave inicial es el DNI
                    email_confirm: true,
                    user_metadata: {
                        nombre: String(cliente?.nombre || '').trim(),
                        apellido: String(cliente?.apellido || '').trim(),
                        rol: 'alumno',
                        telefono: String(cliente?.telefono || '').trim(),
                        dni
                    }
                })
                if (authError || !authData?.user) {
                    console.error("❌ MP Preference: no se pudo crear el cliente:", authError?.message)
                    return NextResponse.json({ error: "No se pudo crear tu usuario. Probá con otro mail." }, { status: 400 })
                }
                userId = authData.user.id
            }

            // Dejamos asentado a quién terminó quedando la venta
            await admin.from('ventas_externas')
                .update({ user_id: userId, comprador_email: emailLimpio })
                .eq('id', venta_id)

            ventaRow = venta
            ventaItems = items
        }

        if (!userId) {
            console.error("❌ MP Preference: Falta userId en el request")
            return NextResponse.json({ error: "Falta el ID del alumno" }, { status: 400 })
        }

        const supabase = await createClient()
        let tituloFinal = ""
        let precioFinal = 0

        let metadataCustom: Record<string, string> = {
            usuario_id: String(userId),
            user_id: String(userId)
        }

        // ==========================================
        // 1. ASIGNACIÓN DE PRECIOS Y METADATA
        // ==========================================
        if (ventaRow) {
            // El monto ya está congelado por el server al crear la venta. El
            // webhook marca la venta pagada y entrega cada ítem del carrito según
            // el entrega_tipo de su producto (créditos / cuota liga / nada).
            tituloFinal = String(ventaRow.producto_nombre)
            precioFinal = Number(ventaRow.monto_total)

            metadataCustom.venta_id = String(venta_id)
            metadataCustom.producto_nombre = String(ventaRow.producto_nombre)
            metadataCustom.tipo_pago = 'venta_externa'

        } else if (tipo_pago === 'cuota_liga') {
            // --- LÓGICA LA LIGA ---
            const { data: perfil } = await supabase.from('profiles').select('nivel_liga, porcentaje_beca').eq('id', userId).single()

            if (!perfil || !perfil.nivel_liga) {
                return NextResponse.json({ error: "El alumno no tiene un nivel de Liga válido." }, { status: 400 })
            }

            const clavePrecio = `cuota_liga_${perfil.nivel_liga}`
            const { data: config } = await supabase.from('configuraciones').select('valor').eq('clave', clavePrecio).single()

            const precioBase = config?.valor ? Number(config.valor) : 15000
            const porcentajeBeca = perfil.porcentaje_beca ? Number(perfil.porcentaje_beca) : 0

            precioFinal = precioBase - (precioBase * porcentajeBeca / 100)
            tituloFinal = `Cuota La Liga - Mes ${mes}/${anio}`

            if (!precioFinal || precioFinal <= 0) return NextResponse.json({ error: "El precio calculado es inválido" }, { status: 400 })

            metadataCustom.tipo_pago = 'cuota_liga'
            if (mes) metadataCustom.mes = String(mes)
            if (anio) metadataCustom.anio = String(anio)

        } else if (tipo_pago === 'cuota_compania') {
            // --- 🚀 NUEVA LÓGICA COMPAÑÍAS ---
            // A. Buscamos el nombre de la compañía para el título
            const { data: compania } = await supabase.from('companias').select('nombre').eq('id', productoId).single()

            // B. Buscamos la beca del alumno
            const { data: perfil } = await supabase.from('profiles').select('porcentaje_beca').eq('id', userId).single()

            // C. Buscamos el precio de esta compañía en configuraciones
            const clavePrecio = `cuota_compania_${productoId}`
            const { data: config } = await supabase.from('configuraciones').select('valor').eq('clave', clavePrecio).single()

            const precioBase = config?.valor ? Number(config.valor) : 15000
            const porcentajeBeca = perfil?.porcentaje_beca ? Number(perfil.porcentaje_beca) : 0

            // Aplicamos la matemática
            precioFinal = precioBase - (precioBase * porcentajeBeca / 100)
            tituloFinal = `Cuota ${compania?.nombre || 'Compañía'} - Mes ${mes}/${anio}`

            if (!precioFinal || precioFinal <= 0) return NextResponse.json({ error: "El precio calculado es inválido" }, { status: 400 })

            metadataCustom.tipo_pago = 'cuota_compania'
            metadataCustom.producto_id = String(productoId)
            if (mes) metadataCustom.mes = String(mes)
            if (anio) metadataCustom.anio = String(anio)

        } else {
            // --- LÓGICA CLASES/PACKS REGULARES ---
            if (!productoId) {
                console.error("❌ MP Preference: Falta productoId para pago regular")
                return NextResponse.json({ error: "Falta producto a comprar" }, { status: 400 })
            }

            const { data: pack, error } = await supabase.from('productos').select('nombre, precio, creditos, tipo_clase, cupo').eq('id', productoId).single()

            if (error || !pack) {
                console.error("❌ MP Preference: Producto no existe en DB:", error?.message)
                return NextResponse.json({ error: "El producto no existe o fue eliminado" }, { status: 400 })
            }

            // 🚦 CUPO: si el producto tiene tope, la compra por cuenta propia (Tienda)
            // se corta al llegar. (La carga a mano de la recep no pasa por acá.)
            if (pack.cupo != null) {
                const { count } = await supabase.from('alumno_packs').select('*', { count: 'exact', head: true }).eq('producto_id', productoId)
                if ((count || 0) >= pack.cupo) {
                    return NextResponse.json({ error: "Cupo completo: esta clase ya no tiene lugares disponibles." }, { status: 400 })
                }
            }

            tituloFinal = pack.nombre
            precioFinal = pack.precio

            // 🚀 VALIDACIÓN DE CUPÓN 100% EN BACKEND
            if (cuponId) {
                // 1. Buscamos el cupón en la BD
                const { data: cuponDb, error: errCupon } = await supabase
                    .from('cupones') // ⚠️ Cambiá si tu tabla tiene otro nombre
                    .select('*')
                    .eq('id', cuponId)
                    .eq('activo', true) // Aseguramos que no esté apagado
                    .single()

                if (errCupon || !cuponDb) {
                    return NextResponse.json({ error: "El cupón es inválido, venció o no existe." }, { status: 400 })
                }

                // Cupón restringido a ciertos productos: debe aplicar al que se compra.
                const cuponProductos: string[] = cuponDb.producto_ids || []
                if (cuponProductos.length && !cuponProductos.includes(String(productoId))) {
                    return NextResponse.json({ error: "Este cupón no aplica a este producto." }, { status: 400 })
                }

                // 2. Verificamos que el usuario no lo haya usado ya
                // (Asumo que tenés una tabla 'cupones_usados', ajustalo a tu estructura)
                const { data: yaUsado } = await supabase
                    .from('cupones_usados')
                    .select('id')
                    .eq('cupon_id', cuponId)
                    .eq('user_id', userId)
                    .maybeSingle()

                if (yaUsado) {
                    return NextResponse.json({ error: "Ya utilizaste este cupón anteriormente." }, { status: 400 })
                }

                // 3. Calculamos la matemática (Adaptá "porcentaje" al nombre real de tu columna)
                const descuento = cuponDb.porcentaje || cuponDb.descuento || 0

                if (descuento > 0) {
                    // Si tu cupón es de porcentaje:
                    precioFinal = precioFinal - (precioFinal * (descuento / 100))

                    // Si tu cupón fuera un monto fijo (ej: $2000 off), sería:
                    // precioFinal = Math.max(0, precioFinal - descuento)
                }

                // Mercado Pago no permite crear links de pago por $0. 
                // Si el cupón cubre el 100%, hay que atajarlo acá.
                if (precioFinal <= 0) {
                    return NextResponse.json({ error: "Cupón del 100%. Esta compra debe procesarse sin Mercado Pago." }, { status: 400 })
                }
            }

            metadataCustom.tipo_pago = String(tipo_pago)
            metadataCustom.producto_id = String(productoId)
            metadataCustom.tipo_clase = String(pack.tipo_clase)
            metadataCustom.creditos = String(pack.creditos)
            if (cuponId) metadataCustom.cupon_id = String(cuponId) // Viaja a MP para usarlo a la vuelta
            if (pase_referencia) metadataCustom.pase_referencia = String(pase_referencia)
        }

        // ==========================================
        // 2. CREAMOS LA PREFERENCIA DE MERCADO PAGO
        // ==========================================
        const preference = new Preference(client)

        // 🚀 Definimos a dónde vuelve el usuario según lo que pagó
        let rutaDestino = "/perfil"
        // El cliente de una venta recién se creó la cuenta y no está logueado:
        // mandarlo a /perfil lo rebota al login. Lo mandamos derecho ahí.
        if (ventaRow) rutaDestino = "/login"
        else if (tipo_pago === 'cuota_liga') rutaDestino = "/la-liga"
        else if (tipo_pago === 'cuota_compania') rutaDestino = "/companias"
        // Compra de pack desde una pantalla puntual (ej: /propuestas) → vuelve ahí.
        else if (typeof destino === 'string' && /^\/[a-z0-9\-\/]*$/i.test(destino)) rutaDestino = destino

        const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

        // Una venta con carrito manda una línea por producto; el resto, una sola.
        const mpItems = (ventaRow && ventaItems.length)
            ? ventaItems.map((it: any) => ({
                id: String(venta_id),
                title: String(it.producto_nombre),
                quantity: Number(it.cantidad) || 1,
                unit_price: Number(it.precio_unitario),
                currency_id: 'ARS',
            }))
            : [{
                id: tipo_pago === 'cuota_liga' ? 'LIGA_CUOTA' : String(productoId),
                title: tituloFinal,
                quantity: 1,
                unit_price: Number(precioFinal),
                currency_id: 'ARS',
            }]

        const mpPayload: any = {
            body: {
                items: mpItems,
                metadata: metadataCustom,
                back_urls: {
                    success: `${baseUrl}/pago-exito?destino=${rutaDestino}&pago=exito`,
                    failure: `${baseUrl}${rutaDestino}?pago=error`,
                    pending: `${baseUrl}${rutaDestino}?pago=pendiente`
                },
                auto_return: 'approved'
            }
        }

        if (!baseUrl.includes('localhost')) {
            mpPayload.body.notification_url = `${baseUrl}/api/mercadopago/webhook`
        }

        console.log(`🟠 Enviando payload a MP: ${tituloFinal} a $${precioFinal}`)

        const result = await preference.create(mpPayload)

        console.log("✅ Preferencia creada con éxito:", result.id)
        return NextResponse.json({ url: result.init_point })

    } catch (error: any) {
        console.error("❌ Error grave en la API de Mercado Pago:", error?.message || error)
        if (error?.cause) console.error("🔍 Causa detallada MP:", error.cause)
        return NextResponse.json({ error: "Error interno al procesar el pago" }, { status: 500 })
    }
}