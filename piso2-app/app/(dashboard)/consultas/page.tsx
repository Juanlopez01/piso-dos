'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Send, Check, MessageCircle, Instagram, RefreshCw, Inbox, BarChart3, Users, Bot, Clock, X, Search, BookOpen, Plus, Trash2, Power, Sparkles, Zap, Image as ImageIcon, Target, Pencil, FlaskConical, PauseCircle, PlayCircle } from 'lucide-react'
import { toast, Toaster } from 'sonner'
import { createClient } from '@/utils/supabase/client'
import { optimizeImage } from '@/utils/optimizeImage'
import {
    getConsultasAction, responderConsultaAction,
    getAsistenteStatsAction, getContactosAction, getConversacionContactoAction,
    getConocimientoAction, guardarConocimientoAction, toggleConocimientoAction, eliminarConocimientoAction,
    probarAsistenteAction, pausarBotAction, reactivarBotAction,
    sugerirRespuestaAction, responderImagenAction,
    getBotGlobalAction, setBotGlobalAction,
} from '@/app/actions/consultas'
import FichaAlumno from './FichaAlumno'
import CrmPanel, { CrmFinalizarModal } from './CrmPanel'

// ¿el texto del mensaje es una imagen (URL)? → se muestra como <img> en el hilo.
const esImagenUrl = (t: string) => /^https?:\/\//.test(t || '') && (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(t) || t.includes('/storage/v1/object'))

// Estilo por canal (para separar visualmente IG / WhatsApp con el mismo formato).
type CanalId = 'instagram' | 'whatsapp'
const canalInfo = (c: string | null) => {
    if (c === 'whatsapp') return { label: 'WhatsApp', Icon: MessageCircle, color: 'text-emerald-400', bg: 'bg-emerald-500/15', chip: 'bg-emerald-500/15 text-emerald-400' }
    if (c === 'instagram') return { label: 'Instagram', Icon: Instagram, color: 'text-pink-400', bg: 'bg-pink-500/15', chip: 'bg-pink-500/15 text-pink-400' }
    return { label: c || '—', Icon: MessageCircle, color: 'text-gray-400', bg: 'bg-white/5', chip: 'bg-white/10 text-gray-400' }
}
const norm = (s: string) => (s || '').toLowerCase()

type Msg = { de: 'usuario' | 'recep' | 'bot'; texto: string; created_at: string }
type Consulta = {
    id: string; created_at: string; canal: string
    contacto_nombre: string | null; contacto_usuario: string | null; subscriber_id: string | null
    consulta: string | null; estado: string; mensajes: Msg[]; pausado?: boolean
}
type Stats = {
    dias: number
    totales: { contactos: number; mensajesUsuario: number; consultas: number; derivados: number; pendientes: number; resueltas: number; pctDerivado: number }
    porCanal: { canal: string; contactos: number; mensajes: number; derivados: number }[]
    porDia: { dia: string; mensajes: number; consultas: number }[]
    porHora: { h: number; n: number }[]
    temas: { tema: string; n: number }[]
}
type Contacto = { subscriber_id: string; canal: string; nombre: string | null; usuario: string | null; derivada: boolean; mensajes: number; ultimo: string; ultimoAt: string }

const hora = (iso: string) => new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
type Tab = 'resumen' | 'bandeja' | 'crm' | 'contactos' | 'conocimiento'
type Conocimiento = { id: string; tipo: 'info' | 'no_responder' | 'respuesta'; texto: string; activo: boolean; created_at: string }

export default function ConsultasPage() {
    const [tab, setTab] = useState<Tab>('bandeja')

    // Apagado global del bot (kill-switch). null = todavía cargando el estado.
    const [botActivo, setBotActivo] = useState<boolean | null>(null)
    const [togglingBot, setTogglingBot] = useState(false)
    useEffect(() => { void (async () => { const r = await getBotGlobalAction(); if (r.ok) setBotActivo(r.activo) })() }, [])
    const toggleBotGlobal = async () => {
        if (botActivo === null) return
        const prender = !botActivo
        if (!prender && !confirm('¿Apagar el asistente para TODOS los contactos? Los mensajes que lleguen se guardan en la bandeja para responder a mano.')) return
        setTogglingBot(true)
        const r = await setBotGlobalAction(prender)
        if (r.ok) { setBotActivo(prender); toast.success(prender ? 'Bot encendido' : 'Bot apagado para todos') }
        else toast.error((r as any).error || 'Error')
        setTogglingBot(false)
    }

    // Filtros compartidos (canal + búsqueda)
    const [canal, setCanal] = useState<'todos' | CanalId>('todos')
    const [busqueda, setBusqueda] = useState('')

    // Bandeja
    const [consultas, setConsultas] = useState<Consulta[]>([])
    const [loading, setLoading] = useState(true)
    const [soloPend, setSoloPend] = useState(true)
    const [abierta, setAbierta] = useState<string | null>(null)
    const [respuesta, setRespuesta] = useState('')
    const [enviando, setEnviando] = useState(false)
    const [finalizando, setFinalizando] = useState<Consulta | null>(null)   // cartelito de cierre → CRM

    // Resumen
    const [stats, setStats] = useState<Stats | null>(null)
    const [loadingStats, setLoadingStats] = useState(false)

    // Contactos
    const [contactos, setContactos] = useState<Contacto[]>([])
    const [loadingContactos, setLoadingContactos] = useState(false)
    const [contactoOpen, setContactoOpen] = useState<Contacto | null>(null)
    const [conv, setConv] = useState<Msg[]>([])
    const [loadingConv, setLoadingConv] = useState(false)

    // Base de conocimiento del bot
    const [conoc, setConoc] = useState<Conocimiento[]>([])
    const [loadingConoc, setLoadingConoc] = useState(false)
    const [nuevoTipo, setNuevoTipo] = useState<'info' | 'no_responder' | 'respuesta'>('info')
    const [nuevoTexto, setNuevoTexto] = useState('')
    const [guardandoConoc, setGuardandoConoc] = useState(false)
    const [editandoConoc, setEditandoConoc] = useState<string | null>(null) // id en edición
    // Probador del bot
    const [pruebaTexto, setPruebaTexto] = useState('')
    const [probando, setProbando] = useState(false)
    const [pruebaResp, setPruebaResp] = useState<{ respuesta: string; derivar: boolean } | null>(null)
    const [sugiriendo, setSugiriendo] = useState<string | null>(null) // id de consulta sugiriendo
    const [subiendoImg, setSubiendoImg] = useState(false)
    const [supabaseBrowser] = useState(() => createClient())
    const [histOpen, setHistOpen] = useState<string | null>(null) // consulta con historial completo abierto
    const [histMsgs, setHistMsgs] = useState<Msg[]>([])
    const [cargandoHist, setCargandoHist] = useState(false)

    const pendientesCount = consultas.filter(c => c.estado === 'pendiente').length

    // Conteo por canal + filtrado (canal + texto), compartido bandeja/contactos.
    const contarPorCanal = (arr: { canal: string }[]) => ({
        todos: arr.length,
        instagram: arr.filter(x => x.canal === 'instagram').length,
        whatsapp: arr.filter(x => x.canal === 'whatsapp').length,
    })
    const consultasFiltradas = consultas.filter(c => {
        if (canal !== 'todos' && c.canal !== canal) return false
        if (busqueda.trim()) {
            const q = norm(busqueda)
            return norm(c.contacto_nombre || '').includes(q) || norm(c.contacto_usuario || '').includes(q) || norm(c.consulta || '').includes(q)
        }
        return true
    })
    const contactosFiltrados = contactos.filter(c => {
        if (canal !== 'todos' && c.canal !== canal) return false
        if (busqueda.trim()) {
            const q = norm(busqueda)
            return norm(c.nombre || '').includes(q) || norm(c.usuario || '').includes(q) || norm(c.ultimo || '').includes(q)
        }
        return true
    })

    // --- Aviso en tiempo real (polling liviano) ---------------------------------
    // Detecta mensajes nuevos de contactos comparando el timestamp más reciente;
    // al llegar uno nuevo suena un beep + notificación del navegador. Así recep no
    // tiene que estar refrescando a mano.
    const ultimoUsuarioRef = useRef<string>('')
    const primeraCargaRef = useRef<boolean>(true)

    const beep = () => {
        try {
            const AC = (window.AudioContext || (window as any).webkitAudioContext)
            if (!AC) return
            const ctx = new AC()
            const o = ctx.createOscillator(); const g = ctx.createGain()
            o.connect(g); g.connect(ctx.destination)
            o.type = 'sine'; o.frequency.value = 880
            g.gain.setValueAtTime(0.0001, ctx.currentTime)
            g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02)
            g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35)
            o.start(); o.stop(ctx.currentTime + 0.36)
            setTimeout(() => { try { ctx.close() } catch { } }, 600)
        } catch { }
    }
    const notificar = (texto: string) => {
        try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                new Notification('Nueva consulta · Piso 2', { body: texto.slice(0, 120) })
            }
        } catch { }
    }
    const detectarNuevos = (arr: Consulta[]) => {
        let maxAt = ''
        let ultimoTexto = ''
        for (const c of arr) for (const m of c.mensajes) {
            if (m.de === 'usuario' && m.created_at > maxAt) { maxAt = m.created_at; ultimoTexto = m.texto }
        }
        if (primeraCargaRef.current) { ultimoUsuarioRef.current = maxAt; primeraCargaRef.current = false; return }
        if (maxAt && maxAt > ultimoUsuarioRef.current) {
            ultimoUsuarioRef.current = maxAt
            beep(); notificar(ultimoTexto || 'Tenés un mensaje nuevo de un contacto')
        }
    }

    const cargar = async (silencioso = false) => {
        if (!silencioso) setLoading(true)
        const r = await getConsultasAction(soloPend)
        if (r.ok) { setConsultas(r.consultas as Consulta[]); detectarNuevos(r.consultas as Consulta[]) }
        else if (!silencioso) toast.error(r.error || 'Error al cargar')
        if (!silencioso) setLoading(false)
    }
    useEffect(() => { primeraCargaRef.current = true; cargar() }, [soloPend])

    // Pide permiso de notificaciones una vez.
    useEffect(() => {
        try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission() } catch { }
    }, [])

    // Refresco automático cada 12s (sin spinner) para ver mensajes nuevos solos.
    useEffect(() => {
        const id = setInterval(() => { void cargar(true) }, 12000)
        return () => clearInterval(id)
    }, [soloPend])

    const cargarConoc = async () => {
        setLoadingConoc(true)
        const r = await getConocimientoAction()
        if (r.ok) setConoc(r.items as Conocimiento[]); else toast.error(r.error || 'Error')
        setLoadingConoc(false)
    }
    const agregarConoc = async () => {
        if (!nuevoTexto.trim()) return toast.error('Escribí el texto')
        setGuardandoConoc(true)
        const r = await guardarConocimientoAction({ id: editandoConoc || undefined, tipo: nuevoTipo, texto: nuevoTexto.trim() })
        if (r.ok) { toast.success(editandoConoc ? 'Cambios guardados' : 'Guardado'); setNuevoTexto(''); setEditandoConoc(null); cargarConoc() } else toast.error(r.error || 'Error')
        setGuardandoConoc(false)
    }
    const editarConoc = (c: Conocimiento) => {
        setEditandoConoc(c.id); setNuevoTipo(c.tipo); setNuevoTexto(c.texto)
        try { window.scrollTo({ top: 0, behavior: 'smooth' }) } catch { }
    }
    const cancelarEdicion = () => { setEditandoConoc(null); setNuevoTexto('') }
    const probar = async () => {
        if (!pruebaTexto.trim()) return toast.error('Escribí una pregunta de prueba')
        setProbando(true); setPruebaResp(null)
        const r = await probarAsistenteAction(pruebaTexto.trim())
        if (r.ok) setPruebaResp({ respuesta: r.respuesta, derivar: r.derivar }); else toast.error(r.error || 'Error')
        setProbando(false)
    }
    const toggleConoc = async (c: Conocimiento) => {
        const r = await toggleConocimientoAction(c.id, !c.activo)
        if (r.ok) cargarConoc(); else toast.error(r.error || 'Error')
    }
    const borrarConoc = async (c: Conocimiento) => {
        if (!confirm('¿Borrar esta entrada?')) return
        const r = await eliminarConocimientoAction(c.id)
        if (r.ok) cargarConoc(); else toast.error(r.error || 'Error')
    }

    useEffect(() => {
        if (tab === 'resumen' && !stats) { void cargarStats() }
        if (tab === 'contactos' && contactos.length === 0) { void cargarContactos() }
        if (tab === 'conocimiento' && conoc.length === 0) { void cargarConoc() }
    }, [tab])

    const cargarStats = async () => {
        setLoadingStats(true)
        const r = await getAsistenteStatsAction(30)
        if (r.ok) setStats(r as Stats)
        else toast.error(r.error || 'Error')
        setLoadingStats(false)
    }
    const cargarContactos = async () => {
        setLoadingContactos(true)
        const r = await getContactosAction(30)
        if (r.ok) setContactos(r.contactos as Contacto[])
        else toast.error(r.error || 'Error')
        setLoadingContactos(false)
    }
    const abrirContacto = async (c: Contacto) => {
        setContactoOpen(c); setConv([]); setLoadingConv(true)
        const r = await getConversacionContactoAction(c.subscriber_id)
        if (r.ok) setConv(r.mensajes as Msg[])
        setLoadingConv(false)
    }

    const responder = async (c: Consulta) => {
        const texto = respuesta.trim()
        if (!texto) return
        setEnviando(true)
        const r = await responderConsultaAction(c.id, texto)
        if (r.ok) {
            toast.success('Respuesta enviada')
            setRespuesta('')
            setConsultas(cs => cs.map(x => x.id === c.id ? { ...x, mensajes: [...x.mensajes, { de: 'recep', texto, created_at: new Date().toISOString() }] } : x))
        } else toast.error(r.error || 'No se pudo enviar')
        setEnviando(false)
    }
    // Pausar / reactivar el bot para un contacto (recep toma la charla, ej. va a
    // responder por Instagram directamente). Optimista + refresco.
    const [pausandoId, setPausandoId] = useState<string | null>(null)
    const togglePausa = async (c: Consulta) => {
        if (!c.subscriber_id) return toast.error('Este contacto no tiene ID para pausar.')
        setPausandoId(c.id)
        const nuevo = !c.pausado
        const r = nuevo ? await pausarBotAction(c.subscriber_id) : await reactivarBotAction(c.subscriber_id)
        if (r.ok) {
            toast.success(nuevo ? 'Bot pausado — respondés vos' : 'Bot reactivado')
            setConsultas(cs => cs.map(x => x.subscriber_id === c.subscriber_id ? { ...x, pausado: nuevo } : x))
        } else toast.error((r as any).error || 'Error')
        setPausandoId(null)
    }
    // Finalizar una consulta abre el "cartelito": resumen del chat + ficha del CRM.
    const resolver = (c: Consulta) => setFinalizando(c)
    // Cierre efectivo (lo llama el cartelito al guardar): saca la consulta de la bandeja.
    const alFinalizar = (consultaId: string) => {
        setConsultas(cs => soloPend ? cs.filter(x => x.id !== consultaId) : cs.map(x => x.id === consultaId ? { ...x, estado: 'resuelta' } : x))
        setFinalizando(null)
    }

    // Respuestas rápidas (plantillas activas) + borrador IA.
    const respuestasRapidas = conoc.filter(k => k.tipo === 'respuesta' && k.activo)
    useEffect(() => { void cargarConoc() }, [])   // precarga para tener las plantillas en la bandeja
    const sugerir = async (c: Consulta) => {
        setSugiriendo(c.id)
        const r = await sugerirRespuestaAction(c.id)
        if (r.ok && r.texto) setRespuesta(r.texto)
        else toast.error(r.error || 'No se pudo generar la sugerencia')
        setSugiriendo(null)
    }
    const verHistorialCompleto = async (c: Consulta) => {
        if (histOpen === c.id) { setHistOpen(null); return }
        if (!c.subscriber_id) { toast.error('Este contacto no tiene historial guardado.'); return }
        setCargandoHist(true); setHistOpen(c.id); setHistMsgs([])
        const r = await getConversacionContactoAction(c.subscriber_id)
        if (r.ok) setHistMsgs(r.mensajes as Msg[]); else { toast.error(r.error || 'No se pudo cargar el historial'); setHistOpen(null) }
        setCargandoHist(false)
    }
    const enviarImagen = async (c: Consulta, file: File) => {
        if (!file) return
        setSubiendoImg(true)
        try {
            const opt = await optimizeImage(file, { maxDim: 1600, quality: 0.85 })
            const path = `consultas/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
            const { error } = await supabaseBrowser.storage.from('talent').upload(path, opt)
            if (error) throw new Error(error.message)
            const url = supabaseBrowser.storage.from('talent').getPublicUrl(path).data.publicUrl
            const r = await responderImagenAction(c.id, url)
            if (!r.ok) throw new Error(r.error || 'No se pudo enviar')
            toast.success('Imagen enviada')
            setConsultas(cs => cs.map(x => x.id === c.id ? { ...x, mensajes: [...x.mensajes, { de: 'recep', texto: url, created_at: new Date().toISOString() }] } : x))
        } catch (e: any) { toast.error(e.message || 'Error al enviar la imagen') }
        setSubiendoImg(false)
    }

    const TabBtn = ({ id, icon: Icon, label, badge }: { id: Tab; icon: any; label: string; badge?: number }) => (
        <button onClick={() => setTab(id)} className={`px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide border transition-colors flex items-center gap-2 ${tab === id ? 'bg-[#D4E655] text-black border-[#D4E655]' : 'bg-[#111] text-gray-300 border-white/10 hover:text-white'}`}>
            <Icon size={15} /> {label}
            {badge ? <span className={`min-w-5 h-5 px-1 flex items-center justify-center rounded-full text-[10px] font-black ${tab === id ? 'bg-black text-[#D4E655]' : 'bg-[#D4E655] text-black'}`}>{badge}</span> : null}
        </button>
    )

    return (
        <div className="p-4 md:p-8 min-h-screen bg-[#050505] text-white pb-24">
            <Toaster position="top-center" richColors theme="dark" />

            <div className="mb-6 flex items-start justify-between gap-3 flex-wrap">
                <div>
                    <h1 className="text-3xl font-black uppercase tracking-tighter flex items-center gap-2">
                        <MessageCircle className="text-[#D4E655]" size={26} /> Consultas
                    </h1>
                    <p className="text-[#D4E655] font-bold text-xs uppercase tracking-widest mt-1">Asistente virtual · CRM</p>
                </div>
                {/* Kill-switch global del bot */}
                <button
                    onClick={toggleBotGlobal}
                    disabled={botActivo === null || togglingBot}
                    title={botActivo ? 'El bot está respondiendo. Tocá para apagarlo para todos.' : 'El bot está apagado. Tocá para encenderlo.'}
                    className={`shrink-0 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide border flex items-center gap-2 transition-colors disabled:opacity-50 ${botActivo === false ? 'bg-red-500/15 text-red-300 border-red-500/40 hover:bg-red-500/25' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'}`}>
                    {togglingBot ? <Loader2 size={15} className="animate-spin" /> : <Power size={15} />}
                    {botActivo === null ? 'Bot…' : botActivo ? 'Bot encendido' : 'Bot apagado'}
                </button>
            </div>

            {botActivo === false && (
                <div className="mb-5 rounded-2xl border border-red-500/30 bg-red-500/[0.06] px-4 py-3 text-sm text-red-200 flex items-center gap-2">
                    <PauseCircle size={16} className="shrink-0" />
                    El asistente está <b>apagado para todos</b>. Los mensajes que lleguen caen en esta bandeja para responder a mano. Encendelo con el botón de arriba cuando quieras.
                </div>
            )}

            <div className="flex flex-wrap gap-2 mb-6">
                <TabBtn id="resumen" icon={BarChart3} label="Resumen" />
                <TabBtn id="bandeja" icon={Inbox} label="Bandeja" badge={pendientesCount} />
                <TabBtn id="crm" icon={Target} label="CRM / Embudo" />
                <TabBtn id="contactos" icon={Users} label="Contactos" />
                <TabBtn id="conocimiento" icon={BookOpen} label="Info del bot" />
            </div>

            {/* ================= RESUMEN ================= */}
            {tab === 'resumen' && (
                <div className="max-w-3xl mx-auto">
                    {loadingStats || !stats ? (
                        <div className="min-h-[40vh] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655]" /></div>
                    ) : (
                        <div className="space-y-5">
                            <div className="flex items-center justify-between">
                                <p className="text-xs text-gray-500 uppercase tracking-widest font-bold">Últimos {stats.dias} días</p>
                                <button onClick={cargarStats} className="text-gray-400 hover:text-white"><RefreshCw size={15} /></button>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <Card label="Contactos" value={stats.totales.contactos} />
                                <Card label="Mensajes" value={stats.totales.mensajesUsuario} />
                                <Card label="Bot resolvió solo" value={stats.totales.contactos ? `${100 - stats.totales.pctDerivado}%` : '—'} accent />
                                <Card label="Derivados" value={stats.totales.derivados} sub={`${stats.totales.pctDerivado}% de contactos`} />
                            </div>

                            {/* Desglose por canal */}
                            <Panel title="Por canal" icon={Users}>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
                                    {stats.porCanal.map(pc => {
                                        const ci = canalInfo(pc.canal)
                                        return (
                                            <div key={pc.canal} className="rounded-xl bg-[#0e0e10] border border-white/10 p-3">
                                                <div className="flex items-center gap-2 mb-2">
                                                    <span className={`w-7 h-7 rounded-full flex items-center justify-center ${ci.bg} ${ci.color}`}><ci.Icon size={14} /></span>
                                                    <span className="font-bold text-sm">{ci.label}</span>
                                                </div>
                                                <div className="grid grid-cols-3 gap-2 text-center">
                                                    <div><p className="text-lg font-black text-white">{pc.contactos}</p><p className="text-[9px] text-gray-500 uppercase tracking-widest">Contactos</p></div>
                                                    <div><p className="text-lg font-black text-white">{pc.mensajes}</p><p className="text-[9px] text-gray-500 uppercase tracking-widest">Mensajes</p></div>
                                                    <div><p className="text-lg font-black text-orange-400">{pc.derivados}</p><p className="text-[9px] text-gray-500 uppercase tracking-widest">Derivados</p></div>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </Panel>

                            {/* Actividad por día */}
                            <Panel title="Actividad por día" icon={BarChart3}>
                                <div className="flex items-end gap-1.5 h-32 mt-2">
                                    {stats.porDia.map(d => {
                                        const max = Math.max(1, ...stats.porDia.map(x => x.mensajes))
                                        return (
                                            <div key={d.dia} className="flex-1 flex flex-col items-center justify-end gap-1 group">
                                                <span className="text-[9px] text-gray-500 opacity-0 group-hover:opacity-100">{d.mensajes}</span>
                                                <div className="w-full rounded-t bg-[#D4E655]/80 hover:bg-[#D4E655] transition-colors" style={{ height: `${Math.round((d.mensajes / max) * 100)}%`, minHeight: d.mensajes ? 3 : 0 }} />
                                                {d.consultas > 0 && <div className="w-full rounded-b bg-orange-500/70" style={{ height: 3 }} title={`${d.consultas} derivadas`} />}
                                                <span className="text-[8px] text-gray-600 rotate-0">{d.dia}</span>
                                            </div>
                                        )
                                    })}
                                </div>
                                <p className="text-[10px] text-gray-600 mt-2"><span className="text-[#D4E655]">▮</span> mensajes · <span className="text-orange-500">▮</span> derivadas</p>
                            </Panel>

                            {/* Temas */}
                            <Panel title="Temas más consultados" icon={MessageCircle}>
                                <div className="space-y-2 mt-1">
                                    {stats.temas.map(t => {
                                        const max = Math.max(1, ...stats.temas.map(x => x.n))
                                        return (
                                            <div key={t.tema} className="flex items-center gap-3">
                                                <span className="text-xs text-gray-300 w-24 shrink-0">{t.tema}</span>
                                                <div className="flex-1 bg-white/5 rounded-full h-4 overflow-hidden">
                                                    <div className="h-full bg-[#D4E655]/80 rounded-full" style={{ width: `${Math.round((t.n / max) * 100)}%` }} />
                                                </div>
                                                <span className="text-xs text-gray-400 w-8 text-right">{t.n}</span>
                                            </div>
                                        )
                                    })}
                                    {stats.temas.length === 0 && <p className="text-xs text-gray-500">Sin datos todavía.</p>}
                                </div>
                            </Panel>

                            {/* Horarios */}
                            <Panel title="Horarios con más mensajes" icon={Clock}>
                                <div className="flex items-end gap-[3px] h-20 mt-2">
                                    {stats.porHora.map(h => {
                                        const max = Math.max(1, ...stats.porHora.map(x => x.n))
                                        return (
                                            <div key={h.h} className="flex-1 flex flex-col items-center justify-end gap-1 group">
                                                <div className="w-full rounded-t bg-blue-500/60 group-hover:bg-blue-400 transition-colors" style={{ height: `${Math.round((h.n / max) * 100)}%`, minHeight: h.n ? 2 : 0 }} title={`${h.h}hs: ${h.n}`} />
                                                {h.h % 6 === 0 && <span className="text-[7px] text-gray-600">{h.h}</span>}
                                            </div>
                                        )
                                    })}
                                </div>
                            </Panel>
                        </div>
                    )}
                </div>
            )}

            {/* ================= BANDEJA ================= */}
            {tab === 'bandeja' && (
                <>
                    <div className="max-w-2xl mx-auto mb-4 space-y-3">
                        <div className="flex items-center gap-2">
                            <Buscador value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre, usuario o texto…" />
                            <button onClick={() => setSoloPend(v => !v)} className={`shrink-0 px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide border transition-colors ${soloPend ? 'bg-[#D4E655] text-black border-[#D4E655]' : 'bg-[#111] text-gray-300 border-white/10'}`}>
                                {soloPend ? 'Pendientes' : 'Todas'}
                            </button>
                            <button onClick={() => cargar()} className="shrink-0 px-3 py-2.5 rounded-xl bg-[#111] border border-white/10 text-gray-300 hover:text-white"><RefreshCw size={16} /></button>
                        </div>
                        <CanalFiltro value={canal} onChange={setCanal} counts={contarPorCanal(consultas)} />
                    </div>

                    {loading ? (
                        <div className="min-h-[40vh] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655]" /></div>
                    ) : consultasFiltradas.length === 0 ? (
                        <div className="min-h-[40vh] flex flex-col items-center justify-center text-center text-gray-500 gap-2">
                            <Inbox size={34} className="opacity-40" />
                            <p className="text-sm font-medium">{busqueda || canal !== 'todos' ? 'Nada coincide con el filtro.' : soloPend ? 'No hay consultas pendientes. 🎉' : 'Todavía no hay consultas.'}</p>
                        </div>
                    ) : (
                        <div className="max-w-2xl mx-auto space-y-3">
                            {consultasFiltradas.map(c => {
                                const isOpen = abierta === c.id
                                const nombre = c.contacto_nombre || c.contacto_usuario || 'Contacto'
                                const ci = canalInfo(c.canal)
                                const verHist = histOpen === c.id
                                const msgs = verHist ? histMsgs : c.mensajes
                                return (
                                    <div key={c.id} className={`bg-[#09090b] border rounded-2xl overflow-hidden transition-colors ${isOpen ? 'border-[#D4E655]/40' : 'border-white/10'}`}>
                                        <button onClick={() => { setAbierta(isOpen ? null : c.id); setRespuesta('') }} className="w-full text-left p-4 flex items-start gap-3">
                                            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${ci.bg} ${ci.color}`}>
                                                <ci.Icon size={17} />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className="font-bold text-sm truncate">{nombre}</p>
                                                    <span className={`text-[8px] px-1.5 py-0.5 rounded-full uppercase font-bold ${ci.chip}`}>{ci.label}</span>
                                                    {c.estado === 'resuelta' && <span className="text-[9px] bg-green-500/15 text-green-400 px-2 py-0.5 rounded-full uppercase font-bold">Resuelta</span>}
                                                    {c.pausado && <span className="text-[9px] bg-amber-500/15 text-amber-400 px-2 py-0.5 rounded-full uppercase font-bold flex items-center gap-0.5"><PauseCircle size={9} /> Bot en pausa</span>}
                                                </div>
                                                {c.contacto_usuario && <p className="text-[11px] text-gray-500 truncate">{c.canal === 'whatsapp' ? c.contacto_usuario : '@' + c.contacto_usuario.replace(/^@/, '')}</p>}
                                                <p className="text-gray-400 text-sm mt-0.5 line-clamp-2">{c.consulta}</p>
                                                <p className="text-[10px] text-gray-600 mt-1 uppercase tracking-wide">{hora(c.created_at)}</p>
                                            </div>
                                        </button>

                                        {isOpen && (
                                            <div className="px-4 pb-4 border-t border-white/5">
                                                <div className="pt-3">
                                                    <FichaAlumno subscriberId={c.subscriber_id} canal={c.canal} contactoNombre={c.contacto_nombre} />
                                                </div>
                                                <div className="flex items-center justify-between py-2">
                                                    <button onClick={() => verHistorialCompleto(c)} className="text-[10px] font-bold uppercase tracking-wide text-gray-400 hover:text-[#D4E655] flex items-center gap-1.5">
                                                        <Clock size={12} /> {verHist ? 'Ver solo esta consulta' : 'Ver charla completa'}
                                                        {cargandoHist && verHist && <Loader2 size={11} className="animate-spin" />}
                                                    </button>
                                                    {verHist && <span className="text-[9px] text-gray-600 uppercase">{histMsgs.length} mensajes</span>}
                                                </div>
                                                <div className="space-y-2 pb-3">
                                                    {msgs.map((m, i) => {
                                                        const mine = m.de === 'recep'
                                                        return (
                                                            <div key={i} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                                                                <span className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5 px-1">
                                                                    {mine ? 'Vos' : m.de === 'bot' ? '🤖 Asistente' : nombre}
                                                                </span>
                                                                {esImagenUrl(m.texto) ? (
                                                                    <a href={m.texto} target="_blank" rel="noreferrer" className="block">
                                                                        <img src={m.texto} alt="imagen" className="max-w-[180px] max-h-[220px] rounded-2xl border border-white/10 object-cover" />
                                                                    </a>
                                                                ) : (
                                                                    <div className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${mine ? 'bg-[#D4E655] text-black rounded-tr-sm' : m.de === 'bot' ? 'bg-[#12203a] text-blue-100 rounded-tl-sm border border-blue-500/20' : 'bg-[#161616] text-gray-200 rounded-tl-sm'}`}>{m.texto}</div>
                                                                )}
                                                            </div>
                                                        )
                                                    })}
                                                    {!verHist && msgs.length === 0 && <p className="text-xs text-gray-500">{c.consulta}</p>}
                                                    {verHist && !cargandoHist && msgs.length === 0 && <p className="text-xs text-gray-500">Sin historial previo con este contacto.</p>}
                                                </div>

                                                <div className="flex flex-wrap gap-1.5 mb-2">
                                                    <button onClick={() => sugerir(c)} disabled={sugiriendo === c.id}
                                                        className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide px-2.5 py-1.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/20 hover:bg-blue-500/25 transition-colors disabled:opacity-50">
                                                        {sugiriendo === c.id ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Sugerir (IA)
                                                    </button>
                                                    {respuestasRapidas.map(r => (
                                                        <button key={r.id} onClick={() => setRespuesta(r.texto)} title={r.texto}
                                                            className="flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1.5 rounded-lg bg-[#D4E655]/10 text-[#D4E655] border border-[#D4E655]/20 hover:bg-[#D4E655]/20 transition-colors max-w-[180px]">
                                                            <Zap size={11} className="shrink-0" /> <span className="truncate">{r.texto}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                                <div className="flex gap-2 items-end">
                                                    <textarea value={respuesta} onChange={e => setRespuesta(e.target.value)} rows={1} placeholder={`Responder a ${nombre}…`} className="flex-1 bg-[#111] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#D4E655] resize-none" />
                                                    <label title="Enviar imagen" className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border border-white/10 transition-colors ${subiendoImg ? 'opacity-50' : 'cursor-pointer text-gray-300 bg-[#111] hover:text-white hover:border-white/30'}`}>
                                                        {subiendoImg ? <Loader2 size={17} className="animate-spin" /> : <ImageIcon size={17} />}
                                                        <input type="file" accept="image/*" hidden disabled={subiendoImg} onChange={e => { const f = e.target.files?.[0]; if (f) enviarImagen(c, f); e.currentTarget.value = '' }} />
                                                    </label>
                                                    <button onClick={() => responder(c)} disabled={enviando || !respuesta.trim()} className="bg-[#D4E655] text-black w-11 h-11 rounded-xl flex items-center justify-center hover:bg-white transition-colors disabled:opacity-40 shrink-0">
                                                        {enviando ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
                                                    </button>
                                                </div>
                                                <p className="text-[10px] text-gray-600 mt-2">La respuesta le llega a su {c.canal === 'instagram' ? 'Instagram' : 'WhatsApp'} (dentro de las 24hs del último mensaje).</p>

                                                <div className="mt-4 pt-3 border-t border-white/10 flex items-center gap-2 flex-wrap">
                                                    {c.estado !== 'resuelta' && (
                                                        <button onClick={() => resolver(c)}
                                                            className="flex-1 min-w-[150px] justify-center text-xs font-bold uppercase tracking-wide py-3 rounded-xl flex items-center gap-2 bg-green-500/20 text-green-300 border border-green-500/40 hover:bg-green-500/30 transition-colors">
                                                            <Check size={16} /> Marcar como resuelta
                                                        </button>
                                                    )}
                                                    <button onClick={() => togglePausa(c)} disabled={pausandoId === c.id}
                                                        className={`flex-1 min-w-[150px] justify-center text-xs font-bold uppercase tracking-wide py-3 rounded-xl flex items-center gap-2 border transition-colors disabled:opacity-50 ${c.pausado ? 'bg-amber-500/25 text-amber-200 border-amber-500/50 hover:bg-amber-500/35' : 'bg-white/5 text-gray-200 border-white/15 hover:bg-white/10'}`}>
                                                        {pausandoId === c.id ? <Loader2 size={16} className="animate-spin" /> : c.pausado ? <PlayCircle size={16} /> : <PauseCircle size={16} />}
                                                        {c.pausado ? 'Reactivar bot' : 'Pausar bot (respondo yo)'}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </>
            )}

            {/* ================= CONTACTOS ================= */}
            {/* ================= CRM / EMBUDO ================= */}
            {tab === 'crm' && <CrmPanel />}

            {/* Cartelito de cierre: resumen del chat + ficha del CRM */}
            {finalizando && (
                <CrmFinalizarModal
                    consulta={{ id: finalizando.id, subscriber_id: finalizando.subscriber_id, contacto_nombre: finalizando.contacto_nombre, contacto_usuario: finalizando.contacto_usuario, canal: finalizando.canal }}
                    onClose={() => setFinalizando(null)}
                    onDone={alFinalizar}
                />
            )}

            {tab === 'contactos' && (
                <div className="max-w-2xl mx-auto">
                    <div className="mb-4 space-y-3">
                        <div className="flex items-center gap-2">
                            <Buscador value={busqueda} onChange={setBusqueda} placeholder="Buscar contacto por nombre, usuario o mensaje…" />
                            <button onClick={cargarContactos} className="shrink-0 px-3 py-2.5 rounded-xl bg-[#111] border border-white/10 text-gray-300 hover:text-white"><RefreshCw size={16} /></button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <CanalFiltro value={canal} onChange={setCanal} counts={contarPorCanal(contactos)} />
                            <span className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">{contactosFiltrados.length} contacto{contactosFiltrados.length === 1 ? '' : 's'}</span>
                        </div>
                    </div>
                    {loadingContactos ? (
                        <div className="min-h-[40vh] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655]" /></div>
                    ) : contactosFiltrados.length === 0 ? (
                        <div className="min-h-[40vh] flex flex-col items-center justify-center text-center text-gray-500 gap-2">
                            <Users size={34} className="opacity-40" />
                            <p className="text-sm font-medium">{busqueda || canal !== 'todos' ? 'Nada coincide con el filtro.' : 'Todavía no hay contactos registrados.'}</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {contactosFiltrados.map(c => {
                                const nombre = c.nombre || c.usuario || 'Contacto'
                                const ci = canalInfo(c.canal)
                                return (
                                    <button key={c.subscriber_id} onClick={() => abrirContacto(c)} className="w-full text-left bg-[#09090b] border border-white/10 rounded-2xl p-4 flex items-start gap-3 hover:border-[#D4E655]/40 transition-colors">
                                        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${ci.bg} ${ci.color}`}>
                                            <ci.Icon size={17} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="font-bold text-sm truncate">{nombre}</p>
                                                <span className={`text-[8px] px-1.5 py-0.5 rounded-full uppercase font-bold ${ci.chip}`}>{ci.label}</span>
                                                {c.derivada && <span className="text-[9px] bg-orange-500/15 text-orange-400 px-2 py-0.5 rounded-full uppercase font-bold">Derivó</span>}
                                            </div>
                                            {c.usuario && <p className="text-[11px] text-gray-500 truncate">{c.canal === 'whatsapp' ? c.usuario : '@' + c.usuario.replace(/^@/, '')}</p>}
                                            <p className="text-gray-400 text-sm mt-0.5 line-clamp-1">{c.ultimo}</p>
                                            <p className="text-[10px] text-gray-600 mt-1 uppercase tracking-wide">{c.mensajes} msg · {hora(c.ultimoAt)}</p>
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    )}
                </div>
            )}

            {tab === 'conocimiento' && (
                <div>
                    <p className="text-[11px] text-gray-500 mb-4 max-w-2xl">
                        Acá le cargás al bot <b className="text-gray-300">info que todavía no está en el sistema</b> (la usa para responder) y <b className="text-gray-300">temas de los que NO tiene que hablar</b> (cuando alguien pregunta por eso, no contesta y deriva a ustedes). Los cambios impactan al toque.
                    </p>

                    {/* Alta */}
                    <div className="rounded-2xl border border-white/10 bg-[#0b0b0d] p-4 mb-5">
                        <div className="flex bg-[#111] rounded-xl border border-white/10 p-1 mb-3 max-w-2xl">
                            <button onClick={() => setNuevoTipo('info')} className={`flex-1 py-2 text-[10px] font-black uppercase rounded-lg transition-all ${nuevoTipo === 'info' ? 'bg-[#D4E655] text-black' : 'text-gray-400'}`}>ℹ️ Info que el bot debe saber</button>
                            <button onClick={() => setNuevoTipo('no_responder')} className={`flex-1 py-2 text-[10px] font-black uppercase rounded-lg transition-all ${nuevoTipo === 'no_responder' ? 'bg-orange-500 text-white' : 'text-gray-400'}`}>🚫 Tema que NO debe contestar</button>
                            <button onClick={() => setNuevoTipo('respuesta')} className={`flex-1 py-2 text-[10px] font-black uppercase rounded-lg transition-all ${nuevoTipo === 'respuesta' ? 'bg-blue-500 text-white' : 'text-gray-400'}`}>⚡ Respuesta rápida</button>
                        </div>
                        <textarea
                            value={nuevoTexto} onChange={e => setNuevoTexto(e.target.value)} rows={3}
                            placeholder={nuevoTipo === 'info'
                                ? 'Ej: "El seminario de contemporáneo del 20/9 arranca 18hs, cuesta $15.000, se paga en recepción."'
                                : nuevoTipo === 'respuesta'
                                    ? 'Ej: "¡Hola! Las clases de la semana son lunes y miércoles 19hs. Te esperamos 🙌" — texto listo para enviar de un clic desde la bandeja.'
                                    : 'Ej: "clase de adrian manzano" · "precios de verano" — poné palabras clave del tema; si el mensaje las menciona, el bot no responde y deriva.'}
                            className="w-full bg-black border border-white/10 rounded-xl py-2.5 px-3 text-sm outline-none focus:border-[#D4E655] resize-y"
                        />
                        <div className="flex justify-end items-center gap-2 mt-2">
                            {editandoConoc && <button onClick={cancelarEdicion} className="px-3 py-2 rounded-lg border border-white/10 text-gray-400 text-xs font-bold uppercase tracking-wide hover:text-white">Cancelar</button>}
                            <button onClick={agregarConoc} disabled={guardandoConoc} className="px-4 py-2 rounded-lg bg-[#D4E655] text-black text-xs font-black uppercase tracking-wide hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5">
                                {guardandoConoc ? <Loader2 size={14} className="animate-spin" /> : editandoConoc ? <Check size={14} /> : <Plus size={14} />} {editandoConoc ? 'Guardar cambios' : 'Agregar'}
                            </button>
                        </div>
                    </div>

                    {/* Probador: confirmar que el bot lee y entiende lo cargado */}
                    <div className="rounded-2xl border border-blue-500/20 bg-blue-500/[0.04] p-4 mb-5">
                        <p className="text-[11px] font-black uppercase tracking-widest text-blue-300 mb-1 flex items-center gap-1.5"><FlaskConical size={13} /> Probar el bot</p>
                        <p className="text-[11px] text-gray-500 mb-3 max-w-2xl">Escribí una pregunta como si fueras un cliente y mirá qué contestaría el bot <b className="text-gray-300">con la info que está cargada ahora</b>. No le llega a nadie: es solo una prueba.</p>
                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                value={pruebaTexto} onChange={e => setPruebaTexto(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') probar() }}
                                placeholder='Ej: "¿Cuánto sale el seminario de contemporáneo?"'
                                className="flex-1 bg-black border border-white/10 rounded-xl py-2.5 px-3 text-sm outline-none focus:border-blue-400" />
                            <button onClick={probar} disabled={probando} className="px-4 py-2.5 rounded-xl bg-blue-500 text-white text-xs font-black uppercase tracking-wide hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-1.5 shrink-0">
                                {probando ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Probar
                            </button>
                        </div>
                        {pruebaResp && (
                            <div className="mt-3">
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-[9px] text-gray-500 uppercase tracking-wide flex items-center gap-1"><Bot size={11} /> El bot contestaría:</span>
                                    {pruebaResp.derivar
                                        ? <span className="text-[9px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-400 uppercase font-bold">Deriva a recepción</span>
                                        : <span className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 uppercase font-bold">Responde solo</span>}
                                </div>
                                <div className="bg-[#12203a] text-blue-100 border border-blue-500/20 rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap">{pruebaResp.respuesta || '(sin respuesta)'}</div>
                                <p className="text-[10px] text-gray-600 mt-1.5">Si la respuesta no es la que esperabas, editá o agregá info arriba y volvé a probar.</p>
                            </div>
                        )}
                    </div>

                    {/* Lista */}
                    {loadingConoc ? (
                        <div className="min-h-[20vh] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655]" /></div>
                    ) : conoc.length === 0 ? (
                        <div className="py-12 text-center text-gray-600 text-xs border-2 border-dashed border-white/10 rounded-2xl">Todavía no cargaste nada. Sumá la primera arriba.</div>
                    ) : (
                        <div className="space-y-2">
                            {conoc.map(c => (
                                <div key={c.id} className={`bg-[#09090b] border rounded-2xl p-4 flex items-start gap-3 ${c.activo ? 'border-white/10' : 'border-white/5 opacity-50'}`}>
                                    <span className={`text-[8px] px-2 py-1 rounded-full uppercase font-black shrink-0 ${c.tipo === 'info' ? 'bg-[#D4E655]/15 text-[#D4E655]' : c.tipo === 'respuesta' ? 'bg-blue-500/15 text-blue-300' : 'bg-orange-500/15 text-orange-400'}`}>{c.tipo === 'info' ? 'Info' : c.tipo === 'respuesta' ? 'Respuesta' : 'No responde'}</span>
                                    <p className="flex-1 text-sm text-gray-200 whitespace-pre-wrap">{c.texto}</p>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <button onClick={() => editarConoc(c)} title="Editar" className={`p-1.5 rounded-lg ${editandoConoc === c.id ? 'text-[#D4E655] bg-[#D4E655]/10' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}><Pencil size={14} /></button>
                                        <button onClick={() => toggleConoc(c)} title={c.activo ? 'Desactivar' : 'Activar'} className={`p-1.5 rounded-lg ${c.activo ? 'text-emerald-400 hover:bg-emerald-500/10' : 'text-gray-500 hover:bg-white/5'}`}><Power size={14} /></button>
                                        <button onClick={() => borrarConoc(c)} title="Borrar" className="p-1.5 rounded-lg text-gray-600 hover:text-red-400 hover:bg-red-500/10"><Trash2 size={14} /></button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Modal conversación de contacto */}
            {contactoOpen && (
                <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4" onClick={() => setContactoOpen(null)}>
                    <div className="bg-[#09090b] border border-white/10 rounded-t-2xl md:rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
                        <div className="p-4 border-b border-white/10 flex items-center justify-between shrink-0">
                            <div className="min-w-0">
                                <p className="font-bold text-sm truncate">{contactoOpen.nombre || contactoOpen.usuario || 'Contacto'}</p>
                                <p className="text-[10px] text-gray-500 uppercase tracking-wide">{contactoOpen.canal} · conversación con el asistente</p>
                            </div>
                            <button onClick={() => setContactoOpen(null)} className="p-2 bg-white/5 rounded-full text-gray-300"><X size={16} /></button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
                            {loadingConv ? (
                                <div className="py-10 flex justify-center"><Loader2 className="animate-spin text-[#D4E655]" /></div>
                            ) : conv.length === 0 ? (
                                <p className="text-xs text-gray-500 text-center py-8">Sin mensajes.</p>
                            ) : conv.map((m, i) => (
                                <div key={i} className="flex flex-col items-start">
                                    <span className="text-[9px] text-gray-500 uppercase tracking-wide mb-0.5 px-1 flex items-center gap-1">
                                        {m.de === 'bot' ? <><Bot size={10} /> Asistente</> : (contactoOpen.nombre || 'Cliente')}
                                    </span>
                                    <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${m.de === 'bot' ? 'bg-[#12203a] text-blue-100 border border-blue-500/20' : 'bg-[#161616] text-gray-200'}`}>{m.texto}</div>
                                    <span className="text-[8px] text-gray-600 px-1 mt-0.5">{hora(m.created_at)}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

function Card({ label, value, sub, accent }: { label: string; value: any; sub?: string; accent?: boolean }) {
    return (
        <div className={`rounded-2xl p-4 border ${accent ? 'bg-[#D4E655]/10 border-[#D4E655]/30' : 'bg-[#09090b] border-white/10'}`}>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">{label}</p>
            <p className={`text-2xl font-black mt-1 ${accent ? 'text-[#D4E655]' : 'text-white'}`}>{value}</p>
            {sub && <p className="text-[10px] text-gray-500 mt-0.5">{sub}</p>}
        </div>
    )
}

function Buscador({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
    return (
        <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="w-full bg-[#111] border border-white/10 rounded-xl pl-9 pr-8 py-2.5 text-sm text-white outline-none focus:border-[#D4E655]" />
            {value && <button onClick={() => onChange('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white"><X size={14} /></button>}
        </div>
    )
}

function CanalFiltro({ value, onChange, counts }: { value: 'todos' | CanalId; onChange: (v: 'todos' | CanalId) => void; counts: { todos: number; instagram: number; whatsapp: number } }) {
    const Opt = ({ id, label, Icon, color }: { id: 'todos' | CanalId; label: string; Icon: any; color?: string }) => {
        const active = value === id
        return (
            <button onClick={() => onChange(id)} className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors border ${active ? 'bg-[#D4E655] text-black border-[#D4E655]' : 'bg-[#111] text-gray-300 border-white/10 hover:text-white'}`}>
                {Icon && <Icon size={13} className={active ? '' : color} />} {label}
                <span className={`min-w-4 h-4 px-1 flex items-center justify-center rounded-full text-[9px] font-black ${active ? 'bg-black/20 text-black' : 'bg-white/10 text-gray-400'}`}>{counts[id]}</span>
            </button>
        )
    }
    return (
        <div className="flex gap-1.5">
            <Opt id="todos" label="Todas" Icon={null} />
            <Opt id="instagram" label="IG" Icon={Instagram} color="text-pink-400" />
            <Opt id="whatsapp" label="WA" Icon={MessageCircle} color="text-emerald-400" />
        </div>
    )
}

function Panel({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
    return (
        <div className="bg-[#09090b] border border-white/10 rounded-2xl p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-300 flex items-center gap-2 mb-1"><Icon size={14} className="text-[#D4E655]" /> {title}</p>
            {children}
        </div>
    )
}
