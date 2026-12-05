import { addWeeks, startOfWeek } from "date-fns"

import { isoDay, type Goal, type Lock } from "./optimizer"

export type Manual = Record<string, Lock | "free">

export interface Settings {
  start: string
  weekStartsOn: 0 | 1
  weeks: number
  shiftsPerWeek: number
  maxConsecutive: number
  countRecoveryDay: boolean
  goal: Goal
}

export const LIMITS = {
  weeks: [2, 4, 6, 8],
  shiftsPerWeek: [2, 3, 4],
  maxConsecutive: [2, 3, 4, 5, 6],
} as const

export function defaultSettings(): Settings {
  return {
    start: isoDay(startOfWeek(addWeeks(new Date(), 1))),
    weekStartsOn: 0,
    weeks: 4,
    shiftsPerWeek: 3,
    maxConsecutive: 3,
    countRecoveryDay: false,
    goal: "longest",
  }
}
