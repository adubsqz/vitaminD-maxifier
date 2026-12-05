import { addDays, format } from "date-fns"

export type Lock = "work" | "off"

export type Goal = "longest" | "balanced"

export interface PlanOptions {
  start: Date
  weeks: number
  shiftsPerWeek: number
  maxConsecutive: number
  countRecoveryDay: boolean
  goal: Goal
  locks: Record<string, Lock>
}

export type DayKind = "night" | "recovery" | "off"

export interface PlanDay {
  date: string
  kind: DayKind
  lock?: Lock
  runLength?: number
}

export interface Stretch {
  start: string
  end: string
  length: number
}

export interface PlanResult {
  days: PlanDay[]
  stretches: Stretch[]
  longest: number
  totalOff: number
}

export type PlanOutcome =
  | { ok: true; plan: PlanResult }
  | { ok: false; reason: string }

export const isoDay = (d: Date) => format(d, "yyyy-MM-dd")

function runScore(len: number, goal: Goal) {
  return goal === "longest" ? len ** 3 : len ** 2
}

interface Cell {
  score: number
  prev: number
  work: boolean
}

/**
 * Exact search over every way to place `shiftsPerWeek` night shifts in each
 * week. A night on day d runs into the morning of d+1, so a non-shift day right
 * after a night is a recovery (sleep) day and, unless `countRecoveryDay`, does
 * not count toward a stretch of true days off.
 */
export function optimize(opts: PlanOptions): PlanOutcome {
  const { weeks, shiftsPerWeek: spw, maxConsecutive: maxC, locks } = opts
  const total = weeks * 7
  const dates = Array.from({ length: total }, (_, i) => isoDay(addDays(opts.start, i)))

  const K = spw + 1
  const C = maxC + 1
  const R = total + 1
  const key = (k: number, c: number, r: number) => (k * C + c) * R + r
  const size = K * C * R

  let layer: (Cell | undefined)[] = new Array(size)
  layer[key(0, 0, 0)] = { score: 0, prev: -1, work: false }
  const history: (Cell | undefined)[][] = []

  for (let i = 0; i < total; i++) {
    const next: (Cell | undefined)[] = new Array(size)
    const lock = locks[dates[i]]
    const weekEnds = i % 7 === 6

    const push = (k: number, c: number, r: number, score: number, prev: number, work: boolean) => {
      if (weekEnds) {
        if (k !== spw) return
        k = 0
      }
      const nk = key(k, c, r)
      const cur = next[nk]
      if (!cur || score > cur.score) next[nk] = { score, prev, work }
    }

    for (let s = 0; s < size; s++) {
      const cell = layer[s]
      if (!cell) continue
      const r = s % R
      const c = Math.floor(s / R) % C
      const k = Math.floor(s / (R * C))

      if (lock !== "off" && k < spw && c < maxC) {
        push(k + 1, c + 1, 0, cell.score + (r > 0 ? runScore(r, opts.goal) : 0), s, true)
      }
      if (lock !== "work") {
        const recovering = c > 0 && !opts.countRecoveryDay
        push(k, 0, recovering ? 0 : r + 1, cell.score, s, false)
      }
    }

    if (!next.some(Boolean)) {
      const week = Math.floor(i / 7) + 1
      return {
        ok: false,
        reason: `Week ${week} can't fit exactly ${spw} nights with at most ${maxC} in a row given the locked days. Unlock a day or relax the rules.`,
      }
    }
    history.push(next)
    layer = next
  }

  let bestKey = -1
  let bestScore = -Infinity
  layer.forEach((cell, s) => {
    if (!cell) return
    const r = s % R
    const score = cell.score + (r > 0 ? runScore(r, opts.goal) : 0)
    if (score > bestScore) {
      bestScore = score
      bestKey = s
    }
  })

  const worked: boolean[] = new Array(total)
  let s = bestKey
  for (let i = total - 1; i >= 0; i--) {
    const cell = history[i][s]!
    worked[i] = cell.work
    s = cell.prev
  }

  return { ok: true, plan: describe(dates, worked, opts.countRecoveryDay, locks) }
}

export function describe(
  dates: string[],
  worked: boolean[],
  countRecoveryDay: boolean,
  locks: Record<string, Lock> = {},
): PlanResult {
  const days: PlanDay[] = dates.map((date, i) => ({
    date,
    lock: locks[date],
    kind: worked[i] ? "night" : i > 0 && worked[i - 1] && !countRecoveryDay ? "recovery" : "off",
  }))

  const stretches: Stretch[] = []
  let runStart = -1
  for (let i = 0; i <= days.length; i++) {
    const off = i < days.length && days[i].kind === "off"
    if (off && runStart < 0) runStart = i
    if (!off && runStart >= 0) {
      const length = i - runStart
      stretches.push({ start: days[runStart].date, end: days[i - 1].date, length })
      days[runStart].runLength = length
      runStart = -1
    }
  }

  return {
    days,
    stretches,
    longest: stretches.reduce((m, s) => Math.max(m, s.length), 0),
    totalOff: stretches.reduce((t, s) => t + s.length, 0),
  }
}
