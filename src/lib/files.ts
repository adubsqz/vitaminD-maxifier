import { mergeShifts, parseEmailText, parseIcs, type Shift } from "./nursegrid"

interface MimePart {
  headers: Record<string, string>
  body: string
}

function splitHeaders(raw: string): MimePart {
  const idx = raw.search(/\r?\n\r?\n/)
  const head = idx < 0 ? raw : raw.slice(0, idx)
  const body = idx < 0 ? "" : raw.slice(idx).replace(/^\r?\n\r?\n/, "")
  const headers: Record<string, string> = {}
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const c = line.indexOf(":")
    if (c > 0) headers[line.slice(0, c).trim().toLowerCase()] = line.slice(c + 1).trim()
  }
  return { headers, body }
}

function decodeBody(part: MimePart): string {
  const enc = (part.headers["content-transfer-encoding"] ?? "").toLowerCase()
  if (enc === "base64") {
    try {
      const bin = atob(part.body.replace(/\s+/g, ""))
      return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))
    } catch {
      return part.body
    }
  }
  if (enc === "quoted-printable") {
    const bytes = part.body
      .replace(/=\r?\n/g, "")
      .replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    return new TextDecoder().decode(Uint8Array.from(bytes, (ch) => ch.charCodeAt(0)))
  }
  return part.body
}

function leafParts(part: MimePart): MimePart[] {
  const type = part.headers["content-type"] ?? "text/plain"
  const boundary = type.match(/boundary="?([^";]+)"?/i)?.[1]
  if (!/^multipart\//i.test(type) || !boundary) return [part]
  return part.body
    .split(`--${boundary}`)
    .slice(1)
    .filter((chunk) => !chunk.startsWith("--"))
    .flatMap((chunk) => leafParts(splitHeaders(chunk.replace(/^\r?\n/, ""))))
}

export function htmlToText(html: string) {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(p|div|tr|li|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
}

export interface FileImport {
  shifts: Shift[]
  /** Readable text of the file, for the AI fallback when local parsing finds nothing. */
  text: string
}

/** Reads a NurseGrid calendar export, a saved email (.eml), or plain text. */
export function importFileText(name: string, raw: string): FileImport {
  if (/^BEGIN:VCALENDAR/m.test(raw) && !/^content-type:/im.test(raw)) {
    return { shifts: parseIcs(raw, name), text: raw }
  }
  const looksLikeEmail = /\.eml$/i.test(name) || /^(from|subject|mime-version|content-type):/im.test(raw.slice(0, 2000))
  if (!looksLikeEmail) return { shifts: parseEmailText(raw, new Date(), name), text: raw }

  const root = splitHeaders(raw)
  const sent = root.headers.date ? new Date(root.headers.date) : new Date()
  const ref = Number.isNaN(sent.getTime()) ? new Date() : sent
  const results: Shift[][] = []
  const texts: string[] = [root.headers.subject ?? ""]
  for (const part of leafParts(root)) {
    const type = (part.headers["content-type"] ?? "text/plain").toLowerCase()
    const disp = part.headers["content-disposition"] ?? ""
    const body = decodeBody(part)
    if (type.startsWith("text/calendar") || /\.ics/i.test(disp) || /\.ics/i.test(type)) {
      results.push(parseIcs(body, name))
      texts.push(body)
    } else if (type.startsWith("text/html")) {
      const text = htmlToText(body)
      results.push(parseEmailText(text, ref, name))
      texts.push(text)
    } else if (type.startsWith("text/")) {
      results.push(parseEmailText(body, ref, name))
      texts.push(body)
    }
  }
  return { shifts: mergeShifts(...results), text: texts.join("\n\n") }
}
