'use client'

// Editores compartidos por el portal docente y el panel de staff (recepción
// también toma asistencia / carga contenidos y notas). Cada uno opera sobre una
// disciplina; el acceso lo valida el server action (docente de su disciplina o staff).

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
    getAlumnosDisciplinaLiga27Action, tomarAsistenciaLiga27Action, getAsistenciaFechaLiga27Action,
    getExamenesDisciplinaLiga27Action, guardarExamenLiga27Action, guardarNotaExamenLiga27Action, getNotasDisciplinaLiga27Action,
    getClaseContenidoFechaLiga27Action, guardarClaseContenidoLiga27Action,
    getProgramaDisciplinaLiga27Action, guardarProgramaLiga27Action,
} from '@/app/actions/liga2027-academico'
import { Loader2, Check, X, Save, Plus } from 'lucide-react'

const card = "bg-[#111113] border border-white/10 rounded-xl p-5"
const btn = "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
const input = "bg-[#1a1a1d] border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-[#D4E655]/50 w-full"
const hoyISO = () => new Date().toISOString().slice(0, 10)

export function AsistenciaEditor({ disciplinaId }: { disciplinaId: string }) {
    const [fecha, setFecha] = useState(hoyISO())
    const [alumnos, setAlumnos] = useState<any[]>([])
    const [marcas, setMarcas] = useState<Record<string, boolean>>({})
    const [cargando, setCargando] = useState(true)
    const [guardando, setGuardando] = useState(false)

    const cargar = async () => {
        setCargando(true)
        const [al, prev] = await Promise.all([getAlumnosDisciplinaLiga27Action(disciplinaId), getAsistenciaFechaLiga27Action(disciplinaId, fecha)])
        setAlumnos(al)
        const m: Record<string, boolean> = {}
        for (const a of al) m[a.inscripcion_id] = prev[a.inscripcion_id]?.presente ?? false
        setMarcas(m); setCargando(false)
    }
    useEffect(() => { cargar() }, [disciplinaId, fecha])

    const guardar = async () => {
        setGuardando(true)
        const r = await tomarAsistenciaLiga27Action({ disciplinaId, clase_fecha: fecha, marcas: alumnos.map(a => ({ inscripcionId: a.inscripcion_id, presente: !!marcas[a.inscripcion_id] })) })
        if (r.ok) toast.success('Asistencia guardada.'); else toast.error(r.error || 'Error')
        setGuardando(false)
    }

    return (
        <div className={`${card} space-y-4`}>
            <div className="flex items-center gap-3 flex-wrap"><label className="text-sm text-white/60">Fecha de la clase</label><input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={`${input} w-auto`} /></div>
            {cargando ? <Loader2 className="animate-spin text-white/40" /> : alumnos.length === 0 ? <p className="text-white/40 text-sm">No hay alumnos inscriptos todavía.</p> : (
                <>
                    <div className="space-y-1.5">
                        {alumnos.map(a => {
                            const p = !!marcas[a.inscripcion_id]
                            return (
                                <div key={a.inscripcion_id} className="flex items-center justify-between bg-white/5 rounded-lg px-3 py-2">
                                    <span className="text-sm">{a.perfil?.nombre} {a.perfil?.apellido || ''}</span>
                                    <div className="flex gap-1">
                                        <button onClick={() => setMarcas(m => ({ ...m, [a.inscripcion_id]: true }))} className={`${btn} ${p ? 'bg-green-600 text-white' : 'bg-white/5 text-white/40'} flex items-center gap-1`}><Check size={13} /> Presente</button>
                                        <button onClick={() => setMarcas(m => ({ ...m, [a.inscripcion_id]: false }))} className={`${btn} ${!p ? 'bg-red-600/80 text-white' : 'bg-white/5 text-white/40'} flex items-center gap-1`}><X size={13} /> Ausente</button>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                    <button onClick={guardar} disabled={guardando} className={`${btn} bg-[#D4E655] text-black flex items-center gap-1`}>{guardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Guardar asistencia</button>
                </>
            )}
        </div>
    )
}

export function ClaseEditor({ disciplinaId }: { disciplinaId: string }) {
    const [fecha, setFecha] = useState(hoyISO())
    const [form, setForm] = useState({ contenido: '', metodo_evaluacion: '', reemplazo_nombre: '', reemplazo_contacto: '' })
    const [cargando, setCargando] = useState(true)
    const [guardando, setGuardando] = useState(false)

    useEffect(() => {
        setCargando(true)
        getClaseContenidoFechaLiga27Action(disciplinaId, fecha).then(d => {
            setForm({ contenido: d?.contenido || '', metodo_evaluacion: d?.metodo_evaluacion || '', reemplazo_nombre: d?.reemplazo_nombre || '', reemplazo_contacto: d?.reemplazo_contacto || '' })
            setCargando(false)
        })
    }, [disciplinaId, fecha])

    const guardar = async () => {
        setGuardando(true)
        const r = await guardarClaseContenidoLiga27Action({ disciplina_id: disciplinaId, clase_fecha: fecha, ...form })
        if (r.ok) toast.success('Guardado.'); else toast.error(r.error || 'Error')
        setGuardando(false)
    }
    const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }))

    return (
        <div className={`${card} space-y-3`}>
            <div className="flex items-center gap-3"><label className="text-sm text-white/60">Fecha</label><input type="date" value={fecha} onChange={e => setFecha(e.target.value)} className={`${input} w-auto`} /></div>
            {cargando ? <Loader2 className="animate-spin text-white/40" /> : <>
                <div><label className="text-xs text-white/50">Contenido dado</label><textarea value={form.contenido} onChange={e => set('contenido', e.target.value)} className={input} rows={3} /></div>
                <div><label className="text-xs text-white/50">Método de evaluación</label><input value={form.metodo_evaluacion} onChange={e => set('metodo_evaluacion', e.target.value)} className={input} /></div>
                <div className="grid grid-cols-2 gap-3">
                    <div><label className="text-xs text-white/50">Reemplazo (nombre)</label><input value={form.reemplazo_nombre} onChange={e => set('reemplazo_nombre', e.target.value)} className={input} placeholder="Si hubo reemplazo" /></div>
                    <div><label className="text-xs text-white/50">Reemplazo (contacto)</label><input value={form.reemplazo_contacto} onChange={e => set('reemplazo_contacto', e.target.value)} className={input} /></div>
                </div>
                <button onClick={guardar} disabled={guardando} className={`${btn} bg-[#D4E655] text-black flex items-center gap-1`}>{guardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Guardar clase</button>
            </>}
        </div>
    )
}

export function NotasEditor({ disciplinaId }: { disciplinaId: string }) {
    const [examenes, setExamenes] = useState<any[]>([])
    const [alumnos, setAlumnos] = useState<any[]>([])
    const [notas, setNotas] = useState<Record<string, { nota: number | null; observaciones: string | null }>>({})
    const [cargando, setCargando] = useState(true)
    const [busy, setBusy] = useState<string | null>(null)

    const cargar = async () => {
        setCargando(true)
        const [exs, al, ns] = await Promise.all([getExamenesDisciplinaLiga27Action(disciplinaId), getAlumnosDisciplinaLiga27Action(disciplinaId), getNotasDisciplinaLiga27Action(disciplinaId)])
        setExamenes(exs); setAlumnos(al); setNotas(ns); setCargando(false)
    }
    useEffect(() => { cargar() }, [disciplinaId])

    // Guarda la nota numérica (0-10). Vacío = sin calificar.
    const setNota = async (inscripcionId: string, examenId: string, valor: string) => {
        const key = `${inscripcionId}:${examenId}`
        const nota = valor.trim() === '' ? null : Math.max(0, Math.min(10, Number(valor.replace(',', '.'))))
        if (nota !== null && isNaN(nota)) return toast.error('La nota tiene que ser un número de 0 a 10.')
        setBusy(key)
        const obs = notas[key]?.observaciones || ''
        const r = await guardarNotaExamenLiga27Action({ inscripcionId, examenId, nota, observaciones: obs })
        if (r.ok) setNotas(n => ({ ...n, [key]: { nota, observaciones: obs } })); else toast.error(r.error || 'Error')
        setBusy(null)
    }
    const setObs = async (inscripcionId: string, examenId: string, observaciones: string) => {
        const key = `${inscripcionId}:${examenId}`
        const nota = notas[key]?.nota ?? null
        const r = await guardarNotaExamenLiga27Action({ inscripcionId, examenId, nota, observaciones })
        if (r.ok) setNotas(n => ({ ...n, [key]: { nota, observaciones } })); else toast.error(r.error || 'Error')
    }

    if (cargando) return <Loader2 className="animate-spin text-white/40" />
    if (!examenes.length) return <p className="text-white/40 text-sm">Esta disciplina todavía no tiene exámenes.</p>
    if (!alumnos.length) return <p className="text-white/40 text-sm">No hay alumnos inscriptos todavía.</p>

    return (
        <div className="space-y-3">
            <p className="text-[11px] text-white/40">Nota de <b className="text-white/70">0 a 10</b> por examen. El promedio general define la categoría: <b className="text-green-300">A ≥ 8</b> · <b className="text-amber-300">B 6–7,9</b> · <b className="text-red-300">C &lt; 6</b>.</p>
            {alumnos.map(a => (
                <div key={a.inscripcion_id} className={card}>
                    <h3 className="font-semibold text-sm mb-3">{a.perfil?.nombre} {a.perfil?.apellido || ''}</h3>
                    <div className="space-y-3">
                        {examenes.map(e => {
                            const key = `${a.inscripcion_id}:${e.id}`
                            const nota = notas[key]
                            return (
                                <div key={e.id} className="bg-white/5 rounded-lg p-3">
                                    <div className="flex items-center gap-2 mb-2">
                                        <span className="text-xs text-white/50 w-20">Examen {e.numero}</span>
                                        <input type="number" min={0} max={10} step="0.1" defaultValue={nota?.nota ?? ''} disabled={busy === key}
                                            onBlur={ev => { if (String(ev.target.value) !== String(nota?.nota ?? '')) setNota(a.inscripcion_id, e.id, ev.target.value) }}
                                            className={`${input} w-24 text-center font-bold`} placeholder="–" />
                                        <span className="text-[11px] text-white/30">/ 10</span>
                                    </div>
                                    <input defaultValue={nota?.observaciones || ''} onBlur={ev => setObs(a.inscripcion_id, e.id, ev.target.value)} className={input} placeholder="Devolución / comentario (se guarda al salir del campo)" />
                                </div>
                            )
                        })}
                    </div>
                </div>
            ))}
        </div>
    )
}

// Día de examen (lo asigna el docente de su disciplina, o el staff).
export function ExamenEditor({ disciplinaId }: { disciplinaId: string }) {
    const [exs, setExs] = useState<any[]>([])
    const [cargando, setCargando] = useState(true)
    const cargar = async () => { setCargando(true); setExs(await getExamenesDisciplinaLiga27Action(disciplinaId)); setCargando(false) }
    useEffect(() => { cargar() }, [disciplinaId])
    const guardar = async (numero: 1 | 2, fecha: string, libera: boolean) => {
        const r = await guardarExamenLiga27Action({ disciplina_id: disciplinaId, numero, fecha: fecha || null, libera_bloque: libera })
        if (r.ok) { toast.success('Examen guardado.'); cargar() } else toast.error(r.error || 'Error')
    }
    if (cargando) return <div className={card}><Loader2 className="animate-spin text-white/40" /></div>
    return (
        <div className="space-y-3">
            <p className="text-sm text-white/50">Asigná el día de cada examen de esta disciplina. El 2º suele liberar el bloque.</p>
            {[1, 2].map(n => {
                const e = exs.find(x => x.numero === n)
                return (
                    <div key={n} className={`${card} flex items-center gap-3 flex-wrap`}>
                        <span className="text-sm font-semibold w-24">Examen {n}</span>
                        <input type="date" defaultValue={e?.fecha ? String(e.fecha).slice(0, 10) : ''} id={`ex-${disciplinaId}-${n}`} className={`${input} w-auto`} />
                        <label className="flex items-center gap-2 text-xs text-white/60"><input type="checkbox" defaultChecked={!!e?.libera_bloque} id={`lib-${disciplinaId}-${n}`} /> Libera el bloque 2</label>
                        <button onClick={() => {
                            const f = (document.getElementById(`ex-${disciplinaId}-${n}`) as HTMLInputElement)?.value
                            const l = (document.getElementById(`lib-${disciplinaId}-${n}`) as HTMLInputElement)?.checked
                            guardar(n as 1 | 2, f, l)
                        }} className={`${btn} bg-[#D4E655] text-black`}>{e ? 'Actualizar' : 'Crear'}</button>
                    </div>
                )
            })}
        </div>
    )
}

// Programa de la disciplina (ítems de contenido; lo arma el docente o el staff).
export function ProgramaEditor({ disciplinaId }: { disciplinaId: string }) {
    const [items, setItems] = useState<any[]>([])
    const [cargando, setCargando] = useState(true)
    const [edit, setEdit] = useState<any | null>(null)
    const cargar = async () => { setCargando(true); setItems(await getProgramaDisciplinaLiga27Action(disciplinaId)); setCargando(false) }
    useEffect(() => { cargar() }, [disciplinaId])
    const guardar = async () => {
        const r = await guardarProgramaLiga27Action({ id: edit.id, disciplina_id: disciplinaId, bloque: Number(edit.bloque) || 1, titulo: edit.titulo, contenido: edit.contenido, bloqueado: !!edit.bloqueado, orden: Number(edit.orden) || 0 })
        if (r.ok) { toast.success('Guardado.'); setEdit(null); cargar() } else toast.error(r.error || 'Error')
    }
    if (cargando) return <div className={card}><Loader2 className="animate-spin text-white/40" /></div>
    return (
        <div className="space-y-3">
            {!edit && <button onClick={() => setEdit({ bloque: 1, orden: items.length })} className={`${btn} bg-[#D4E655] text-black flex items-center gap-1`}><Plus size={14} /> Agregar ítem al programa</button>}
            {edit && (
                <div className={`${card} space-y-3`}>
                    <div className="grid grid-cols-2 gap-2">
                        <div><label className="text-xs text-white/50">Bloque</label><select value={edit.bloque ?? 1} onChange={e => setEdit({ ...edit, bloque: Number(e.target.value) })} className={input}><option value={1}>1</option><option value={2}>2</option></select></div>
                        <div><label className="text-xs text-white/50">Orden</label><input type="number" value={edit.orden ?? 0} onChange={e => setEdit({ ...edit, orden: e.target.value })} className={input} /></div>
                    </div>
                    <div><label className="text-xs text-white/50">Título</label><input value={edit.titulo || ''} onChange={e => setEdit({ ...edit, titulo: e.target.value })} className={input} /></div>
                    <div><label className="text-xs text-white/50">Contenido</label><textarea value={edit.contenido || ''} onChange={e => setEdit({ ...edit, contenido: e.target.value })} className={input} rows={4} /></div>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.bloqueado} onChange={e => setEdit({ ...edit, bloqueado: e.target.checked })} /> Bloqueado (gris para el alumno hasta liberar)</label>
                    <div className="flex gap-2"><button onClick={guardar} className={`${btn} bg-[#D4E655] text-black`}>Guardar</button><button onClick={() => setEdit(null)} className={`${btn} bg-white/5 text-white/60`}>Cancelar</button></div>
                </div>
            )}
            {items.map(it => (
                <div key={it.id} className="flex items-center justify-between bg-white/5 rounded-lg px-3 py-2">
                    <span className="text-sm">Bloque {it.bloque}{it.titulo ? ` · ${it.titulo}` : ''} {it.bloqueado && <span className="text-[11px] text-white/40">(bloqueado)</span>}</span>
                    <button onClick={() => setEdit(it)} className="text-[11px] text-white/40 hover:text-white">editar</button>
                </div>
            ))}
        </div>
    )
}
