# GRID WAR — Multiplayer Labyrinth

## Setup

1. Install Node.js (https://nodejs.org) if you haven't already

2. Open a terminal in this folder and run:
   ```
   npm install
   npm start
   ```

3. The server starts on port 3000. You'll see:
   ```
   GRID WAR server running
   Host:       http://localhost:3000
   Controller: http://<your-local-ip>:3000/controller
   ```

4. Find your local IP:
   - Windows: run `ipconfig` → look for IPv4 Address (e.g. 192.168.1.42)
   - Mac/Linux: run `ifconfig` or `ip addr`

## How to play

### On the PC / TV (Host):
- Open `http://localhost:3000`
- Click **CREATE GAME** — a 4-digit room code appears
- Share the code + your local IP with both players

### On each Phone (Players):
- Connect to the **same WiFi network** as the host
- Open browser → go to `http://<host-ip>:3000/controller`
- Enter the room code
- Press **READY UP** when both players are in
- Game starts automatically when both are ready

## Controls (Phone)
- **D-pad** — move your player (up/down/left/right)
- **A button** — use held item (Speed or Shield)
- **X button** — reserved for future use

## Game Rules
- 2 rounds, both hardest difficulty (GHOST)
- Navigate the maze with fog of war
- Reach the ◈ CORE to win the round
- Collect power-ups: ⚡ Speed, 🛡 Shield, ❤ Relic
- Avoid 💀 Hazard traps — they cost 1 HP and freeze you
- Player with most rounds won is the champion

## Files
```
gridwar/
├── server.js              ← Node.js server
├── package.json
├── public/
│   ├── index.html         ← Game screen (open on PC/TV)
│   ├── controller.html    ← Controller (open on phones)
│   ├── background_grid_music.wav
│   ├── countdown.wav
│   └── victory.wav
└── README.md
```
