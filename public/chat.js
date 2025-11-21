(() => {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const body = document.getElementById('chat-body');
  const TOPICS = document.getElementById('chat-topics');

  function addMessage(text, who='bot'){
    const msg = document.createElement('div');
    msg.className = 'message ' + (who==='user' ? 'user' : 'bot');
    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = who==='user' ? 'You' : 'MC';
    const bubble = document.createElement('div');
    bubble.className = 'bubble ' + (who==='user' ? 'user' : 'bot');
    bubble.textContent = text;
    msg.appendChild(avatar);
    msg.appendChild(bubble);
    body.appendChild(msg);
    body.scrollTop = body.scrollHeight;
  }

  async function ensureSession(){
    let sid = localStorage.getItem('mcs_session');
    if (!sid){
      const res = await fetch('/api/session', { method: 'POST' });
      const data = await res.json();
      sid = data.session_id;
      localStorage.setItem('mcs_session', sid);
    }
    return sid;
  }

  async function loadHistory(){
    try{
      const sid = await ensureSession();
      const res = await fetch('/api/messages?session=' + encodeURIComponent(sid));
      const data = await res.json();
      if (data.messages && data.messages.length){
        data.messages.forEach(m => addMessage(m.content, m.sender === 'user' ? 'user' : 'bot'));
      }
    }catch(err){
      console.error('Failed to load history', err);
    }
  }

  form.addEventListener('submit', async (e) =>{
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    addMessage(text, 'user');
    input.value = '';

    try{
      const sid = await ensureSession();
      const res = await fetch('/api/chat', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:text, session_id: sid})});
      const data = await res.json();
      addMessage(data.reply || 'Sorry, something went wrong.');
      if (data.crisis){
        setTimeout(()=>{
          alert('It looks like you may be in crisis. If you are in immediate danger, call your local emergency number or the crisis hotline (US: 988).');
        },400);
      }
    }catch(err){
      addMessage('Network error. Please try again later.');
      console.error(err);
    }
  });

  // topic buttons (prefill)
  TOPICS.addEventListener('click', (e)=>{
    if (e.target.classList.contains('topic')){
      document.querySelectorAll('.topic').forEach(t=>t.classList.remove('active'));
      e.target.classList.add('active');
      const v = e.target.textContent.trim();
      input.value = v === 'General' ? '' : v;
      input.focus();
    }
  });

  // initialize
  loadHistory();

})();
