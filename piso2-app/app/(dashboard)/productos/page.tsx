'use client'

import { createClient } from '@/utils/supabase/client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { Plus, Tag, Edit2, Trash2, Power, Loader2, Layers, BookOpen, Star, Percent, Ticket, ShieldAlert, Store, Briefcase } from 'lucide-react'
import { eliminarProductoAction } from '@/app/actions/tienda' // Fijate que coincida con tu ruta
import { Toaster, toast } from 'sonner'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'

// 🚀 IMPORTAMOS LAS SERVER ACTIONS
import {
    guardarProductoAction, toggleProductoAction,
    guardarCuponAction, toggleCuponAction, eliminarCuponAction
} from '@/app/actions/tienda'

// --- TIPOS ---
type Producto = {
    id: string
    nombre: string
    precio: number
    precio_efectivo?: number | null
    creditos: number
    cupo?: number | null
    activo: boolean
    tipo_clase: 'regular' | 'seminario' | 'especial' | 'exclusivo'
    pase_referencia?: string
    // Config del módulo de Ventas Externas
    categoria?: string
    visible_tienda?: boolean
    visible_vendedor?: boolean
    permite_editar_precio?: boolean
    comision_tipo?: 'porcentaje' | 'monto_fijo'
    comision_pct?: number
    comision_monto?: number
    entrega_tipo?: 'creditos' | 'cuota_liga' | 'cuota_compania' | 'ninguna'
    compania_id?: string | null
    clase_id?: string | null
    vencimiento_fijo?: string | null
}

// Categorías sugeridas para el módulo de ventas (spec punto 8)
const CATEGORIAS_VENTA = [
    'Clases Regulares', 'La Liga', 'Compañía', 'Proyecto Staff', 'Workshops',
    'Alquiler Sala Stream', 'Alquiler Sala Negra', 'Alquiler Sala Blanca',
    'Producciones', 'Eventos', 'Otros'
]
const ENTREGAS = [
    { v: 'creditos', label: 'Acredita créditos' },
    { v: 'cuota_liga', label: 'Marca cuota La Liga' },
    { v: 'cuota_compania', label: 'Marca cuota Compañía' },
    { v: 'ninguna', label: 'Sin entrega (solo registra)' },
]

type Cupon = {
    id: string
    codigo: string
    porcentaje: number
    activo: boolean
    created_at: string
    producto_ids?: string[] | null
}

type ClaseExclusiva = {
    nombre: string
    profesor_nombre: string
    key_grupo: string
}

type CompaniaOpt = { id: string; nombre: string }

// Clase concreta de la agenda, para vincular una clase especial a su producto.
type ClaseVinculable = { id: string; label: string }

type TiendaConfigData = {
    productos: Producto[]
    cupones: Cupon[]
    clasesExclusivas: ClaseExclusiva[]
    clasesVinculables: ClaseVinculable[]
    companias: CompaniaOpt[]
}

// 🚀 FETCHER UNIFICADO DE SWR
const fetcherTiendaConfig = async (): Promise<TiendaConfigData> => {
    const supabase = createClient()

    const { data: dataProds } = await supabase
        .from('productos')
        .select('*')
        .order('tipo_clase', { ascending: true })
        .order('creditos', { ascending: true })

    const { data: dataCupones } = await supabase
        .from('cupones')
        .select('*')
        .order('created_at', { ascending: false })

    const { data: dataCompanias } = await supabase
        .from('companias')
        .select('id, nombre')
        .order('nombre', { ascending: true })

    // 🚀 BUSCAMOS CLASES EXCLUSIVAS EN LA AGENDA
    const hoy = new Date().toISOString()
    const { data: dataClases } = await supabase
        .from('clases')
        .select(`id, nombre, tipo_clase, profesor:profiles!clases_profesor_id_fkey(nombre_completo)`)
        .gte('inicio', hoy)
        .eq('es_combinable', false) // Solo las que tienen candado
        .neq('estado', 'cancelada')

    const mapExclusivas = new Map<string, ClaseExclusiva>()

    if (dataClases) {
        dataClases.forEach((c: any) => {
            const profeNombre = Array.isArray(c.profesor) ? c.profesor[0]?.nombre_completo : c.profesor?.nombre_completo || 'Staff'
            const key = `${c.nombre}-${profeNombre}-${c.tipo_clase}`

            // Guardamos 1 sola por grupo (para no repetir si dan 4 clases en el mes)
            if (!mapExclusivas.has(key)) {
                mapExclusivas.set(key, {
                    nombre: c.nombre,
                    profesor_nombre: profeNombre,
                    key_grupo: key
                })
            }
        })
    }

    // 🚀 CLASES VINCULABLES: próximas clases de la agenda para atar una clase
    //    especial a su producto (auto-inscribir al comprar el pack).
    const { data: dataVinc } = await supabase
        .from('clases')
        .select(`id, nombre, inicio, profesor:profiles!clases_profesor_id_fkey(nombre_completo)`)
        .gte('inicio', hoy)
        .neq('estado', 'cancelada')
        .order('inicio', { ascending: true })
        .limit(200)

    const clasesVinculables: ClaseVinculable[] = (dataVinc || []).map((c: any) => {
        const profe = Array.isArray(c.profesor) ? c.profesor[0]?.nombre_completo : c.profesor?.nombre_completo
        const fecha = c.inicio ? new Date(c.inicio).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) : ''
        return { id: c.id, label: `${fecha} · ${c.nombre}${profe ? ` (${profe})` : ''}` }
    })

    return {
        productos: (dataProds as Producto[]) || [],
        cupones: (dataCupones as Cupon[]) || [],
        clasesExclusivas: Array.from(mapExclusivas.values()),
        clasesVinculables,
        companias: (dataCompanias as CompaniaOpt[]) || []
    }
}

export default function TiendaConfigPage() {
    const router = useRouter()

    const { data, isLoading, mutate } = useSWR<TiendaConfigData>(
        'tienda-config',
        fetcherTiendaConfig,
        { revalidateOnFocus: false }
    )

    const productos = data?.productos || []
    const cupones = data?.cupones || []
    const clasesExclusivas = data?.clasesExclusivas || []
    const clasesVinculables = data?.clasesVinculables || []
    const companias = data?.companias || []

    // Agrupamos los productos para mostrarlos ordenados
    const exclusivos = productos.filter(p => p.tipo_clase === 'exclusivo')
    const regulares = productos.filter(p => p.tipo_clase === 'regular')
    const especiales = productos.filter(p => p.tipo_clase === 'seminario' || p.tipo_clase === 'especial')

    // UI States
    const [activeTab, setActiveTab] = useState<'packs' | 'cupones'>('packs')
    const [saving, setSaving] = useState(false)

    // Modal Producto State
    const [isProductModalOpen, setIsProductModalOpen] = useState(false)
    const [editingProdId, setEditingProdId] = useState<string | null>(null)
    const [formNombre, setFormNombre] = useState('')
    const [formPrecio, setFormPrecio] = useState('')
    const [formPrecioEfectivo, setFormPrecioEfectivo] = useState('')
    const [formCreditos, setFormCreditos] = useState('1')
    const [formCupo, setFormCupo] = useState('')
    const [formTipo, setFormTipo] = useState<'regular' | 'especial' | 'exclusivo'>('regular')
    const [formPaseReferencia, setFormPaseReferencia] = useState('')
    const [formClaseId, setFormClaseId] = useState('')
    const [formVencimientoFijo, setFormVencimientoFijo] = useState('') // fecha fija de temporada (opcional)
    // Config Ventas Externas
    const [formCategoria, setFormCategoria] = useState('Clases Regulares')
    const [formVisibleTienda, setFormVisibleTienda] = useState(true)
    const [formVisibleVendedor, setFormVisibleVendedor] = useState(false)
    const [formPermiteEditarPrecio, setFormPermiteEditarPrecio] = useState(false)
    const [formComisionTipo, setFormComisionTipo] = useState<'porcentaje' | 'monto_fijo'>('porcentaje')
    const [formComisionPct, setFormComisionPct] = useState('0')
    const [formComisionMonto, setFormComisionMonto] = useState('0')
    const [formEntregaTipo, setFormEntregaTipo] = useState<'creditos' | 'cuota_liga' | 'cuota_compania' | 'ninguna'>('creditos')
    const [formCompaniaId, setFormCompaniaId] = useState('')

    // Modal Cupon State
    const [isCuponModalOpen, setIsCuponModalOpen] = useState(false)
    const [formCuponCodigo, setFormCuponCodigo] = useState('')
    const [formCuponPorcentaje, setFormCuponPorcentaje] = useState('')
    const [formCuponProductos, setFormCuponProductos] = useState<string[]>([]) // vacío = todos

    // ==========================================
    // LÓGICA PRODUCTOS
    // ==========================================
    const handleOpenProductModal = (prod?: Producto) => {
        if (prod) {
            setEditingProdId(prod.id)
            setFormNombre(prod.nombre)
            setFormPrecio(prod.precio.toString())
            setFormPrecioEfectivo(prod.precio_efectivo != null ? prod.precio_efectivo.toString() : '')
            setFormCreditos(prod.creditos.toString())
            setFormCupo(prod.cupo != null ? String(prod.cupo) : '')
            setFormTipo(prod.tipo_clase === 'seminario' ? 'especial' : prod.tipo_clase || 'regular')
            setFormPaseReferencia(prod.pase_referencia || '')
            setFormClaseId(prod.clase_id || '')
            setFormVencimientoFijo(prod.vencimiento_fijo || '')
            setFormCategoria(prod.categoria || 'Clases Regulares')
            setFormVisibleTienda(prod.visible_tienda ?? true)
            setFormVisibleVendedor(prod.visible_vendedor ?? false)
            setFormPermiteEditarPrecio(prod.permite_editar_precio ?? false)
            setFormComisionTipo(prod.comision_tipo === 'monto_fijo' ? 'monto_fijo' : 'porcentaje')
            setFormComisionPct((prod.comision_pct ?? 0).toString())
            setFormComisionMonto((prod.comision_monto ?? 0).toString())
            setFormEntregaTipo(prod.entrega_tipo || 'creditos')
            setFormCompaniaId(prod.compania_id || '')
        } else {
            setEditingProdId(null)
            setFormNombre('')
            setFormPrecio('')
            setFormPrecioEfectivo('')
            setFormCreditos('1')
            setFormCupo('')
            setFormTipo('regular')
            setFormPaseReferencia('')
            setFormClaseId('')
            setFormVencimientoFijo('')
            setFormCategoria('Clases Regulares')
            setFormVisibleTienda(true)
            setFormVisibleVendedor(false)
            setFormPermiteEditarPrecio(false)
            setFormComisionTipo('porcentaje')
            setFormComisionPct('0')
            setFormComisionMonto('0')
            setFormEntregaTipo('creditos')
            setFormCompaniaId('')
        }
        setIsProductModalOpen(true)
    }

    const handleDeleteProduct = async (id: string) => {
        if (!confirm('¿Estás seguro de que querés eliminar este pack definitivamente? Esto no se puede deshacer.')) return;

        const toastId = toast.loading('Eliminando...');
        const response = await eliminarProductoAction(id);

        if (response.success) {
            toast.success(response.message, { id: toastId });
            mutate(); // Actualiza los datos en pantalla
        } else {
            toast.error(response.error || 'Error al eliminar', { id: toastId });
        }
    }

    const handleSaveProduct = async (e: React.FormEvent) => {
        e.preventDefault()

        if (formTipo === 'exclusivo' && !formPaseReferencia) {
            return toast.error("Por favor, seleccioná una clase vinculada para este pase exclusivo.")
        }

        if (formEntregaTipo === 'cuota_compania' && !formCompaniaId) {
            return toast.error("Elegí a qué compañía pertenece esta cuota.")
        }

        setSaving(true)

        const payload = {
            nombre: formNombre,
            precio: Number(formPrecio),
            // Precio efectivo: informativo (lo cobra recep). La web vende al de transferencia (precio).
            precio_efectivo: formPrecioEfectivo.trim() === '' ? null : Number(formPrecioEfectivo),
            creditos: Number(formCreditos),
            cupo: formCupo.trim() === '' ? null : Math.max(0, Number(formCupo) || 0),
            tipo_clase: formTipo === 'especial' ? 'seminario' : formTipo,
            pase_referencia: formTipo === 'exclusivo' ? formPaseReferencia : null,
            // Vínculo clase especial → clase de la agenda (auto-inscribir al comprar)
            clase_id: (formTipo === 'especial' || formTipo === 'regular') ? (formClaseId || null) : null,
            // Vencimiento fijo de temporada (ej: verano hasta 28/02). Vacío = vigencia normal.
            vencimiento_fijo: formVencimientoFijo.trim() === '' ? null : formVencimientoFijo,
            // Config Ventas Externas
            categoria: formCategoria,
            visible_tienda: formVisibleTienda,
            visible_vendedor: formVisibleVendedor,
            permite_editar_precio: formPermiteEditarPrecio,
            comision_tipo: formComisionTipo,
            comision_pct: formComisionTipo === 'porcentaje' ? Math.max(0, Math.min(100, Number(formComisionPct) || 0)) : 0,
            comision_monto: formComisionTipo === 'monto_fijo' ? Math.max(0, Number(formComisionMonto) || 0) : 0,
            entrega_tipo: formEntregaTipo,
            compania_id: formEntregaTipo === 'cuota_compania' ? (formCompaniaId || null) : null
        }

        const response = await guardarProductoAction(payload, editingProdId || undefined)

        if (response.success) {
            toast.success(editingProdId ? 'Producto actualizado' : 'Producto creado')
            setIsProductModalOpen(false)
            router.refresh()
            setTimeout(() => mutate(), 500)
        } else {
            toast.error(response.error || 'Error al guardar el producto')
        }

        setSaving(false)
    }

    const toggleProductStatus = async (id: string, currentStatus: boolean) => {
        const optimisticProds = productos.map(p => p.id === id ? { ...p, activo: !currentStatus } : p)
        mutate({ ...data!, productos: optimisticProds }, false)

        const response = await toggleProductoAction(id, currentStatus)

        if (response.success) {
            toast.success(currentStatus ? 'Desactivado' : 'Activado')
            router.refresh()
            setTimeout(() => mutate(), 500)
        } else {
            toast.error(response.error || 'Error al cambiar estado')
            mutate()
        }
    }

    // ==========================================
    // LÓGICA CUPONES
    // ==========================================
    const handleSaveCupon = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formCuponCodigo.trim() || !formCuponPorcentaje) return toast.error('Completá los campos')

        const codigoLimpio = formCuponCodigo.trim().toUpperCase()
        setSaving(true)

        const response = await guardarCuponAction(codigoLimpio, Number(formCuponPorcentaje), formCuponProductos)

        if (response.success) {
            toast.success('Cupón creado con éxito')
            setIsCuponModalOpen(false)
            setFormCuponCodigo('')
            setFormCuponPorcentaje('')
            setFormCuponProductos([])
            router.refresh()
            setTimeout(() => mutate(), 500)
        } else {
            toast.error(response.error || 'Error al guardar')
        }

        setSaving(false)
    }

    const toggleCuponStatus = async (id: string, currentStatus: boolean) => {
        const optimisticCupones = cupones.map(c => c.id === id ? { ...c, activo: !currentStatus } : c)
        mutate({ ...data!, cupones: optimisticCupones }, false)

        const response = await toggleCuponAction(id, currentStatus)

        if (response.success) {
            toast.success(currentStatus ? 'Cupón Apagado' : 'Cupón Activado')
            router.refresh()
            setTimeout(() => mutate(), 500)
        } else {
            toast.error(response.error || 'Error al cambiar estado')
            mutate()
        }
    }

    const deleteCupon = async (id: string) => {
        if (!confirm('¿Eliminar cupón definitivamente? Los alumnos que ya lo usaron no perderán su descuento, pero nadie más podrá usarlo.')) return

        const optimisticCupones = cupones.filter(c => c.id !== id)
        mutate({ ...data!, cupones: optimisticCupones }, false)

        const response = await eliminarCuponAction(id)

        if (response.success) {
            toast.success('Cupón eliminado')
            router.refresh()
            setTimeout(() => mutate(), 500)
        } else {
            toast.error(response.error || 'Error al eliminar')
            mutate()
        }
    }

    return (
        <div className="pb-24 px-4 pt-4 max-w-5xl mx-auto">
            <Toaster position="top-center" richColors theme="dark" />

            {/* HEADER */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-8 gap-4 border-b border-white/10 pb-6">
                <div>
                    <h2 className="text-3xl md:text-4xl font-black text-white uppercase tracking-tighter">Tienda Config</h2>
                    <p className="text-[#D4E655] font-bold text-xs tracking-widest uppercase mt-1">Gestión de Precios y Descuentos</p>
                </div>

                <div className="flex bg-[#111] p-1 rounded-xl border border-white/5 w-full md:w-auto">
                    <button onClick={() => setActiveTab('packs')} className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-xs font-black uppercase transition-all ${activeTab === 'packs' ? 'bg-white text-black shadow-lg' : 'text-gray-500 hover:text-white'}`}>
                        <Ticket size={16} /> Packs
                    </button>
                    <button onClick={() => setActiveTab('cupones')} className={`flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-xs font-black uppercase transition-all ${activeTab === 'cupones' ? 'bg-[#D4E655] text-black shadow-lg' : 'text-gray-500 hover:text-white'}`}>
                        <Percent size={16} /> Cupones
                    </button>
                </div>
            </div>

            {isLoading ? (
                <div className="flex justify-center p-20"><Loader2 className="animate-spin text-[#D4E655] w-10 h-10" /></div>
            ) : (
                <>
                    {/* ========================================================= */}
                    {/* VISTA: PACKS DE CRÉDITOS */}
                    {/* ========================================================= */}
                    {activeTab === 'packs' && (
                        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                            <div className="flex justify-end mb-6">
                                <button onClick={() => handleOpenProductModal()} className="bg-[#D4E655] text-black font-black uppercase tracking-widest text-xs px-6 py-3 rounded-xl shadow-[0_0_15px_rgba(204,255,0,0.3)] hover:scale-105 transition-transform flex items-center gap-2">
                                    <Plus size={16} /> Nuevo Pack
                                </button>
                            </div>

                            {/* SECCIÓN NO COMBINABLES */}
                            {exclusivos.length > 0 && (
                                <div className="mb-10">
                                    <h3 className="text-orange-600 font-black uppercase tracking-widest text-xs mb-4 flex items-center gap-2 border-b border-white/5 pb-2">
                                        <ShieldAlert size={14} /> No Combinables
                                    </h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {exclusivos.map((prod) => (
                                            <div key={prod.id} className={`border rounded-xl p-5 relative group transition-all ${prod.activo ? 'bg-[#111] border-orange-600/20 hover:border-orange-600/50' : 'bg-black border-white/5 opacity-50 grayscale'}`}>
                                                <div className="absolute top-0 left-0 px-3 py-1 rounded-br-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-1 bg-orange-600/20 text-orange-500 border-b border-r border-orange-600/30">
                                                    <ShieldAlert size={10} /> no combinable
                                                </div>
                                                <div className="absolute top-4 right-4 bg-white/10 px-2 py-1 rounded text-[10px] font-bold uppercase text-white flex items-center gap-1 mt-6">
                                                    <Layers size={10} className="text-orange-500" /> {prod.creditos} Créditos
                                                </div>
                                                <div className="mb-2 mt-8">
                                                    <h3 className="text-xl font-black text-white uppercase leading-none mb-2 pr-16">{prod.nombre}</h3>
                                                    <p className="text-2xl font-bold text-orange-500 flex items-baseline gap-0.5">
                                                        <span className="text-sm opacity-50">$</span>{prod.precio.toLocaleString('es-AR')}
                                                    </p>
                                                </div>
                                                {prod.pase_referencia && (
                                                    <div className="text-[9px] text-orange-500/70 italic uppercase tracking-wider mb-2 line-clamp-1 border-t border-white/5 pt-2">
                                                        Ref: {prod.pase_referencia.split('-').join(' / ')}
                                                    </div>
                                                )}
                                                <div className="flex items-center gap-2 mt-2 pt-4 border-t border-white/5">
                                                    <button onClick={() => handleOpenProductModal(prod)} className="flex-1 bg-white/5 hover:bg-white/10 py-2 rounded-lg text-xs font-bold uppercase text-white flex justify-center items-center gap-2">
                                                        <Edit2 size={14} /> Editar
                                                    </button>
                                                    <button onClick={() => toggleProductStatus(prod.id, prod.activo)} className={`p-2 rounded-lg transition-colors ${prod.activo ? 'text-gray-500 hover:text-orange-500 hover:bg-orange-500/10' : 'text-green-500 hover:bg-green-500/10'}`} title={prod.activo ? "Desactivar" : "Activar"}>
                                                        <Power size={18} />
                                                    </button>

                                                    {/* 🚀 ACÁ ESTÁ EL BOTÓN DE ELIMINAR */}
                                                    <button onClick={() => handleDeleteProduct(prod.id)} className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors" title="Eliminar Producto">
                                                        <Trash2 size={18} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* SECCIÓN REGULARES */}
                            {regulares.length > 0 && (
                                <div className="mb-10">
                                    <h3 className="text-orange-500 font-black uppercase tracking-widest text-xs mb-4 flex items-center gap-2 border-b border-white/5 pb-2">
                                        <Ticket size={14} /> Regulares
                                    </h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {regulares.map((prod) => (
                                            <div key={prod.id} className={`border rounded-xl p-5 relative group transition-all ${prod.activo ? 'bg-[#111] border-orange-500/20 hover:border-orange-500/50' : 'bg-black border-white/5 opacity-50 grayscale'}`}>
                                                <div className="absolute top-0 left-0 px-3 py-1 rounded-br-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-1 bg-orange-500/20 text-orange-400 border-b border-r border-orange-500/30">
                                                    <BookOpen size={10} /> regular
                                                </div>
                                                <div className="absolute top-4 right-4 bg-white/10 px-2 py-1 rounded text-[10px] font-bold uppercase text-white flex items-center gap-1 mt-6">
                                                    <Layers size={10} className="text-orange-500" /> {prod.creditos} Créditos
                                                </div>
                                                <div className="mb-4 mt-8">
                                                    <h3 className="text-xl font-black text-white uppercase leading-none mb-2 pr-16">{prod.nombre}</h3>
                                                    <p className="text-2xl font-bold text-orange-500 flex items-baseline gap-0.5">
                                                        <span className="text-sm opacity-50">$</span>{prod.precio.toLocaleString('es-AR')}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 mt-2 pt-4 border-t border-white/5">
                                                    <button onClick={() => handleOpenProductModal(prod)} className="flex-1 bg-white/5 hover:bg-white/10 py-2 rounded-lg text-xs font-bold uppercase text-white flex justify-center items-center gap-2">
                                                        <Edit2 size={14} /> Editar
                                                    </button>
                                                    <button onClick={() => toggleProductStatus(prod.id, prod.activo)} className={`p-2 rounded-lg transition-colors ${prod.activo ? 'text-gray-500 hover:text-orange-500 hover:bg-orange-500/10' : 'text-green-500 hover:bg-green-500/10'}`} title={prod.activo ? "Desactivar" : "Activar"}>
                                                        <Power size={18} />
                                                    </button>

                                                    {/* 🚀 ACÁ ESTÁ EL BOTÓN DE ELIMINAR */}
                                                    <button onClick={() => handleDeleteProduct(prod.id)} className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors" title="Eliminar Producto">
                                                        <Trash2 size={18} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* SECCIÓN ESPECIALES */}
                            {especiales.length > 0 && (
                                <div className="mb-10">
                                    <h3 className="text-purple-500 font-black uppercase tracking-widest text-xs mb-4 flex items-center gap-2 border-b border-white/5 pb-2">
                                        <Star size={14} /> Especiales
                                    </h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {especiales.map((prod) => (
                                            <div key={prod.id} className={`border rounded-xl p-5 relative group transition-all ${prod.activo ? 'bg-[#111] border-purple-500/20 hover:border-purple-500/50' : 'bg-black border-white/5 opacity-50 grayscale'}`}>
                                                <div className="absolute top-0 left-0 px-3 py-1 rounded-br-xl text-[9px] font-black uppercase tracking-widest flex items-center gap-1 bg-purple-500/20 text-purple-400 border-b border-r border-purple-500/30">
                                                    <Star size={10} /> especial
                                                </div>
                                                <div className="absolute top-4 right-4 bg-white/10 px-2 py-1 rounded text-[10px] font-bold uppercase text-white flex items-center gap-1 mt-6">
                                                    <Layers size={10} className="text-purple-500" /> {prod.creditos} Créditos
                                                </div>
                                                <div className="mb-4 mt-8">
                                                    <h3 className="text-xl font-black text-white uppercase leading-none mb-2 pr-16">{prod.nombre}</h3>
                                                    <p className="text-2xl font-bold text-purple-500 flex items-baseline gap-0.5">
                                                        <span className="text-sm opacity-50">$</span>{prod.precio.toLocaleString('es-AR')}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 mt-2 pt-4 border-t border-white/5">
                                                    <button onClick={() => handleOpenProductModal(prod)} className="flex-1 bg-white/5 hover:bg-white/10 py-2 rounded-lg text-xs font-bold uppercase text-white flex justify-center items-center gap-2">
                                                        <Edit2 size={14} /> Editar
                                                    </button>
                                                    <button onClick={() => toggleProductStatus(prod.id, prod.activo)} className={`p-2 rounded-lg transition-colors ${prod.activo ? 'text-gray-500 hover:text-orange-500 hover:bg-orange-500/10' : 'text-green-500 hover:bg-green-500/10'}`} title={prod.activo ? "Desactivar" : "Activar"}>
                                                        <Power size={18} />
                                                    </button>

                                                    {/* 🚀 ACÁ ESTÁ EL BOTÓN DE ELIMINAR */}
                                                    <button onClick={() => handleDeleteProduct(prod.id)} className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors" title="Eliminar Producto">
                                                        <Trash2 size={18} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {productos.length === 0 && (
                                <div className="text-center py-20 border border-dashed border-white/10 rounded-2xl text-gray-500">
                                    <Tag size={40} className="mx-auto mb-3 opacity-30" />
                                    <p className="font-bold uppercase text-sm">No hay packs creados.</p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* ========================================================= */}
                    {/* VISTA: CUPONES DE DESCUENTO */}
                    {/* ========================================================= */}
                    {activeTab === 'cupones' && (
                        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                            <div className="flex justify-end mb-4">
                                <button onClick={() => setIsCuponModalOpen(true)} className="bg-[#D4E655] text-black font-black uppercase tracking-widest text-xs px-6 py-3 rounded-xl shadow-[0_0_15px_rgba(212,230,85,0.3)] hover:scale-105 transition-transform flex items-center gap-2">
                                    <Plus size={16} /> Crear Cupón
                                </button>
                            </div>

                            <div className="bg-[#111] border border-white/10 rounded-3xl overflow-hidden shadow-2xl">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left min-w-[600px]">
                                        <thead className="bg-black/40 text-[9px] font-black uppercase text-gray-500">
                                            <tr>
                                                <th className="p-5">Código</th>
                                                <th className="p-5 text-center">Descuento</th>
                                                <th className="p-5">Aplica a</th>
                                                <th className="p-5">Creación</th>
                                                <th className="p-5 text-center">Estado</th>
                                                <th className="p-5 text-right">Acciones</th>
                                            </tr>
                                        </thead>
                                        <tbody className="text-sm divide-y divide-white/5">
                                            {cupones.map(cupon => (
                                                <tr key={cupon.id} className={`hover:bg-white/5 transition-colors ${!cupon.activo && 'opacity-50 grayscale'}`}>
                                                    <td className="p-5 font-mono font-bold text-white tracking-widest">
                                                        <span className="bg-white/10 px-3 py-1.5 rounded-lg border border-white/5">{cupon.codigo}</span>
                                                    </td>
                                                    <td className="p-5 text-center font-black text-[#D4E655] text-lg">-{cupon.porcentaje}%</td>
                                                    <td className="p-5 text-xs">
                                                        {(() => {
                                                            const ids = cupon.producto_ids || []
                                                            if (!ids.length) return <span className="text-gray-500">Todos</span>
                                                            const nombres = ids.map(id => productos.find(p => p.id === id)?.nombre).filter(Boolean) as string[]
                                                            return <span className="text-gray-300" title={nombres.join(', ')}>{nombres.length <= 2 ? nombres.join(', ') : `${nombres.slice(0, 2).join(', ')} +${nombres.length - 2}`}</span>
                                                        })()}
                                                    </td>
                                                    <td className="p-5 text-xs text-gray-400 font-medium">{format(new Date(cupon.created_at), "dd MMM yyyy", { locale: es })}</td>
                                                    <td className="p-5 text-center">
                                                        <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-full ${cupon.activo ? 'bg-green-500/20 text-green-500' : 'bg-red-500/20 text-red-500'}`}>
                                                            {cupon.activo ? 'Activo' : 'Apagado'}
                                                        </span>
                                                    </td>
                                                    <td className="p-5 text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            <button onClick={() => toggleCuponStatus(cupon.id, cupon.activo)} className="p-2 text-gray-500 hover:text-white bg-white/5 rounded-lg transition-colors" title={cupon.activo ? "Apagar cupón" : "Prender cupón"}><Power size={16} /></button>
                                                            <button onClick={() => deleteCupon(cupon.id)} className="p-2 text-gray-500 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors" title="Eliminar definitivamente"><Trash2 size={16} /></button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                            {cupones.length === 0 && (
                                                <tr><td colSpan={6} className="p-10 text-center text-gray-500 font-bold uppercase text-xs">No tenés códigos de descuento creados.</td></tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* MODAL PRODUCTO */}
            {isProductModalOpen && (
                <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in" onClick={() => setIsProductModalOpen(false)}>
                    <div className="bg-[#111] border border-white/10 w-full md:max-w-md md:rounded-3xl rounded-t-3xl p-8 shadow-2xl max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <h3 className="text-2xl font-black text-white uppercase mb-6 flex items-center gap-3">
                            {editingProdId ? <Edit2 className="text-[#D4E655]" size={24} /> : <Plus className="text-[#D4E655]" size={24} />}
                            {editingProdId ? 'Editar Pack' : 'Nuevo Pack'}
                        </h3>
                        <form onSubmit={handleSaveProduct} className="space-y-5">
                            <div className="space-y-2">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Tipo de Clase</label>
                                <div className="grid grid-cols-3 gap-2 bg-black border border-white/10 p-1.5 rounded-2xl">
                                    <button type="button" onClick={() => setFormTipo('regular')} className={`py-3 text-[10px] font-black uppercase rounded-xl transition-all flex flex-col items-center justify-center gap-1 ${formTipo === 'regular' ? 'bg-orange-500 text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}><BookOpen size={14} /> Regular</button>
                                    <button type="button" onClick={() => setFormTipo('especial')} className={`py-3 text-[10px] font-black uppercase rounded-xl transition-all flex flex-col items-center justify-center gap-1 ${formTipo === 'especial' ? 'bg-purple-500 text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}><Star size={14} /> Especial</button>
                                    <button type="button" onClick={() => setFormTipo('exclusivo')} className={`py-3 text-[10px] font-black uppercase rounded-xl transition-all flex flex-col items-center justify-center gap-1 ${formTipo === 'exclusivo' ? 'bg-cyan-500 text-black shadow-lg' : 'text-gray-500 hover:text-white'}`}><ShieldAlert size={14} /> Exclusivo</button>
                                </div>
                            </div>

                            {/* 🚀 DESPLEGABLE INTELIGENTE PARA EXCLUSIVOS */}
                            {formTipo === 'exclusivo' && (
                                <div className="space-y-2 mt-4 p-3 bg-cyan-500/10 border border-cyan-500/20 rounded-xl animate-in fade-in">
                                    <label className="text-[10px] uppercase font-bold text-cyan-400 tracking-widest pl-1 flex items-center gap-1">
                                        <ShieldAlert size={12} /> Clase Vinculada
                                    </label>
                                    <select
                                        required={formTipo === 'exclusivo'}
                                        value={formPaseReferencia}
                                        onChange={e => setFormPaseReferencia(e.target.value)}
                                        className="w-full bg-black border border-cyan-500/30 rounded-2xl p-4 text-white text-xs font-bold outline-none focus:border-cyan-500 transition-colors"
                                    >
                                        <option value="">Seleccioná la clase bloqueada...</option>
                                        {clasesExclusivas.map(c => (
                                            <option key={c.key_grupo} value={c.key_grupo}>{c.nombre} con {c.profesor_nombre}</option>
                                        ))}
                                    </select>
                                    {clasesExclusivas.length === 0 && <p className="text-[9px] text-gray-500 italic mt-1 pl-1">No hay clases con candado programadas en la agenda.</p>}
                                </div>
                            )}

                            {(formTipo === 'especial' || formTipo === 'regular') && (
                                <div className="space-y-2 mt-4 p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl animate-in fade-in">
                                    <label className="text-[10px] uppercase font-bold text-purple-300 tracking-widest pl-1 flex items-center gap-1">
                                        <Star size={12} /> Clase vinculada (auto-inscribir)
                                    </label>
                                    <select
                                        value={formClaseId}
                                        onChange={e => setFormClaseId(e.target.value)}
                                        className="w-full bg-black border border-purple-500/30 rounded-2xl p-4 text-white text-xs font-bold outline-none focus:border-purple-500 transition-colors"
                                    >
                                        <option value="">Sin vínculo (solo acredita créditos)</option>
                                        {clasesVinculables.map(c => (
                                            <option key={c.id} value={c.id}>{c.label}</option>
                                        ))}
                                    </select>
                                    <p className="text-[9px] text-gray-500 italic mt-1 pl-1">
                                        Si elegís una clase, al comprar el pack se inscribe automáticamente a esa clase (y a su serie del mes) siempre que los créditos coincidan con la cantidad de clases.
                                    </p>
                                </div>
                            )}

                            <div className="space-y-2 mt-4">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Nombre del Pack</label>
                                <input autoFocus required placeholder={formTipo === 'especial' ? "Ej: Workshop Ritmos" : formTipo === 'exclusivo' ? "Ej: Pase Masterclass Juan" : "Ej: Pack 8 Clases"} value={formNombre} onChange={e => setFormNombre(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-[#D4E655] transition-colors" />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Precio transferencia ($) <span className="text-[#D4E655]">· web</span></label>
                                    <input required type="number" placeholder="0" value={formPrecio} onChange={e => setFormPrecio(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-[#D4E655] transition-colors" />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">
                                        {formTipo === 'exclusivo' ? 'Cant. Pases' : 'Créditos'}
                                    </label>
                                    <input required type="number" placeholder="1" value={formCreditos} onChange={e => setFormCreditos(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-[#D4E655] transition-colors" />
                                </div>
                            </div>

                            <div className="space-y-2 mt-4">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Precio efectivo ($) <span className="text-gray-600">· informativo (opcional)</span></label>
                                <input type="number" placeholder="Dejar vacío si no aplica" value={formPrecioEfectivo} onChange={e => setFormPrecioEfectivo(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-[#D4E655] transition-colors" />
                                <p className="text-[9px] text-gray-600 pl-1 leading-relaxed">La web cobra siempre el de transferencia. El de efectivo se muestra solo como referencia (lo cobra recepción).</p>
                            </div>

                            {/* Cupo (opcional) — frena la venta por la Tienda al llegar al tope */}
                            <div className="space-y-2">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Cupo de ventas (opcional)</label>
                                <input type="number" min={0} placeholder="Sin límite" value={formCupo} onChange={e => setFormCupo(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-[#D4E655] transition-colors" />
                                <p className="text-[9px] text-gray-500 italic pl-1">Tope de ventas del pack (lo hace finito). Al llegar a ese número se agota y <b className="text-gray-400">no se puede vender más, ni por la Tienda ni a mano en recepción</b>. Vacío = sin límite.</p>
                            </div>

                            {/* Vencimiento fijo (temporada, ej: verano) */}
                            <div className="space-y-2">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Vence fijo (opcional)</label>
                                <input type="date" value={formVencimientoFijo} onChange={e => setFormVencimientoFijo(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-bold outline-none focus:border-[#D4E655] transition-colors" />
                                <p className="text-[9px] text-gray-500 italic pl-1">Para packs de temporada (ej: verano). Si ponés una fecha, todos los packs que se vendan de este producto vencen ese día, sin importar cuándo empiecen. Vacío = vigencia normal (30 días desde la 1ª clase, tope 60).</p>
                            </div>

                            {/* ── CONFIG VENTAS EXTERNAS ─────────────────────── */}
                            <div className="mt-2 p-4 bg-[#D4E655]/5 border border-[#D4E655]/20 rounded-2xl space-y-4">
                                <p className="text-[10px] uppercase font-black text-[#D4E655] tracking-widest flex items-center gap-1.5">
                                    <Briefcase size={12} /> Ventas Externas
                                </p>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Categoría</label>
                                        <select value={formCategoria} onChange={e => setFormCategoria(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-3 text-white text-xs font-bold outline-none focus:border-[#D4E655] transition-colors">
                                            {CATEGORIAS_VENTA.map(c => <option key={c} value={c}>{c}</option>)}
                                        </select>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Comisión</label>
                                        <div className="grid grid-cols-2 gap-1 bg-black border border-white/10 rounded-xl p-1">
                                            <button type="button" onClick={() => setFormComisionTipo('porcentaje')} className={`py-2 text-[10px] font-black uppercase rounded-lg transition-all ${formComisionTipo === 'porcentaje' ? 'bg-[#D4E655] text-black' : 'text-gray-500 hover:text-white'}`}>%</button>
                                            <button type="button" onClick={() => setFormComisionTipo('monto_fijo')} className={`py-2 text-[10px] font-black uppercase rounded-lg transition-all ${formComisionTipo === 'monto_fijo' ? 'bg-[#D4E655] text-black' : 'text-gray-500 hover:text-white'}`}>$ Fijo</button>
                                        </div>
                                    </div>
                                </div>

                                {formComisionTipo === 'porcentaje' ? (
                                    <div className="space-y-2">
                                        <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Porcentaje (%)</label>
                                        <input type="number" min="0" max="100" value={formComisionPct} onChange={e => setFormComisionPct(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-3 text-white text-xs font-bold outline-none focus:border-[#D4E655] transition-colors" placeholder="10" />
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Monto fijo por unidad ($)</label>
                                        <input type="number" min="0" value={formComisionMonto} onChange={e => setFormComisionMonto(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-3 text-white text-xs font-bold outline-none focus:border-[#D4E655] transition-colors" placeholder="150000" />
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Qué entrega al pagarse</label>
                                    <select value={formEntregaTipo} onChange={e => setFormEntregaTipo(e.target.value as any)} className="w-full bg-black border border-white/10 rounded-2xl p-3 text-white text-xs font-bold outline-none focus:border-[#D4E655] transition-colors">
                                        {ENTREGAS.map(e => <option key={e.v} value={e.v}>{e.label}</option>)}
                                    </select>
                                    {formEntregaTipo === 'creditos' && <p className="text-[9px] text-gray-500 italic pl-1">Acredita {formCreditos} crédito(s) × cantidad vendida.</p>}
                                    {formEntregaTipo === 'cuota_compania' && (
                                        <div className="pt-1">
                                            <select value={formCompaniaId} onChange={e => setFormCompaniaId(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-3 text-white text-xs font-bold outline-none focus:border-[#D4E655] transition-colors">
                                                <option value="">Elegí la compañía…</option>
                                                {companias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                                            </select>
                                            <p className="text-[9px] text-gray-500 italic mt-1 pl-1">Al pagarse, registra la cuota del alumno en esta compañía (mes actual).</p>
                                        </div>
                                    )}
                                </div>

                                <div className="flex flex-col gap-2 pt-1">
                                    <button type="button" onClick={() => setFormVisibleTienda(v => !v)} className="flex items-center justify-between bg-black border border-white/10 rounded-xl px-3 py-2.5 text-left hover:border-white/20 transition-colors">
                                        <span className="text-[10px] uppercase font-bold text-gray-400 flex items-center gap-1.5"><Store size={12} /> Visible en la Tienda (alumnos)</span>
                                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${formVisibleTienda ? 'bg-green-500/20 text-green-500' : 'bg-white/5 text-gray-500'}`}>{formVisibleTienda ? 'Sí' : 'No'}</span>
                                    </button>
                                    <button type="button" onClick={() => setFormVisibleVendedor(v => !v)} className="flex items-center justify-between bg-black border border-white/10 rounded-xl px-3 py-2.5 text-left hover:border-white/20 transition-colors">
                                        <span className="text-[10px] uppercase font-bold text-gray-400 flex items-center gap-1.5"><Briefcase size={12} /> Lo puede vender el vendedor</span>
                                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${formVisibleVendedor ? 'bg-[#D4E655]/20 text-[#D4E655]' : 'bg-white/5 text-gray-500'}`}>{formVisibleVendedor ? 'Sí' : 'No'}</span>
                                    </button>
                                    <button type="button" onClick={() => setFormPermiteEditarPrecio(v => !v)} className="flex items-center justify-between bg-black border border-white/10 rounded-xl px-3 py-2.5 text-left hover:border-white/20 transition-colors">
                                        <span className="text-[10px] uppercase font-bold text-gray-400 flex items-center gap-1.5"><Percent size={12} /> El vendedor puede editar el precio</span>
                                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${formPermiteEditarPrecio ? 'bg-green-500/20 text-green-500' : 'bg-white/5 text-gray-500'}`}>{formPermiteEditarPrecio ? 'Sí' : 'No'}</span>
                                    </button>
                                </div>
                            </div>

                            <div className="pt-6 flex gap-3">
                                <button type="button" onClick={() => setIsProductModalOpen(false)} className="flex-1 py-4 bg-white/5 hover:bg-white/10 rounded-2xl font-bold text-gray-400 text-xs uppercase transition-colors">Cancelar</button>
                                <button type="submit" disabled={saving} className={`flex-[2] text-black font-black uppercase tracking-widest rounded-2xl transition-all shadow-lg text-xs flex justify-center items-center ${formTipo === 'exclusivo' ? 'bg-cyan-500 hover:bg-white' : formTipo === 'regular' ? 'bg-orange-500 text-white hover:text-black hover:bg-white' : 'bg-purple-500 text-white hover:text-black hover:bg-white'}`}>
                                    {saving ? <Loader2 className="animate-spin mr-2" /> : 'Guardar Pack'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL CUPON */}
            {isCuponModalOpen && (
                <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in" onClick={() => setIsCuponModalOpen(false)}>
                    <div className="bg-[#111] border border-white/10 w-full md:max-w-md md:rounded-3xl rounded-t-3xl p-8 shadow-2xl max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <h3 className="text-2xl font-black text-white uppercase mb-6 flex items-center gap-3">
                            <Tag className="text-[#D4E655]" size={24} /> Crear Cupón
                        </h3>
                        <form onSubmit={handleSaveCupon} className="space-y-5">
                            <div className="space-y-2">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Código (Ej: VERANO20)</label>
                                <input autoFocus required type="text" placeholder="CÓDIGO" value={formCuponCodigo} onChange={e => setFormCuponCodigo(e.target.value.toUpperCase())} className="w-full bg-black border border-white/10 rounded-2xl p-4 text-white font-mono uppercase font-black tracking-widest outline-none focus:border-[#D4E655] transition-colors" />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Porcentaje de Descuento</label>
                                <div className="relative">
                                    <span className="absolute left-4 top-4 text-gray-500 font-black">%</span>
                                    <input required type="number" min="1" max="100" placeholder="20" value={formCuponPorcentaje} onChange={e => setFormCuponPorcentaje(e.target.value)} className="w-full bg-black border border-white/10 rounded-2xl p-4 pl-10 text-[#D4E655] font-black text-xl outline-none focus:border-[#D4E655] transition-colors" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[10px] uppercase font-bold text-gray-500 tracking-widest pl-1">Aplica a</label>
                                <div className="flex items-center justify-between px-1">
                                    <span className="text-[11px] text-gray-400">{formCuponProductos.length === 0 ? 'Todos los productos' : `${formCuponProductos.length} producto(s) seleccionado(s)`}</span>
                                    {formCuponProductos.length > 0 && <button type="button" onClick={() => setFormCuponProductos([])} className="text-[10px] font-bold uppercase text-gray-500 hover:text-white">Limpiar</button>}
                                </div>
                                <div className="max-h-44 overflow-y-auto bg-black border border-white/10 rounded-2xl p-2 space-y-1">
                                    {productos.length === 0 && <p className="text-[11px] text-gray-600 p-2">No hay productos cargados.</p>}
                                    {productos.map(p => {
                                        const sel = formCuponProductos.includes(p.id)
                                        return (
                                            <button type="button" key={p.id}
                                                onClick={() => setFormCuponProductos(prev => sel ? prev.filter(x => x !== p.id) : [...prev, p.id])}
                                                className={`w-full flex items-center gap-3 text-left px-3 py-2 rounded-xl transition-colors ${sel ? 'bg-[#D4E655]/15 border border-[#D4E655]/40' : 'border border-transparent hover:bg-white/5'}`}>
                                                <span className={`w-4 h-4 rounded flex items-center justify-center text-[10px] shrink-0 ${sel ? 'bg-[#D4E655] text-black' : 'border border-white/20'}`}>{sel ? '✓' : ''}</span>
                                                <span className="flex-1 min-w-0">
                                                    <span className="block text-xs text-white truncate">{p.nombre}</span>
                                                    <span className="block text-[10px] text-gray-500 capitalize">{p.tipo_clase}{p.categoria ? ` · ${p.categoria}` : ''}</span>
                                                </span>
                                            </button>
                                        )
                                    })}
                                </div>
                                <p className="text-[10px] text-gray-500 pl-1">Dejalo sin marcar para que el cupón sirva para cualquier producto.</p>
                            </div>
                            <p className="text-[10px] text-gray-500 text-center leading-relaxed px-4 pt-2">
                                El cupón podrá ser utilizado 1 sola vez por usuario en su próxima compra.
                            </p>
                            <div className="pt-4 flex gap-3">
                                <button type="button" onClick={() => setIsCuponModalOpen(false)} className="flex-1 py-4 bg-white/5 hover:bg-white/10 rounded-2xl font-bold text-gray-400 text-xs uppercase transition-colors">Cancelar</button>
                                <button type="submit" disabled={saving} className="flex-[2] bg-[#D4E655] text-black font-black uppercase tracking-widest rounded-2xl hover:bg-white transition-all shadow-[0_0_20px_rgba(212,230,85,0.3)] text-xs flex justify-center items-center">
                                    {saving ? <Loader2 className="animate-spin mr-2" /> : 'Generar Código'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    )
}