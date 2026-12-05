import { useRef, useState } from "react"
import { format, parseISO } from "date-fns"
import { CalendarX2, FileUp, Loader2, Mail, Moon, Sparkles, Sun, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { GOOGLE_CLIENT_ID, NURSE_EMAIL, getAccessToken, importFromGmail } from "@/lib/gmail"
import { importFileText } from "@/lib/files"
import { demoEmail, parseEmailText, type Shift } from "@/lib/nursegrid"

interface Props {
  shifts: Shift[]
  planStart: Date
  onImport: (shifts: Shift[], source: string) => void
  onClear: () => void
}

export function ImportPanel({ shifts, planStart, onImport, onClear }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasted, setPasted] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)

  const finish = (found: Shift[], source: string) => {
    if (found.length === 0) {
      setError(`No shifts found in the ${source}. Make sure it includes dates and shift times.`)
      return
    }
    setError(null)
    onImport(found, source)
    toast.success(`Imported ${found.length} day${found.length === 1 ? "" : "s"} from ${source}`)
  }

  const connectGmail = async () => {
    setLoading(true)
    setError(null)
    try {
      const token = await getAccessToken()
      const result = await importFromGmail(token)
      if (result.account.toLowerCase() !== NURSE_EMAIL) {
        toast.warning(`Signed in as ${result.account}, not ${NURSE_EMAIL}.`)
      }
      if (result.emailsScanned === 0) {
        setError(`No NurseGrid emails in ${result.account} from the last 120 days.`)
      } else {
        finish(result.shifts, `${result.emailsScanned} NurseGrid emails`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const onFile = async (file: File) => {
    const text = await file.text()
    finish(importFileText(file.name, text).shifts, file.name)
  }

  const work = shifts.filter((s) => !s.off)
  const off = shifts.filter((s) => s.off)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="size-4 text-indigo-500" /> NurseGrid schedule
        </CardTitle>
        <CardDescription>
          Pull Cayla's scheduled shifts and requested days off so the planner works around them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs defaultValue="gmail">
          <TabsList className="w-full">
            <TabsTrigger value="gmail">Gmail</TabsTrigger>
            <TabsTrigger value="paste">Paste</TabsTrigger>
            <TabsTrigger value="file">File</TabsTrigger>
          </TabsList>

          <TabsContent value="gmail" className="space-y-3 pt-2">
            <p className="text-sm text-muted-foreground">
              Sign in as <span className="font-medium text-foreground">{NURSE_EMAIL}</span> to read
              NurseGrid emails (read-only, stays in this browser).
            </p>
            <Button className="w-full" onClick={connectGmail} disabled={loading || !GOOGLE_CLIENT_ID}>
              {loading ? <Loader2 className="animate-spin" /> : <Mail />}
              {loading ? "Reading NurseGrid emails…" : "Connect Gmail"}
            </Button>
            {!GOOGLE_CLIENT_ID && (
              <p className="text-xs text-muted-foreground">
                Add a Google OAuth client ID as <code>VITE_GOOGLE_CLIENT_ID</code> to enable this (see
                README). Until then, forward or paste a NurseGrid email instead.
              </p>
            )}
          </TabsContent>

          <TabsContent value="paste" className="space-y-3 pt-2">
            <Textarea
              rows={6}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Paste a NurseGrid email (schedule share, shift reminder, or trade notification)…"
            />
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => finish(parseEmailText(pasted), "pasted email")} disabled={!pasted.trim()}>
                Import
              </Button>
              <Button variant="outline" onClick={() => setPasted(demoEmail(planStart))}>
                <Sparkles /> Sample
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="file" className="space-y-3 pt-2">
            <p className="text-sm text-muted-foreground">
              Upload NurseGrid's calendar export (<code>.ics</code>) or a saved email (<code>.eml</code>). Tip: you can also drag the file anywhere onto this page.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".ics,.eml,.txt,text/calendar,message/rfc822,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void onFile(file)
                e.target.value = ""
              }}
            />
            <Button variant="outline" className="w-full" onClick={() => fileRef.current?.click()}>
              <FileUp /> Choose file
            </Button>
          </TabsContent>
        </Tabs>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>Import didn't work</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {shifts.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            <CalendarX2 className="size-4 shrink-0" />
            Nothing imported yet. The planner will still build an ideal schedule from scratch.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium">
                {work.length} shift{work.length === 1 ? "" : "s"} · {off.length} requested off
              </span>
              <Button variant="ghost" size="sm" onClick={onClear}>
                <Trash2 /> Clear
              </Button>
            </div>
            <ul className="max-h-48 space-y-1 overflow-y-auto pr-1 text-sm">
              {shifts.map((s) => (
                <li key={s.date} className="flex items-center justify-between rounded-md bg-muted/50 px-2 py-1">
                  <span className="flex items-center gap-2">
                    {s.off ? (
                      <Sun className="size-3.5 text-emerald-600" />
                    ) : s.night ? (
                      <Moon className="size-3.5 text-indigo-500" />
                    ) : (
                      <Sun className="size-3.5 text-amber-500" />
                    )}
                    {format(parseISO(s.date), "EEE, MMM d")}
                  </span>
                  <Badge variant="secondary" className="font-normal">
                    {s.off ? "Off" : s.start ? `${s.start}–${s.end ?? "?"}` : "Shift"}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
