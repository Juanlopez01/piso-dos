'use client'

import { useState, useEffect, Suspense } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { Menu, X, LogOut, UserCircle, Shield, Radio, LogIn, UsersRound, Zap, KeyRound } from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import { menuItems, menuGroups } from '@/config/menu'
import { useCash } from '@/context/CashContext'
import { getConsultasPendientesCountAction } from '@/app/actions/consultas'
import { toast } from 'sonner'

function MobileNavContent() {
    const [isOpen, setIsOpen] = useState(false)
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const [unreadNotifs, setUnreadNotifs] = useState(0)
    const [consultasPend, setConsultasPend] = useState(0)
    const [isLoggingOut, setIsLoggingOut] = useState(false)

    const [supabase] = useState(() => createClient())
    const { userRole, isBoxOpen, hasLigaAccess, hasCompaniaAccess, hasAdminFinanzas, hasAccesoCuraduria, hasEventosGestion, hasLiga27, isLoading, userId } = useCash()

    useEffect(() => {
        setIsOpen(false)
    }, [pathname, searchParams])

    useEffect(() => {
        if (!isLoading && userId && userRole && userRole !== 'visitante') {
            const fetchNotifs = async () => {
                const { count } = await supabase
                    .from('notificaciones')
                    .select('*', { count: 'exact', head: true })
                    .eq('usuario_id', userId)
                    .eq('leido', false)
                setUnreadNotifs(count || 0)
            }
            fetchNotifs()
        }
    }, [pathname, isLoading, userId, userRole, supabase])

    // Consultas pendientes (poll cada 20s), solo staff.
    useEffect(() => {
        if (isLoading || (userRole !== 'admin' && userRole !== 'recepcion')) return
        let vivo = true
        const traer = async () => {
            const r = await getConsultasPendientesCountAction()
            if (vivo && r.ok) setConsultasPend(r.count)
        }
        traer()
        const id = setInterval(traer, 20000)
        return () => { vivo = false; clearInterval(id) }
    }, [isLoading, userRole, pathname])

    const visibleItems = menuItems.filter(item => {
        // Validación de permisos estricta
        if (item.name === 'La Liga' && !(hasLigaAccess || hasLiga27)) return false;
        if (item.name === 'Grupos' && !hasCompaniaAccess && userRole !== 'profesor') return false;
        // Libro de administración: SOLO usuarios con el flag (Nico/Santi), no por rol.
        if (item.name === 'Administración') return hasAdminFinanzas;
        // Métricas de recepción: administración (flag) siempre; además los admin (ver lista).
        if (item.name === 'Métricas' && hasAdminFinanzas) return true;
        // Permiso aditivo de curaduría: da Curaduría + Eventos + Cartelera a cualquier rol (ej. un profe como Chifle).
        if ((item.name === 'Curaduría' || item.name === 'Eventos' || item.name === 'Cartelera') && hasAccesoCuraduria) return true;
        // Gestión de Eventos (sin Curaduría): da Eventos + Cartelera a cualquier rol (ej. una alumna a cargo de Eventos).
        if ((item.name === 'Eventos' || item.name === 'Cartelera') && hasEventosGestion) return true;

        if ((userRole === 'alumno' || userRole === 'profesor') && item.name === 'Agenda') return false;

        // Vistas base por rol
        if (userRole === 'admin') return [
            'Inicio',
            'Agenda',
            'Propuestas',
            'Alumnos / Profes',
            'Staff / Equipo',
            'Productos',
            'La Liga',
            'Grupos',
            'Talents',
            'Asistente',
            'Consultas', 'Resumen Clases', 'Fotos de clases',
            'Eventos',
            'Cartelera',
            'Curaduría',
            'Piso 2 On Tour',
            'Liquidaciones',
            'Pagos La Liga',
            'Remarketing',
            'Métricas',
            'Caja',
            'Ventas',
            'Sedes',
            'Notificaciones',
            'Mi Perfil'
        ].includes(item.name)
        if (userRole === 'visitante') return ['Inicio', 'Propuestas'].includes(item.name)

        if (userRole === 'profesor') {
            // Doble función: su panel de profe + comprar créditos y reservar como alumno (todo en Propuestas).
            return ['Inicio', 'Propuestas', 'Mis Clases', 'Mis Pagos', 'Compañías', 'La Liga', 'Notificaciones', 'Mi Perfil', 'Sumate a Talent'].includes(item.name)
        }

        if (userRole === 'recepcion') {
            if (!isBoxOpen)
                return [
                    'Inicio',
                    'Agenda',
                    'Caja',
                    'Mi Perfil',
                    'Propuestas',
                    'Notificaciones',
                    'La Liga',
                    'Grupos',
                    'Consultas', 'Resumen Clases', 'Fotos de clases',
                    'Eventos',
                    'Cartelera',
                    'Curaduría',
                    'Pagos La Liga',
                    'Piso 2 On Tour'
                ].includes(item.name)
            return ['Inicio', 'Agenda', 'Alumnos / Profes', 'Propuestas', 'Alquileres', 'Productos', 'Caja', 'Liquidaciones', 'Pagos La Liga', 'Remarketing', 'Notificaciones', 'Mi Perfil', 'La Liga', 'Grupos', 'Consultas', 'Resumen Clases', 'Fotos de clases', 'Eventos', 'Cartelera', 'Curaduría', 'Piso 2 On Tour'].includes(item.name)
        }

        // 🚀 ROL AUXILIAR: Mismo menú cerrado que recepción, ve Grupos y Alquileres pero NUNCA La Liga.
        if (userRole === 'auxiliar') {
            if (!isBoxOpen) return ['Inicio', 'Agenda', 'Caja', 'Mi Perfil', 'Propuestas', 'Notificaciones', 'Grupos', 'Alquileres'].includes(item.name)
            return ['Inicio', 'Agenda', 'Propuestas', 'Caja', 'Notificaciones', 'Mi Perfil', 'Grupos', 'Alquileres'].includes(item.name)
        }

        // 🚀 ROL COORDINADOR: Ve La Liga y Grupos (sujetos a su llavero que ya validamos arriba), y su perfil.
        if (userRole === 'coordinador') {
            return ['Inicio', 'Propuestas', 'Notificaciones', 'Mi Perfil', 'La Liga', 'Grupos', 'Sumate a Talent'].includes(item.name)
        }

        // 🎭 ROL CURADOR (Chifle): Curaduría + Eventos + Cartelera + básicos.
        if (userRole === 'curador') {
            return ['Inicio', 'Curaduría', 'Eventos', 'Cartelera', 'Notificaciones', 'Mi Perfil'].includes(item.name)
        }

        // 🎟️ JEFE DE SALA (Wally): programa las funciones y entradas en la ticketera.
        if (userRole === 'jefe_sala') {
            return ['Inicio', 'Eventos', 'Cartelera', 'Notificaciones', 'Mi Perfil'].includes(item.name)
        }

        // 🔧 TÉCNICA (Ana/More/Abraham): entra a Eventos para cargar la ficha técnica.
        if (userRole === 'tecnica') {
            return ['Inicio', 'Eventos', 'Cartelera', 'Notificaciones', 'Mi Perfil'].includes(item.name)
        }

        // 🎤 AUDICIONES (staff de gira): carga participantes de Piso 2 On Tour.
        if (userRole === 'audiciones') {
            return ['Inicio', 'Piso 2 On Tour', 'Notificaciones', 'Mi Perfil'].includes(item.name)
        }

        return item.roles.includes(userRole || 'visitante')
    })

    const handleSignOut = async () => {
        if (isLoggingOut) return;
        if ((userRole === 'recepcion' || userRole === 'auxiliar') && isBoxOpen) {
            return toast.error('¡Caja Abierta! Cerrala antes de salir.')
        }
        setIsLoggingOut(true)
        try {
            await supabase.auth.signOut()
        } finally {
            window.location.href = '/'
        }
    }

    const checkIsActive = (itemName: string, itemHref: string) => {
        if (itemName === 'Staff / Equipo') {
            return pathname === '/usuarios' && searchParams.get('ver') === 'staff';
        } else if (itemName === 'Alumnos / Profes') {
            return pathname === '/usuarios' && searchParams.get('ver') !== 'staff';
        }
        return pathname === itemHref;
    }

    if (isLoading) return null

    return (
        <div className="md:hidden relative z-50">
            <div className="fixed bottom-0 left-0 right-0 bg-[#09090b] border-t border-white/10 h-16 flex items-center justify-around px-4 z-40 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
                {visibleItems.slice(0, 4).map((item) => {
                    const isActive = checkIsActive(item.name, item.href)
                    return (
                        <Link key={item.name} href={item.href} className={`flex flex-col items-center justify-center w-16 h-full gap-1 transition-colors relative ${isActive ? 'text-[#D4E655]' : 'text-gray-500 hover:text-white'}`}>
                            {isActive && <div className="absolute top-0 w-8 h-1 bg-[#D4E655] rounded-b-full shadow-[0_0_10px_rgba(212,230,85,0.5)]"></div>}
                            <div className="relative">
                                <item.icon size={20} strokeWidth={isActive ? 2.5 : 2} className={isActive ? 'mt-1' : ''} />
                                {item.name === 'Notificaciones' && unreadNotifs > 0 && (
                                    <span className="absolute -top-1.5 -right-2 w-4 h-4 bg-red-500 text-white rounded-full text-[8px] font-black flex items-center justify-center border border-black shadow-lg">
                                        {unreadNotifs}
                                    </span>
                                )}
                            </div>
                            <span className="text-[8px] font-black uppercase tracking-wider">{item.name}</span>
                        </Link>
                    )
                })}
                <button onClick={() => setIsOpen(!isOpen)} className="flex flex-col items-center justify-center w-16 h-full gap-1 text-gray-500 hover:text-white transition-colors">
                    <Menu size={20} />
                    <span className="text-[8px] font-black uppercase tracking-wider">Menú</span>
                </button>
            </div>

            {isOpen && (
                <div className="fixed inset-0 bg-black/95 backdrop-blur-md z-50 flex flex-col animate-in fade-in slide-in-from-bottom-10 pb-16">
                    <div className="flex justify-between items-center p-6 border-b border-white/10">
                        <span className="font-black text-2xl tracking-tighter text-white">PISO<span className="text-[#D4E655]">2</span></span>
                        <button onClick={() => setIsOpen(false)} className="p-2 bg-white/5 rounded-full text-white"><X size={20} /></button>
                    </div>

                    <div className="p-4 px-6 flex items-center gap-2 border-b border-white/5 pb-4">
                        {userRole === 'admin' ? <Shield size={14} className="text-red-500" /> : userRole === 'recepcion' ? <Radio size={14} className="text-blue-500" /> : userRole === 'auxiliar' ? <Zap size={14} className="text-purple-500" /> : userRole === 'coordinador' ? <KeyRound size={14} className="text-pink-500" /> : userRole === 'visitante' ? <UserCircle size={14} className="text-gray-500" /> : <UsersRound size={14} className="text-[#D4E655]" />}
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Conectado como: {userRole || 'visitante'}</span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-1 custom-scrollbar">
                        {menuGroups.map(grupo => {
                            const items = visibleItems.filter(it => (it as any).grupo === grupo.key)
                            if (!items.length) return null
                            return (
                                <div key={grupo.key} className="pt-1">
                                    {grupo.label && (
                                        <p className="px-4 pt-3 pb-1.5 text-[9px] font-black text-gray-600 uppercase tracking-[0.2em]">{grupo.label}</p>
                                    )}
                                    <div className="space-y-2">
                                        {items.map((item) => {
                                            const isActive = checkIsActive(item.name, item.href)
                                            return (
                                                <Link key={item.name} href={item.href} className={`flex items-center gap-4 px-4 py-4 rounded-xl text-sm font-bold uppercase tracking-widest transition-all ${isActive ? 'bg-[#D4E655] text-black shadow-lg' : 'text-gray-300 hover:text-white bg-white/5 hover:bg-white/10'}`}>
                                                    <item.icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                                                    {item.name}
                                                    {item.name === 'Notificaciones' && unreadNotifs > 0 && (
                                                        <span className={`ml-auto w-6 h-6 flex items-center justify-center rounded-full text-[10px] font-black ${isActive ? 'bg-black text-[#D4E655]' : 'bg-[#D4E655] text-black'}`}>
                                                            {unreadNotifs}
                                                        </span>
                                                    )}
                                                    {item.name === 'Consultas' && consultasPend > 0 && (
                                                        <span className={`ml-auto min-w-6 h-6 px-1.5 flex items-center justify-center rounded-full text-[10px] font-black ${isActive ? 'bg-black text-[#D4E655]' : 'bg-red-500 text-white'}`}>
                                                            {consultasPend}
                                                        </span>
                                                    )}
                                                </Link>
                                            )
                                        })}
                                    </div>
                                </div>
                            )
                        })}
                    </div>

                    <div className="p-6 border-t border-white/10 mt-auto">
                        {userRole === 'visitante' ? (
                            <Link href="/login" className="flex items-center justify-center gap-3 px-4 py-4 rounded-xl text-sm font-black uppercase tracking-widest transition-all bg-[#D4E655] text-black shadow-[0_0_20px_rgba(212,230,85,0.3)]">
                                <LogIn size={20} /> Iniciar Sesión
                            </Link>
                        ) : (
                            <button onClick={handleSignOut} disabled={isLoggingOut} className="w-full flex items-center justify-center gap-3 px-4 py-4 rounded-xl text-sm font-black uppercase tracking-widest transition-all bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-white disabled:opacity-50">
                                <LogOut size={20} /> {isLoggingOut ? 'Saliendo...' : 'Cerrar Sesión'}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}

export default function MobileNav() {
    return (
        <Suspense fallback={<div className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-[#09090b] border-t border-white/10 z-40" />}>
            <MobileNavContent />
        </Suspense>
    )
}