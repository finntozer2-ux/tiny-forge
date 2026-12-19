[README.md](https://github.com/user-attachments/files/36596518/README.md)
# Tiny Forge relay server

The game's online mode now connects both players to this small WebSocket server instead of to each other.
The server only forwards messages, so the game logic still runs in the browsers. It works through any
firewall or NAT, and a room survives a dropped connection for 90 seconds.

## 1. Try it on your own computer
```
npm install
npm start            # listens on port 8787
```
Then open the game in two browser tabs with `?server=ws://localhost:8787` added to the page address
(for example `file:///.../Tiny_Forge.html?server=ws://localhost:8787`). The address is remembered in
that browser, so you only need to add it once.

## 2. Put it online (needed to play with a friend)
Any host that runs Node 18+ works. You get a `wss://` address from the host.

**Render (free tier):** create a new Web Service from a repo containing `server.js` and `package.json`.
Build command `npm install`, start command `npm start`. Your address will look like
`wss://your-app.onrender.com`. (The free tier sleeps when idle, so the first connection can take ~30 s.)

**Fly.io / Railway / any VPS:** deploy the folder, run `npm start`, and use the `wss://` address it gives you.
Open the address in a browser: you should see "Tiny Forge relay is running".

## 3. Point the game at it
Either edit this line near the top of the game file:
```
const MP_SERVER = 'wss://YOUR-RELAY.example.com';
```
or have each player open the game once with `?server=wss://your-app.onrender.com` on the end of the address.

If the game page is served over https, the server address must start with `wss://`.

## Options (environment variables)
- `PORT`: port to listen on (hosts usually set this for you).
- `ALLOWED_ORIGINS`: comma-separated page origins allowed to connect, for example `https://me.github.io`.
  Leave empty to allow any page, including a game opened from a local file.

## How a session works
1. The host clicks Play Online, then Host Room. The server returns a room code like `TF-K7M2QX`.
2. The friend clicks Play Online, types the code and clicks Join.
3. Messages between the two are relayed; a dropped player reconnects automatically and picks up where they were.
