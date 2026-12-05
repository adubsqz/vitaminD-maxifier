import { describe, expect, it } from "vitest"

import { extractJson } from "./ai"
import { parseReply } from "./assistant"
import { importFileText } from "./files"

describe("assistant replies", () => {
  it("keeps valid actions and drops malformed or out-of-range ones", () => {
    const out = parseReply(
      extractJson('```json\n{"reply":"Done!","actions":[{"type":"updateSettings","settings":{"maxConsecutive":4,"weeks":99}},{"type":"lockDays","days":[{"date":"2026-12-24","lock":"off"},{"date":"tomorrow","lock":"off"}]},{"type":"rm -rf"}]}\n```'),
    )
    expect(out.reply).toBe("Done!")
    expect(out.actions).toEqual([
      { type: "updateSettings", settings: { maxConsecutive: 4 } },
      { type: "lockDays", days: [{ date: "2026-12-24", lock: "off" }] },
    ])
  })
})

describe("file import", () => {
  it("reads an .ics attachment inside a MIME email", () => {
    const ics = btoa("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20261214T190000\r\nDTEND:20261215T073000\r\nSUMMARY:Night\r\nEND:VEVENT\r\nEND:VCALENDAR")
    const eml = [
      "From: NurseGrid <no-reply@nursegrid.com>",
      "Subject: Your schedule",
      'Content-Type: multipart/mixed; boundary="b1"',
      "",
      "--b1",
      "Content-Type: text/plain",
      "",
      "See attached.",
      "--b1",
      'Content-Type: text/calendar; name="shifts.ics"',
      "Content-Transfer-Encoding: base64",
      "",
      ics,
      "--b1--",
    ].join("\r\n")
    expect(importFileText("schedule.eml", eml).shifts).toMatchObject([{ date: "2026-12-14", start: "19:00", night: true }])
  })
})
