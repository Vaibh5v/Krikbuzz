import { env, isAiProviderConfigured } from '../config/env.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      const err = new Error(`AI provider HTTP ${response.status}: ${bodyText.slice(0, 200)}`);
      err.status = response.status;
      throw err;
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ systemPrompt, userPrompt, temperature, maxTokens, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.GEMINI_MODEL
  )}:generateContent`;

  const generationConfig = {
    temperature,
    maxOutputTokens: maxTokens,
  };

  // Disable thinking tokens on Gemini 2.5 models so short JSON/commentary calls stay fast and never truncate
  if (/gemini-2\.5/.test(env.GEMINI_MODEL)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const data = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig,
      }),
    },
    timeoutMs
  );

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Empty response from Gemini');
  return text.trim();
}

async function callOpenAiCompatible({ url, apiKey, model, systemPrompt, userPrompt, temperature, maxTokens, timeoutMs, extraHeaders = {} }) {
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: userPrompt });

  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  // Groq reasoning models (e.g. openai/gpt-oss-*) need low reasoning effort & headroom so content isn't truncated
  if (/gpt-oss/i.test(model)) {
    body.reasoning_effort = 'low';
    body.max_tokens = Math.max(maxTokens, 260);
  }

  const data = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    },
    timeoutMs
  );

  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error(`Empty response from ${env.AI_PROVIDER}`);
  return text.trim();
}

/**
 * Provider-agnostic LLM text generation with timeout and bounded retries.
 * Supports: gemini | groq | openrouter.
 */
export async function generateCompletion({
  systemPrompt = '',
  userPrompt,
  temperature = 0.2,
  maxTokens = 160,
  timeoutMs = env.AI_REQUEST_TIMEOUT_MS,
  maxRetries = env.AI_MAX_RETRIES,
}) {
  if (!isAiProviderConfigured()) {
    throw new Error('AI provider is not configured');
  }

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      let text;
      if (env.AI_PROVIDER === 'gemini') {
        text = await callGemini({ systemPrompt, userPrompt, temperature, maxTokens, timeoutMs });
      } else if (env.AI_PROVIDER === 'groq') {
        text = await callOpenAiCompatible({
          url: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: env.GROQ_API_KEY,
          model: env.GROQ_MODEL,
          systemPrompt,
          userPrompt,
          temperature,
          maxTokens,
          timeoutMs,
        });
      } else if (env.AI_PROVIDER === 'openrouter') {
        text = await callOpenAiCompatible({
          url: 'https://openrouter.ai/api/v1/chat/completions',
          apiKey: env.OPENROUTER_API_KEY,
          model: env.OPENROUTER_MODEL,
          systemPrompt,
          userPrompt,
          temperature,
          maxTokens,
          timeoutMs,
          extraHeaders: {
            'HTTP-Referer': env.CORS_ORIGIN,
            'X-Title': 'Krikbuzz Live',
          },
        });
      } else {
        throw new Error(`Unsupported AI provider: ${env.AI_PROVIDER}`);
      }
      return { text, provider: env.AI_PROVIDER };
    } catch (err) {
      lastError = err;
      // Do not retry quota/rate-limit (429) or auth (401/403) errors — retrying amplifies quota burn
      if (err?.status === 429 || err?.status === 401 || err?.status === 403 || err?.status === 404) {
        break;
      }
      if (attempt < maxRetries) {
        await sleep(250 * Math.pow(2, attempt));
      }
    }
  }

  throw lastError;
}

export function getActiveProviderName() {
  return isAiProviderConfigured() ? env.AI_PROVIDER : 'none';
}

