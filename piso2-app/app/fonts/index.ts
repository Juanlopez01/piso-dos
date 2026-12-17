import localFont from 'next/font/local'

// Fuentes auto-hospedadas (subset latin, archivo variable = cubre todos los pesos).
// Antes se usaba next/font/google, que BAJA las fuentes de Google en cada build;
// en Vercel esa descarga fallaba intermitentemente y rompia el deploy
// ("Failed to fetch from Google Fonts" / "Cannot read properties of null").
// Al tenerlas locales, el build ya no depende de la red.

export const inter = localFont({
    src: './inter-latin.woff2',
    weight: '100 900',
    style: 'normal',
    display: 'swap',
    variable: '--font-inter',
    fallback: ['system-ui', 'arial'],
})

export const montserrat = localFont({
    src: './montserrat-latin.woff2',
    weight: '100 900',
    style: 'normal',
    display: 'swap',
    variable: '--font-montserrat',
    fallback: ['system-ui', 'arial'],
})

export const playfair = localFont({
    src: './playfair-latin.woff2',
    weight: '400 900',
    style: 'normal',
    display: 'swap',
    variable: '--font-playfair',
    fallback: ['Georgia', 'serif'],
})
