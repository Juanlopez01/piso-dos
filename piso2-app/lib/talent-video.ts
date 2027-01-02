// Convierte un link de video en una URL embebible (iframe) cuando se puede.
// Soporta YouTube (incluye Shorts), Vimeo, Google Drive (archivo individual),
// Instagram y archivos de video subidos (.mp4, etc.). Si no se puede embeber con
// seguridad (carpeta de Drive, link desconocido), embed queda en null y el
// consumidor muestra un botón "Ver reel ↗" en vez de un iframe en negro.

export type TipoVideo = 'youtube' | 'vimeo' | 'drive' | 'instagram' | 'archivo' | 'link'
export type VideoRef = { raw: string; embed: string | null; tipo: TipoVideo }

// Archivo de video subido → se reproduce con <video>, no con iframe.
export function esVideoFile(url: string): boolean {
    return /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(url)
}

export function parseVideo(url0: string | null | undefined): VideoRef | null {
    const url = (url0 || '').trim()
    if (!url) return null

    // YouTube (watch, youtu.be, embed, shorts)
    const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
    if (yt) return { raw: url, embed: `https://www.youtube.com/embed/${yt[1]}`, tipo: 'youtube' }

    // Vimeo
    const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
    if (vm) return { raw: url, embed: `https://player.vimeo.com/video/${vm[1]}`, tipo: 'vimeo' }

    // Google Drive: SOLO un archivo individual se puede embeber (/preview).
    // /file/d/ID/... y /open?id=ID → archivo. /drive/folders/ → carpeta (no embebible).
    const drFile = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/)
    if (drFile) return { raw: url, embed: `https://drive.google.com/file/d/${drFile[1]}/preview`, tipo: 'drive' }
    const drOpen = url.match(/drive\.google\.com\/open\?id=([\w-]+)/)
    if (drOpen) return { raw: url, embed: `https://drive.google.com/file/d/${drOpen[1]}/preview`, tipo: 'drive' }
    if (/drive\.google\.com\/drive\/folders\//.test(url)) return { raw: url, embed: null, tipo: 'drive' }

    // Instagram (reel / post / tv)
    const ig = url.match(/instagram\.com\/(reel|reels|p|tv)\/([\w-]+)/)
    if (ig) { const k = ig[1] === 'reels' ? 'reel' : ig[1]; return { raw: url, embed: `https://www.instagram.com/${k}/${ig[2]}/embed`, tipo: 'instagram' } }

    // Archivo de video subido
    if (esVideoFile(url)) return { raw: url, embed: null, tipo: 'archivo' }

    // Desconocido → solo link
    return { raw: url, embed: null, tipo: 'link' }
}
