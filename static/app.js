/**
 * Family Coupon Board — Shared board codes + promo codes & card offers
 */

const BOARD_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]{1,22}[A-Z0-9]$/;

const state = {
  boardCode: "",
  q: "",
  category: "All",
  showUsed: false,
};

let searchTimer = null;

// Gate elements
const boardGate = document.getElementById("boardGate");
const boardApp = document.getElementById("boardApp");
const boardJoinForm = document.getElementById("boardJoinForm");
const boardCodeInput = document.getElementById("boardCodeInput");
const gateError = document.getElementById("gateError");
const generateBoardBtn = document.getElementById("generateBoardBtn");

// Header board-code controls
const activeBoardLabel = document.getElementById("activeBoardLabel");
const copyBoardCodeBtn = document.getElementById("copyBoardCodeBtn");
const copyBoardLinkBtn = document.getElementById("copyBoardLinkBtn");
const switchBoardBtn = document.getElementById("switchBoardBtn");

// Board elements
const activeGrid = document.getElementById("activeGrid");
const emptyBoard = document.getElementById("emptyBoard");
const emptyText = document.getElementById("emptyText");
const usedSection = document.getElementById("usedSection");
const usedGrid = document.getElementById("usedGrid");
const usedHeadingText = document.getElementById("usedHeadingText");
const usedChevron = document.getElementById("usedChevron");
const toggleUsedDrawer = document.getElementById("toggleUsedDrawer");

const jotForm = document.getElementById("jotForm");
const brandInput = document.getElementById("brandInput");
const codeInput = document.getElementById("codeInput");
const titleInput = document.getElementById("titleInput");
const authorInput = document.getElementById("authorInput");
const expiresInput = document.getElementById("expiresInput");
const formMsg = document.getElementById("formMsg");
const searchInput = document.getElementById("searchInput");
const catLinks = document.getElementById("catLinks");

// Restore saved family member name
const savedName = localStorage.getItem("family_coupon_name") || "";
if (savedName) {
  authorInput.value = savedName;
}

function normalizeBoardCode(raw) {
  return (raw || "").trim().toUpperCase().replace(/\s+/g, "-");
}

function escapeHtml(val) {
  const d = document.createElement("div");
  d.textContent = val ?? "";
  return d.innerHTML;
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand("copy");
    document.body.removeChild(t);
  }
}

function flashButtonLabel(btn, tempText) {
  const orig = btn.textContent;
  btn.textContent = tempText;
  setTimeout(() => {
    btn.textContent = orig;
  }, 1500);
}

function showGate(prefill = "") {
  boardApp.classList.add("hidden");
  boardGate.classList.remove("hidden");
  gateError.textContent = "";
  boardCodeInput.value = prefill;
  boardCodeInput.focus();
}

function enterBoard(rawCode) {
  const cleaned = normalizeBoardCode(rawCode);
  if (!BOARD_CODE_REGEX.test(cleaned)) {
    gateError.textContent = "Use 3–24 letters, numbers, or hyphens (e.g. HOME-482).";
    return false;
  }

  state.boardCode = cleaned;
  localStorage.setItem("family_board_code", cleaned);

  const url = new URL(window.location.href);
  url.searchParams.set("board", cleaned);
  window.history.replaceState({}, "", url.toString());

  activeBoardLabel.textContent = cleaned;
  boardGate.classList.add("hidden");
  boardApp.classList.remove("hidden");
  loadBoard();
  return true;
}

function formatShortDate(isoDate) {
  if (!isoDate) return null;
  const parts = isoDate.split("-");
  if (parts.length !== 3) return null;
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((dt - today) / 86400000);

  const label = dt.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  if (diffDays < 0) return { text: `expired ${label}`, soon: true };
  if (diffDays === 0) return { text: "expires today", soon: true };
  if (diffDays === 1) return { text: "expires tomorrow", soon: true };
  if (diffDays <= 3) return { text: `${diffDays}d left (${label})`, soon: true };
  return { text: `till ${label}`, soon: false };
}

function formatWhen(isoTimestamp) {
  if (!isoTimestamp) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(isoTimestamp).getTime()) / 60000));
  if (diffMin < 2) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "yesterday";
  return `${days}d ago`;
}

function renderCodeOrCardStrip(c) {
  if (c.has_code) {
    return `
      <div class="code-strip" data-action="copy" data-code="${escapeHtml(c.code)}" title="Click to copy code">
        <span class="code-value">${escapeHtml(c.code)}</span>
        <span class="copy-label">copy</span>
      </div>
    `;
  }

  const cardOwnerNote = c.submitted_by
    ? `Card / account offer — ask ${escapeHtml(c.submitted_by)}`
    : "Card / account offer (no promo code)";
  return `<div class="card-only-strip">${cardOwnerNote}</div>`;
}

function renderSlip(c) {
  const exp = formatShortDate(c.expires_at);
  const expiryHtml = exp
    ? `<span class="expiry-tag ${exp.soon ? "soon" : ""}">${escapeHtml(exp.text)}</span>`
    : "";

  const who = c.submitted_by ? `from ${escapeHtml(c.submitted_by)}` : "pinned";
  const when = formatWhen(c.created_at);
  const workedNote =
    c.worked_count > 0 && !c.is_inactive
      ? ` · <span class="worked-stamp">worked${c.worked_count > 1 ? ` (${c.worked_count})` : ""}</span>`
      : "";

  const actionsHtml = c.is_inactive
    ? `<button type="button" class="slip-btn" data-action="toggle-used" data-id="${c.id}">Put back</button>`
    : `
      <button type="button" class="slip-btn worked-action" data-action="worked" data-id="${c.id}" title="Confirm this worked">Worked</button>
      <button type="button" class="slip-btn used-action" data-action="toggle-used" data-id="${c.id}" title="Mark as used up">Mark used</button>
    `;

  return `
    <article class="clipping ${c.is_inactive ? "is-inactive" : ""}" data-id="${c.id}">
      <button type="button" class="delete-slip-btn" data-action="delete" data-id="${c.id}" title="Remove from board" aria-label="Remove from board">&times;</button>

      <div class="clipping-body">
        <div class="clipping-top">
          <h2 class="store-title">${escapeHtml(c.brand)}</h2>
          ${expiryHtml}
        </div>
        ${c.title ? `<p class="deal-line">${escapeHtml(c.title)}</p>` : ""}
        ${c.description ? `<p class="deal-extra">${escapeHtml(c.description)}</p>` : ""}
      </div>

      ${renderCodeOrCardStrip(c)}

      <div class="clipping-foot">
        <span class="byline">${who} · ${when}${workedNote}</span>
        <div class="slip-actions">${actionsHtml}</div>
      </div>
    </article>
  `;
}

async function loadBoard() {
  if (!state.boardCode) return;

  const params = new URLSearchParams({ board: state.boardCode });
  if (state.q) params.set("q", state.q);
  if (state.category !== "All") params.set("category", state.category);

  try {
    const res = await fetch(`/api/coupons?${params.toString()}`);
    if (!res.ok) throw new Error("Could not fetch");
    const { coupons } = await res.json();

    const active = coupons.filter((c) => !c.is_inactive);
    const inactive = coupons.filter((c) => c.is_inactive);

    activeGrid.innerHTML = active.map(renderSlip).join("");

    if (active.length === 0) {
      emptyText.textContent =
        state.q || state.category !== "All"
          ? "No matching offers on this board."
          : `Nothing pinned on board "${state.boardCode}" yet. Add a promo code or card offer above, and share "${state.boardCode}" with your family.`;
      emptyBoard.classList.remove("hidden");
    } else {
      emptyBoard.classList.add("hidden");
    }

    if (inactive.length > 0) {
      usedSection.classList.remove("hidden");
      usedHeadingText.textContent = `Already used / expired (${inactive.length})`;
      usedGrid.innerHTML = inactive.map(renderSlip).join("");
      usedGrid.classList.toggle("hidden", !state.showUsed);
      usedChevron.textContent = state.showUsed ? "hide" : "show";
    } else {
      usedSection.classList.add("hidden");
    }
  } catch {
    formMsg.textContent = "Could not load board — check your connection.";
  }
}

async function handleCopyStrip(stripEl) {
  const code = stripEl.dataset.code;
  const label = stripEl.querySelector(".copy-label");
  await copyToClipboard(code);

  stripEl.classList.add("copied");
  if (label) label.textContent = "copied!";
  setTimeout(() => {
    stripEl.classList.remove("copied");
    if (label) label.textContent = "copy";
  }, 1500);
}

async function handleSlipClick(e) {
  const copyEl = e.target.closest('[data-action="copy"]');
  if (copyEl) {
    handleCopyStrip(copyEl);
    return;
  }

  const btn = e.target.closest("[data-action]");
  if (!btn) return;

  const id = btn.dataset.id;
  const action = btn.dataset.action;
  const qs = `?board=${encodeURIComponent(state.boardCode)}`;

  if (action === "worked") {
    await fetch(`/api/coupons/${id}/worked${qs}`, { method: "POST" });
    loadBoard();
  } else if (action === "toggle-used") {
    await fetch(`/api/coupons/${id}/toggle-used${qs}`, { method: "POST" });
    loadBoard();
  } else if (action === "delete") {
    await fetch(`/api/coupons/${id}${qs}`, { method: "DELETE" });
    loadBoard();
  }
}

// Board Gate handlers
boardJoinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  enterBoard(boardCodeInput.value);
});

generateBoardBtn.addEventListener("click", async () => {
  gateError.textContent = "";
  try {
    const res = await fetch("/api/boards/generate", { method: "POST" });
    const data = await res.json();
    enterBoard(data.board_code);
  } catch {
    gateError.textContent = "Could not generate code — check if server is running.";
  }
});

// Board sharing & switching controls
copyBoardCodeBtn.addEventListener("click", async () => {
  await copyToClipboard(state.boardCode);
  flashButtonLabel(copyBoardCodeBtn, "copied!");
});

copyBoardLinkBtn.addEventListener("click", async () => {
  const shareUrl = `${window.location.origin}/?board=${encodeURIComponent(state.boardCode)}`;
  await copyToClipboard(shareUrl);
  flashButtonLabel(copyBoardLinkBtn, "link copied!");
});

switchBoardBtn.addEventListener("click", () => {
  showGate(state.boardCode);
});

// Clippings clicks
activeGrid.addEventListener("click", handleSlipClick);
usedGrid.addEventListener("click", handleSlipClick);

// Quick store fill buttons
document.querySelector(".quick-stores").addEventListener("click", (e) => {
  const btn = e.target.closest(".quick-store-btn");
  if (!btn) return;
  brandInput.value = btn.dataset.store;
  titleInput.focus();
});

// Pin new coupon / card offer
jotForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  formMsg.textContent = "";

  const brand = brandInput.value.trim();
  const title = titleInput.value.trim();
  const code = codeInput.value.trim();
  const submitted_by = authorInput.value.trim();
  const expires_at = expiresInput.value;

  if (!brand) {
    formMsg.textContent = "Add the store or app name first.";
    brandInput.focus();
    return;
  }
  if (!title && !code) {
    formMsg.textContent = "Write what the offer is (or enter a promo code).";
    titleInput.focus();
    return;
  }

  if (submitted_by) {
    localStorage.setItem("family_coupon_name", submitted_by);
  }

  const pinBtn = document.getElementById("pinBtn");
  pinBtn.disabled = true;

  try {
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        board_code: state.boardCode,
        brand,
        code,
        title,
        submitted_by,
        expires_at,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.detail || "Could not pin to board.");
    }

    brandInput.value = "";
    codeInput.value = "";
    titleInput.value = "";
    expiresInput.value = "";

    state.category = "All";
    state.q = "";
    searchInput.value = "";
    document.querySelectorAll(".cat-link").forEach((el) => {
      el.classList.toggle("active", el.dataset.cat === "All");
    });

    await loadBoard();
  } catch (err) {
    formMsg.textContent = err.message;
  } finally {
    pinBtn.disabled = false;
  }
});

// Category filter
catLinks.addEventListener("click", (e) => {
  const btn = e.target.closest(".cat-link");
  if (!btn) return;
  state.category = btn.dataset.cat;
  document.querySelectorAll(".cat-link").forEach((el) => {
    el.classList.toggle("active", el === btn);
  });
  loadBoard();
});

// Search
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.q = searchInput.value.trim();
    loadBoard();
  }, 160);
});

// Toggle used drawer
toggleUsedDrawer.addEventListener("click", () => {
  state.showUsed = !state.showUsed;
  toggleUsedDrawer.setAttribute("aria-expanded", String(state.showUsed));
  usedGrid.classList.toggle("hidden", !state.showUsed);
  usedChevron.textContent = state.showUsed ? "hide" : "show";
});

// Boot: check ?board=CODE in URL first, then saved localStorage code, else show gate
(function init() {
  const params = new URLSearchParams(window.location.search);
  const urlBoard = params.get("board");
  const storedBoard = localStorage.getItem("family_board_code");
  const initial = urlBoard || storedBoard;

  if (initial && enterBoard(initial)) {
    return;
  }
  showGate();
})();
