'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { useCash } from '@/context/CashContext'
import { optimizeImage } from '@/utils/optimizeImage'
import {
    listTalentosAdminAction, upsertTalentoAction, eliminarTalentoAction, toggleTalentoActivoAction,
    listMarcasAdminAction, upsertMarcaAction, toggleMarcaActivoAction, eliminarMarcaAction,
    listShowsAdminAction, upsertShowAction, toggleShowActivoAction, eliminarShowAction,
    listPostulacionesAction, aceptarPostulacionAction, standbyPostulacionAction, eliminarPostulacionAction,
    listBusquedasAdminAction, upsertBusquedaAction, toggleBusquedaActivaAction, eliminarBusquedaAction,
    listPostulacionesBusquedaAction, cambiarEstadoPostBusquedaAction, eliminarPostBusquedaAction, aceptarPostBusquedaAction, toggleContactoLiberadoBusquedaAction,
    getTalentDashboardDataAction, listTalentosParaBusquedaAction, agregarTalentoABusquedaAction, type TalentoParaBusqueda,
    listObrasAdminAction, upsertObraAction, toggleObraActivaAction, eliminarObraAction,
    listPostulacionesObraAction, cambiarEstadoPostObraAction, eliminarPostObraAction,
    listPerfilesConCuentaAction, togglePerfilAceptadoAction, togglePerfilDisponibleAction, eliminarPerfilConCuentaAction, crearCuentaTalentoAdminAction,
    listSolicitudesAction, marcarSolicitudAtendidaAction, eliminarSolicitudAction,
    acortarLinkAction
} from '@/app/actions/talent'
import { toast, Toaster } from 'sonner'
import { Loader2, Plus, X, Pencil, Trash2, Star, Eye, EyeOff, Upload, ArrowLeftToLine, Sparkles, Lock, Inbox, Check, PauseCircle, Play, Search, Link2, MapPin, CalendarDays, Copy, ExternalLink, Users, Share2, MessageCircle, Globe, FileSignature } from 'lucide-react'
import { playfair as serif } from '@/app/fonts'
import Lightbox, { type MediaItem, esVideoArchivo } from '@/components/Lightbox'

import { CATS, DISCIPLINAS, formVacio, inputCls, type Talento } from './constants'

export default function TalentsAdminPage() {
    const [supabase] = useState(() => createClient())
    const { userRole, isLoading: loadingCtx } = useCash()

    const [vista, setVista] = useState<'talentos' | 'marcas' | 'shows' | 'obras' | 'solicitudes' | 'busquedas' | 'perfiles' | 'contrataciones'>('talentos')
    const [talentos, setTalentos] = useState<Talento[]>([])
    const [loading, setLoading] = useState(true)
    const [modalOpen, setModalOpen] = useState(false)
    const [form, setForm] = useState(formVacio())
    const [guardando, setGuardando] = useState(false)
    const [subiendoFoto, setSubiendoFoto] = useState(false)

    // Marcas
    const [marcas, setMarcas] = useState<any[]>([])
    const [modalMarca, setModalMarca] = useState(false)
    const [marcaForm, setMarcaForm] = useState<{ id?: string; nombre: string; logo_url: string; link: string; orden: number; activo: boolean }>({ nombre: '', logo_url: '', link: '', orden: 0, activo: true })
    const [guardandoMarca, setGuardandoMarca] = useState(false)

    // Shows
    const [shows, setShows] = useState<any[]>([])
    const [modalShow, setModalShow] = useState(false)
    const [showForm, setShowForm] = useState<{ id?: string; titulo: string; descripcion: string; video_url: string; portada_url: string; orden: number; activo: boolean }>({ titulo: '', descripcion: '', video_url: '', portada_url: '', orden: 0, activo: true })
    const [guardandoShow, setGuardandoShow] = useState(false)
    const [subiendoPortada, setSubiendoPortada] = useState(false)
    const cargarShows = () => { listShowsAdminAction().then(d => setShows(d)).catch(() => { }) }

    // Obras
    const [obras, setObras] = useState<any[]>([])
    const [modalObra, setModalObra] = useState(false)
    const [obraForm, setObraForm] = useState<{ id?: string; titulo: string; descripcion: string; requisitos: string; ubicacion: string; flyer_url: string; video_url: string; fecha_limite: string; activa: boolean }>({ titulo: '', descripcion: '', requisitos: '', ubicacion: '', flyer_url: '', video_url: '', fecha_limite: '', activa: true })
    const [guardandoObra, setGuardandoObra] = useState(false)
    const [subiendoFlyer, setSubiendoFlyer] = useState(false)
    const [subiendoVideo, setSubiendoVideo] = useState(false)
    const [obraSel, setObraSel] = useState<any | null>(null)
    const [postsObra, setPostsObra] = useState<any[]>([])
    const [loadingPostsObra, setLoadingPostsObra] = useState(false)
    const cargarObras = () => { listObrasAdminAction().then(d => setObras(d)).catch(() => { }) }
    const [subiendoLogo, setSubiendoLogo] = useState(false)

    const cargar = () => {
        setLoading(true)
        listTalentosAdminAction().then(d => { setTalentos(d as Talento[]); setLoading(false) }).catch(() => setLoading(false))
    }
    const cargarMarcas = () => { listMarcasAdminAction().then(d => setMarcas(d)).catch(() => { }) }

    // Postulaciones (gente que quiere ser talento)
    const [postulaciones, setPostulaciones] = useState<any[]>([])
    const [postSel, setPostSel] = useState<any | null>(null)
    const [lb, setLb] = useState<{ items: MediaItem[]; index: number } | null>(null)
    const abrirLbPost = (p: any, url: string) => {
        const fotos: string[] = (p.fotos && p.fotos.length) ? p.fotos : (p.foto_url ? [p.foto_url] : [])
        const vids: string[] = ((p.videos && p.videos.length) ? p.videos : (p.video_url ? [p.video_url] : [])).filter(esVideoArchivo)
        const items: MediaItem[] = [...fotos.map(u => ({ tipo: 'img' as const, url: u })), ...vids.map(u => ({ tipo: 'video' as const, url: u }))]
        const i = items.findIndex(m => m.url === url)
        if (i >= 0) setLb({ items, index: i })
    }
    const [procesandoPost, setProcesandoPost] = useState(false)
    const cargarPostulaciones = () => { listPostulacionesAction().then(d => setPostulaciones(d)).catch(() => { }) }
    const pendientesCount = postulaciones.filter(p => p.estado === 'pendiente').length

    // Perfiles con cuenta (registrados con usuario y contraseña)
    const [perfiles, setPerfiles] = useState<any[]>([])
    const [perfilSel, setPerfilSel] = useState<any | null>(null)
    const [procesandoPerfil, setProcesandoPerfil] = useState(false)
    const cargarPerfiles = () => { listPerfilesConCuentaAction().then(d => setPerfiles(d)).catch(() => { }) }
    const sinPublicarCount = perfiles.filter(p => p.acuerdo_aceptado && !p.aceptado).length

    // Solicitudes de contratación (clientes que piden un talento desde la vitrina)
    const [contrataciones, setContrataciones] = useState<any[]>([])
    const [procesandoContr, setProcesandoContr] = useState(false)
    const cargarContrataciones = () => { listSolicitudesAction().then(d => setContrataciones(d)).catch(() => { }) }
    const contrPendientes = contrataciones.filter(c => !c.atendido).length
    const handleToggleAtendido = async (c: any) => {
        setProcesandoContr(true)
        const res = await marcarSolicitudAtendidaAction(c.id, !c.atendido)
        setProcesandoContr(false)
        if (res.success) { toast.success(c.atendido ? 'Marcada como pendiente' : 'Marcada como atendida'); cargarContrataciones() } else toast.error(res.error || 'Error')
    }
    const handleEliminarContr = async (c: any) => {
        if (!confirm('¿Eliminar esta solicitud de contratación? No se puede deshacer.')) return
        setProcesandoContr(true)
        const res = await eliminarSolicitudAction(c.id)
        setProcesandoContr(false)
        if (res.success) { toast.success('Solicitud eliminada'); cargarContrataciones() } else toast.error(res.error || 'Error')
    }

    // Crear cuenta de talento "a mano" (le generamos usuario y contraseña)
    const [modalCrearCuenta, setModalCrearCuenta] = useState(false)
    const [crearForm, setCrearForm] = useState({ email: '', nombre: '', apellido: '' })
    const [creandoCuenta, setCreandoCuenta] = useState(false)
    const [credsNuevas, setCredsNuevas] = useState<{ email: string; password: string; reusado: boolean } | null>(null)
    const abrirCrearCuenta = () => { setCrearForm({ email: '', nombre: '', apellido: '' }); setCredsNuevas(null); setModalCrearCuenta(true) }
    const handleCrearCuenta = async () => {
        if (!crearForm.email.trim()) return toast.error('Poné el email.')
        setCreandoCuenta(true)
        const res = await crearCuentaTalentoAdminAction(crearForm)
        setCreandoCuenta(false)
        if (res.success) { setCredsNuevas({ email: res.email, password: res.password, reusado: res.reusado }); cargarPerfiles() }
        else toast.error(res.error || 'No se pudo crear la cuenta')
    }
    const copiarCreds = () => {
        if (!credsNuevas) return
        const txt = `Tu acceso a PISO2 TALENT:\nUsuario (email): ${credsNuevas.email}\nContraseña: ${credsNuevas.password}\nEntrá en: ${location.origin}/talent/login`
        navigator.clipboard?.writeText(txt).then(() => toast.success('Copiado')).catch(() => { })
    }

    const handleToggleAceptado = async (p: any) => {
        setProcesandoPerfil(true)
        const res = await togglePerfilAceptadoAction(p.id, !p.aceptado)
        setProcesandoPerfil(false)
        if (res.success) {
            toast.success(p.aceptado ? 'Oculto de la vitrina' : 'Publicado en la vitrina')
            setPerfilSel((s: any) => s && s.id === p.id ? { ...s, aceptado: !p.aceptado } : s)
            cargarPerfiles()
        } else toast.error(res.error || 'Error')
    }
    const handleToggleDisponible = async (p: any) => {
        const nuevo = p.disponible === false   // null/undefined → true; false → true; true → false
        setProcesandoPerfil(true)
        const res = await togglePerfilDisponibleAction(p.id, nuevo)
        setProcesandoPerfil(false)
        if (res.success) {
            toast.success(nuevo ? 'Marcado como disponible' : 'Marcado como no disponible')
            setPerfilSel((s: any) => s && s.id === p.id ? { ...s, disponible: nuevo } : s)
            cargarPerfiles()
        } else toast.error(res.error || 'Error')
    }
    const handleEliminarPerfil = async (id: string) => {
        if (!confirm('¿Eliminar este perfil? Se borran también sus fotos y videos. No se puede deshacer.')) return
        setProcesandoPerfil(true)
        const res = await eliminarPerfilConCuentaAction(id)
        setProcesandoPerfil(false)
        if (res.success) { toast.success('Perfil eliminado'); setPerfilSel(null); cargarPerfiles() } else toast.error(res.error || 'Error')
    }

    const handleAceptarPost = async (id: string) => {
        setProcesandoPost(true)
        const res = await aceptarPostulacionAction(id)
        if (res.success) { toast.success('Aceptado. Pasó a la vitrina.'); setPostSel(null); cargarPostulaciones(); cargar() }
        else toast.error(res.error || 'Error')
        setProcesandoPost(false)
    }
    const handleStandbyPost = async (p: any) => {
        setProcesandoPost(true)
        const res = await standbyPostulacionAction(p.id, p.estado !== 'standby')
        if (res.success) { toast.success(p.estado === 'standby' ? 'Vuelto a pendiente' : 'En stand by'); cargarPostulaciones(); setPostSel(null) }
        else toast.error(res.error || 'Error')
        setProcesandoPost(false)
    }
    const handleEliminarPost = async (id: string) => {
        if (!confirm('¿Eliminar la postulación? Se borra también la foto y no se puede deshacer.')) return
        setProcesandoPost(true)
        const res = await eliminarPostulacionAction(id)
        if (res.success) { toast.success('Postulación eliminada'); setPostSel(null); cargarPostulaciones() }
        else toast.error(res.error || 'Error')
        setProcesandoPost(false)
    }

    // Búsquedas personalizadas
    const [busquedas, setBusquedas] = useState<any[]>([])
    const [modalBusqueda, setModalBusqueda] = useState(false)
    const [busquedaForm, setBusquedaForm] = useState<{ id?: string; titulo: string; descripcion: string; requisitos: string; ubicacion: string; categoria: string; fecha_limite: string; activa: boolean }>({ titulo: '', descripcion: '', requisitos: '', ubicacion: '', categoria: '', fecha_limite: '', activa: true })
    const [guardandoBusqueda, setGuardandoBusqueda] = useState(false)
    const [busquedaSel, setBusquedaSel] = useState<any | null>(null)
    const [postsBusqueda, setPostsBusqueda] = useState<any[]>([])
    const [loadingPostsBusq, setLoadingPostsBusq] = useState(false)
    const [postBusqSel, setPostBusqSel] = useState<any | null>(null)
    const [procesandoPostBusq, setProcesandoPostBusq] = useState(false)
    const [filtroPostBusq, setFiltroPostBusq] = useState<'todas' | 'pendiente' | 'standby' | 'descartado'>('todas')
    const [soloPresel, setSoloPresel] = useState(false)

    // Agregar un talento existente (vitrina / postulación) a la búsqueda
    const [modalAgregar, setModalAgregar] = useState(false)
    const [poolTalentos, setPoolTalentos] = useState<TalentoParaBusqueda[]>([])
    const [loadingPool, setLoadingPool] = useState(false)
    const [buscarPool, setBuscarPool] = useState('')
    const [agregandoRef, setAgregandoRef] = useState<string | null>(null)

    const abrirModalAgregar = () => {
        setModalAgregar(true); setBuscarPool(''); setLoadingPool(true)
        listTalentosParaBusquedaAction().then(d => setPoolTalentos(d)).catch(() => { }).finally(() => setLoadingPool(false))
    }
    const handleAgregarTalento = async (t: TalentoParaBusqueda) => {
        if (!busquedaSel) return
        setAgregandoRef(t.refId)
        const res = await agregarTalentoABusquedaAction(busquedaSel.id, t.origen, t.refId)
        setAgregandoRef(null)
        if (res.success) { toast.success(`"${t.nombre}" agregado a la búsqueda`); abrirPostsBusqueda(busquedaSel) }
        else toast.error(res.error || 'Error')
    }

    const cargarBusquedas = () => { listBusquedasAdminAction().then(d => setBusquedas(d)).catch(() => {}) }

    // Carga inicial: UNA sola action (autentica 1 vez, queries en paralelo) en
    // lugar de 4 server actions serializadas. Las cargas individuales de arriba
    // se siguen usando para refrescar después de cada edición.
    useEffect(() => {
        if (userRole !== 'admin') return
        setLoading(true)
        getTalentDashboardDataAction()
            .then(d => {
                setTalentos(d.talentos as Talento[])
                setMarcas(d.marcas)
                setShows((d as any).shows || [])
                setObras((d as any).obras || [])
                setPostulaciones(d.postulaciones)
                setBusquedas(d.busquedas)
            })
            .catch(() => {})
            .finally(() => setLoading(false))
        cargarPerfiles()
        cargarContrataciones()
    }, [userRole])

    const abrirNuevaBusqueda = () => { setBusquedaForm({ titulo: '', descripcion: '', requisitos: '', ubicacion: '', categoria: '', fecha_limite: '', activa: true }); setModalBusqueda(true) }
    const abrirEditarBusqueda = (b: any) => { setBusquedaForm({ id: b.id, titulo: b.titulo, descripcion: b.descripcion || '', requisitos: b.requisitos || '', ubicacion: b.ubicacion || '', categoria: b.categoria || '', fecha_limite: b.fecha_limite || '', activa: b.activa }); setModalBusqueda(true) }

    const handleGuardarBusqueda = async () => {
        if (!busquedaForm.titulo.trim()) return toast.error('Pone un titulo para la busqueda')
        setGuardandoBusqueda(true)
        const res = await upsertBusquedaAction({ ...busquedaForm, categoria: busquedaForm.categoria || null, fecha_limite: busquedaForm.fecha_limite || null })
        setGuardandoBusqueda(false)
        if (res.success) { toast.success('Busqueda guardada'); setModalBusqueda(false); cargarBusquedas() }
        else toast.error(res.error || 'Error')
    }

    const handleToggleBusqueda = async (b: any) => { const r = await toggleBusquedaActivaAction(b.id, !b.activa); if (r.success) cargarBusquedas() }
    const handleEliminarBusqueda = async (b: any) => {
        if (!confirm(`¿Eliminar la busqueda "${b.titulo}"? Se eliminan tambien todas las postulaciones.`)) return
        const r = await eliminarBusquedaAction(b.id)
        if (r.success) { toast.success('Eliminada'); cargarBusquedas() } else toast.error(r.error || 'Error')
    }

    const abrirPostsBusqueda = (b: any) => {
        setBusquedaSel(b)
        setLoadingPostsBusq(true)
        listPostulacionesBusquedaAction(b.id).then(d => { setPostsBusqueda(d); setLoadingPostsBusq(false) }).catch(() => setLoadingPostsBusq(false))
    }

    const handleEstadoPostBusq = async (id: string, estado: 'pendiente' | 'standby' | 'descartado') => {
        setProcesandoPostBusq(true)
        const res = await cambiarEstadoPostBusquedaAction(id, estado)
        if (res.success) { toast.success('Estado actualizado'); if (busquedaSel) abrirPostsBusqueda(busquedaSel); setPostBusqSel(null) }
        else toast.error(res.error || 'Error')
        setProcesandoPostBusq(false)
    }

    const handleEliminarPostBusq = async (id: string) => {
        if (!confirm('¿Eliminar esta postulacion?')) return
        setProcesandoPostBusq(true)
        const res = await eliminarPostBusquedaAction(id)
        if (res.success) { toast.success('Eliminada'); if (busquedaSel) abrirPostsBusqueda(busquedaSel); setPostBusqSel(null) }
        else toast.error(res.error || 'Error')
        setProcesandoPostBusq(false)
    }

    const handleAceptarPostBusq = async (id: string) => {
        setProcesandoPostBusq(true)
        const res = await aceptarPostBusquedaAction(id)
        if (res.success) { toast.success('Aceptado. Paso a la vitrina.'); if (busquedaSel) abrirPostsBusqueda(busquedaSel); setPostBusqSel(null); cargar() }
        else toast.error(res.error || 'Error')
        setProcesandoPostBusq(false)
    }

    // Libera / oculta el contacto de un candidato (lo ven las chicas en el link de selección).
    const handleLiberarContacto = async (id: string, valor: boolean) => {
        setProcesandoPostBusq(true)
        const res = await toggleContactoLiberadoBusquedaAction(id, valor)
        if (res.success) {
            toast.success(valor ? 'Contacto liberado' : 'Contacto ocultado')
            if (busquedaSel) {
                const d = await listPostulacionesBusquedaAction(busquedaSel.id)
                setPostsBusqueda(d)
                setPostBusqSel((prev: any) => prev ? (d.find((x: any) => x.id === prev.id) || prev) : prev)
            }
        } else toast.error(res.error || 'Error')
        setProcesandoPostBusq(false)
    }

    // Acorta el destino y copia el link corto (para compartir en RRSS sin URLs largas).
    // Si el acortador falla, cae al link largo así el botón nunca queda roto.
    const copiarLinkCorto = async (destino: string, okMsg: string) => {
        const largo = `${window.location.origin}${destino}`
        let url = largo
        try {
            const r = await acortarLinkAction(destino)
            if (r.ok && r.codigo) url = `${window.location.origin}/l/${r.codigo}`
        } catch { /* usamos el link largo */ }
        try {
            await navigator.clipboard.writeText(url)
            toast.success(okMsg)
        } catch {
            toast.error('No se pudo copiar')
        }
    }

    const copiarLinkBusqueda = (slug: string) =>
        copiarLinkCorto(`/talent/busqueda/${slug}`, 'Link de postulación copiado')

    // Link anonimizado para pasar a los seleccionadores / clientes (sin datos sensibles)
    const copiarLinkSeleccion = (slug: string) =>
        copiarLinkCorto(`/talent/busqueda/${slug}/seleccion`, 'Link para seleccionadores copiado')

    const abrirNuevo = () => { setForm(formVacio()); setModalOpen(true) }
    const abrirEditar = (t: Talento) => {
        setForm({
            id: t.id, nombre: t.nombre, categoria: t.categoria, disciplina: t.disciplina || '',
            bio: t.bio || '', fotos: t.fotos || [],
            videos: [...(t.videos && t.videos.length ? t.videos : (t.video_url ? [t.video_url] : [])), '', '', ''].slice(0, 3),
            destacado: t.destacado, activo: t.activo, orden: t.orden
        })
        setModalOpen(true)
    }

    const handleFotos = async (files: FileList | null) => {
        if (!files || files.length === 0) return
        setSubiendoFoto(true)
        const urls = [...form.fotos]
        for (const file of Array.from(files)) {
            try {
                const opt = await optimizeImage(file, { maxDim: 1400 })
                const ext = opt.name.split('.').pop()
                const path = `perfiles/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
                const { error } = await supabase.storage.from('talent').upload(path, opt)
                if (error) throw error
                urls.push(supabase.storage.from('talent').getPublicUrl(path).data.publicUrl)
            } catch (e: any) {
                toast.error('Error subiendo una foto: ' + (e.message || ''))
            }
        }
        setForm(f => ({ ...f, fotos: urls }))
        setSubiendoFoto(false)
    }

    const quitarFoto = (i: number) => setForm(f => ({ ...f, fotos: f.fotos.filter((_, idx) => idx !== i) }))
    const moverPrimera = (i: number) => setForm(f => {
        const arr = [...f.fotos]; const [x] = arr.splice(i, 1); arr.unshift(x); return { ...f, fotos: arr }
    })

    const handleGuardar = async () => {
        if (!form.nombre.trim()) return toast.error('Poné el nombre')
        setGuardando(true)
        const res = await upsertTalentoAction(form)
        setGuardando(false)
        if (res.success) { toast.success('Talento guardado'); setModalOpen(false); cargar() }
        else toast.error(res.error || 'Error')
    }

    const handleToggle = async (t: Talento) => {
        const res = await toggleTalentoActivoAction(t.id, !t.activo)
        if (res.success) cargar(); else toast.error(res.error || 'Error')
    }

    const handleEliminar = async (t: Talento) => {
        if (!confirm(`¿Eliminar a "${t.nombre}"? No se puede deshacer.`)) return
        const res = await eliminarTalentoAction(t.id)
        if (res.success) { toast.success('Eliminado'); cargar() } else toast.error(res.error || 'Error')
    }

    const abrirNuevaMarca = () => { setMarcaForm({ nombre: '', logo_url: '', link: '', orden: 0, activo: true }); setModalMarca(true) }
    const abrirEditarMarca = (m: any) => { setMarcaForm({ id: m.id, nombre: m.nombre, logo_url: m.logo_url, link: m.link || '', orden: m.orden, activo: m.activo }); setModalMarca(true) }

    const handleLogo = async (files: FileList | null) => {
        if (!files || !files[0]) return
        setSubiendoLogo(true)
        try {
            const opt = await optimizeImage(files[0], { maxDim: 600 })
            const ext = opt.name.split('.').pop()
            const path = `marcas/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
            const { error } = await supabase.storage.from('talent').upload(path, opt)
            if (error) throw error
            setMarcaForm(f => ({ ...f, logo_url: supabase.storage.from('talent').getPublicUrl(path).data.publicUrl }))
        } catch (e: any) { toast.error('Error subiendo el logo') }
        setSubiendoLogo(false)
    }

    const handleGuardarMarca = async () => {
        if (!marcaForm.nombre.trim()) return toast.error('Poné el nombre de la marca')
        if (!marcaForm.logo_url) return toast.error('Subí el logo')
        setGuardandoMarca(true)
        const res = await upsertMarcaAction(marcaForm)
        setGuardandoMarca(false)
        if (res.success) { toast.success('Marca guardada'); setModalMarca(false); cargarMarcas() }
        else toast.error(res.error || 'Error')
    }

    const handleToggleMarca = async (m: any) => { const r = await toggleMarcaActivoAction(m.id, !m.activo); if (r.success) cargarMarcas() }
    const handleEliminarMarca = async (m: any) => {
        if (!confirm(`¿Eliminar la marca "${m.nombre}"?`)) return
        const r = await eliminarMarcaAction(m.id)
        if (r.success) { toast.success('Eliminada'); cargarMarcas() } else toast.error(r.error || 'Error')
    }

    // Shows
    const abrirNuevoShow = () => { setShowForm({ titulo: '', descripcion: '', video_url: '', portada_url: '', orden: 0, activo: true }); setModalShow(true) }
    const abrirEditarShow = (s: any) => { setShowForm({ id: s.id, titulo: s.titulo, descripcion: s.descripcion || '', video_url: s.video_url || '', portada_url: s.portada_url || '', orden: s.orden, activo: s.activo }); setModalShow(true) }
    const handlePortada = async (files: FileList | null) => {
        if (!files || !files[0]) return
        setSubiendoPortada(true)
        try {
            const opt = await optimizeImage(files[0], { maxDim: 1400 })
            const ext = opt.name.split('.').pop()
            const path = `shows/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
            const { error } = await supabase.storage.from('talent').upload(path, opt)
            if (error) throw error
            setShowForm(f => ({ ...f, portada_url: supabase.storage.from('talent').getPublicUrl(path).data.publicUrl }))
        } catch (e: any) { toast.error('Error subiendo la portada') }
        setSubiendoPortada(false)
    }
    const handleGuardarShow = async () => {
        if (!showForm.titulo.trim()) return toast.error('Poné el título del show')
        setGuardandoShow(true)
        const res = await upsertShowAction(showForm)
        setGuardandoShow(false)
        if (res.success) { toast.success('Show guardado'); setModalShow(false); cargarShows() }
        else toast.error(res.error || 'Error')
    }
    const handleToggleShow = async (s: any) => { const r = await toggleShowActivoAction(s.id, !s.activo); if (r.success) cargarShows() }
    const handleEliminarShow = async (s: any) => {
        if (!confirm(`¿Eliminar el show "${s.titulo}"?`)) return
        const r = await eliminarShowAction(s.id)
        if (r.success) { toast.success('Eliminado'); cargarShows() } else toast.error(r.error || 'Error')
    }

    // Obras
    const abrirNuevaObra = () => { setObraForm({ titulo: '', descripcion: '', requisitos: '', ubicacion: '', flyer_url: '', video_url: '', fecha_limite: '', activa: true }); setModalObra(true) }
    const abrirEditarObra = (o: any) => { setObraForm({ id: o.id, titulo: o.titulo, descripcion: o.descripcion || '', requisitos: o.requisitos || '', ubicacion: o.ubicacion || '', flyer_url: o.flyer_url || '', video_url: o.video_url || '', fecha_limite: o.fecha_limite || '', activa: o.activa }); setModalObra(true) }
    const handleFlyer = async (files: FileList | null) => {
        if (!files || !files[0]) return
        setSubiendoFlyer(true)
        try {
            const opt = await optimizeImage(files[0], { maxDim: 1600 })
            const ext = opt.name.split('.').pop()
            const path = `obras/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
            const { error } = await supabase.storage.from('talent').upload(path, opt)
            if (error) throw error
            setObraForm(f => ({ ...f, flyer_url: supabase.storage.from('talent').getPublicUrl(path).data.publicUrl }))
        } catch (e: any) { toast.error('Error subiendo el flyer') }
        setSubiendoFlyer(false)
    }
    const handleVideoObra = async (files: FileList | null) => {
        if (!files || !files[0]) return
        const file = files[0]
        if (file.size > 50 * 1024 * 1024) return toast.error('El video es muy pesado (máx. 50 MB). Subí uno más corto o comprimido.')
        setSubiendoVideo(true)
        try {
            const ext = (file.name.split('.').pop() || 'mp4').toLowerCase()
            const path = `obras/video-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
            const { error } = await supabase.storage.from('talent').upload(path, file, { contentType: file.type || 'video/mp4' })
            if (error) throw error
            setObraForm(f => ({ ...f, video_url: supabase.storage.from('talent').getPublicUrl(path).data.publicUrl }))
            toast.success('Video subido')
        } catch (e: any) { toast.error('Error subiendo el video: ' + (e.message || '')) }
        setSubiendoVideo(false)
    }
    const handleGuardarObra = async () => {
        if (!obraForm.titulo.trim()) return toast.error('Poné un título para la obra')
        setGuardandoObra(true)
        const res = await upsertObraAction({ ...obraForm, fecha_limite: obraForm.fecha_limite || null })
        setGuardandoObra(false)
        if (res.success) { toast.success('Obra guardada'); setModalObra(false); cargarObras() }
        else toast.error(res.error || 'Error')
    }
    const handleToggleObra = async (o: any) => { const r = await toggleObraActivaAction(o.id, !o.activa); if (r.success) cargarObras() }
    const handleEliminarObra = async (o: any) => {
        if (!confirm(`¿Eliminar la obra "${o.titulo}"? Se eliminan también sus postulaciones.`)) return
        const r = await eliminarObraAction(o.id)
        if (r.success) { toast.success('Eliminada'); cargarObras() } else toast.error(r.error || 'Error')
    }
    const copiarLinkObra = (slug: string) =>
        copiarLinkCorto(`/talent/obra/${slug}`, 'Link de la obra copiado')
    const abrirPostsObra = (o: any) => {
        setObraSel(o); setLoadingPostsObra(true)
        listPostulacionesObraAction(o.id).then(d => { setPostsObra(d); setLoadingPostsObra(false) }).catch(() => setLoadingPostsObra(false))
    }
    const handleEstadoPostObra = async (id: string, estado: 'pendiente' | 'standby' | 'descartado') => {
        const r = await cambiarEstadoPostObraAction(id, estado)
        if (r.success) { toast.success('Estado actualizado'); if (obraSel) abrirPostsObra(obraSel) }
    }
    const handleEliminarPostObra = async (id: string) => {
        if (!confirm('¿Eliminar esta postulación?')) return
        const r = await eliminarPostObraAction(id)
        if (r.success) { toast.success('Eliminada'); if (obraSel) abrirPostsObra(obraSel) }
    }

    // Disciplinas multi
    const discSeleccionadas = form.disciplina ? form.disciplina.split(',').map(s => s.trim()).filter(Boolean) : []
    const toggleDisciplina = (d: string) => {
        const next = discSeleccionadas.includes(d) ? discSeleccionadas.filter(x => x !== d) : [...discSeleccionadas, d]
        setForm(f => ({ ...f, disciplina: next.join(', ') }))
    }

    if (loadingCtx) return <div className="min-h-screen bg-white flex items-center justify-center"><Loader2 className="animate-spin text-neutral-300" size={32} /></div>
    if (userRole !== 'admin') return (
        <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-4 text-neutral-500">
            <Lock size={40} /><p className="uppercase tracking-widest text-sm font-bold">Solo administradores</p>
        </div>
    )

    return (
        <div className="min-h-screen text-neutral-900 pb-24">
            {/* Fondo blanco de toda la sección (los navs quedan oscuros) */}
            <div className="fixed inset-0 md:left-64 bg-white z-0 pointer-events-none" />
            <Toaster position="top-center" richColors />

            <div className="relative z-10">

            {/* HEADER */}
            <div className="border-b border-neutral-200 bg-white sticky top-0 z-30">
                <div className="px-5 md:px-10 py-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <p className="text-[10px] font-bold tracking-[0.4em] uppercase text-neutral-400 mb-1 flex items-center gap-1.5"><Sparkles size={12} /> Piso2 Talent</p>
                        <h1 className={`${serif.className} text-3xl md:text-4xl tracking-wide`}>Panel</h1>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="flex bg-neutral-100 p-1 rounded-lg">
                            <button onClick={() => setVista('talentos')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all ${vista === 'talentos' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>Talentos</button>
                            <button onClick={() => setVista('marcas')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all ${vista === 'marcas' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>Marcas</button>
                            <button onClick={() => setVista('obras')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all ${vista === 'obras' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>Obras</button>
                            <button onClick={() => setVista('solicitudes')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-1.5 ${vista === 'solicitudes' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>
                                Solicitudes
                                {pendientesCount > 0 && <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black ${vista === 'solicitudes' ? 'bg-white text-black' : 'bg-black text-white'}`}>{pendientesCount}</span>}
                            </button>
                            <button onClick={() => setVista('busquedas')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-1.5 ${vista === 'busquedas' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>
                                Busquedas
                                {busquedas.filter(b => b.activa).length > 0 && <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black ${vista === 'busquedas' ? 'bg-white text-black' : 'bg-black text-white'}`}>{busquedas.filter(b => b.activa).length}</span>}
                            </button>
                            <button onClick={() => setVista('perfiles')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-1.5 ${vista === 'perfiles' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>
                                Perfiles
                                {sinPublicarCount > 0 && <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black ${vista === 'perfiles' ? 'bg-white text-black' : 'bg-black text-white'}`}>{sinPublicarCount}</span>}
                            </button>
                            <button onClick={() => setVista('contrataciones')} className={`px-4 py-2 rounded text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-1.5 ${vista === 'contrataciones' ? 'bg-black text-white' : 'text-neutral-500 hover:text-black'}`}>
                                Contrataciones
                                {contrPendientes > 0 && <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-black ${vista === 'contrataciones' ? 'bg-white text-black' : 'bg-black text-white'}`}>{contrPendientes}</span>}
                            </button>
                        </div>
                        {vista !== 'solicitudes' && vista !== 'perfiles' && vista !== 'contrataciones' && (
                            <button onClick={() => vista === 'talentos' ? abrirNuevo() : vista === 'marcas' ? abrirNuevaMarca() : vista === 'shows' ? abrirNuevoShow() : vista === 'obras' ? abrirNuevaObra() : abrirNuevaBusqueda()} className="bg-black text-white font-bold uppercase px-5 py-3 text-xs tracking-widest hover:bg-neutral-800 transition-colors flex items-center gap-2">
                                <Plus size={16} /> {vista === 'busquedas' ? 'Nueva busqueda' : vista === 'shows' ? 'Nuevo show' : vista === 'obras' ? 'Nueva obra' : 'Nuevo'}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div className="px-5 md:px-10 py-8">
                {vista === 'talentos' && (loading ? (
                    <div className="flex justify-center py-24"><Loader2 className="animate-spin text-neutral-300" size={32} /></div>
                ) : talentos.length === 0 ? (
                    <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                        <Sparkles className="mx-auto mb-3 text-neutral-300" size={32} />
                        <p className="text-neutral-400 font-bold uppercase text-xs">Todavía no cargaste talentos.</p>
                        <button onClick={abrirNuevo} className="mt-5 bg-black text-white px-5 py-2.5 rounded text-[10px] font-black uppercase tracking-widest hover:bg-neutral-800 transition-colors">+ Cargar el primero</button>
                    </div>
                ) : (
                    <div className="space-y-10">
                        {CATS.map(cat => {
                            const items = talentos.filter(t => t.categoria === cat.key)
                            if (items.length === 0) return null
                            return (
                                <section key={cat.key}>
                                    <div className="flex items-center gap-3 mb-4">
                                        <h2 className={`${serif.className} text-lg md:text-xl tracking-[0.15em] uppercase text-neutral-900`}>{cat.label}</h2>
                                        <span className="text-neutral-300 text-xs">{items.length}</span>
                                        <div className="flex-1 h-px bg-neutral-200" />
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                                        {items.map(t => (
                                            <div key={t.id} className={`group ${t.activo ? '' : 'opacity-60'}`}>
                                                <div className="aspect-[3/4] bg-neutral-100 relative overflow-hidden">
                                                    {t.fotos?.[0]
                                                        ? <img src={t.fotos[0]} alt={t.nombre} className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" />
                                                        : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">Sin foto</div>}
                                                    {t.destacado && <span className="absolute top-2 left-2 bg-white/90 text-black text-[8px] font-bold uppercase tracking-[0.2em] px-2 py-1 flex items-center gap-1"><Star size={9} /> Dest.</span>}
                                                    {!t.activo && <span className="absolute top-2 right-2 bg-black/80 text-white text-[8px] font-bold uppercase tracking-[0.2em] px-2 py-1">Oculto</span>}
                                                    <span className="absolute bottom-2 left-2 bg-white/90 text-black text-[8px] font-semibold uppercase tracking-widest px-2 py-0.5">{t.fotos?.length || 0} fotos{t.video_url ? ' · reel' : ''}</span>
                                                </div>
                                                <h3 className="mt-2.5 text-[11px] tracking-[0.15em] uppercase font-semibold truncate">{t.nombre}</h3>
                                                {t.disciplina && <p className="text-[9px] tracking-[0.2em] uppercase text-neutral-400 truncate">{t.disciplina}</p>}
                                                <div className="flex items-center gap-1.5 mt-2.5">
                                                    <button onClick={() => abrirEditar(t)} className="flex-1 border border-neutral-300 hover:border-black py-1.5 text-[9px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1 transition-colors"><Pencil size={11} /> Editar</button>
                                                    <button onClick={() => handleToggle(t)} title={t.activo ? 'Ocultar' : 'Publicar'} className="border border-neutral-300 hover:border-black p-1.5 transition-colors">{t.activo ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                                                    <button onClick={() => handleEliminar(t)} className="border border-neutral-300 hover:border-red-500 hover:text-red-500 p-1.5 transition-colors"><Trash2 size={13} /></button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </section>
                            )
                        })}
                    </div>
                ))}

                {/* MARCAS */}
                {vista === 'marcas' && (
                    marcas.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <p className="text-neutral-400 font-bold uppercase text-xs">No cargaste marcas todavía.</p>
                            <button onClick={abrirNuevaMarca} className="mt-5 bg-black text-white px-5 py-2.5 rounded text-[10px] font-black uppercase tracking-widest hover:bg-neutral-800 transition-colors">+ Cargar la primera</button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {marcas.map(m => (
                                <div key={m.id} className={`border rounded-xl p-4 bg-white ${m.activo ? 'border-neutral-200' : 'border-orange-300 opacity-60'}`}>
                                    <div className="h-16 flex items-center justify-center bg-neutral-50 rounded-lg mb-3 overflow-hidden border border-neutral-100">
                                        <img src={m.logo_url} alt={m.nombre} className="max-h-12 max-w-full object-contain" />
                                    </div>
                                    <p className="text-xs font-bold uppercase truncate text-center">{m.nombre}</p>
                                    <div className="flex items-center gap-1 mt-3">
                                        <button onClick={() => abrirEditarMarca(m)} className="flex-1 bg-neutral-100 hover:bg-neutral-200 py-1.5 text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-1 rounded"><Pencil size={11} /> Editar</button>
                                        <button onClick={() => handleToggleMarca(m)} className="bg-neutral-100 hover:bg-neutral-200 p-1.5 rounded">{m.activo ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                                        <button onClick={() => handleEliminarMarca(m)} className="bg-red-50 hover:bg-red-100 text-red-600 p-1.5 rounded"><Trash2 size={13} /></button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}

                {/* SHOWS */}
                {vista === 'shows' && (
                    shows.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <p className="text-neutral-400 font-bold uppercase text-xs">No cargaste shows todavía.</p>
                            <button onClick={abrirNuevoShow} className="mt-5 bg-black text-white px-5 py-2.5 rounded text-[10px] font-black uppercase tracking-widest hover:bg-neutral-800 transition-colors">+ Cargar el primero</button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {shows.map(s => (
                                <div key={s.id} className={`border rounded-xl overflow-hidden bg-white ${s.activo ? 'border-neutral-200' : 'border-orange-300 opacity-60'}`}>
                                    <div className="aspect-video bg-neutral-100 relative">
                                        {s.portada_url
                                            ? <img src={s.portada_url} alt={s.titulo} className="w-full h-full object-cover" />
                                            : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">{s.video_url ? 'Con video' : 'Sin portada'}</div>}
                                    </div>
                                    <div className="p-4">
                                        <p className="text-sm font-bold uppercase truncate">{s.titulo}</p>
                                        {s.descripcion && <p className="text-[11px] text-neutral-500 line-clamp-2 mt-1">{s.descripcion}</p>}
                                        <div className="flex items-center gap-1 mt-3">
                                            <button onClick={() => abrirEditarShow(s)} className="flex-1 bg-neutral-100 hover:bg-neutral-200 py-1.5 text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-1 rounded"><Pencil size={11} /> Editar</button>
                                            <button onClick={() => handleToggleShow(s)} className="bg-neutral-100 hover:bg-neutral-200 p-1.5 rounded">{s.activo ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                                            <button onClick={() => handleEliminarShow(s)} className="bg-red-50 hover:bg-red-100 text-red-600 p-1.5 rounded"><Trash2 size={13} /></button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}

                {/* OBRAS */}
                {vista === 'obras' && (
                    obraSel ? (
                        <div>
                            <button onClick={() => { setObraSel(null); setPostsObra([]) }} className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-neutral-500 hover:text-black mb-5"><ArrowLeftToLine size={13} /> Volver a obras</button>
                            <div className="flex flex-wrap items-center gap-3 mb-4">
                                <h2 className={`${serif.className} text-xl md:text-2xl tracking-wide`}>{obraSel.titulo}</h2>
                                <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest ${obraSel.activa ? 'bg-green-100 text-green-700' : 'bg-neutral-100 text-neutral-500'}`}>{obraSel.activa ? 'Activa' : 'Cerrada'}</span>
                                <button onClick={() => copiarLinkObra(obraSel.slug)} className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest border border-neutral-300 px-3 py-1.5 rounded hover:border-black transition-colors"><Copy size={12} /> Copiar link</button>
                                <a href={`/talent/obra/${obraSel.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest border border-neutral-300 px-3 py-1.5 rounded hover:border-black transition-colors"><ExternalLink size={12} /> Ver</a>
                            </div>
                            {loadingPostsObra ? (
                                <div className="flex justify-center py-16"><Loader2 className="animate-spin text-neutral-300" size={32} /></div>
                            ) : postsObra.length === 0 ? (
                                <div className="py-16 text-center border-2 border-dashed border-neutral-200 rounded-2xl"><Inbox className="mx-auto mb-3 text-neutral-300" size={32} /><p className="text-neutral-400 font-bold uppercase text-xs">Todavía no hay postulaciones para esta obra.</p></div>
                            ) : (
                                <div className="space-y-2">
                                    {postsObra.map(p => (
                                        <div key={p.id} className={`border rounded-xl p-3 bg-white flex items-center gap-3 ${p.estado === 'descartado' ? 'opacity-50' : p.estado === 'standby' ? 'opacity-75' : 'border-neutral-200'}`}>
                                            <div className="w-12 h-14 rounded-lg overflow-hidden bg-neutral-100 shrink-0">
                                                {p.fotos?.[0] ? <img src={p.fotos[0]} alt={p.nombre} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[8px] uppercase">Sin foto</div>}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-bold truncate">{p.nombre} {p.estado === 'standby' && <span className="text-[9px] text-amber-600 font-black uppercase">· Stand by</span>}{p.estado === 'descartado' && <span className="text-[9px] text-red-600 font-black uppercase">· Descartado</span>}</p>
                                                <p className="text-[10px] text-neutral-400 truncate">{[p.rubro, p.edad ? p.edad + ' años' : null, p.nacionalidad].filter(Boolean).join(' · ')}</p>
                                                <p className="text-[10px] text-neutral-400 truncate">{p.email}{p.telefono ? ' · ' + p.telefono : ''}</p>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                {p.telefono && <a href={`https://wa.me/${String(p.telefono).replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer" title="WhatsApp" className="bg-green-50 hover:bg-green-100 text-green-600 p-1.5 rounded"><MessageCircle size={13} /></a>}
                                                {p.estado === 'descartado'
                                                    ? <button onClick={() => handleEstadoPostObra(p.id, 'pendiente')} title="Recuperar" className="bg-neutral-100 hover:bg-neutral-200 p-1.5 rounded"><Eye size={13} /></button>
                                                    : <button onClick={() => handleEstadoPostObra(p.id, 'descartado')} title="Descartar" className="bg-neutral-100 hover:bg-neutral-200 p-1.5 rounded"><EyeOff size={13} /></button>}
                                                <button onClick={() => handleEliminarPostObra(p.id)} title="Eliminar" className="bg-red-50 hover:bg-red-100 text-red-600 p-1.5 rounded"><Trash2 size={13} /></button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : obras.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <p className="text-neutral-400 font-bold uppercase text-xs">No creaste obras todavía.</p>
                            <button onClick={abrirNuevaObra} className="mt-5 bg-black text-white px-5 py-2.5 rounded text-[10px] font-black uppercase tracking-widest hover:bg-neutral-800 transition-colors">+ Crear la primera</button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {obras.map(o => (
                                <div key={o.id} className={`border rounded-xl overflow-hidden bg-white ${o.activa ? 'border-neutral-200' : 'border-orange-300 opacity-60'}`}>
                                    <div className="aspect-video bg-neutral-100">
                                        {o.flyer_url ? <img src={o.flyer_url} alt={o.titulo} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">{o.video_url ? 'Con video' : 'Sin flyer'}</div>}
                                    </div>
                                    <div className="p-4">
                                        <p className="text-sm font-bold uppercase truncate">{o.titulo}</p>
                                        {o.ubicacion && <p className="text-[10px] text-neutral-400 flex items-center gap-1 mt-0.5"><MapPin size={10} /> {o.ubicacion}</p>}
                                        <div className="flex items-center gap-1 mt-3">
                                            <button onClick={() => abrirPostsObra(o)} className="flex-1 border border-neutral-300 hover:border-black py-1.5 px-2 text-[9px] font-semibold uppercase tracking-widest flex items-center justify-center gap-1 rounded"><Users size={11} /> Postulaciones</button>
                                            <button onClick={() => copiarLinkObra(o.slug)} title="Copiar link" className="border border-neutral-300 hover:border-black p-1.5 rounded"><Link2 size={13} /></button>
                                            <button onClick={() => abrirEditarObra(o)} title="Editar" className="border border-neutral-300 hover:border-black p-1.5 rounded"><Pencil size={13} /></button>
                                            <button onClick={() => handleToggleObra(o)} title={o.activa ? 'Cerrar' : 'Reabrir'} className="border border-neutral-300 hover:border-black p-1.5 rounded">{o.activa ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                                            <button onClick={() => handleEliminarObra(o)} title="Eliminar" className="border border-neutral-300 hover:border-red-500 hover:text-red-500 p-1.5 rounded"><Trash2 size={13} /></button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}

                {/* SOLICITUDES (postulaciones) */}
                {vista === 'solicitudes' && (
                    postulaciones.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <Inbox className="mx-auto mb-3 text-neutral-300" size={32} />
                            <p className="text-neutral-400 font-bold uppercase text-xs">No hay postulaciones por ahora.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                            {postulaciones.map(p => (
                                <button key={p.id} onClick={() => setPostSel(p)} className={`group text-left ${p.estado === 'standby' ? 'opacity-70' : ''}`}>
                                    <div className="aspect-[3/4] bg-neutral-100 relative overflow-hidden">
                                        {p.foto_url
                                            ? <img src={p.foto_url} alt={p.nombre} className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" />
                                            : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">Sin foto</div>}
                                        {p.estado === 'standby'
                                            ? <span className="absolute top-2 right-2 bg-amber-500/90 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1">Stand by</span>
                                            : <span className="absolute top-2 right-2 bg-black/80 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1">Nueva</span>}
                                    </div>
                                    <h3 className="mt-2.5 text-[11px] tracking-[0.15em] uppercase font-semibold truncate">{p.nombre}</h3>
                                    {p.rubro && <p className="text-[9px] tracking-[0.2em] uppercase text-neutral-400 truncate">{p.rubro}</p>}
                                </button>
                            ))}
                        </div>
                    )
                )}

                {/* PERFILES CON CUENTA */}
                {vista === 'perfiles' && (<>
                    <div className="flex justify-end mb-4">
                        <button onClick={abrirCrearCuenta} className="bg-black text-white font-bold uppercase px-5 py-2.5 rounded text-[10px] tracking-widest hover:bg-neutral-800 transition-colors flex items-center gap-2">
                            <Plus size={15} /> Crear cuenta
                        </button>
                    </div>
                    {perfiles.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <Users className="mx-auto mb-3 text-neutral-300" size={32} />
                            <p className="text-neutral-400 font-bold uppercase text-xs">Todavía no hay perfiles registrados.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                            {perfiles.map(p => {
                                const foto = p.foto_primer_plano || p.foto_cuerpo_entero || p.foto_plano_americano || p.foto_artistica || null
                                return (
                                    <button key={p.id} onClick={() => setPerfilSel(p)} className="group text-left">
                                        <div className="aspect-[3/4] bg-neutral-100 relative overflow-hidden">
                                            {foto
                                                ? <img src={foto} alt={p.nombre} className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" />
                                                : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">Sin foto</div>}
                                            {p.aceptado && <span className="absolute top-2 left-2 bg-emerald-600/90 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1">En vitrina</span>}
                                            <span className={`absolute top-2 right-2 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 ${p.acuerdo_aceptado ? 'bg-black/80' : 'bg-amber-500/90'}`}>{p.acuerdo_aceptado ? 'Firmado' : 'Sin firmar'}</span>
                                        </div>
                                        <h3 className="mt-2.5 text-[11px] tracking-[0.15em] uppercase font-semibold truncate">{p.nombre} {p.apellido || ''}</h3>
                                        {(p.talentos?.length) ? <p className="text-[9px] tracking-[0.2em] uppercase text-neutral-400 truncate">{p.talentos.join(' · ')}</p> : null}
                                    </button>
                                )
                            })}
                        </div>
                    )}
                </>)}

                {/* CONTRATACIONES — clientes que pidieron un talento desde la vitrina */}
                {vista === 'contrataciones' && (
                    contrataciones.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <Inbox className="mx-auto mb-3 text-neutral-300" size={32} />
                            <p className="text-neutral-400 font-bold uppercase text-xs">Todavía no llegaron solicitudes de contratación.</p>
                            <p className="text-neutral-400 text-[11px] mt-1">Cuando alguien toque "Solicitar este talento" en la vitrina, aparece acá.</p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {contrataciones.map(c => {
                                const esWa = /^\+?[\d\s()-]{6,}$/.test((c.cliente_contacto || '').trim())
                                const waNum = (c.cliente_contacto || '').replace(/[^\d]/g, '')
                                return (
                                    <div key={c.id} className={`border rounded-xl p-4 ${c.atendido ? 'border-neutral-200 bg-neutral-50 opacity-70' : 'border-black/10 bg-white'}`}>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h3 className="text-sm font-black uppercase tracking-wide truncate">{c.cliente_nombre}</h3>
                                                    {c.cliente_empresa && <span className="text-[10px] uppercase tracking-widest text-neutral-500 bg-neutral-100 px-2 py-0.5 rounded">{c.cliente_empresa}</span>}
                                                    {c.atendido
                                                        ? <span className="text-[9px] font-bold uppercase tracking-widest text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Atendida</span>
                                                        : <span className="text-[9px] font-bold uppercase tracking-widest text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">Nueva</span>}
                                                </div>
                                                <p className="text-[11px] text-neutral-500 mt-1">
                                                    Pide: <span className="font-semibold text-neutral-700">{c.talento_nombre || '—'}</span>
                                                    {' · '}{c.created_at ? new Date(c.created_at).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''}
                                                </p>
                                                <p className="text-xs text-neutral-700 mt-1.5">Contacto: <span className="font-semibold">{c.cliente_contacto}</span></p>
                                                {c.mensaje && <p className="text-xs text-neutral-600 mt-1.5 whitespace-pre-wrap border-l-2 border-neutral-200 pl-2">{c.mensaje}</p>}
                                            </div>
                                            <div className="flex flex-col gap-1.5 shrink-0">
                                                {esWa
                                                    ? <a href={`https://wa.me/${waNum}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-widest px-3 py-2 rounded hover:bg-emerald-700 transition-colors"><MessageCircle size={13} /> WhatsApp</a>
                                                    : <a href={`mailto:${c.cliente_contacto}`} className="flex items-center gap-1.5 bg-black text-white text-[10px] font-bold uppercase tracking-widest px-3 py-2 rounded hover:bg-neutral-800 transition-colors"><ExternalLink size={13} /> Email</a>}
                                                <button disabled={procesandoContr} onClick={() => handleToggleAtendido(c)} className="flex items-center gap-1.5 border border-neutral-300 text-[10px] font-bold uppercase tracking-widest px-3 py-2 rounded hover:bg-neutral-100 transition-colors disabled:opacity-50">
                                                    <Check size={13} /> {c.atendido ? 'Reabrir' : 'Atendida'}
                                                </button>
                                                <button disabled={procesandoContr} onClick={() => handleEliminarContr(c)} className="flex items-center gap-1.5 text-neutral-400 text-[10px] font-bold uppercase tracking-widest px-3 py-2 rounded hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50">
                                                    <Trash2 size={13} /> Eliminar
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )
                )}

                {/* BÚSQUEDAS PERSONALIZADAS */}
                {vista === 'busquedas' && (
                    busquedaSel ? (
                        <div>
                            <button onClick={() => { setBusquedaSel(null); setPostsBusqueda([]) }} className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-neutral-500 hover:text-black mb-5">
                                <ArrowLeftToLine size={13} /> Volver a busquedas
                            </button>
                            <div className="flex flex-wrap items-center gap-3 mb-4">
                                <h2 className={`${serif.className} text-xl md:text-2xl tracking-wide`}>{busquedaSel.titulo}</h2>
                                {busquedaSel.ubicacion && <span className="flex items-center gap-1 text-neutral-400 text-xs"><MapPin size={12} /> {busquedaSel.ubicacion}</span>}
                                <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest ${busquedaSel.activa ? 'bg-green-100 text-green-700' : 'bg-neutral-100 text-neutral-500'}`}>{busquedaSel.activa ? 'Activa' : 'Cerrada'}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mb-6">
                                <button onClick={() => copiarLinkBusqueda(busquedaSel.slug)} className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest border border-neutral-300 px-3 py-1.5 rounded hover:border-black transition-colors"><Copy size={12} /> Link postulación</button>
                                <button onClick={() => copiarLinkSeleccion(busquedaSel.slug)} className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest bg-black text-white px-3 py-1.5 rounded hover:bg-neutral-800 transition-colors"><Share2 size={12} /> Link seleccionadores</button>
                                <a href={`/talent/busqueda/${busquedaSel.slug}/seleccion`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest border border-neutral-300 px-3 py-1.5 rounded hover:border-black transition-colors"><ExternalLink size={12} /> Ver</a>
                                <button onClick={abrirModalAgregar} className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest border border-neutral-900 px-3 py-1.5 rounded hover:bg-neutral-900 hover:text-white transition-colors"><Plus size={12} /> Agregar de Piso 2</button>
                            </div>

                            {loadingPostsBusq ? (
                                <div className="flex justify-center py-16"><Loader2 className="animate-spin text-neutral-300" size={32} /></div>
                            ) : postsBusqueda.length === 0 ? (
                                <div className="py-16 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                                    <Inbox className="mx-auto mb-3 text-neutral-300" size={32} />
                                    <p className="text-neutral-400 font-bold uppercase text-xs">Todavia no hay postulaciones para esta busqueda.</p>
                                </div>
                            ) : (() => {
                                const conteo = {
                                    todas: postsBusqueda.length,
                                    pendiente: postsBusqueda.filter(p => !p.estado || p.estado === 'pendiente').length,
                                    standby: postsBusqueda.filter(p => p.estado === 'standby').length,
                                    descartado: postsBusqueda.filter(p => p.estado === 'descartado').length,
                                }
                                const preselCount = postsBusqueda.filter(p => p.preseleccionado).length
                                const base = filtroPostBusq === 'todas'
                                    ? postsBusqueda
                                    : filtroPostBusq === 'pendiente'
                                        ? postsBusqueda.filter(p => !p.estado || p.estado === 'pendiente')
                                        : postsBusqueda.filter(p => p.estado === filtroPostBusq)
                                const filtrados = soloPresel ? base.filter(p => p.preseleccionado) : base
                                const chips: { key: typeof filtroPostBusq; label: string }[] = [
                                    { key: 'todas', label: 'Todas' },
                                    { key: 'pendiente', label: 'Nuevas' },
                                    { key: 'standby', label: 'Stand by' },
                                    { key: 'descartado', label: 'Descartadas' },
                                ]
                                return (
                                  <>
                                    <div className="flex flex-wrap gap-2 mb-5">
                                        {chips.map(c => (
                                            <button key={c.key} onClick={() => setFiltroPostBusq(c.key)}
                                                className={`text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-full border transition-colors ${filtroPostBusq === c.key ? 'bg-black text-white border-black' : 'border-neutral-300 text-neutral-500 hover:border-black'}`}>
                                                {c.label} <span className="opacity-60">({conteo[c.key]})</span>
                                            </button>
                                        ))}
                                        <button onClick={() => setSoloPresel(v => !v)}
                                            className={`text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1 ${soloPresel ? 'bg-amber-400 text-white border-amber-400' : 'border-amber-300 text-amber-600 hover:border-amber-500'}`}>
                                            <Star size={11} fill="currentColor" /> Preseleccionados <span className="opacity-70">({preselCount})</span>
                                        </button>
                                    </div>
                                    {filtrados.length === 0 ? (
                                        <div className="py-14 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                                            <p className="text-neutral-400 font-bold uppercase text-xs">No hay postulaciones en este filtro.</p>
                                        </div>
                                    ) : (
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                                    {filtrados.map(p => (
                                        <button key={p.id} onClick={() => setPostBusqSel(p)} className={`group text-left ${p.estado === 'descartado' ? 'opacity-40' : p.estado === 'standby' ? 'opacity-70' : ''}`}>
                                            <div className="aspect-[3/4] bg-neutral-100 relative overflow-hidden">
                                                {p.fotos?.[0]
                                                    ? <img src={p.fotos[0]} alt={p.nombre} className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" />
                                                    : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">Sin foto</div>}
                                                <span className={`absolute top-2 right-2 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 ${p.estado === 'standby' ? 'bg-amber-500/90' : p.estado === 'descartado' ? 'bg-red-500/80' : 'bg-black/80'}`}>
                                                    {p.estado === 'standby' ? 'Stand by' : p.estado === 'descartado' ? 'Descartado' : 'Nueva'}
                                                </span>
                                                <span className="absolute top-2 left-2 bg-white/90 text-black text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 rounded-full">#{String(p.id).replace(/-/g, '').slice(0, 4).toUpperCase()}</span>
                                                {p.preseleccionado && <span className="absolute bottom-2 left-2 bg-amber-400 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 rounded-full flex items-center gap-1"><Star size={9} fill="currentColor" /> Preselec.</span>}
                                                {p.contacto_liberado && <span className="absolute bottom-2 right-2 bg-emerald-500 text-white text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 rounded-full">Contacto ✓</span>}
                                            </div>
                                            <h3 className="mt-2.5 text-[11px] tracking-[0.15em] uppercase font-semibold truncate">{p.nombre}</h3>
                                            {p.rubro && <p className="text-[9px] tracking-[0.2em] uppercase text-neutral-400 truncate">{p.rubro}</p>}
                                            <p className="text-[9px] text-neutral-400 truncate">{p.email || 'Agregado desde Piso 2'}</p>
                                        </button>
                                    ))}
                                </div>
                                    )}
                                  </>
                                )
                              })()}
                        </div>
                    ) : busquedas.length === 0 ? (
                        <div className="py-20 text-center border-2 border-dashed border-neutral-200 rounded-2xl">
                            <Search className="mx-auto mb-3 text-neutral-300" size={32} />
                            <p className="text-neutral-400 font-bold uppercase text-xs">No creaste busquedas todavia.</p>
                            <p className="text-neutral-400 text-xs mt-1">Crea una busqueda personalizada y comparte el link.</p>
                            <button onClick={abrirNuevaBusqueda} className="mt-5 bg-black text-white px-5 py-2.5 rounded text-[10px] font-black uppercase tracking-widest hover:bg-neutral-800 transition-colors">+ Crear la primera</button>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {busquedas.map(b => (
                                <div key={b.id} className={`border rounded-xl p-5 bg-white ${b.activa ? 'border-neutral-200' : 'border-orange-300 opacity-60'}`}>
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 mb-1">
                                                <h3 className="text-sm font-bold uppercase tracking-widest truncate">{b.titulo}</h3>
                                                {b.activa
                                                    ? <span className="text-[8px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest bg-green-100 text-green-700 shrink-0">Activa</span>
                                                    : <span className="text-[8px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest bg-neutral-100 text-neutral-500 shrink-0">Cerrada</span>}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-3 text-[10px] text-neutral-400">
                                                {b.ubicacion && <span className="flex items-center gap-1"><MapPin size={10} /> {b.ubicacion}</span>}
                                                {b.fecha_limite && <span className="flex items-center gap-1"><CalendarDays size={10} /> Hasta {new Date(b.fecha_limite + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}</span>}
                                                {b.categoria && b.categoria !== 'todos' && <span className="capitalize">{b.categoria}</span>}
                                            </div>
                                            {b.descripcion && <p className="text-xs text-neutral-500 mt-2 line-clamp-2">{b.descripcion}</p>}
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button onClick={() => abrirPostsBusqueda(b)} className="border border-neutral-300 hover:border-black py-1.5 px-3 text-[9px] font-semibold uppercase tracking-[0.15em] flex items-center gap-1 transition-colors rounded"><Users size={11} /> Ver postulaciones</button>
                                            <button onClick={() => copiarLinkBusqueda(b.slug)} title="Copiar link de postulación" className="border border-neutral-300 hover:border-black p-1.5 rounded transition-colors"><Link2 size={13} /></button>
                                            <button onClick={() => copiarLinkSeleccion(b.slug)} title="Copiar link para seleccionadores (anónimo)" className="border border-neutral-300 hover:border-black p-1.5 rounded transition-colors"><Share2 size={13} /></button>
                                            <button onClick={() => abrirEditarBusqueda(b)} title="Editar" className="border border-neutral-300 hover:border-black p-1.5 rounded transition-colors"><Pencil size={13} /></button>
                                            <button onClick={() => handleToggleBusqueda(b)} title={b.activa ? 'Cerrar' : 'Reabrir'} className="border border-neutral-300 hover:border-black p-1.5 rounded transition-colors">{b.activa ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                                            <button onClick={() => handleEliminarBusqueda(b)} title="Eliminar" className="border border-neutral-300 hover:border-red-500 hover:text-red-500 p-1.5 rounded transition-colors"><Trash2 size={13} /></button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                )}
            </div>
            </div>

            {/* MODAL DETALLE POSTULACIÓN BÚSQUEDA */}
            {postBusqSel && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => !procesandoPostBusq && setPostBusqSel(null)}>
                    <div className="bg-white w-full max-w-2xl rounded-2xl overflow-hidden relative max-h-[90vh] flex flex-col md:flex-row" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setPostBusqSel(null)} className="absolute top-4 right-4 z-10 bg-white/80 rounded-full p-1 text-neutral-500 hover:text-black"><X size={20} /></button>

                        <div className="md:w-2/5 bg-neutral-100 shrink-0 flex flex-col">
                            {(() => {
                                const fotos: string[] = postBusqSel.fotos || []
                                if (!fotos.length) return <div className="w-full h-56 md:h-full flex items-center justify-center text-neutral-300 text-xs uppercase tracking-widest">Sin foto</div>
                                return (<>
                                    <img src={fotos[0]} alt={postBusqSel.nombre} className="w-full h-56 md:flex-1 object-cover" />
                                    {fotos.length > 1 && (
                                        <div className="flex gap-1 p-1 bg-neutral-200">
                                            {fotos.slice(1).map((u: string, i: number) => <img key={i} src={u} alt="" className="flex-1 h-16 object-cover" />)}
                                        </div>
                                    )}
                                </>)
                            })()}
                        </div>

                        <div className="flex-1 p-6 md:p-8 overflow-y-auto">
                            <p className="text-[9px] font-bold tracking-[0.3em] uppercase text-neutral-400 mb-1">
                                {postBusqSel.rubro || 'Sin rubro'}
                                {postBusqSel.estado === 'standby' ? ' · Stand by' : postBusqSel.estado === 'descartado' ? ' · Descartado' : ''}
                            </p>
                            <h3 className={`${serif.className} text-2xl md:text-3xl tracking-wide mb-2`}>{postBusqSel.nombre}</h3>
                            {postBusqSel.preseleccionado && <p className="mb-4 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-3 py-1"><Star size={12} fill="currentColor" /> Preseleccionado por los seleccionadores</p>}

                            <div className="flex flex-wrap gap-4 text-xs text-neutral-600 mb-2">
                                {postBusqSel.sexo && <span><b className="text-neutral-900">{postBusqSel.sexo === 'varones' ? 'Masculino' : 'Femenino'}</b></span>}
                                {postBusqSel.edad && <span>Edad: <b className="text-neutral-900">{postBusqSel.edad}</b></span>}
                                {postBusqSel.altura && <span>Altura: <b className="text-neutral-900">{postBusqSel.altura} cm</b></span>}
                                {postBusqSel.nacionalidad && <span>Nacionalidad: <b className="text-neutral-900">{postBusqSel.nacionalidad}</b></span>}
                            </div>
                            <div className="flex flex-wrap gap-4 text-xs text-neutral-600 mb-3">
                                {postBusqSel.email
                                    ? <span>Email: <b className="text-neutral-900">{postBusqSel.email}</b></span>
                                    : <span className="text-neutral-400 italic">Agregado desde Piso 2 · sin datos de contacto</span>}
                                {postBusqSel.telefono && <span>Tel: <b className="text-neutral-900">{postBusqSel.telefono}</b></span>}
                            </div>
                            {postBusqSel.telefono && (
                                <a href={`https://wa.me/${String(postBusqSel.telefono).replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer"
                                    className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 transition-colors mb-4">
                                    <MessageCircle size={14} /> Contactar por WhatsApp
                                </a>
                            )}

                            {(postBusqSel.email || postBusqSel.telefono) && (
                                <div className="mb-4">
                                    <button disabled={procesandoPostBusq} onClick={() => handleLiberarContacto(postBusqSel.id, !postBusqSel.contacto_liberado)}
                                        className={`w-full inline-flex items-center justify-center gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] px-4 py-2.5 rounded transition-colors disabled:opacity-40 ${postBusqSel.contacto_liberado ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-amber-400 text-white hover:bg-amber-500'}`}>
                                        {postBusqSel.contacto_liberado
                                            ? <><EyeOff size={14} /> Ocultar contacto a los seleccionadores</>
                                            : <><Star size={14} fill="currentColor" /> Liberar contacto a los seleccionadores</>}
                                    </button>
                                    <p className="text-[10px] text-neutral-400 mt-1.5 text-center">{postBusqSel.contacto_liberado ? 'Las chicas ven el email y teléfono en el link de selección.' : 'Al liberar, las chicas verán el contacto para avanzar.'}</p>
                                </div>
                            )}

                            {postBusqSel.descripcion && <p className="text-sm text-neutral-600 leading-relaxed mb-4 whitespace-pre-line">{postBusqSel.descripcion}</p>}

                            {postBusqSel.videos?.length > 0 && (
                                <div className="flex flex-wrap gap-2 mb-6">
                                    {postBusqSel.videos.map((v: string, i: number) => (
                                        <a key={i} href={v} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.15em] uppercase border border-neutral-300 px-4 py-2 hover:border-black transition-colors">
                                            <Play size={13} /> Video {postBusqSel.videos.length > 1 ? i + 1 : ''}
                                        </a>
                                    ))}
                                </div>
                            )}

                            {postBusqSel.perfil?.acuerdo_aceptado && (
                                <div className="border border-emerald-200 bg-emerald-50 rounded-xl p-3 mb-4">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 mb-1.5 flex items-center gap-1"><FileSignature size={12} /> Acuerdo firmado</p>
                                    <p className="text-[11px] text-neutral-600">Versión: <b>{postBusqSel.perfil.acuerdo_version === 'residente' ? 'Residente Argentina' : 'No residente'}</b></p>
                                    <p className="text-[11px] text-neutral-600">Aclaración: <b>{postBusqSel.perfil.firma_aclaracion}</b> · DNI: <b>{postBusqSel.perfil.firma_dni}</b></p>
                                    {postBusqSel.perfil.representante_nombre && <p className="text-[11px] text-neutral-600">Rep. legal: <b>{postBusqSel.perfil.representante_nombre}</b> · DNI {postBusqSel.perfil.representante_dni}</p>}
                                    {postBusqSel.perfil.firma_fecha && <p className="text-[11px] text-neutral-500">{new Date(postBusqSel.perfil.firma_fecha).toLocaleString('es-AR')}{postBusqSel.perfil.firma_ubicacion ? ' · ' + postBusqSel.perfil.firma_ubicacion : ''}</p>}
                                    <div className="flex gap-4 mt-2">
                                        {postBusqSel.perfil.firma_url && <a href={postBusqSel.perfil.firma_url} target="_blank" rel="noreferrer" className="text-[10px] font-semibold uppercase tracking-widest underline text-emerald-700">Ver firma</a>}
                                        <a href={postBusqSel.perfil.acuerdo_version === 'residente' ? '/acuerdos/acuerdo-residente-argentina.pdf' : '/acuerdos/acuerdo-no-residente.pdf'} target="_blank" rel="noreferrer" className="text-[10px] font-semibold uppercase tracking-widest underline text-emerald-700">Ver acuerdo</a>
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-col gap-2 border-t border-neutral-200 pt-5 mt-2">
                                <button disabled={procesandoPostBusq} onClick={() => handleAceptarPostBusq(postBusqSel.id)} className="w-full bg-neutral-900 text-white font-semibold uppercase tracking-[0.15em] text-xs py-3 hover:bg-black transition-colors disabled:opacity-40 flex items-center justify-center gap-2">
                                    {procesandoPostBusq ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />} Aceptar y pasar a la vitrina
                                </button>
                                <div className="flex gap-2">
                                    <button disabled={procesandoPostBusq} onClick={() => handleEstadoPostBusq(postBusqSel.id, postBusqSel.estado === 'standby' ? 'pendiente' : 'standby')} className="flex-1 border border-neutral-300 hover:border-black py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                        <PauseCircle size={14} /> {postBusqSel.estado === 'standby' ? 'Quitar stand by' : 'Stand by'}
                                    </button>
                                    {postBusqSel.estado === 'descartado' ? (
                                        <button disabled={procesandoPostBusq} onClick={() => handleEstadoPostBusq(postBusqSel.id, 'pendiente')} className="flex-1 border border-neutral-300 hover:border-green-600 hover:text-green-600 py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                            <Eye size={14} /> Recuperar
                                        </button>
                                    ) : (
                                        <button disabled={procesandoPostBusq} onClick={() => handleEstadoPostBusq(postBusqSel.id, 'descartado')} className="flex-1 border border-neutral-300 hover:border-orange-500 hover:text-orange-500 py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                            <EyeOff size={14} /> Descartar
                                        </button>
                                    )}
                                </div>
                                <button disabled={procesandoPostBusq} onClick={() => handleEliminarPostBusq(postBusqSel.id)} className="border border-neutral-300 hover:border-red-500 hover:text-red-500 py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                    <Trash2 size={14} /> Eliminar
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL AGREGAR TALENTO EXISTENTE A LA BÚSQUEDA */}
            {modalAgregar && busquedaSel && (
                <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => setModalAgregar(false)}>
                    <div className="bg-white w-full max-w-2xl rounded-2xl p-6 md:p-8 relative my-8 max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalAgregar(false)} className="absolute top-5 right-5 text-neutral-400 hover:text-black"><X size={20} /></button>
                        <h3 className={`${serif.className} text-2xl tracking-wide mb-1 flex items-center gap-2`}><Plus size={18} /> Agregar a "{busquedaSel.titulo}"</h3>
                        <p className="text-xs text-neutral-500 mb-5">Elegí un talento de la vitrina o de las postulaciones generales para sumarlo a esta búsqueda.</p>

                        <input value={buscarPool} onChange={e => setBuscarPool(e.target.value)} placeholder="Buscar por nombre o rubro…" className={`${inputCls} mb-4`} />

                        {loadingPool ? (
                            <div className="flex justify-center py-16"><Loader2 className="animate-spin text-neutral-300" size={28} /></div>
                        ) : (() => {
                            const q = buscarPool.trim().toLowerCase()
                            const lista = poolTalentos.filter(t => !q || (t.nombre || '').toLowerCase().includes(q) || (t.rubro || '').toLowerCase().includes(q))
                            if (lista.length === 0) return <p className="text-center text-neutral-400 text-xs uppercase tracking-widest py-12">Sin resultados.</p>
                            return (
                                <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
                                    {lista.map(t => (
                                        <div key={`${t.origen}-${t.refId}`} className="flex items-center gap-3 border border-neutral-200 rounded-xl p-2.5">
                                            <div className="w-12 h-14 rounded-lg overflow-hidden bg-neutral-100 shrink-0">
                                                {t.fotos?.[0]
                                                    ? <img src={t.fotos[0]} alt={t.nombre} className="w-full h-full object-cover" />
                                                    : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[8px] uppercase">Sin foto</div>}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-semibold truncate">{t.nombre}</p>
                                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                    {t.rubro && <span className="text-[9px] uppercase tracking-widest text-neutral-400 truncate">{t.rubro}</span>}
                                                    <span className={`text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded-full ${t.origen === 'vitrina' ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-500'}`}>{t.origen === 'vitrina' ? 'Vitrina' : 'Postulación'}</span>
                                                    {t.nacionalidad && <span className="text-[9px] text-neutral-400">{t.nacionalidad}</span>}
                                                </div>
                                            </div>
                                            <button disabled={agregandoRef === t.refId} onClick={() => handleAgregarTalento(t)}
                                                className="shrink-0 bg-neutral-900 text-white text-[10px] font-bold uppercase tracking-widest px-3 py-2 rounded hover:bg-black transition-colors disabled:opacity-40 flex items-center gap-1.5">
                                                {agregandoRef === t.refId ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Agregar
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )
                        })()}
                    </div>
                </div>
            )}

            {/* MODAL CREAR/EDITAR BÚSQUEDA */}
            {modalBusqueda && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => !guardandoBusqueda && setModalBusqueda(false)}>
                    <div className="bg-white w-full max-w-lg rounded-2xl p-6 md:p-8 relative max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalBusqueda(false)} className="absolute top-5 right-5 text-neutral-400 hover:text-black"><X size={20} /></button>
                        <h3 className={`${serif.className} text-2xl tracking-wide mb-6 flex items-center gap-2`}><Search size={18} /> {busquedaForm.id ? 'Editar busqueda' : 'Nueva busqueda'}</h3>

                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Titulo *</label>
                                <input value={busquedaForm.titulo} onChange={e => setBusquedaForm({ ...busquedaForm, titulo: e.target.value })} placeholder="Ej: Bailarines para Dubai" className={inputCls} />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Descripcion</label>
                                <textarea value={busquedaForm.descripcion} onChange={e => setBusquedaForm({ ...busquedaForm, descripcion: e.target.value })} className={`${inputCls} min-h-[80px] resize-none`} placeholder="Detalle de la busqueda, tipo de trabajo, etc." />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Requisitos</label>
                                <textarea value={busquedaForm.requisitos} onChange={e => setBusquedaForm({ ...busquedaForm, requisitos: e.target.value })} className={`${inputCls} min-h-[80px] resize-none`} placeholder="Edad, altura, experiencia, idiomas, etc." />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Ubicacion</label>
                                    <input value={busquedaForm.ubicacion} onChange={e => setBusquedaForm({ ...busquedaForm, ubicacion: e.target.value })} placeholder="Ej: Dubai, Crucero, Buenos Aires" className={inputCls} />
                                </div>
                                <div>
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Categoria</label>
                                    <select value={busquedaForm.categoria} onChange={e => setBusquedaForm({ ...busquedaForm, categoria: e.target.value })} className={inputCls}>
                                        <option value="">Todos</option>
                                        <option value="mujeres">Mujeres</option>
                                        <option value="varones">Varones</option>
                                    </select>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Fecha limite (opcional)</label>
                                    <input type="date" value={busquedaForm.fecha_limite} onChange={e => setBusquedaForm({ ...busquedaForm, fecha_limite: e.target.value })} className={inputCls} />
                                </div>
                                <div className="flex items-end pb-1">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={busquedaForm.activa} onChange={e => setBusquedaForm({ ...busquedaForm, activa: e.target.checked })} className="accent-black w-4 h-4" />
                                        <span className="text-[10px] font-black uppercase tracking-widest">Activa (recibe postulaciones)</span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-3 mt-8">
                            <button onClick={handleGuardarBusqueda} disabled={guardandoBusqueda} className="flex-1 bg-black text-white font-bold uppercase py-4 text-xs tracking-widest hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">{guardandoBusqueda ? <Loader2 size={16} className="animate-spin" /> : 'Guardar'}</button>
                            <button onClick={() => setModalBusqueda(false)} className="border border-neutral-300 px-6 font-bold uppercase text-xs tracking-widest hover:bg-neutral-100">Cancelar</button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL DETALLE POSTULACIÓN */}
            {postSel && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => !procesandoPost && setPostSel(null)}>
                    <div className="bg-white w-full max-w-2xl rounded-2xl overflow-hidden relative max-h-[90vh] flex flex-col md:flex-row" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setPostSel(null)} className="absolute top-4 right-4 z-10 bg-white/80 rounded-full p-1 text-neutral-500 hover:text-black"><X size={20} /></button>

                        <div className="md:w-2/5 bg-neutral-100 shrink-0 flex flex-col">
                            {(() => {
                                const fotos: string[] = (postSel.fotos && postSel.fotos.length) ? postSel.fotos : (postSel.foto_url ? [postSel.foto_url] : [])
                                if (!fotos.length) return <div className="w-full h-56 md:h-full flex items-center justify-center text-neutral-300 text-xs uppercase tracking-widest">Sin foto</div>
                                return (<>
                                    <img onClick={() => abrirLbPost(postSel, fotos[0])} src={fotos[0]} alt={postSel.nombre} className="w-full h-56 md:flex-1 object-cover cursor-pointer hover:opacity-90 transition-opacity" title="Ampliar" />
                                    {fotos.length > 1 && (
                                        <div className="flex gap-1 p-1 bg-neutral-200">
                                            {fotos.slice(1).map((u, i) => <img key={i} onClick={() => abrirLbPost(postSel, u)} src={u} alt="" className="flex-1 h-16 object-cover cursor-pointer hover:opacity-80" title="Ampliar" />)}
                                        </div>
                                    )}
                                </>)
                            })()}
                        </div>

                        <div className="flex-1 p-6 md:p-8 overflow-y-auto">
                            <p className="text-[9px] font-bold tracking-[0.3em] uppercase text-neutral-400 mb-1">{postSel.rubro || 'Sin rubro'}{postSel.estado === 'standby' ? ' · Stand by' : ''}</p>
                            <h3 className={`${serif.className} text-2xl md:text-3xl tracking-wide mb-4`}>{postSel.nombre}</h3>

                            <div className="flex flex-wrap gap-4 text-xs text-neutral-600 mb-4">
                                <span><b className="text-neutral-900">{postSel.sexo === 'varones' ? 'Masculino' : 'Femenino'}</b></span>
                                {postSel.edad && <span>Edad: <b className="text-neutral-900">{postSel.edad}</b></span>}
                                {postSel.altura && <span>Altura: <b className="text-neutral-900">{postSel.altura} cm</b></span>}
                                {postSel.nacionalidad && <span>Nacionalidad: <b className="text-neutral-900">{postSel.nacionalidad}</b></span>}
                            </div>

                            {postSel.telefono && (
                                <a href={`https://wa.me/${String(postSel.telefono).replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer"
                                    className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 transition-colors mb-4">
                                    <MessageCircle size={14} /> Contactar por WhatsApp
                                </a>
                            )}

                            {postSel.descripcion && <p className="text-sm text-neutral-600 leading-relaxed mb-4 whitespace-pre-line">{postSel.descripcion}</p>}

                            {(() => {
                                const videos: string[] = (postSel.videos && postSel.videos.length) ? postSel.videos : (postSel.video_url ? [postSel.video_url] : [])
                                if (!videos.length) return null
                                return (
                                    <div className="flex flex-wrap gap-2 mb-6">
                                        {videos.map((v, i) => esVideoArchivo(v)
                                            ? <button key={i} onClick={() => abrirLbPost(postSel, v)} className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.15em] uppercase border border-neutral-300 px-4 py-2 hover:border-black transition-colors">
                                                <Play size={13} /> Video {videos.length > 1 ? i + 1 : ''}
                                            </button>
                                            : <a key={i} href={v} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.15em] uppercase border border-neutral-300 px-4 py-2 hover:border-black transition-colors">
                                                <Play size={13} /> Abrir video {videos.length > 1 ? i + 1 : ''}
                                            </a>)}
                                    </div>
                                )
                            })()}

                            <div className="flex flex-col gap-2 border-t border-neutral-200 pt-5 mt-2">
                                <button disabled={procesandoPost} onClick={() => handleAceptarPost(postSel.id)} className="w-full bg-neutral-900 text-white font-semibold uppercase tracking-[0.15em] text-xs py-3 hover:bg-black transition-colors disabled:opacity-40 flex items-center justify-center gap-2">
                                    {procesandoPost ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />} Aceptar y pasar a la vitrina
                                </button>
                                <div className="flex gap-2">
                                    <button disabled={procesandoPost} onClick={() => handleStandbyPost(postSel)} className="flex-1 border border-neutral-300 hover:border-black py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                        <PauseCircle size={14} /> {postSel.estado === 'standby' ? 'Quitar stand by' : 'Stand by'}
                                    </button>
                                    <button disabled={procesandoPost} onClick={() => handleEliminarPost(postSel.id)} className="flex-1 border border-neutral-300 hover:border-red-500 hover:text-red-500 py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                        <Trash2 size={14} /> Eliminar
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* DETALLE DE PERFIL CON CUENTA */}
            {perfilSel && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => !procesandoPerfil && setPerfilSel(null)}>
                    <div className="bg-white w-full max-w-2xl rounded-2xl overflow-hidden relative max-h-[90vh] flex flex-col md:flex-row" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setPerfilSel(null)} className="absolute top-4 right-4 z-10 bg-white/80 rounded-full p-1 text-neutral-500 hover:text-black"><X size={20} /></button>

                        {(() => {
                            const fotosP: string[] = [perfilSel.foto_primer_plano, perfilSel.foto_cuerpo_entero, perfilSel.foto_plano_americano, perfilSel.foto_artistica, ...(perfilSel.fotos_extra || [])].filter(Boolean)
                            const videos: string[] = (perfilSel.videos || []).filter(Boolean)
                            return (
                                <>
                                    <div className="md:w-2/5 bg-neutral-100 shrink-0 flex flex-col">
                                        {fotosP.length === 0
                                            ? <div className="w-full h-56 md:h-full flex items-center justify-center text-neutral-300 text-xs uppercase tracking-widest">Sin foto</div>
                                            : (<>
                                                <a href={fotosP[0]} target="_blank" rel="noreferrer"><img src={fotosP[0]} alt={perfilSel.nombre} className="w-full h-56 md:flex-1 object-cover cursor-pointer hover:opacity-90 transition-opacity" title="Abrir" /></a>
                                                {fotosP.length > 1 && (
                                                    <div className="flex gap-1 p-1 bg-neutral-200">
                                                        {fotosP.slice(1).map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer" className="flex-1"><img src={u} alt="" className="w-full h-16 object-cover cursor-pointer hover:opacity-80" title="Abrir" /></a>)}
                                                    </div>
                                                )}
                                            </>)}
                                    </div>

                                    <div className="flex-1 p-6 md:p-8 overflow-y-auto">
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className={`text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 text-white ${perfilSel.acuerdo_aceptado ? 'bg-emerald-600' : 'bg-amber-500'}`}>{perfilSel.acuerdo_aceptado ? 'Contrato firmado' : 'Sin firmar'}</span>
                                            {perfilSel.aceptado && <span className="text-[8px] font-bold uppercase tracking-[0.15em] px-2 py-1 bg-black text-white">En vitrina</span>}
                                        </div>
                                        <h3 className={`${serif.className} text-2xl md:text-3xl tracking-wide`}>{perfilSel.nombre} {perfilSel.apellido || ''}</h3>
                                        <p className="text-xs text-neutral-400 mb-4">{perfilSel.email}</p>

                                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600 mb-4">
                                            {perfilSel.sexo && <span><b className="text-neutral-900">{perfilSel.sexo === 'varones' ? 'Masculino' : 'Femenino'}</b></span>}
                                            {perfilSel.edad != null && <span>Edad: <b className="text-neutral-900">{perfilSel.edad}</b></span>}
                                            {perfilSel.altura && <span>Altura: <b className="text-neutral-900">{perfilSel.altura} cm</b></span>}
                                            {perfilSel.instagram && <span>IG: <b className="text-neutral-900">{perfilSel.instagram}</b></span>}
                                        </div>
                                        {(perfilSel.talentos?.length) ? <p className="text-[11px] tracking-[0.15em] uppercase text-neutral-500 mb-3">{perfilSel.talentos.join(' · ')}</p> : null}

                                        {perfilSel.telefono && (
                                            <a href={`https://wa.me/${String(perfilSel.telefono).replace(/[^0-9]/g, '')}`} target="_blank" rel="noreferrer"
                                                className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.15em] bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 transition-colors mb-4">
                                                <MessageCircle size={14} /> WhatsApp
                                            </a>
                                        )}

                                        {videos.length > 0 && (
                                            <div className="flex flex-wrap gap-2 mb-4">
                                                {videos.map((v, i) => <a key={i} href={v} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.15em] uppercase border border-neutral-300 px-4 py-2 hover:border-black transition-colors"><Play size={13} /> Video {videos.length > 1 ? i + 1 : ''}</a>)}
                                            </div>
                                        )}

                                        {/* Acuerdo firmado */}
                                        {perfilSel.acuerdo_aceptado ? (
                                            <div className="border border-neutral-200 rounded-lg p-3 mb-4">
                                                <p className="text-[9px] font-bold tracking-[0.2em] uppercase text-neutral-400 mb-2 flex items-center gap-1.5"><FileSignature size={12} /> Acuerdo de inscripción firmado</p>
                                                {perfilSel.firma_url && <a href={perfilSel.firma_url} target="_blank" rel="noreferrer"><img src={perfilSel.firma_url} alt="Firma" className="h-16 bg-white border border-neutral-200 rounded" /></a>}
                                                <p className="text-[11px] text-neutral-600 mt-2">{perfilSel.firma_aclaracion || ''}{perfilSel.firma_dni ? ` · DNI ${perfilSel.firma_dni}` : ''}{perfilSel.firma_fecha ? ` · ${new Date(perfilSel.firma_fecha).toLocaleDateString('es-AR')}` : ''}</p>
                                            </div>
                                        ) : (
                                            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">El talento todavía no firmó el acuerdo. No se puede publicar en la vitrina hasta que firme.</p>
                                        )}

                                        <div className="flex flex-col gap-2 border-t border-neutral-200 pt-5 mt-2">
                                            <button disabled={procesandoPerfil || !perfilSel.acuerdo_aceptado} onClick={() => handleToggleAceptado(perfilSel)}
                                                className={`w-full font-semibold uppercase tracking-[0.15em] text-xs py-3 transition-colors disabled:opacity-40 flex items-center justify-center gap-2 ${perfilSel.aceptado ? 'border border-neutral-300 hover:border-black' : 'bg-neutral-900 text-white hover:bg-black'}`}>
                                                {procesandoPerfil ? <Loader2 size={14} className="animate-spin" /> : (perfilSel.aceptado ? <EyeOff size={15} /> : <Eye size={15} />)}
                                                {perfilSel.aceptado ? 'Ocultar de la vitrina' : 'Publicar en la vitrina'}
                                            </button>
                                            <button disabled={procesandoPerfil} onClick={() => handleToggleDisponible(perfilSel)}
                                                className={`w-full font-semibold uppercase tracking-[0.15em] text-xs py-2.5 transition-colors disabled:opacity-40 flex items-center justify-center gap-2 ${perfilSel.disponible !== false ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'border border-neutral-300 hover:border-black text-neutral-600'}`}>
                                                {perfilSel.disponible !== false ? 'Disponible ahora ✓ (tocá para marcar no disponible)' : 'No disponible — marcar disponible'}
                                            </button>
                                            <button disabled={procesandoPerfil} onClick={() => handleEliminarPerfil(perfilSel.id)} className="w-full border border-neutral-300 hover:border-red-500 hover:text-red-500 py-2.5 text-[11px] font-semibold uppercase tracking-[0.15em] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40">
                                                <Trash2 size={14} /> Eliminar perfil
                                            </button>
                                        </div>
                                    </div>
                                </>
                            )
                        })()}
                    </div>
                </div>
            )}

            {/* CREAR CUENTA DE TALENTO (a mano) */}
            {modalCrearCuenta && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={() => !creandoCuenta && setModalCrearCuenta(false)}>
                    <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden relative p-7" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalCrearCuenta(false)} className="absolute top-4 right-4 text-neutral-400 hover:text-black"><X size={20} /></button>

                        {credsNuevas ? (
                            <div>
                                <div className="flex items-center gap-2 mb-3"><Check size={20} className="text-emerald-600" /><h3 className={`${serif.className} text-xl tracking-wide`}>Cuenta creada</h3></div>
                                {credsNuevas.reusado && <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 mb-3">Se reutilizó el perfil que ya existía con ese email (mantiene sus fotos y datos).</p>}
                                <p className="text-xs text-neutral-500 mb-3">Pasale estos datos a la persona. <b>La contraseña no se vuelve a mostrar</b>, así que copiala ahora.</p>
                                <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-4 text-sm space-y-1.5">
                                    <p><span className="text-neutral-400 text-[11px] uppercase tracking-widest">Usuario</span><br /><b className="break-all">{credsNuevas.email}</b></p>
                                    <p><span className="text-neutral-400 text-[11px] uppercase tracking-widest">Contraseña</span><br /><b className="font-mono text-base tracking-wider">{credsNuevas.password}</b></p>
                                </div>
                                <button onClick={copiarCreds} className="w-full mt-4 bg-neutral-900 text-white font-semibold uppercase tracking-[0.15em] text-xs py-3 hover:bg-black transition-colors flex items-center justify-center gap-2"><Copy size={14} /> Copiar para enviar</button>
                                <button onClick={() => setModalCrearCuenta(false)} className="w-full mt-2 text-[11px] uppercase tracking-widest text-neutral-400 hover:text-black py-2">Cerrar</button>
                            </div>
                        ) : (
                            <div>
                                <h3 className={`${serif.className} text-xl tracking-wide mb-1`}>Crear cuenta de talento</h3>
                                <p className="text-xs text-neutral-500 mb-5">Si la persona ya se postuló antes con este email, se reutiliza su perfil. Generamos una contraseña para pasarle.</p>
                                <div className="space-y-3">
                                    <div><label className="text-[10px] font-semibold tracking-[0.15em] uppercase text-neutral-500 block mb-1.5">Email *</label><input type="email" value={crearForm.email} onChange={e => setCrearForm(f => ({ ...f, email: e.target.value }))} className={inputCls} placeholder="persona@email.com" /></div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div><label className="text-[10px] font-semibold tracking-[0.15em] uppercase text-neutral-500 block mb-1.5">Nombre</label><input value={crearForm.nombre} onChange={e => setCrearForm(f => ({ ...f, nombre: e.target.value }))} className={inputCls} placeholder="Nombre" /></div>
                                        <div><label className="text-[10px] font-semibold tracking-[0.15em] uppercase text-neutral-500 block mb-1.5">Apellido</label><input value={crearForm.apellido} onChange={e => setCrearForm(f => ({ ...f, apellido: e.target.value }))} className={inputCls} placeholder="Apellido" /></div>
                                    </div>
                                    <p className="text-[10px] text-neutral-400">El nombre es obligatorio para cuentas nuevas. Si se reutiliza un perfil existente, podés dejarlo vacío.</p>
                                </div>
                                <button onClick={handleCrearCuenta} disabled={creandoCuenta} className="w-full mt-5 bg-neutral-900 text-white font-semibold uppercase tracking-[0.15em] text-xs py-3.5 hover:bg-black transition-colors disabled:opacity-40 flex items-center justify-center gap-2">
                                    {creandoCuenta ? <Loader2 size={14} className="animate-spin" /> : <Plus size={15} />} Crear y generar contraseña
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {lb && <Lightbox items={lb.items} index={lb.index} onIndex={i => setLb(v => v ? { ...v, index: i } : v)} onClose={() => setLb(null)} />}

            {/* MODAL MARCA */}
            {modalMarca && (
                <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => !guardandoMarca && setModalMarca(false)}>
                    <div className="bg-white w-full max-w-md my-8 rounded-2xl p-6 md:p-8 relative" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalMarca(false)} className="absolute top-5 right-5 text-neutral-400 hover:text-black"><X size={20} /></button>
                        <h3 className={`${serif.className} text-2xl tracking-wide mb-6`}>{marcaForm.id ? 'Editar marca' : 'Nueva marca'}</h3>
                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Nombre *</label>
                                <input value={marcaForm.nombre} onChange={e => setMarcaForm({ ...marcaForm, nombre: e.target.value })} className={inputCls} />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 flex items-center justify-between"><span>Logo *</span>{subiendoLogo && <span className="text-neutral-400 normal-case flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> subiendo…</span>}</label>
                                <div className="mt-2 flex items-center gap-3">
                                    <div className="h-20 w-20 bg-neutral-50 border border-neutral-200 rounded-lg flex items-center justify-center overflow-hidden shrink-0">
                                        {marcaForm.logo_url ? <img src={marcaForm.logo_url} alt="" className="max-h-16 max-w-full object-contain" /> : <span className="text-neutral-300 text-[9px] uppercase">sin logo</span>}
                                    </div>
                                    <label className="flex-1 border-2 border-dashed border-neutral-300 rounded-lg py-4 flex flex-col items-center justify-center cursor-pointer hover:border-black text-neutral-400 hover:text-black">
                                        <Upload size={16} /><span className="text-[9px] uppercase mt-1">Subir logo</span>
                                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => handleLogo(e.target.files)} />
                                    </label>
                                </div>
                                <p className="text-[9px] text-neutral-400 mt-1">Ideal PNG con fondo transparente.</p>
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Link (opcional)</label>
                                <input type="url" value={marcaForm.link} onChange={e => setMarcaForm({ ...marcaForm, link: e.target.value })} placeholder="https://…" className={inputCls} />
                                <p className="text-[9px] text-neutral-400 mt-1">Al tocar el logo en la vitrina, lleva acá.</p>
                            </div>
                            <div className="flex items-center gap-5">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input type="checkbox" checked={marcaForm.activo} onChange={e => setMarcaForm({ ...marcaForm, activo: e.target.checked })} className="accent-black w-4 h-4" />
                                    <span className="text-[10px] font-black uppercase tracking-widest">Visible</span>
                                </label>
                                <div className="flex items-center gap-2 ml-auto">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Orden</span>
                                    <input type="number" value={marcaForm.orden} onChange={e => setMarcaForm({ ...marcaForm, orden: Number(e.target.value) })} className="w-16 bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-black" />
                                </div>
                            </div>
                        </div>
                        <div className="flex gap-3 mt-8">
                            <button onClick={handleGuardarMarca} disabled={guardandoMarca || subiendoLogo} className="flex-1 bg-black text-white font-bold uppercase py-4 text-xs tracking-widest hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">{guardandoMarca ? <Loader2 size={16} className="animate-spin" /> : 'Guardar'}</button>
                            <button onClick={() => setModalMarca(false)} className="border border-neutral-300 px-6 font-bold uppercase text-xs tracking-widest hover:bg-neutral-100">Cancelar</button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL SHOW */}
            {modalShow && (
                <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => !guardandoShow && setModalShow(false)}>
                    <div className="bg-white w-full max-w-lg my-8 rounded-2xl p-6 md:p-8 relative max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalShow(false)} className="absolute top-5 right-5 text-neutral-400 hover:text-black"><X size={20} /></button>
                        <h3 className={`${serif.className} text-2xl tracking-wide mb-6`}>{showForm.id ? 'Editar show' : 'Nuevo show'}</h3>
                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Título *</label>
                                <input value={showForm.titulo} onChange={e => setShowForm({ ...showForm, titulo: e.target.value })} placeholder="Ej: Cascanueces 2026" className={inputCls} />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Descripción</label>
                                <textarea value={showForm.descripcion} onChange={e => setShowForm({ ...showForm, descripcion: e.target.value })} className={`${inputCls} min-h-[80px] resize-none`} placeholder="Breve descripción del show" />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Link del video resumen</label>
                                <input type="url" value={showForm.video_url} onChange={e => setShowForm({ ...showForm, video_url: e.target.value })} placeholder="YouTube o Vimeo (se muestra embebido)" className={inputCls} />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 flex items-center justify-between"><span>Portada (opcional)</span>{subiendoPortada && <span className="text-neutral-400 normal-case flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> subiendo…</span>}</label>
                                <div className="mt-2 flex items-center gap-3">
                                    <div className="w-28 aspect-video rounded-lg overflow-hidden bg-neutral-100 border border-neutral-200 flex items-center justify-center shrink-0">
                                        {showForm.portada_url ? <img src={showForm.portada_url} alt="" className="w-full h-full object-cover" /> : <span className="text-neutral-300 text-[9px] uppercase">sin portada</span>}
                                    </div>
                                    <label className="flex-1 border border-dashed border-neutral-300 rounded-lg py-3 text-center text-[10px] uppercase tracking-widest font-semibold text-neutral-500 cursor-pointer hover:border-neutral-900 transition-colors">
                                        Subir imagen
                                        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => handlePortada(e.target.files)} />
                                    </label>
                                </div>
                                <p className="text-[9px] text-neutral-400 mt-1">Si el video es de YouTube/Vimeo, la portada es opcional (se muestra el reproductor).</p>
                            </div>
                            <div className="flex items-center justify-between pt-1">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input type="checkbox" checked={showForm.activo} onChange={e => setShowForm({ ...showForm, activo: e.target.checked })} className="accent-black w-4 h-4" />
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Visible en la web</span>
                                </label>
                                <div className="flex items-center gap-2">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Orden</span>
                                    <input type="number" value={showForm.orden} onChange={e => setShowForm({ ...showForm, orden: Number(e.target.value) })} className="w-16 bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-black" />
                                </div>
                            </div>
                        </div>
                        <div className="flex gap-3 mt-8">
                            <button onClick={handleGuardarShow} disabled={guardandoShow || subiendoPortada} className="flex-1 bg-black text-white font-bold uppercase py-4 text-xs tracking-widest hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">{guardandoShow ? <Loader2 size={16} className="animate-spin" /> : 'Guardar'}</button>
                            <button onClick={() => setModalShow(false)} className="border border-neutral-300 px-6 font-bold uppercase text-xs tracking-widest hover:bg-neutral-100">Cancelar</button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL OBRA */}
            {modalObra && (
                <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => !guardandoObra && setModalObra(false)}>
                    <div className="bg-white w-full max-w-lg my-8 rounded-2xl p-6 md:p-8 relative max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalObra(false)} className="absolute top-5 right-5 text-neutral-400 hover:text-black"><X size={20} /></button>
                        <h3 className={`${serif.className} text-2xl tracking-wide mb-6`}>{obraForm.id ? 'Editar obra' : 'Nueva obra'}</h3>
                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Título *</label>
                                <input value={obraForm.titulo} onChange={e => setObraForm({ ...obraForm, titulo: e.target.value })} placeholder="Ej: Casting obra 'Raíces'" className={inputCls} />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Descripción</label>
                                <textarea value={obraForm.descripcion} onChange={e => setObraForm({ ...obraForm, descripcion: e.target.value })} className={`${inputCls} min-h-[70px] resize-none`} placeholder="De qué se trata la obra / convocatoria" />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Requisitos</label>
                                <textarea value={obraForm.requisitos} onChange={e => setObraForm({ ...obraForm, requisitos: e.target.value })} className={`${inputCls} min-h-[70px] resize-none`} placeholder="Edad, disciplina, experiencia, disponibilidad..." />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 flex items-center justify-between"><span>Flyer (imagen)</span>{subiendoFlyer && <span className="text-neutral-400 normal-case flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> subiendo…</span>}</label>
                                <div className="mt-2 flex items-center gap-3">
                                    <div className="w-28 aspect-video rounded-lg overflow-hidden bg-neutral-100 border border-neutral-200 flex items-center justify-center shrink-0">
                                        {obraForm.flyer_url ? <img src={obraForm.flyer_url} alt="" className="w-full h-full object-cover" /> : <span className="text-neutral-300 text-[9px] uppercase">sin flyer</span>}
                                    </div>
                                    <label className="flex-1 border border-dashed border-neutral-300 rounded-lg py-3 text-center text-[10px] uppercase tracking-widest font-semibold text-neutral-500 cursor-pointer hover:border-neutral-900 transition-colors">
                                        Subir flyer
                                        <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => handleFlyer(e.target.files)} />
                                    </label>
                                </div>
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 flex items-center justify-between"><span>Video (opcional)</span>{subiendoVideo && <span className="text-neutral-400 normal-case flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> subiendo…</span>}</label>
                                <input type="url" value={obraForm.video_url} onChange={e => setObraForm({ ...obraForm, video_url: e.target.value })} placeholder="Pegá un link de YouTube/Vimeo…" className={inputCls} />
                                <div className="flex items-center gap-2 mt-2">
                                    <span className="text-[9px] text-neutral-400 uppercase tracking-widest">o</span>
                                    <label className="flex-1 border border-dashed border-neutral-300 rounded-lg py-2.5 text-center text-[10px] uppercase tracking-widest font-semibold text-neutral-500 cursor-pointer hover:border-neutral-900 transition-colors">
                                        Subir video corto (máx. 50 MB)
                                        <input type="file" accept="video/*" className="hidden" onChange={e => handleVideoObra(e.target.files)} />
                                    </label>
                                    {obraForm.video_url && <button type="button" onClick={() => setObraForm({ ...obraForm, video_url: '' })} className="text-neutral-400 hover:text-black" title="Quitar video"><X size={16} /></button>}
                                </div>
                                {obraForm.video_url && /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(obraForm.video_url) && (
                                    <video src={obraForm.video_url} controls className="w-full mt-2 rounded-lg border border-neutral-200 max-h-40 bg-black" />
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Ubicación</label>
                                    <input value={obraForm.ubicacion} onChange={e => setObraForm({ ...obraForm, ubicacion: e.target.value })} placeholder="Ej: Buenos Aires" className={inputCls} />
                                </div>
                                <div>
                                    <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Fecha límite</label>
                                    <input type="date" value={obraForm.fecha_limite} onChange={e => setObraForm({ ...obraForm, fecha_limite: e.target.value })} className={inputCls} />
                                </div>
                            </div>
                            <label className="flex items-center gap-2 cursor-pointer pt-1">
                                <input type="checkbox" checked={obraForm.activa} onChange={e => setObraForm({ ...obraForm, activa: e.target.checked })} className="accent-black w-4 h-4" />
                                <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Activa (visible y recibe postulaciones)</span>
                            </label>
                        </div>
                        <div className="flex gap-3 mt-8">
                            <button onClick={handleGuardarObra} disabled={guardandoObra || subiendoFlyer} className="flex-1 bg-black text-white font-bold uppercase py-4 text-xs tracking-widest hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">{guardandoObra ? <Loader2 size={16} className="animate-spin" /> : 'Guardar'}</button>
                            <button onClick={() => setModalObra(false)} className="border border-neutral-300 px-6 font-bold uppercase text-xs tracking-widest hover:bg-neutral-100">Cancelar</button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL TALENTO */}
            {modalOpen && (
                <div className="fixed inset-0 z-50 flex items-start md:items-center justify-center bg-black/40 backdrop-blur-sm p-4 overflow-y-auto" onClick={() => !guardando && setModalOpen(false)}>
                    <div className="bg-white w-full max-w-2xl my-8 rounded-2xl p-6 md:p-8 relative" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setModalOpen(false)} className="absolute top-5 right-5 text-neutral-400 hover:text-black"><X size={20} /></button>
                        <h3 className={`${serif.className} text-2xl tracking-wide mb-6 flex items-center gap-2`}><Sparkles size={18} /> {form.id ? 'Editar talento' : 'Nuevo talento'}</h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Nombre *</label>
                                <input value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} className={inputCls} />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Categoría *</label>
                                <select value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value as any })} className={inputCls}>
                                    {CATS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                                </select>
                            </div>
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">{form.categoria === 'obras' ? 'Disciplina' : 'Disciplinas (podés elegir varias)'}</label>
                                {form.categoria === 'obras' ? (
                                    <input value={form.disciplina} onChange={e => setForm({ ...form, disciplina: e.target.value })} placeholder="Ej: Danza-teatro, Espectáculo…" className={inputCls} />
                                ) : (
                                    <div className="flex flex-wrap gap-2 mt-2">
                                        {[...DISCIPLINAS, ...discSeleccionadas.filter(d => !DISCIPLINAS.includes(d))].map(d => {
                                            const on = discSeleccionadas.includes(d)
                                            return (
                                                <button key={d} type="button" onClick={() => toggleDisciplina(d)} className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest border transition-all ${on ? 'bg-black text-white border-black' : 'bg-white text-neutral-500 border-neutral-300 hover:border-black hover:text-black'}`}>
                                                    {d}
                                                </button>
                                            )
                                        })}
                                    </div>
                                )}
                            </div>
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Bio</label>
                                <textarea value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} className={`${inputCls} min-h-[90px] resize-none`} />
                            </div>
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Videos / Reels (hasta 3 links)</label>
                                <div className="space-y-2 mt-1">
                                    {[0, 1, 2].map(i => (
                                        <input key={i} value={form.videos[i] || ''} onChange={e => setForm(f => ({ ...f, videos: f.videos.map((v, idx) => idx === i ? e.target.value : v) }))} placeholder={i === 0 ? 'https://youtu.be/… o https://vimeo.com/…' : 'Otro link (opcional)'} className={inputCls} />
                                    ))}
                                </div>
                            </div>

                            {/* FOTOS */}
                            <div className="md:col-span-2">
                                <label className="text-[10px] font-bold uppercase tracking-widest text-neutral-500 flex items-center justify-between">
                                    <span>Fotos (la 1ª es la portada)</span>
                                    {subiendoFoto && <span className="text-neutral-400 normal-case flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> subiendo…</span>}
                                </label>
                                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-2">
                                    {form.fotos.map((f, i) => (
                                        <div key={i} className="relative aspect-square bg-neutral-100 rounded-lg overflow-hidden group">
                                            <img src={f} alt="" className="w-full h-full object-cover" />
                                            {i === 0 && <span className="absolute top-1 left-1 bg-black text-white text-[7px] font-black uppercase px-1 rounded">Portada</span>}
                                            <button onClick={() => quitarFoto(i)} className="absolute top-1 right-1 bg-white/90 text-black p-0.5 rounded opacity-0 group-hover:opacity-100"><X size={11} /></button>
                                            {i !== 0 && <button onClick={() => moverPrimera(i)} title="Hacer portada" className="absolute bottom-1 left-1 bg-white/90 text-black p-0.5 rounded opacity-0 group-hover:opacity-100"><ArrowLeftToLine size={10} /></button>}
                                        </div>
                                    ))}
                                    <label className="aspect-square border-2 border-dashed border-neutral-300 rounded-lg flex flex-col items-center justify-center cursor-pointer hover:border-black text-neutral-400 hover:text-black transition-colors">
                                        <Upload size={16} />
                                        <span className="text-[8px] uppercase mt-1">Subir</span>
                                        <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={e => handleFotos(e.target.files)} />
                                    </label>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-5 md:col-span-2 pt-2">
                                <label className="flex items-center gap-2 cursor-pointer" title="Máximo 5 destacados (fila top de la home)">
                                    <input
                                        type="checkbox"
                                        checked={form.destacado}
                                        onChange={e => {
                                            const yaDestacados = talentos.filter(t => t.destacado && t.id !== form.id).length
                                            if (e.target.checked && yaDestacados >= 5) { toast.error('Ya hay 5 destacados (el máximo). Quitá uno primero.'); return }
                                            setForm({ ...form, destacado: e.target.checked })
                                        }}
                                        className="accent-black w-4 h-4"
                                    />
                                    <span className="text-[10px] font-black uppercase tracking-widest">Destacado <span className="text-neutral-400 normal-case tracking-normal">(máx 5)</span></span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input type="checkbox" checked={form.activo} onChange={e => setForm({ ...form, activo: e.target.checked })} className="accent-black w-4 h-4" />
                                    <span className="text-[10px] font-black uppercase tracking-widest">Publicado (visible)</span>
                                </label>
                                <div className="flex items-center gap-2 ml-auto">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">Orden</span>
                                    <input type="number" value={form.orden} onChange={e => setForm({ ...form, orden: Number(e.target.value) })} className="w-16 bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-black" />
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-3 mt-8">
                            <button onClick={handleGuardar} disabled={guardando || subiendoFoto} className="flex-1 bg-black text-white font-bold uppercase py-4 text-xs tracking-widest hover:bg-neutral-800 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
                                {guardando ? <Loader2 size={16} className="animate-spin" /> : 'Guardar'}
                            </button>
                            <button onClick={() => setModalOpen(false)} className="border border-neutral-300 px-6 font-bold uppercase text-xs tracking-widest hover:bg-neutral-100">Cancelar</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
