const express = require('express');
const path = require('path');
const http = require('http');
const { v4: uuidv4 } = require('uuid');
const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Server: IOServer } = require('socket.io');

const app = express();
const server = http.createServer(app);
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

db.prepare(`
  CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE,
    password_hash TEXT,
    created_at INTEGER
  )
`).run();

const JWT_SECRET = process.env.JWT_SECRET || 'dev_jwt_secret_change_me';

// Socket.io for real-time operator updates
const io = new IOServer(server, {
  cors: { origin: '*', methods: ['GET','POST'] }
});

io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (!token) return next();
  try{
    const payload = jwt.verify(token, JWT_SECRET);
    socket.admin = payload;
  }catch(err){
    // ignore
  }
  next();
});

io.on('connection', (socket) => {
  socket.on('admin-join', (sessionId) => {
    if (!socket.admin) return;
    socket.join(sessionId);
  });
});

function saveMessage(session_id, sender, content, metadata = {}){
  const id = uuidv4();
  const created_at = Date.now();
  db.prepare('INSERT INTO messages (id, session_id, sender, content, metadata, created_at) VALUES (?,?,?,?,?,?)')
    .run(id, session_id, sender, content, JSON.stringify(metadata), created_at);
  const msg = { id, session_id, sender, content, metadata, created_at };
  try{ io.to(session_id).emit('message', msg); }catch(e){}
  return msg;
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

// Admin: create default admin
async function ensureDefaultAdmin(){
  const row = db.prepare('SELECT COUNT(*) as c FROM admins').get();
  if (row && row.c === 0){
    const username = process.env.ADMIN_USER || 'admin';
    const password = process.env.ADMIN_PASS || 'adminpass';
    const hash = await bcrypt.hash(password, 10);
    const id = uuidv4();
    const now = Date.now();
    db.prepare('INSERT INTO admins (id, username, password_hash, created_at) VALUES (?,?,?,?)')
      .run(id, username, hash, now);
    console.log(`Created default admin -> username: ${username} (change ADMIN_PASS before production)`);
  }
}
ensureDefaultAdmin().catch(err => console.error('admin init error', err));

// Admin login - returns JWT
app.post('/api/admin/login', express.json(), async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
  if (!admin) return res.status(401).json({ error: 'invalid credentials' });
  const match = await bcrypt.compare(password, admin.password_hash);
  if (!match) return res.status(401).json({ error: 'invalid credentials' });
  const token = jwt.sign({ sub: admin.id, username: admin.username }, JWT_SECRET, { expiresIn: '6h' });
  res.json({ token });
});

function authenticateAdmin(req, res, next){
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return res.status(401).json({ error: 'missing token' });
  const token = m[1];
  try{
    const payload = jwt.verify(token, JWT_SECRET);
    req.admin = payload;
    next();
  }catch(err){
    return res.status(401).json({ error: 'invalid token' });
  }
}

// Admin: list sessions
app.get('/api/admin/sessions', authenticateAdmin, (req, res) => {
  const rows = db.prepare('SELECT id, created_at, last_active, status FROM sessions ORDER BY last_active DESC').all();
  res.json({ sessions: rows });
});

// Admin: get messages for a session
app.get('/api/admin/session/:id/messages', authenticateAdmin, (req, res) => {
  const session_id = req.params.id;
  const rows = db.prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC').all(session_id);
  const messages = rows.map(r => ({ id: r.id, session_id: r.session_id, sender: r.sender, content: r.content, metadata: r.metadata ? JSON.parse(r.metadata) : {}, created_at: r.created_at }));
  res.json({ messages });
});

// Admin: takeover a session (add operator message and set status)
app.post('/api/admin/takeover', authenticateAdmin, express.json(), (req, res) => {
  const { session_id, note } = req.body || {};
  if (!session_id) return res.status(400).json({ error: 'session_id required' });
  const operatorName = req.admin && req.admin.username ? req.admin.username : 'operator';
  saveMessage(session_id, 'operator', `${operatorName} has joined the conversation. ${note || ''}`, {});
  db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('in_progress', session_id);
  res.json({ ok: true });
});

server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
