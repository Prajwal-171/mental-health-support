(function(){
  const loginForm = document.getElementById('login-form');
  const loginArea = document.getElementById('login-area');
  const dashboard = document.getElementById('dashboard');
  const sessionsEl = document.getElementById('sessions');
  const sessionMessages = document.getElementById('session-messages');
  const takeoverBtn = document.getElementById('takeover-btn');
  const opNote = document.getElementById('op-note');

  function setToken(t){ localStorage.setItem('mcs_admin_token', t); }
  function getToken(){ return localStorage.getItem('mcs_admin_token'); }

  async function fetchSessions(){
    const res = await fetch('/api/admin/sessions', { headers: { 'Authorization': 'Bearer ' + getToken() } });
    if (res.status === 401) return showLogin();
    const data = await res.json();
    sessionsEl.innerHTML = '';
    data.sessions.forEach(s=>{
      const d = document.createElement('div'); d.className = 'session-item';
      d.innerHTML = `<div><strong>${s.id}</strong><div class="small-muted">last active: ${new Date(s.last_active).toLocaleString()}</div></div><div><button data-id="${s.id}">View</button></div>`;
      sessionsEl.appendChild(d);
      d.querySelector('button').addEventListener('click', ()=>loadSession(s.id));
    });
  }

  async function loadSession(id){
    const res = await fetch('/api/admin/session/'+encodeURIComponent(id)+'/messages', { headers: { 'Authorization': 'Bearer ' + getToken() } });
    if (res.status === 401) return showLogin();
    const data = await res.json();
    sessionMessages.innerHTML = '';
    data.messages.forEach(m=>{
      const p = document.createElement('div');
      p.innerHTML = `<div style="margin-bottom:10px"><strong>${m.sender}</strong> <span class="small-muted">${new Date(m.created_at).toLocaleString()}</span><div>${m.content}</div></div>`;
      sessionMessages.appendChild(p);
    });
    takeoverBtn.onclick = async ()=>{
      const note = opNote.value || '';
      await fetch('/api/admin/takeover', { method:'POST', headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer ' + getToken() }, body: JSON.stringify({ session_id: id, note }) });
      opNote.value = '';
      loadSession(id);
    };

    // join session room via socket
    try{
      const token = getToken();
      if (window.mcs_socket && token){
        window.mcs_socket.emit('admin-join', id);
      }
    }catch(e){ console.error(e); }
  }

  function showDashboard(){ loginArea.style.display='none'; dashboard.style.display='block'; fetchSessions(); }
  function showLogin(){ loginArea.style.display='block'; dashboard.style.display='none'; }

  loginForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const u = document.getElementById('admin-user').value.trim();
    const p = document.getElementById('admin-pass').value.trim();
    const res = await fetch('/api/admin/login', { method:'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ username: u, password: p }) });
    if (res.status !== 200){ alert('Login failed'); return; }
    const data = await res.json();
    setToken(data.token);
    showDashboard();
  });

  // Auto-login if token exists
  if (getToken()){ showDashboard(); }
  // connect socket with auth token
  try{
    const token = getToken();
    window.mcs_socket = io({ auth: { token } });
    window.mcs_socket.on('message', (msg) => {
      // refresh messages area if currently viewing that session
      const cur = document.querySelector('.session-item button[data-id].active');
      // simple approach: reload sessions and messages
      fetchSessions();
    });
  }catch(e){ console.warn('socket connect failed', e); }
})();
