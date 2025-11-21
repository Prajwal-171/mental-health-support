# MindCare Support — Landing Page Prototype

This is a minimal full-stack prototype that serves a static landing page and a placeholder chat API.

Prerequisites
- Node.js (14+)

Install and run (PowerShell):

```powershell
cd "mental-health-support"
npm install
npm start
```

Open http://localhost:3000 in your browser.

Notes
- This prototype persists conversations to `data.db` (SQLite) in the project root.
- On first load the client creates an anonymous session (`/api/session`) and stores the `session_id` in `localStorage`.
- `/api/chat` accepts POST JSON `{ "message": "...", "session_id": "..." }` and saves messages to the DB.
- `/api/messages?session=<id>` returns stored messages for the session.
- The crisis detector is a simple keyword-based prototype — replace with a robust classifier for production.

Important platform note (Windows):
- `better-sqlite3` may require native build tools on Windows. If `npm install` fails, you can either install the required build toolchain (e.g., Visual Studio Build Tools) or switch to a different SQLite package. Ask me and I can update the project to use a different library if needed.

This is a prototype only — do not use for production or clinical use without safety review.

VS Code setup
- Open the project folder in VS Code.
- Use the `Run and Debug` view and choose `Launch MindCare Server` to start the server with the debugger attached.
- Or run the `npm: install` and `npm: start` tasks from the `Terminal -> Run Task...` menu.

If you prefer running commands in the integrated terminal, use the PowerShell commands above.
