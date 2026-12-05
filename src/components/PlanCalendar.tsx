import { format, parseISO } from "date-fns"
import { BedDouble, Lock, Moon, Palmtree } from "lucide-react"

import { cn } from "@/lib/utils"
import type { PlanDay } from "@/lib/optimizer"

interface Props {
  days: PlanDay[]
  today: string
  onToggle: (date: string) => void
}

const STYLES = {
  night: "bg-indigo-950 text-indigo-50 border-indigo-900",
  recovery: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200",
  off: "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200",
} as const

export function PlanCalendar({ days, today, onToggle }: Props) {
  const weekdays = days.slice(0, 7).map((d) => format(parseISO(d.date), "EEE"))

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-muted-foreground">
        {weekdays.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((day, i) => {
          const date = parseISO(day.date)
          const showMonth = i === 0 || date.getDate() === 1
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onToggle(day.date)}
              title="Click to lock: work → off → auto"
              className={cn(
                "group relative flex aspect-square min-h-14 flex-col items-start justify-between rounded-lg border p-1.5 text-left transition hover:ring-2 hover:ring-ring/40 sm:p-2",
                STYLES[day.kind],
                day.date === today && "ring-2 ring-sky-400",
              )}
            >
              <span className="flex w-full items-center justify-between text-[11px] font-semibold sm:text-xs">
                <span>
                  {showMonth && <span className="mr-0.5 opacity-70">{format(date, "MMM")}</span>}
                  {date.getDate()}
                </span>
                {day.lock && <Lock className="size-3 opacity-80" />}
              </span>
              <span className="flex items-center gap-1 text-[10px] sm:text-xs">
                {day.kind === "night" && <Moon className="size-3.5" />}
                {day.kind === "recovery" && <BedDouble className="size-3.5" />}
                {day.kind === "off" && <Palmtree className="size-3.5" />}
                <span className="hidden sm:inline">
                  {day.kind === "night" ? "Night" : day.kind === "recovery" ? "Sleep" : "Off"}
                </span>
              </span>
              {day.runLength && day.runLength > 1 && (
                <span className="absolute -top-2 -right-1 z-10 rounded-full bg-emerald-600 px-1.5 text-[10px] font-bold text-white shadow">
                  {day.runLength}d
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground">
        <Legend className={STYLES.night} label="Night shift (7p–7a)" />
        <Legend className={STYLES.recovery} label="Post-night sleep day" />
        <Legend className={STYLES.off} label="True day off" />
        <span className="flex items-center gap-1">
          <Lock className="size-3" /> Locked (NurseGrid or you)
        </span>
      </div>
    </div>
  )
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-3 rounded border", className)} />
      {label}
    </span>
  )
}
