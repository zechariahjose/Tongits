const test = require("node:test");
const assert = require("node:assert/strict");
const {
  applyAction,
  autoPlayTimeout,
  createGame,
  createSnapshot,
} = require("../online-game");

const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function card(rank, suit) {
  const order = ranks.indexOf(rank) + 1;
  return {
    id: `${rank}${suit}`,
    rank,
    suit,
    order,
    points: order === 1 ? 1 : order > 10 ? 10 : order,
    red: suit === "♥" || suit === "♦",
  };
}

function newGame() {
  return createGame([
    { id: "p0", name: "One" },
    { id: "p1", name: "Two" },
    { id: "p2", name: "Three" },
  ]);
}

test("deals 52 unique cards and keeps opponents' hands private", () => {
  const game = newGame();
  const cards = [
    ...game.players.flatMap((player) => player.hand),
    ...game.stock,
    ...game.discards,
  ];
  assert.equal(cards.length, 52);
  assert.equal(new Set(cards.map((member) => member.id)).size, 52);
  assert.deepEqual(game.players.map((player) => player.hand.length), [13, 12, 12]);

  const room = { code: "TNG-ABCD" };
  const snapshot = createSnapshot(game, room, "p0");
  assert.equal(snapshot.players[0].hand.length, 13);
  assert.equal(Object.hasOwn(snapshot.players[1], "hand"), false);
  assert.equal(Object.hasOwn(snapshot.players[2], "hand"), false);
});

test("rotates the 13-card dealer and opening turn around all three players", () => {
  const players = [
    { id: "p0", name: "One" },
    { id: "p1", name: "Two" },
    { id: "p2", name: "Three" },
  ];
  for (let dealerIndex = 0; dealerIndex < players.length; dealerIndex += 1) {
    const game = createGame(players, dealerIndex, dealerIndex + 1);
    assert.deepEqual(
      game.players.map((player) => player.hand.length),
      players.map((_, index) => index === dealerIndex ? 13 : 12),
    );
    assert.equal(game.turn, dealerIndex);
    assert.equal(game.dealerIndex, dealerIndex);
    assert.equal(game.roundNumber, dealerIndex + 1);
  }
});

test("enforces turns, validates opening melds, and advances after a discard", () => {
  const game = newGame();
  game.players[0].hand = [card("3", "♠"), card("3", "♥"), card("3", "♦"), card("8", "♣")];
  assert.throws(() => applyAction(game, "p1", { type: "discard", cardId: "8♣" }), /not your turn/i);
  assert.throws(() => applyAction(game, "p0", {
    type: "drop-meld",
    cardIds: ["3♠", "8♣"],
  }), /valid meld/i);

  applyAction(game, "p0", { type: "drop-meld", cardIds: ["3♠", "3♥", "3♦"] });
  assert.equal(game.players[0].melds.length, 1);
  applyAction(game, "p0", { type: "discard", cardId: "8♣" });
  assert.equal(game.players[0].hand.length, 0);
  assert.equal(game.result.reason, "tongits");
});

test("normal turns draw before discarding and timeout drops the highest point card", () => {
  const game = newGame();
  game.openingTurn = false;
  game.turn = 2;
  game.players[2].hand = [card("3", "♠"), card("9", "♣")];
  game.stock = [card("K", "♦")];

  applyAction(game, "p2", { type: "draw-stock" });
  assert.equal(game.players[2].hand.length, 3);
  applyAction(game, "p2", { type: "discard", cardId: "K♦" });
  assert.equal(game.discards.at(-1).id, "K♦");
  assert.equal(game.turn, 1);

  game.players[1].hand = [card("4", "♠"), card("Q", "♥"), card("7", "♦")];
  game.stock = [card("J", "♣")];
  autoPlayTimeout(game);
  assert.equal(game.discards.at(-1).id, "Q♥");
  assert.equal(game.turn, 0);
});

test("the discard pile can only be picked up when it forms a meld", () => {
  const game = newGame();
  game.openingTurn = false;
  game.turn = 1;
  game.players[1].hand = [card("4", "♠"), card("5", "♠"), card("9", "♣")];
  game.discards = [card("8", "♠")];

  assert.throws(() => applyAction(game, "p1", { type: "pick-up-discard" }), /valid meld/i);
  game.discards = [card("6", "♠")];
  game.players[1].hand = [card("4", "♠"), card("5", "♠")];
  applyAction(game, "p1", { type: "pick-up-discard" });
  assert.equal(game.players[1].melds.length, 1);
  assert.deepEqual(game.players[1].melds[0].map((member) => member.id), ["4♠", "5♠", "6♠"]);
  assert.equal(game.hasDrawn, true);
});

test("laying off on another player's meld blocks that player from calling Draw", () => {
  const game = newGame();
  game.openingTurn = false;
  game.hasDrawn = true;
  game.players[0].hand = [card("3", "♣"), card("8", "♦")];
  game.players[1].melds = [[card("3", "♠"), card("3", "♥"), card("3", "♦")]];

  applyAction(game, "p0", {
    type: "lay-off",
    cardId: "3♣",
    targetPlayerId: "p1",
    meldIndex: 0,
  });
  assert.equal(game.players[1].drawBlocked, true);
  assert.equal(game.players[1].melds[0].length, 4);
  game.turn = 1;
  assert.throws(() => applyAction(game, "p1", { type: "call-draw" }), /Sapaw/i);
});

test("Draw waits for both responses, permits cancellation, and resolves a Fight", () => {
  const game = newGame();
  game.players[0].melds = [[card("3", "♠"), card("3", "♥"), card("3", "♦")]];
  game.players[0].hand = [card("10", "♠")];
  game.players[1].hand = [card("A", "♣")];
  game.players[2].melds = [[card("5", "♠"), card("5", "♥"), card("5", "♦")]];
  game.players[2].hand = [card("2", "♣")];

  applyAction(game, "p0", { type: "call-draw" });
  assert.equal(game.gameOver, false);
  assert.throws(() => applyAction(game, "p1", { type: "respond-draw", choice: "fight" }), /Open/i);
  applyAction(game, "p1", { type: "respond-draw", choice: "accept" });
  assert.equal(game.gameOver, false);
  applyAction(game, "p2", { type: "respond-draw", choice: "fight" });
  assert.equal(game.result.reason, "fight");
  assert.equal(game.result.winnerId, "p2");
  assert.equal(game.pendingDraw, null);

  const cancelledGame = newGame();
  cancelledGame.players[0].melds = [[card("6", "♠"), card("6", "♥"), card("6", "♦")]];
  applyAction(cancelledGame, "p0", { type: "call-draw" });
  applyAction(cancelledGame, "p0", { type: "cancel-draw" });
  assert.equal(cancelledGame.gameOver, false);
  assert.equal(cancelledGame.pendingDraw, null);
});

test("a timed-out Draw response is accepted and resolves the round", () => {
  const game = newGame();
  game.players[0].melds = [[card("6", "♠"), card("6", "♥"), card("6", "♦")]];
  applyAction(game, "p0", { type: "call-draw" });
  applyAction(game, "p1", { type: "respond-draw", choice: "accept" });
  autoPlayTimeout(game);
  assert.equal(game.result.reason, "draw");
  assert.equal(game.pendingDraw, null);
});
