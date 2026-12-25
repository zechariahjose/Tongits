const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { randomBytes, randomUUID } = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");
const { applyAction, autoPlayTimeout, createGame, createSnapshot } = require("./online-game");

const root = __dirname;
const maxPlayers = 3;
const turnDurationMilliseconds = 30_000;
const publicFiles = new Set([
  "card-renderer.js",
  "index.html",
  "offline.css",
  "offline.html",
  "offline.js",
  "online.css",
  "online.html",
  "online.js",
  "script.js",
  "styles.css",
]);
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function normalizeRoomCode(value) {
  return String(value || "").toUpperCase().replace(/^TNG-?/, "").replace(/[^A-Z0-9]/g, "");
}

function makeRoomCode(rooms) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    const bytes = randomBytes(4);
    code = `TNG-${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("")}`;
  } while (rooms.has(code));
  return code;
}

function writeJson(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendError(socket, message) {
  writeJson(socket, { type: "error", message });
}

function serveStatic(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }

  let requestPath;
  try {
    requestPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }
  if (requestPath === "/") requestPath = "/index.html";
  if (requestPath.includes("/", 1) || !publicFiles.has(requestPath.slice(1))) {
    response.writeHead(404).end("Not found");
    return;
  }

  const filePath = path.resolve(root, `.${requestPath}`);
  const relativePath = path.relative(root, filePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    response.writeHead(403).end("Forbidden");
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "Content-Length": stats.size,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    });
    if (request.method === "HEAD") response.end();
    else fs.createReadStream(filePath).pipe(response);
  });
}

function createOnlineServer() {
  const rooms = new Map();
  const connections = new Map();
  const server = http.createServer(serveStatic);
  const webSocketServer = new WebSocketServer({ server, path: "/online", maxPayload: 8192 });

  function publishRoom(room) {
    if (room.game) {
      room.players.forEach((player) => {
        writeJson(player.socket, {
          type: "state",
          state: createSnapshot(room.game, room, player.id),
        });
      });
      return;
    }

    room.players.forEach((player) => {
      writeJson(player.socket, {
        type: "waiting",
        state: {
          status: "waiting",
          roomCode: room.code,
          playerId: player.id,
          players: room.players.map(({ id, name }) => ({ id, name })),
          neededPlayers: maxPlayers - room.players.length,
        },
      });
    });
  }

  function scheduleTurn(room) {
    clearTimeout(room.turnTimer);
    room.turnTimer = null;
    if (!room.game || room.game.gameOver) return;
    room.turnTimer = setTimeout(() => {
      try {
        autoPlayTimeout(room.game);
        publishRoom(room);
        scheduleTurn(room);
      } catch (error) {
        room.players.forEach((player) => sendError(player.socket, error.message));
      }
    }, turnDurationMilliseconds);
  }

  function startGame(room) {
    if (room.game || room.players.length !== maxPlayers) return;
    room.game = createGame(room.players, room.dealerIndex, room.roundNumber);
    publishRoom(room);
    scheduleTurn(room);
  }

  function addPlayer(room, socket, name) {
    if (connections.has(socket)) throw new Error("This connection already joined a room.");
    if (room.players.length >= maxPlayers) throw new Error("That room is full.");
    const player = { id: randomUUID(), name, socket };
    room.players.push(player);
    connections.set(socket, { room, player });
    if (room.players.length === maxPlayers) startGame(room);
    else publishRoom(room);
  }

  function createRoom(socket, name, quickMatch = false) {
    const room = {
      code: makeRoomCode(rooms),
      players: [],
      quickMatch,
      game: null,
      dealerIndex: 0,
      roundNumber: 1,
      readyPlayers: new Set(),
      turnTimer: null,
    };
    rooms.set(room.code, room);
    addPlayer(room, socket, name);
  }

  function joinRoom(socket, code, name) {
    const room = rooms.get(`TNG-${normalizeRoomCode(code)}`);
    if (!room) throw new Error("Room not found. Check the code and try again.");
    if (room.game) throw new Error("That game has already started.");
    addPlayer(room, socket, name);
  }

  function queueForQuickMatch(socket, name) {
    const room = Array.from(rooms.values()).find(
      (candidate) => candidate.quickMatch && !candidate.game && candidate.players.length < maxPlayers,
    );
    if (room) addPlayer(room, socket, name);
    else createRoom(socket, name, true);
  }

  function leaveRoom(socket) {
    const membership = connections.get(socket);
    if (!membership) return;
    connections.delete(socket);
    const { room, player } = membership;
    clearTimeout(room.turnTimer);
    room.players = room.players.filter((member) => member.id !== player.id);
    room.readyPlayers.delete(player.id);

    if (room.game && !room.game.gameOver) {
      room.game.gameOver = true;
      room.game.pendingDraw = null;
      room.game.result = {
        reason: "abandoned",
        winnerId: null,
        winnerName: null,
        message: `${player.name} disconnected. The game has ended.`,
      };
      room.game.message = room.game.result.message;
    }

    if (room.players.length === 0) {
      rooms.delete(room.code);
    } else {
      publishRoom(room);
    }
  }

  webSocketServer.on("connection", (socket) => {
    socket.on("message", (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        sendError(socket, "Invalid message.");
        return;
      }

      try {
        if (message.type === "ping") {
          writeJson(socket, { type: "pong" });
          return;
        }
        if (message.type === "create-room" || message.type === "quick-match" || message.type === "join-room") {
          const name = typeof message.name === "string" ? message.name.trim().slice(0, 20) : "";
          if (!name) throw new Error("Enter a player name to continue.");
          if (message.type === "create-room") createRoom(socket, name);
          else if (message.type === "quick-match") queueForQuickMatch(socket, name);
          else joinRoom(socket, message.code, name);
          return;
        }

        const membership = connections.get(socket);
        if (message.type === "leave-room") {
          leaveRoom(socket);
          return;
        }
        if (message.type === "next-round") {
          const room = membership?.room;
          if (!room?.game?.gameOver) throw new Error("The round is not over yet.");
          if (room.players.length !== maxPlayers || room.game.result?.reason === "abandoned") {
            throw new Error("All three players must remain in the room to deal another round.");
          }
          room.readyPlayers.add(membership.player.id);
          if (room.readyPlayers.size === maxPlayers) {
            room.dealerIndex = (room.dealerIndex + maxPlayers - 1) % maxPlayers;
            room.roundNumber += 1;
            room.readyPlayers.clear();
            room.game = createGame(room.players, room.dealerIndex, room.roundNumber);
          }
          publishRoom(room);
          scheduleTurn(room);
          return;
        }
        if (message.type !== "action" || !membership?.room.game) {
          throw new Error("Join a room before sending game actions.");
        }
        applyAction(membership.room.game, membership.player.id, message.action);
        publishRoom(membership.room);
        scheduleTurn(membership.room);
      } catch (error) {
        sendError(socket, error.message);
      }
    });

    socket.on("close", () => leaveRoom(socket));
    socket.on("error", () => leaveRoom(socket));
  });

  return { server, webSocketServer, rooms };
}

if (require.main === module) {
  const { server } = createOnlineServer();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "0.0.0.0";
  server.listen(port, host, () => {
    console.log(`Tongits server listening on http://${host}:${port}`);
  });
}

module.exports = { createOnlineServer, normalizeRoomCode };
