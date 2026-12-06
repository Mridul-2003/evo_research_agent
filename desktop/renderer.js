const $ = id => document.getElementById(id);
const conversation = $('conversation');
const query = $('query');
const sessionKey = 'evo-research-session';
const models = {
  openai: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1'],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash']
};
const toolActivity = { search_arxiv: 'Searching ArXiv papers…', search_web: 'Searching the web with SearXNG…', extract_url: 'Reading a source page…', open_url: 'Opening the requested page…', open_application: 'Opening the requested app…' };
let sessionId = localStorage.getItem(sessionKey) || crypto.randomUUID();
let busy = false;
let exchanges = 0;

function setMode(mode, message) {
  $('orb').className = `orb ${mode}`;
  $('wave').classList.toggle('active', mode === 'thinking');
  $('subheadline').textContent = message;
}
function showToast(message) {
  const toast = $('toast'); toast.textContent = message; toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}
function updateMemory() {
  $('memoryCount').textContent = `${exchanges} / 10`;
  $('memoryFill').style.width = `${exchanges * 10}%`;
}
function addMessage(role, text) {
  const row = document.createElement('div'); row.className = `message ${role}`;
  const avatar = document.createElement('div'); avatar.className = 'avatar'; avatar.textContent = role === 'user' ? 'YOU' : 'EVO';
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  if (role === 'assistant' && window.marked && window.DOMPurify) {
    bubble.innerHTML = DOMPurify.sanitize(marked.parse(text || '', { breaks: true, gfm: true }));
  } else bubble.textContent = text;
  row.append(avatar, bubble); conversation.append(row); conversation.scrollTop = conversation.scrollHeight; return row;
}
function showTyping() {
  const row = addMessage('assistant', ''); row.querySelector('.bubble').innerHTML = '<span class="typing"><b></b><b></b><b></b></span>'; return row;
}
function settings() {
  const provider = $('provider').value;
  return { provider, model: $('model').value, api_key: $('apiKey').value.trim() };
}
function prepareRequest(value) {
  $('suggestions').hidden = true; $('welcome')?.remove(); addMessage('user', value);
  query.value = ''; query.style.height = 'auto'; $('send').disabled = true;
  setMode('thinking', 'Researching sources and preparing an answer…'); return showTyping();
}
function streamAnswer(value, bubble) {
  const config = settings();
  return new Promise((resolve, reject) => {
    window.researchAgent.stream({ query: value, session_id: sessionId, ...config }, event => {
      if (event.type === 'session') sessionId = event.session_id;
      if (event.type === 'token') {
        const source = bubble.dataset.raw || ''; bubble.dataset.raw = source + event.text;
        const raw = bubble.dataset.raw;
        bubble.innerHTML = window.marked && window.DOMPurify
          ? DOMPurify.sanitize(marked.parse(raw, { breaks: true, gfm: true }))
          : raw.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
        conversation.scrollTop = conversation.scrollHeight;
      }
      if (event.type === 'stage') setMode('thinking', event.message);
      if (event.type === 'tool') {
        if (event.status === 'started') showToast(toolActivity[event.name] || 'Working on your request…');
      }
      if (event.type === 'done') resolve(event);
      if (event.type === 'error') reject(new Error(event.message));
    });
  });
}
function saveSession(done) { localStorage.setItem(sessionKey, sessionId); exchanges = done.memory_turns; updateMemory(); }
async function sendMessage(text = query.value) {
  const value = text.trim(); if (!value || busy) return;
  const config = settings();
  if (!config.api_key) { showToast(`Enter your ${config.provider === 'gemini' ? 'Gemini' : 'OpenAI'} API key in the sidebar.`); $('apiKey').focus(); return; }
  busy = true; const row = prepareRequest(value);
  try { const done = await streamAnswer(value, row.querySelector('.bubble')); saveSession(done); setMode('', 'Ask a follow-up or start a new topic.'); }
  catch (error) { row.querySelector('.bubble').textContent += `\n\nI couldn't complete that request. ${error.message}`; setMode('', 'EVO is ready when you are.'); showToast(error.message); }
  finally { busy = false; $('send').disabled = false; query.focus(); }
}
async function resetSession() {
  try { await window.researchAgent.reset({ session_id: sessionId }); } catch {}
  sessionId = crypto.randomUUID(); localStorage.setItem(sessionKey, sessionId); conversation.replaceChildren();
  const welcome = document.createElement('div'); welcome.className = 'welcome'; welcome.innerHTML = '<strong>Research, with a little more intelligence.</strong><br>Ask EVO to search papers, the web, and useful sources.'; conversation.append(welcome);
  exchanges = 0; updateMemory(); $('suggestions').hidden = false; showToast('Session memory cleared');
}
function updateModels() {
  const provider = $('provider').value; $('model').replaceChildren(...models[provider].map(name => new Option(name, name)));
}
async function checkConnection() {
  try { await window.researchAgent.health(); $('statusText').textContent = 'Agent online'; }
  catch { $('statusText').textContent = 'Agent offline'; $('statusText').style.color = '#ff9b9b'; }
}
$('provider').addEventListener('change', updateModels);
$('chatForm').addEventListener('submit', event => { event.preventDefault(); sendMessage(); });
query.addEventListener('input', () => { query.style.height = 'auto'; query.style.height = `${Math.min(query.scrollHeight, 120)}px`; });
query.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); } });
$('newChat').addEventListener('click', resetSession);
document.querySelectorAll('.suggestions button').forEach(button => button.addEventListener('click', () => sendMessage(button.textContent)));
updateModels(); checkConnection(); updateMemory(); query.focus();
