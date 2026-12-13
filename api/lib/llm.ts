// Modelul principal: Qwen pe PC-ul de acasă (Ollama, API compatibil OpenAI), prin tunel Cloudflare.
// Dacă PC-ul sau tunelul pică și există ANTHROPIC_API_KEY, chat/route.ts trece pe Claude (lib/claude.ts).
// Adresa tunelului se schimbă la fiecare repornire: o citim din Supabase Storage (config/llm_url.txt),
// unde o scrie scripts/tunel.sh de pe Mac. LLM_URL din env rămâne doar rezervă. Așa nu mai trebuie redeploy.
import type { Tool } from './claude'
import { db } from './db'

const ENV_URL = (process.env.LLM_URL ?? '').replace(/\/$/, '')
let urlCache: { at: number; v: string } | null = null
/** Adresa curentă a modelului, cu 15 s cache pe instanță. */
export async function llmUrl(): Promise<string> {
  if (urlCache && Date.now() - urlCache.at < 15_000) return urlCache.v
  let v = ENV_URL
  try {
    const { data } = await db.storage.from('config').download('llm_url.txt')
    const t = (await data?.text())?.trim().replace(/\/$/, '')
    if (t?.startsWith('https://')) v = t
  } catch { /* rămâne env */ }
  urlCache = { at: Date.now(), v }
  return v
}

/** Siguranță: după o eroare, 20 s nu mai încercăm modelul (răspundem imediat din rezervă, nu după un timeout). */
let downUntil = 0
export const llmDown = () => Date.now() < downUntil
const markDown = () => { downUntil = Date.now() + 20_000; urlCache = null }
export const LLM_MODEL = process.env.LLM_MODEL ?? 'qwen3.8:27b'
const REASONING = process.env.LLM_REASONING ?? 'low' // „none” = nu mai cheamă funcții corect
export const hasLocal = () => !llmDown()

export type OaiMsg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: OaiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }
export type OaiToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }

export const toOaiTools = (tools: Tool[]) =>
  tools.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.input_schema } }))

/** Un apel la Qwen. Aruncă eroare la timeout sau la răspuns greșit, ca apelantul să treacă pe Claude. */
export async function localChat(messages: OaiMsg[], opts: { tools?: ReturnType<typeof toOaiTools>; json?: boolean; timeoutMs?: number } = {}) {
  const url = await llmUrl()
  if (!url) throw new Error('LLM_URL lipsește')
  try { return await call(url, messages, opts) } catch (e) { markDown(); throw e }
}

async function call(url: string, messages: OaiMsg[], opts: { tools?: ReturnType<typeof toOaiTools>; json?: boolean; timeoutMs?: number }) {
  const res = await fetch(`${url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: LLM_MODEL,
      messages,
      max_tokens: 3000,
      reasoning_effort: REASONING,
      ...(opts.tools?.length ? { tools: opts.tools } : {}),
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
  })
  if (!res.ok) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = await res.json()
  const msg = data?.choices?.[0]?.message
  if (!msg) throw new Error('LLM fără răspuns')
  const content = typeof msg.content === 'string' ? msg.content.replace(/<think>[\s\S]*?<\/think>/g, '').trim() : ''
  return { content, tool_calls: (msg.tool_calls ?? []) as OaiToolCall[] }
}
