const express = require('express');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Initialize SQLite database (file: data.db)
const dbPath = path.join(__dirname, 'data.db');
const db = new Database(dbPath);

db.prepare(`
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    created_at INTEGER,
    last_active INTEGER,
    status TEXT
  )
`).run();

db.prepare(`
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    sender TEXT,
    content TEXT,
    metadata TEXT,
    created_at INTEGER
  )
`).run();

function saveMessage(session_id, sender, content, metadata = {}){
  const id = uuidv4();
  const created_at = Date.now();
  db.prepare('INSERT INTO messages (id, session_id, sender, content, metadata, created_at) VALUES (?,?,?,?,?,?)')
    .run(id, session_id, sender, content, JSON.stringify(metadata), created_at);
  return { id, session_id, sender, content, metadata, created_at };
}

// Health endpoint
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Create a new anonymous session
app.post('/api/session', (req, res) => {
  const session_id = uuidv4();
  const now = Date.now();
  db.prepare('INSERT INTO sessions (id, created_at, last_active, status) VALUES (?,?,?,?)')
    .run(session_id, now, now, 'open');
  res.json({ session_id });
});

// Fetch messages for a session
app.get('/api/messages', (req, res) => {
  const session_id = req.query.session;
  if (!session_id) return res.status(400).json({ error: 'session required' });
  const rows = db.prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC').all(session_id);
  const messages = rows.map(r => ({ id: r.id, session_id: r.session_id, sender: r.sender, content: r.content, metadata: r.metadata ? JSON.parse(r.metadata) : {}, created_at: r.created_at }));
  res.json({ messages });
});

// Chat endpoint: save user message, run quick crisis detector, save bot reply
app.post('/api/chat', (req, res) => {
  const { message, session_id } = req.body || {};
  if (!session_id) return res.status(400).json({ error: 'session_id required' });
  const now = Date.now();
  db.prepare('UPDATE sessions SET last_active = ? WHERE id = ?').run(now, session_id);

  // Save user message
  saveMessage(session_id, 'user', message || '', {});

  // Very small keyword-based crisis detector (prototype)
  const crisisKeywords = ['suicide','kill myself','end my life','hurt myself','self-harm','i want to die','i will die','want to die','im going to kill myself'];
  const low = (message || '').toLowerCase();
  const isCrisis = crisisKeywords.some(k => low.includes(k));

  if (isCrisis) {
    const replyText = "I'm sorry you're feeling that way. If you are in immediate danger, please call your local emergency number right now. If you are within the United States, you can call or text 988 to reach the Suicide & Crisis Lifeline. Would you like resources or to connect with a human operator?";
    saveMessage(session_id, 'bot', replyText, { crisis: true });
    return res.json({ reply: replyText, crisis: true });
  }

  const replyText = "Thanks for reaching out. I'm here to listen. Tell me a bit about what's on your mind — what's the main thing you'd like to talk about?";
  saveMessage(session_id, 'bot', replyText, { crisis: false });
  res.json({ reply: replyText, crisis: false });
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
