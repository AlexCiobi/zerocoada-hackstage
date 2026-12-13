import Anthropic from '@anthropic-ai/sdk'

// Cheia din ANTHROPIC_API_KEY. Modelul se poate schimba din env fără cod (ex. claude-sonnet-5-5 dacă e lent).
export const anthropic = new Anthropic()
export const MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-opus-5-5'

export type MsgParam = Anthropic.Beta.Messages.BetaMessageParam
export type Tool = Anthropic.Beta.Messages.BetaTool
type CreateParams = Omit<Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, 'model'>

/**
 * Un apel către Claude. Effort `low` = răspuns rapid pentru chat.
 * `fallbacks: 'default'`: dacă modelul refuză o cerere, serverul o reîncearcă singur pe alt model.
 */
export function ask(params: CreateParams) {
  return anthropic.beta.messages.create({
    model: MODEL,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    ...params,
    output_config: { effort: 'low', ...params.output_config },
  })
}

/** Textul final dintr-un răspuns. */
export const textOf = (content: Anthropic.Beta.Messages.BetaContentBlock[]) =>
  content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()
