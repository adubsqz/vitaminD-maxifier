import { useCallback, useEffect, useMemo, useState } from "react"
import { addDays, format, parseISO, startOfWeek } from "date-fns"
import { Bot, CalendarRange, CircleHelp, Copy, Download, FileUp, Moon, RotateCcw, TriangleAlert } from "lucide-react"
import { toast } from "sonner"

import { Assistant } from "@/components/Assistant"
import { HelpDialog } from "@/components/HelpDialog"
import { ImportPanel } from "@/components/ImportPanel"
import { PlanCalendar } from "@/components/PlanCalendar"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Toaster } from "@/components/ui/sonner"
import type { Action } from "@/lib/assistant"
import { isoDay, optimize, type Goal, type Lock, type PlanResult } from "@/lib/optimizer"
import { mergeShifts, type Shift } from "@/lib/nursegrid"
import { LIMITS, defaultSettings, type Manual, type Settings } from "@/lib/settings"

const STORAGE_KEY = "night-shift-planner:v1"
const SEEN_HELP_KEY = "night-shift-planner:seen-help"

function loadState(): { settings: Settings; shifts: Shift[]; manual: Manual } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return { settings: { ...defaultSettings(), ...parsed.settings }, shifts: parsed.shifts ?? [], manual: parsed.manual ?? {} }
    }
  } catch {
    // ignore corrupt storage
  }
  return { settings: defaultSettings(), shifts: [], manual: {} }
}

const toItems = (pairs: [string | number, string][]) => pairs.map(([value, label]) => ({ value: String(value), label }))

export default function App() {
  const [initial] = useState(loadState)
  const [settings, setSettings] = useState(initial.settings)
  const [shifts, setShifts] = useState(initial.shifts)
  const [manual, setManual] = useState<Manual>(initial.manual)

  const [helpOpen, setHelpOpen] = useState(() => !localStorage.getItem(SEEN_HELP_KEY))
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [incomingFile, setIncomingFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const clearIncoming = useCallback(() => setIncomingFile(null), [])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, shifts, manual }))
  }, [settings, shifts, manual])

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files")
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault()
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const file = e.dataTransfer?.files[0]
      if (file) {
        setAssistantOpen(true)
        setIncomingFile(file)
      }
    }
    window.addEventListener("dragenter", enter)
    window.addEventListener("dragleave", leave)
    window.addEventListener("dragover", over)
    window.addEventListener("drop", drop)
    return () => {
      window.removeEventListener("dragenter", enter)
      window.removeEventListener("dragleave", leave)
      window.removeEventListener("dragover", over)
      window.removeEventListener("drop", drop)
    }
  }, [])

  const applyActions = useCallback((actions: Action[]) => {
    for (const a of actions) {
      switch (a.type) {
        case "updateSettings":
          setSettings((s) => ({ ...s, ...a.settings }))
          break
        case "lockDays":
          setManual((m) => ({ ...m, ...Object.fromEntries(a.days.map((d) => [d.date, d.lock])) }))
          break
        case "addShifts":
          setShifts((cur) => mergeShifts(cur, a.shifts))
          break
        case "clearLocks":
          setManual({})
          break
        default: {
          const never: never = a
          void never
        }
      }
    }
  }, [])

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }))

  const startIso = isoDay(startOfWeek(parseISO(settings.start), { weekStartsOn: settings.weekStartsOn }))
  const start = useMemo(() => parseISO(startIso), [startIso])

  const locks = useMemo(() => {
    const result: Record<string, Lock> = {}
    for (const s of shifts) result[s.date] = s.off ? "off" : "work"
    for (const [date, v] of Object.entries(manual)) {
      if (v === "free") delete result[date]
      else result[date] = v
    }
    return result
  }, [shifts, manual])

  const outcome = useMemo(() => optimize({ ...settings, start, locks }), [settings, start, locks])

  const toggle = (date: string) => {
    const next: Lock | "free" = locks[date] === undefined ? "work" : locks[date] === "work" ? "off" : "free"
    const imported = shifts.some((s) => s.date === date)
    setManual((m) => {
      const copy = { ...m }
      if (next === "free" && !imported) delete copy[date]
      else copy[date] = next
      return copy
    })
  }

  const windowEnd = isoDay(addDays(start, settings.weeks * 7 - 1))
  const importedInWindow = shifts.filter((s) => s.date >= isoDay(start) && s.date <= windowEnd).length

  return (
    <div className="min-h-svh bg-gradient-to-b from-indigo-50/70 via-background to-background dark:from-indigo-950/30">
      <Toaster richColors position="top-center" />
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-indigo-950/70 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-indigo-200 px-10 py-8 text-indigo-50">
            <FileUp className="size-8" />
            <p className="text-lg font-semibold">Drop your NurseGrid .ics or email file</p>
          </div>
        </div>
      )}
      <HelpDialog
        open={helpOpen}
        onOpenChange={(o) => {
          setHelpOpen(o)
          if (!o) localStorage.setItem(SEEN_HELP_KEY, "1")
        }}
      />
      <Assistant
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        settings={settings}
        shifts={shifts}
        plan={outcome.ok ? outcome.plan : undefined}
        locks={locks}
        onApply={applyActions}
        incomingFile={incomingFile}
        onFileHandled={clearIncoming}
      />
      <Button
        className="fixed right-4 bottom-4 z-40 h-12 rounded-full px-5 shadow-lg sm:right-6 sm:bottom-6"
        onClick={() => setAssistantOpen(true)}
      >
        <Bot /> Ask the assistant
      </Button>
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-8 pb-4 sm:px-6">
        <div className="grid size-10 place-items-center rounded-xl bg-indigo-950 text-indigo-100 shadow">
          <Moon className="size-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Night Shift Stretch Planner</h1>
          <p className="text-sm text-muted-foreground">
            Cluster Cayla's 3 nights a week so her days off come in long, real blocks.
          </p>
        </div>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => setHelpOpen(true)}>
          <CircleHelp /> <span className="hidden sm:inline">How it works</span>
        </Button>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-24 sm:px-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <ImportPanel
            shifts={shifts}
            planStart={start}
            onImport={(found) => setShifts((cur) => mergeShifts(cur, found))}
            onClear={() => {
              setShifts([])
              setManual({})
            }}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarRange className="size-4 text-indigo-500" /> Planning rules
              </CardTitle>
              <CardDescription>Match these to Cayla's unit policy.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="start">First week</Label>
                <Input id="start" type="date" value={settings.start} onChange={(e) => e.target.value && set("start", e.target.value)} />
              </div>
              <Field
                label="Weeks to plan"
                value={settings.weeks}
                items={toItems(LIMITS.weeks.map((n) => [n, `${n} weeks`]))}
                onChange={(v) => set("weeks", +v)}
              />
              <Field
                label="Week starts"
                value={settings.weekStartsOn}
                items={toItems([[0, "Sunday"], [1, "Monday"]])}
                onChange={(v) => set("weekStartsOn", +v as 0 | 1)}
              />
              <Field
                label="Nights per week"
                value={settings.shiftsPerWeek}
                items={toItems(LIMITS.shiftsPerWeek.map((n) => [n, `${n} nights`]))}
                onChange={(v) => set("shiftsPerWeek", +v)}
              />
              <Field
                label="Max nights in a row"
                value={settings.maxConsecutive}
                items={toItems(LIMITS.maxConsecutive.map((n) => [n, `${n} nights`]))}
                onChange={(v) => set("maxConsecutive", +v)}
              />
              <div className="col-span-2">
                <Field
                  label="Optimize for"
                  value={settings.goal}
                  items={toItems([["longest", "One longest possible break"], ["balanced", "Several long breaks"]])}
                  onChange={(v) => set("goal", v as Goal)}
                />
              </div>
              <div className="col-span-2 flex items-start justify-between gap-3 rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="recovery">Count post-night sleep day as off</Label>
                  <p className="text-xs text-muted-foreground">
                    Off at 7:30 AM means sleeping most of that day. Off by default.
                  </p>
                </div>
                <Switch id="recovery" checked={settings.countRecoveryDay} onCheckedChange={(v) => set("countRecoveryDay", v)} />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          {outcome.ok ? (
            <Results plan={outcome.plan} importedInWindow={importedInWindow} settings={settings} />
          ) : (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>No schedule fits these rules</AlertTitle>
              <AlertDescription>{outcome.reason}</AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div className="space-y-1.5">
                <CardTitle>
                  {format(start, "MMM d")} – {format(parseISO(windowEnd), "MMM d, yyyy")}
                </CardTitle>
                <CardDescription>Tap a day to lock it as a shift, then as a day off, then back to auto.</CardDescription>
              </div>
              {Object.keys(manual).length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setManual({})}>
                  <RotateCcw /> Reset locks
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {outcome.ok ? (
                <PlanCalendar days={outcome.plan.days} today={isoDay(new Date())} onToggle={toggle} />
              ) : (
                <p className="text-sm text-muted-foreground">Adjust the rules or locks to see a schedule.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}

function Field({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string | number
  items: { value: string; label: string }[]
  onChange: (v: string) => void
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select items={items} value={String(value)} onValueChange={(v) => v != null && onChange(String(v))}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function Results({ plan, importedInWindow, settings }: { plan: PlanResult; importedInWindow: number; settings: Settings }) {
  const nights = plan.days.filter((d) => d.kind === "night")
  const top = [...plan.stretches].sort((a, b) => b.length - a.length).slice(0, 3)
  const range = (s: { start: string; end: string }) =>
    `${format(parseISO(s.start), "EEE MMM d")} – ${format(parseISO(s.end), "EEE MMM d")}`

  const blocks: string[][] = []
  for (const d of plan.days) {
    const prev = blocks.at(-1)
    if (d.kind !== "night") continue
    if (prev && isoDay(addDays(parseISO(prev.at(-1)!), 1)) === d.date) prev.push(d.date)
    else blocks.push([d.date])
  }

  const requestText = [
    `Hi! Requesting these night shifts (${settings.shiftsPerWeek}/week):`,
    ...blocks.map((b) =>
      b.length === 1
        ? `• ${format(parseISO(b[0]), "EEE MMM d")}`
        : `• ${format(parseISO(b[0]), "EEE MMM d")} – ${format(parseISO(b.at(-1)!), "EEE MMM d")} (${b.length} nights)`,
    ),
    "Thank you!",
    "– Cayla",
  ].join("\n")

  const downloadIcs = () => {
    const stamp = format(new Date(), "yyyyMMdd'T'HHmmss")
    const events = nights.map((n) => {
      const d = parseISO(n.date)
      return [
        "BEGIN:VEVENT",
        `UID:${n.date}-night@night-shift-planner`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${format(d, "yyyyMMdd")}T190000`,
        `DTEND:${format(addDays(d, 1), "yyyyMMdd")}T073000`,
        "SUMMARY:Night shift",
        "END:VEVENT",
      ].join("\r\n")
    })
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Night Shift Stretch Planner//EN", ...events, "END:VCALENDAR"].join("\r\n")
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "night-shift-plan.ics"
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <CardTitle>Best schedule</CardTitle>
          <CardDescription>
            {importedInWindow > 0
              ? `Works around ${importedInWindow} day${importedInWindow === 1 ? "" : "s"} already set in NurseGrid.`
              : "No NurseGrid days in this window yet, so every night is flexible."}
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigator.clipboard.writeText(requestText).then(() => toast.success("Shift request copied"))}
          >
            <Copy /> Copy request
          </Button>
          <Button size="sm" onClick={downloadIcs}>
            <Download /> .ics
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat value={`${plan.longest}`} unit="days" label="Longest break" highlight />
          <Stat value={`${plan.totalOff}`} unit="days" label="True days off" />
          <Stat value={`${plan.stretches.filter((s) => s.length >= 3).length}`} unit="" label="Breaks of 3+ days" />
          <Stat value={`${nights.length}`} unit="nights" label="Shifts worked" />
        </div>
        {top.length > 0 && (
          <ul className="space-y-1.5 text-sm">
            {top.map((s) => (
              <li key={s.start} className="flex items-center justify-between rounded-md bg-emerald-50 px-3 py-1.5 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100">
                <span>{range(s)}</span>
                <span className="font-semibold">{s.length} day{s.length === 1 ? "" : "s"} off</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function Stat({ value, unit, label, highlight }: { value: string; unit: string; label: string; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-xl bg-emerald-600 p-3 text-white" : "rounded-xl border bg-card p-3"}>
      <div className="text-2xl font-semibold tabular-nums">
        {value}
        {unit && <span className="ml-1 text-sm font-normal opacity-80">{unit}</span>}
      </div>
      <div className={highlight ? "text-xs text-emerald-50" : "text-xs text-muted-foreground"}>{label}</div>
    </div>
  )
}
