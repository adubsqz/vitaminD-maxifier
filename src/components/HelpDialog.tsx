import { Bot, CalendarCheck, FileUp, Lock, Mail, Send } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const STEPS = [
  { icon: FileUp, title: "Bring in your NurseGrid schedule", body: "Drag the .ics or email file NurseGrid sent you anywhere onto this page, use Paste, or Connect Gmail." },
  { icon: CalendarCheck, title: "Check the rules", body: "3 nights a week and at most 3 in a row by default. Change them to match your unit." },
  { icon: Lock, title: "Tap days to lock them", body: "One tap forces a shift, two taps forces a day off, three taps lets the planner decide." },
  { icon: Bot, title: "Or just ask the assistant", body: "“I need Dec 24–25 off” or “never schedule Tuesdays”. It needs a free Gemini key (aistudio.google.com/apikey) or Ollama on your computer." },
  { icon: Send, title: "Send it to your scheduler", body: "Copy request gives you a ready-to-send message. .ics adds the nights to your phone's calendar." },
  { icon: Mail, title: "Everything stays on your device", body: "Your schedule and AI key are saved in this browser only." },
]

export function HelpDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>How to use the planner</DialogTitle>
          <DialogDescription>A 1-minute walkthrough, then the steps in writing.</DialogDescription>
        </DialogHeader>
        <video
          className="w-full rounded-lg border bg-black"
          src={`${import.meta.env.BASE_URL}walkthrough.webm#t=4`}
          controls
          playsInline
          preload="metadata"
        />
        <ol className="grid gap-3 sm:grid-cols-2">
          {STEPS.map(({ icon: Icon, title, body }, i) => (
            <li key={title} className="flex gap-3 rounded-lg border p-3">
              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-indigo-950 text-xs font-semibold text-indigo-50">
                {i + 1}
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-medium">
                  <Icon className="size-3.5 text-indigo-500" /> {title}
                </div>
                <p className="text-xs text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  )
}
