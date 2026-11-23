'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Montserrat } from 'next/font/google'
import { Loader2, Check, Instagram, ArrowLeft, Sun, ChevronDown } from 'lucide-react'
import { registrarLeadVeranoAction } from '@/app/actions/verano'

const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '700', '800', '900'] })

const LIMA = '#D4E655'

const PROPUESTAS = [
    { n: '01', t: 'Clases Regulares', sub: 'Tu entrenamiento de verano', items: ['Contemporáneo', 'Técnica Clásica', 'Acrobacia', 'Lyrical Jazz', 'y más…'], c: '#F97316', negro: false },
    { n: '02', t: 'Intensivos', sub: 'Profundizá tu movimiento', items: ['Técnica', 'Estilos', 'Distintos lenguajes', 'Distintos coreógrafos'], c: '#18181b', borde: true, negro: false },
    { n: '03', t: 'Experiencias en Compañía', sub: 'Entrená tu proceso y audicioná', items: ['Semanas de inmersión con compañías profesionales invitadas', 'Audición final + posibilidad de formar parte de sus actividades 2027'], c: '#2563EB', negro: false },
    { n: '04', t: 'Para la Escena', sub: 'Entrenamiento y producción escénica', items: ['Laboratorio de creación', 'Entrenamiento para la escena', 'Montaje y producción'], c: '#f4f4f5', negro: true },
]

export default function VeranoPage() {
    const [form, setForm] = useState({ nombre: '', email: '', telefono: '', interes: '' })
    const [enviando, setEnviando] = useState(false)
    const [listo, setListo] = useState(false)
    const [error, setError] = useState('')
    const [abierta, setAbierta] = useState<string | null>('01')

    const enviar = async (e: React.FormEvent) => {
        e.preventDefault()
        setError('')
        setEnviando(true)
        const r = await registrarLeadVeranoAction(form)
        setEnviando(false)
        if (r.ok) setListo(true)
        else setError(r.error || 'No se pudo guardar. Probá de nuevo.')
    }

    return (
        <div className={`${montserrat.className} min-h-screen bg-[#050505] text-white overflow-x-hidden`}
            style={{ backgroundImage: 'radial-gradient(900px 500px at 15% -10%, rgba(212,230,85,.10), transparent 60%), radial-gradient(800px 500px at 100% 10%, rgba(37,99,235,.10), transparent 55%)' }}>
            <div className="max-w-2xl mx-auto px-5 py-8 md:py-14">

                <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-white/40 hover:text-white mb-8"><ArrowLeft size={14} /> Piso 2</Link>

                {/* HERO */}
                <div className="mb-10">
                    <p className="text-[11px] font-extrabold tracking-[0.3em] uppercase" style={{ color: LIMA }}>Piso 2 Multiespacio · Próximamente</p>
                    <h1 className="mt-3 text-5xl md:text-7xl font-black leading-[0.92] tracking-tight">
                        <span className="italic" style={{ color: LIMA }}>Verano</span><br />Sin Pausa
                    </h1>
                    <p className="mt-4 text-base md:text-lg font-extrabold uppercase tracking-tight text-white/90">Elegí tu semana para moverte sin pausa</p>
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-full px-3 py-1.5 text-xs font-bold"><Sun size={13} style={{ color: LIMA }} /> 11 ene → 26 feb 2027</span>
                        <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-full px-3 py-1.5 text-xs font-bold">7 semanas</span>
                    </div>
                    <p className="mt-5 text-[11px] font-bold tracking-[0.15em] uppercase" style={{ color: LIMA }}>Entrená · Creá · Experimentá · Audicioná · Prepárate para la escena</p>
                    <p className="mt-4 text-white/60 text-sm md:text-base max-w-lg">Estamos terminando los detalles — <b className="text-white">dejanos tu contacto y te avisamos apenas abra la inscripción</b>.</p>
                </div>

                {/* PROPUESTAS (acordeón con el detalle real) */}
                <div className="space-y-2.5 mb-11">
                    <p className="text-[11px] font-extrabold tracking-[0.25em] uppercase text-white/35 mb-3">Elegí tu propuesta</p>
                    {PROPUESTAS.map((p) => {
                        const open = abierta === p.n
                        const txt = p.negro ? 'text-black' : 'text-white'
                        return (
                            <div key={p.n} className="rounded-2xl overflow-hidden" style={{ background: p.c, border: p.borde ? '1px solid rgba(255,255,255,.12)' : 'none' }}>
                                <button onClick={() => setAbierta(open ? null : p.n)} className="w-full flex items-center gap-4 px-5 py-3.5 text-left">
                                    <span className={`text-2xl md:text-3xl font-black tabular-nums ${txt}`}>{p.n}</span>
                                    <span className={`flex-1 text-sm md:text-base font-extrabold uppercase tracking-wide ${txt}`}>{p.t}</span>
                                    <ChevronDown size={18} className={`${txt} transition-transform ${open ? 'rotate-180' : ''}`} />
                                </button>
                                {open && (
                                    <div className={`px-5 pb-4 ${p.negro ? 'text-black/80' : 'text-white/90'}`}>
                                        {p.sub && <p className="text-xs font-bold uppercase tracking-wide mb-2 opacity-80">{p.sub}</p>}
                                        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold">
                                            {p.items.map((it, i) => <li key={i} className="flex items-center gap-1.5"><span className="w-1 h-1 rounded-full" style={{ background: p.negro ? '#000' : '#fff' }} />{it}</li>)}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>

                {/* FORM / LEAD */}
                <div className="rounded-3xl border border-white/10 bg-[#0d0d10] p-5 md:p-7">
                    {listo ? (
                        <div className="text-center py-8">
                            <div className="w-16 h-16 rounded-full mx-auto flex items-center justify-center mb-4" style={{ background: LIMA }}><Check size={32} className="text-black" strokeWidth={3} /></div>
                            <h2 className="text-2xl font-black">¡Listo!</h2>
                            <p className="text-white/60 mt-2 text-sm">Te vamos a avisar apenas abra <b className="text-white">Verano Sin Pausa</b>. Nos vemos pronto. 🌞</p>
                            <a href="https://instagram.com/piso2multiespacio" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 mt-6 text-sm font-bold text-white/70 hover:text-white"><Instagram size={16} /> Seguinos en Instagram</a>
                        </div>
                    ) : (
                        <form onSubmit={enviar} className="space-y-3">
                            <div>
                                <span className="inline-block text-[10px] font-black uppercase tracking-[0.2em] text-black rounded-full px-2.5 py-1 mb-2" style={{ background: LIMA }}>Lista de espera</span>
                                <h2 className="text-xl md:text-2xl font-black leading-tight">Enterate antes que nadie de todas las propuestas de verano</h2>
                                <p className="text-white/50 text-sm mt-1.5">Dejanos tu contacto y te mandamos toda la info ni bien abra — antes de que se publique.</p>
                            </div>
                            <input required value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} placeholder="Tu nombre" className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#D4E655] placeholder:text-white/30" />
                            <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="Email" className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#D4E655] placeholder:text-white/30" />
                            <input value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} placeholder="WhatsApp" inputMode="tel" className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#D4E655] placeholder:text-white/30" />
                            <select value={form.interes} onChange={e => setForm({ ...form, interes: e.target.value })} className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-[#D4E655] text-white/80">
                                <option value="">¿Qué te interesa? (opcional)</option>
                                {PROPUESTAS.map(p => <option key={p.n} value={p.t}>{p.t}</option>)}
                                <option value="Todo">Todo / No sé todavía</option>
                            </select>
                            {error && <p className="text-sm text-red-300 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">{error}</p>}
                            <button type="submit" disabled={enviando} className="w-full rounded-xl py-3.5 font-black uppercase tracking-wide text-black disabled:opacity-50 flex items-center justify-center gap-2 transition-transform active:scale-[0.99]" style={{ background: LIMA }}>
                                {enviando ? <Loader2 size={18} className="animate-spin" /> : 'Avisame cuando abra'}
                            </button>
                            <p className="text-[11px] text-white/30 text-center">Dejás un email o un WhatsApp. No te llenamos de spam.</p>
                        </form>
                    )}
                </div>

                <p className="text-center text-white/25 text-xs mt-8">Piso 2 Multiespacio · Tte. Gral. Perón 1467, CABA</p>
            </div>
        </div>
    )
}
