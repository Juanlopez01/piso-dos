'use client'

import { createClient } from '@/utils/supabase/client'
import { useState, useMemo, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import useSWR, { useSWRConfig } from 'swr'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import {
    Search, Music, Calendar, Clock, MapPin, User, Ticket, Star, Loader2,
    CheckCircle2, AlertCircle, Image as ImageIcon, X, ArrowRight, ShieldCheck,
    Lock, MessageCircle, Share2, Check, Info, Tag, CreditCard, Smartphone, ShieldAlert
} from 'lucide-react'
import { toast, Toaster } from 'sonner'
import Link from 'next/link'
import Image from 'next/image'
import { inscribirAlumnoAction } from '@/app/actions/cartelera'
import { getCompaniasVitrinaAction } from '@/app/actions/companias'
import { getCuposTiendaAction } from '@/app/actions/tienda'
import { useCash } from '@/context/CashContext'

const parseFechaLocal = (dateStr: string) => new Date(dateStr)
const norm = (str: string) => str ? str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim() : ""

// ---------- TIPOS ----------
type ClaseInstancia = { id: string; inicio: string; fin: string; cupo_maximo: number; inscritos_count: number; ya_inscrito: boolean; estado: string; sala: { nombre: string; sede: { nombre: string } } }
type ClaseAgrupada = { key_grupo: string; nombre: string; tipo_clase: string; imagen_url?: string | null; ritmo_id?: string | null; compania_id?: string | null; liga_nivel?: number | null; profesor: { nombre_completo: string }; instancias: ClaseInstancia[]; es_combinable: boolean }
type Producto = { id: string; nombre: string; precio: number; precio_efectivo?: number | null; creditos: number; cupo?: number | null; tipo_clase: 'regular' | 'seminario' | 'especial' | 'exclusivo'; descripcion?: string; pase_referencia?: string }
type Cupon = { id: string; codigo: string; porcentaje: number; producto_ids?: string[] | null }

type PropuestasData = {
    perfil: { id: string, creditos_regulares: number, creditos_especiales: number, nivel_liga: number | null, companias: string[] } | null;
    clasesAgrupadas: ClaseAgrupada[];
    pasesExclusivos: Record<string, number>;
    productos: Producto[];
}

// Estructura de la pantalla: por categoría, packs arriba + clases abajo.
// Solo Regulares y Especiales integran packs (las no combinables van aparte).
const GRUPOS = [
    {
        grupo: 'Nuestras propuestas',
        cats: [
            { key: 'regular', titulo: 'Regulares', packTipos: ['regular'], claseExtra: [] as string[], soloCombinables: true },
            { key: 'especial', titulo: 'Especiales', packTipos: ['seminario', 'especial'], claseExtra: ['intensivo'], soloCombinables: true },
        ],
    },
    {
        grupo: 'Otras propuestas',
        cats: [
            { key: 'compania', titulo: 'Grupos y Compañías', packTipos: [] as string[], claseExtra: [] as string[], soloCombinables: false },
            { key: 'formacion', titulo: 'Formación', packTipos: [] as string[], claseExtra: [] as string[], soloCombinables: false },
        ],
    },
]

const obtenerReferenciaPase = (grupo: ClaseAgrupada, pases: Record<string, number>) => {
    const refs = Object.keys(pases)
    const coincidencia = refs.find(ref =>
        ref === grupo.key_grupo ||
        ref.toLowerCase().trim() === grupo.nombre.toLowerCase().trim() ||
        grupo.key_grupo.toLowerCase().includes(ref.toLowerCase().trim())
    )
    return coincidencia || grupo.key_grupo
}

const fetcherPropuestas = async (uid: string | null, supabase: any): Promise<PropuestasData> => {
    let profile = null
    let pasesExclusivos: Record<string, number> = {}

    if (uid) {
        await supabase.rpc('limpiar_creditos_vencidos')
        const { data: userProfile } = await supabase.from('profiles').select('*').eq('id', uid).single()
        if (userProfile) {
            let companiasDelAlumno: string[] = []
            const { data: companiasData } = await supabase.from('perfiles_companias').select('compania_id').eq('perfil_id', uid)
            if (companiasData) companiasDelAlumno = companiasData.map((c: any) => String(c.compania_id))
            profile = { ...userProfile, companias: companiasDelAlumno }
        }
        const { data: pases } = await supabase.from('pases_exclusivos').select('pase_referencia, cantidad').eq('usuario_id', uid)
        if (pases) pases.forEach((p: any) => { pasesExclusivos[p.pase_referencia] = p.cantidad })
    }

    const hoy = new Date().toISOString()
    const { data: clasesData } = await supabase
        .from('clases')
        .select(`
            id, nombre, inicio, fin, tipo_clase, cupo_maximo, estado, imagen_url, ritmo_id, es_combinable, compania_id, liga_nivel, es_la_liga,
            profesor:profiles!clases_profesor_id_fkey(nombre_completo, avatar_url, foto_url),
            sala:salas(nombre, sede:sedes(nombre)),
            inscripciones(user_id)
        `)
        .gte('inicio', hoy)
        .neq('estado', 'cancelada')
        .order('inicio', { ascending: true })

    const agrupador: Record<string, ClaseAgrupada> = {}
    if (clasesData) {
        clasesData.forEach((c: any) => {
            const profe = Array.isArray(c.profesor) ? c.profesor[0] : c.profesor
            const nombreProfe = profe?.nombre_completo || 'Staff'
            const profeFoto = profe?.avatar_url || profe?.foto_url || null
            const esLiga = !!c.es_la_liga
            const tipoEfectivo = esLiga ? 'Formacion' : c.tipo_clase
            const imagen = c.imagen_url || profeFoto || null
            const key = `${c.nombre}-${nombreProfe}-${tipoEfectivo}`
            const inscritos = c.inscripciones || []
            const instancia: ClaseInstancia = {
                id: c.id, inicio: c.inicio, fin: c.fin, cupo_maximo: c.cupo_maximo,
                inscritos_count: inscritos.length,
                ya_inscrito: uid ? inscritos.some((i: any) => i.user_id === uid) : false,
                estado: c.estado,
                sala: Array.isArray(c.sala) ? c.sala[0] : c.sala
            }
            if (!agrupador[key]) {
                agrupador[key] = {
                    key_grupo: key, nombre: c.nombre, tipo_clase: tipoEfectivo,
                    imagen_url: imagen, ritmo_id: c.ritmo_id, compania_id: c.compania_id, liga_nivel: c.liga_nivel,
                    profesor: { nombre_completo: nombreProfe }, instancias: [],
                    es_combinable: c.es_combinable ?? true
                }
            }
            agrupador[key].instancias.push(instancia)
        })
    }
    const arrAgrupado = Object.values(agrupador)

    try {
        const companias = await getCompaniasVitrinaAction()
        const idsConClases = new Set(arrAgrupado.filter(g => g.compania_id != null).map(g => String(g.compania_id)))
        for (const cia of companias) {
            if (idsConClases.has(String(cia.id))) continue
            arrAgrupado.push({
                key_grupo: `cia-${cia.id}`, nombre: cia.nombre, tipo_clase: 'compania',
                imagen_url: null, ritmo_id: null, compania_id: cia.id, liga_nivel: null,
                profesor: { nombre_completo: cia.coordinador_nombre || 'Staff' },
                instancias: [], es_combinable: false,
            })
        }
    } catch { /* noop */ }

    arrAgrupado.forEach(g => g.instancias.sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime()))
    arrAgrupado.sort((a, b) => {
        const ta = a.instancias[0] ? new Date(a.instancias[0].inicio).getTime() : Infinity
        const tb = b.instancias[0] ? new Date(b.instancias[0].inicio).getTime() : Infinity
        return ta - tb
    })

    // Packs visibles en tienda (créditos).
    const { data: productos } = await supabase
        .from('productos').select('*').eq('activo', true).eq('visible_tienda', true)
        .order('precio', { ascending: true })

    return { perfil: profile as any, clasesAgrupadas: arrAgrupado, pasesExclusivos, productos: (productos as Producto[]) || [] }
}

function PropuestasContent() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [supabase] = useState(() => createClient())
    const { mutate: globalMutate } = useSWRConfig()
    const { userId, isLoading: contextLoading, userRole } = useCash()

    const safeRole = String(userRole || '').toLowerCase().trim()
    const esStaff = ['admin', 'recepcion', 'vendedor', 'auxiliar'].includes(safeRole)

    const { data, isLoading, mutate } = useSWR<PropuestasData>(
        !contextLoading ? ['propuestas', userId] : null,
        ([_, uid]) => fetcherPropuestas(uid as string | null, supabase),
        { revalidateOnFocus: false, dedupingInterval: 3000 }
    )

    const clasesAgrupadas = data?.clasesAgrupadas || []
    const perfil = data?.perfil || null
    const pasesExclusivos = data?.pasesExclusivos || {}
    const productos = data?.productos || []
    const uid = perfil?.id || userId || null

    const [filtroTexto, setFiltroTexto] = useState('')
    const [procesandoId, setProcesandoId] = useState<string | null>(null)
    const [selectedGrupo, setSelectedGrupo] = useState<ClaseAgrupada | null>(null)

    // --- checkout (compra de packs) ---
    const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
    const [selectedPack, setSelectedPack] = useState<Producto | null>(null)
    const [cuponInput, setCuponInput] = useState('')
    const [cuponAplicado, setCuponAplicado] = useState<Cupon | null>(null)
    const [validandoCupon, setValidandoCupon] = useState(false)
    const [generandoPago, setGenerandoPago] = useState(false)
    const [cupos, setCupos] = useState<Record<string, { cupo: number; vendidos: number; agotado: boolean }>>({})
    useEffect(() => { getCuposTiendaAction().then(setCupos).catch(() => { }) }, [data])
    const agotadoDe = (p: Producto) => !!cupos[p.id]?.agotado

    // Volver del pago (MP redirige a /pago-exito?destino=/propuestas)
    useEffect(() => {
        const pagoStatus = searchParams.get('pago')
        if (pagoStatus) {
            if (pagoStatus === 'exito') { toast.success('¡Pago aprobado! Tus créditos se acreditan en breve.', { duration: 8000 }); mutate() }
            else if (pagoStatus === 'error') toast.error('El pago no se pudo procesar o fue cancelado.')
            else if (pagoStatus === 'pendiente') toast.info('Tu pago está pendiente de confirmación.')
            window.history.replaceState(null, '', window.location.pathname)
        }
    }, [searchParams, mutate])

    const getEstilos = (tipo: string) => {
        switch (norm(tipo)) {
            case 'regular': return { border: 'border-orange-500/50', bg: 'bg-orange-500 text-white', btn: 'bg-orange-500 hover:bg-orange-400 text-white', icon: 'text-orange-500' }
            case 'especial': return { border: 'border-purple-500/50', bg: 'bg-purple-500 text-white', btn: 'bg-white hover:bg-purple-200 text-black', icon: 'text-purple-400' }
            case 'intensivo': return { border: 'border-fuchsia-600/50', bg: 'bg-fuchsia-600 text-white', btn: 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white', icon: 'text-fuchsia-500' }
            case 'formacion': return { border: 'border-[#D4E655]/50', bg: 'bg-[#D4E655] text-black', btn: 'bg-[#D4E655] hover:bg-white text-black', icon: 'text-[#D4E655]' }
            case 'compania': return { border: 'border-blue-500/50', bg: 'bg-blue-500 text-white', btn: 'bg-blue-600 hover:bg-blue-400 text-white', icon: 'text-blue-400' }
            default: return { border: 'border-white/10', bg: 'bg-zinc-800 text-white', btn: 'bg-white text-black hover:bg-gray-200', icon: 'text-white' }
        }
    }

    const getEstadoPrivado = (grupo: ClaseAgrupada) => {
        const tipo = norm(grupo.tipo_clase)
        let esPrivada = false, apto = false, mensaje = ''
        if (tipo === 'formacion') {
            esPrivada = true
            if (perfil?.nivel_liga != null && grupo.liga_nivel != null) apto = Number(perfil.nivel_liga) === Number(grupo.liga_nivel)
            mensaje = 'Pedir Ingreso'
        } else if (tipo === 'compania') {
            esPrivada = true
            if (perfil?.companias && grupo.compania_id != null) apto = perfil.companias.includes(String(grupo.compania_id))
            mensaje = 'Pedir Ingreso'
        }
        return { esPrivada, apto, mensaje }
    }

    const compartirClase = async (grupo: ClaseAgrupada) => {
        const url = `${window.location.origin}/cartelera?c=${encodeURIComponent(grupo.nombre)}&p=${encodeURIComponent(grupo.profesor.nombre_completo)}`
        try { await navigator.clipboard.writeText(url); toast.success('Link de la clase copiado') }
        catch { window.prompt('Copiá el link:', url) }
    }

    const handleInscribirse = async (instancia: ClaseInstancia, grupo: ClaseAgrupada) => {
        if (!perfil) { toast.error("Debes iniciar sesión para anotarte."); return router.push('/login') }
        const refCorrecta = obtenerReferenciaPase(grupo, pasesExclusivos)
        if (!grupo.es_combinable) {
            if ((pasesExclusivos[refCorrecta] || 0) <= 0) return toast.error("Clase Exclusiva. Necesitás el pase de este grupo.")
        } else {
            const esEspecial = ['Especial', 'Seminario', 'Intensivo'].includes(grupo.tipo_clase)
            const columna = esEspecial ? 'creditos_especiales' : 'creditos_regulares'
            if ((perfil as any)[columna] <= 0) return toast.error("No tenés créditos suficientes.")
        }
        setProcesandoId(instancia.id)
        const response = await inscribirAlumnoAction(instancia.id, grupo.tipo_clase, refCorrecta)
        if (response.success) {
            toast.success(response.message); mutate(); globalMutate(['perfil', userId])
        } else {
            toast.error(response.error || 'Error al procesar reserva'); mutate()
        }
        setProcesandoId(null)
    }

    // ----- compra de packs -----
    const openCheckout = (producto: Producto) => {
        if (!uid) { toast.error("Debes iniciar sesión para comprar"); return }
        if (agotadoDe(producto)) { toast.error("Cupo completo."); return }
        setSelectedPack(producto); setCuponInput(''); setCuponAplicado(null); setIsCheckoutOpen(true)
    }

    const handleValidarCupon = async () => {
        if (!cuponInput.trim()) return toast.error('Ingresá un código')
        if (!uid) return toast.error('Debes iniciar sesión')
        setValidandoCupon(true)
        const codigo = cuponInput.trim().toUpperCase()
        try {
            const { data: cupon } = await supabase.from('cupones').select('*').eq('codigo', codigo).eq('activo', true).single()
            if (!cupon) { setValidandoCupon(false); return toast.error('El cupón no existe o expiró') }
            const { data: uso } = await supabase.from('cupones_usados').select('id').eq('cupon_id', cupon.id).eq('user_id', uid).maybeSingle()
            if (uso) { setValidandoCupon(false); return toast.error('Ya utilizaste este cupón') }
            const idsRestrict: string[] = cupon.producto_ids || []
            if (idsRestrict.length && selectedPack && !idsRestrict.includes(selectedPack.id)) { setValidandoCupon(false); return toast.error('Este cupón no aplica a este producto.') }
            setCuponAplicado(cupon); toast.success(`¡Cupón ${cupon.porcentaje}% aplicado!`)
        } catch { toast.error('Error al validar cupón') }
        setValidandoCupon(false)
    }

    const handlePagarConMP = async () => {
        if (!uid || !selectedPack) return
        setGenerandoPago(true)
        try {
            const res = await fetch('/api/mercadopago/preference', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    productoId: selectedPack.id, userId: uid,
                    cuponId: cuponAplicado ? cuponAplicado.id : null,
                    tipo_pago: selectedPack.tipo_clase === 'exclusivo' ? 'exclusivo' : 'pack',
                    pase_referencia: selectedPack.pase_referencia || null,
                    destino: '/propuestas',
                })
            })
            const responseData = await res.json()
            if (!res.ok || responseData.error) { toast.error("Error al generar el pago: " + responseData.error); setGenerandoPago(false); return }
            if (responseData.url) { setGenerandoPago(false); setIsCheckoutOpen(false); window.location.href = responseData.url }
        } catch (error: any) { toast.error(error.message); setGenerandoPago(false) }
    }

    const precioBase = selectedPack?.precio || 0
    const descuentoDinero = cuponAplicado ? (precioBase * (cuponAplicado.porcentaje / 100)) : 0
    const precioFinal = precioBase - descuentoDinero
    const getMensajeWhatsApp = () => {
        let msg = `Hola! Quiero pagar por transferencia el ${selectedPack?.nombre} de $${precioBase.toLocaleString()}`
        if (cuponAplicado) msg += `.\n\n*Aviso:* Apliqué el cupón ${cuponAplicado.codigo}, total $${precioFinal.toLocaleString()}`
        return encodeURIComponent(msg)
    }

    // ----- filtrado -----
    const gruposFiltrados = useMemo(() => clasesAgrupadas.filter(g =>
        g.nombre.toLowerCase().includes(filtroTexto.toLowerCase()) ||
        g.profesor.nombre_completo.toLowerCase().includes(filtroTexto.toLowerCase())
    ), [clasesAgrupadas, filtroTexto])

    // Estilos ESTÁTICOS por tipo de pack (Tailwind no soporta clases dinámicas).
    const packStyles = (t: string) => {
        if (t === 'exclusivo') return { border: 'border-orange-600/20 hover:border-orange-600/50', precio: 'text-orange-500', check: 'text-orange-500', btn: 'bg-orange-600 hover:bg-orange-500 text-white' }
        if (t === 'regular') return { border: 'border-orange-500/20 hover:border-orange-500/50', precio: 'text-orange-500', check: 'text-orange-500', btn: 'bg-orange-500 hover:bg-orange-400 text-white' }
        return { border: 'border-purple-500/20 hover:border-purple-500/50', precio: 'text-purple-400', check: 'text-purple-400', btn: 'bg-white hover:bg-purple-200 text-black' }
    }

    if (isLoading || contextLoading) return <div className="min-h-screen bg-[#050505] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655] w-12 h-12" /></div>

    const exclusivos = productos.filter(p => p.tipo_clase === 'exclusivo')

    // --- Render de una tarjeta de PACK (compra) ---
    const PackCard = (p: Producto) => {
        const s = packStyles(p.tipo_clase)
        return (
            <div key={p.id} className={`bg-[#09090b] border ${s.border} rounded-3xl p-5 flex flex-col transition-all shadow-xl`}>
                <h4 className="text-lg font-black text-white uppercase mb-1 leading-tight">{p.nombre}</h4>
                <div className={`text-3xl font-black ${s.precio} mb-1`}>${p.precio.toLocaleString()}</div>
                <div className="text-[10px] text-gray-500 font-bold mb-3 min-h-[14px]">{p.precio_efectivo != null && p.precio_efectivo > 0 ? <>o <span className="text-gray-300">${p.precio_efectivo.toLocaleString()}</span> efectivo (recep)</> : ''}</div>
                <div className="flex items-center gap-2 text-xs text-gray-300 font-medium mb-4 flex-1"><Check size={14} className={s.check} /> {p.tipo_clase === 'exclusivo' ? 'Pase directo' : `${p.creditos} crédito${p.creditos > 1 ? 's' : ''}`}</div>
                <button onClick={() => openCheckout(p)} disabled={agotadoDe(p)} className={`w-full ${s.btn} rounded-2xl py-3 font-black uppercase text-[11px] tracking-widest transition-all disabled:opacity-40 disabled:!bg-gray-700 disabled:!text-white`}>
                    {agotadoDe(p) ? 'Agotado' : 'Comprar'}
                </button>
            </div>
        )
    }

    // --- Render de una tarjeta de CLASE (reserva) ---
    const ClaseCard = (grupo: ClaseAgrupada) => {
        const esNoCombinable = !grupo.es_combinable
        const estilos = getEstilos(grupo.tipo_clase)
        const proximaClase = grupo.instancias[0]
        const estadoPrivado = getEstadoPrivado(grupo)
        return (
            <div key={grupo.key_grupo} onClick={() => setSelectedGrupo(grupo)} className={`group relative w-full aspect-[4/5] sm:h-[450px] bg-[#1a1a1c] rounded-3xl overflow-hidden shadow-xl border-2 flex flex-col justify-between transition-all cursor-pointer hover:border-white/30 ${estilos.border}`}>
                <div className="absolute inset-0 z-0">
                    {grupo.imagen_url
                        ? <Image src={grupo.imagen_url} alt={grupo.nombre} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover group-hover:scale-110 transition-transform duration-700 ease-out" />
                        : <div className="flex flex-col items-center justify-center w-full h-full gap-2 text-white/20 bg-[#1a1a1c]"><ImageIcon size={60} /><span className="text-[10px] font-black uppercase">Sin Flyer</span></div>}
                </div>
                <div className="absolute top-0 inset-x-0 h-32 bg-gradient-to-b from-black/80 to-transparent z-10 pointer-events-none"></div>
                <div className="relative z-20 p-4 flex justify-between items-start gap-2">
                    {esNoCombinable
                        ? <span className="text-[8px] font-black uppercase px-2 py-1 rounded-full backdrop-blur-md bg-white/90 text-black flex items-center gap-1 shadow-lg"><Lock size={10} /> No combinable</span>
                        : <div></div>}
                    <div className="flex items-center gap-2">
                        <button onClick={e => { e.stopPropagation(); compartirClase(grupo) }} title="Compartir clase" className="backdrop-blur-md bg-white/90 text-black rounded-full p-1.5 shadow-lg hover:bg-[#D4E655] transition-colors"><Share2 size={12} /></button>
                        <span className={`text-[8px] font-black uppercase px-2 py-1 rounded-full backdrop-blur-md shadow-lg ${estilos.bg}`}>{grupo.tipo_clase.toLowerCase().includes('compa') ? 'Grupo' : grupo.tipo_clase}</span>
                    </div>
                </div>
                <div className="relative z-20 mt-auto bg-black/60 backdrop-blur-md border-t border-white/10 p-5 flex flex-col gap-3">
                    <div>
                        <h3 className="text-xl font-black text-white uppercase leading-tight mb-1 drop-shadow-md">{grupo.nombre}</h3>
                        <p className="flex items-center gap-1.5 text-sm font-bold text-gray-200 drop-shadow-md"><User size={14} className={estilos.icon} /> {grupo.profesor.nombre_completo}</p>
                    </div>
                    <div className="flex flex-col gap-2 pt-3 border-t border-white/10">
                        {proximaClase ? (
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-xs text-gray-300 font-medium drop-shadow-sm">
                                    <MapPin size={12} className="text-white/50" />
                                    <span>{proximaClase.sala?.nombre} <span className="text-[9px] uppercase ml-1 opacity-50 border border-white/20 px-1 rounded">{proximaClase.sala?.sede?.nombre}</span></span>
                                </div>
                                <p className="flex items-center gap-1.5 text-[10px] font-black text-white uppercase tracking-widest bg-white/10 px-2 py-1.5 rounded-md border border-white/5 backdrop-blur-sm"><Clock size={12} className={estilos.icon} />{format(parseFechaLocal(proximaClase.inicio), "HH:mm")}</p>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2 text-xs text-gray-400 font-medium drop-shadow-sm"><Calendar size={12} className="text-white/50" /> Fechas a confirmar</div>
                        )}
                    </div>
                    <button onClick={() => setSelectedGrupo(grupo)} className={`w-full mt-2 py-3.5 rounded-xl flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest transition-all shadow-lg ${estadoPrivado.esPrivada && !estadoPrivado.apto && !esStaff ? 'bg-white/10 hover:bg-white/20 text-gray-300' : estilos.btn}`}>
                        {estadoPrivado.esPrivada && !estadoPrivado.apto && !esStaff ? 'Info / Ingreso' : 'Ver Fechas'} <ArrowRight size={16} />
                    </button>
                </div>
            </div>
        )
    }

    const clasesDeCat = (cat: { key: string; claseExtra: string[]; soloCombinables: boolean }) => gruposFiltrados.filter(g => {
        const t = norm(g.tipo_clase)
        const matchTipo = t === cat.key || cat.claseExtra.includes(t)
        if (!matchTipo) return false
        // Regulares/Especiales: solo clases combinables. Las no combinables van a "Pases".
        return cat.soloCombinables ? g.es_combinable : true
    })
    // Clases de los packs exclusivos (no combinables) de tipo regular/especial/intensivo.
    const clasesNoCombinables = gruposFiltrados.filter(g => !g.es_combinable && ['regular', 'especial', 'intensivo'].includes(norm(g.tipo_clase)))

    return (
        <div className="p-4 md:p-8 min-h-screen bg-[#050505] text-white pb-32 animate-in fade-in">
            <Toaster position="top-center" richColors theme="dark" />

            {/* HEADER + CRÉDITOS */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-8 border-b border-white/10 pb-6">
                <div>
                    <h1 className="text-3xl md:text-5xl font-black uppercase tracking-tighter text-white mb-1">Propuestas</h1>
                    <p className="text-gray-400 text-xs font-bold uppercase tracking-widest">Comprá tus créditos y reservá tus clases, todo en un lugar</p>
                </div>
                {!esStaff && (
                    <div className="flex gap-3 w-full md:w-auto">
                        <div className="flex-1 md:flex-none bg-orange-500/10 border border-orange-500/30 rounded-2xl p-3 flex items-center gap-3">
                            <div className="bg-orange-500 text-white p-2 rounded-xl"><Ticket size={20} /></div>
                            <div><p className="text-[10px] text-orange-400 font-black uppercase tracking-widest">Regulares</p><p className="text-xl font-black leading-none">{perfil?.creditos_regulares || 0}</p></div>
                        </div>
                        <div className="flex-1 md:flex-none bg-purple-500/10 border border-purple-500/30 rounded-2xl p-3 flex items-center gap-3">
                            <div className="bg-purple-500 text-white p-2 rounded-xl"><Star size={20} /></div>
                            <div><p className="text-[10px] text-purple-400 font-black uppercase tracking-widest">Especiales</p><p className="text-xl font-black leading-none">{perfil?.creditos_especiales || 0}</p></div>
                        </div>
                    </div>
                )}
            </div>

            {/* BUSCADOR */}
            <div className="relative mb-10 max-w-xl">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                <input type="text" placeholder="Buscar clase o profesor..." value={filtroTexto} onChange={e => setFiltroTexto(e.target.value)} className="w-full bg-[#111] border border-white/10 rounded-2xl py-4 pl-12 pr-4 text-white outline-none focus:border-[#D4E655]" />
            </div>

            {/* GRUPOS: por categoría, packs arriba + clases abajo */}
            {GRUPOS.map(sg => {
                const catsConAlgo = sg.cats.filter(cat => {
                    const packs = productos.filter(p => cat.packTipos.includes(p.tipo_clase))
                    const clases = clasesDeCat(cat)
                    return packs.length > 0 || clases.length > 0
                })
                if (!catsConAlgo.length) return null
                return (
                    <div key={sg.grupo} className="mb-6">
                        <h2 className="text-[11px] md:text-xs font-black uppercase tracking-[0.3em] text-[#D4E655] mb-8 border-b border-[#D4E655]/20 pb-3">{sg.grupo}</h2>
                        {catsConAlgo.map(cat => {
                            const packs = productos.filter(p => cat.packTipos.includes(p.tipo_clase))
                            const clases = clasesDeCat(cat)
                            return (
                                <div key={cat.key} className="mb-14">
                                    <div className="flex items-center gap-4 mb-6">
                                        <h3 className="text-xl md:text-2xl font-black uppercase tracking-widest text-white">{cat.titulo}</h3>
                                        <div className="flex-1 h-[2px] bg-white/10 rounded-full"></div>
                                    </div>

                                    {/* PACKS (comprar) */}
                                    {packs.length > 0 && (
                                        <div className="mb-8">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3 flex items-center gap-2"><Ticket size={13} /> Packs · comprá tus créditos</p>
                                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                                                {packs.map(PackCard)}
                                            </div>
                                        </div>
                                    )}

                                    {/* CLASES (reservar) */}
                                    {clases.length > 0 ? (
                                        <div>
                                            {packs.length > 0 && <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3 flex items-center gap-2"><Calendar size={13} /> Clases · reservá con tus créditos</p>}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                                                {clases.map(ClaseCard)}
                                            </div>
                                        </div>
                                    ) : packs.length > 0 ? (
                                        <p className="text-xs text-gray-600 italic">No hay clases programadas para esta categoría por ahora.</p>
                                    ) : null}
                                </div>
                            )
                        })}
                    </div>
                )
            })}

            {/* PASES NO COMBINABLES: packs exclusivos + sus clases debajo */}
            {(exclusivos.length > 0 || clasesNoCombinables.length > 0) && (
                <div className="mb-6">
                    <h2 className="text-[11px] md:text-xs font-black uppercase tracking-[0.3em] text-[#D4E655] mb-8 border-b border-[#D4E655]/20 pb-3">Pases no combinables</h2>
                    <div className="mb-14">
                        <div className="flex items-center gap-4 mb-6">
                            <div className="bg-orange-600 text-white p-2 rounded-lg"><ShieldAlert size={20} /></div>
                            <h3 className="text-xl md:text-2xl font-black uppercase tracking-widest text-white">Pases e Intensivos</h3>
                        </div>

                        {/* PACKS exclusivos (comprar) */}
                        {exclusivos.length > 0 && (
                            <div className="mb-8">
                                <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3 flex items-center gap-2"><Ticket size={13} /> Pases · comprá tu lugar</p>
                                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                                    {exclusivos.map(PackCard)}
                                </div>
                            </div>
                        )}

                        {/* CLASES de esos pases (reservar con el pase) */}
                        {clasesNoCombinables.length > 0 && (
                            <div>
                                {exclusivos.length > 0 && <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3 flex items-center gap-2"><Calendar size={13} /> Clases · reservá con tu pase</p>}
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                                    {clasesNoCombinables.map(ClaseCard)}
                                </div>
                            </div>
                        )}
                        <p className="text-[11px] text-gray-500 mt-3 italic">Estos pases son válidos solo para su clase vinculada y no combinan con otras.</p>
                    </div>
                </div>
            )}

            {/* ===== MODAL RESERVA (clase) ===== */}
            {selectedGrupo && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-in fade-in" onClick={() => setSelectedGrupo(null)}>
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]" onClick={e => e.stopPropagation()}>
                        <div className="p-6 border-b border-white/10 shrink-0 flex justify-between items-start bg-[#09090b]">
                            <div>
                                <h3 className="text-2xl font-black text-white uppercase leading-tight">{selectedGrupo.nombre}</h3>
                                <p className="text-sm font-bold text-gray-400 mt-1">Prof: {selectedGrupo.profesor.nombre_completo}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <button onClick={() => compartirClase(selectedGrupo)} title="Compartir" className="flex items-center gap-1.5 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-black bg-[#D4E655] rounded-full hover:bg-white transition-colors"><Share2 size={14} /> Compartir</button>
                                <button onClick={() => setSelectedGrupo(null)} className="p-2 text-gray-400 hover:text-white bg-white/5 rounded-full"><X size={20} /></button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 custom-scrollbar bg-[#050505]">
                            {selectedGrupo.instancias.length === 0 && (
                                <div className="py-12 flex flex-col items-center justify-center text-gray-500 text-center">
                                    <Calendar size={36} className="opacity-20 mb-3" />
                                    <p className="text-sm font-bold uppercase tracking-widest">Todavía no hay fechas cargadas</p>
                                </div>
                            )}
                            {selectedGrupo.instancias.map((inst) => {
                                const estaLleno = inst.cupo_maximo > 0 && inst.inscritos_count >= inst.cupo_maximo
                                const esExclusivaModal = !selectedGrupo.es_combinable
                                const estilos = getEstilos(selectedGrupo.tipo_clase)
                                const estadoPrivado = getEstadoPrivado(selectedGrupo)
                                const esAutoInscrito = estadoPrivado.esPrivada && estadoPrivado.apto
                                const refCorrecta = obtenerReferenciaPase(selectedGrupo, pasesExclusivos)
                                let tieneSaldo = false
                                if (esExclusivaModal) tieneSaldo = (pasesExclusivos[refCorrecta] || 0) > 0
                                else {
                                    const esEspecial = ['Especial', 'Seminario', 'Intensivo'].includes(selectedGrupo.tipo_clase)
                                    tieneSaldo = (perfil ? (esEspecial ? perfil.creditos_especiales : perfil.creditos_regulares) : 0) > 0
                                }
                                const inicioDate = parseFechaLocal(inst.inicio)
                                const finDate = parseFechaLocal(inst.fin)
                                return (
                                    <div key={inst.id} className={`bg-[#111] border rounded-2xl p-4 flex flex-col sm:flex-row gap-4 items-center justify-between hover:border-white/20 transition-all shadow-md ${esExclusivaModal ? 'border-gray-500/20' : 'border-white/5'}`}>
                                        <div className="flex-1 w-full">
                                            <div className="flex items-center gap-2 mb-1"><Calendar size={14} className={estilos.icon} /><span className="font-bold text-white capitalize text-sm">{format(inicioDate, "EEEE d 'de' MMMM", { locale: es })}</span></div>
                                            <div className="flex items-center gap-4 text-[10px] text-gray-400 font-medium pl-5 mt-1">
                                                <span><Clock size={12} className="inline mr-1" /> {format(inicioDate, "HH:mm")} a {format(finDate, "HH:mm")}</span>
                                                <span><MapPin size={12} className="inline mr-1" /> {inst.sala.nombre}</span>
                                            </div>
                                        </div>
                                        <div className="w-full sm:w-auto">
                                            {esStaff ? (
                                                <div className="w-full sm:w-32 py-2.5 bg-white/5 text-gray-400 border border-white/10 rounded-xl flex items-center justify-center text-[10px] font-black uppercase cursor-default">Modo Vista</div>
                                            ) : (esAutoInscrito || inst.ya_inscrito) ? (
                                                <div className="w-full sm:w-32 py-3 bg-green-500/10 text-green-500 border border-green-500/20 rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-black uppercase"><CheckCircle2 size={14} /> {esAutoInscrito ? 'Tu Grupo' : 'Anotado'}</div>
                                            ) : estadoPrivado.esPrivada && !estadoPrivado.apto ? (
                                                <a href={`https://wa.me/5491171190301?text=Hola,%20quiero%20solicitar%20${encodeURIComponent(estadoPrivado.mensaje.toLowerCase() + ' para ' + selectedGrupo.nombre)}`} target="_blank" className={`w-full sm:w-44 py-3 rounded-xl flex items-center justify-center gap-1.5 text-[9px] font-black uppercase transition-all shadow-sm ${estilos.btn}`}><MessageCircle size={14} /> {estadoPrivado.mensaje}</a>
                                            ) : estaLleno ? (
                                                <div className="w-full sm:w-32 py-3 bg-red-500/10 text-red-500 border border-red-500/20 rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-black uppercase"><AlertCircle size={14} /> Lleno</div>
                                            ) : !tieneSaldo ? (
                                                <button onClick={() => { setSelectedGrupo(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="w-full sm:w-44 py-3 rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-black uppercase bg-[#D4E655] text-black hover:bg-white transition-all shadow-sm"><Ticket size={14} /> {esExclusivaModal ? 'Comprar Pase ↑' : 'Comprar Créditos ↑'}</button>
                                            ) : (
                                                <button onClick={() => handleInscribirse(inst, selectedGrupo)} disabled={procesandoId === inst.id} className={`w-full sm:w-36 py-3 rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-black uppercase transition-all shadow-sm ${estilos.btn} disabled:opacity-50`}>{procesandoId === inst.id ? <Loader2 size={14} className="animate-spin" /> : (esExclusivaModal ? 'Reservar con Pase' : 'Reservar Lugar')}</button>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                            {!selectedGrupo.es_combinable && !esStaff && (
                                <div className="p-4 bg-white/5 border border-white/10 rounded-2xl flex items-center gap-3 mt-4">
                                    <ShieldCheck className="text-white/80" size={20} />
                                    <div><p className="text-[10px] text-gray-400 font-black uppercase">Tu saldo no combinable</p><p className="text-sm font-bold text-white">{pasesExclusivos[obtenerReferenciaPase(selectedGrupo, pasesExclusivos)] || 0} créditos para esta clase</p></div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ===== MODAL CHECKOUT (compra pack) ===== */}
            {isCheckoutOpen && selectedPack && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-md p-4 animate-in fade-in" onClick={() => !generandoPago && setIsCheckoutOpen(false)}>
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-3xl p-8 shadow-2xl" onClick={e => e.stopPropagation()}>
                        <div className="text-center mb-6">
                            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg ${selectedPack.tipo_clase === 'exclusivo' ? 'bg-orange-600 text-white' : selectedPack.tipo_clase === 'regular' ? 'bg-orange-500 text-white' : 'bg-purple-500 text-white'}`}>
                                {selectedPack.tipo_clase === 'exclusivo' ? <ShieldAlert size={32} /> : <Ticket size={32} />}
                            </div>
                            <h3 className="text-2xl font-black text-white uppercase tracking-tighter">Finalizar Compra</h3>
                            <p className="text-gray-400 text-sm font-bold uppercase tracking-widest mt-1">{selectedPack.nombre}</p>
                        </div>
                        <div className="mb-6 bg-[#111] p-1 rounded-xl border border-white/5 flex">
                            {cuponAplicado ? (
                                <div className="w-full flex items-center justify-between p-3 bg-green-500/10 border border-green-500/20 rounded-lg">
                                    <div className="flex items-center gap-2"><Tag size={16} className="text-green-500" /><span className="text-green-500 font-bold text-sm uppercase">{cuponAplicado.codigo}</span><span className="bg-green-500 text-black text-[9px] font-black px-2 py-0.5 rounded ml-1">-{cuponAplicado.porcentaje}%</span></div>
                                    <button onClick={() => { setCuponAplicado(null); setCuponInput('') }} className="text-gray-500 hover:text-white"><X size={16} /></button>
                                </div>
                            ) : (
                                <>
                                    <input type="text" placeholder="Código de Descuento" value={cuponInput} onChange={e => setCuponInput(e.target.value.toUpperCase())} className="flex-1 bg-transparent text-white text-sm px-4 outline-none font-mono uppercase" />
                                    <button onClick={handleValidarCupon} disabled={validandoCupon} className="bg-white/10 hover:bg-white text-gray-300 hover:text-black font-bold text-[10px] uppercase px-4 py-3 rounded-lg transition-colors flex items-center">{validandoCupon ? <Loader2 size={14} className="animate-spin" /> : 'Aplicar'}</button>
                                </>
                            )}
                        </div>
                        <div className="bg-white/5 border border-white/5 rounded-2xl p-4 mb-8">
                            {cuponAplicado && <div className="flex justify-between items-center mb-1 text-gray-500"><span className="text-[10px] font-bold uppercase">Precio Base</span><span className="text-sm line-through">${precioBase.toLocaleString()}</span></div>}
                            <div className="flex justify-between items-center"><span className="text-xs text-gray-300 font-bold uppercase">Total a Pagar</span><span className={`text-3xl font-black ${selectedPack.tipo_clase === 'exclusivo' ? 'text-orange-500' : selectedPack.tipo_clase === 'regular' ? 'text-orange-500' : 'text-purple-400'}`}>${precioFinal.toLocaleString()}</span></div>
                        </div>
                        <div className="flex flex-col gap-3">
                            <button onClick={handlePagarConMP} disabled={generandoPago} className="w-full bg-[#009EE3] text-white font-black uppercase py-4 rounded-2xl text-xs tracking-widest flex items-center justify-center gap-2 hover:bg-[#008CC9] transition-all">
                                {generandoPago ? <Loader2 className="animate-spin" size={18} /> : <><CreditCard size={18} /> Pagar con Mercado Pago</>}
                            </button>
                            <div className="relative flex items-center py-2"><div className="flex-grow border-t border-white/10"></div><span className="flex-shrink-0 mx-4 text-[9px] font-black uppercase text-gray-600 tracking-widest">O también</span><div className="flex-grow border-t border-white/10"></div></div>
                            <a href={`https://wa.me/5491171190301?text=${getMensajeWhatsApp()}`} target="_blank" className="w-full bg-[#111] border border-white/10 text-gray-300 font-bold uppercase py-3.5 rounded-xl text-[10px] tracking-widest flex items-center justify-center gap-2 hover:bg-white hover:text-black transition-all"><Smartphone size={14} /> Pagar por Transferencia</a>
                            <button onClick={() => setIsCheckoutOpen(false)} disabled={generandoPago} className="w-full text-gray-500 font-bold uppercase text-[10px] hover:text-white transition-colors mt-2">Cancelar</button>
                            <div className="mt-2 pt-4 border-t border-white/5 text-center"><p className="text-[9px] text-gray-500 uppercase tracking-widest leading-relaxed">Los créditos y pases <strong className="text-white">no son reembolsables ni transferibles</strong>.<br /><Link href="/terminos" target="_blank" className="text-gray-400 hover:text-white underline mt-1 inline-block">Ver Términos</Link></p></div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

export default function PropuestasPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-[#050505] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655] w-12 h-12" /></div>}>
            <PropuestasContent />
        </Suspense>
    )
}
