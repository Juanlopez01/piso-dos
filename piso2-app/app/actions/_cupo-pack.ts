// ============================================================================
// Cupo de ventas por producto (packs finitos).
//
// productos.cupo = tope de ventas (cantidad de alumno_packs que se pueden vender
// de ese producto). NULL = sin límite. Cuando las ventas llegan al cupo, el pack
// queda AGOTADO y no se puede vender ni online (Tienda) ni a mano (recepción).
//
// "vendidos" = cantidad de filas en alumno_packs con ese producto_id (igual que
// getCuposTiendaAction, para que el número coincida en todos lados).
//
// Best-effort / no lanza: devuelve el estado. Lo usan los caminos de venta para
// frenar antes de crear el pack.
// ============================================================================

type AdminClient = any

export async function estadoCupoPack(
    admin: AdminClient,
    productoId: string | null | undefined,
): Promise<{ limitado: boolean; cupo: number | null; vendidos: number; disponible: boolean }> {
    if (!productoId) return { limitado: false, cupo: null, vendidos: 0, disponible: true }
    try {
        const { data: prod } = await admin.from('productos').select('cupo').eq('id', productoId).maybeSingle()
        const cupo = prod?.cupo ?? null
        if (cupo == null) return { limitado: false, cupo: null, vendidos: 0, disponible: true }
        const { count } = await admin.from('alumno_packs').select('*', { count: 'exact', head: true }).eq('producto_id', productoId)
        const vendidos = count || 0
        return { limitado: true, cupo, vendidos, disponible: vendidos < cupo }
    } catch {
        // Ante un error de lectura no bloqueamos la venta (fail-open): mejor vender
        // de más una vez que frenar toda la caja por un problema de red.
        return { limitado: false, cupo: null, vendidos: 0, disponible: true }
    }
}

// Lanza si el pack está agotado. Usar en los caminos de venta (recepción/online)
// justo antes de crear el alumno_pack.
export async function assertCupoPackDisponible(admin: AdminClient, productoId: string | null | undefined): Promise<void> {
    const e = await estadoCupoPack(admin, productoId)
    if (e.limitado && !e.disponible) {
        throw new Error(`Este pack está agotado (se vendieron ${e.vendidos}/${e.cupo}). No se puede vender más.`)
    }
}
