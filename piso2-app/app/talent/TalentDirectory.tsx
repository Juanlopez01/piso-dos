'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { TalentoPublico } from '@/app/actions/talent'

// Unifica variantes de nacionalidad (Argentina / Argentino / ARGENTINA → Argentina).
function nacCanonica(s: string | null): string | null {
    if (!s) return null
    const k = s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const mapa: Record<string, string> = {
        argentin: 'Argentina', brasil: 'Brasil', brasiler: 'Brasil', uruguay: 'Uruguay',
        chilen: 'Chile', chile: 'Chile', paraguay: 'Paraguay', bolivian: 'Bolivia', bolivia: 'Bolivia',
        peruan: 'Perú', peru: 'Perú', colombian: 'Colombia', colombia: 'Colombia', venezolan: 'Venezuela', venezuela: 'Venezuela',
        mexican: 'México', mexico: 'México', español: 'España', espanol: 'España', espana: 'España',
    }
    for (const pref in mapa) if (k.startsWith(pref)) return mapa[pref]
    return s.trim().charAt(0).toUpperCase() + s.trim().slice(1).toLowerCase()
}

export default function TalentDirectory({ talentos }: { talentos: TalentoPublico[] }) {
    const [sexo, setSexo] = useState<'todos' | 'mujeres' | 'varones'>('todos')
    const [rubro, setRubro] = useState<string>('todos')
    const [nac, setNac] = useState<string>('todas')
    const [soloDisp, setSoloDisp] = useState(false)

    // Personas (excluye obras/compañías).
    const personas = useMemo(() => talentos.filter(t => t.categoria !== 'obras'), [talentos])

    // Catálogos derivados de los datos reales.
    const rubros = useMemo(() => {
        const set = new Set<string>()
        personas.forEach(t => t.disciplinas?.forEach(d => d && set.add(d)))
        return [...set].sort()
    }, [personas])
    const nacionalidades = useMemo(() => {
        const set = new Set<string>()
        personas.forEach(t => { const n = nacCanonica(t.nacionalidad); if (n) set.add(n) })
        return [...set].sort()
    }, [personas])

    const filtrados = useMemo(() => personas.filter(t => {
        if (sexo !== 'todos' && t.categoria !== sexo) return false
        if (rubro !== 'todos' && !(t.disciplinas || []).includes(rubro)) return false
        if (nac !== 'todas' && nacCanonica(t.nacionalidad) !== nac) return false
        if (soloDisp && !t.disponible) return false
        return true
    }), [personas, sexo, rubro, nac, soloDisp])

    const selCls = 'text-[11px] font-semibold tracking-[0.1em] uppercase border border-neutral-300 bg-white px-3 py-2.5 outline-none focus:border-black transition-colors'

    if (personas.length === 0) return null

    return (
        <section id="talentos" className="max-w-6xl mx-auto px-6 md:px-10 py-16 md:py-24">
            <div className="text-center mb-10">
                <h2 className="text-3xl md:text-5xl tracking-[0.2em] uppercase font-semibold">Nuestros talentos</h2>
                <p className="text-neutral-500 text-sm mt-3 max-w-xl mx-auto">Filtrá por categoría, rubro, nacionalidad o disponibilidad. Tocá un talento para ver su book y solicitarlo.</p>
            </div>

            {/* FILTROS */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 mb-8">
                {/* Sexo como chips */}
                <div className="flex gap-1.5">
                    {([['todos', 'Todos'], ['mujeres', 'Mujeres'], ['varones', 'Varones']] as const).map(([k, l]) => (
                        <button key={k} onClick={() => setSexo(k)}
                            className={`text-[11px] font-bold uppercase tracking-[0.12em] px-4 py-2.5 border transition-colors ${sexo === k ? 'bg-neutral-900 text-white border-neutral-900' : 'border-neutral-300 text-neutral-500 hover:border-black'}`}>
                            {l}
                        </button>
                    ))}
                </div>
                {rubros.length > 0 && (
                    <select value={rubro} onChange={e => setRubro(e.target.value)} className={selCls}>
                        <option value="todos">Rubro: todos</option>
                        {rubros.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                )}
                {nacionalidades.length > 1 && (
                    <select value={nac} onChange={e => setNac(e.target.value)} className={selCls}>
                        <option value="todas">Nacionalidad: todas</option>
                        {nacionalidades.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                )}
                <button onClick={() => setSoloDisp(v => !v)}
                    className={`text-[11px] font-bold uppercase tracking-[0.12em] px-4 py-2.5 border transition-colors ${soloDisp ? 'bg-emerald-600 text-white border-emerald-600' : 'border-neutral-300 text-neutral-500 hover:border-black'}`}>
                    Disponibles ahora
                </button>
            </div>

            {/* GRID */}
            {filtrados.length === 0 ? (
                <div className="py-16 text-center border border-dashed border-neutral-200">
                    <Search className="mx-auto text-neutral-300 mb-3" size={26} />
                    <p className="text-neutral-400 text-xs uppercase tracking-[0.3em]">No hay talentos con ese filtro</p>
                </div>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
                    {filtrados.map(t => (
                        <Link key={t.id} href={`/talent/${t.id}`} className="group">
                            <div className="aspect-[3/4] bg-neutral-100 overflow-hidden relative">
                                {t.fotos?.[0]
                                    ? <img src={t.fotos[0]} alt={t.nombre} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                                    : <div className="w-full h-full flex items-center justify-center text-neutral-300 text-[10px] uppercase tracking-widest">Sin foto</div>}
                                {t.disponible && <span className="absolute top-2 left-2 bg-emerald-600 text-white text-[8px] font-bold uppercase tracking-[0.12em] px-2 py-1">Disponible</span>}
                            </div>
                            <h3 className="mt-2.5 text-[12px] tracking-[0.12em] uppercase font-semibold truncate">{t.nombre}</h3>
                            {t.disciplina && <p className="text-[9px] tracking-[0.18em] uppercase text-neutral-400 truncate">{t.disciplina}</p>}
                            {t.nacionalidad && <p className="text-[9px] tracking-[0.18em] uppercase text-neutral-300 truncate">{nacCanonica(t.nacionalidad)}</p>}
                        </Link>
                    ))}
                </div>
            )}
        </section>
    )
}
