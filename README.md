# Night Shift Stretch Planner

A small single-page app that plans a night nurse's shifts (3 nights a week by default) so her days off come in the longest possible blocks. It pulls her existing schedule from NurseGrid emails and plans around it.

## What it does

- **NurseGrid import.** There are three ways to bring in her schedule:
  - **Gmail connector:** Signs in to `caylaholling@gmail.com` with Google (read-only scope). It searches `from:nursegrid.com` for the last 120 days and parses shift emails and any `.ics` attachments. This runs entirely in the browser.
  - **Paste:** Paste the text of any NurseGrid email, such as a shared schedule, a reminder, or a trade notice.
  - **File:** Upload NurseGrid's calendar export (`.ics`) or a saved email (`.eml`/`.txt`).
- **Optimizer.** An exact dynamic program over every way to place N nights per week.
  - It honors a maximum number of nights in a row.
  - Imported shifts and "Requested Off" days are locked in.
  - The morning after a night counts as a sleep day, not a day off, unless you turn that setting on.
  - It can aim for one longest possible break or several long breaks.
- **AI assistant.** The "Ask the assistant" button opens a chat where she can type things like "I need Dec 24–25 off" or "never schedule Tuesdays". The assistant changes the rules and locks the right days. She brings her own free AI:
  - **Google Gemini:** a free key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey). The default model is `gemini-3.8-flash`.
  - **Groq or OpenRouter:** any OpenAI-compatible service with a free tier.
  - **Ollama:** runs locally and is fully private. Start it with `OLLAMA_ORIGINS="https://<user>.github.io" ollama serve` so the hosted page can reach it.

  The key is saved only in her browser. It is sent only to the service she picks. Every change the AI asks for is validated before it touches the plan.
- **Drag-and-drop import.** She can drop a NurseGrid `.ics` file or a saved email (`.eml`, including `.ics` attachments) anywhere on the page, or use the paperclip in the chat. Files are read on her device with no AI needed. The AI is only a fallback for emails the built-in parser can't read.
- **Built-in help.** "How it works" opens a captioned walkthrough video and written steps. It also opens automatically on her first visit.
- **Output.** A calendar view where you can tap a day to lock or unlock it. You also get the stats, a "Copy request" message to send to the scheduler, and an `.ics` download of the planned nights.

Everything is saved in `localStorage`. There is no backend.

## Run locally

```bash
npm install
npm run dev      # http://localhost:4317
npm test         # optimizer + parser tests
npm run build
```

## Publishing on GitHub Pages

`.github/workflows/pages.yml` tests, builds, and deploys on every push to `main`. The Vite `base` is relative, so it works at `https://<user>.github.io/<repo>/`.

From your local clone (keeps Origin as `origin`, adds GitHub as `github`):

```bash
cd ~/vitaminD-maxifier
git pull

# Once: sign in to GitHub CLI if needed
gh auth login

# Create a public GitHub repo and push
gh repo create vitaminD-maxifier --public --description "Night Shift Stretch Planner for Cayla" --source=. --remote=github --push

# Point Pages at GitHub Actions (also doable in Settings → Pages)
gh api -X POST "repos/$(gh api user -q .login)/vitaminD-maxifier/pages" -f build_type=workflow

# Watch the deploy
gh run watch --repo "$(gh api user -q .login)/vitaminD-maxifier"
```

When it finishes, the site is at:

`https://<your-github-username>.github.io/vitaminD-maxifier/`

Later updates: `git push github main` (and `git push` / `gp` for Origin).

## Enabling the Gmail connector

NurseGrid has no public API, so the app reads its notification emails instead. To turn this on:

1. In Google Cloud Console, enable the **Gmail API**. Then create an **OAuth client ID** of type *Web application*.
2. Add `http://localhost:4317` (and your deployed URL) under **Authorized JavaScript origins**.
3. On the OAuth consent screen, add the scope `gmail.readonly`. While the app is in *Testing*, add `caylaholling@gmail.com` as a test user.
4. For local runs, create `.env.local`. For GitHub Pages, add it as an Actions **variable** named `VITE_GOOGLE_CLIENT_ID` instead. A client ID is not a secret.

   ```
   VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   ```

Until a client ID is set, the Gmail button is disabled and the Paste and File imports still work. Forwarding NurseGrid emails to any inbox and pasting them in works too.
