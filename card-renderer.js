(() => {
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

  function createFace(card) {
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
        pip.className = `card-pip${row > 3 ? " is-inverted" : ""}`;
        pip.textContent = card.suit;
        pip.style.gridRow = `${row}`;
        pip.style.gridColumn = `${column}`;
        artwork.append(pip);
      });
    }

    face.append(artwork);
    return face;
  }

  window.TongitsCardRenderer = { createFace };
})();
