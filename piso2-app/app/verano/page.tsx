'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Montserrat } from 'next/font/google'
import { Loader2, Check, Instagram, ArrowLeft, Sun } from 'lucide-react'
import { registrarLeadVeranoAction } from '@/app/actions/verano'

const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '700', '800', '900'] })

const LIMA = '#D4E655'

const PROPUESTAS = [
    { n: '01', t: 'Clases Regulares', c: '#F97316', dark: true },
    { n: '02', t: 'Intensivos', c: '#18181b', dark: false, borde: true },
    { n: '03', t: 'Experiencias en Compañía', c: '#2563EB', dark: true },
    { n: '04', t: 'A la Escena', c: '#f4f4f5', dark: false, negro: true },
]

export default function VeranoPage() {
    const [form, setForm] = useState({ nombre: '', email: '', telefono: '', interes: '' })
    const [enviando, setEnviando] = useState(false)
    const [listo, setListo] = useState(false)
    const [error, setError] = useState('')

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
                    <p className="text-[11px] font-extrabold tracking-[0.3em] uppercase" style={{ color: LIMA }}>Piso 2 Multiespacio</p>
                    <h1 className="mt-3 text-5xl md:text-7xl font-black leading-[0.92] tracking-tight">
                        <span className="italic" style={{ color: LIMA }}>Verano</span><br />Sin Pausa
                    </h1>
                    <div className="mt-5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-full px-3 py-1.5 text-xs font-bold"><Sun size={13} style={{ color: LIMA }} /> 11 ENE → 26 FEB</span>
                        <span className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-full px-3 py-1.5 text-xs font-bold">7 semanas</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-black uppercase tracking-wider text-black" style={{ background: LIMA }}>Próximamente</span>
                    </div>
                    <p className="mt-5 text-white/60 text-sm md:text-base max-w-lg">Se viene el verano de Piso 2: clases, intensivos y experiencias para no frenar. Estamos terminando los detalles — <b className="text-white">dejanos tu contacto y te avisamos apenas abra</b>.</p>
                </div>

                {/* PROPUESTAS */}
                <div className="space-y-2.5 mb-11">
                    <p className="text-[11px] font-extrabold tracking-[0.25em] uppercase text-white/35 mb-3">Elegí tu propuesta</p>
                    {PROPUESTAS.map((p) => (
                        <div key={p.n} className="flex items-center gap-4 rounded-2xl px-5 py-3.5"
                            style={{ background: p.c, border: p.borde ? '1px solid rgba(255,255,255,.12)' : 'none' }}>
                            <span className={`text-2xl md:text-3xl font-black tabular-nums ${p.negro ? 'text-black' : p.dark ? 'text-white/90' : 'text-white'}`} style={p.negro ? {} : {}}>{p.n}</span>
                            <span className={`text-sm md:text-base font-extrabold uppercase tracking-wide ${p.negro ? 'text-black' : 'text-white'}`}>{p.t}</span>
                        </div>
                    ))}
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
                                <h2 className="text-xl md:text-2xl font-black">Te avisamos cuando abra</h2>
                                <p className="text-white/50 text-sm mt-1">Dejanos tu contacto y te mandamos toda la info del verano ni bien esté.</p>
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
