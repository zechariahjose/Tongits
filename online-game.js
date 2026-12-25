const { randomInt } = require("node:crypto");

const suits = ["♠", "♥", "♦", "♣"];
const rankNames = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function createDeck() {
  const deck = [];
  suits.forEach((suit) => {
    rankNames.forEach((rank, index) => {
      const order = index + 1;
      deck.push({
        id: `${rank}${suit}`,
        rank,
        suit,
        order,
        points: order === 1 ? 1 : order > 10 ? 10 : order,
        red: suit === "♥" || suit === "♦",
      });
    });
  });

  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
  }
  return deck;
}

function isValidMeld(cards) {
  if (!Array.isArray(cards) || cards.length < 3) return false;

  if (cards.length <= 4 && cards.every((card) => card.rank === cards[0].rank)) {
    return new Set(cards.map((card) => card.suit)).size === cards.length;
  }

  const sorted = [...cards].sort((a, b) => a.order - b.order);
  return (
    sorted.every((card) => card.suit === sorted[0].suit) &&
    sorted.every((card, index) => index === 0 || card.order === sorted[index - 1].order + 1)
  );
}

function meldCandidates(cards) {
  const candidates = [];
  const byRank = new Map();
  const bySuit = new Map();

  cards.forEach((card) => {
    if (!byRank.has(card.rank)) byRank.set(card.rank, []);
    byRank.get(card.rank).push(card);
    if (!bySuit.has(card.suit)) bySuit.set(card.suit, []);
    bySuit.get(card.suit).push(card);
  });

  byRank.forEach((group) => {
    if (group.length >= 3) candidates.push(group.slice(0, 4));
  });
  bySuit.forEach((suitCards) => {
    const sorted = [...suitCards].sort((a, b) => a.order - b.order);
    for (let start = 0; start < sorted.length - 2; start += 1) {
      for (let end = start + 2; end < sorted.length; end += 1) {
        const run = sorted.slice(start, end + 1);
        if (!run.every((card, index) => index === 0 || card.order === run[index - 1].order + 1)) break;
        candidates.push(run);
      }
    }
  });
  return candidates;
}

function findMeldContaining(cards, cardId) {
  return meldCandidates(cards)
    .filter((candidate) => candidate.some((card) => card.id === cardId))
    .sort((a, b) => b.length - a.length)[0] || null;
}

function canAddToMeld(card, meld) {
  if (meld.length < 4 && meld.every((member) => member.rank === meld[0].rank)) {
    return card.rank === meld[0].rank && !meld.some((member) => member.suit === card.suit);
  }
  if (!meld.every((member) => member.suit === meld[0].suit)) return false;
  const ranks = meld.map((member) => member.order);
  return card.suit === meld[0].suit &&
    (card.order === Math.min(...ranks) - 1 || card.order === Math.max(...ranks) + 1);
}

function deadwood(player) {
  return player.hand.reduce((total, card) => total + card.points, 0);
}

function finishGame(game, reason, winnerId = null, message = "") {
  if (game.gameOver) return;
  const openPlayers = game.players.filter((player) => player.melds.length > 0);
  const eligible = openPlayers.length > 0 ? openPlayers : game.players;
  const ranking = [...eligible].sort((a, b) => deadwood(a) - deadwood(b));
  const tied = !winnerId && ranking.length > 1 && deadwood(ranking[0]) === deadwood(ranking[1]);
  const winner = winnerId ? game.players.find((player) => player.id === winnerId) : tied ? null : ranking[0];
  game.gameOver = true;
  game.pendingDraw = null;
  game.result = {
    reason,
    winnerId: winner?.id || null,
    winnerName: winner?.name || null,
    message: message || (
      reason === "tongits"
        ? `${winner?.name || "A player"} wins with Tongits!`
        : reason === "abandoned"
          ? "A player left the game."
          : `${winner?.name || "The round"} ${winner ? "wins" : "is tied"} on deadwood.`
    ),
  };
}

function createGame(roomPlayers, dealerIndex = 0, roundNumber = 1) {
  if (roomPlayers.length !== 3) throw new Error("A game requires exactly three players.");
  if (!Number.isInteger(dealerIndex) || dealerIndex < 0 || dealerIndex >= roomPlayers.length) {
    throw new Error("The dealer must be one of the three players.");
  }
  const deck = createDeck();
  const players = roomPlayers.map((player, index) => ({
    id: player.id,
    name: player.name,
    hand: deck.splice(0, index === dealerIndex ? 13 : 12),
    melds: [],
    drawBlocked: false,
  }));
  const stock = deck;
  const discards = [stock.pop()];
  return {
    players,
    stock,
    discards,
    dealerIndex,
    roundNumber,
    turn: dealerIndex,
    openingTurn: true,
    hasDrawn: false,
    gameOver: false,
    result: null,
    pendingDraw: null,
    message: `Opening turn — ${players[dealerIndex].name} has 13 cards and may expose melds or discard without drawing.`,
  };
}

function assertTurn(game, playerId) {
  if (game.gameOver) throw new Error("This round is over.");
  if (game.players[game.turn]?.id !== playerId) throw new Error("It is not your turn.");
}

function removeCards(player, cards) {
  const ids = new Set(cards.map((card) => card.id));
  player.hand = player.hand.filter((card) => !ids.has(card.id));
}

function endTurn(game, player) {
  player.drawBlocked = false;
  game.openingTurn = false;
  game.hasDrawn = false;
  game.turn = (game.turn + 2) % 3;
  game.message = `${player.name} discarded. ${game.players[game.turn].name}'s turn.`;
}

function resolvePendingDraw(game) {
  const pendingDraw = game.pendingDraw;
  if (!pendingDraw) return;
  const challenged = Object.values(pendingDraw.responses).includes("fight");
  const caller = game.players.find((player) => player.id === pendingDraw.callerId);
  finishGame(
    game,
    challenged ? "fight" : "draw",
    null,
    `${caller.name} called Draw. ${challenged ? "The Fight is resolved." : "The Draw is accepted."}`,
  );
}

function applyAction(game, playerId, action) {
  if (game.pendingDraw) {
    const pendingDraw = game.pendingDraw;
    const player = game.players.find((member) => member.id === playerId);
    if (action?.type === "cancel-draw") {
      if (playerId !== pendingDraw.callerId || Object.keys(pendingDraw.responses).length > 0) {
        throw new Error("The Draw call can no longer be cancelled.");
      }
      game.pendingDraw = null;
      game.message = `${player.name} cancelled the Draw call.`;
      return;
    }
    if (action?.type !== "respond-draw") throw new Error("Resolve the pending Draw call first.");
    if (!player || playerId === pendingDraw.callerId) throw new Error("The caller cannot respond to their own Draw.");
    if (Object.hasOwn(pendingDraw.responses, playerId)) throw new Error("You already responded to this Draw call.");
    if (action.choice !== "accept" && action.choice !== "fight") throw new Error("Choose to accept or fight.");
    if (action.choice === "fight" && player.melds.length === 0) {
      throw new Error("You must be Open to challenge a Draw.");
    }
    pendingDraw.responses[playerId] = action.choice;
    game.message = `${player.name} ${action.choice === "fight" ? "challenged" : "accepted"} the Draw call.`;
    if (Object.keys(pendingDraw.responses).length === game.players.length - 1) resolvePendingDraw(game);
    return;
  }

  assertTurn(game, playerId);
  const player = game.players[game.turn];
  if (!action || typeof action.type !== "string") throw new Error("Invalid game action.");

  if (action.type === "draw-stock") {
    if (game.openingTurn || game.hasDrawn || player.hand.length >= 13) {
      throw new Error("You cannot draw from stock now.");
    }
    if (game.stock.length === 0) {
      finishGame(game, "stock");
      return;
    }
    const card = game.stock.pop();
    player.hand.push(card);
    game.hasDrawn = true;
    game.message = `${player.name} drew from stock.`;
    return;
  }

  if (action.type === "pick-up-discard") {
    if (game.openingTurn || game.hasDrawn) throw new Error("You cannot pick up the discard now.");
    const top = game.discards.at(-1);
    if (!top) throw new Error("The discard pile is empty.");
    const meld = findMeldContaining([...player.hand, top], top.id);
    if (!meld) throw new Error("The top discard must immediately form a valid meld.");
    game.discards.pop();
    removeCards(player, meld);
    player.melds.push(meld);
    game.hasDrawn = true;
    game.message = `${player.name} picked up the discard and exposed a meld.`;
    if (player.hand.length === 0) finishGame(game, "tongits", player.id);
    return;
  }

  if (action.type === "drop-meld") {
    if (!game.openingTurn && !game.hasDrawn) throw new Error("Draw before exposing a meld.");
    if (!Array.isArray(action.cardIds) || new Set(action.cardIds).size !== action.cardIds.length) {
      throw new Error("Select a valid set of cards for the meld.");
    }
    const meld = action.cardIds.map((id) => player.hand.find((card) => card.id === id));
    if (meld.some((card) => !card) || !isValidMeld(meld)) throw new Error("Those cards do not form a valid meld.");
    removeCards(player, meld);
    player.melds.push(meld);
    game.message = `${player.name} exposed a meld.`;
    if (player.hand.length === 0) finishGame(game, "tongits", player.id);
    return;
  }

  if (action.type === "lay-off") {
    if (!game.openingTurn && !game.hasDrawn) throw new Error("Draw before laying off a card.");
    const card = player.hand.find((member) => member.id === action.cardId);
    const target = game.players.find((member) => member.id === action.targetPlayerId);
    const meld = target?.melds[action.meldIndex];
    if (!card || !meld || !canAddToMeld(card, meld)) throw new Error("That card cannot be added to the selected meld.");
    meld.push(card);
    if (target.id !== player.id) target.drawBlocked = true;
    removeCards(player, [card]);
    game.message = `${player.name} laid off a card on ${target.name}'s meld.`;
    if (player.hand.length === 0) finishGame(game, "tongits", player.id);
    return;
  }

  if (action.type === "discard") {
    if (!game.openingTurn && !game.hasDrawn) throw new Error("Draw before discarding.");
    const card = player.hand.find((member) => member.id === action.cardId);
    if (!card) throw new Error("Select a card in your hand to discard.");
    removeCards(player, [card]);
    game.discards.push(card);
    if (player.hand.length === 0) {
      finishGame(game, "tongits", player.id);
      return;
    }
    endTurn(game, player);
    return;
  }

  if (action.type === "call-draw") {
    if (player.melds.length === 0 || player.drawBlocked) {
      throw new Error("You must be Open and free from a Sapaw to call Draw.");
    }
    game.pendingDraw = { callerId: player.id, responses: {} };
    game.message = `${player.name} called Draw. The other players must accept or fight.`;
    return;
  }

  throw new Error("Unknown game action.");
}

function autoPlayTimeout(game) {
  if (game.gameOver) return;
  if (game.pendingDraw) {
    game.players.forEach((player) => {
      if (player.id !== game.pendingDraw.callerId && !Object.hasOwn(game.pendingDraw.responses, player.id)) {
        game.pendingDraw.responses[player.id] = "accept";
      }
    });
    resolvePendingDraw(game);
    return;
  }
  const player = game.players[game.turn];
  if (!game.openingTurn && !game.hasDrawn) {
    if (game.stock.length === 0) {
      finishGame(game, "stock");
      return;
    }
    player.hand.push(game.stock.pop());
    game.hasDrawn = true;
  }
  const card = [...player.hand].sort((a, b) => b.points - a.points || b.order - a.order)[0];
  if (!card) {
    finishGame(game, "stock");
    return;
  }
  removeCards(player, [card]);
  game.discards.push(card);
  if (player.hand.length === 0) {
    finishGame(game, "tongits", player.id);
    return;
  }
  endTurn(game, player);
  game.message = `${player.name} timed out. Their highest-point card was discarded automatically.`;
}

function createSnapshot(game, room, playerId) {
  const isRevealed = game.gameOver;
  return {
    status: game.gameOver ? "finished" : "playing",
    roomCode: room.code,
    playerId,
    roundNumber: game.roundNumber,
    dealerId: game.players[game.dealerIndex].id,
    players: game.players.map((player) => ({
      id: player.id,
      name: player.name,
      handCount: player.hand.length,
      ...(player.id === playerId || isRevealed ? { hand: player.hand } : {}),
      melds: player.melds,
      drawBlocked: player.drawBlocked,
      deadwood: isRevealed ? deadwood(player) : undefined,
    })),
    stockCount: game.stock.length,
    discards: game.discards,
    currentPlayerId: game.players[game.turn]?.id,
    openingTurn: game.openingTurn,
    hasDrawn: game.hasDrawn,
    message: game.message,
    result: game.result,
    canStartNextRound: room.players?.length === 3 && game.result?.reason !== "abandoned",
    nextRoundReady: room.readyPlayers?.has(playerId) || false,
    nextRoundReadyCount: room.readyPlayers?.size || 0,
    pendingDraw: game.pendingDraw
      ? {
          callerId: game.pendingDraw.callerId,
          callerName: game.players.find((player) => player.id === game.pendingDraw.callerId)?.name,
          responses: { ...game.pendingDraw.responses },
        }
      : null,
    turnDurationSeconds: 30,
  };
}

module.exports = {
  applyAction,
  autoPlayTimeout,
  canAddToMeld,
  createGame,
  createSnapshot,
  deadwood,
  isValidMeld,
};
