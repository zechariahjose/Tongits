const test = require("node:test");
const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { createOnlineServer } = require("../server");

function nextMessage(socket, predicate, label) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("message", onMessage);
      reject(new Error(`Timed out waiting for room update: ${label}`));
    }, 3000);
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

async function openSocket(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return socket;
}

test("waiting rooms survive a host leaving; an in-game disconnect ends the round", async (t) => {
  const app = createOnlineServer();
  const sockets = [];
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const url = `ws://127.0.0.1:${app.server.address().port}/online`;
  t.after(async () => {
    for (const room of app.rooms.values()) clearTimeout(room.turnTimer);
    sockets.forEach((socket) => socket.terminate());
    await new Promise((resolve) => app.server.close(resolve));
  });

  const host = await openSocket(url);
  const remainingPlayer = await openSocket(url);
  sockets.push(host, remainingPlayer);

  const hostWaiting = nextMessage(host, (message) => message.type === "waiting", "host room creation");
  host.send(JSON.stringify({ type: "create-room", name: "Host" }));
  const roomCode = (await hostWaiting).state.roomCode;

  const joinerWaiting = nextMessage(remainingPlayer, (message) => message.type === "waiting", "friend joins");
  remainingPlayer.send(JSON.stringify({ type: "join-room", code: roomCode, name: "Friend" }));
  await joinerWaiting;

  const afterHostLeaves = nextMessage(
    remainingPlayer,
    (message) => message.type === "waiting",
    "host leaves",
  );
  host.close();
  const waitingState = await afterHostLeaves;
  assert.equal(waitingState.state.roomCode, roomCode);
  assert.equal(waitingState.state.players.length, 1);

  const secondPlayer = await openSocket(url);
  sockets.push(secondPlayer);
  const secondPlayerWaiting = [
    nextMessage(remainingPlayer, (message) => message.type === "waiting", "second friend joins"),
    nextMessage(secondPlayer, (message) => message.type === "waiting", "second friend gets waiting state"),
  ];
  secondPlayer.send(JSON.stringify({ type: "join-room", code: roomCode, name: "Second Friend" }));
  await Promise.all(secondPlayerWaiting);

  const finalPlayer = await openSocket(url);
  sockets.push(finalPlayer);
  const playerStates = [
    nextMessage(remainingPlayer, (message) => message.type === "state", "game starts for friend"),
    nextMessage(secondPlayer, (message) => message.type === "state", "game starts for second friend"),
    nextMessage(finalPlayer, (message) => message.type === "state", "game starts for third player"),
  ];
  finalPlayer.send(JSON.stringify({ type: "join-room", code: roomCode, name: "Third" }));
  await Promise.all(playerStates);

  const game = app.rooms.get(roomCode).game;
  game.players[0].melds = [game.players[0].hand.splice(0, 3)];
  const pendingDrawState = nextMessage(
    remainingPlayer,
    (message) => message.type === "state" && message.state.pendingDraw,
    "Draw call begins",
  );
  remainingPlayer.send(JSON.stringify({ type: "action", action: { type: "call-draw" } }));
  await pendingDrawState;

  const abandonedState = nextMessage(
    remainingPlayer,
    (message) => message.type === "state",
    "round ends after disconnect",
  );
  finalPlayer.close();
  const ended = await abandonedState;
  assert.equal(ended.state.status, "finished");
  assert.equal(ended.state.result.reason, "abandoned");
  assert.equal(ended.state.pendingDraw, null);
});
