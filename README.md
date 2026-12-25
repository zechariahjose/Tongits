# Tongits – Filipino Card Game

A web-based version of Tongits, a traditional Filipino three-player card game. Play offline against AI, enjoy private matches with friends, or compete with players online.


Features:

Offline Mode – Play anytime against AI without an internet connection.
Play with Friends – Create private rooms and invite friends using a room code.
Online Multiplayer – Play and compete with other players in real time.
Classic Tongits Mechanics – Melds, Sapaw, Draw, Fight, Tongits, and Sunog.
Responsive Design – Enjoy the game on desktop and mobile devices.
Offline Table – Animated card deals, draws, melds, and discards for all players; rotates the 13-card dealer each round and includes a discard countdown with highest-point auto-discard when time expires.
Playing Cards – Detailed faces with mirrored indices, custom suit pips, framed court cards, and patterned backs.

## Run online

Online play needs a Node.js 20+ server; opening the HTML files directly does not enable multiplayer.

```powershell
npm install
npm start
```

Open `http://localhost:3000`. Host a private room and share its code or invite link, or use Quick 3P Match. A game starts when three players join. Each player's hand is sent only to that player until the round ends. At the end of a round, all three players can choose Deal Next Round; the next game starts after everyone is ready, with the 13-card dealer rotating to the next player. Players have 30 seconds to act; an expired turn draws from stock if needed and discards the highest-point card. A Draw call waits for both opponents to accept or challenge with a Fight; unanswered responses automatically accept after 30 seconds.

The server listens on `0.0.0.0:3000` by default; set `PORT` or `HOST` to change that. To play over the internet, deploy the server on a reachable host and configure HTTPS with a reverse proxy that forwards WebSocket upgrades on `/online` (WSS). Rooms and games are held in memory, so restarting the server ends active rooms; run a single server instance unless shared room storage is added.

## Deploy to Render

The repository includes a [`render.yaml`](./render.yaml) Blueprint for a single-instance Node.js Web Service. To deploy it:

1. Push the project, including `render.yaml`, to a Git repository.
2. In the Render Dashboard, choose **New → Blueprint**, connect that repository, and apply the `tongits-online` service.
3. Wait for the first deploy, then open the service's `onrender.com` URL. The site uses HTTPS and WSS automatically.

The Blueprint selects Render's Free plan; it does not create a paid service. Free services can spin down after 15 minutes without inbound traffic and can restart at any time. The client sends a WebSocket heartbeat while connected, but a restart still clears active rooms. Keep one instance: multiplayer room state is process-local and isn't shared between instances. Upgrade to a paid plan only if you need a more consistently available service.

