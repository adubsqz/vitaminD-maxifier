import { useEffect, useRef, useState } from "react"
import { Bot, Check, KeyRound, Loader2, Paperclip, SendHorizontal, Settings2, Sparkles, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { PROVIDERS, complete, defaultAiConfig, extractJson, isConfigured, type AiConfig, type ChatTurn, type Provider } from "@/lib/ai"
import { describeAction, parseReply, systemPrompt, type Action } from "@/lib/assistant"
import { importFileText } from "@/lib/files"
import type { Shift } from "@/lib/nursegrid"
import type { Lock, PlanResult } from "@/lib/optimizer"
import type { Settings } from "@/lib/settings"
import { cn } from "@/lib/utils"

interface Message extends ChatTurn {
  notes?: string[]
  error?: boolean
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: Settings
  shifts: Shift[]
  plan?: PlanResult
  locks: Record<string, Lock>
  onApply: (actions: Action[]) => void
  incomingFile: File | null
  onFileHandled: () => void
}

const CONFIG_KEY = "night-shift-planner:ai"
const CHAT_KEY = "night-shift-planner:chat"
const MAX_FILE_CHARS = 30000

const SUGGESTIONS = [
  "I need Christmas Eve and Christmas Day off",
  "Never schedule me on Tuesdays",
  "Let me work up to 4 nights in a row",
  "Plan 6 weeks starting next Sunday",
]

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

export function Assistant({ open, onOpenChange, settings, shifts, plan, locks, onApply, incomingFile, onFileHandled }: Props) {
  const [config, setConfig] = useState<AiConfig>(() => load(CONFIG_KEY, defaultAiConfig()))
  const [messages, setMessages] = useState<Message[]>(() => load(CHAT_KEY, { list: [] as Message[] }).list)
  const [showSettings, setShowSettings] = useState(() => !isConfigured(load(CONFIG_KEY, defaultAiConfig())))
  const [input, setInput] = useState("")
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    localStorage.setItem(CHAT_KEY, JSON.stringify({ list: messages.slice(-30) }))
    endRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  const ready = isConfigured(config)

  const ask = async (userText: string, display = userText) => {
    const history: Message[] = [...messages, { role: "user", content: display }]
    setMessages(history)
    if (!ready) {
      setMessages([...history, { role: "assistant", content: "Add a free AI key in settings (the gear icon) first, then ask me again.", error: true }])
      setShowSettings(true)
      return
    }
    setBusy(true)
    try {
      const turns: ChatTurn[] = [
        ...history.slice(-9, -1).filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
        { role: "user", content: userText },
      ]
      const text = await complete(config, systemPrompt({ settings, shifts, plan, locks }), turns)
      let parsed
      try {
        parsed = parseReply(extractJson(text))
      } catch {
        parsed = { reply: text.slice(0, 600), actions: [] }
      }
      onApply(parsed.actions)
      setMessages([...history, { role: "assistant", content: parsed.reply, notes: parsed.actions.map(describeAction) }])
    } catch (e) {
      setMessages([...history, { role: "assistant", content: e instanceof Error ? e.message : String(e), error: true }])
    } finally {
      setBusy(false)
    }
  }

  const handleFile = async (file: File) => {
    const raw = await file.text()
    const { shifts: found, text } = importFileText(file.name, raw)
    if (found.length > 0) {
      const action: Action = { type: "addShifts", shifts: found }
      onApply([action])
      setMessages((m) => [
        ...m,
        { role: "user", content: `📎 ${file.name}` },
        { role: "assistant", content: `Got it! I read ${file.name} and added it to your schedule. The plan now works around those days.`, notes: [describeAction(action)] },
      ])
      return
    }
    await ask(
      `Extract every NurseGrid shift and requested-off day from this file (${file.name}) and add them with addShifts:\n\n${text.slice(0, MAX_FILE_CHARS)}`,
      `📎 ${file.name}`,
    )
  }

  const handleFileRef = useRef(handleFile)
  useEffect(() => {
    handleFileRef.current = handleFile
  })
  useEffect(() => {
    if (!incomingFile) return
    onFileHandled()
    void handleFileRef.current(incomingFile)
  }, [incomingFile, onFileHandled])

  const send = () => {
    const text = input.trim()
    if (!text || busy) return
    setInput("")
    void ask(text)
  }

  const saveConfig = () => {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
    setShowSettings(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b pr-12">
          <SheetTitle className="flex items-center gap-2">
            <Bot className="size-4 text-indigo-500" /> Planner assistant
          </SheetTitle>
          <SheetDescription>Ask for changes in plain English, or drop in a NurseGrid .ics or email file.</SheetDescription>
          <div className="flex gap-2 pt-1">
            <Button variant={showSettings ? "secondary" : "outline"} size="sm" onClick={() => setShowSettings((s) => !s)} aria-label="AI settings">
              <Settings2 /> AI settings
            </Button>
            {messages.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setMessages([])}>
                <Trash2 /> Clear chat
              </Button>
            )}
          </div>
        </SheetHeader>

        {showSettings && (
          <div className="space-y-3 border-b bg-muted/40 p-4">
            <div className="space-y-1.5">
              <Label>AI service</Label>
              <Select
                items={Object.entries(PROVIDERS).map(([value, p]) => ({ value, label: p.label }))}
                value={config.provider}
                onValueChange={(v) => v && setConfig({ ...defaultAiConfig(v as Provider), apiKey: v === config.provider ? config.apiKey : "" })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PROVIDERS).map(([value, p]) => (
                    <SelectItem key={value} value={value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{PROVIDERS[config.provider].help}</p>
            </div>
            {config.provider !== "ollama" && (
              <div className="space-y-1.5">
                <Label htmlFor="ai-key">API key</Label>
                <Input
                  id="ai-key"
                  type="password"
                  autoComplete="off"
                  placeholder="Paste your key"
                  value={config.apiKey}
                  onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="ai-model">Model</Label>
                <Input id="ai-model" value={config.model} onChange={(e) => setConfig({ ...config, model: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ai-url">Address</Label>
                <Input id="ai-url" value={config.baseUrl} onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })} />
              </div>
            </div>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <KeyRound className="mt-0.5 size-3 shrink-0" /> Saved only in this browser and sent only to the service you pick.
            </p>
            <Button className="w-full" onClick={saveConfig} disabled={!isConfigured(config)}>
              <Check /> Save
            </Button>
          </div>
        )}

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                <Sparkles className="mb-1 size-4 text-indigo-500" />
                Hi Cayla! Tell me about days you need off, rules from your unit, or attach the <b>.ics</b> or email file
                NurseGrid sent you. I'll update the plan for you.
              </div>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void ask(s)}
                    className="rounded-full border bg-background px-3 py-1 text-xs hover:bg-muted"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[85%] space-y-1.5 rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap",
                  m.role === "user" && "bg-indigo-950 text-indigo-50",
                  m.role === "assistant" && !m.error && "bg-muted",
                  m.error && "bg-destructive/10 text-destructive",
                )}
              >
                {m.content}
                {m.notes?.map((n) => (
                  <div key={n} className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <Check className="size-3" /> {n}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Thinking…
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t p-3">
          <input
            ref={fileRef}
            type="file"
            accept=".ics,.eml,.txt,text/calendar,message/rfc822,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void handleFile(file)
              e.target.value = ""
            }}
          />
          <div className="flex items-end gap-2">
            <Button variant="outline" size="icon" onClick={() => fileRef.current?.click()} aria-label="Attach NurseGrid file">
              <Paperclip />
            </Button>
            <Textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder={ready ? "e.g. I'm off Dec 31 for a wedding" : "Add an AI key in settings to chat"}
              className="max-h-32 min-h-9 resize-none"
            />
            <Button size="icon" onClick={send} disabled={busy || !input.trim()} aria-label="Send">
              <SendHorizontal />
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
