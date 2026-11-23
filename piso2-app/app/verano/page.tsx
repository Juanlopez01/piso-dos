'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Montserrat } from 'next/font/google'
import { Loader2, Check, Instagram, ArrowLeft, ChevronDown } from 'lucide-react'
import { registrarLeadVeranoAction } from '@/app/actions/verano'

const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '700', '800', '900'] })

const LIMA = '#D4E655'

const PROPUESTAS = [
    { n: '01', t: 'Clases Regulares', items: ['Contemporáneo', 'Técnica Clásica', 'Acrobacia', 'Lyrical Jazz', 'y más…'], img: '/verano/prop-01.jpg', c: '#F97316', negro: false },
    { n: '02', t: 'Intensivos', items: ['Técnica', 'Estilos', 'Distintos lenguajes', 'Distintos coreógrafos'], img: '/verano/prop-02.jpg', c: '#18181b', borde: true, negro: false },
    { n: '03', t: 'Experiencias en Compañía', items: ['Semanas de inmersión con compañías profesionales invitadas', 'Audición final + posibilidad de formar parte de sus actividades 2027'], img: '/verano/prop-03.jpg', c: '#2563EB', negro: false },
    { n: '04', t: 'Para la Escena', items: ['Entrenamiento y producción escénica', 'Laboratorio de creación', 'Montaje y producción'], img: '/verano/prop-04.jpg', c: '#f4f4f5', negro: true },
]
const INTERESES = ['Clases Regulares', 'Intensivos', 'Experiencias en Compañía', 'Para la Escena', 'Todo / No sé todavía']

export default function VeranoPage() {
    const [form, setForm] = useState({ nombre: '', email: '', telefono: '', interes: '' })
    const [enviando, setEnviando] = useState(false)
    const [listo, setListo] = useState(false)
    const [error, setError] = useState('')
    const [abierta, setAbierta] = useState<string | null>(null)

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
        <div className={`${montserrat.className} min-h-screen bg-[#050505] text-white`}>
            <div className="max-w-xl mx-auto px-4 py-6 md:py-10">

                <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-white/40 hover:text-white mb-5"><ArrowLeft size={14} /> Piso 2</Link>

                {/* HERO = flyer oficial */}
                <img src="/verano/hero.jpg" alt="Verano Sin Pausa · Piso 2 Multiespacio · 11 de enero al 26 de febrero 2027" className="w-full rounded-2xl shadow-2xl" />

                {/* PROPUESTAS (desplegable; al abrir se ve el flyer) */}
                <div className="mt-8 space-y-2.5">
                    <p className="text-[11px] font-extrabold tracking-[0.25em] uppercase text-white/35 mb-1 text-center">Elegí tu propuesta</p>
                    {PROPUESTAS.map((p) => {
                        const open = abierta === p.n
                        const txt = p.negro ? 'text-black' : 'text-white'
                        return (
                            <div key={p.n} className="rounded-2xl overflow-hidden transition-shadow duration-300" style={{ background: p.c, border: p.borde ? '1px solid rgba(255,255,255,.12)' : 'none', boxShadow: open ? `0 12px 40px ${p.c}44` : 'none' }}>
                                <button onClick={() => setAbierta(open ? null : p.n)} className="w-full flex items-center gap-4 px-5 py-4 text-left">
                                    <span className={`text-2xl md:text-3xl font-black tabular-nums ${txt}`}>{p.n}</span>
                                    <span className={`flex-1 text-sm md:text-base font-extrabold uppercase tracking-wide ${txt}`}>{p.t}</span>
                                    <ChevronDown size={18} className={`${txt} transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
                                </button>
                                {/* Flyer integrado, con animación de altura */}
                                <div className="grid" style={{ gridTemplateRows: open ? '1fr' : '0fr', transition: 'grid-template-rows 420ms cubic-bezier(.22,1,.36,1)' }}>
                                    <div className="overflow-hidden">
                                        <img src={p.img} alt={`${p.n} · ${p.t}`}
                                            className="w-full block transition-all duration-500"
                                            style={{ opacity: open ? 1 : 0, transform: open ? 'scale(1)' : 'scale(1.04)' }} />
                                    </div>
                                </div>
                            </div>
                        )
                    })}
                </div>

                {/* FORM / LEAD */}
                <div className="mt-8 rounded-3xl border p-5 md:p-7" style={{ borderColor: 'rgba(212,230,85,.35)', background: '#0d0d10' }}>
                    {listo ? (
                        <div className="text-center py-8">
                            <div className="w-16 h-16 rounded-full mx-auto flex items-center justify-center mb-4" style={{ background: LIMA }}><Check size={32} className="text-black" strokeWidth={3} /></div>
                            <h2 className="text-2xl font-black">¡Listo!</h2>
                            <p className="text-white/60 mt-2 text-sm">Sos de los primeros en enterarte. Te avisamos con toda la info de <b className="text-white">Verano Sin Pausa</b> ni bien abra. 🌞</p>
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
                                {INTERESES.map(i => <option key={i} value={i}>{i}</option>)}
                            </select>
                            {error && <p className="text-sm text-red-300 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">{error}</p>}
                            <button type="submit" disabled={enviando} className="w-full rounded-xl py-3.5 font-black uppercase tracking-wide text-black disabled:opacity-50 flex items-center justify-center gap-2 transition-transform active:scale-[0.99]" style={{ background: LIMA }}>
                                {enviando ? <Loader2 size={18} className="animate-spin" /> : 'Quiero enterarme primero'}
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
