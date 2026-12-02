'use client'

import { useEffect, useState } from 'react'
import { Loader2, Copy, Mail, Phone, Sun } from 'lucide-react'
import { toast, Toaster } from 'sonner'
import { getLeadsVeranoAction } from '@/app/actions/verano'

export default function VeranoLeadsPage() {
    const [leads, setLeads] = useState<any[]>([])
    const [cargando, setCargando] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        getLeadsVeranoAction().then(r => {
            if (r.ok) setLeads(r.leads); else setError(r.error || 'Sin acceso')
            setCargando(false)
        })
    }, [])

    const fecha = (s: string) => new Date(s).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

    const copiarCSV = async () => {
        const head = 'Nombre,Email,Telefono,Interes,Fecha'
        const rows = leads.map(l => [l.nombre, l.email || '', l.telefono || '', l.interes || '', fecha(l.created_at)].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
        try { await navigator.clipboard.writeText([head, ...rows].join('\n')); toast.success('Copiado. Pegalo en Excel/Sheets.') }
        catch { toast.error('No se pudo copiar.') }
    }

    return (
        <div className="min-h-screen bg-[#050505] text-white p-4 md:p-8">
            <Toaster position="top-center" richColors theme="dark" />
            <div className="max-w-3xl mx-auto">
                <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
                    <div>
                        <h1 className="text-2xl font-black uppercase tracking-tight flex items-center gap-2"><Sun size={22} className="text-[#D4E655]" /> Verano · Contactos</h1>
                        <p className="text-xs text-white/40 mt-1">Gente que dejó su contacto en /verano para que le avisen al lanzar.</p>
                    </div>
                    {leads.length > 0 && <button onClick={copiarCSV} className="flex items-center gap-1.5 bg-[#D4E655] text-black font-bold text-xs uppercase tracking-wide px-4 py-2.5 rounded-xl hover:bg-white"><Copy size={14} /> Copiar CSV</button>}
                </div>

                {cargando ? <Loader2 className="animate-spin text-white/40" />
                    : error ? <p className="text-red-300 text-sm">{error}</p>
                        : leads.length === 0 ? <p className="text-white/40 text-sm">Todavía no se anotó nadie.</p>
                            : (
                                <>
                                    <p className="text-xs text-white/40 mb-3">{leads.length} contacto{leads.length === 1 ? '' : 's'}</p>
                                    <div className="space-y-2">
                                        {leads.map(l => (
                                            <div key={l.id} className="bg-[#0d0d10] border border-white/10 rounded-2xl p-4 flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="font-bold truncate">{l.nombre}</p>
                                                    <p className="text-xs text-white/50 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                                                        {l.email && <span className="flex items-center gap-1"><Mail size={11} /> {l.email}</span>}
                                                        {l.telefono && <span className="flex items-center gap-1"><Phone size={11} /> {l.telefono}</span>}
                                                    </p>
                                                    {l.interes && <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full bg-[#D4E655]/15 text-[#D4E655] font-semibold">{l.interes}</span>}
                                                </div>
                                                <span className="text-[11px] text-white/30 shrink-0">{fecha(l.created_at)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
            </div>
        </div>
    )
}
