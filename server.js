const WebSocket = require('ws');
const http = require('http');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Keer op Keer Relay Server running!');
});

const wss = new WebSocket.Server({ server });

// lobbies: { code: { host: ws, guest: ws|null } }
const lobbies = {};

function broadcast(lobby, data, excludeWs = null) {
  const msg = JSON.stringify(data);
  [lobby.host, lobby.guest].forEach(ws => {
    if (ws && ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  });
}

function send(ws, data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

wss.on('connection', (ws) => {
  ws.lobbyCode = null;
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    const { type, code, data } = msg;

    if (type === 'create') {
      // First person creates lobby = host
      const lobbyCode = code || Math.random().toString(36).substr(2, 6).toUpperCase();
      if (lobbies[lobbyCode]) {
        send(ws, { type: 'error', message: 'Code already in use' });
        return;
      }
      lobbies[lobbyCode] = { host: ws, guest: null };
      ws.lobbyCode = lobbyCode;
      ws.role = 'host';
      send(ws, { type: 'created', code: lobbyCode, role: 'host' });
      console.log(`Lobby created: ${lobbyCode}`);
    }

    else if (type === 'join') {
      const lobby = lobbies[code];
      if (!lobby) {
        send(ws, { type: 'error', message: 'Lobby not found' });
        return;
      }
      if (lobby.guest) {
        send(ws, { type: 'error', message: 'Lobby full' });
        return;
      }
      lobby.guest = ws;
      ws.lobbyCode = code;
      ws.role = 'guest';
      send(ws, { type: 'joined', code, role: 'guest' });
      // Tell host guest joined
      send(lobby.host, { type: 'guest_joined', data: data || {} });
      console.log(`Guest joined: ${code}`);
    }

    else {
      // Relay all other messages to the other player
      const lobby = lobbies[ws.lobbyCode];
      if (!lobby) return;
      broadcast(lobby, { type, data, from: ws.role }, ws);
    }
  });

  ws.on('close', () => {
    const code = ws.lobbyCode;
    if (!code || !lobbies[code]) return;
    const lobby = lobbies[code];
    broadcast(lobby, { type: 'player_disconnected', from: ws.role }, ws);
    if (ws.role === 'host') {
      delete lobbies[code];
      console.log(`Lobby closed: ${code}`);
    } else {
      lobby.guest = null;
    }
  });
});

server.listen(PORT, () => {
  console.log(`Keer op Keer relay server on port ${PORT}`);
});
