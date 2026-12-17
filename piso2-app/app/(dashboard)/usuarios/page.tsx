'use client'

import { createClient } from '@/utils/supabase/client'
import { useState, Suspense, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { optimizeImage } from '@/utils/optimizeImage'
import useSWR from 'swr'
import {
    Search, Filter, User, Shield, Briefcase, GraduationCap,
    MessageSquare, Save, Loader2, Tag, X, Phone, UserPlus, Lock, ShieldAlert, CreditCard, Calendar,
    Wallet, Trophy, Star, Snowflake, UsersRound, Percent, Camera, IdCard, Mail, Activity, TrendingUp,
    Eye, History, ShoppingCart, Smartphone, ChevronDown, ChevronUp, Package, KeyRound, Settings2, Library, Repeat, Trash2, DollarSign, Theater, Landmark, Ticket, RefreshCw
} from 'lucide-react'
import { toast, Toaster } from 'sonner'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { useCash } from '@/context/CashContext'

import {
    cambiarRolAction,
    cambiarLigaAction,
    guardarPerfilAction,
    asignarPackAction,
    cobrarLigaAction,
    cobrarCompaniaAction,
    ajustarCreditosAction,
    getPacksAmpliablesAction,
    ampliarPackAction,
    cambiarPackAction,
    eliminarUsuarioCompletoAction,
    resetearAccesoAction,
    generarLinkRecuperacionAction,
    toggleCuraduriaAction,
    toggleEventosGestionAction
} from '@/app/actions/usuarios'
import { toggleFinanzasAction } from '@/app/actions/libro-admin'

import type { Producto, CompaniaBasica, UsuarioDirectorio } from './types'
import { fetcher } from './fetcher'

function UsuariosContent() {
    const [supabase] = useState(() => createClient())
    const searchParams = useSearchParams()
    const router = useRouter()

    const { userRole, userId, isLoading: loadingContext } = useCash()

    const [roleFilter, setRoleFilter] = useState(searchParams.get('ver') || 'todos')
    const [interestFilter, setInterestFilter] = useState('')
    const [statusFilter, setStatusFilter] = useState('todos')
    const [searchTerm, setSearchTerm] = useState('')

    const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false)
    const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false)
    const [isPackModalOpen, setIsPackModalOpen] = useState<boolean>(false)
    const [isCobroLigaOpen, setIsCobroLigaOpen] = useState<boolean>(false)
    const [isCobroCompaniaOpen, setIsCobroCompaniaOpen] = useState<boolean>(false)

    const [isAjustarCreditosOpen, setIsAjustarCreditosOpen] = useState(false)
    const [creditosForm, setCreditosForm] = useState({
        regulares: 0,
        especiales: 0,
        pases: [] as { referencia: string, cantidad: number }[]
    })
    const [nuevoPaseSelect, setNuevoPaseSelect] = useState('')
    const [ajustandoCreditos, setAjustandoCreditos] = useState(false)

    const [uploadingAvatar, setUploadingAvatar] = useState(false)

    const [selectedUser, setSelectedUser] = useState<UsuarioDirectorio | null>(null)
    const [cambiandoRolId, setCambiandoRolId] = useState<string | null>(null)
    const [cambiandoLigaId, setCambiandoLigaId] = useState<string | null>(null)
    const [assigningPack, setAssigningPack] = useState<boolean>(false)
    const [creating, setCreating] = useState<boolean>(false)

    const [userStats, setUserStats] = useState<any>(null)
    const [loadingStats, setLoadingStats] = useState(false)

    const [historialPagos, setHistorialPagos] = useState<any[]>([])
    const [loadingPagos, setLoadingPagos] = useState(false)
    const [mostrarMasPagos, setMostrarMasPagos] = useState(false)

    // 🚀 ESTADOS PARA EL HISTORIAL DE CLASES
    const [historialClases, setHistorialClases] = useState<any[]>([])
    const [loadingClases, setLoadingClases] = useState(false)

    const [ligaStatsRango, setLigaStatsRango] = useState('mes')
    const [ligaStats, setLigaStats] = useState<any>(null)
    const [loadingLigaStats, setLoadingLigaStats] = useState(false)

    const [cobroLigaForm, setCobroLigaForm] = useState({ monto: '', metodo: 'efectivo' })
    const [cobroCompaniaForm, setCobroCompaniaForm] = useState({ monto: '', metodo: 'efectivo', companiaId: '' })

    const [editForm, setEditForm] = useState({ obs: '', intereses_ritmos: [] as string[], becaLiga: 0, becaCompania: 0, llaves_acceso: [] as string[] })

    const [createForm, setCreateForm] = useState({ nombre: '', email: '', dni: '', telefono: '', rol: 'alumno' })
    const [packForm, setPackForm] = useState({ packId: '', monto: '', metodo: 'efectivo' })

    // Ampliar pack (suelta o pack chico -> pack más grande)
    const [convertOpen, setConvertOpen] = useState(false)
    const [sueltas, setSueltas] = useState<any[]>([])   // packs ampliables del alumno
    const [loadingSueltas, setLoadingSueltas] = useState(false)
    const [convertForm, setConvertForm] = useState<{ packId: string; productoId: string; monto: string; metodo: string }>({ packId: '', productoId: '', monto: '', metodo: 'efectivo' })
    const [convirtiendo, setConvirtiendo] = useState(false)

    // Cambiar pack (corrección: compró el pack equivocado) — a cualquier producto, sin cobrar
    const [cambiarOpen, setCambiarOpen] = useState(false)
    const [cambiarForm, setCambiarForm] = useState<{ packId: string; productoId: string }>({ packId: '', productoId: '' })
    const [cambiando, setCambiando] = useState(false)

    const { data, error, isLoading, mutate } = useSWR('usuarios_completo', fetcher, { revalidateOnFocus: false })

    useEffect(() => {
        if (error) toast.error('Error al cargar directorio. Revisá tu conexión.')
    }, [error])

    const users = data?.usuarios || []
    const ritmosDisponibles = data?.ritmos || []
    const productos = data?.productos || []
    const listadoCompaniasMaestro = data?.todasLasCompanias || []

    const filteredUsers = users.filter((u: UsuarioDirectorio) => {
        let matchesRole = true
        if (roleFilter === 'staff' && userRole !== 'admin') return false
        if (roleFilter === 'staff') matchesRole = u.rol === 'admin' || u.rol === 'recepcion' || u.rol === 'auxiliar' || u.rol === 'coordinador' || u.rol === 'curador'
        else if (roleFilter !== 'todos') matchesRole = u.rol === roleFilter
        else if (userRole !== 'admin' && (u.rol === 'admin' || u.rol === 'recepcion' || u.rol === 'auxiliar')) matchesRole = false

        const term = searchTerm.toLowerCase()
        const matchesSearch = (u.nombre_completo?.toLowerCase().includes(term) || false) || (u.email.toLowerCase().includes(term))

        let matchesInterest = true
        if ((roleFilter === 'alumno' || roleFilter === 'todos') && interestFilter) {
            matchesInterest = u.intereses_procesados.includes(String(interestFilter))
        }

        let matchesStatus = true
        if ((roleFilter === 'alumno' || roleFilter === 'todos')) {
            if (statusFilter === 'frios') matchesStatus = u.is_frio
            if (statusFilter === 'activos') matchesStatus = !u.is_frio
        }

        return matchesRole && matchesSearch && matchesInterest && matchesStatus
    })

    const getRitmoNombre = (id: string | number): string => {
        const ritmo = ritmosDisponibles.find(r => String(r.id) === String(id))
        return ritmo ? ritmo.nombre : 'Desconocido'
    }

    const cambiarRol = async (usuarioId: string, nuevoRol: string) => {
        if (!['admin', 'recepcion'].includes(userRole as string)) return toast.error('No tienes permisos')
        setCambiandoRolId(usuarioId)
        const response = await cambiarRolAction(usuarioId, nuevoRol)
        if (response.success) { toast.success('Rol actualizado'); mutate() }
        else { toast.error(response.error) }
        setCambiandoRolId(null)
    }

    const [borrandoId, setBorrandoId] = useState<string | null>(null)
    const eliminarUsuario = async (usuarioId: string, nombre: string) => {
        if (userRole !== 'admin') return toast.error('Solo un admin puede eliminar usuarios')
        if (!confirm(`¿Eliminar el usuario "${nombre}"?\n\nUsalo solo para duplicados/vacíos. No se puede deshacer.`)) return
        setBorrandoId(usuarioId)
        const response = await eliminarUsuarioCompletoAction(usuarioId)
        if (response.success) { toast.success('Usuario eliminado'); mutate() }
        else toast.error(response.error || 'No se pudo eliminar')
        setBorrandoId(null)
    }

    const [finanzasId, setFinanzasId] = useState<string | null>(null)
    const toggleFinanzas = async (usuarioId: string, actual: boolean, nombre: string) => {
        if (userRole !== 'admin') return toast.error('Solo un admin puede dar este acceso')
        const nuevo = !actual
        if (nuevo && !confirm(`Dar acceso al LIBRO DE ADMINISTRACIÓN a "${nombre}"?\n\nVa a poder ver y cargar ingresos/egresos (info privada de caja).`)) return
        setFinanzasId(usuarioId)
        const response = await toggleFinanzasAction(usuarioId, nuevo)
        if (response.success) { toast.success(nuevo ? 'Acceso a Administración dado' : 'Acceso a Administración quitado'); mutate() }
        else toast.error(response.error || 'No se pudo')
        setFinanzasId(null)
    }

    const [reseteandoId, setReseteandoId] = useState<string | null>(null)
    const resetearAcceso = async (u: any) => {
        if (userRole !== 'admin') return toast.error('Solo un admin puede resetear el acceso')
        const nombre = u.nombre_completo || u.email || 'usuario'
        const emailActual = u.email || ''
        const nuevoEmail = prompt(`Email de ${nombre}\n\nCorregilo si está mal (o dejalo igual). Con este mail va a entrar y recuperar la clave:`, emailActual)
        if (nuevoEmail === null) return // canceló
        const cambioEmail = nuevoEmail.trim() && nuevoEmail.trim().toLowerCase() !== emailActual.toLowerCase()

        const conLink = confirm(`¿Cómo querés resetear la clave de ${nombre}?\n\nACEPTAR: generar un LINK para que ponga su propia clave (se lo pasás por WhatsApp).\nCANCELAR: ponerle vos una contraseña TEMPORAL.`)
        setReseteandoId(u.id)
        try {
            if (conLink) {
                if (cambioEmail) {
                    const re = await resetearAccesoAction(u.id, { nuevoEmail: nuevoEmail.trim() })
                    if (!re.success) { toast.error(re.error || 'No se pudo corregir el email'); return }
                }
                const r = await generarLinkRecuperacionAction(u.id)
                if (r.success && r.link) { toast.success('Link generado'); prompt('Pasale ESTE link al profe. IMPORTANTE: que lo abra en SU celular/navegador, o en una ventana de incógnito — nunca en un navegador donde ya hay otra cuenta abierta:', r.link) }
                else toast.error(r.error || 'No se pudo generar el link')
            } else {
                const pass = prompt('Contraseña temporal (mínimo 6 caracteres). El profe la cambia después en Mi Perfil:')
                if (!pass) return
                const r = await resetearAccesoAction(u.id, { nuevoEmail: cambioEmail ? nuevoEmail.trim() : undefined, nuevaPassword: pass })
                if (r.success) { alert(`✅ Listo.\n\nEmail: ${cambioEmail ? nuevoEmail.trim() : emailActual}\nContraseña temporal: ${pass}\n\nPasásela al profe y que la cambie en Mi Perfil.`); mutate() }
                else toast.error(r.error || 'No se pudo resetear')
            }
        } finally { setReseteandoId(null) }
    }

    const [curaduriaId, setCuraduriaId] = useState<string | null>(null)
    const toggleCuraduria = async (u: any) => {
        if (userRole !== 'admin') return toast.error('Solo un admin puede dar este acceso')
        const nuevo = !u.acceso_curaduria
        setCuraduriaId(u.id)
        const response = await toggleCuraduriaAction(u.id, nuevo)
        if (response.success) { toast.success(nuevo ? 'Acceso a Curaduría dado' : 'Acceso a Curaduría quitado'); mutate() }
        else toast.error(response.error || 'No se pudo')
        setCuraduriaId(null)
    }

    const [eventosGestionId, setEventosGestionId] = useState<string | null>(null)
    const toggleEventosGestion = async (u: any) => {
        if (userRole !== 'admin') return toast.error('Solo un admin puede dar este acceso')
        const nuevo = !u.eventos_gestion
        setEventosGestionId(u.id)
        const response = await toggleEventosGestionAction(u.id, nuevo)
        if (response.success) { toast.success(nuevo ? 'Gestión de Eventos dada' : 'Gestión de Eventos quitada'); mutate() }
        else toast.error(response.error || 'No se pudo')
        setEventosGestionId(null)
    }

    const cambiarNivelLiga = async (usuarioId: string, nuevoNivel: number | null) => {
        if (!['admin', 'recepcion'].includes(userRole as string)) return toast.error('No tienes permisos')
        setCambiandoLigaId(usuarioId)
        const response = await cambiarLigaAction(usuarioId, nuevoNivel)
        if (response.success) { toast.success('Nivel de liga actualizado'); mutate() }
        else { toast.error(response.error) }
        setCambiandoLigaId(null)
    }

    const handleCreateUser = async (e: React.FormEvent) => {
        e.preventDefault()
        setCreating(true)
        try {
            const res = await fetch('/api/admin/create-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: createForm.email, password: createForm.dni, nombre: createForm.nombre, rol: createForm.rol, telefono: createForm.telefono })
            })
            const dataRes = await res.json()
            if (!res.ok) throw new Error(dataRes.error || 'Error al crear')

            toast.success(`Usuario creado correctamente`)
            setIsCreateOpen(false)
            setCreateForm({ nombre: '', email: '', dni: '', telefono: '', rol: 'alumno' })
            mutate()
        } catch (error: unknown) {
            if (error instanceof Error) toast.error(error.message)
            else toast.error('Error desconocido')
        } finally {
            setCreating(false)
        }
    }

    const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>, userId: string) => {
        const file = e.target.files?.[0]
        if (!file) return
        setUploadingAvatar(true)
        try {
            const fileToUpload = await optimizeImage(file, { maxDim: 512 })
            const fileExt = fileToUpload.name.split('.').pop()
            const fileName = `${userId}-${Math.random()}.${fileExt}`
            const { error: uploadError } = await supabase.storage.from('avatars').upload(fileName, fileToUpload)
            if (uploadError) throw uploadError

            const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(fileName)
            const { error: updateError } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId)
            if (updateError) throw updateError

            toast.success('Foto de perfil actualizada')
            mutate()
            if (selectedUser && selectedUser.id === userId) {
                setSelectedUser({ ...selectedUser, avatar_url: publicUrl })
            }
        } catch (err: any) {
            toast.error(err.message || 'Error al subir foto')
        } finally {
            setUploadingAvatar(false)
        }
    }

    const fetchLigaStats = async (userId: string, rango: string) => {
        setLoadingLigaStats(true)
        const { data } = await supabase.rpc('get_metricas_liga', { p_user_id: userId, p_rango: rango })
        if (data) setLigaStats(data)
        setLoadingLigaStats(false)
    }

    const handleLigaRangoChange = (newRango: string) => {
        if (!selectedUser) return
        setLigaStatsRango(newRango)
        fetchLigaStats(selectedUser.id, newRango)
    }

    const openDetailModal = async (user: UsuarioDirectorio) => {
        setSelectedUser(user)
        setUserStats(null)
        setLigaStats(null)
        setHistorialPagos([])
        setHistorialClases([]) // 🚀 Reiniciamos el estado
        setMostrarMasPagos(false)
        setEditForm({
            obs: user.staff_observations || '',
            intereses_ritmos: user.intereses_procesados || [],
            becaLiga: user.porcentaje_beca_liga || 0,
            becaCompania: user.porcentaje_beca_compania || 0,
            llaves_acceso: user.permisos_grupos || []
        })
        setIsDetailOpen(true)
        setLoadingStats(true)
        setLoadingPagos(true)
        setLoadingClases(true) // 🚀 Activamos el loader

        try {
            const { data: stats, error } = await supabase.rpc('get_user_metrics_v2', { p_id: user.id, p_role: user.rol })
            if (!error && stats) setUserStats(stats);

            if (user.rol === 'alumno' && (user.nivel_liga === 1 || user.nivel_liga === 2 || user.nivel_liga === '1' || user.nivel_liga === '2')) {
                setLigaStatsRango('mes')
                fetchLigaStats(user.id, 'mes')
            }

            // 🚀 BÚSQUEDA DE LAS ÚLTIMAS 10 CLASES
            if (user.rol === 'alumno') {
                const { data: inscData } = await supabase
                    .from('inscripciones')
                    .select('id, presente, estado_asistencia, created_at, clase:clases(nombre, inicio)')
                    .eq('user_id', user.id)
                    .order('created_at', { ascending: false })
                    .limit(10);

                if (inscData) {
                    // Las ordenamos por la fecha de la clase para que queden perfectas cronológicamente
                    const sortedInsc = inscData.sort((a: any, b: any) => {
                        const dateA = Array.isArray(a.clase) ? a.clase[0]?.inicio : a.clase?.inicio;
                        const dateB = Array.isArray(b.clase) ? b.clase[0]?.inicio : b.clase?.inicio;
                        const timeA = dateA ? new Date(dateA).getTime() : 0;
                        const timeB = dateB ? new Date(dateB).getTime() : 0;
                        return timeB - timeA;
                    });
                    setHistorialClases(sortedInsc);
                }
            }

            const nombreBusqueda = user.nombre_completo ? user.nombre_completo.trim() : '';
            let todosLosPagos: any[] = [];

            const { data: packsPagos } = await supabase
                .from('alumno_packs')
                .select('id, monto_abonado, precio_total, fecha_compra, tipo_clase, producto:productos(nombre)')
                .eq('user_id', user.id)
                .order('fecha_compra', { ascending: false })
                .limit(15)

            if (packsPagos) {
                const mapeadosPacks = packsPagos.map((p: any) => {
                    const abonado = Number(p.monto_abonado) || 0
                    const total = Number(p.precio_total ?? p.monto_abonado) || 0
                    const deuda = Math.max(0, total - abonado)
                    const nombreProd = Array.isArray(p.producto) ? p.producto[0]?.nombre : p.producto?.nombre
                    return {
                        id: `pack-${p.id}`,
                        concepto: nombreProd || (p.tipo_clase === 'exclusivo' ? 'Pase Exclusivo' : `Pack de Clases (${p.tipo_clase})`),
                        monto: p.monto_abonado,
                        metodo_pago: 'Sistema',
                        created_at: p.fecha_compra,
                        tipo: 'ingreso',
                        source: 'pack',
                        // Estado de pago del pack, para ver si saldó el adeuda de un vistazo.
                        total_pack: total,
                        deuda_pack: deuda,
                        saldado: deuda <= 0
                    }
                })
                todosLosPagos = [...todosLosPagos, ...mapeadosPacks];
            }

            if (nombreBusqueda) {
                const partes = nombreBusqueda.split(' ');
                const nombreCorto = partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1]}` : nombreBusqueda;

                const { data: movs } = await supabase
                    .from('caja_movimientos')
                    .select('id, concepto, monto, metodo_pago, created_at, tipo')
                    .ilike('concepto', `%${nombreCorto}%`)
                    .order('created_at', { ascending: false })
                    .limit(15)

                if (movs) {
                    const mapeadosCaja = movs.map((m: any) => ({ ...m, source: 'recepcion' }))
                    todosLosPagos = [...todosLosPagos, ...mapeadosCaja];
                }
            }

            const { data: ligaPagos } = await supabase
                .from('liga_pagos')
                .select('id, mes, anio, monto, metodo_pago, created_at')
                .eq('alumno_id', user.id)
                .order('created_at', { ascending: false })
                .limit(15)

            if (ligaPagos) {
                const mapeadosLiga = ligaPagos.map((p: any) => ({
                    id: `liga-${p.id}`,
                    concepto: `Cuota La Liga - Mes ${p.mes}/${p.anio}`,
                    monto: p.monto,
                    metodo_pago: p.metodo_pago,
                    created_at: p.created_at,
                    tipo: 'ingreso',
                    source: 'liga'
                }))
                todosLosPagos = [...todosLosPagos, ...mapeadosLiga];
            }

            const { data: ciaPagos } = await supabase
                .from('companias_pagos')
                .select('id, mes, anio, monto, metodo_pago, created_at, compania:companias(nombre)')
                .eq('alumno_id', user.id)
                .order('created_at', { ascending: false })
                .limit(15)

            if (ciaPagos) {
                const mapeadosCia = ciaPagos.map((p: any) => ({
                    id: `cia-${p.id}`,
                    concepto: `Cuota Grupo ${p.compania?.nombre || ''} - Mes ${p.mes}/${p.anio}`,
                    monto: p.monto,
                    metodo_pago: p.metodo_pago,
                    created_at: p.created_at,
                    tipo: 'ingreso',
                    source: 'grupo'
                }))
                todosLosPagos = [...todosLosPagos, ...mapeadosCia];
            }

            const { data: onlinePagos } = await supabase
                .from('pagos_online')
                .select('id, concepto, monto, created_at')
                .eq('user_id', user.id)
                .eq('estado', 'approved')
                .order('created_at', { ascending: false })
                .limit(15)

            if (onlinePagos) {
                const mapeadosOnline = onlinePagos.map((p: any) => ({
                    id: `online-${p.id}`,
                    concepto: p.concepto || 'Compra App MP',
                    monto: p.monto,
                    metodo_pago: 'MercadoPago',
                    created_at: p.created_at,
                    tipo: 'ingreso',
                    source: 'app'
                }))
                todosLosPagos = [...todosLosPagos, ...mapeadosOnline];
            }

            const pagosUnicos = todosLosPagos.reduce((acc: any[], current: any) => {
                const isDuplicate = acc.find(item =>
                    Math.abs(new Date(item.created_at).getTime() - new Date(current.created_at).getTime()) < 60000 &&
                    Number(item.monto) === Number(current.monto) &&
                    Number(current.monto) > 0
                );
                if (!isDuplicate) {
                    acc.push(current);
                }
                return acc;
            }, []);

            pagosUnicos.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
            setHistorialPagos(pagosUnicos);

        } catch (error: any) {
            console.error("Error al cargar datos:", error);
            toast.error("No se pudieron cargar todos los historiales.");
        }

        setLoadingStats(false)
        setLoadingPagos(false)
        setLoadingClases(false) // 🚀 Apagamos el loader
    }

    const toggleInterest = (ritmoId: string | number) => {
        const strId = String(ritmoId)
        setEditForm(prev => ({
            ...prev,
            intereses_ritmos: prev.intereses_ritmos.includes(strId) ? prev.intereses_ritmos.filter(id => id !== strId) : [...prev.intereses_ritmos, strId]
        }))
    }

    const toggleLlaveAcceso = (idCompaniaOLiga: string) => {
        setEditForm(prev => ({
            ...prev,
            llaves_acceso: prev.llaves_acceso.includes(idCompaniaOLiga) ? prev.llaves_acceso.filter(k => k !== idCompaniaOLiga) : [...prev.llaves_acceso, idCompaniaOLiga]
        }))
    }

    const handleSaveChanges = async () => {
        if (!selectedUser) return
        let success = true;

        const response = await guardarPerfilAction(
            selectedUser.id,
            editForm.obs,
            editForm.intereses_ritmos,
            editForm.becaLiga,
            editForm.becaCompania
        )

        if (!response.success) {
            success = false;
            toast.error(response.error);
        }

        // El llavero de coordinador también aplica a profes que además coordinan (ej. Cyntia).
        if (selectedUser.rol === 'coordinador' || selectedUser.rol === 'profesor') {
            const { error: errUpdatePermisos } = await supabase.from('profiles').update({
                permisos_grupos: editForm.llaves_acceso
            }).eq('id', selectedUser.id);

            if (errUpdatePermisos) {
                success = false;
                console.error(errUpdatePermisos);
                toast.error("Error al guardar los permisos de coordinador.");
            }
        }

        if (success) {
            toast.success('Ficha guardada');
            mutate();
        }
    }

    const handleAjustarCreditos = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedUser) return;
        setAjustandoCreditos(true);
        try {
            const res = await ajustarCreditosAction(selectedUser.id, creditosForm.regulares, creditosForm.especiales, creditosForm.pases);
            if (res.success) {
                toast.success('Créditos actualizados con éxito');
                setIsAjustarCreditosOpen(false);
                mutate();
                setSelectedUser({
                    ...selectedUser,
                    creditos_regulares: creditosForm.regulares,
                    creditos_especiales: creditosForm.especiales,
                    pases_exclusivos: creditosForm.pases.filter(p => p.cantidad > 0).map(p => ({ pase_referencia: p.referencia, cantidad: p.cantidad }))
                });
            } else {
                toast.error(res.error || 'Error al actualizar créditos');
            }
        } catch (error) {
            toast.error('Error de conexión');
        } finally {
            setAjustandoCreditos(false);
        }
    }

    const openPackModal = (user: UsuarioDirectorio) => {
        setSelectedUser(user)
        setPackForm({ packId: '', monto: '', metodo: 'efectivo' })
        setIsPackModalOpen(true)
    }

    const openConvertModal = async (user: UsuarioDirectorio) => {
        setSelectedUser(user)
        setConvertForm({ packId: '', productoId: '', monto: '', metodo: 'efectivo' })
        setSueltas([])
        setConvertOpen(true)
        setLoadingSueltas(true)
        const res = await getPacksAmpliablesAction(user.id)
        setSueltas((res as any[]) || [])
        setLoadingSueltas(false)
    }

    // Al elegir pack actual + destino, sugerimos la diferencia (precio destino − lo ya abonado)
    const setConvertPack = (productoId: string) => {
        const actual = sueltas.find(s => s.id === convertForm.packId)
        const prod = productos.find(p => p.id === productoId)
        const dif = (prod && actual) ? Math.max(0, Number(prod.precio) - Number(actual.monto_abonado || 0)) : 0
        setConvertForm(f => ({ ...f, productoId, monto: String(dif) }))
    }

    const handleConvertir = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!convertForm.packId) return toast.error('Elegí el pack a ampliar')
        if (!convertForm.productoId) return toast.error('Elegí el pack destino')
        setConvirtiendo(true)
        const res = await ampliarPackAction(convertForm.packId, convertForm.productoId, Number(convertForm.monto) || 0, convertForm.metodo)
        setConvirtiendo(false)
        if (res.success) { toast.success('Pack ampliado'); setConvertOpen(false); mutate() }
        else toast.error(res.error || 'Error al ampliar el pack')
    }

    // --- Cambiar pack (corrección) ---
    const openCambiarModal = async (user: UsuarioDirectorio) => {
        setSelectedUser(user)
        setCambiarForm({ packId: '', productoId: '' })
        setSueltas([])
        setCambiarOpen(true)
        setLoadingSueltas(true)
        const res = await getPacksAmpliablesAction(user.id)
        setSueltas((res as any[]) || [])
        setLoadingSueltas(false)
    }

    const handleCambiar = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!cambiarForm.packId) return toast.error('Elegí el pack a cambiar')
        if (!cambiarForm.productoId) return toast.error('Elegí el pack nuevo')
        setCambiando(true)
        const res = await cambiarPackAction(cambiarForm.packId, cambiarForm.productoId)
        setCambiando(false)
        if (res.success) { toast.success('Pack cambiado'); setCambiarOpen(false); mutate() }
        else toast.error(res.error || 'No se pudo cambiar el pack')
    }

    const handlePackSelectionChange = (packId: string) => {
        const prod = productos.find(p => p.id === packId)
        let suggestedMonto = prod ? prod.precio.toString() : '';
        if (prod && packForm.metodo === 'efectivo') {
            suggestedMonto = Math.round(prod.precio / 1.1).toString();
        }
        setPackForm(prev => ({ ...prev, packId, monto: suggestedMonto }))
    }

    const changePackMethod = (metodo: 'efectivo' | 'transferencia' | 'tarjeta') => {
        setPackForm(prev => {
            let newMonto = prev.monto;
            const prod = productos.find(p => p.id === prev.packId);
            if (prod) {
                if (metodo === 'efectivo') {
                    newMonto = Math.round(prod.precio / 1.1).toString();
                } else {
                    newMonto = prod.precio.toString();
                }
            }
            return { ...prev, metodo, monto: newMonto };
        });
    }

    const handleAssignPack = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!packForm.packId || packForm.monto === '') return toast.error('Completá los campos')
        const prod = productos.find(p => p.id === packForm.packId)
        if (!prod) return toast.error('Producto no encontrado')
        setAssigningPack(true)
        try {
            const response = await asignarPackAction(
                selectedUser!.id,
                prod.tipo_clase,
                prod.creditos,
                Number(packForm.monto),
                packForm.metodo,
                prod.id,
                prod.pase_referencia
            )
            if (!response.success) throw new Error(response.error)
            toast.success(`Pack asignado.`)
            setIsPackModalOpen(false)
            mutate()
        } catch (error: unknown) {
            if (error instanceof Error) toast.error(error.message)
        } finally {
            setAssigningPack(false)
        }
    }

    const openCobroLigaModal = (user: UsuarioDirectorio) => {
        setSelectedUser(user)
        setCobroLigaForm({ monto: '', metodo: 'efectivo' })
        setIsCobroLigaOpen(true)
    }

    const handleCobrarLigaManual = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!cobroLigaForm.monto || !selectedUser) return toast.error('Ingresá el monto a cobrar')
        setAssigningPack(true)
        try {
            const descuentoBeca = (Number(cobroLigaForm.monto) * (selectedUser.porcentaje_beca_liga || 0)) / 100;
            const montoFinal = Number(cobroLigaForm.monto) - descuentoBeca;

            const response = await cobrarLigaAction(selectedUser.id, montoFinal, cobroLigaForm.metodo)
            if (!response.success) throw new Error(response.error)
            toast.success('Cuota cobrada exitosamente')
            setIsCobroLigaOpen(false)
            mutate()
        } catch (error: unknown) {
            if (error instanceof Error) toast.error(error.message)
        } finally {
            setAssigningPack(false)
        }
    }

    const openCobroCompaniaModal = (user: UsuarioDirectorio) => {
        setSelectedUser(user)
        setCobroCompaniaForm({
            monto: '',
            metodo: 'efectivo',
            companiaId: user.companias.length === 1 ? user.companias[0].id : ''
        })
        setIsCobroCompaniaOpen(true)
    }

    const handleCobrarCompaniaManual = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!cobroCompaniaForm.monto || !cobroCompaniaForm.companiaId || !selectedUser) return toast.error('Completá el monto y la compañía')
        setAssigningPack(true)
        try {
            const descuentoBeca = (Number(cobroCompaniaForm.monto) * (selectedUser.porcentaje_beca_compania || 0)) / 100;
            const montoFinal = Number(cobroCompaniaForm.monto) - descuentoBeca;

            const response = await cobrarCompaniaAction(selectedUser.id, cobroCompaniaForm.companiaId, montoFinal, cobroCompaniaForm.metodo)
            if (!response.success) throw new Error(response.error)
            toast.success('Cuota de Compañía cobrada')
            setIsCobroCompaniaOpen(false)
            mutate()
        } catch (error: unknown) {
            if (error instanceof Error) toast.error(error.message)
        } finally {
            setAssigningPack(false)
        }
    }

    if ((isLoading && !users.length) || loadingContext) return <div className="min-h-screen bg-[#050505] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655] w-10 h-10" /></div>

    const canCreate = userRole === 'admin' || userRole === 'recepcion'
    const isAdmin = userRole === 'admin'
    const isRecep = userRole === 'recepcion'

    const pagosVisibles = mostrarMasPagos ? historialPagos.slice(0, 15) : historialPagos.slice(0, 4);

    return (
        <div className="p-4 md:p-8 min-h-screen bg-[#050505] text-white pb-32">
            <Toaster position="top-center" richColors theme="dark" />

            <div className="flex flex-col gap-6 mb-8">
                <div className="flex justify-between items-end border-b border-white/10 pb-6">
                    <div>
                        <h1 className="text-3xl font-black uppercase tracking-tighter text-white leading-none">
                            Directorio
                            {isLoading && <Loader2 size={16} className="inline ml-3 animate-spin text-[#D4E655]" />}
                        </h1>
                        <p className="text-[#D4E655] font-bold text-xs uppercase tracking-widest mt-1">Gestión de Usuarios</p>
                    </div>
                    {canCreate && (
                        <button onClick={() => setIsCreateOpen(true)} className="bg-[#D4E655] text-black px-4 py-3 rounded-xl font-black uppercase text-xs hover:bg-white transition-all flex items-center gap-2 shadow-lg">
                            <UserPlus size={16} /> Nuevo Usuario
                        </button>
                    )}
                </div>

                <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                    <div className="bg-[#111] p-1 rounded-xl border border-white/10 flex gap-1 w-full md:w-auto overflow-x-auto">
                        <button onClick={() => { setRoleFilter('todos'); setInterestFilter(''); setStatusFilter('todos') }} className={`flex items-center gap-2 px-4 py-3 rounded-lg text-[10px] font-black uppercase transition-all ${roleFilter === 'todos' ? 'bg-[#D4E655] text-black' : 'text-gray-500 hover:text-white'}`}><User size={14} /> Todos</button>
                        <button onClick={() => { setRoleFilter('alumno'); setInterestFilter('') }} className={`flex items-center gap-2 px-4 py-3 rounded-lg text-[10px] font-black uppercase transition-all ${roleFilter === 'alumno' ? 'bg-[#D4E655] text-black' : 'text-gray-500 hover:text-white'}`}><GraduationCap size={14} /> Alumnos</button>
                        <button onClick={() => { setRoleFilter('profesor'); setInterestFilter(''); setStatusFilter('todos') }} className={`flex items-center gap-2 px-4 py-3 rounded-lg text-[10px] font-black uppercase transition-all ${roleFilter === 'profesor' ? 'bg-[#D4E655] text-black' : 'text-gray-500 hover:text-white'}`}><Briefcase size={14} /> Profesores</button>
                        {isAdmin && (
                            <button onClick={() => { setRoleFilter('staff'); setInterestFilter(''); setStatusFilter('todos') }} className={`flex items-center gap-2 px-4 py-3 rounded-lg text-[10px] font-black uppercase transition-all ${roleFilter === 'staff' ? 'bg-[#D4E655] text-black' : 'text-gray-500 hover:text-white'}`}><Shield size={14} /> Staff</button>
                        )}
                    </div>
                    <div className="relative w-full md:w-72">
                        <Search className="absolute left-3 top-3 text-gray-500" size={16} />
                        <input placeholder="Buscar por nombre o email..." className="w-full bg-[#111] border border-white/10 rounded-xl pl-10 p-2.5 text-sm text-white outline-none focus:border-[#D4E655]" onChange={(e) => setSearchTerm(e.target.value)} />
                    </div>
                </div>

                {(roleFilter === 'alumno' || roleFilter === 'todos') && (
                    <div className="flex flex-col gap-3 pt-2">
                        <div className="flex gap-2 flex-wrap items-center">
                            <div className="flex items-center gap-2 mr-2"><User size={12} className="text-[#D4E655]" /><span className="text-[10px] font-bold text-gray-500 uppercase">Actividad:</span></div>
                            <button onClick={() => setStatusFilter('todos')} className={`text-[9px] font-bold px-3 py-1.5 rounded-lg border uppercase transition-colors ${statusFilter === 'todos' ? 'bg-white text-black border-white' : 'bg-transparent text-gray-600 border-white/10 hover:bg-white/5'}`}>Todos</button>
                            <button onClick={() => setStatusFilter('activos')} className={`text-[9px] font-bold px-3 py-1.5 rounded-lg border uppercase transition-colors ${statusFilter === 'activos' ? 'bg-green-500/20 text-green-400 border-green-500/30' : 'bg-transparent text-gray-600 border-white/10 hover:bg-white/5'}`}>Activos</button>
                            <button onClick={() => setStatusFilter('frios')} className={`text-[9px] font-bold px-3 py-1.5 rounded-lg border uppercase transition-colors flex items-center gap-1 ${statusFilter === 'frios' ? 'bg-blue-500/20 text-blue-400 border-blue-500/30 shadow-[0_0_10px_rgba(59,130,246,0.2)]' : 'bg-transparent text-gray-600 border-white/10 hover:bg-white/5'}`}><Snowflake size={10} /> Fríos</button>
                        </div>

                        {ritmosDisponibles.length > 0 && (
                            <div className="flex gap-2 flex-wrap items-center border-t border-white/5 pt-3">
                                <div className="flex items-center gap-2 mr-2"><Filter size={12} className="text-[#D4E655]" /><span className="text-[10px] font-bold text-gray-500 uppercase">Intereses:</span></div>
                                <button onClick={() => setInterestFilter('')} className={`text-[9px] font-bold px-3 py-1.5 rounded-lg border uppercase transition-colors ${!interestFilter ? 'bg-white text-black border-white' : 'bg-transparent text-gray-600 border-white/10 hover:bg-white/5'}`}>Todos</button>
                                {ritmosDisponibles.map(ritmo => (
                                    <button key={ritmo.id} onClick={() => setInterestFilter(ritmo.id === interestFilter ? '' : ritmo.id)} className={`text-[9px] font-bold px-3 py-1.5 rounded-lg border uppercase transition-colors ${interestFilter === ritmo.id ? 'bg-[#D4E655] text-black border-[#D4E655]' : 'bg-[#111] text-gray-500 border-white/10 hover:bg-white/5'}`}>{ritmo.nombre}</button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredUsers.map((u: UsuarioDirectorio) => {
                    const totalPasesExclusivos = u.pases_exclusivos?.reduce((acc, p) => acc + p.cantidad, 0) || 0;

                    return (
                        <div key={u.id} className="bg-[#09090b] border border-white/10 p-5 rounded-2xl flex flex-col justify-between gap-4 group hover:border-[#D4E655]/30 transition-all relative overflow-hidden shadow-sm">

                            {u.is_frio && (
                                <div className="absolute top-0 left-0 px-3 py-1.5 rounded-br-xl bg-blue-500/10 text-blue-400 text-[8px] font-black uppercase tracking-widest flex items-center gap-1 border-r border-b border-blue-500/20 shadow-[0_0_10px_rgba(59,130,246,0.1)]">
                                    <Snowflake size={10} className="animate-pulse" /> Frío
                                </div>
                            )}

                            <div className={`absolute top-0 right-0 px-3 py-1.5 rounded-bl-xl text-[8px] font-black uppercase tracking-widest ${u.rol === 'admin' ? 'bg-red-500/20 text-red-500' : u.rol === 'recepcion' ? 'bg-blue-500/20 text-blue-500' : u.rol === 'profesor' ? 'bg-purple-500/20 text-purple-500' : u.rol === 'auxiliar' ? 'bg-indigo-500/20 text-indigo-400' : u.rol === 'coordinador' ? 'bg-pink-500/20 text-pink-400' : u.rol === 'curador' ? 'bg-[#D4E655]/20 text-[#D4E655]' : 'bg-white/5 text-gray-500'}`}>
                                {u.rol}
                            </div>

                            <div>
                                <div className="flex items-start gap-4 mb-3 mt-4">
                                    {u.avatar_url ? (
                                        <img src={u.avatar_url} alt={u.nombre_completo || ''} className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/10" />
                                    ) : (
                                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg font-black uppercase shrink-0 ${u.rol === 'alumno' ? 'bg-white/10 text-white' : 'bg-[#D4E655] text-black'}`}>
                                            {u.nombre_completo?.[0] || '?'}
                                        </div>
                                    )}
                                    <div className="min-w-0 pr-8">
                                        <h4 onClick={() => openDetailModal(u)} className="font-bold text-white uppercase text-sm truncate cursor-pointer hover:text-[#D4E655] transition-colors">{u.nombre_completo}</h4>
                                        <p className="text-[10px] text-gray-500 truncate mt-0.5">{u.email}</p>
                                    </div>
                                </div>

                                <div className="space-y-1 mb-2">
                                    {u.telefono ? <div className="flex items-center gap-2 text-xs text-gray-400 bg-[#111] px-2 py-1.5 rounded-lg border border-white/5 w-fit"><Phone size={10} className="text-[#D4E655]" /> {u.telefono}</div> : <div className="text-[10px] text-gray-600 italic px-1">Sin teléfono</div>}
                                </div>

                                <div className="flex flex-wrap gap-2 mb-3">
                                    {u.rol === 'alumno' && (u.nivel_liga === 1 || u.nivel_liga === 2 || u.nivel_liga === '1' || u.nivel_liga === '2') && (
                                        <span className="inline-flex items-center gap-1.5 bg-[#D4E655]/10 text-[#D4E655] border border-[#D4E655]/20 px-2 py-1 rounded text-[9px] font-black uppercase tracking-widest">
                                            <Trophy size={10} className="text-[#D4E655]" /> Liga • NVL {u.nivel_liga}
                                        </span>
                                    )}
                                    {u.companias && u.companias.length > 0 && (
                                        <span className="inline-flex items-center gap-1.5 bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-1 rounded text-[9px] font-black uppercase tracking-widest">
                                            <UsersRound size={10} /> {u.companias.length} Grupo{u.companias.length > 1 ? 's' : ''}
                                        </span>
                                    )}

                                    {(u.porcentaje_beca_liga ?? 0) > 0 && (
                                        <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-1 rounded text-[9px] font-black uppercase tracking-widest">
                                            <Percent size={10} /> Beca Liga {u.porcentaje_beca_liga}%
                                        </span>
                                    )}
                                    {(u.porcentaje_beca_compania ?? 0) > 0 && (
                                        <span className="inline-flex items-center gap-1.5 bg-teal-500/10 text-teal-400 border border-teal-500/20 px-2 py-1 rounded text-[9px] font-black uppercase tracking-widest">
                                            <Percent size={10} /> Beca Grupo {u.porcentaje_beca_compania}%
                                        </span>
                                    )}
                                </div>

                                {u.rol === 'alumno' && (
                                    <div className="flex flex-wrap gap-2 mb-3">
                                        <div className="bg-white/5 px-2 py-1 rounded text-[10px] text-gray-400 uppercase font-bold border border-white/5">Reg: <span className="text-white text-xs">{u.creditos_regulares || 0}</span></div>
                                        <div className="bg-white/5 px-2 py-1 rounded text-[10px] text-gray-400 uppercase font-bold border border-white/5">Esp: <span className="text-purple-400 text-xs">{u.creditos_especiales || 0}</span></div>
                                        {totalPasesExclusivos > 0 && (
                                            <div className="bg-white/5 px-2 py-1 rounded text-[10px] text-gray-400 uppercase font-bold border border-white/5" title="Pases Exclusivos">
                                                Exc: <span className="text-blue-400 text-xs">{totalPasesExclusivos}</span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {u.intereses_procesados.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mb-2">
                                        {u.intereses_procesados.slice(0, 3).map((ritmoId: string) => (
                                            <span key={ritmoId} className="text-[8px] bg-[#111] border border-white/10 text-gray-400 px-1.5 py-0.5 rounded uppercase font-bold">
                                                {getRitmoNombre(ritmoId)}
                                            </span>
                                        ))}
                                        {u.intereses_procesados.length > 3 && <span className="text-[8px] text-gray-600 px-1 py-0.5 font-bold">+{u.intereses_procesados.length - 3}</span>}
                                    </div>
                                )}
                            </div>

                            {canCreate && (
                                <div className="flex flex-col gap-2 mt-auto pt-3 border-t border-white/5">
                                    {u.rol === 'alumno' && (
                                        <div className="flex flex-wrap gap-2 w-full mb-2">
                                            <button onClick={() => openPackModal(u)} className="flex-1 py-2 rounded-xl border bg-green-500/10 text-green-500 border-green-500/20 hover:bg-green-500 hover:text-black text-[10px] font-black uppercase transition-colors flex items-center justify-center gap-1.5">
                                                <Package size={12} /> Pack
                                            </button>

                                            <button onClick={() => openConvertModal(u)} className="flex-1 py-2 rounded-xl border bg-purple-500/10 text-purple-400 border-purple-500/20 hover:bg-purple-500 hover:text-white text-[10px] font-black uppercase transition-colors flex items-center justify-center gap-1.5">
                                                <Repeat size={12} /> Ampliar pack
                                            </button>

                                            <button onClick={() => openCambiarModal(u)} className="flex-1 py-2 rounded-xl border bg-sky-500/10 text-sky-400 border-sky-500/20 hover:bg-sky-500 hover:text-white text-[10px] font-black uppercase transition-colors flex items-center justify-center gap-1.5">
                                                <RefreshCw size={12} /> Cambiar pack
                                            </button>

                                            {(u.nivel_liga === 1 || u.nivel_liga === 2 || u.nivel_liga === '1' || u.nivel_liga === '2') && (
                                                <button onClick={() => openCobroLigaModal(u)} className="flex-1 py-2 rounded-xl border bg-[#D4E655]/10 text-[#D4E655] border-[#D4E655]/20 hover:bg-[#D4E655] hover:text-black text-[10px] font-black uppercase transition-colors flex items-center justify-center gap-1.5 shadow-[0_0_10px_rgba(212,230,85,0.05)]">
                                                    <Trophy size={12} /> C. Liga
                                                </button>
                                            )}

                                            {u.companias && u.companias.length > 0 && (
                                                <button onClick={() => openCobroCompaniaModal(u)} className="flex-1 py-2 rounded-xl border bg-blue-500/10 text-blue-400 border-blue-500/20 hover:bg-blue-500 hover:text-white text-[10px] font-black uppercase transition-colors flex items-center justify-center gap-1.5">
                                                    <UsersRound size={12} /> C. Grupo
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    {/* Acción principal: ficha completa, ancho completo */}
                                    <button onClick={() => openDetailModal(u)} className={`w-full py-2.5 rounded-xl border text-[10px] font-black uppercase transition-colors flex items-center justify-center gap-2 ${u.staff_observations ? 'bg-[#D4E655]/10 text-[#D4E655] border-[#D4E655]/20' : 'bg-[#111] text-gray-400 border-white/5 hover:border-white/20 hover:text-white'}`}>
                                        <IdCard size={14} /> Ficha Completa
                                    </button>

                                    {/* Selects de rol / liga: en su propia grilla para que se lean completos */}
                                    {(() => {
                                        const puedeCambiarRol = isAdmin || (isRecep && u.rol !== 'admin')
                                        const esAlumno = u.rol === 'alumno'
                                        if (!puedeCambiarRol && !esAlumno) return null
                                        return (
                                            <div className={`grid gap-2 ${puedeCambiarRol && esAlumno ? 'grid-cols-2' : 'grid-cols-1'}`}>
                                                {/* Admin cambia cualquier rol. Recepción cambia todos MENOS admin. */}
                                                {puedeCambiarRol && (
                                                    <div className="relative">
                                                        <select
                                                            disabled={cambiandoRolId === u.id || (isRecep && ['admin', 'recepcion', 'auxiliar'].includes(u.rol))}
                                                            value={u.rol || ''}
                                                            onChange={(e) => cambiarRol(u.id, e.target.value)}
                                                            className={`w-full py-2.5 pl-3 pr-6 rounded-xl text-[10px] font-black uppercase transition-colors border cursor-pointer outline-none appearance-none truncate ${cambiandoRolId === u.id ? 'bg-[#111] text-gray-600 border-white/5' : 'bg-[#111] text-gray-300 border-white/5 hover:border-white/20 hover:text-white'}`}
                                                        >
                                                            {/* Recep solo asigna: alumno, profe, coordinador, vendedor. El resto es admin-only. */}
                                                            <option value="admin" disabled={!isAdmin}>Admin</option>
                                                            <option value="recepcion" disabled={!isAdmin}>Recep.</option>
                                                            <option value="auxiliar" disabled={!isAdmin}>Auxiliar</option>
                                                            <option value="curador" disabled={!isAdmin}>Curador</option>
                                                            <option value="jefe_sala" disabled={!isAdmin}>Jefe de Sala</option>
                                                            <option value="tecnica" disabled={!isAdmin}>Técnica</option>
                                                            <option value="audiciones" disabled={!isAdmin}>Audiciones (gira)</option>
                                                            <option value="coordinador">Coordinador</option>
                                                            <option value="vendedor">Vendedor</option>
                                                            <option value="profesor">Profe</option>
                                                            <option value="alumno">Alumno</option>
                                                        </select>
                                                        <ChevronDown size={12} className="absolute top-1/2 right-2 -translate-y-1/2 text-gray-500 pointer-events-none" />
                                                        {cambiandoRolId === u.id && <div className="absolute top-0 right-6 h-full flex items-center"><Loader2 size={12} className="animate-spin text-[#D4E655]" /></div>}
                                                    </div>
                                                )}

                                                {esAlumno && (
                                                    <div className="relative">
                                                        <select
                                                            disabled={cambiandoLigaId === u.id}
                                                            value={(u.nivel_liga === 1 || u.nivel_liga === 2 || u.nivel_liga === '1' || u.nivel_liga === '2') ? u.nivel_liga : ''}
                                                            onChange={(e) => cambiarNivelLiga(u.id, e.target.value ? Number(e.target.value) : null)}
                                                            className={`w-full py-2.5 pl-3 pr-6 rounded-xl text-[10px] font-black uppercase transition-colors border cursor-pointer outline-none appearance-none truncate ${cambiandoLigaId === u.id ? 'bg-[#111] text-gray-600 border-white/5' : (u.nivel_liga === 1 || u.nivel_liga === 2 || u.nivel_liga === '1' || u.nivel_liga === '2') ? 'bg-[#D4E655]/10 text-[#D4E655] border-[#D4E655]/30 hover:border-[#D4E655]' : 'bg-[#111] text-gray-400 border-white/5 hover:border-white/20 hover:text-white'}`}
                                                        >
                                                            <option value="">Sin Liga</option>
                                                            <option value="1">Liga Nvl 1</option>
                                                            <option value="2">Liga Nvl 2</option>
                                                        </select>
                                                        <ChevronDown size={12} className="absolute top-1/2 right-2 -translate-y-1/2 text-gray-500 pointer-events-none" />
                                                        {cambiandoLigaId === u.id && <div className="absolute top-0 right-6 h-full flex items-center"><Loader2 size={12} className="animate-spin text-[#D4E655]" /></div>}
                                                    </div>
                                                )}
                                            </div>
                                        )
                                    })()}

                                    {/* Herramientas de admin: fila de íconos pareja */}
                                    {isAdmin && (
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => resetearAcceso(u)}
                                                disabled={reseteandoId === u.id}
                                                title="Resetear acceso (corregir email / cambiar contraseña)"
                                                className="flex-1 py-2.5 flex items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/5 text-blue-400/80 hover:bg-blue-500 hover:text-white transition-colors disabled:opacity-40"
                                            >
                                                {reseteandoId === u.id ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
                                            </button>

                                            <button
                                                onClick={() => toggleCuraduria(u)}
                                                disabled={curaduriaId === u.id}
                                                title={u.acceso_curaduria ? 'Quitar acceso a Curaduría' : 'Dar acceso a Curaduría (+ Eventos)'}
                                                className={`flex-1 py-2.5 flex items-center justify-center rounded-xl border transition-colors disabled:opacity-40 ${u.acceso_curaduria ? 'border-purple-500/40 bg-purple-500/10 text-purple-300 hover:bg-purple-500 hover:text-white' : 'border-white/10 bg-[#111] text-gray-500 hover:border-purple-500/40 hover:text-purple-300'}`}
                                            >
                                                {curaduriaId === u.id ? <Loader2 size={14} className="animate-spin" /> : <Theater size={14} />}
                                            </button>

                                            <button
                                                onClick={() => toggleEventosGestion(u)}
                                                disabled={eventosGestionId === u.id}
                                                title={u.eventos_gestion ? 'Quitar gestión de Eventos' : 'Dar gestión total de Eventos (sin los números)'}
                                                className={`flex-1 py-2.5 flex items-center justify-center rounded-xl border transition-colors disabled:opacity-40 ${u.eventos_gestion ? 'border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500 hover:text-white' : 'border-white/10 bg-[#111] text-gray-500 hover:border-sky-500/40 hover:text-sky-300'}`}
                                            >
                                                {eventosGestionId === u.id ? <Loader2 size={14} className="animate-spin" /> : <Ticket size={14} />}
                                            </button>

                                            <button
                                                onClick={() => toggleFinanzas(u.id, !!u.admin_finanzas, u.nombre_completo || u.email || 'usuario')}
                                                disabled={finanzasId === u.id}
                                                title={u.admin_finanzas ? 'Quitar acceso a Administración (Libro)' : 'Dar acceso a Administración (Libro)'}
                                                className={`flex-1 py-2.5 flex items-center justify-center rounded-xl border transition-colors disabled:opacity-40 ${u.admin_finanzas ? 'border-[#D4E655]/40 bg-[#D4E655]/10 text-[#D4E655] hover:bg-[#D4E655] hover:text-black' : 'border-white/10 bg-[#111] text-gray-500 hover:border-[#D4E655]/40 hover:text-[#D4E655]'}`}
                                            >
                                                {finanzasId === u.id ? <Loader2 size={14} className="animate-spin" /> : <DollarSign size={14} />}
                                            </button>

                                            {u.id !== userId && (
                                                <button
                                                    onClick={() => eliminarUsuario(u.id, u.nombre_completo || u.email || 'usuario')}
                                                    disabled={borrandoId === u.id}
                                                    title="Eliminar usuario (duplicados/vacíos)"
                                                    className="flex-1 py-2.5 flex items-center justify-center rounded-xl border border-red-500/20 bg-red-500/5 text-red-500/70 hover:bg-red-500 hover:text-white transition-colors disabled:opacity-40"
                                                >
                                                    {borrandoId === u.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}

                {filteredUsers.length === 0 && (
                    <div className="col-span-full py-20 text-center border-2 border-dashed border-white/10 rounded-2xl">
                        <p className="text-gray-500 font-bold uppercase text-xs">No se encontraron usuarios.</p>
                    </div>
                )}
            </div>

            {/* FICHA DETALLADA DEL ALUMNO/PROFESOR/COORDINADOR */}
            {isDetailOpen && selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-in fade-in">

                    <div className="bg-[#09090b] border border-white/10 w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl relative flex flex-col md:flex-row max-h-[90vh]">

                        <button onClick={() => setIsDetailOpen(false)} className="absolute top-6 right-6 z-20 p-2 bg-black/50 backdrop-blur-md rounded-full text-gray-400 hover:text-white transition-colors">
                            <X size={20} />
                        </button>

                        {/* COLUMNA IZQUIERDA: Info estática */}
                        <div className="w-full md:w-1/3 bg-[#111] border-r border-white/5 p-6 md:p-8 flex flex-col items-center border-b md:border-b-0 shrink-0 overflow-y-auto custom-scrollbar">
                            <div className="relative group mb-6 mt-4 md:mt-0">
                                <div className={`w-32 h-32 rounded-3xl overflow-hidden bg-white/5 border-2 border-white/10 flex items-center justify-center text-4xl font-black uppercase text-gray-500 shadow-xl transition-all ${uploadingAvatar ? 'opacity-50' : 'group-hover:border-[#D4E655]'}`}>
                                    {selectedUser.avatar_url ? (
                                        <img src={selectedUser.avatar_url} alt="" className="w-full h-full object-cover" />
                                    ) : (
                                        selectedUser.nombre_completo?.[0] || '?'
                                    )}
                                </div>
                                <label className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer rounded-3xl text-[#D4E655]">
                                    {uploadingAvatar ? <Loader2 className="animate-spin" /> : <><Camera size={24} className="mb-2" /><span className="text-[10px] font-black uppercase tracking-widest">Cambiar</span></>}
                                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploadingAvatar} onChange={(e) => handleUploadAvatar(e, selectedUser.id)} />
                                </label>
                            </div>

                            <h3 className="text-xl font-black text-white uppercase text-center mb-1 leading-tight">{selectedUser.nombre_completo}</h3>
                            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest mb-6 ${selectedUser.rol === 'coordinador' ? 'bg-pink-500/10 text-pink-400' : 'bg-[#D4E655]/10 text-[#D4E655]'}`}>
                                Rol: {selectedUser.rol}
                            </span>

                            {/* PANEL LLAVERO DEL COORDINADOR (también para profes que coordinan, ej. Cyntia) */}
                            {(selectedUser.rol === 'coordinador' || selectedUser.rol === 'profesor') && (
                                <div className="w-full bg-[#09090b] border border-pink-500/20 rounded-2xl p-4 mb-6 relative overflow-hidden">
                                    <div className="absolute top-0 right-0 w-16 h-16 bg-pink-500/10 blur-xl rounded-full" />
                                    <h4 className="text-[10px] font-black text-pink-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
                                        <KeyRound size={12} /> Permisos de Coordinación
                                    </h4>
                                    <p className="text-[9px] text-gray-500 leading-tight mb-3">{selectedUser.rol === 'profesor' ? 'Si además coordina, tildá La Liga y/o los grupos que gestiona (opcional).' : 'Tildá a qué grupos tiene permiso para gestionar este coordinador.'}</p>

                                    <div className="space-y-2 max-h-32 overflow-y-auto custom-scrollbar pr-1 relative z-10">
                                        <label className="flex items-center justify-between p-2 bg-[#111] rounded-lg border border-white/5 cursor-pointer hover:bg-white/5 transition-colors">
                                            <span className="text-[10px] font-bold text-white uppercase">La Liga</span>
                                            <input type="checkbox" checked={editForm.llaves_acceso.includes('liga')} onChange={() => toggleLlaveAcceso('liga')} className="accent-pink-500" />
                                        </label>

                                        {listadoCompaniasMaestro.map((cia: CompaniaBasica) => (
                                            <label key={cia.id} className="flex items-center justify-between p-2 bg-[#111] rounded-lg border border-white/5 cursor-pointer hover:bg-white/5 transition-colors">
                                                <span className="text-[10px] font-bold text-white uppercase truncate pr-2">{cia.nombre}</span>
                                                <input type="checkbox" checked={editForm.llaves_acceso.includes(cia.id)} onChange={() => toggleLlaveAcceso(cia.id)} className="accent-pink-500 shrink-0" />
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="w-full space-y-4">
                                <div className="bg-white/5 rounded-xl p-3 flex items-center gap-3">
                                    <IdCard size={16} className="text-gray-500" />
                                    <div><p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest">DNI / Documento</p><p className="text-xs text-white font-bold">{selectedUser.dni || 'No registrado'}</p></div>
                                </div>
                                <div className="bg-white/5 rounded-xl p-3 flex items-center gap-3">
                                    <Mail size={16} className="text-gray-500" />
                                    <div className="overflow-hidden"><p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest">Email</p><p className="text-xs text-white font-bold truncate">{selectedUser.email}</p></div>
                                </div>
                                <div className="bg-white/5 rounded-xl p-3 flex items-center gap-3">
                                    <Phone size={16} className="text-gray-500" />
                                    <div><p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest">Teléfono</p><p className="text-xs text-white font-bold">{selectedUser.telefono || 'No registrado'}</p></div>
                                </div>
                            </div>
                        </div>

                        {/* COLUMNA DERECHA: SCROLL INTERNO */}
                        <div className="w-full md:w-2/3 p-6 md:p-8 flex flex-col bg-[#09090b] overflow-y-auto custom-scrollbar">

                            {selectedUser.rol === 'alumno' && (
                                <>
                                    <div className="flex justify-between items-center mb-4 border-b border-white/5 pb-2 mt-2">
                                        <h4 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                                            <CreditCard size={16} className="text-[#D4E655]" /> Estado de Cuenta
                                        </h4>

                                        {isAdmin && (
                                            <button onClick={() => {
                                                setCreditosForm({
                                                    regulares: selectedUser.creditos_regulares || 0,
                                                    especiales: selectedUser.creditos_especiales || 0,
                                                    pases: selectedUser.pases_exclusivos.map(p => ({ referencia: p.pase_referencia, cantidad: p.cantidad }))
                                                });
                                                setNuevoPaseSelect('');
                                                setIsAjustarCreditosOpen(true);
                                            }} className="bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all">
                                                <Settings2 size={12} className="inline mr-1" /> Ajustar Saldos
                                            </button>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-3 gap-3 mb-6">
                                        <div className="bg-orange-500/10 border border-orange-500/20 rounded-2xl p-4 flex flex-col items-center justify-center text-center">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-orange-500 mb-1">Regulares</span>
                                            <span className="text-3xl font-black text-white">{selectedUser.creditos_regulares}</span>
                                        </div>
                                        <div className="bg-purple-500/10 border border-purple-500/20 rounded-2xl p-4 flex flex-col items-center justify-center text-center">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-purple-400 mb-1">Especiales</span>
                                            <span className="text-3xl font-black text-white">{selectedUser.creditos_especiales}</span>
                                        </div>
                                        <div className="bg-blue-500/10 border border-blue-500/20 rounded-2xl p-4 flex flex-col items-center justify-center text-center">
                                            <span className="text-[10px] font-black uppercase tracking-widest text-blue-400 mb-1">Exclusivos</span>
                                            <span className="text-3xl font-black text-white">{selectedUser.pases_exclusivos.reduce((a, p) => a + p.cantidad, 0)}</span>
                                        </div>
                                    </div>

                                    <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2 mt-6">
                                        <History size={16} className="text-[#D4E655]" /> Historial de Cargas y Pagos
                                    </h4>
                                    <div className="space-y-2 mb-8">
                                        {loadingPagos ? (
                                            <div className="flex justify-center py-4"><Loader2 className="animate-spin text-[#D4E655]" size={16} /></div>
                                        ) : historialPagos.length > 0 ? (
                                            <>
                                                {pagosVisibles.map(mov => (
                                                    <div key={mov.id} className="bg-[#111] border border-white/5 p-3 rounded-xl flex items-center justify-between hover:bg-white/5 transition-colors">
                                                        <div className="flex items-center gap-3">
                                                            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${mov.source === 'app' ? 'bg-blue-500/10 text-blue-500' : mov.source === 'liga' ? 'bg-yellow-500/10 text-yellow-500' : mov.source === 'grupo' ? 'bg-teal-500/10 text-teal-500' : mov.source === 'pack' ? 'bg-purple-500/10 text-purple-400' : 'bg-green-500/10 text-green-500'}`}>
                                                                {mov.source === 'app' ? <Smartphone size={14} /> : mov.source === 'liga' ? <Trophy size={14} /> : mov.source === 'grupo' ? <UsersRound size={14} /> : mov.source === 'pack' ? <Package size={14} /> : <Wallet size={14} />}
                                                            </div>
                                                            <div>
                                                                <p className="text-xs font-bold text-white uppercase line-clamp-1">{mov.concepto}</p>
                                                                <div className="flex items-center gap-2 mt-1.5">
                                                                    <span className="text-[9px] text-gray-500 uppercase font-bold">
                                                                        {format(new Date(mov.created_at), "dd MMM yyyy", { locale: es })}
                                                                    </span>
                                                                    <span className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded ${mov.metodo_pago?.toLowerCase() === 'efectivo' ? 'bg-green-500/10 text-green-500' : 'bg-blue-500/10 text-blue-500'}`}>
                                                                        {mov.metodo_pago}
                                                                    </span>
                                                                    {mov.source === 'pack' && (
                                                                        mov.saldado ? (
                                                                            <span className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#D4E655]/15 text-[#D4E655]">Saldado</span>
                                                                        ) : (
                                                                            <span className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-500/15 text-red-400">Debe ${Number(mov.deuda_pack).toLocaleString()}</span>
                                                                        )
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <span className={`text-sm font-black shrink-0 ${mov.tipo === 'ingreso' ? 'text-[#D4E655]' : 'text-red-500'}`}>
                                                            {mov.tipo === 'ingreso' ? '+' : '-'}${Number(mov.monto).toLocaleString()}
                                                        </span>
                                                    </div>
                                                ))}

                                                {historialPagos.length > 4 && (
                                                    <button
                                                        onClick={() => setMostrarMasPagos(!mostrarMasPagos)}
                                                        className="w-full py-2.5 mt-2 flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-widest text-gray-500 hover:text-white transition-colors border border-white/5 rounded-xl hover:bg-white/5"
                                                    >
                                                        {mostrarMasPagos ? (
                                                            <><ChevronUp size={14} /> Ver menos</>
                                                        ) : (
                                                            <><ChevronDown size={14} /> Ver más ({historialPagos.length - 4})</>
                                                        )}
                                                    </button>
                                                )}
                                            </>
                                        ) : (
                                            <div className="text-center py-6 bg-[#111] rounded-xl border border-white/5">
                                                <p className="text-[10px] font-bold text-gray-500 uppercase">No hay historial reciente registrado.</p>
                                            </div>
                                        )}
                                    </div>

                                    {/* 🚀 NUEVO: HISTORIAL DE LAS ÚLTIMAS 10 CLASES */}
                                    <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2 mt-6">
                                        <Calendar size={16} className="text-[#D4E655]" /> Últimas 10 Clases
                                    </h4>
                                    <div className="space-y-2 mb-8">
                                        {loadingClases ? (
                                            <div className="flex justify-center py-4"><Loader2 className="animate-spin text-[#D4E655]" size={16} /></div>
                                        ) : historialClases.length > 0 ? (
                                            historialClases.map((insc: any) => {
                                                const clase = Array.isArray(insc.clase) ? insc.clase[0] : insc.clase;
                                                if (!clase) return null;

                                                const fechaInicio = new Date(clase.inicio);
                                                const isPasada = fechaInicio < new Date();

                                                return (
                                                    <div key={insc.id} className="bg-[#111] border border-white/5 p-3 rounded-xl flex items-center justify-between hover:bg-white/5 transition-colors">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-blue-500/10 text-blue-400">
                                                                <Library size={14} />
                                                            </div>
                                                            <div>
                                                                <p className="text-xs font-bold text-white uppercase line-clamp-1">{clase.nombre}</p>
                                                                <div className="flex items-center gap-2 mt-1.5">
                                                                    <span className="text-[9px] text-gray-500 uppercase font-bold">
                                                                        {format(fechaInicio, "dd MMM yyyy", { locale: es })} • {format(fechaInicio, "HH:mm")}hs
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="shrink-0 text-right">
                                                            {isPasada ? (
                                                                insc.estado_asistencia === 'presente' ? (
                                                                    <span className="bg-green-500/10 text-green-500 px-2 py-1 rounded text-[9px] font-black uppercase border border-green-500/20">Presente</span>
                                                                ) : insc.estado_asistencia === 'ausente' ? (
                                                                    <span className="bg-red-500/10 text-red-500 px-2 py-1 rounded text-[9px] font-black uppercase border border-red-500/20">Ausente</span>
                                                                ) : insc.estado_asistencia === 'justificada' ? (
                                                                    <span className="bg-blue-500/10 text-blue-500 px-2 py-1 rounded text-[9px] font-black uppercase border border-blue-500/20">Justificada</span>
                                                                ) : insc.estado_asistencia === 'media_falta' ? (
                                                                    <span className="bg-yellow-500/10 text-yellow-500 px-2 py-1 rounded text-[9px] font-black uppercase border border-yellow-500/20">Media Falta</span>
                                                                ) : insc.estado_asistencia === 'saf' ? (
                                                                    <span className="bg-purple-500/10 text-purple-400 px-2 py-1 rounded text-[9px] font-black uppercase border border-purple-500/20">SAF</span>
                                                                ) : (
                                                                    <span className="text-[9px] text-gray-500 uppercase font-bold">Sin Marcar</span>
                                                                )
                                                            ) : (
                                                                <span className="bg-white/10 text-white px-2 py-1 rounded text-[9px] font-black uppercase border border-white/20">Próxima</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                )
                                            })
                                        ) : (
                                            <div className="text-center py-6 bg-[#111] rounded-xl border border-white/5">
                                                <p className="text-[10px] font-bold text-gray-500 uppercase">Aún no se anotó a ninguna clase.</p>
                                            </div>
                                        )}
                                    </div>

                                    <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2 mt-6">
                                        <Percent size={16} className="text-[#D4E655]" /> Beneficios Activos
                                    </h4>
                                    <div className="grid grid-cols-2 gap-4 mb-8">
                                        <div className="bg-[#111] border border-emerald-500/20 rounded-xl p-4">
                                            <label className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest block mb-2">Beca La Liga (%)</label>
                                            <input type="number" min="0" max="100" value={editForm.becaLiga} onChange={e => setEditForm({ ...editForm, becaLiga: Number(e.target.value) })} className="w-full bg-black border border-white/10 rounded-lg p-2 text-white text-sm font-black outline-none focus:border-emerald-500 text-center transition-colors" />
                                        </div>
                                        <div className="bg-[#111] border border-teal-500/20 rounded-xl p-4">
                                            <label className="text-[10px] font-bold text-teal-400 uppercase tracking-widest block mb-2">Beca Compañía (%)</label>
                                            <input type="number" min="0" max="100" value={editForm.becaCompania} onChange={e => setEditForm({ ...editForm, becaCompania: Number(e.target.value) })} className="w-full bg-black border border-white/10 rounded-lg p-2 text-white text-sm font-black outline-none focus:border-teal-500 text-center transition-colors" />
                                        </div>
                                    </div>
                                </>
                            )}

                            {selectedUser.rol === 'profesor' && (
                                <>
                                    <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2">
                                        <Briefcase size={16} className="text-[#D4E655]" /> Facturación y Reemplazo
                                    </h4>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                                        <div className="bg-[#111] border border-white/10 rounded-xl p-4">
                                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Alias / CBU</p>
                                            <p className="text-sm font-black text-[#D4E655] font-mono break-all">{selectedUser.alias_cbu || 'No registrado'}</p>
                                        </div>
                                        <div className="bg-[#111] border border-white/10 rounded-xl p-4">
                                            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Profe de Reemplazo</p>
                                            <p className="text-sm font-black text-white uppercase">{selectedUser.nombre_remplazo || 'No asignado'}</p>
                                            <p className="text-xs text-gray-400 mt-1 flex items-center gap-1">
                                                <Phone size={10} className="text-gray-500" /> {selectedUser.contacto_remplazo || 'Sin contacto'}
                                            </p>
                                        </div>
                                    </div>
                                </>
                            )}
                            <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2 mt-2">
                                <Activity size={16} className="text-[#D4E655]" /> Rendimiento General
                            </h4>

                            <div className="mb-8">
                                {loadingStats ? (
                                    <div className="flex items-center justify-center py-6 border border-dashed border-white/10 rounded-2xl">
                                        <Loader2 className="animate-spin text-[#D4E655]" />
                                    </div>
                                ) : userStats ? (
                                    selectedUser.rol === 'profesor' ? (
                                        <div className="bg-[#111] border border-white/10 rounded-2xl p-6 flex items-center justify-between">
                                            <div>
                                                <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-1">Total Clases Dictadas</p>
                                                <p className="text-sm text-gray-500 font-bold">Histórico registrado en sistema</p>
                                            </div>
                                            <div className="text-4xl font-black text-[#D4E655]">{userStats.clases_dadas_historico || 0}</div>
                                        </div>
                                    ) : selectedUser.rol === 'alumno' ? (
                                        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                                            <div className="bg-[#111] border border-white/10 rounded-2xl p-4">
                                                <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-1">Anotadas</p>
                                                <div className="text-2xl font-black text-white">{userStats.total_anotadas || 0}</div>
                                            </div>
                                            <div className="bg-[#111] border border-white/10 rounded-2xl p-4">
                                                <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-1">Asistencias</p>
                                                <div className="text-2xl font-black text-white">{userStats.asistencias || 0}</div>
                                            </div>
                                            <div className="col-span-2 md:col-span-1 bg-[#D4E655]/10 border border-[#D4E655]/30 rounded-2xl p-4 flex flex-col items-center justify-center">
                                                <p className="text-[10px] text-[#D4E655] font-black uppercase tracking-widest mb-1">Presentismo</p>
                                                <div className="text-2xl font-black text-[#D4E655]">{userStats.porcentaje_presentismo || 0}%</div>
                                            </div>
                                        </div>
                                    ) : (
                                        <p className="text-xs text-gray-500 italic">No hay métricas disponibles para este rol.</p>
                                    )
                                ) : (
                                    <p className="text-xs text-gray-500">Error al cargar estadísticas.</p>
                                )}
                            </div>

                            {selectedUser.rol === 'alumno' && (selectedUser.nivel_liga === 1 || selectedUser.nivel_liga === 2 || selectedUser.nivel_liga === '1' || selectedUser.nivel_liga === '2') && (
                                <div className="mb-8 border-t border-white/5 pt-6">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-4">
                                        <h4 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                                            <Trophy size={16} className="text-yellow-500" /> Detalle Asistencia (La Liga)
                                        </h4>
                                        <select
                                            value={ligaStatsRango}
                                            onChange={(e) => handleLigaRangoChange(e.target.value)}
                                            className="bg-[#111] border border-white/10 text-[10px] font-bold uppercase text-gray-400 p-2.5 rounded-xl outline-none focus:border-yellow-500 transition-colors w-full sm:w-auto shrink-0"
                                        >
                                            <option value="mes">Último Mes</option>
                                            <option value="trimestre">Último Trimestre</option>
                                            <option value="semestre">Último Semestre</option>
                                            <option value="historico">Histórico Completo</option>
                                        </select>
                                    </div>

                                    {loadingLigaStats ? (
                                        <div className="flex justify-center py-6"><Loader2 className="animate-spin text-yellow-500" /></div>
                                    ) : ligaStats ? (
                                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                            <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-3 flex flex-col items-center justify-center text-center">
                                                <span className="text-[9px] font-black uppercase text-green-500 mb-1">Presentes</span>
                                                <span className="text-xl font-black text-white">{ligaStats.presentes}</span>
                                            </div>
                                            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 flex flex-col items-center justify-center text-center">
                                                <span className="text-[9px] font-black uppercase text-red-500 mb-1">Ausentes</span>
                                                <span className="text-xl font-black text-white">{ligaStats.ausentes}</span>
                                            </div>
                                            <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3 flex flex-col items-center justify-center text-center">
                                                <span className="text-[9px] font-black uppercase text-yellow-500 mb-1">M. Falta</span>
                                                <span className="text-xl font-black text-white">{ligaStats.medias_faltas}</span>
                                            </div>
                                            <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-3 flex flex-col items-center justify-center text-center" title="Asistió pero no participó">
                                                <span className="text-[9px] font-black uppercase text-purple-400 mb-1 flex items-center gap-1"><Eye size={10} /> SAF</span>
                                                <span className="text-xl font-black text-white">{ligaStats.saf}</span>
                                            </div>
                                            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3 flex flex-col items-center justify-center text-center sm:col-span-1 col-span-2">
                                                <span className="text-[9px] font-black uppercase text-blue-400 mb-1">Justific.</span>
                                                <span className="text-xl font-black text-white">{ligaStats.justificadas}</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <p className="text-xs text-gray-500 italic text-center py-4 bg-[#111] rounded-xl border border-white/5">Seleccioná un periodo para ver el desglose.</p>
                                    )}
                                </div>
                            )}

                            {selectedUser.rol === 'alumno' && (
                                <>
                                    <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2">
                                        <Tag size={16} className="text-[#D4E655]" /> Intereses Coreográficos
                                    </h4>
                                    <div className="flex flex-wrap gap-2 mb-8">
                                        {ritmosDisponibles.map(ritmo => {
                                            const isActive = editForm.intereses_ritmos.includes(String(ritmo.id));
                                            return (
                                                <button key={ritmo.id} onClick={() => toggleInterest(ritmo.id)} className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase border transition-all ${isActive ? 'bg-[#D4E655] text-black border-[#D4E655] shadow-lg shadow-[#D4E655]/20' : 'bg-[#111] text-gray-500 border-white/5 hover:border-white/30'}`}>
                                                    {ritmo.nombre}
                                                </button>
                                            )
                                        })}
                                    </div>
                                </>
                            )}

                            <h4 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2 border-b border-white/5 pb-2 mt-auto">
                                <Shield size={16} className="text-yellow-500" /> Notas Confidenciales (Staff)
                            </h4>
                            <textarea
                                className="w-full flex-1 min-h-[120px] bg-[#111] border border-white/10 rounded-2xl p-5 text-white text-sm outline-none focus:border-yellow-500/50 resize-none transition-colors mb-6"
                                placeholder="Escribir consideraciones..."
                                value={editForm.obs}
                                onChange={(e) => setEditForm({ ...editForm, obs: e.target.value })}
                            />

                            <button onClick={handleSaveChanges} className="w-full bg-white text-black font-black uppercase py-4 rounded-xl hover:bg-gray-200 transition-all text-xs tracking-widest flex items-center justify-center gap-2 shadow-xl shrink-0 mt-auto">
                                <Save size={16} /> Guardar Ficha
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: AJUSTAR CRÉDITOS MANUALMENTE */}
            {isAdmin && isAjustarCreditosOpen && selectedUser && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-6 shadow-2xl relative max-h-[90vh] flex flex-col">
                        <div className="flex justify-between items-center mb-6 border-b border-white/10 pb-4 shrink-0">
                            <h3 className="text-lg font-black text-white uppercase flex items-center gap-2"><Settings2 className="text-[#D4E655]" /> Ajustar Créditos</h3>
                            <button onClick={() => setIsAjustarCreditosOpen(false)}><X size={20} className="text-gray-500 hover:text-white" /></button>
                        </div>

                        <div className="overflow-y-auto custom-scrollbar pr-2 flex-1">
                            <form id="ajusteCreditosForm" onSubmit={handleAjustarCreditos} className="space-y-6">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-gray-500 uppercase">Regulares</label>
                                        <input type="number" min="0" value={creditosForm.regulares} onChange={e => setCreditosForm({ ...creditosForm, regulares: Number(e.target.value) })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white font-black outline-none focus:border-[#D4E655] text-center" />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-gray-500 uppercase">Especiales</label>
                                        <input type="number" min="0" value={creditosForm.especiales} onChange={e => setCreditosForm({ ...creditosForm, especiales: Number(e.target.value) })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white font-black outline-none focus:border-[#D4E655] text-center" />
                                    </div>
                                </div>

                                <div className="pt-4 border-t border-white/5">
                                    <h4 className="text-[10px] font-black text-[#D4E655] uppercase tracking-widest mb-3">Pases Exclusivos</h4>

                                    <div className="space-y-3 mb-4">
                                        {creditosForm.pases.map((pase, idx) => (
                                            <div key={idx} className="flex items-center gap-3 bg-white/5 p-2 rounded-xl border border-white/10">
                                                <span className="flex-1 text-[10px] font-bold text-gray-300 uppercase truncate" title={pase.referencia}>{pase.referencia}</span>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={pase.cantidad}
                                                    onChange={e => {
                                                        const val = Number(e.target.value);
                                                        setCreditosForm(prev => ({
                                                            ...prev,
                                                            pases: prev.pases.map((p, i) => i === idx ? { ...p, cantidad: val } : p)
                                                        }));
                                                    }}
                                                    className="w-16 bg-black border border-white/10 rounded-lg p-2 text-white font-black outline-none focus:border-[#D4E655] text-center"
                                                />
                                            </div>
                                        ))}
                                        {creditosForm.pases.length === 0 && <p className="text-[10px] text-gray-600 italic uppercase font-bold text-center py-2">Sin pases activos</p>}
                                    </div>

                                    {/* SELECTOR PARA AGREGAR NUEVOS PASES */}
                                    <div className="flex gap-2">
                                        <select
                                            value={nuevoPaseSelect}
                                            onChange={e => setNuevoPaseSelect(e.target.value)}
                                            className="flex-1 bg-[#111] border border-white/10 rounded-xl p-2 text-white text-[10px] uppercase font-bold outline-none focus:border-[#D4E655]"
                                        >
                                            <option value="">+ Agregar Pase a otro Grupo...</option>
                                            {productos.filter(p => p.tipo_clase === 'exclusivo' && p.pase_referencia && !creditosForm.pases.find(x => x.referencia === p.pase_referencia)).map(prod => (
                                                <option key={prod.id} value={prod.pase_referencia!}>{prod.nombre}</option>
                                            ))}
                                        </select>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!nuevoPaseSelect) return;
                                                setCreditosForm(prev => ({
                                                    ...prev,
                                                    pases: [...prev.pases, { referencia: nuevoPaseSelect, cantidad: 1 }]
                                                }));
                                                setNuevoPaseSelect('');
                                            }}
                                            className="bg-white/10 hover:bg-[#D4E655] hover:text-black text-white px-4 rounded-xl text-[10px] font-black uppercase transition-colors"
                                        >
                                            Add
                                        </button>
                                    </div>
                                </div>
                            </form>
                        </div>

                        <div className="mt-6 pt-4 border-t border-white/10 shrink-0">
                            <button form="ajusteCreditosForm" disabled={ajustandoCreditos} type="submit" className="w-full bg-[#D4E655] text-black font-black uppercase py-4 rounded-xl hover:bg-white transition-all text-xs tracking-widest flex items-center justify-center gap-2">
                                {ajustandoCreditos ? <Loader2 className="animate-spin" /> : 'Guardar Cambios'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODALES VIEJOS (Create, Pack, Cobros) */}
            {isCreateOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-6 shadow-2xl relative">
                        <div className="flex justify-between items-center mb-6 border-b border-white/10 pb-4">
                            <h3 className="text-xl font-black text-white uppercase flex items-center gap-2"><UserPlus className="text-[#D4E655]" /> Alta Manual</h3>
                            <button onClick={() => setIsCreateOpen(false)}><X className="text-gray-500 hover:text-white" /></button>
                        </div>
                        <form onSubmit={handleCreateUser} className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-gray-500 uppercase">Rol</label>
                                    <select value={createForm.rol} onChange={e => setCreateForm({ ...createForm, rol: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white text-sm outline-none focus:border-[#D4E655]">
                                        <option value="alumno">Alumno</option>
                                        <option value="profesor">Profesor</option>
                                        <option value="coordinador">Coordinador</option>
                                        {isAdmin && (
                                            <>
                                                <option value="recepcion">Recepción</option>
                                                <option value="auxiliar">Auxiliar</option>
                                                <option value="vendedor">Vendedor</option>
                                                <option value="curador">Curador</option>
                                            </>
                                        )}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-[10px] font-bold text-gray-500 uppercase">DNI (Clave)</label>
                                    <input required type="text" value={createForm.dni} onChange={e => setCreateForm({ ...createForm, dni: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white text-sm outline-none focus:border-[#D4E655]" placeholder="12345678" />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-500 uppercase">Nombre Completo</label>
                                <input required value={createForm.nombre} onChange={e => setCreateForm({ ...createForm, nombre: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white text-sm outline-none focus:border-[#D4E655]" placeholder="Ej: Juan Perez" />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-500 uppercase">Email (Usuario)</label>
                                <input required type="email" value={createForm.email} onChange={e => setCreateForm({ ...createForm, email: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white text-sm outline-none focus:border-[#D4E655]" placeholder="profe@piso2.com" />
                            </div>
                            <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-500 uppercase">Teléfono</label>
                                <input value={createForm.telefono} onChange={e => setCreateForm({ ...createForm, telefono: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-3 text-white text-sm outline-none focus:border-[#D4E655]" placeholder="+54 9 11..." />
                            </div>
                            <div className="bg-yellow-500/5 border border-yellow-500/20 p-3 rounded-xl flex items-start gap-2">
                                <ShieldAlert size={14} className="text-yellow-500 mt-0.5 shrink-0" />
                                <p className="text-[10px] text-yellow-200/80 leading-relaxed">El DNI será la contraseña inicial. Solo un Administrador puede crear perfiles de Recepción, Auxiliar o Admin por seguridad.</p>
                            </div>
                            <button disabled={creating} type="submit" className="w-full bg-[#D4E655] text-black font-black uppercase py-4 rounded-xl hover:bg-white transition-all text-xs tracking-widest flex items-center justify-center gap-2 mt-4">
                                {creating ? <Loader2 className="animate-spin" /> : 'Crear Usuario'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: AMPLIAR PACK (suelta o pack chico -> pack más grande) */}
            {convertOpen && selectedUser && (() => {
                const sueltaSel = sueltas.find(s => s.id === convertForm.packId)
                const prodSel = productos.find(p => p.id === convertForm.productoId)
                // Solo packs del mismo tipo y MÁS GRANDES que el actual.
                const packsCompatibles = sueltaSel ? productos.filter(p => p.tipo_clase === sueltaSel.tipo_clase && Number(p.creditos) > Number(sueltaSel.cantidad_inicial)) : []
                const nombreProd = (x: any) => (Array.isArray(x?.producto) ? x.producto[0]?.nombre : x?.producto?.nombre) || 'Pack'
                const etiquetaPack = (s: any) => `${nombreProd(s)} (${s.cantidad_inicial} ${Number(s.cantidad_inicial) === 1 ? 'clase' : 'clases'})`
                return (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                        <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-8 shadow-2xl relative max-h-[92vh] overflow-y-auto">
                            <div className="flex justify-between items-start mb-6 pb-4 border-b border-white/10">
                                <div>
                                    <h3 className="text-xl font-black text-white uppercase flex items-center gap-2"><Repeat className="text-purple-400" size={20} /> Ampliar pack</h3>
                                    <p className="text-[10px] font-bold text-gray-500 uppercase mt-1">Para: <span className="text-white">{selectedUser.nombre_completo}</span></p>
                                </div>
                                <button onClick={() => setConvertOpen(false)}><X className="text-gray-500 hover:text-white" /></button>
                            </div>

                            {loadingSueltas ? (
                                <div className="flex justify-center py-10"><Loader2 className="animate-spin text-purple-400" /></div>
                            ) : sueltas.length === 0 ? (
                                <p className="text-center text-xs text-gray-500 uppercase font-bold py-10">Este alumno no tiene packs activos para ampliar.</p>
                            ) : (
                                <form onSubmit={handleConvertir} className="space-y-5">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Pack a ampliar</label>
                                        <select required value={convertForm.packId} onChange={e => setConvertForm({ ...convertForm, packId: e.target.value, productoId: '', monto: '' })} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-purple-400">
                                            <option value="" disabled>Elegí el pack...</option>
                                            {sueltas.map(s => (
                                                <option key={s.id} value={s.id}>{etiquetaPack(s)} — pagó ${Number(s.monto_abonado || 0).toLocaleString()} — quedan {Number(s.creditos_restantes)}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {sueltaSel && (
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Ampliar a</label>
                                            <select required value={convertForm.productoId} onChange={e => setConvertPack(e.target.value)} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-purple-400">
                                                <option value="" disabled>Elegí el pack destino...</option>
                                                {packsCompatibles.map(p => (
                                                    <option key={p.id} value={p.id}>{p.nombre} ({p.creditos} clases) - ${p.precio.toLocaleString()}</option>
                                                ))}
                                            </select>
                                            {packsCompatibles.length === 0 && <p className="text-[10px] text-yellow-500/80">No hay packs del mismo tipo ({sueltaSel.tipo_clase}) más grandes que el actual.</p>}
                                        </div>
                                    )}

                                    {prodSel && sueltaSel && (
                                        <>
                                            <div className="bg-purple-500/5 border border-purple-500/20 rounded-xl p-3 text-[11px] text-gray-300 leading-relaxed">
                                                Pack destino: <b className="text-white">${Number(prodSel.precio).toLocaleString()}</b> − ya pagó <b className="text-white">${Number(sueltaSel.monto_abonado || 0).toLocaleString()}</b> = <b className="text-purple-300">${Math.max(0, Number(prodSel.precio) - Number(sueltaSel.monto_abonado || 0)).toLocaleString()}</b> a cobrar. Le quedarán <b className="text-white">{Number(sueltaSel.creditos_restantes) + (Number(prodSel.creditos) - Number(sueltaSel.cantidad_inicial))}</b> créditos.
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Diferencia a cobrar ($)</label>
                                                <div className="relative">
                                                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-bold">$</span>
                                                    <input type="number" value={convertForm.monto} onChange={e => setConvertForm({ ...convertForm, monto: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl py-3 pl-8 pr-4 text-white text-sm font-black outline-none focus:border-purple-400" />
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-3 gap-2">
                                                {['efectivo', 'transferencia', 'mercadopago'].map(m => (
                                                    <button type="button" key={m} onClick={() => setConvertForm({ ...convertForm, metodo: m })} className={`p-3 rounded-xl border text-[10px] font-black uppercase transition-all ${convertForm.metodo === m ? 'bg-purple-500 border-purple-500 text-white' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}>{m === 'mercadopago' ? 'Tarjeta/MP' : m}</button>
                                                ))}
                                            </div>
                                            <button disabled={convirtiendo} type="submit" className="w-full bg-purple-500 text-white font-black uppercase py-4 rounded-xl hover:bg-purple-600 transition-all text-xs tracking-widest flex items-center justify-center gap-2">
                                                {convirtiendo ? <Loader2 className="animate-spin" size={16} /> : <Repeat size={16} />} Ampliar y cobrar
                                            </button>
                                        </>
                                    )}
                                </form>
                            )}
                        </div>
                    </div>
                )
            })()}

            {/* MODAL: CAMBIAR PACK (corrección: compró el pack equivocado) */}
            {cambiarOpen && selectedUser && (() => {
                const nombreProd = (x: any) => (Array.isArray(x?.producto) ? x.producto[0]?.nombre : x?.producto?.nombre) || 'Pack'
                // Solo packs SIN usar (créditos intactos): cambiar uno ya usado rompería la cuenta.
                const packsSinUsar = (sueltas || []).filter(s => Number(s.creditos_restantes) === Number(s.cantidad_inicial))
                const packSel = packsSinUsar.find(s => s.id === cambiarForm.packId)
                const prodSel = productos.find(p => p.id === cambiarForm.productoId)
                const productosDestino = productos.filter(p => Number(p.creditos) > 0)
                return (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                        <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-8 shadow-2xl relative max-h-[92vh] overflow-y-auto">
                            <div className="flex justify-between items-start mb-6 pb-4 border-b border-white/10">
                                <div>
                                    <h3 className="text-xl font-black text-white uppercase flex items-center gap-2"><RefreshCw className="text-sky-400" size={20} /> Cambiar pack</h3>
                                    <p className="text-[10px] font-bold text-gray-500 uppercase mt-1">Para: <span className="text-white">{selectedUser.nombre_completo}</span></p>
                                </div>
                                <button onClick={() => setCambiarOpen(false)}><X className="text-gray-500 hover:text-white" /></button>
                            </div>

                            <div className="bg-sky-500/5 border border-sky-500/20 rounded-xl p-3 text-[11px] text-gray-300 leading-relaxed mb-5">
                                Para corregir cuando el alumno <b className="text-white">compró el pack equivocado</b>. Cambia el pack por otro cualquiera (otro tipo, más chico o más grande) <b className="text-white">sin cobrar ni devolver</b>: lo ya abonado se mantiene como reserva del pack nuevo. Solo packs <b className="text-white">sin usar</b>.
                            </div>

                            {loadingSueltas ? (
                                <div className="flex justify-center py-10"><Loader2 className="animate-spin text-sky-400" /></div>
                            ) : packsSinUsar.length === 0 ? (
                                <p className="text-center text-xs text-gray-500 uppercase font-bold py-10">Este alumno no tiene packs sin usar para cambiar.</p>
                            ) : (
                                <form onSubmit={handleCambiar} className="space-y-5">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Pack a cambiar</label>
                                        <select required value={cambiarForm.packId} onChange={e => setCambiarForm({ ...cambiarForm, packId: e.target.value, productoId: '' })} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-sky-400">
                                            <option value="" disabled>Elegí el pack...</option>
                                            {packsSinUsar.map(s => (
                                                <option key={s.id} value={s.id}>{nombreProd(s)} ({s.cantidad_inicial} clases) — pagó ${Number(s.monto_abonado || 0).toLocaleString()}</option>
                                            ))}
                                        </select>
                                    </div>

                                    {packSel && (
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Cambiar por</label>
                                            <select required value={cambiarForm.productoId} onChange={e => setCambiarForm({ ...cambiarForm, productoId: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-sky-400">
                                                <option value="" disabled>Elegí el pack nuevo...</option>
                                                {productosDestino.map(p => (
                                                    <option key={p.id} value={p.id}>{p.nombre} ({p.creditos} clases) - ${Number(p.precio).toLocaleString()}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    {prodSel && packSel && (
                                        <>
                                            <div className="bg-sky-500/5 border border-sky-500/20 rounded-xl p-3 text-[11px] text-gray-300 leading-relaxed">
                                                Pack nuevo: <b className="text-white">{prodSel.nombre}</b> → <b className="text-white">{prodSel.creditos}</b> créditos. Precio <b className="text-white">${Number(prodSel.precio).toLocaleString()}</b> − ya abonó <b className="text-white">${Number(packSel.monto_abonado || 0).toLocaleString()}</b> = <b className="text-sky-300">${Math.max(0, Number(prodSel.precio) - Number(packSel.monto_abonado || 0)).toLocaleString()}</b> que le quedan por pagar. No se cobra nada ahora.
                                            </div>
                                            <button disabled={cambiando} type="submit" className="w-full bg-sky-500 text-white font-black uppercase py-4 rounded-xl hover:bg-sky-600 transition-all text-xs tracking-widest flex items-center justify-center gap-2">
                                                {cambiando ? <Loader2 className="animate-spin" size={16} /> : <RefreshCw size={16} />} Cambiar pack
                                            </button>
                                        </>
                                    )}
                                </form>
                            )}
                        </div>
                    </div>
                )
            })()}

            {isPackModalOpen && selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-8 shadow-2xl relative">
                        <div className="flex justify-between items-start mb-6 pb-4 border-b border-white/10">
                            <div>
                                <h3 className="text-xl font-black text-white uppercase flex items-center gap-2"><CreditCard className="text-[#D4E655]" size={20} /> Cargar Pack</h3>
                                <p className="text-[10px] font-bold text-gray-500 uppercase mt-1">Para: <span className="text-white">{selectedUser.nombre_completo}</span></p>
                            </div>
                            <button onClick={() => setIsPackModalOpen(false)}><X className="text-gray-500 hover:text-white" /></button>
                        </div>
                        <form onSubmit={handleAssignPack} className="space-y-5">
                            <div className="space-y-2">
                                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Seleccionar Pack</label>
                                <select required value={packForm.packId} onChange={e => handlePackSelectionChange(e.target.value)} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-[#D4E655]">
                                    <option value="" disabled>Seleccioná un producto...</option>
                                    {productos.map(p => (
                                        <option key={p.id} value={p.id}>{p.nombre} ({p.creditos} clases) - ${p.precio.toLocaleString()}</option>
                                    ))}
                                </select>
                            </div>
                            {packForm.packId && (
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Monto a Cobrar ($)</label>
                                        <div className="relative">
                                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-bold">$</span>
                                            <input type="number" required value={packForm.monto} onChange={e => setPackForm({ ...packForm, monto: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl py-3 pl-8 pr-4 text-white text-sm font-black outline-none focus:border-[#D4E655] transition-all" placeholder="Ej: 15000" />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Método de Pago</label>
                                        <div className="grid grid-cols-3 gap-3">
                                            <button type="button" onClick={() => changePackMethod('efectivo')} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${packForm.metodo === 'efectivo' ? 'bg-[#D4E655] border-[#D4E655] text-black font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}><Wallet size={16} /> Efectivo</button>
                                            <button type="button" onClick={() => changePackMethod('transferencia')} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${packForm.metodo === 'transferencia' ? 'bg-[#D4E655] border-[#D4E655] text-black font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}><Landmark size={16} /> Transf.</button>
                                            <button type="button" onClick={() => changePackMethod('tarjeta')} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${packForm.metodo === 'tarjeta' ? 'bg-[#D4E655] border-[#D4E655] text-black font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}><CreditCard size={16} /> Tarjeta</button>
                                        </div>
                                    </div>
                                </div>
                            )}
                            <div className="bg-[#111] border border-white/5 p-4 rounded-xl flex items-start gap-3">
                                <Calendar size={16} className="text-blue-400 mt-0.5 shrink-0" />
                                <div>
                                    <p className="text-[10px] text-white font-bold uppercase tracking-widest mb-1">Vencimiento Automático</p>
                                    <p className="text-[10px] text-gray-400 leading-relaxed">El sistema le otorgará <strong>30 días exactos</strong> a partir de hoy para utilizar estos créditos.</p>
                                </div>
                            </div>
                            <button disabled={assigningPack} type="submit" className="w-full bg-[#D4E655] text-black font-black uppercase py-4 rounded-xl hover:bg-white transition-all text-xs tracking-widest flex items-center justify-center gap-2 mt-4 shadow-lg">
                                {assigningPack ? <Loader2 className="animate-spin" /> : 'Confirmar Carga'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {isCobroLigaOpen && selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-8 shadow-2xl relative">
                        <div className="flex justify-between items-start mb-6 pb-4 border-b border-white/10">
                            <div>
                                <h3 className="text-xl font-black text-white uppercase flex items-center gap-2"><Trophy className="text-[#D4E655]" size={20} /> Cobrar La Liga</h3>
                                <p className="text-[10px] font-bold text-gray-500 uppercase mt-1">Para: <span className="text-white">{selectedUser.nombre_completo}</span></p>
                            </div>
                            <button onClick={() => setIsCobroLigaOpen(false)}><X className="text-gray-500 hover:text-white" /></button>
                        </div>

                        <form onSubmit={handleCobrarLigaManual} className="space-y-5">
                            <div className="space-y-2">
                                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Monto Base de la Cuota ($)</label>
                                <input required type="number" value={cobroLigaForm.monto} onChange={e => setCobroLigaForm({ ...cobroLigaForm, monto: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-[#D4E655]" placeholder="Ej: 15000" />
                            </div>

                            {selectedUser.porcentaje_beca_liga > 0 && cobroLigaForm.monto && (
                                <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-xl flex flex-col gap-2">
                                    <div className="flex justify-between text-xs text-gray-400"><span>Monto Base:</span><span>${Number(cobroLigaForm.monto).toLocaleString()}</span></div>
                                    <div className="flex justify-between text-xs text-emerald-400 font-bold"><span>Beca Liga ({selectedUser.porcentaje_beca_liga}%):</span><span>- ${((Number(cobroLigaForm.monto) * selectedUser.porcentaje_beca_liga) / 100).toLocaleString()}</span></div>
                                    <div className="h-px bg-white/10 my-1"></div>
                                    <div className="flex justify-between text-lg text-white font-black"><span>Total a Cobrar:</span><span>${(Number(cobroLigaForm.monto) - ((Number(cobroLigaForm.monto) * selectedUser.porcentaje_beca_liga) / 100)).toLocaleString()}</span></div>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Método de Pago</label>
                                <div className="grid grid-cols-2 gap-4">
                                    <button type="button" onClick={() => setCobroLigaForm({ ...cobroLigaForm, metodo: 'efectivo' })} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${cobroLigaForm.metodo === 'efectivo' ? 'bg-[#D4E655] border-[#D4E655] text-black font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}>
                                        <Wallet size={16} /> Efectivo
                                    </button>
                                    <button type="button" onClick={() => setCobroLigaForm({ ...cobroLigaForm, metodo: 'transferencia' })} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${cobroLigaForm.metodo === 'transferencia' ? 'bg-[#D4E655] border-[#D4E655] text-black font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}>
                                        <CreditCard size={16} /> Transf.
                                    </button>
                                </div>
                            </div>

                            <button disabled={assigningPack} type="submit" className="w-full bg-[#D4E655] text-black font-black uppercase py-4 rounded-xl hover:bg-white transition-all text-xs tracking-widest flex items-center justify-center gap-2 mt-4 shadow-lg">
                                {assigningPack ? <Loader2 className="animate-spin" /> : 'Confirmar Cobro'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {isCobroCompaniaOpen && selectedUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in">
                    <div className="bg-[#09090b] border border-white/10 w-full max-w-md rounded-2xl p-8 shadow-2xl relative">
                        <div className="flex justify-between items-start mb-6 pb-4 border-b border-white/10">
                            <div>
                                <h3 className="text-xl font-black text-white uppercase flex items-center gap-2"><UsersRound className="text-blue-500" size={20} /> Cobrar Compañía</h3>
                                <p className="text-[10px] font-bold text-gray-500 uppercase mt-1">Para: <span className="text-white">{selectedUser.nombre_completo}</span></p>
                            </div>
                            <button onClick={() => setIsCobroCompaniaOpen(false)}><X className="text-gray-500 hover:text-white" /></button>
                        </div>

                        <form onSubmit={handleCobrarCompaniaManual} className="space-y-5">
                            {selectedUser.companias && selectedUser.companias.length > 1 && (
                                <div className="space-y-2">
                                    <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">¿Qué compañía vas a cobrar?</label>
                                    <select required value={cobroCompaniaForm.companiaId} onChange={e => setCobroCompaniaForm({ ...cobroCompaniaForm, companiaId: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-blue-500">
                                        <option value="" disabled>Elegí una compañía...</option>
                                        {selectedUser.companias.map((c: any) => (
                                            <option key={c.id} value={c.id}>{c.nombre}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Monto Base ($)</label>
                                <input required type="number" value={cobroCompaniaForm.monto} onChange={e => setCobroCompaniaForm({ ...cobroCompaniaForm, monto: e.target.value })} className="w-full bg-[#111] border border-white/10 rounded-xl p-4 text-white text-sm outline-none focus:border-blue-500" placeholder="Ej: 15000" />
                            </div>

                            {selectedUser.porcentaje_beca_compania > 0 && cobroCompaniaForm.monto && (
                                <div className="bg-teal-500/10 border border-teal-500/20 p-4 rounded-xl flex flex-col gap-2">
                                    <div className="flex justify-between text-xs text-gray-400"><span>Monto Base:</span><span>${Number(cobroCompaniaForm.monto).toLocaleString()}</span></div>
                                    <div className="flex justify-between text-xs text-teal-400 font-bold"><span>Beca Grupo ({selectedUser.porcentaje_beca_compania}%):</span><span>- ${((Number(cobroCompaniaForm.monto) * selectedUser.porcentaje_beca_compania) / 100).toLocaleString()}</span></div>
                                    <div className="h-px bg-white/10 my-1"></div>
                                    <div className="flex justify-between text-lg text-white font-black"><span>Total a Pagar:</span><span>${(Number(cobroCompaniaForm.monto) - ((Number(cobroCompaniaForm.monto) * selectedUser.porcentaje_beca_compania) / 100)).toLocaleString()}</span></div>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest">Método de Pago</label>
                                <div className="grid grid-cols-2 gap-4">
                                    <button type="button" onClick={() => setCobroCompaniaForm({ ...cobroCompaniaForm, metodo: 'efectivo' })} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${cobroCompaniaForm.metodo === 'efectivo' ? 'bg-blue-600 border-blue-500 text-white font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}><Wallet size={16} /> Efectivo</button>
                                    <button type="button" onClick={() => setCobroCompaniaForm({ ...cobroCompaniaForm, metodo: 'transferencia' })} className={`p-4 rounded-xl border flex items-center justify-center gap-2 transition-all ${cobroCompaniaForm.metodo === 'transferencia' ? 'bg-blue-600 border-blue-500 text-white font-black' : 'bg-transparent border-white/10 text-gray-500 hover:border-white/30'}`}><CreditCard size={16} /> Transf.</button>
                                </div>
                            </div>

                            <button disabled={assigningPack} type="submit" className="w-full bg-blue-600 text-white font-black uppercase py-4 rounded-xl hover:bg-blue-500 transition-all text-xs tracking-widest flex items-center justify-center gap-2 mt-4">
                                {assigningPack ? <Loader2 className="animate-spin" /> : 'Confirmar Cobro'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

        </div>
    )
}

export default function UsuariosPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-[#050505] flex items-center justify-center"><Loader2 className="animate-spin text-[#D4E655] w-10 h-10" /></div>}>
            <UsuariosContent />
        </Suspense>
    )
}