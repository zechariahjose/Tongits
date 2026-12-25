(() => {
  const suitClasses = {
    "♠": "s",
    "♥": "h",
    "♦": "d",
    "♣": "c",
  };
  const pipPositions = {
    2: [[50, 20], [50, 80]],
    3: [[50, 20], [50, 50], [50, 80]],
    4: [[35, 20], [65, 20], [35, 80], [65, 80]],
    5: [[35, 20], [65, 20], [50, 50], [35, 80], [65, 80]],
    6: [[35, 20], [65, 20], [35, 50], [65, 50], [35, 80], [65, 80]],
    7: [[35, 20], [65, 20], [35, 50], [65, 50], [35, 80], [65, 80], [50, 35]],
    8: [[35, 20], [65, 20], [35, 40], [65, 40], [35, 60], [65, 60], [35, 80], [65, 80]],
    9: [[35, 20], [65, 20], [35, 40], [65, 40], [35, 60], [65, 60], [35, 80], [65, 80], [50, 50]],
    10: [[35, 20], [65, 20], [35, 40], [65, 40], [35, 60], [65, 60], [35, 80], [65, 80], [50, 30], [50, 70]],
  };

  function suitSymbol(suit, extraClass = "") {
    const symbol = document.createElement("i");
    symbol.className = `card-suit-shape suit-${suitClasses[suit]} ${extraClass}`.trim();
    symbol.setAttribute("aria-hidden", "true");
    return symbol;
  }

  function createIndex(card, position) {
    const index = document.createElement("span");
    index.className = `card-index card-index-${position}`;

    const rank = document.createElement("span");
    rank.className = "card-rank";
    rank.textContent = card.rank;

    index.append(rank, suitSymbol(card.suit, "card-index-suit"));
    return index;
  }

  function createFace(card) {
    const face = document.createElement("div");
    face.className = "card-face";
    face.setAttribute("aria-hidden", "true");
    face.append(createIndex(card, "top"));

    const isAce = card.order === 1;
    const isCourt = card.order > 10;
    const artwork = document.createElement("div");
    artwork.className = `card-art card-art-${isAce ? "ace" : isCourt ? "court" : "pip"}`;

    if (isAce) {
      artwork.append(suitSymbol(card.suit, "card-ace-pip"));
    } else if (isCourt) {
      const portrait = document.createElement("div");
      portrait.className = `court-portrait court-${card.rank.toLowerCase()}`;

      const crown = document.createElement("span");
      crown.className = "court-crown";
      crown.setAttribute("aria-hidden", "true");

      const rank = document.createElement("strong");
      rank.textContent = card.rank;

      portrait.append(crown, rank, suitSymbol(card.suit, "court-suit"));
      artwork.append(portrait);
    } else {
      pipPositions[card.order].forEach(([x, y]) => {
        const pip = suitSymbol(card.suit, `card-pip${y > 50 ? " is-inverted" : ""}`);
        pip.style.left = `${x}%`;
        pip.style.top = `${y}%`;
        artwork.append(pip);
      });
    }

    face.append(artwork, createIndex(card, "bottom"));
    return face;
  }

  window.TongitsCardRenderer = { createFace };
})();
