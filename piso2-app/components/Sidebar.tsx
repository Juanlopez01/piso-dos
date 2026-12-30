'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { LogOut, UserCircle, Shield, Radio, LogIn, UsersRound, Zap, KeyRound } from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import { menuItems, menuGroups } from '@/config/menu'
import { useCash } from '@/context/CashContext'
import { getConsultasPendientesCountAction } from '@/app/actions/consultas'
import { toast } from 'sonner'
import { useState, useEffect, Suspense } from 'react'

function SidebarContent() {
    const pathname = usePathname()
    const searchParams = useSearchParams()

    const [supabase] = useState(() => createClient())

    const [isLoggingOut, setIsLoggingOut] = useState(false)
    const [unreadNotifs, setUnreadNotifs] = useState(0)
    const [consultasPend, setConsultasPend] = useState(0)

    const { userRole, isBoxOpen, hasLigaAccess, hasCompaniaAccess, hasAdminFinanzas, hasAccesoCuraduria, hasEventosGestion, hasLiga27, isLoading, userId } = useCash()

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

    // Contador de consultas pendientes en el menú (poll cada 20s), solo staff.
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
        // "La Liga" (/la-liga) la ve quien tiene la formación actual O inscripción a La Liga 2027.
        if (item.name === 'La Liga' && !(hasLigaAccess || hasLiga27)) return false;
        if (item.name === 'Grupos' && !hasCompaniaAccess) return false;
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
        if (userRole === 'admin') return ['Inicio', 'Agenda', 'Alquileres', 'Propuestas', 'Alumnos / Profes', 'Staff / Equipo', 'Productos', 'La Liga', 'Grupos', 'Talents', 'Asistente', 'Consultas', 'Resumen Clases', 'Fotos de clases', 'Eventos', 'Cartelera', 'Curaduría', 'Piso 2 On Tour', 'Caja', 'Liquidaciones', 'Pagos La Liga', 'Remarketing', 'Métricas', 'Ventas', 'Sedes', 'Notificaciones', 'Mi Perfil'].includes(item.name)
        if (userRole === 'visitante') return ['Inicio', 'Propuestas'].includes(item.name)

        if (userRole === 'profesor') {
            // Doble función: además de su panel de profe, puede comprar créditos
            // y reservar/tomar clases como alumno (todo en Propuestas).
            return ['Inicio', 'Propuestas', 'Mis Clases', 'Mis Pagos', 'Grupos', 'La Liga', 'Notificaciones', 'Mi Perfil', 'Sumate a Talent'].includes(item.name)
        }

        if (userRole === 'recepcion') {
            if (!isBoxOpen) return ['Inicio', 'Agenda', 'Caja', 'Mi Perfil', 'Propuestas', 'Notificaciones', 'La Liga', 'Pagos La Liga', 'Grupos', 'Consultas', 'Resumen Clases', 'Fotos de clases', 'Eventos', 'Cartelera', 'Curaduría', 'Piso 2 On Tour'].includes(item.name)
            return ['Inicio', 'Agenda', 'Propuestas', 'Alumnos / Profes', 'Alquileres', 'Productos', 'Caja', 'Liquidaciones', 'Pagos La Liga', 'Remarketing', 'Notificaciones', 'Mi Perfil', 'La Liga', 'Grupos', 'Consultas', 'Resumen Clases', 'Fotos de clases', 'Eventos', 'Cartelera', 'Curaduría', 'Piso 2 On Tour'].includes(item.name)
        }

        // 🚀 ROL AUXILIAR: Ve Grupos y Alquileres, pero NUNCA La Liga.
        if (userRole === 'auxiliar') {
            if (!isBoxOpen) return ['Inicio', 'Agenda', 'Caja', 'Mi Perfil', 'Propuestas', 'Notificaciones', 'Grupos', 'Alquileres'].includes(item.name)
            return ['Inicio', 'Agenda', 'Propuestas', 'Caja', 'Notificaciones', 'Mi Perfil', 'Grupos', 'Alquileres'].includes(item.name)
        }

        // 🚀 ROL COORDINADOR: Ve La Liga y Grupos (sujetos a su llavero que ya validamos arriba en `hasLigaAccess/hasCompaniaAccess`), y su perfil. No ve caja ni agenda de recepcion.
        if (userRole === 'coordinador') {
            return ['Inicio', 'Propuestas', 'Notificaciones', 'Mi Perfil', 'La Liga', 'Grupos', 'Sumate a Talent'].includes(item.name)
        }

        // 🎭 ROL CURADOR (Chifle): Curaduría (ve postulaciones y elige) + Eventos + básicos.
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

        // 🎤 AUDICIONES (staff de gira): carga participantes de las audiciones.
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

    if (isLoading) return <div className="w-64 bg-[#09090b] border-r border-white/5 hidden md:flex" />

    return (
        <aside className="w-64 bg-[#09090b] border-r border-white/5 hidden md:flex flex-col h-screen sticky top-0">
            <div className="p-6 border-b border-white/5 flex items-center justify-between">
                <Link href="/" className="font-black text-2xl tracking-tighter text-white hover:text-[#D4E655] transition-colors">
                    PISO<span className="text-[#D4E655]">2</span>
                </Link>
            </div>

            <nav className="flex-1 overflow-y-auto p-4 space-y-1 custom-scrollbar">
                <div className="mb-4 px-3">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest flex items-center gap-2">
                        {userRole === 'admin' ? <Shield size={12} className="text-red-500" /> : userRole === 'recepcion' ? <Radio size={12} className="text-blue-500" /> : userRole === 'auxiliar' ? <Zap size={12} className="text-purple-500" /> : userRole === 'coordinador' ? <KeyRound size={12} className="text-pink-500" /> : userRole === 'visitante' ? <UserCircle size={12} /> : <UsersRound size={12} />}
                        {userRole || 'visitante'}
                    </p>
                </div>

                {menuGroups.map(grupo => {
                    const items = visibleItems.filter(it => (it as any).grupo === grupo.key)
                    if (!items.length) return null
                    return (
                        <div key={grupo.key} className="pt-1">
                            {grupo.label && (
                                <p className="px-3 pt-3 pb-1 text-[9px] font-black text-gray-600 uppercase tracking-[0.2em]">{grupo.label}</p>
                            )}
                            {items.map((item) => {
                                let isActive = false;
                                if (item.name === 'Staff / Equipo') {
                                    isActive = pathname === '/usuarios' && searchParams.get('ver') === 'staff';
                                } else if (item.name === 'Alumnos / Profes') {
                                    isActive = pathname === '/usuarios' && searchParams.get('ver') !== 'staff';
                                } else {
                                    isActive = pathname === item.href;
                                }
                                return (
                                    <Link
                                        key={item.name}
                                        href={item.href}
                                        className={`flex items-center gap-3 px-3 py-3 rounded-xl text-xs font-bold uppercase tracking-wide transition-all ${isActive ? 'bg-[#D4E655] text-black shadow-lg' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                                    >
                                        <item.icon size={18} strokeWidth={isActive ? 2.5 : 2} />
                                        {item.name}
                                        {item.name === 'Notificaciones' && unreadNotifs > 0 && (
                                            <span className={`ml-auto w-5 h-5 flex items-center justify-center rounded-full text-[9px] font-black ${isActive ? 'bg-black text-[#D4E655]' : 'bg-[#D4E655] text-black'}`}>
                                                {unreadNotifs}
                                            </span>
                                        )}
                                        {item.name === 'Consultas' && consultasPend > 0 && (
                                            <span className={`ml-auto min-w-5 h-5 px-1 flex items-center justify-center rounded-full text-[9px] font-black ${isActive ? 'bg-black text-[#D4E655]' : 'bg-red-500 text-white'}`}>
                                                {consultasPend}
                                            </span>
                                        )}
                                    </Link>
                                )
                            })}
                        </div>
                    )
                })}
            </nav>

            <div className="p-4 border-t border-white/5">
                {userRole === 'visitante' ? (
                    <Link href="/login" className="flex items-center gap-3 px-3 py-3 rounded-xl text-xs font-black uppercase tracking-wide transition-all bg-[#D4E655]/10 text-[#D4E655] hover:bg-[#D4E655] hover:text-black">
                        <LogIn size={18} /> Iniciar Sesión
                    </Link>
                ) : (
                    <button
                        onClick={handleSignOut}
                        disabled={isLoggingOut}
                        className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-xs font-black uppercase tracking-wide transition-all text-gray-500 hover:text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                    >
                        <LogOut size={18} /> {isLoggingOut ? 'Saliendo...' : 'Cerrar Sesión'}
                    </button>
                )}
            </div>
        </aside>
    )
}

export default function Sidebar() {
    return (
        <Suspense fallback={<div className="w-64 bg-[#09090b] border-r border-white/5 hidden md:flex" />}>
            <SidebarContent />
        </Suspense>
    )
}