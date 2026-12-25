(() => {
  const suits = ["♠", "♥", "♦", "♣"];
  const rankNames = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const pipPositions = {
    2: [[1, 2], [5, 2]],
    3: [[1, 2], [3, 2], [5, 2]],
    4: [[1, 1], [1, 3], [5, 1], [5, 3]],
    5: [[1, 1], [1, 3], [3, 2], [5, 1], [5, 3]],
    6: [[1, 1], [1, 3], [3, 1], [3, 3], [5, 1], [5, 3]],
    7: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3], [5, 1], [5, 3]],
    8: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3], [4, 2], [5, 1], [5, 3]],
    9: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 2], [4, 1], [4, 3], [5, 1], [5, 3]],
    10: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3], [4, 1], [4, 3], [5, 1], [5, 3]],
  };
  const difficultyNames = {
    casual: "Casual",
    shark: "Parlor Shark",
    master: "Master",
  };
  const difficulty = new URLSearchParams(window.location.search).get("difficulty");
  const selectedDifficulty = difficultyNames[difficulty] ? difficulty : "shark";
  const aiDelay = selectedDifficulty === "casual" ? 420 : selectedDifficulty === "master" ? 780 : 600;
  const aiProtection = selectedDifficulty === "casual" ? 8 : selectedDifficulty === "master" ? 19 : 13;
  const aiDrawThreshold = selectedDifficulty === "casual" ? 16 : selectedDifficulty === "master" ? 28 : 22;

  const elements = {
    roundLabel: document.getElementById("round-label"),
    hand: document.getElementById("player-hand"),
    handCount: document.getElementById("hand-count"),
    deadwood: document.getElementById("deadwood-counter"),
    stockCount: document.getElementById("deck-count"),
    discard: document.getElementById("top-discard-card"),
    banner: document.getElementById("turn-banner"),
    youMelds: document.getElementById("you-melds"),
    milaMelds: document.getElementById("mila-melds"),
    ramonMelds: document.getElementById("ramon-melds"),
    youStatus: document.getElementById("you-status"),
    milaStatus: document.getElementById("mila-status"),
    ramonStatus: document.getElementById("ramon-status"),
    milaCount: document.getElementById("mila-cards-count"),
    ramonCount: document.getElementById("ramon-cards-count"),
    milaBack: document.getElementById("mila-card-back"),
    ramonBack: document.getElementById("ramon-card-back"),
    draw: document.getElementById("action-draw"),
    meld: document.getElementById("action-meld"),
    layoff: document.getElementById("action-sapaw"),
    discardAction: document.getElementById("action-discard"),
    callDraw: document.getElementById("action-fight"),
    deckButton: document.getElementById("deck-btn"),
    discardButton: document.getElementById("discard-pile-btn"),
    sortButton: document.getElementById("sort-hand-btn"),
    sortLabel: document.getElementById("sort-label"),
    drawScores: document.getElementById("draw-score-list"),
    drawCopy: document.getElementById("draw-call-copy"),
    resultScores: document.getElementById("result-score-list"),
    resultTitle: document.getElementById("result-title"),
    resultCopy: document.getElementById("result-copy"),
    toast: document.getElementById("game-toast"),
    loading: document.getElementById("game-loading"),
    timer: document.getElementById("turn-timer"),
  };

  const discardTimerSeconds = 30;
  const dealLoadingMilliseconds = 700;
  const cardFlightMilliseconds = 420;
  const players = [
    { id: "you", name: "You", hand: [], melds: [], drawBlocked: false },
    { id: "mila", name: "Mila", hand: [], melds: [], drawBlocked: false },
    { id: "ramon", name: "Ramon", hand: [], melds: [], drawBlocked: false },
  ];
  const state = {
    stock: [],
    discards: [],
    selected: new Set(),
    hasDrawn: false,
    busy: false,
    gameOver: false,
    turn: 0,
    openingTurn: true,
    round: 0,
    sortBy: "rank",
    generation: 0,
    pendingDraw: null,
    dealing: false,
  };
  let discardTimerInterval = null;
  let discardTimerDeadline = null;
  let dealTimeout = null;

  function cardFlightSource(element) {
    if (!element) return null;
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left, top, width, height };
  }

  function animateCardFlight(sourceRect, target, card, faceUp = false, stagger = 0) {
    if (
      !sourceRect ||
      !target ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) return Promise.resolve();

    const targetRect = target.getBoundingClientRect();
    const flight = document.createElement("div");
    flight.className = `card-flight${faceUp ? " is-face-up" : ""}${faceUp && card.red ? " is-red" : ""}`;
    flight.setAttribute("aria-hidden", "true");
    if (faceUp) flight.append(createCardFace(card));
    if (target.classList.contains("hand-card")) target.classList.add("is-arriving");
    if (target.classList.contains("opponent-card-back")) target.classList.add("is-receiving");
    Object.assign(flight.style, {
      left: `${sourceRect.left}px`,
      top: `${sourceRect.top}px`,
      width: `${sourceRect.width}px`,
      height: `${sourceRect.height}px`,
      transitionDelay: `${stagger}ms`,
    });
    document.body.append(flight);
    flight.getBoundingClientRect();

    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        flight.style.transform =
          `translate(${targetRect.left - sourceRect.left}px, ${targetRect.top - sourceRect.top}px) ` +
          `scale(${targetRect.width / sourceRect.width}, ${targetRect.height / sourceRect.height})`;
        flight.style.opacity = "0.15";
      });
      window.setTimeout(() => {
        flight.remove();
        target.classList.remove("is-arriving", "is-receiving");
        resolve();
      }, stagger + cardFlightMilliseconds + 140);
    });
  }

  function playerCardBack(player) {
    return player.id === "mila" ? elements.milaBack : elements.ramonBack;
  }

  function handCardElement(card) {
    return Array.from(elements.hand.querySelectorAll(".hand-card"))
      .find((element) => element.dataset.cardId === card.id);
  }

  function createCardFace(card) {
    const face = document.createElement("div");
    face.className = "card-face";
    face.setAttribute("aria-hidden", "true");

    ["top", "bottom"].forEach((position) => {
      const index = document.createElement("span");
      index.className = `card-index card-index-${position}`;
      const rank = document.createElement("span");
      rank.className = "card-rank";
      rank.textContent = card.rank;
      const suit = document.createElement("span");
      suit.className = "card-index-suit";
      suit.textContent = card.suit;
      index.append(rank, suit);
      face.append(index);
    });

    const artwork = document.createElement("div");
    artwork.className = `card-art card-art-${card.order === 1 ? "ace" : card.order > 10 ? "court" : "pip"}`;

    if (card.order === 1) {
      const pip = document.createElement("span");
      pip.className = "card-ace-pip";
      pip.textContent = card.suit;
      artwork.append(pip);
    } else if (card.order > 10) {
      const court = document.createElement("div");
      court.className = `court-portrait court-${card.rank.toLowerCase()}`;
      ["top", "bottom"].forEach((position) => {
        const figure = document.createElement("span");
        figure.className = `court-figure court-figure-${position}`;
        const crown = document.createElement("span");
        crown.className = "court-crown";
        crown.textContent = card.rank === "K" ? "♛" : card.rank === "Q" ? "♕" : "✦";
        const head = document.createElement("span");
        head.className = "court-head";
        const body = document.createElement("span");
        body.className = "court-body";
        figure.append(crown, head, body);
        court.append(figure);
      });
      const portraitRank = document.createElement("strong");
      portraitRank.textContent = card.rank;
      court.append(portraitRank);
      artwork.append(court);
    } else {
      pipPositions[card.order].forEach(([row, column]) => {
        const pip = document.createElement("span");
        pip.className = "card-pip";
        if (row > 3) pip.classList.add("is-inverted");
        pip.textContent = card.suit;
        pip.style.gridRow = `${row}`;
        pip.style.gridColumn = `${column}`;
        artwork.append(pip);
      });
    }

    face.append(artwork);
    return face;
  }

  function clearDiscardTimer() {
    window.clearInterval(discardTimerInterval);
    discardTimerInterval = null;
    discardTimerDeadline = null;
    elements.timer.hidden = true;
  }

  function updateDiscardTimer() {
    if (discardTimerDeadline === null) return;
    const secondsLeft = Math.max(0, Math.ceil((discardTimerDeadline - Date.now()) / 1000));
    elements.timer.textContent = `Auto-discard in ${secondsLeft}s`;
    if (secondsLeft === 0) {
      clearDiscardTimer();
      autoDiscardHighest();
    }
  }

  function startDiscardTimer() {
    clearDiscardTimer();
    if (
      state.turn !== 0 ||
      state.busy ||
      state.gameOver ||
      !(state.hasDrawn || state.openingTurn) ||
      players[0].hand.length === 0
    ) return;

    discardTimerDeadline = Date.now() + discardTimerSeconds * 1000;
    elements.timer.hidden = false;
    updateDiscardTimer();
    discardTimerInterval = window.setInterval(updateDiscardTimer, 250);
  }

  function randomInteger(maxExclusive) {
    const range = 0x100000000;
    const limit = range - (range % maxExclusive);
    const randomValue = new Uint32Array(1);
    do {
      window.crypto.getRandomValues(randomValue);
    } while (randomValue[0] >= limit);
    return randomValue[0] % maxExclusive;
  }

  function fisherYatesShuffle(cards) {
    for (let index = cards.length - 1; index > 0; index -= 1) {
      const swapIndex = randomInteger(index + 1);
      [cards[index], cards[swapIndex]] = [cards[swapIndex], cards[index]];
    }
    return cards;
  }

  function createDeck() {
    const deck = [];
    suits.forEach((suit) => {
      rankNames.forEach((rank, index) => {
        const order = index + 1;
        const points = order === 1 ? 1 : order > 10 ? 10 : order;
        deck.push({
          id: `${rank}${suit}`,
          rank,
          suit,
          order,
          points,
          red: suit === "♥" || suit === "♦",
        });
      });
    });

    return fisherYatesShuffle(deck);
  }

  function startRound() {
    state.generation += 1;
    const generation = state.generation;
    clearDiscardTimer();
    window.clearTimeout(dealTimeout);
    document.querySelectorAll(".card-flight").forEach((flight) => flight.remove());
    state.dealing = false;
    state.round += 1;
    state.selected.clear();
    state.hasDrawn = false;
    state.busy = true;
    state.gameOver = false;
    state.turn = 0;
    state.openingTurn = true;
    state.pendingDraw = null;
    const dealSource = cardFlightSource(elements.deckButton.querySelector(".stock-pile"));
    players.forEach((player) => {
      player.hand = [];
      player.melds = [];
      player.drawBlocked = false;
    });

    const deck = createDeck();
    players[0].hand = deck.splice(0, 13);
    players[1].hand = deck.splice(0, 12);
    players[2].hand = deck.splice(0, 12);
    state.stock = deck;
    state.discards = [state.stock.pop()];
    elements.banner.classList.remove("is-warning");
    elements.banner.textContent = "Shuffling and dealing…";
    elements.loading.hidden = false;
    render();
    dealTimeout = window.setTimeout(() => {
      if (generation !== state.generation || state.gameOver) return;
      elements.loading.hidden = true;
      state.dealing = true;
      elements.banner.textContent = "Opening turn — you have 13 cards. Expose melds or discard; drawing is not allowed.";
      render();
      let dealOrder = 0;
      const dealFlights = players.flatMap((player) =>
        player.hand.map((card) => {
          const target = player.id === "you" ? handCardElement(card) : playerCardBack(player);
          const flight = animateCardFlight(dealSource, target, card, false, dealOrder * 20);
          dealOrder += 1;
          return flight;
        }),
      );
      Promise.all(dealFlights).then(() => {
        if (generation !== state.generation || state.gameOver) return;
        state.dealing = false;
        state.busy = false;
        render();
        startDiscardTimer();
      });
    }, dealLoadingMilliseconds);
  }

  function currentPlayer() {
    return players[state.turn];
  }

  function deadwood(player) {
    return player.hand.reduce((total, card) => total + card.points, 0);
  }

  function isValidMeld(cards) {
    if (cards.length < 3) return false;

    if (cards.length <= 4 && cards.every((card) => card.rank === cards[0].rank)) {
      return new Set(cards.map((card) => card.suit)).size === cards.length;
    }

    const sorted = [...cards].sort((a, b) => a.order - b.order);
    return (
      sorted.length === cards.length &&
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

  function findMeldContaining(cards, requiredCardId) {
    return (
      meldCandidates(cards)
        .filter((candidate) => candidate.some((card) => card.id === requiredCardId))
        .sort((a, b) => b.length - a.length)[0] || null
    );
  }

  function canAddToMeld(card, meld) {
    if (meld.length < 4 && meld.every((member) => member.rank === meld[0].rank)) {
      return card.rank === meld[0].rank && !meld.some((member) => member.suit === card.suit);
    }
    if (!meld.every((member) => member.suit === meld[0].suit)) return false;
    const ranks = meld.map((member) => member.order);
    return card.suit === meld[0].suit && (card.order === Math.min(...ranks) - 1 || card.order === Math.max(...ranks) + 1);
  }

  function findLayoffTarget(card) {
    for (const player of players) {
      for (const meld of player.melds) {
        if (canAddToMeld(card, meld)) return { meld, owner: player };
      }
    }
    return null;
  }

  function cardElement(card, className, selectable) {
    const element = selectable ? document.createElement("button") : document.createElement("div");
    if (selectable) {
      element.dataset.cardId = card.id;
      element.type = "button";
      element.setAttribute("aria-pressed", state.selected.has(card.id) ? "true" : "false");
      element.setAttribute("aria-label", `${card.rank} of ${card.suit === "♠" ? "spades" : card.suit === "♥" ? "hearts" : card.suit === "♦" ? "diamonds" : "clubs"}`);
      element.disabled = state.busy || state.gameOver || state.turn !== 0;
      element.addEventListener("click", () => {
        if (state.selected.has(card.id)) state.selected.delete(card.id);
        else state.selected.add(card.id);
        render();
      });
    }
    element.className = `${className}${card.red ? " is-red" : ""}`;
    element.append(createCardFace(card));
    return element;
  }

  function renderMelds(player, container) {
    container.replaceChildren();
    if (player.melds.length === 0) {
      const empty = document.createElement("span");
      empty.className = "meld-empty";
      empty.textContent = "No melds yet";
      container.append(empty);
      return;
    }
    player.melds.forEach((meld) => {
      const group = document.createElement("div");
      group.className = "meld-group";
      meld.forEach((card) => group.append(cardElement(card, "meld-card", false)));
      container.append(group);
    });
  }

  function setStatus(element, player) {
    const isOpen = player.melds.length > 0;
    element.textContent = isOpen ? "Open" : "Closed";
    element.classList.toggle("is-open", isOpen);
  }

  function renderDiscard() {
    const card = state.discards[state.discards.length - 1];
    elements.discard.replaceChildren();
    elements.discard.classList.toggle("is-empty", !card);
    if (!card) {
      elements.discard.textContent = "—";
      elements.discardButton.setAttribute("aria-label", "Discard pile is empty");
      return;
    }
    elements.discard.append(cardElement(card, "discard-card-content", false));
    elements.discardButton.setAttribute(
      "aria-label",
      `Pick up ${card.rank} of ${card.suit} to immediately form a meld`,
    );
  }

  function canUseSelectedMeld() {
    const selectedCards = players[0].hand.filter((card) => state.selected.has(card.id));
    return isValidMeld(selectedCards);
  }

  function renderHand() {
    const player = players[0];
    const sorted = [...player.hand];
    if (state.sortBy === "rank") {
      sorted.sort((a, b) => a.order - b.order || suits.indexOf(a.suit) - suits.indexOf(b.suit));
    } else {
      sorted.sort((a, b) => suits.indexOf(a.suit) - suits.indexOf(b.suit) || a.order - b.order);
    }
    elements.hand.replaceChildren();
    sorted.forEach((card, index) => {
      const element = cardElement(card, `hand-card${state.dealing ? " is-dealing" : ""}`, true);
      if (state.dealing) element.style.setProperty("--deal-delay", `${index * 35}ms`);
      elements.hand.append(element);
    });
    elements.handCount.textContent = `(${player.hand.length} cards)`;
    elements.deadwood.textContent = deadwood(player);
  }

  function updateActions() {
    const yourTurn = state.turn === 0 && !state.busy && !state.gameOver;
    const selectedCards = players[0].hand.filter((card) => state.selected.has(card.id));
    const oneSelected = selectedCards.length === 1;
    const layoffAvailable = oneSelected && Boolean(findLayoffTarget(selectedCards[0]));
    const topDiscard = state.discards[state.discards.length - 1];

    const mayDraw = !state.openingTurn && !state.hasDrawn && players[0].hand.length < 13;
    const mayPlayActions = state.hasDrawn || state.openingTurn;

    elements.draw.disabled = !yourTurn || !mayDraw || state.stock.length === 0;
    elements.deckButton.disabled = !yourTurn || !mayDraw || state.stock.length === 0;
    elements.discardButton.disabled = !yourTurn || state.hasDrawn || state.openingTurn || !topDiscard;
    elements.meld.disabled = !yourTurn || !mayPlayActions || !canUseSelectedMeld();
    elements.layoff.disabled = !yourTurn || !mayPlayActions || !layoffAvailable;
    elements.discardAction.disabled = !yourTurn || !mayPlayActions || !oneSelected;
    elements.discardAction.title = oneSelected
      ? "Discard the selected card"
      : "Select exactly one card in your hand to discard";
    elements.callDraw.disabled = !yourTurn || players[0].melds.length === 0 || players[0].drawBlocked;
    elements.callDraw.title = players[0].drawBlocked
      ? "You cannot call Draw after an opponent laid off on your meld this turn."
      : "Call Draw while Open";
    elements.sortButton.disabled = state.busy || state.gameOver;
  }

  function render() {
    elements.roundLabel.textContent = `Round ${state.round} · ${difficultyNames[selectedDifficulty]}`;
    elements.stockCount.textContent = state.stock.length;
    elements.milaCount.textContent = players[1].hand.length;
    elements.ramonCount.textContent = players[2].hand.length;
    renderDiscard();
    renderHand();
    renderMelds(players[0], elements.youMelds);
    renderMelds(players[1], elements.milaMelds);
    renderMelds(players[2], elements.ramonMelds);
    setStatus(elements.youStatus, players[0]);
    setStatus(elements.milaStatus, players[1]);
    setStatus(elements.ramonStatus, players[2]);
    document.getElementById("mila-seat").classList.toggle("is-thinking", state.turn === 1 && state.busy);
    document.getElementById("ramon-seat").classList.toggle("is-thinking", state.turn === 2 && state.busy);
    elements.milaBack.classList.toggle("is-dealing", state.dealing);
    elements.ramonBack.classList.toggle("is-dealing", state.dealing);
    updateActions();
  }

  function setBanner(message, warning) {
    elements.banner.textContent = message;
    elements.banner.classList.toggle("is-warning", Boolean(warning));
  }

  function selectedCards() {
    return players[0].hand.filter((card) => state.selected.has(card.id));
  }

  function removeCards(player, cards) {
    const ids = new Set(cards.map((card) => card.id));
    player.hand = player.hand.filter((card) => !ids.has(card.id));
  }

  function finishRound(reason, winnerId) {
    if (state.gameOver) return;
    clearDiscardTimer();
    state.gameOver = true;
    state.busy = false;
    state.selected.clear();
    state.pendingDraw = null;
    closeModal(document.getElementById("modal-draw-fight"));
    const openedPlayers = players.filter((player) => player.melds.length > 0);
    const eligiblePlayers = openedPlayers.length > 0 ? openedPlayers : players;
    const sortedPlayers = [...eligiblePlayers].sort((a, b) => deadwood(a) - deadwood(b));
    const tied = !winnerId && sortedPlayers.length > 1 && deadwood(sortedPlayers[0]) === deadwood(sortedPlayers[1]);
    const winner = winnerId ? players.find((player) => player.id === winnerId) : tied ? null : sortedPlayers[0];

    if (reason === "tongits") {
      elements.resultTitle.textContent = `${winner.name} wins with Tongits!`;
      elements.resultCopy.textContent = `${winner.name} emptied their hand.`;
    } else if (reason === "draw") {
      elements.resultTitle.textContent = winner ? `${winner.name} wins the draw` : "The round is a tie";
      elements.resultCopy.textContent = "Lowest deadwood among Open players wins. Closed players are Sunog.";
    } else if (reason === "fight") {
      elements.resultTitle.textContent = winner ? `${winner.name} wins the Fight` : "The Fight is a tie";
      elements.resultCopy.textContent = "Eligible Open hands are compared. Closed players are Sunog.";
    } else {
      elements.resultTitle.textContent = winner ? `${winner.name} wins the round` : "The round is a tie";
      elements.resultCopy.textContent = openedPlayers.length
        ? "The stock is empty. Lowest deadwood among Open players wins; Closed players are Sunog."
        : "The stock is empty. The player with the lowest deadwood wins.";
    }

    renderScoreRows(elements.resultScores, [...players].sort((a, b) => deadwood(a) - deadwood(b)), reason !== "tongits");
    render();
    document.getElementById("modal-result").hidden = false;
  }

  function renderScoreRows(container, scorePlayers, markSunog = false) {
    container.replaceChildren();
    const hasOpenPlayer = scorePlayers.some((player) => player.melds.length > 0);
    scorePlayers.forEach((player) => {
      const row = document.createElement("div");
      row.className = "score-row";
      const name = document.createElement("span");
      const status = player.melds.length ? "Open" : markSunog && hasOpenPlayer ? "Sunog" : "Closed";
      name.textContent = `${player.name} · ${status}`;
      const score = document.createElement("strong");
      score.textContent = `${deadwood(player)} pts`;
      if (status === "Sunog") {
        name.classList.add("is-sunog");
        score.classList.add("sunog-score");
      }
      row.append(name, score);
      container.append(row);
    });
  }

  function shouldAiFight(challenger, caller) {
    if (challenger.melds.length === 0) return false;
    const difference = deadwood(challenger) - deadwood(caller);
    return difference <= (selectedDifficulty === "master" ? 8 : selectedDifficulty === "shark" ? 3 : 0);
  }

  function openDrawDialog(caller) {
    const isUserCaller = caller.id === "you";
    const challengers = players.filter(
      (player) => player.id !== caller.id && player.id !== "you" && shouldAiFight(player, caller),
    );
    state.pendingDraw = { callerId: caller.id, challengers };
    if (isUserCaller) {
      const openOpponents = players.filter((player) => player.id !== "you" && player.melds.length > 0);
      elements.drawCopy.textContent = challengers.length
        ? `${challengers.map((player) => player.name).join(" and ")} ${challengers.length === 1 ? "challenges" : "challenge"} your Draw. Reveal to compare eligible Open hands.`
        : openOpponents.length
          ? `${openOpponents.map((player) => player.name).join(" and ")} accept your Draw. Lowest eligible deadwood wins.`
          : "No opponent is Open to challenge. Reveal to score; Closed opponents are Sunog.";
    } else {
      elements.drawCopy.textContent = challengers.length
        ? `${caller.name} calls Draw. ${challengers.map((player) => player.name).join(" and ")} also challenge. Accept, or Fight if your hand is Open.`
        : `${caller.name} calls Draw. Accept, or Fight if your hand is Open. Closed players are Sunog.`;
    }
    document.getElementById("confirm-accept-draw").textContent = isUserCaller ? "Cancel Call" : "Accept Draw";
    document.getElementById("confirm-fight-btn").textContent = isUserCaller
      ? challengers.length
        ? "Resolve Fight"
        : "Resolve Draw"
      : "Fight";
    document.querySelector("#modal-draw-fight [data-close-modal]").hidden = isUserCaller;
    document.getElementById("confirm-accept-draw").hidden = isUserCaller;
    document.querySelector("#modal-draw-fight .modal-button-grid").classList.toggle("is-single", isUserCaller);
    document.getElementById("confirm-fight-btn").disabled =
      !isUserCaller && players[0].melds.length === 0;
    renderScoreRows(elements.drawScores, players, true);
    openModal("modal-draw-fight");
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2100);
  }

  function drawFromStock() {
    if (state.turn !== 0 || state.busy || state.gameOver || state.hasDrawn || state.openingTurn) return;
    if (players[0].hand.length >= 13) return;
    if (state.stock.length === 0) {
      finishRound("stock");
      return;
    }
    const sourceRect = cardFlightSource(elements.deckButton.querySelector(".stock-pile"));
    const card = state.stock.pop();
    players[0].hand.push(card);
    state.selected.clear();
    state.hasDrawn = true;
    setBanner(`Drew ${card.rank}${card.suit}. Drop a meld, lay off, or discard one card.`);
    render();
    void animateCardFlight(sourceRect, handCardElement(card), card);
    startDiscardTimer();
  }

  function pickUpDiscard() {
    if (state.turn !== 0 || state.busy || state.gameOver || state.hasDrawn || state.openingTurn) return;
    const top = state.discards[state.discards.length - 1];
    if (!top) return;
    const sourceRect = cardFlightSource(elements.discard);
    const meld = findMeldContaining([...players[0].hand, top], top.id);
    if (!meld) {
      setBanner(`You can pick up ${top.rank}${top.suit} only if it immediately forms a meld.`, true);
      return;
    }

    state.discards.pop();
    removeCards(players[0], meld);
    players[0].melds.push(meld);
    state.hasDrawn = true;
    state.selected.clear();
    if (players[0].hand.length === 0) {
      finishRound("tongits", "you");
      void animateCardFlight(sourceRect, elements.youMelds.lastElementChild, top, true);
      return;
    }
    setBanner(`Picked up ${top.rank}${top.suit} and exposed a meld. Discard one card to end your turn.`);
    render();
    void animateCardFlight(sourceRect, elements.youMelds.lastElementChild, top, true);
    startDiscardTimer();
  }

  function dropMeld() {
    const chosen = selectedCards();
    if (!(state.hasDrawn || state.openingTurn) || !isValidMeld(chosen)) return;
    const sourceRects = chosen.map((card) => cardFlightSource(handCardElement(card)));
    removeCards(players[0], chosen);
    players[0].melds.push(chosen);
    state.selected.clear();
    if (players[0].hand.length === 0) {
      finishRound("tongits", "you");
      chosen.forEach((card, index) => {
        void animateCardFlight(sourceRects[index], elements.youMelds.lastElementChild, card, true, index * 55);
      });
      return;
    }
    setBanner("Meld dropped. You may lay off another card or discard to end your turn.");
    render();
    chosen.forEach((card, index) => {
      void animateCardFlight(sourceRects[index], elements.youMelds.lastElementChild, card, true, index * 55);
    });
  }

  function layOff() {
    const [card] = selectedCards();
    if (!(state.hasDrawn || state.openingTurn) || !card) return;
    const target = findLayoffTarget(card);
    if (!target) return;
    const sourceRect = cardFlightSource(handCardElement(card));
    const meldIndex = target.owner.melds.indexOf(target.meld);
    target.meld.push(card);
    if (target.owner.id !== "you") target.owner.drawBlocked = true;
    removeCards(players[0], [card]);
    state.selected.clear();
    const meldContainer = target.owner.id === "you"
      ? elements.youMelds
      : target.owner.id === "mila"
        ? elements.milaMelds
        : elements.ramonMelds;
    if (players[0].hand.length === 0) {
      finishRound("tongits", "you");
      void animateCardFlight(sourceRect, meldContainer.children[meldIndex], card, true);
      return;
    }
    setBanner(`Laid off ${card.rank}${card.suit}. Discard one card to end your turn.`);
    render();
    void animateCardFlight(sourceRect, meldContainer.children[meldIndex], card, true);
  }

  function discardCard(card, automatic = false) {
    if (
      !(state.hasDrawn || state.openingTurn) ||
      !card ||
      !players[0].hand.some((handCard) => handCard.id === card.id) ||
      state.turn !== 0 ||
      state.busy
    ) return;
    clearDiscardTimer();
    const sourceElement = handCardElement(card);
    const sourceRect = cardFlightSource(sourceElement);
    removeCards(players[0], [card]);
    state.discards.push(card);
    state.selected.clear();
    state.hasDrawn = false;

    if (players[0].hand.length === 0) {
      finishRound("tongits", "you");
      void animateCardFlight(sourceRect, elements.discard, card, true);
      return;
    }
    players[0].drawBlocked = false;
    state.openingTurn = false;
    state.turn = 2;
    state.busy = true;
    if (automatic) showToast(`Timer expired — ${card.rank}${card.suit} was automatically discarded.`);
    setBanner(`You discarded ${card.rank}${card.suit}. Ramon is thinking…`);
    render();
    void animateCardFlight(sourceRect, elements.discard, card, true);
    void runAiTurns(state.generation);
  }

  function discardSelected() {
    const selected = selectedCards();
    if (selected.length !== 1) return;
    discardCard(selected[0]);
  }

  function autoDiscardHighest() {
    const highest = [...players[0].hand].sort(
      (a, b) => b.points - a.points || b.order - a.order,
    )[0];
    if (!highest) return;
    state.selected.clear();
    discardCard(highest, true);
  }

  function aiTakeDiscard(player) {
    const top = state.discards[state.discards.length - 1];
    if (!top) return false;
    const meld = findMeldContaining([...player.hand, top], top.id);
    if (!meld) return false;
    state.discards.pop();
    removeCards(player, meld);
    player.melds.push(meld);
    return true;
  }

  function aiDropMelds(player) {
    let dropped = false;
    while (true) {
      const candidates = meldCandidates(player.hand).sort((a, b) => b.length - a.length);
      const meld = candidates[0];
      if (!meld) return dropped;
      removeCards(player, meld);
      player.melds.push(meld);
      dropped = true;
    }
  }

  function aiLayOff(player) {
    let laidOff = false;
    let changed = true;
    while (changed) {
      changed = false;
      for (const card of [...player.hand]) {
        const target = findLayoffTarget(card);
        if (!target) continue;
        target.meld.push(card);
        if (target.owner.id !== player.id) target.owner.drawBlocked = true;
        removeCards(player, [card]);
        laidOff = true;
        changed = true;
        break;
      }
    }
    return laidOff;
  }

  function chooseAiDiscard(player) {
    return [...player.hand].sort((a, b) => discardScore(b, player) - discardScore(a, player))[0];
  }

  function discardScore(card, player) {
    const sameRank = player.hand.filter((other) => other.id !== card.id && other.rank === card.rank).length;
    const adjacent = player.hand.some(
      (other) => other.id !== card.id && other.suit === card.suit && Math.abs(other.order - card.order) <= 2,
    );
    return card.points - (sameRank ? aiProtection : 0) - (adjacent ? Math.ceil(aiProtection / 2) : 0);
  }

  async function aiPlay(player, generation) {
    const topDiscard = state.discards[state.discards.length - 1];
    const discardSource = cardFlightSource(elements.discard);
    const pickedUp = aiTakeDiscard(player);
    if (pickedUp) {
      render();
      const melds = player.id === "mila" ? elements.milaMelds : elements.ramonMelds;
      await animateCardFlight(discardSource, melds.lastElementChild, topDiscard, true);
    } else {
      if (state.stock.length === 0) {
        finishRound("stock");
        return;
      }
      const stockSource = cardFlightSource(elements.deckButton.querySelector(".stock-pile"));
      const card = state.stock.pop();
      player.hand.push(card);
      render();
      await animateCardFlight(stockSource, playerCardBack(player), card);
    }

    if (generation !== state.generation || state.gameOver) return;
    aiDropMelds(player);
    aiLayOff(player);
    if (player.hand.length === 0) {
      finishRound("tongits", player.id);
      return;
    }

    const discard = chooseAiDiscard(player);
    const sourceRect = cardFlightSource(playerCardBack(player));
    removeCards(player, [discard]);
    state.discards.push(discard);
    player.drawBlocked = false;
    render();
    await animateCardFlight(sourceRect, elements.discard, discard, true);
    if (generation !== state.generation || state.gameOver) return;
    if (player.hand.length === 0) finishRound("tongits", player.id);
  }

  function shouldAiCallDraw(player) {
    return (
      player.melds.length > 0 &&
      !player.drawBlocked &&
      deadwood(player) <= aiDrawThreshold
    );
  }

  function delay(milliseconds) {
    return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
  }

  async function runAiTurns(generation) {
    for (const index of [2, 1]) {
      if (generation !== state.generation || state.gameOver) return;
      state.turn = index;
      setBanner(`${players[index].name} is thinking…`);
      render();
      await delay(aiDelay);
      if (generation !== state.generation || state.gameOver) return;
      if (shouldAiCallDraw(players[index])) {
        state.busy = false;
        setBanner(`${players[index].name} calls Draw.`);
        render();
        openDrawDialog(players[index]);
        return;
      }
      await aiPlay(players[index], generation);
      if (generation !== state.generation || state.gameOver) return;
    }

    if (generation !== state.generation || state.gameOver) return;
    if (state.stock.length === 0) {
      finishRound("stock");
      return;
    }
    state.turn = 0;
    state.busy = false;
    state.selected.clear();
    setBanner(
      `Your turn — draw from stock or pick up ${state.discards[state.discards.length - 1]?.rank || ""}${state.discards[state.discards.length - 1]?.suit || ""}.${players[0].drawBlocked ? " Sapaw on your meld prevents calling Draw this turn." : ""}`,
    );
    render();
  }

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    modal.querySelector("button:not([hidden]):not(:disabled)")?.focus();
  }

  function closeModal(modal) {
    if (!modal) return;
    modal.hidden = true;
    if (!document.querySelector(".modal-backdrop:not([hidden])")) document.body.style.overflow = "";
  }

  function dismissModal(modal) {
    if (modal?.id === "modal-draw-fight" && state.pendingDraw) {
      finishRound(state.pendingDraw.challengers.length > 0 ? "fight" : "draw");
      return;
    }
    closeModal(modal);
  }

  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", () => dismissModal(button.closest(".modal-backdrop")));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) dismissModal(backdrop);
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const modal = document.querySelector(".modal-backdrop:not([hidden])");
    if (modal) dismissModal(modal);
  });

  elements.draw.addEventListener("click", drawFromStock);
  elements.deckButton.addEventListener("click", drawFromStock);
  elements.discardButton.addEventListener("click", pickUpDiscard);
  elements.meld.addEventListener("click", dropMeld);
  elements.layoff.addEventListener("click", layOff);
  elements.discardAction.addEventListener("click", discardSelected);
  elements.sortButton.addEventListener("click", () => {
    state.sortBy = state.sortBy === "rank" ? "suit" : "rank";
    elements.sortLabel.textContent = `Sort: ${state.sortBy === "rank" ? "Rank" : "Suit"}`;
    renderHand();
  });
  elements.callDraw.addEventListener("click", () => {
    if (state.turn !== 0 || players[0].melds.length === 0 || players[0].drawBlocked) return;
    openDrawDialog(players[0]);
  });
  document.getElementById("open-rules-btn").addEventListener("click", () => openModal("modal-rules"));
  document.getElementById("new-hand-btn").addEventListener("click", startRound);
  document.getElementById("deal-again-btn").addEventListener("click", () => {
    closeModal(document.getElementById("modal-result"));
    startRound();
  });
  document.getElementById("confirm-accept-draw").addEventListener("click", () => {
    if (!state.pendingDraw || state.pendingDraw.callerId === "you") return;
    const reason = state.pendingDraw.challengers.length > 0 ? "fight" : "draw";
    closeModal(document.getElementById("modal-draw-fight"));
    finishRound(reason);
  });
  document.getElementById("confirm-fight-btn").addEventListener("click", () => {
    const pendingDraw = state.pendingDraw;
    if (!pendingDraw) return;
    if (pendingDraw.callerId !== "you" && players[0].melds.length === 0) return;
    const isFight = pendingDraw.callerId !== "you" || pendingDraw.challengers.length > 0;
    closeModal(document.getElementById("modal-draw-fight"));
    finishRound(isFight ? "fight" : "draw");
  });

  startRound();
})();
