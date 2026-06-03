const express = require('express');
const http = require('http');
const path = require('path');
const webpush = require('web-push');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const users = ['alice', 'bob', 'carol'];
const subscriptions = {};
const sockets = {};
const messages = [];

// Use a static VAPID key pair for demo. Generate once and reuse.
const vapidKeys = webpush.generateVAPIDKeys();
webpush.setVapidDetails(
  'mailto:admin@example.com',
  vapidKeys.publicKey,
  vapidKeys.privateKey
);

app.get('/api/vapidPublicKey', (req, res) => {
  res.json({ publicKey: vapidKeys.publicKey });
});

app.get('/api/users', (req, res) => res.json(users));

app.get('/api/messages', (req, res) => {
  res.json(messages);
});

app.get('/api/contacts', (req, res) => {
  const user = req.query.user;
  if (!user || !users.includes(user)) {
    return res.status(400).json({ error: 'Invalid user' });
  }
  res.json(users.filter((u) => u !== user));
});

app.post('/api/subscribe', (req, res) => {
  const { user, subscription } = req.body;
  if (!user || !users.includes(user) || !subscription) {
    return res.status(400).json({ error: 'Invalid subscription payload' });
  }
  subscriptions[user] = subscription;
  return res.json({ success: true });
});

async function sendPushNotification(user, payload) {
  const subscription = subscriptions[user];
  if (!subscription) return;
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload));
  } catch (err) {
    console.error('Push error for', user, err.message || err);
  }
}

app.post('/api/message', async (req, res) => {
  const { from, to, text } = req.body;
  if (!from || !to || !text || !users.includes(from) || !users.includes(to)) {
    return res.status(400).json({ error: 'Invalid message payload' });
  }
  const message = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, from, to, text, createdAt: Date.now() };
  messages.push(message);
  io.emit('message', message);

  await sendPushNotification(to, {
    type: 'message',
    from,
    to,
    text,
    title: `New message from ${from}`
  });
  await sendPushNotification(from, {
    type: 'message',
    from,
    to,
    text,
    title: `You sent a message to ${to}`
  });

  return res.json({ success: true, message });
});

app.post('/api/reply', async (req, res) => {
  const { from, to, text, originalFrom } = req.body;
  if (!from || !to || !text || !originalFrom || !users.includes(from) || !users.includes(to)) {
    return res.status(400).json({ error: 'Invalid reply payload' });
  }
  const message = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, from, to, text, originalFrom, createdAt: Date.now() };
  messages.push(message);
  io.emit('reply', message);

  await sendPushNotification(to, {
    type: 'reply',
    from,
    to,
    text,
    originalFrom,
    title: `Reply from ${from}`
  });
  await sendPushNotification(from, {
    type: 'reply',
    from,
    to,
    text,
    originalFrom,
    title: `You replied to ${originalFrom}`
  });

  return res.json({ success: true, message });
});

io.on('connection', (socket) => {
  const user = socket.handshake.query.user;
  if (!user || !users.includes(user)) {
    socket.disconnect(true);
    return;
  }
  sockets[user] = socket.id;
  console.log(user, 'connected', socket.id);

  socket.on('disconnect', () => {
    if (sockets[user] === socket.id) {
      delete sockets[user];
    }
    console.log(user, 'disconnected');
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  console.log('Users available:', users.join(', '));
});
