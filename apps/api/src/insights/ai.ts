import Anthropic from '@anthropic-ai/sdk';

/** The one Messages API call the app makes; injectable so tests can use a fake. */
export interface MessagesApi {
  create(body: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Anthropic.Beta.BetaMessage>;
}
export const AI_MESSAGES = Symbol('AI_MESSAGES');

/** Real client when AI is enabled (reads ANTHROPIC_API_KEY from the environment), otherwise null. */
export function createMessagesApi(enabled: boolean): MessagesApi | null {
  if (!enabled) return null;
  const client = new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return { create: (body) => client.beta.messages.create(body) };
}

/**
 * Settings shared by every request. If the model declines a request on safety
 * grounds, the API reruns it on a fallback model it picks ("default") inside the same call.
 */
export const FALLBACK = { betas: ['server-side-fallback-2026-07-01'] as Anthropic.Beta.AnthropicBeta[], fallbacks: 'default' as const };

export const textOf = (m: Anthropic.Beta.BetaMessage) =>
  m.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text').map((b) => b.text).join('').trim();

export const LANG_NAMES: Record<string, string> = { en: 'English', es: 'Spanish' };

export function describeAiError(e: unknown): string {
  if (e instanceof Anthropic.RateLimitError) return 'rate limited';
  if (e instanceof Anthropic.AuthenticationError) return 'bad API key';
  if (e instanceof Anthropic.APIConnectionError) return 'connection failed';
  if (e instanceof Anthropic.APIError) return `API error ${e.status}`;
  return (e as Error).message;
}
