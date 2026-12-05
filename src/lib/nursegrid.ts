import { addDays, differenceInCalendarDays, format } from "date-fns"

export interface Shift {
  date: string
  start?: string
  end?: string
  label: string
  night: boolean
  off?: boolean
  source: string
}

const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun",
  "jul", "aug", "sep", "oct", "nov", "dec",
]

const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
const TIME_RE = "(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a|p)?"

const DATE_PATTERNS: { re: RegExp; read: (m: RegExpMatchArray) => [number | undefined, number, number] }[] = [
  { re: /\b(\d{4})-(\d{2})-(\d{2})\b/, read: (m) => [+m[1], +m[2], +m[3]] },
  { re: /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, read: (m) => [m[3] ? normYear(+m[3]) : undefined, +m[1], +m[2]] },
  {
    re: new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, "i"),
    read: (m) => [m[3] ? +m[3] : undefined, monthIndex(m[1]) + 1, +m[2]],
  },
]

function normYear(y: number) {
  return y < 100 ? 2000 + y : y
}

function monthIndex(name: string) {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase())
}

function nearestYear(month: number, day: number, ref: Date) {
  const candidates = [ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1].map(
    (y) => new Date(y, month - 1, day),
  )
  return candidates.sort(
    (a, b) => Math.abs(differenceInCalendarDays(a, ref)) - Math.abs(differenceInCalendarDays(b, ref)),
  )[0]
}

function findDate(line: string, ref: Date): Date | undefined {
  for (const { re, read } of DATE_PATTERNS) {
    const m = line.match(re)
    if (!m) continue
    const [year, month, day] = read(m)
    if (month < 1 || month > 12 || day < 1 || day > 31) continue
    return year ? new Date(year, month - 1, day) : nearestYear(month, day, ref)
  }
  return undefined
}

function to24h(h: number, min: number, mer?: string) {
  const m = mer?.toLowerCase()
  if (m?.startsWith("p") && h < 12) h += 12
  if (m?.startsWith("a") && h === 12) h = 0
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`
}

function findTimeRange(line: string): { start: string; end: string } | undefined {
  const m = line.match(new RegExp(`${TIME_RE}\\s*(?:-|–|—|to)\\s*${TIME_RE}`, "i"))
  if (!m) return undefined
  const hasClock = m[2] || m[3] || m[5] || m[6]
  if (!hasClock) return undefined
  return { start: to24h(+m[1], +(m[2] ?? 0), m[3]), end: to24h(+m[4], +(m[5] ?? 0), m[6]) }
}

function isNight(start?: string, end?: string, text = "") {
  if (/night|noc|\bN\b/i.test(text)) return true
  if (!start) return true
  const s = +start.slice(0, 2)
  return s >= 15 || (end !== undefined && end < start)
}

const OFF_WORDS = /\b(off|pto|vacation|request(ed)?\s+off|unavailable|cancel(l)?ed)\b/i
const SHIFT_WORDS = /\b(shift|night|noc|work(ing)?|scheduled|12\s*hr|charge|rn)\b/i

/**
 * Pulls shifts out of NurseGrid notification / shared-schedule email text.
 * NurseGrid's wording varies by email type, so this looks for any date that
 * has a time range (or shift wording) on the same or the following line.
 */
export function parseEmailText(text: string, ref = new Date(), source = "email"): Shift[] {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  const shifts = new Map<string, Shift>()

  lines.forEach((line, i) => {
    const date = findDate(line, ref)
    if (!date) return
    const following = lines
      .slice(i + 1, i + 3)
      .filter((l, j, arr) => !findDate(l, ref) && arr.slice(0, j).every((p) => !findDate(p, ref)))
    const context = [line, ...following].join(" ")
    const range = findTimeRange(line) ?? following.map(findTimeRange).find(Boolean)
    const key = format(date, "yyyy-MM-dd")
    if (OFF_WORDS.test(line) && !range) {
      shifts.set(key, { date: key, label: "Requested off", night: false, off: true, source })
      return
    }
    if (!range && !SHIFT_WORDS.test(context)) return
    shifts.set(key, {
      date: key,
      start: range?.start,
      end: range?.end,
      label: line.length > 80 ? `${line.slice(0, 77)}…` : line,
      night: isNight(range?.start, range?.end, context),
      source,
    })
  })

  return [...shifts.values()].sort((a, b) => a.date.localeCompare(b.date))
}

function unfoldIcs(text: string) {
  return text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/)
}

function icsDate(value: string): { date: Date; time?: string } {
  const m = value.match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?(Z)?/)
  if (!m) return { date: new Date(NaN) }
  if (m[6]) {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)))
    return { date: new Date(d.getFullYear(), d.getMonth(), d.getDate()), time: format(d, "HH:mm") }
  }
  return { date: new Date(+m[1], +m[2] - 1, +m[3]), time: m[4] ? `${m[4]}:${m[5]}` : undefined }
}

/** Parses NurseGrid's calendar-sync export (or any iCalendar file). */
export function parseIcs(text: string, source = "calendar file"): Shift[] {
  const shifts = new Map<string, Shift>()
  let cur: Record<string, string> | null = null
  for (const line of unfoldIcs(text)) {
    if (line === "BEGIN:VEVENT") cur = {}
    else if (line === "END:VEVENT" && cur) {
      if (cur.DTSTART) {
        const off = OFF_WORDS.test(cur.SUMMARY ?? "")
        const s = icsDate(cur.DTSTART)
        const e = cur.DTEND ? icsDate(cur.DTEND) : undefined
        if (!Number.isNaN(s.date.getTime())) {
          const key = format(s.date, "yyyy-MM-dd")
          shifts.set(key, {
            date: key,
            start: s.time,
            end: e?.time,
            label: cur.SUMMARY?.replace(/\\,/g, ",") || "Shift",
            night: !off && isNight(s.time, e?.time, cur.SUMMARY),
            off,
            source,
          })
        }
      }
      cur = null
    } else if (cur) {
      const idx = line.indexOf(":")
      if (idx > 0) cur[line.slice(0, idx).split(";")[0]] = line.slice(idx + 1)
    }
  }
  return [...shifts.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export function mergeShifts(...lists: Shift[][]): Shift[] {
  const map = new Map<string, Shift>()
  for (const list of lists) for (const s of list) map.set(s.date, s)
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** A NurseGrid-style "schedule shared with you" email, used for the demo. */
export function demoEmail(weekStart: Date) {
  const d = (n: number) => format(addDays(weekStart, n), "EEE, MMM d")
  return `From: NurseGrid <no-reply@nursegrid.com>
Subject: Cayla Holling shared her schedule with you

Here's Cayla's upcoming schedule on NurseGrid:

${d(1)}
Night Shift · 4 West Med-Surg
7:00 PM - 7:30 AM

${d(2)}
Night Shift · 4 West Med-Surg
7:00 PM - 7:30 AM

${d(10)}
Night Shift · 4 West Med-Surg
7:00 PM - 7:30 AM

${d(18)}  Requested Off

Open the NurseGrid app to see more.`
}
