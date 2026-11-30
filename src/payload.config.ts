import { postgresAdapter } from '@payloadcms/db-postgres'
import { redirectsPlugin } from '@payloadcms/plugin-redirects'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import path from 'path'
import { buildConfig } from 'payload'
import { es } from '@payloadcms/translations/languages/es'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { Actividades } from './collections/Actividades'
import { Comisiones } from './collections/Comisiones'
import { Dictamenes } from './collections/Dictamenes'
import { Documentos } from './collections/Documentos'
import { Imagenes } from './collections/Imagenes'
import { Noticias } from './collections/Noticias'
import { Organizaciones } from './collections/Organizaciones'
import { Users } from './collections/Users'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const SITE_NAME = 'CES La Rioja'
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || ''
const configuredUrl = process.env.NEXT_PUBLIC_SERVER_URL || (vercelHost ? `https://${vercelHost}` : '')
// En local la dirección lleva un puerto fijo y las fotos no cargan si el panel usa otro.
const serverUrl = /localhost|127\.0\.0\.1/.test(configuredUrl) ? '' : configuredUrl
const connectionString = process.env.DATABASE_URL || ''
const usesSupabase = /supabase\.(co|com)/.test(connectionString)

function httpsOrigin(host: string | undefined) {
  if (!host) return ''
  return host.startsWith('http') ? host.replace(/\/$/, '') : `https://${host}`
}

const localOrigins = ['http://localhost:3000', 'http://localhost:3001', 'http://127.0.0.1:3000', 'http://127.0.0.1:3001']
// Sin el dominio publicado, el panel abre pero guardar una foto se rechaza.
const siteOrigins = [
  'https://ces-chi.vercel.app',
  httpsOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
  httpsOrigin(process.env.VERCEL_URL),
  httpsOrigin(process.env.VERCEL_BRANCH_URL),
]

export default buildConfig({
  serverURL: serverUrl,
  // La cookie de sesión se rechaza si el origen no está en esta lista. El panel local usa el 3001.
  csrf: [...new Set([serverUrl, ...siteOrigins, ...localOrigins].filter(Boolean))],
  admin: {
    user: Users.slug,
    meta: { titleSuffix: ` · ${SITE_NAME}` },
    importMap: { baseDir: path.resolve(dirname) },
  },
  i18n: { supportedLanguages: { es }, fallbackLanguage: 'es' },
  collections: [
    Dictamenes,
    Actividades,
    Noticias,
    Documentos,
    Imagenes,
    Comisiones,
    Organizaciones,
    Users,
  ],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    // En Supabase la base ya existe y el usuario no puede crear otra.
    disableCreateDatabase: true,
    // En local no se cambia la base al arrancar: la pregunta interactiva cierra el servidor.
    push: false,
    pool: {
      connectionString,
      // El pooler en modo sesión admite 15 clientes. Payload se queda con una
      // conexión abierta al arrancar: con máximo 1 la consulta no tiene hueco y
      // la página no responde. En local el máximo es 2 y por eso sí carga.
      max: process.env.NEXT_PHASE === 'phase-production-build' ? 3 : 2,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 5000,
      allowExitOnIdle: true,
      // Supabase exige SSL. El certificado del pooler no siempre encaja con la cadena por defecto de Node.
      ...(usesSupabase ? { ssl: { rejectUnauthorized: false } } : {}),
    },
  }),
  sharp,
  plugins: [
    redirectsPlugin({
      collections: ['dictamenes', 'actividades', 'noticias'],
      overrides: {
        labels: { singular: 'Redirección', plural: 'Redirecciones' },
        admin: { group: 'Ajustes' },
      },
    }),
    // Sin este almacén Vercel no conserva las fotos: el disco del servidor se borra en cada despliegue.
    vercelBlobStorage({
      enabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      alwaysInsertFields: true,
      collections: {
        imagenes: true,
        documentos: true,
      },
      token: process.env.BLOB_READ_WRITE_TOKEN,
      clientUploads: true,
    }),
  ],
})
