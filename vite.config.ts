import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_SUPABASE_')
  const url = env.VITE_SUPABASE_URL?.trim(),
    key = (
      env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
    )?.trim()
  if (!!url !== !!key)
    throw new Error('SupabaseのURLと公開用キーは両方を設定してください。')
  if (url && key) {
    const endpoint = new URL(url)
    if (
      endpoint.protocol !== 'https:' &&
      !(
        endpoint.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
      )
    )
      throw new Error('SupabaseのHTTPS URLを指定してください。')
    let publicKey = key.startsWith('sb_publishable_')
    if (!publicKey && key.split('.').length === 3) {
      try {
        publicKey =
          JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString())
            .role === 'anon'
      } catch {
        /* Report the configuration error below. */
      }
    }
    if (!publicKey)
      throw new Error('設定できるのはpublishableキーまたは従来のanonキーです。')
  }
  return {
    base: process.env.VERCEL === '1' ? '/' : '/santa-bingo/',
    plugins: [react()],
    define: {
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
        key || '',
      ),
    },
  }
})
