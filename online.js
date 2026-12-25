(() => {
  const suits = ["♠", "♥", "♦", "♣"];
  const params = new URLSearchParams(window.location.search);
  const storedName = window.localStorage.getItem("tongits-player-name") || "";
  const elements = {
    lobby: document.getElementById("online-lobby"),
    waiting: document.getElementById("waiting-room"),
    game: document.getElementById("online-game"),
    name: document.getElementById("online-player-name"),
    codeInput: document.getElementById("online-room-code"),
    lobbyMessage: document.getElementById("lobby-message"),
    waitingMessage: document.getElementById("waiting-message"),
    inviteCode: document.getElementById("invite-code"),
    waitingPlayers: document.getElementById("waiting-players"),
    connectionBadge: document.getElementById("connection-badge"),
    hand: document.getElementById("player-hand"),
    handCount: document.getElementById("hand-count"),
    deadwood: document.getElementById("deadwood-counter"),
    deckCount: document.getElementById("deck-count"),
    discard: document.getElementById("top-discard-card"),
    discardButton: document.getElementById("discard-pile-btn"),
    banner: document.getElementById("turn-banner"),
    timer: document.getElementById("turn-timer"),
    melds: document.getElementById("you-melds"),
    youStatus: document.getElementById("you-status"),
    round: document.getElementById("round-label"),
    draw: document.getElementById("action-draw"),
    deckButton: document.getElementById("deck-btn"),
    meld: document.getElementById("action-meld"),
    layoff: document.getElementById("action-sapaw"),
    discardAction: document.getElementById("action-discard"),
    callDraw: document.getElementById("action-fight"),
    sortButton: document.getElementById("sort-hand-btn"),
    sortLabel: document.getElementById("sort-label"),
    resultModal: document.getElementById("modal-result"),
    resultTitle: document.getElementById("result-title"),
    resultCopy: document.getElementById("result-copy"),
    resultScores: document.getElementById("result-score-list"),
    nextRound: document.getElementById("next-round-btn"),
    nextRoundStatus: document.getElementById("next-round-status"),
    drawModal: document.getElementById("modal-draw-fight"),
    drawCopy: document.getElementById("online-draw-copy"),
    acceptDraw: document.getElementById("online-accept-draw"),
    fightDraw: document.getElementById("online-fight-draw"),
    cancelDraw: document.getElementById("online-cancel-draw"),
    toast: document.getElementById("game-toast"),
  };
  const opponentElements = [
    {
      seat: document.getElementById("opponent-left-seat"),
      avatar: document.getElementById("opponent-left-avatar"),
      name: document.getElementById("opponent-left-name"),
      status: document.getElementById("opponent-left-status"),
      back: document.getElementById("opponent-left-back"),
      count: document.getElementById("opponent-left-count"),
      title: document.getElementById("opponent-left-meld-title"),
      melds: document.getElementById("opponent-left-melds"),
    },
    {
      seat: document.getElementById("opponent-right-seat"),
      avatar: document.getElementById("opponent-right-avatar"),
      name: document.getElementById("opponent-right-name"),
      status: document.getElementById("opponent-right-status"),
      back: document.getElementById("opponent-right-back"),
      count: document.getElementById("opponent-right-count"),
      title: document.getElementById("opponent-right-meld-title"),
      melds: document.getElementById("opponent-right-melds"),
    },
  ];

  let socket = null;
  let roomState = null;
  let selected = new Set();
  let sortBy = "rank";
  let timerDeadline = null;
  let timerInterval = null;
  let heartbeatInterval = null;
  let toastTimeout = null;

  elements.name.value = storedName;

  function setConnectionStatus(message, connected = false) {
    elements.connectionBadge.textContent = message;
    elements.connectionBadge.classList.toggle("is-connected", connected);
  }

  function canPickUpDiscard(hand, discard) {
    if (!discard) return false;
    const cards = [...hand, discard];
    const sameRank = cards.filter((card) => card.rank === discard.rank);
    if (sameRank.length >= 3 && new Set(sameRank.map((card) => card.suit)).size === sameRank.length) {
      return true;
    }
    const sameSuit = cards.filter((card) => card.suit === discard.suit).sort((a, b) => a.order - b.order);
    for (let index = 0; index <= sameSuit.length - 3; index += 1) {
      const run = sameSuit.slice(index, index + 3);
      if (
        run.some((card) => card.id === discard.id) &&
        run.every((card, memberIndex) => memberIndex === 0 || card.order === run[memberIndex - 1].order + 1)
      ) return true;
    }
    return false;
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2400);
  }

  function send(message) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      showToast("Connection to the Tongits server was lost.");
      return;
    }
    socket.send(JSON.stringify(message));
  }

  function connect(command) {
    const name = elements.name.value.trim();
    if (!name) {
      elements.lobbyMessage.textContent = "Enter a display name first.";
      elements.name.focus();
      return;
    }
    window.localStorage.setItem("tongits-player-name", name);
    if (socket && socket.readyState === WebSocket.OPEN) return;

    elements.lobbyMessage.textContent = "Connecting to the Tongits server…";
    setConnectionStatus("Connecting");
    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(`${scheme}//${window.location.host}/online`);
    socket.addEventListener("open", () => {
      setConnectionStatus("Connected", true);
      socket.send(JSON.stringify({ ...command, name }));
      heartbeatInterval = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping" }));
      }, 25_000);
    });
    socket.addEventListener("message", (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        showToast("The server sent an invalid response.");
        return;
      }
      if (message.type === "error") {
        elements.lobbyMessage.textContent = message.message;
        elements.waitingMessage.textContent = message.message;
        showToast(message.message);
      } else if (message.type === "waiting") {
        renderWaiting(message.state);
      } else if (message.type === "state") {
        renderGame(message.state);
      }
    });
    socket.addEventListener("error", () => {
      setConnectionStatus("Connection failed");
      elements.lobbyMessage.textContent =
        "Could not reach the game server. Start it with npm start, then reload this page.";
    });
    socket.addEventListener("close", () => {
      setConnectionStatus("Disconnected");
      window.clearInterval(timerInterval);
      window.clearInterval(heartbeatInterval);
      heartbeatInterval = null;
      if (roomState && !roomState.result) showToast("Connection lost. This room has ended.");
    });
  }

  function renderWaiting(state) {
    roomState = null;
    elements.lobby.hidden = true;
    elements.game.hidden = true;
    elements.waiting.hidden = false;
    elements.inviteCode.textContent = state.roomCode;
    elements.waitingPlayers.replaceChildren();
    state.players.forEach((player) => {
      const row = document.createElement("div");
      row.className = "waiting-player";
      const avatar = document.createElement("span");
      avatar.className = "avatar";
      avatar.textContent = player.name.slice(0, 1).toUpperCase();
      const name = document.createElement("strong");
      name.textContent = `${player.name}${player.id === state.playerId ? " (you)" : ""}`;
      row.append(avatar, name);
      elements.waitingPlayers.append(row);
    });
    elements.waitingMessage.textContent =
      `${state.players.length}/3 players connected. Waiting for ${state.neededPlayers} more.`;
  }

  function cardElement(card, className, selectable = false) {
    const element = selectable ? document.createElement("button") : document.createElement("div");
    element.className = `${className}${card.red ? " is-red" : ""}`;
    element.append(window.TongitsCardRenderer.createFace(card));
    if (selectable) {
      element.type = "button";
      element.dataset.cardId = card.id;
      element.setAttribute("aria-pressed", selected.has(card.id) ? "true" : "false");
      const suitName = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" }[card.suit];
      element.setAttribute("aria-label", `${card.rank} of ${suitName}`);
      element.addEventListener("click", () => {
        if (selected.has(card.id)) selected.delete(card.id);
        else selected.add(card.id);
        renderGame(roomState);
      });
    }
    return element;
  }

  function renderMelds(player, container) {
    container.replaceChildren();
    if (!player.melds.length) {
      const empty = document.createElement("span");
      empty.className = "meld-empty";
      empty.textContent = "No melds yet";
      container.append(empty);
      return;
    }
    player.melds.forEach((meld) => {
      const group = document.createElement("div");
      group.className = "meld-group";
      meld.forEach((card) => group.append(cardElement(card, "meld-card")));
      container.append(group);
    });
  }

  function validMeld(cards) {
    if (cards.length < 3) return false;
    if (cards.length <= 4 && cards.every((card) => card.rank === cards[0].rank)) {
      return new Set(cards.map((card) => card.suit)).size === cards.length;
    }
    const sorted = [...cards].sort((a, b) => a.order - b.order);
    return sorted.every((card) => card.suit === sorted[0].suit) &&
      sorted.every((card, index) => index === 0 || card.order === sorted[index - 1].order + 1);
  }

  function targetForLayoff(card, players) {
    for (const player of players) {
      for (let meldIndex = 0; meldIndex < player.melds.length; meldIndex += 1) {
        const meld = player.melds[meldIndex];
        if (meld.length < 4 && meld.every((member) => member.rank === meld[0].rank)) {
          if (card.rank === meld[0].rank && !meld.some((member) => member.suit === card.suit)) {
            return { player, meldIndex };
          }
          continue;
        }
        if (meld.every((member) => member.suit === meld[0].suit) && card.suit === meld[0].suit) {
          const ranks = meld.map((member) => member.order);
          if (card.order === Math.min(...ranks) - 1 || card.order === Math.max(...ranks) + 1) {
            return { player, meldIndex };
          }
        }
      }
    }
    return null;
  }

  function renderDiscard() {
    const card = roomState.discards.at(-1);
    elements.discard.replaceChildren();
    elements.discard.classList.toggle("is-empty", !card);
    if (!card) {
      elements.discard.textContent = "—";
      elements.discardButton.setAttribute("aria-label", "Discard pile is empty");
      return;
    }
    elements.discard.append(cardElement(card, "discard-card-content"));
    elements.discardButton.setAttribute("aria-label", `Pick up ${card.rank} of ${card.suit}`);
  }

  function renderOpponent(player, target) {
    target.avatar.textContent = player.name.slice(0, 1).toUpperCase();
    target.name.textContent = player.name;
    target.title.textContent = `${player.name}'s Bahay`;
    target.count.textContent = player.handCount;
    target.status.textContent = player.melds.length ? "Open" : "Closed";
    target.status.classList.toggle("is-open", player.melds.length > 0);
    target.back.setAttribute("aria-label", `${player.name}'s cards`);
    target.seat.classList.toggle("is-active-turn", player.id === roomState.currentPlayerId);
    renderMelds(player, target.melds);
  }

  function renderScoreRows(players) {
    elements.resultScores.replaceChildren();
    const hasOpenPlayer = players.some((player) => player.melds.length > 0);
    players.forEach((player) => {
      const row = document.createElement("div");
      row.className = "score-row";
      const label = document.createElement("span");
      const sunog = hasOpenPlayer && player.melds.length === 0 && roomState.result.reason !== "tongits";
      label.textContent = `${player.name} · ${sunog ? "Sunog" : player.melds.length ? "Open" : "Closed"}`;
      const points = document.createElement("strong");
      points.textContent = `${player.deadwood} pts`;
      if (sunog) {
        label.classList.add("is-sunog");
        points.classList.add("sunog-score");
      }
      row.append(label, points);
      elements.resultScores.append(row);
    });
  }

  function startTurnTimer(isActive, label = "Auto-discard") {
    window.clearInterval(timerInterval);
    timerDeadline = null;
    elements.timer.hidden = true;
    if (!isActive || roomState.status !== "playing") return;

    timerDeadline = Date.now() + roomState.turnDurationSeconds * 1000;
    elements.timer.hidden = false;
    const tick = () => {
      if (timerDeadline === null) return;
      const seconds = Math.max(0, Math.ceil((timerDeadline - Date.now()) / 1000));
      elements.timer.textContent = `${label} in ${seconds}s`;
      if (seconds === 0) {
        window.clearInterval(timerInterval);
        timerInterval = null;
      }
    };
    tick();
    timerInterval = window.setInterval(tick, 250);
  }

  function updateActions(you, isYourTurn) {
    const playable = (roomState.openingTurn || roomState.hasDrawn) && !roomState.pendingDraw;
    const selectedCards = you.hand.filter((card) => selected.has(card.id));
    const topDiscard = roomState.discards.at(-1);
    const canPickUp = canPickUpDiscard(you.hand, topDiscard);
    const layoff = selectedCards.length === 1 ? targetForLayoff(selectedCards[0], roomState.players) : null;

    elements.draw.disabled = !isYourTurn || roomState.openingTurn || roomState.hasDrawn || roomState.pendingDraw ||
      you.handCount >= 13 || roomState.stockCount === 0;
    elements.deckButton.disabled = elements.draw.disabled;
    elements.discardButton.disabled = !isYourTurn || roomState.openingTurn || roomState.hasDrawn ||
      roomState.pendingDraw || !canPickUp;
    elements.meld.disabled = !isYourTurn || !playable || !validMeld(selectedCards);
    elements.layoff.disabled = !isYourTurn || !playable || !layoff;
    elements.discardAction.disabled = !isYourTurn || !playable || selectedCards.length !== 1;
    elements.callDraw.disabled = !isYourTurn || roomState.pendingDraw ||
      you.melds.length === 0 || you.drawBlocked;
    elements.sortButton.disabled = !isYourTurn && !roomState.pendingDraw;
  }

  function renderDrawResponse(you) {
    const pendingDraw = roomState.pendingDraw;
    elements.drawModal.hidden = !pendingDraw;
    if (!pendingDraw) return;

    const isCaller = pendingDraw.callerId === roomState.playerId;
    const response = pendingDraw.responses[roomState.playerId];
    const canCancel = isCaller && Object.keys(pendingDraw.responses).length === 0;
    if (isCaller) {
      elements.drawCopy.textContent = canCancel
        ? "Waiting for both opponents to accept the Draw or challenge with a Fight. You can still cancel."
        : "Waiting for the other players to finish responding to your Draw call.";
    } else if (response) {
      elements.drawCopy.textContent = `You chose to ${response === "fight" ? "Fight" : "Accept the Draw"}. Waiting for the other player.`;
    } else {
      elements.drawCopy.textContent = `${pendingDraw.callerName} called Draw. Accept the result, or Fight if your hand is Open.`;
    }

    elements.acceptDraw.hidden = isCaller || Boolean(response);
    elements.fightDraw.hidden = isCaller || Boolean(response) || you.melds.length === 0;
    elements.cancelDraw.hidden = !canCancel;
    elements.acceptDraw.disabled = isCaller || Boolean(response);
    elements.fightDraw.disabled = isCaller || Boolean(response) || you.melds.length === 0;
  }

  function renderGame(nextState) {
    if (!nextState) return;
    const isNewSnapshot = nextState !== roomState;
    const previousPlayerId = roomState?.currentPlayerId;
    roomState = nextState;
    selected = new Set([...selected].filter((id) => roomState.players
      .find((player) => player.id === roomState.playerId)?.hand.some((card) => card.id === id)));
    elements.lobby.hidden = true;
    elements.waiting.hidden = true;
    elements.game.hidden = false;
    const dealer = roomState.players.find((player) => player.id === roomState.dealerId);
    elements.round.textContent = `Round ${roomState.roundNumber} · ${dealer.name} deals · ${roomState.roomCode}`;
    elements.deckCount.textContent = roomState.stockCount;
    elements.banner.textContent = roomState.message;
    elements.banner.classList.remove("is-warning");
    renderDiscard();

    const ownIndex = roomState.players.findIndex((player) => player.id === roomState.playerId);
    const you = roomState.players[ownIndex];
    const others = [
      roomState.players[(ownIndex + 1) % 3],
      roomState.players[(ownIndex + 2) % 3],
    ];
    renderOpponent(others[0], opponentElements[0]);
    renderOpponent(others[1], opponentElements[1]);
    elements.youName.textContent = you.name;
    elements.youAvatar.textContent = you.name.slice(0, 1).toUpperCase();
    elements.youStatus.textContent = you.melds.length ? "Open" : "Closed";
    elements.youStatus.classList.toggle("is-open", you.melds.length > 0);
    renderMelds(you, elements.melds);
    elements.hand.replaceChildren();
    const hand = [...(you.hand || [])];
    hand.sort(sortBy === "rank"
      ? (a, b) => a.order - b.order || suits.indexOf(a.suit) - suits.indexOf(b.suit)
      : (a, b) => suits.indexOf(a.suit) - suits.indexOf(b.suit) || a.order - b.order);
    hand.forEach((card) => elements.hand.append(cardElement(card, "hand-card", true)));
    elements.handCount.textContent = `(${hand.length} cards)`;
    elements.deadwood.textContent = hand.reduce((total, card) => total + card.points, 0);

    const isYourTurn = roomState.currentPlayerId === roomState.playerId &&
      !roomState.result && !roomState.pendingDraw;
    elements.banner.classList.toggle("online-you-turn", isYourTurn);
    updateActions(you, isYourTurn);
    const pendingDraw = roomState.pendingDraw;
    const needsDrawResponse = pendingDraw &&
      pendingDraw.callerId !== roomState.playerId &&
      !Object.hasOwn(pendingDraw.responses, roomState.playerId);
    if (isNewSnapshot || previousPlayerId !== roomState.currentPlayerId) {
      startTurnTimer(needsDrawResponse || isYourTurn, needsDrawResponse ? "Respond" : "Auto-discard");
    }
    renderDrawResponse(you);

    if (roomState.result) {
      elements.resultTitle.textContent = roomState.result.winnerId
        ? `${roomState.result.winnerName} wins!`
        : "Round Over";
      elements.resultCopy.textContent = roomState.result.message;
      renderScoreRows(roomState.players);
      elements.nextRound.hidden = !roomState.canStartNextRound;
      elements.nextRound.disabled = roomState.nextRoundReady;
      elements.nextRound.textContent = roomState.nextRoundReady ? "Waiting for players…" : "Deal Next Round";
      elements.nextRoundStatus.textContent = roomState.canStartNextRound
        ? `${roomState.nextRoundReadyCount}/3 players ready${roomState.nextRoundReady ? " — you are ready" : ""}.`
        : "All three players must remain in the room to deal another round.";
      elements.resultModal.hidden = false;
    } else {
      elements.resultModal.hidden = true;
    }
  }

  elements.youName = document.getElementById("you-name");
  elements.youAvatar = document.getElementById("you-avatar");

  document.getElementById("create-room-btn").addEventListener("click", () => connect({ type: "create-room" }));
  document.getElementById("quick-match-btn").addEventListener("click", () => connect({ type: "quick-match" }));
  document.getElementById("join-room-btn").addEventListener("click", () => {
    const code = elements.codeInput.value.trim();
    if (!code) {
      elements.lobbyMessage.textContent = "Enter the room code shared by your friend.";
      elements.codeInput.focus();
      return;
    }
    connect({ type: "join-room", code });
  });
  document.getElementById("copy-invite-btn").addEventListener("click", async () => {
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(elements.inviteCode.textContent)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      showToast("Invite link copied");
    } catch {
      showToast(`Share room code ${elements.inviteCode.textContent}`);
    }
  });
  document.getElementById("cancel-waiting-btn").addEventListener("click", () => {
    send({ type: "leave-room" });
    window.location.href = "index.html";
  });
  elements.nextRound.addEventListener("click", () => send({ type: "next-round" }));
  elements.draw.addEventListener("click", () => send({ type: "action", action: { type: "draw-stock" } }));
  elements.deckButton.addEventListener("click", () => send({ type: "action", action: { type: "draw-stock" } }));
  elements.discardButton.addEventListener("click", () => send({ type: "action", action: { type: "pick-up-discard" } }));
  elements.meld.addEventListener("click", () => send({
    type: "action",
    action: { type: "drop-meld", cardIds: [...selected] },
  }));
  elements.layoff.addEventListener("click", () => {
    const you = roomState.players.find((player) => player.id === roomState.playerId);
    const [card] = you.hand.filter((member) => selected.has(member.id));
    const target = targetForLayoff(card, roomState.players);
    if (target) {
      send({
        type: "action",
        action: {
          type: "lay-off",
          cardId: card.id,
          targetPlayerId: target.player.id,
          meldIndex: target.meldIndex,
        },
      });
    }
  });
  elements.discardAction.addEventListener("click", () => {
    const [cardId] = selected;
    if (cardId) send({ type: "action", action: { type: "discard", cardId } });
  });
  elements.callDraw.addEventListener("click", () => send({ type: "action", action: { type: "call-draw" } }));
  elements.acceptDraw.addEventListener("click", () => send({
    type: "action",
    action: { type: "respond-draw", choice: "accept" },
  }));
  elements.fightDraw.addEventListener("click", () => send({
    type: "action",
    action: { type: "respond-draw", choice: "fight" },
  }));
  elements.cancelDraw.addEventListener("click", () => send({
    type: "action",
    action: { type: "cancel-draw" },
  }));
  elements.sortButton.addEventListener("click", () => {
    sortBy = sortBy === "rank" ? "suit" : "rank";
    elements.sortLabel.textContent = `Sort: ${sortBy === "rank" ? "Rank" : "Suit"}`;
    if (roomState) renderGame(roomState);
  });

  if (params.get("room")) {
    elements.codeInput.value = params.get("room");
    connect({ type: "join-room", code: params.get("room") });
  } else if (params.get("mode") === "host") {
    connect({ type: "create-room" });
  } else if (params.get("mode") === "quick") {
    connect({ type: "quick-match" });
  }
})();
