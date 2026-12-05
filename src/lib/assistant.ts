import { format, parseISO } from "date-fns"

import type { Shift } from "./nursegrid"
import type { Lock, PlanResult } from "./optimizer"
import { LIMITS, type Settings } from "./settings"

export type Action =
  | { type: "updateSettings"; settings: Partial<Settings> }
  | { type: "lockDays"; days: { date: string; lock: Lock | "free" }[] }
  | { type: "addShifts"; shifts: Shift[] }
  | { type: "clearLocks" }

export interface AssistantReply {
  reply: string
  actions: Action[]
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/

const isDate = (v: unknown): v is string => typeof v === "string" && DATE.test(v) && !Number.isNaN(parseISO(v).getTime())
const oneOf = <T,>(v: unknown, options: readonly T[]): v is T => options.includes(v as T)

function cleanSettings(raw: Record<string, unknown>): Partial<Settings> {
  const out: Partial<Settings> = {}
  if (isDate(raw.start)) out.start = raw.start
  if (raw.weekStartsOn === 0 || raw.weekStartsOn === 1) out.weekStartsOn = raw.weekStartsOn
  if (oneOf(raw.weeks, LIMITS.weeks)) out.weeks = raw.weeks
  if (oneOf(raw.shiftsPerWeek, LIMITS.shiftsPerWeek)) out.shiftsPerWeek = raw.shiftsPerWeek
  if (oneOf(raw.maxConsecutive, LIMITS.maxConsecutive)) out.maxConsecutive = raw.maxConsecutive
  if (typeof raw.countRecoveryDay === "boolean") out.countRecoveryDay = raw.countRecoveryDay
  if (raw.goal === "longest" || raw.goal === "balanced") out.goal = raw.goal
  return out
}

/** Validates model output so only well-formed, in-range changes reach app state. */
export function parseReply(json: unknown): AssistantReply {
  const obj = (json ?? {}) as Record<string, unknown>
  const reply = typeof obj.reply === "string" && obj.reply.trim() ? obj.reply.trim() : "Done."
  const actions: Action[] = []
  for (const a of Array.isArray(obj.actions) ? obj.actions : []) {
    const act = a as Record<string, unknown>
    switch (act?.type) {
      case "updateSettings": {
        const settings = cleanSettings((act.settings ?? {}) as Record<string, unknown>)
        if (Object.keys(settings).length) actions.push({ type: "updateSettings", settings })
        break
      }
      case "lockDays": {
        const days = (Array.isArray(act.days) ? act.days : [])
          .filter((d: Record<string, unknown>) => isDate(d?.date) && oneOf(d?.lock, ["work", "off", "free"] as const))
          .map((d: Record<string, unknown>) => ({ date: d.date as string, lock: d.lock as Lock | "free" }))
        if (days.length) actions.push({ type: "lockDays", days })
        break
      }
      case "addShifts": {
        const shifts: Shift[] = (Array.isArray(act.shifts) ? act.shifts : [])
          .filter((s: Record<string, unknown>) => isDate(s?.date))
          .map((s: Record<string, unknown>) => {
            const start = typeof s.start === "string" && TIME.test(s.start) ? s.start : undefined
            const end = typeof s.end === "string" && TIME.test(s.end) ? s.end : undefined
            const off = s.off === true
            return {
              date: s.date as string,
              start,
              end,
              off,
              night: !off && (!start || +start.slice(0, 2) >= 15),
              label: typeof s.label === "string" ? s.label.slice(0, 80) : off ? "Requested off" : "Shift",
              source: "AI assistant",
            }
          })
        if (shifts.length) actions.push({ type: "addShifts", shifts })
        break
      }
      case "clearLocks":
        actions.push({ type: "clearLocks" })
        break
      default:
        break
    }
  }
  return { reply, actions }
}

export function describeAction(a: Action): string {
  switch (a.type) {
    case "updateSettings":
      return `Updated rules: ${Object.entries(a.settings).map(([k, v]) => `${k} → ${v}`).join(", ")}`
    case "lockDays":
      return `Locked ${a.days.length} day${a.days.length === 1 ? "" : "s"}`
    case "addShifts":
      return `Imported ${a.shifts.length} NurseGrid day${a.shifts.length === 1 ? "" : "s"}`
    case "clearLocks":
      return "Cleared your manual locks"
    default: {
      const never: never = a
      return String(never)
    }
  }
}

export function systemPrompt(ctx: { settings: Settings; shifts: Shift[]; plan?: PlanResult; locks: Record<string, Lock> }) {
  const planLine = ctx.plan
    ? ctx.plan.days.map((d) => `${d.date}(${format(parseISO(d.date), "EEE")}):${d.kind}${d.lock ? "*" : ""}`).join(" ")
    : "no feasible plan with current rules"
  return `You are the built-in assistant of "Night Shift Stretch Planner", an app that schedules Cayla's night shifts (7 PM–7:30 AM) so her days off come in the longest possible blocks. She is a nurse, not a programmer. Be warm, brief (1–3 sentences), and practical.

Today is ${format(new Date(), "EEEE yyyy-MM-dd")}.

You can change the app by returning actions. Respond with ONLY a JSON object:
{"reply": "<message to Cayla>", "actions": [ ... ]}

Allowed actions:
- {"type":"updateSettings","settings":{ "start":"YYYY-MM-DD" (first week of plan), "weekStartsOn":0|1 (Sunday|Monday), "weeks":${LIMITS.weeks.join("|")}, "shiftsPerWeek":${LIMITS.shiftsPerWeek.join("|")}, "maxConsecutive":${LIMITS.maxConsecutive.join("|")}, "countRecoveryDay":true|false (count the sleep day after a night as a day off), "goal":"longest"|"balanced" }} — include only fields that change.
- {"type":"lockDays","days":[{"date":"YYYY-MM-DD","lock":"work"|"off"|"free"}]} — "work" forces a night shift that date, "off" forbids one (e.g. birthdays, appointments, vacations), "free" lets the planner decide. A night on date D ends the morning of D+1, so to be fully free on a date, lock both that date and the day before as "off".
- {"type":"addShifts","shifts":[{"date":"YYYY-MM-DD","start":"HH:MM","end":"HH:MM","label":"...","off":false}]} — use when she pastes NurseGrid email text or calendar data; set "off":true for requested-off/PTO days. Use 24h times.
- {"type":"clearLocks"} — remove all her manual locks.

Use an empty actions array when just answering a question. Never invent shifts that aren't in provided text. If a request can't be done with these actions (like redesigning the app), say so kindly and suggest the closest thing you can do.

Current rules: ${JSON.stringify(ctx.settings)}
Imported NurseGrid days: ${ctx.shifts.length ? ctx.shifts.map((s) => `${s.date}${s.off ? " off" : ` ${s.start ?? ""}-${s.end ?? ""}`}`).join("; ") : "none"}
Current plan (* = locked): ${planLine}`
}
