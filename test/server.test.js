const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { createOnlineServer } = require("../server");

function nextMessage(socket, predicate, timeoutMilliseconds = 3000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("message", onMessage);
      reject(new Error("Timed out waiting for a server message."));
    }, timeoutMilliseconds);
    function onMessage(data) {
      const message = JSON.parse(data.toString());
      if (!predicate(message)) return;
      clearTimeout(timeout);
      socket.off("message", onMessage);
      resolve(message);
    }
    socket.on("message", onMessage);
  });
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return socket;
}

async function setup(t) {
  const app = createOnlineServer();
  const sockets = [];
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const address = app.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const wsUrl = `ws://127.0.0.1:${address.port}/online`;

  t.after(async () => {
    for (const room of app.rooms.values()) clearTimeout(room.turnTimer);
    for (const socket of sockets) socket.terminate();
    await new Promise((resolve) => app.server.close(resolve));
  });

  return {
    app,
    baseUrl,
    wsUrl,
    async addSocket() {
      const socket = await connect(wsUrl);
      sockets.push(socket);
      return socket;
    },
  };
}

test("serves only client assets and protects server/dependency files", async (t) => {
  const { baseUrl } = await setup(t);
  const home = await fetch(`${baseUrl}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-type"), /text\/html/);
  assert.equal((await fetch(`${baseUrl}/online.html`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/server.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/online-game.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/package.json`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/node_modules/ws/index.js`)).status, 404);
});

test("hosts a private room, starts with three players, and enforces private turns", async (t) => {
  const { addSocket } = await setup(t);
  const host = await addSocket();
  const joiner = await addSocket();
  const lastPlayer = await addSocket();

  const pong = nextMessage(host, (message) => message.type === "pong");
  host.send(JSON.stringify({ type: "ping" }));
  assert.equal((await pong).type, "pong");

  const hostWaiting = nextMessage(host, (message) => message.type === "waiting");
  host.send(JSON.stringify({ type: "create-room", name: "Host" }));
  const hosted = await hostWaiting;
  const roomCode = hosted.state.roomCode;

  const joinMessages = [
    nextMessage(host, (message) => message.type === "waiting"),
    nextMessage(joiner, (message) => message.type === "waiting"),
  ];
  joiner.send(JSON.stringify({ type: "join-room", name: "Friend", code: roomCode }));
  await Promise.all(joinMessages);

  const gameMessages = [host, joiner, lastPlayer].map((socket) =>
    nextMessage(socket, (message) => message.type === "state"),
  );
  lastPlayer.send(JSON.stringify({ type: "join-room", name: "Guest", code: roomCode }));
  const states = await Promise.all(gameMessages);
  assert.deepEqual(states.map((message) => message.state.players.length), [3, 3, 3]);
  assert.deepEqual(states.map((message) => message.state.players
    .find((player) => player.id === message.state.playerId).hand.length), [13, 12, 12]);
  for (const message of states) {
    const opponents = message.state.players.filter((player) => player.id !== message.state.playerId);
    assert.ok(opponents.every((player) => !Object.hasOwn(player, "hand")));
  }

  const currentPlayer = states[0].state.players[0];
  const outOfTurnError = nextMessage(joiner, (message) => message.type === "error");
  joiner.send(JSON.stringify({ type: "action", action: { type: "discard", cardId: "not-a-card" } }));
  assert.match((await outOfTurnError).message, /not your turn/i);

  const nextState = nextMessage(host, (message) => message.type === "state");
  host.send(JSON.stringify({
    type: "action",
    action: { type: "discard", cardId: currentPlayer.hand[0].id },
  }));
  const afterDiscard = await nextState;
  assert.equal(afterDiscard.state.currentPlayerId, states[0].state.players[2].id);
});

test("starts the next online round only when all players are ready and rotates the dealer", async (t) => {
  const { app, addSocket } = await setup(t);
  const clients = await Promise.all([addSocket(), addSocket(), addSocket()]);

  const hostWaiting = nextMessage(clients[0], (message) => message.type === "waiting");
  clients[0].send(JSON.stringify({ type: "create-room", name: "Host" }));
  const roomCode = (await hostWaiting).state.roomCode;

  const firstJoinMessages = [
    nextMessage(clients[0], (message) => message.type === "waiting"),
    nextMessage(clients[1], (message) => message.type === "waiting"),
  ];
  clients[1].send(JSON.stringify({ type: "join-room", name: "Friend", code: roomCode }));
  await Promise.all(firstJoinMessages);

  const openingStates = clients.map((socket) =>
    nextMessage(socket, (message) => message.type === "state" && message.state.status === "playing"),
  );
  clients[2].send(JSON.stringify({ type: "join-room", name: "Guest", code: roomCode }));
  const firstRound = await Promise.all(openingStates);
  const room = app.rooms.get(roomCode);
  const lastCard = room.game.players[0].hand[0];
  room.game.players[0].hand = [lastCard];

  const finishedStates = clients.map((socket) =>
    nextMessage(socket, (message) => message.type === "state" && message.state.result),
  );
  clients[0].send(JSON.stringify({
    type: "action",
    action: { type: "discard", cardId: lastCard.id },
  }));
  await Promise.all(finishedStates);

  const readyStates = clients.map((socket) =>
    nextMessage(socket, (message) =>
      message.type === "state" && message.state.nextRoundReadyCount === 1,
    ),
  );
  clients[0].send(JSON.stringify({ type: "next-round" }));
  await Promise.all(readyStates);
  assert.equal(room.game.roundNumber, 1);

  const secondReadyStates = clients.map((socket) =>
    nextMessage(socket, (message) =>
      message.type === "state" && message.state.nextRoundReadyCount === 2,
    ),
  );
  clients[1].send(JSON.stringify({ type: "next-round" }));
  await Promise.all(secondReadyStates);
  assert.equal(room.game.roundNumber, 1);

  const nextRoundStates = clients.map((socket) =>
    nextMessage(socket, (message) =>
      message.type === "state" && message.state.status === "playing" && message.state.roundNumber === 2,
    ),
  );
  clients[2].send(JSON.stringify({ type: "next-round" }));
  const nextRound = await Promise.all(nextRoundStates);
  const nextDealerId = firstRound[1].state.players[2].id;
  assert.ok(nextRound.every((message) => message.state.dealerId === nextDealerId));
  assert.ok(nextRound.every((message) =>
    message.state.players.map((player) => player.handCount).join(",") === "12,12,13",
  ));
});

test("quick matchmaking places three clients in the same game", async (t) => {
  const { addSocket } = await setup(t);
  const clients = await Promise.all([addSocket(), addSocket(), addSocket()]);
  const stateMessages = clients.map((socket) => nextMessage(socket, (message) => message.type === "state"));
  clients.forEach((socket, index) => {
    socket.send(JSON.stringify({ type: "quick-match", name: `Quick ${index + 1}` }));
  });
  const states = await Promise.all(stateMessages);
  assert.equal(new Set(states.map((message) => message.state.roomCode)).size, 1);
  assert.ok(states.every((message) => message.state.status === "playing"));
});
