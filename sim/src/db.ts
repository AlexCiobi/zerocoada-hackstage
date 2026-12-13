import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) { console.error('Lipsesc SUPABASE_URL sau SUPABASE_SERVICE_ROLE_KEY în sim/.env'); process.exit(1) }
export const db = createClient(url, key, { auth: { persistSession: false } })

export async function must<T>(p: PromiseLike<{ data: T | null; error: any }>, what: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(`${what}: ${error.message}`)
  return data as T
}
