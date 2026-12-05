export type Provider = "gemini" | "openai" | "ollama"

export interface AiConfig {
  provider: Provider
  apiKey: string
  model: string
  baseUrl: string
}

export interface ChatTurn {
  role: "user" | "assistant"
  content: string
}

export const PROVIDERS: Record<Provider, { label: string; model: string; baseUrl: string; help: string }> = {
  gemini: {
    label: "Google Gemini (free key)",
    model: "gemini-3.8-flash",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    help: "Free key at aistudio.google.com/apikey. No credit card needed.",
  },
  openai: {
    label: "Groq / OpenRouter / OpenAI-compatible",
    model: "llama-3.3-70b-versatile",
    baseUrl: "https://api.groq.com/openai/v1",
    help: "Groq (console.groq.com) and OpenRouter (openrouter.ai, models ending in :free) both have free tiers.",
  },
  ollama: {
    label: "Ollama (runs on this computer)",
    model: "llama3.2",
    baseUrl: "http://localhost:11434",
    help: "Free and private. Install Ollama, run `ollama pull llama3.2`, and allow this site in OLLAMA_ORIGINS.",
  },
}

export const defaultAiConfig = (provider: Provider = "gemini"): AiConfig => ({
  provider,
  apiKey: "",
  model: PROVIDERS[provider].model,
  baseUrl: PROVIDERS[provider].baseUrl,
})

export const isConfigured = (c: AiConfig) => c.provider === "ollama" || c.apiKey.trim().length > 0

async function readError(res: Response) {
  const body = await res.text()
  try {
    const j = JSON.parse(body)
    return j.error?.message ?? j.error ?? body
  } catch {
    return body.slice(0, 300)
  }
}

export async function complete(config: AiConfig, system: string, turns: ChatTurn[]): Promise<string> {
  const base = config.baseUrl.replace(/\/+$/, "")
  let res: Response
  try {
    switch (config.provider) {
      case "gemini":
        res = await fetch(`${base}/models/${encodeURIComponent(config.model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey.trim() },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
            generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
          }),
        })
        break
      case "openai":
        res = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey.trim()}` },
          body: JSON.stringify({
            model: config.model,
            temperature: 0.2,
            response_format: { type: "json_object" },
            messages: [{ role: "system", content: system }, ...turns],
          }),
        })
        break
      case "ollama":
        res = await fetch(`${base}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: config.model,
            stream: false,
            format: "json",
            options: { temperature: 0.2 },
            messages: [{ role: "system", content: system }, ...turns],
          }),
        })
        break
      default: {
        const never: never = config.provider
        throw new Error(`Unknown provider ${String(never)}`)
      }
    }
  } catch {
    throw new Error(
      config.provider === "ollama"
        ? `Couldn't reach Ollama at ${base}. Is it running, and is this site allowed in OLLAMA_ORIGINS?`
        : "Couldn't reach the AI service. Check your internet connection.",
    )
  }

  if (!res.ok) {
    const msg = await readError(res)
    if (res.status === 429) throw new Error("The free tier's rate limit was hit. Wait a minute and try again.")
    if (res.status === 401 || res.status === 403) throw new Error(`The API key was rejected: ${msg}`)
    throw new Error(`AI error ${res.status}: ${msg}`)
  }

  const data = await res.json()
  const text: string | undefined =
    config.provider === "gemini"
      ? data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("")
      : config.provider === "openai"
        ? data.choices?.[0]?.message?.content
        : data.message?.content
  if (!text) throw new Error("The AI returned an empty answer. Try rephrasing.")
  return text
}

export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const raw = fenced ? fenced[1] : text
  const start = raw.indexOf("{")
  const end = raw.lastIndexOf("}")
  if (start < 0 || end <= start) throw new Error("no JSON object")
  return JSON.parse(raw.slice(start, end + 1))
}
