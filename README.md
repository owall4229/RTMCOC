# RTMCOC
Real-time contact notifications with web push and reply actions.

## What this demo does
- Lets users choose a contact and send a message.
- Sends real-time updates with `socket.io`.
- Sends web push notifications to the recipient when a message is received.
- Includes a notification `Reply` action that opens the app for reply.

## Run locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open `http://localhost:3000` in a browser that supports service workers and push notifications.

## Notes
- Push notifications require `https://` or `http://localhost`.
- Notification reply actions are supported when the browser shows action buttons on the notification.
- This project is now a PWA: it includes a web app manifest, install prompt support, and offline asset caching.
- The site forces notification permission when loaded and shows a blocked overlay until notifications are enabled.
- All messages are broadcast globally: every user sees the same shared feed and recipients receive notifications.
- This demo uses an in-memory user list and subscription storage.
