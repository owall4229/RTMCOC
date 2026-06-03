const userSelect = document.getElementById('currentUser');
const contactList = document.getElementById('contactList');
const chatTitle = document.getElementById('chatTitle');
const messagesEl = document.getElementById('messages');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const pushStatus = document.getElementById('pushStatus');
const installBtn = document.getElementById('installBtn');
const notifyOverlay = document.getElementById('notifyOverlay');
const enableNotificationsButton = document.getElementById('enableNotifications');

let currentUser = null;
let currentContact = null;
let socket = null;
let vapidPublicKey = null;
let deferredPrompt = null;
const displayedMessageIds = new Set();

async function fetchUsers() {
  const resp = await fetch('/api/users');
  return resp.json();
}

async function fetchContacts(user) {
  const resp = await fetch(`/api/contacts?user=${encodeURIComponent(user)}`);
  return resp.json();
}

function updateChatTitle() {
  chatTitle.textContent = currentContact ? `Chat ${currentUser} → ${currentContact}` : 'Global feed - all messages';
}

function updatePushStatus(status) {
  pushStatus.textContent = status;
}

function showNotificationOverlay(message) {
  if (notifyOverlay) {
    notifyOverlay.classList.remove('hidden');
    notifyOverlay.querySelector('p').textContent = message;
  }
}

function hideNotificationOverlay() {
  if (notifyOverlay) {
    notifyOverlay.classList.add('hidden');
  }
}

function formatMessageText(message) {
  if (message.originalFrom) {
    return `${message.from} replied to ${message.originalFrom}: ${message.text}`;
  }
  return `${message.from} → ${message.to}: ${message.text}`;
}

function addMessage(message, type = 'other') {
  if (!message || !message.id || displayedMessageIds.has(message.id)) {
    return;
  }
  displayedMessageIds.add(message.id);
  const msg = document.createElement('div');
  msg.className = `message ${type}`;
  msg.textContent = formatMessageText(message);
  messagesEl.appendChild(msg);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addGlobalMessage(message) {
  addMessage(message, message.from === currentUser ? 'mine' : 'other');
}

function addGlobalReply(message) {
  addMessage(message, message.from === currentUser ? 'mine' : 'other');
}

async function subscribeToPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    updatePushStatus('Push not supported by this browser');
    return;
  }
  const registration = await navigator.serviceWorker.register('/sw.js');
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
    });
  }
  await fetch('/api/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: currentUser, subscription })
  });
  updatePushStatus(`Push subscribed for ${currentUser}`);
}

async function initSocket() {
  if (socket) {
    socket.disconnect();
  }
  socket = io({ query: { user: currentUser } });
  socket.on('message', addGlobalMessage);
  socket.on('reply', addGlobalReply);
}

function populateContacts(contacts) {
  contactList.innerHTML = '';
  contacts.forEach((contact) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = contact;
    btn.addEventListener('click', () => {
      currentContact = contact;
      updateChatTitle();
      contactList.querySelectorAll('button').forEach((button) => button.classList.remove('active'));
      btn.classList.add('active');
    });
    contactList.appendChild(btn);
  });
}

async function loadUsers() {
  const users = await fetchUsers();
  userSelect.innerHTML = users.map((user) => `<option value="${user}">${user}</option>`).join('');
  currentUser = users[0];
  await refreshContacts();
  await initSocket();
  await loadHistory();
  await ensureNotificationsEnabled();
}

async function refreshContacts() {
  const contacts = await fetchContacts(currentUser);
  populateContacts(contacts);
  currentContact = null;
  updateChatTitle();
}

async function loadHistory() {
  const resp = await fetch('/api/messages');
  const history = await resp.json();
  history.forEach((message) => addMessage(message, message.from === currentUser ? 'mine' : 'other'));
}

async function requestNotificationPermission() {
  if (!('Notification' in window)) {
    updatePushStatus('Notifications unsupported');
    showNotificationOverlay('This browser does not support push notifications.');
    return false;
  }
  if (Notification.permission === 'granted') {
    hideNotificationOverlay();
    return true;
  }
  if (Notification.permission === 'denied') {
    updatePushStatus('Notifications denied');
    showNotificationOverlay('Notifications are blocked. Enable them in browser settings to continue.');
    return false;
  }
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    hideNotificationOverlay();
    return true;
  }
  updatePushStatus('Notifications denied');
  showNotificationOverlay('Please allow notifications to continue using RTMCOC.');
  return false;
}

async function ensureNotificationsEnabled() {
  const allowed = await requestNotificationPermission();
  if (allowed) {
    await subscribeToPush();
  }
}

sendBtn.addEventListener('click', async () => {
  const text = messageInput.value.trim();
  if (!currentContact || !text) return;
  const body = { from: currentUser, to: currentContact, text };
  await fetch('/api/message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  messageInput.value = '';
});

installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    installBtn.style.display = 'none';
  }
  deferredPrompt = null;
});

enableNotificationsButton.addEventListener('click', async () => {
  const allowed = await requestNotificationPermission();
  if (allowed) {
    await subscribeToPush();
    hideNotificationOverlay();
  }
});

userSelect.addEventListener('change', async () => {
  currentUser = userSelect.value;
  displayedMessageIds.clear();
  messagesEl.innerHTML = '';
  await refreshContacts();
  await initSocket();
  await loadHistory();
  await ensureNotificationsEnabled();
});

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return new Uint8Array([...rawData].map((char) => char.charCodeAt(0)));
}

async function init() {
  const vapidResp = await fetch('/api/vapidPublicKey');
  vapidPublicKey = (await vapidResp.json()).publicKey;
  await initServiceWorker();
  await loadUsers();
}

async function initServiceWorker() {
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.register('/sw.js');
    if ('serviceWorker' in navigator) {
      window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        installBtn.style.display = 'inline-flex';
      });
    }
    return registration;
  }
}

window.addEventListener('load', init);
