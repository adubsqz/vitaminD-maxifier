import { describe, expect, it } from "vitest"

import { parseEmailText, parseIcs } from "./nursegrid"
import { optimize } from "./optimizer"

const base = {
  start: new Date(2027, 0, 3),
  weeks: 4,
  shiftsPerWeek: 3,
  maxConsecutive: 3,
  countRecoveryDay: false,
  goal: "longest" as const,
  locks: {},
}

describe("optimize", () => {
  it("schedules exactly 3 nights each week without exceeding the streak cap", () => {
    const out = optimize(base)
    if (!out.ok) throw new Error(out.reason)
    for (let w = 0; w < 4; w++) {
      expect(out.plan.days.slice(w * 7, w * 7 + 7).filter((d) => d.kind === "night")).toHaveLength(3)
    }
    let streak = 0
    for (const d of out.plan.days) {
      streak = d.kind === "night" ? streak + 1 : 0
      expect(streak).toBeLessThanOrEqual(3)
    }
  })

  it("gets a long break by stacking nights across a week boundary", () => {
    const out = optimize({ ...base, maxConsecutive: 6 })
    if (!out.ok) throw new Error(out.reason)
    expect(out.plan.longest).toBeGreaterThanOrEqual(7)
  })

  it("respects locked days", () => {
    const out = optimize({ ...base, locks: { "2027-01-04": "work", "2027-01-08": "off" } })
    if (!out.ok) throw new Error(out.reason)
    expect(out.plan.days.find((d) => d.date === "2027-01-04")?.kind).toBe("night")
    expect(out.plan.days.find((d) => d.date === "2027-01-08")?.kind).not.toBe("night")
  })

  it("reports infeasible weeks", () => {
    const locks = Object.fromEntries(["03", "04", "05", "06", "07"].map((d) => [`2027-01-${d}`, "off" as const]))
    const out = optimize({ ...base, locks })
    expect(out.ok).toBe(false)
  })
})

describe("NurseGrid parsing", () => {
  it("reads shifts and requested-off days from email text", () => {
    const text = `Mon, Jan 4\nNight Shift · 4 West\n7:00 PM - 7:30 AM\n\nTue, Jan 12  Requested Off\n1/15/2027 19:00-07:00`
    const shifts = parseEmailText(text, new Date(2027, 0, 1))
    expect(shifts.map((s) => [s.date, !!s.off, s.night])).toEqual([
      ["2027-01-04", false, true],
      ["2027-01-12", true, false],
      ["2027-01-15", false, true],
    ])
    expect(shifts[0].start).toBe("19:00")
  })

  it("reads an iCalendar export", () => {
    const ics = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20270104T190000\r\nDTEND:20270105T073000\r\nSUMMARY:Night - 4W\r\nEND:VEVENT\r\nEND:VCALENDAR"
    expect(parseIcs(ics)).toMatchObject([{ date: "2027-01-04", start: "19:00", end: "07:30", night: true }])
  })
})
