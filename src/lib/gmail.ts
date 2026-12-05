import { mergeShifts, parseEmailText, parseIcs, type Shift } from "./nursegrid"

export const NURSE_EMAIL = "caylaholling@gmail.com"
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
const QUERY = "from:nursegrid.com newer_than:120d"

interface TokenResponse {
  access_token?: string
  error?: string
  error_description?: string
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string
            scope: string
            hint?: string
            callback: (resp: TokenResponse) => void
            error_callback?: (err: { type: string; message?: string }) => void
          }): TokenClient
        }
      }
    }
  }
}

function loadGis(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "https://accounts.google.com/gsi/client"
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error("Couldn't load Google sign-in. Check your connection."))
    document.head.appendChild(script)
  })
}

export async function getAccessToken(): Promise<string> {
  if (!GOOGLE_CLIENT_ID) throw new Error("Gmail connector isn't configured (VITE_GOOGLE_CLIENT_ID is missing).")
  await loadGis()
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      hint: NURSE_EMAIL,
      callback: (resp) =>
        resp.access_token
          ? resolve(resp.access_token)
          : reject(new Error(resp.error_description ?? resp.error ?? "Google sign-in failed.")),
      error_callback: (err) =>
        reject(new Error(err.type === "popup_closed" ? "Sign-in window was closed." : (err.message ?? err.type))),
    })
    client.requestAccessToken()
  })
}

interface Part {
  mimeType?: string
  filename?: string
  body?: { data?: string; attachmentId?: string }
  parts?: Part[]
}

interface Message {
  id: string
  internalDate: string
  payload: Part
}

function decode(data: string) {
  const bin = atob(data.replace(/-/g, "+").replace(/_/g, "/"))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

function htmlToText(html: string) {
  const doc = new DOMParser().parseFromString(
    html.replace(/<\/(p|div|tr|li|h\d)>|<br\s*\/?>/gi, "\n"),
    "text/html",
  )
  return doc.body.textContent ?? ""
}

function flatten(part: Part): Part[] {
  return [part, ...(part.parts ?? []).flatMap(flatten)]
}

async function api<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`Gmail API error ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return res.json() as Promise<T>
}

export interface GmailImport {
  shifts: Shift[]
  emailsScanned: number
  account: string
}

export async function importFromGmail(token: string): Promise<GmailImport> {
  const profile = await api<{ emailAddress: string }>(token, "profile")
  const list = await api<{ messages?: { id: string }[] }>(
    token,
    `messages?maxResults=40&q=${encodeURIComponent(QUERY)}`,
  )
  const ids = list.messages?.map((m) => m.id) ?? []
  const messages = await Promise.all(ids.map((id) => api<Message>(token, `messages/${id}?format=full`)))

  // Oldest first so newer emails override earlier versions of the same day.
  messages.sort((a, b) => +a.internalDate - +b.internalDate)
  const results: Shift[][] = []
  for (const msg of messages) {
    const sent = new Date(+msg.internalDate)
    for (const part of flatten(msg.payload)) {
      const isIcs = part.mimeType === "text/calendar" || part.filename?.toLowerCase().endsWith(".ics")
      let data = part.body?.data
      if (!data && isIcs && part.body?.attachmentId) {
        data = (await api<{ data: string }>(token, `messages/${msg.id}/attachments/${part.body.attachmentId}`)).data
      }
      if (!data) continue
      const text = decode(data)
      if (isIcs) results.push(parseIcs(text, "NurseGrid email"))
      else if (part.mimeType === "text/plain") results.push(parseEmailText(text, sent, "NurseGrid email"))
      else if (part.mimeType === "text/html") results.push(parseEmailText(htmlToText(text), sent, "NurseGrid email"))
    }
  }

  return { shifts: mergeShifts(...results), emailsScanned: messages.length, account: profile.emailAddress }
}
