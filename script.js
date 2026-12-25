(function () {
  const openButtons = document.querySelectorAll("[data-open-modal]");
  const closeButtons = document.querySelectorAll("[data-close-modal]");

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    const firstButton = modal.querySelector("button");
    if (firstButton) firstButton.focus();
  }

  function closeModal(modal) {
    modal.hidden = true;
    if (!document.querySelector(".modal-backdrop:not([hidden])")) {
      document.body.style.overflow = "";
    }
  }

  openButtons.forEach((button) => {
    button.addEventListener("click", () => openModal(button.dataset.openModal));
  });

  closeButtons.forEach((button) => {
    button.addEventListener("click", () => closeModal(button.closest(".modal-backdrop")));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openModalElement = document.querySelector(".modal-backdrop:not([hidden])");
    if (openModalElement) closeModal(openModalElement);
  });

  const tierDescriptions = {
    casual: "Relaxed pacing with helpful discard hints - ideal for warming up.",
    shark: "Opponents track discards, hold low cards for Fight, and sapaw your exposed runs.",
    master: "Aggressive bluffing, tight deadwood counting, and ruthless Hitpot defense.",
  };

  document.querySelectorAll(".ai-tier").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".ai-tier").forEach((tier) => {
        const selected = tier === button;
        tier.classList.toggle("is-selected", selected);
        tier.setAttribute("aria-checked", selected ? "true" : "false");
      });
      document.getElementById("ai-tier-description").textContent =
        tierDescriptions[button.dataset.aiTier];
    });
  });

  const toast = document.getElementById("toast");
  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 1800);
  }

  function openOnlineMode(mode, roomCode) {
    const name = document.getElementById("online-player-name").value.trim();
    if (!name) {
      showToast("Enter a display name first");
      document.getElementById("online-player-name").focus();
      return;
    }
    window.localStorage.setItem("tongits-player-name", name);
    const query = new URLSearchParams({ mode });
    if (roomCode) query.set("room", roomCode);
    window.location.href = `online.html?${query.toString()}`;
  }

  document.getElementById("online-player-name").value =
    window.localStorage.getItem("tongits-player-name") || "";
  document.getElementById("host-room-btn").addEventListener("click", () => openOnlineMode("host"));
  document.getElementById("quick-match-btn").addEventListener("click", () => openOnlineMode("quick"));
  document.getElementById("join-room-btn").addEventListener("click", () => {
    const code = document.getElementById("join-room-code").value.trim();
    if (!code) {
      showToast("Enter a room code to join");
      document.getElementById("join-room-code").focus();
      return;
    }
    openOnlineMode("join", code);
  });

  const tutorialDescriptions = {
    "1": "Dealer gets 13 cards; two players get 12. Aces = 1 pt, 2–10 = face value, J/Q/K = 10 pts. Lowest deadwood wins when the deck empties.",
    "2": "Lay down a valid Bahay (3–4 of a kind or 3+ sequential same-suit cards) so you are never caught Burned (Sunog).",
    "3": "Sapaw lets you lay off matching cards onto any opponent’s exposed Bahay, shedding points and blocking their Draw call.",
    "4": "Win by emptying your hand (Tongits), dealing a Bisaklat, calling Draw with lowest points, or winning a Fight challenge.",
  };

  document.querySelectorAll(".tutorial-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tutorial-tab").forEach((item) => {
        const selected = item === tab;
        item.classList.toggle("is-selected", selected);
        item.setAttribute("aria-selected", selected ? "true" : "false");
      });
      document.getElementById("tutorial-description").textContent =
        tutorialDescriptions[tab.dataset.tutorialTab];
    });
  });

  document.querySelectorAll(".setting-switch").forEach((switchButton) => {
    switchButton.addEventListener("click", (event) => {
      event.preventDefault();
      const next = switchButton.getAttribute("aria-checked") !== "true";
      switchButton.setAttribute("aria-checked", next ? "true" : "false");
      switchButton.classList.toggle("is-on", next);
    });
  });

  document.getElementById("deal-offline-confirm").addEventListener("click", () => {
    const difficulty = document.querySelector(".ai-tier[aria-checked='true']")?.dataset.aiTier || "shark";
    window.location.href = `offline.html?difficulty=${encodeURIComponent(difficulty)}`;
  });
})();
