const STORAGE_KEY = "universal_tournament_state_v2";

 let state = {
  config: {
    tournamentName: "",
    gameName: "",
    format: "tournament", // "tournament" | "league" | "swiss" | "double_elim"
    recordMode: "winner_only", // "winner_only" | "score"
    allowDraw: false,
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    swissRoundsCount: 3,
    useSeedOrder: true, // ← ここを追加
    enableBracketReset: true, // ← ここを追加
  },
  entrants: [],
  tournamentRounds: [],
  standingsMatches: [],
  swissCurrentRound: 0,
  doubleElim: null,
};

const el = {
  displayTournamentTitle: document.getElementById("displayTournamentTitle"),
  displayGameTitle: document.getElementById("displayGameTitle"),
  tournamentName: document.getElementById("tournamentName"),
  gameName: document.getElementById("gameName"),
  formatSelect: document.getElementById("formatSelect"),
  recordModeSelect: document.getElementById("recordModeSelect"),
  allowDrawSelect: document.getElementById("allowDrawSelect"),
  swissRoundsConfig: document.getElementById("swissRoundsConfig"),
  swissRoundsCount: document.getElementById("swissRoundsCount"),
  swissHintText: document.getElementById("swissHintText"),
  pointsConfig: document.getElementById("pointsConfig"),
  winPoints: document.getElementById("winPoints"),
  drawPoints: document.getElementById("drawPoints"),
  lossPoints: document.getElementById("lossPoints"),
  participantsInput: document.getElementById("participantsInput"),
  shuffleBtn: document.getElementById("shuffleBtn"),
  generateBtn: document.getElementById("generateBtn"),
  boardSection: document.getElementById("boardSection"),
  boardTitle: document.getElementById("boardTitle"),
  tournamentView: document.getElementById("tournamentView"),
  standingsModeView: document.getElementById("standingsModeView"),
  nextSwissRoundBtn: document.getElementById("nextSwissRoundBtn"),
  standingsBody: document.querySelector("#standingsTable tbody"),
  matchesList: document.getElementById("matchesList"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
  importJsonInput: document.getElementById("importJsonInput"),
  resetAllBtn: document.getElementById("resetAllBtn"),
  useSeedOrder: document.getElementById("useSeedOrder"), // ← ここを追加
enableBracketReset: document.getElementById("enableBracketReset"), // ← 追加
  doubleElimConfig: document.getElementById("doubleElimConfig"), // ← 追加
};

init();

function init() {
  loadFromStorage();
  syncFormFromState();
  bindEvents();
  updateSwissHint();
  if (state.entrants.length >= 2) {
    renderBoard();
  }
}

function bindEvents() {
  el.formatSelect.addEventListener("change", () => {
    toggleFormatOptions();
  });

  el.participantsInput.addEventListener("input", () => {
    updateSwissHint();
    state.entrants = parseParticipants(el.participantsInput.value);
    saveToStorage();
  });

  el.shuffleBtn.addEventListener("click", () => {
    const list = parseParticipants(el.participantsInput.value);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    el.participantsInput.value = list.join("\n");
  });

  el.generateBtn.addEventListener("click", () => {
    const names = parseParticipants(el.participantsInput.value);
    if (names.length < 2) {
      alert("2名（または2チーム）以上入力してください。");
      return;
    }

    readConfigFromForm();
    state.entrants = names;

    if (state.config.format === "tournament") {
      state.tournamentRounds = buildTournament(names);
      state.standingsMatches = [];
      state.swissCurrentRound = 0;
      state.doubleElim = null;
    } else if (state.config.format === "league") {
      state.standingsMatches = buildLeague(names);
      state.tournamentRounds = [];
      state.swissCurrentRound = 0;
      state.doubleElim = null;
    } else if (state.config.format === "swiss") {
      state.tournamentRounds = [];
      state.standingsMatches = [];
      state.swissCurrentRound = 1;
      state.standingsMatches = buildSwissRound(names, 1, []);
      state.doubleElim = null;
    } else if (state.config.format === "double_elim") {
      state.doubleElim = buildDoubleElimination(names);
      state.tournamentRounds = [];
      state.standingsMatches = [];
      state.swissCurrentRound = 0;
      // ← ここで null に戻しているので消えてしまう
    }
    saveToStorage();
    renderBoard();
  });

  el.nextSwissRoundBtn.addEventListener("click", () => {
    if (state.config.format !== "swiss") return;

    const currentRoundMatches = state.standingsMatches.filter(
      (m) => m.round === state.swissCurrentRound
    );
    const hasUnfinished = currentRoundMatches.some((m) => !m.result);
    if (hasUnfinished) {
      alert("現在のラウンドの勝敗をすべて確定してから次のラウンドを生成してください。");
      return;
    }

    if (state.swissCurrentRound >= state.config.swissRoundsCount) {
      alert("設定されたラウンド数に到達しています。");
      return;
    }

    state.swissCurrentRound += 1;
    const nextMatches = buildSwissRound(
      state.entrants,
      state.swissCurrentRound,
      state.standingsMatches
    );
    state.standingsMatches.push(...nextMatches);

    saveToStorage();
    renderBoard();
  });

  el.exportJsonBtn.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.config.tournamentName || "tournament"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  el.importJsonInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        state = JSON.parse(reader.result);
        syncFormFromState();
        saveToStorage();
        renderBoard();
      } catch {
        alert("JSONファイルの読み込みに失敗しました。");
      }
    };
    reader.readAsText(file);
  });

  el.resetAllBtn.addEventListener("click", () => {
    if (!confirm("保存データをすべて初期化しますか？")) return;
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });
}

function parseParticipants(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function updateSwissHint() {
  const count = parseParticipants(el.participantsInput.value).length;
  if (count < 2) {
    el.swissHintText.textContent = "参加者数に応じた推奨ラウンド数を自動計算します";
    return;
  }
  const recommended = Math.max(1, Math.ceil(Math.log2(count)));
  el.swissHintText.textContent = `${count}名参加の場合の推奨ラウンド数：${recommended}ラウンド`;
}

function toggleFormatOptions() {
  const fmt = el.formatSelect.value;
  const usesStandings = fmt === "league" || fmt === "swiss";
  el.pointsConfig.classList.toggle("hidden", !usesStandings);
  el.swissRoundsConfig.classList.toggle("hidden", fmt !== "swiss");
  if (el.doubleElimConfig) {
    el.doubleElimConfig.classList.toggle("hidden", fmt !== "double_elim"); // ← 追加
  }
}

function readConfigFromForm() {
  state.config = {
    tournamentName: el.tournamentName.value.trim() || "汎用対戦表メーカー",
    gameName: el.gameName.value.trim() || "種目未設定",
    format: el.formatSelect.value,
    recordMode: el.recordModeSelect.value,
    allowDraw: el.allowDrawSelect.value === "true",
    winPoints: Number(el.winPoints.value) || 0,
    drawPoints: Number(el.drawPoints.value) || 0,
    lossPoints: Number(el.lossPoints.value) || 0,
    swissRoundsCount: Math.max(1, Number(el.swissRoundsCount.value) || 3),
    useSeedOrder: Boolean(el.useSeedOrder && el.useSeedOrder.checked), // ← ここを追加
    enableBracketReset: Boolean(el.enableBracketReset ? el.enableBracketReset.checked : true), // ← 追加
  };
}

function syncFormFromState() {
  el.tournamentName.value = state.config.tournamentName;
  el.gameName.value = state.config.gameName;
  el.formatSelect.value = state.config.format;
  el.recordModeSelect.value = state.config.recordMode;
  el.allowDrawSelect.value = String(state.config.allowDraw);
  el.winPoints.value = state.config.winPoints;
  el.drawPoints.value = state.config.drawPoints;
  el.lossPoints.value = state.config.lossPoints;
  el.swissRoundsCount.value = state.config.swissRoundsCount || 3;
  el.participantsInput.value = state.entrants.join("\n");
  if (el.useSeedOrder) {
    el.useSeedOrder.checked = state.config.useSeedOrder !== false; // ← ここを追加
    if (el.enableBracketReset) {
    el.enableBracketReset.checked = state.config.enableBracketReset !== false; // ← 追加
  }
  }
  toggleFormatOptions();
  updateHeader();
}

function updateHeader() {
  el.displayTournamentTitle.textContent = state.config.tournamentName || "汎用対戦表メーカー";
  el.displayGameTitle.textContent = state.config.gameName
    ? `ゲーム / 種目：${state.config.gameName}`
    : "あらゆるゲームに対応したトーナメント・リーグ・スイスドロー表";
}

// トーナメント生成
// トーナメント枠（size = 2^n）に対して、同率シード分散＋上位BYE優先で配置する
// トーナメント枠（size = 2^n）に対して、同率シード分散＋上位BYE優先で配置する
function arrangeSeededSlots(names, size, useSeedOrder) {
  const orderedNames = useSeedOrder
    ? parseParticipantsWithSeed(names.join("\n"))
    : [...names];

  if (!useSeedOrder) {
    const plainSlots = [];
    for (let i = 0; i < size; i++) {
      plainSlots.push(orderedNames[i] || "BYE");
    }
    return plainSlots;
  }

  const placedCount = Math.min(orderedNames.length, size);
  const byeCount = Math.max(0, size - placedCount);
  const seedSlotIndices = buildBracketSeedOrder(size);
  const slots = new Array(size).fill(null);

  // 1. 上位シード（seedSlotIndices の先頭から順）の「対戦相手枠」を優先的に BYE にする
  let byesAssigned = 0;
  for (let i = 0; i < seedSlotIndices.length && byesAssigned < byeCount; i++) {
    const seedSlot = seedSlotIndices[i];
    const partnerSlot = seedSlot % 2 === 0 ? seedSlot + 1 : seedSlot - 1;
    if (slots[partnerSlot] === null) {
      slots[partnerSlot] = "BYE";
      byesAssigned++;
    }
  }

  // まだ BYE が余っていれば、後ろの空き枠から BYE を入れる
  for (let idx = size - 1; idx >= 0 && byesAssigned < byeCount; idx--) {
    if (slots[idx] === null) {
      slots[idx] = "BYE";
      byesAssigned++;
    }
  }

  // 2. シード順（同率シードは入力順）で、まだ空いている枠に順番に配置する
  let nameIdx = 0;
  for (let i = 0; i < seedSlotIndices.length && nameIdx < placedCount; i++) {
    const targetSlot = seedSlotIndices[i];
    if (slots[targetSlot] === null) {
      slots[targetSlot] = orderedNames[nameIdx++];
    }
  }

  // 残りの空き枠があれば残りの参加者または BYE で埋める
  for (let idx = 0; idx < size; idx++) {
    if (slots[idx] === null) {
      slots[idx] = nameIdx < placedCount ? orderedNames[nameIdx++] : "BYE";
    }
  }

  return slots;
}

// リーグ戦生成（総当たり）
function buildLeague(names) {
  const matches = [];
  let id = 1;
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      matches.push({
        id: id++,
        round: 1,
        p1: names[i],
        p2: names[j],
        s1: "",
        s2: "",
        result: null,
        memo: "",
      });
    }
  }
  return matches;
}

// スイスドロー1ラウンド生成
function buildSwissRound(names, roundNum, previousMatches) {
  const statsMap = computeStats(names, previousMatches);
  const ranked = Object.values(statsMap).sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    return b.gf - b.ga - (a.gf - a.ga);
  });

  const playedPairs = new Set();
  previousMatches.forEach((m) => {
    if (m.p1 !== "BYE" && m.p2 !== "BYE") {
      playedPairs.add(`${m.p1}__${m.p2}`);
      playedPairs.add(`${m.p2}__${m.p1}`);
    }
  });

  const pool = ranked.map((r) => r.name);
  const created = [];
  let baseId = previousMatches.length + 1;

  // 奇数人数の場合は下位から未BYEの人にBYE付与
  if (pool.length % 2 === 1) {
    const byeIdx = pool.findIndex((name) => {
      return !previousMatches.some(
        (m) => (m.p1 === name && m.p2 === "BYE") || (m.p2 === name && m.p1 === "BYE")
      );
    });
    const chosenIdx = byeIdx >= 0 ? byeIdx : pool.length - 1;
    const byePlayer = pool.splice(chosenIdx, 1)[0];
    created.push({
      id: baseId++,
      round: roundNum,
      p1: byePlayer,
      p2: "BYE",
      s1: "",
      s2: "",
      result: "p1",
      memo: "不戦勝（BYE）",
    });
  }

  while (pool.length >= 2) {
    const p1 = pool.shift();
    // まだ対戦していない相手を優先して探す
    let oppIdx = pool.findIndex((cand) => !playedPairs.has(`${p1}__${cand}`));
    if (oppIdx === -1) oppIdx = 0;
    const p2 = pool.splice(oppIdx, 1)[0];

    created.push({
      id: baseId++,
      round: roundNum,
      p1,
      p2,
      s1: "",
      s2: "",
      result: null,
      memo: "",
    });
  }

  return created;
}

function renderBoard() {
  updateHeader();
  el.boardSection.classList.remove("hidden");

  const tournamentView = document.getElementById("tournamentView");
  const doubleElimView = document.getElementById("doubleElimView");

  if (state.config.format === "tournament") {
    el.boardTitle.textContent = "トーナメント表";
    tournamentView.classList.remove("hidden");
    doubleElimView.classList.add("hidden");
    el.standingsModeView.classList.add("hidden");
    el.nextSwissRoundBtn.classList.add("hidden");
    renderTournament();
  } else if (state.config.format === "double_elim") {
    el.boardTitle.textContent = "ダブルエリミネーション";
    tournamentView.classList.add("hidden");
    doubleElimView.classList.remove("hidden");
    el.standingsModeView.classList.add("hidden");
    el.nextSwissRoundBtn.classList.add("hidden");
    renderDoubleElimination();
  } else {
    el.boardTitle.textContent =
      state.config.format === "swiss"
        ? `スイスドロー（第${state.swissCurrentRound} / ${state.config.swissRoundsCount}ラウンド）`
        : "リーグ戦（総当たり）";
    tournamentView.classList.add("hidden");
    doubleElimView.classList.add("hidden");
    el.standingsModeView.classList.remove("hidden");
    el.nextSwissRoundBtn.classList.toggle("hidden", state.config.format !== "swiss");
    renderStandingsMode();
  }
}

function renderTournament() {
  el.tournamentView.innerHTML = "";
  const isScoreMode = state.config.recordMode === "score";

  state.tournamentRounds.forEach((matches, rIdx) => {
    const col = document.createElement("div");
    col.className = "round-col";

    const h3 = document.createElement("h3");
    h3.textContent = rIdx === state.tournamentRounds.length - 1 ? "決勝" : `${rIdx + 1}回戦`;
    col.appendChild(h3);

    matches.forEach((m, mIdx) => {
      const card = document.createElement("div");
      card.className = "match-card";
      if (mIdx % 2 === 0 && mIdx + 1 < matches.length) {
        card.classList.add("pair-top");
      }

      const meta = document.createElement("div");
      meta.className = "match-meta";
      meta.innerHTML = `<span>第${mIdx + 1}試合</span><span>${m.winner ? "終了" : "進行中"}</span>`;
      card.appendChild(meta);

      [
        { key: "p1", scoreKey: "s1" },
        { key: "p2", scoreKey: "s2" },
      ].forEach((side) => {
        const name = m[side.key];
        const row = document.createElement("div");
        row.className = "slot-row";
        if (m.winner === name && name !== "BYE" && name !== "未定") {
          row.classList.add("winner");
        }

        const label = document.createElement("span");
        label.textContent = name;
        row.appendChild(label);

        if (isScoreMode && name !== "BYE" && name !== "未定") {
          const input = document.createElement("input");
          input.type = "number";
          input.className = "score-input";
          input.value = m[side.scoreKey];
          input.addEventListener("click", (e) => e.stopPropagation());
          input.addEventListener("change", () => {
            m[side.scoreKey] = input.value;
            const n1 = Number(m.s1);
            const n2 = Number(m.s2);
            if (m.s1 !== "" && m.s2 !== "" && n1 !== n2) {
              setTournamentWinner(rIdx, mIdx, n1 > n2 ? m.p1 : m.p2);
            } else {
              saveToStorage();
            }
          });
          row.appendChild(input);
        }

        row.addEventListener("click", () => {
          if (name === "BYE" || name === "未定") return;
          setTournamentWinner(rIdx, mIdx, name);
        });

        card.appendChild(row);
      });

      const memoInput = document.createElement("input");
      memoInput.type = "text";
      memoInput.className = "memo-input";
      memoInput.placeholder = "メモ（キャラ・デッキ・コートなど）";
      memoInput.value = m.memo || "";
      memoInput.addEventListener("change", () => {
        m.memo = memoInput.value;
        saveToStorage();
      });
      card.appendChild(memoInput);

      col.appendChild(card);
    });

    el.tournamentView.appendChild(col);
  });
}

function setTournamentWinner(rIdx, mIdx, winnerName) {
  const match = state.tournamentRounds[rIdx][mIdx];
  match.winner = winnerName;

  if (rIdx + 1 < state.tournamentRounds.length) {
    const nextIdx = Math.floor(mIdx / 2);
    const nextMatch = state.tournamentRounds[rIdx + 1][nextIdx];
    if (mIdx % 2 === 0) {
      nextMatch.p1 = winnerName;
    } else {
      nextMatch.p2 = winnerName;
    }
    nextMatch.winner = null;
  }

  saveToStorage();
  renderTournament();
}

function renderStandingsMode() {
  const isScoreMode = state.config.recordMode === "score";
  el.matchesList.innerHTML = "";

  let lastRoundShown = null;

  state.standingsMatches.forEach((m) => {
    if (state.config.format === "swiss" && m.round !== lastRoundShown) {
      lastRoundShown = m.round;
      const rTitle = document.createElement("div");
      rTitle.className = "round-section-title";
      rTitle.textContent = `第${m.round}ラウンド`;
      el.matchesList.appendChild(rTitle);
    }

    const card = document.createElement("div");
    card.className = "league-match-card";

    const title = document.createElement("div");
    title.innerHTML = `<strong>#${m.id}:</strong> ${m.p1} vs ${m.p2}`;
    card.appendChild(title);

    if (m.p2 !== "BYE") {
      if (isScoreMode) {
        const scoreRow = document.createElement("div");
        scoreRow.style.marginTop = "8px";
        scoreRow.style.display = "flex";
        scoreRow.style.alignItems = "center";
        scoreRow.style.gap = "8px";

        const in1 = document.createElement("input");
        in1.type = "number";
        in1.className = "score-input";
        in1.value = m.s1;

        const in2 = document.createElement("input");
        in2.type = "number";
        in2.className = "score-input";
        in2.value = m.s2;

        const syncScore = () => {
          m.s1 = in1.value;
          m.s2 = in2.value;
          if (m.s1 !== "" && m.s2 !== "") {
            const n1 = Number(m.s1);
            const n2 = Number(m.s2);
            if (n1 > n2) m.result = "p1";
            else if (n2 > n1) m.result = "p2";
            else m.result = state.config.allowDraw ? "draw" : null;
          }
          saveToStorage();
          renderStandingsMode();
        };

        in1.addEventListener("change", syncScore);
        in2.addEventListener("change", syncScore);

        scoreRow.append(m.p1, in1, " - ", in2, m.p2);
        card.appendChild(scoreRow);
      }

      const actions = document.createElement("div");
      actions.className = "league-match-actions";

      const choices = [
        { key: "p1", label: `${m.p1} 勝` },
        { key: "p2", label: `${m.p2} 勝` },
      ];
      if (state.config.allowDraw) {
        choices.push({ key: "draw", label: "引き分け" });
      }
      choices.push({ key: null, label: "未確定" });

      choices.forEach((c) => {
        const btn = document.createElement("button");
        btn.className = "mini-btn" + (m.result === c.key ? " active" : "");
        btn.textContent = c.label;
        btn.addEventListener("click", () => {
          m.result = c.key;
          saveToStorage();
          renderStandingsMode();
        });
        actions.appendChild(btn);
      });

      card.appendChild(actions);
    }

    const memoInput = document.createElement("input");
    memoInput.type = "text";
    memoInput.className = "memo-input";
    memoInput.placeholder = "メモ（デッキ・ステージ・開始時間など）";
    memoInput.value = m.memo || "";
    memoInput.addEventListener("change", () => {
      m.memo = memoInput.value;
      saveToStorage();
    });
    card.appendChild(memoInput);

    el.matchesList.appendChild(card);
  });

  renderStandingsTable();
}

function computeStats(names, matches) {
  const stats = {};
  names.forEach((name) => {
    stats[name] = { name, played: 0, win: 0, draw: 0, loss: 0, gf: 0, ga: 0, pts: 0 };
  });

  matches.forEach((m) => {
    if (!m.result) return;
    const a = stats[m.p1];
    if (!a) return;

    if (m.p2 === "BYE") {
      a.played++;
      a.win++;
      a.pts += state.config.winPoints;
      return;
    }

    const b = stats[m.p2];
    if (!b) return;

    a.played++;
    b.played++;

    const s1 = Number(m.s1) || 0;
    const s2 = Number(m.s2) || 0;
    a.gf += s1;
    a.ga += s2;
    b.gf += s2;
    b.ga += s1;

    if (m.result === "p1") {
      a.win++;
      b.loss++;
      a.pts += state.config.winPoints;
      b.pts += state.config.lossPoints;
    } else if (m.result === "p2") {
      b.win++;
      a.loss++;
      b.pts += state.config.winPoints;
      a.pts += state.config.lossPoints;
    } else if (m.result === "draw") {
      a.draw++;
      b.draw++;
      a.pts += state.config.drawPoints;
      b.pts += state.config.drawPoints;
    }
  });

  return stats;
}

function renderStandingsTable() {
  const stats = computeStats(state.entrants, state.standingsMatches);

  const sorted = Object.values(stats).sort((x, y) => {
    if (y.pts !== x.pts) return y.pts - x.pts;
    const diffY = y.gf - y.ga;
    const diffX = x.gf - x.ga;
    if (diffY !== diffX) return diffY - diffX;
    return y.gf - x.gf;
  });

  el.standingsBody.innerHTML = "";
  sorted.forEach((row, idx) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td>${row.name}</td>
      <td>${row.played}</td>
      <td>${row.win}</td>
      <td>${row.draw}</td>
      <td>${row.loss}</td>
      <td>${row.gf}</td>
      <td>${row.ga}</td>
      <td>${row.gf - row.ga}</td>
      <td><strong>${row.pts}</strong></td>
    `;
    el.standingsBody.appendChild(tr);
  });
}

function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadFromStorage() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    state = JSON.parse(raw);
  } catch {
    // 無視
  }
}
function buildTournament(names) {
  const useSeedOrder = Boolean(state.config.useSeedOrder);
  const orderedSource = useSeedOrder
    ? parseParticipantsWithSeed(names.join("\n"))
    : [...names];

  let size = 2;
  while (size < orderedSource.length) {
    size *= 2;
  }

  const slots = arrangeSeededSlots(names, size, useSeedOrder);
  const totalRounds = Math.log2(size);
  const rounds = [];

  // 1回戦を生成
  const round1 = [];
  for (let i = 0; i < slots.length; i += 2) {
    const p1 = slots[i];
    const p2 = slots[i + 1];
    let winner = null;
    if (p1 === "BYE" && p2 !== "BYE") winner = p2;
    if (p2 === "BYE" && p1 !== "BYE") winner = p1;

    round1.push({
      id: `r1-m${i / 2 + 1}`,
      p1,
      p2,
      s1: "",
      s2: "",
      winner,
      memo: winner ? "不戦勝（BYE）" : "",
    });
  }
  rounds.push(round1);

  // 2回戦以降（決勝まで）を生成
  for (let r = 2; r <= totalRounds; r++) {
    const prevMatches = rounds[r - 2];
    const currentMatches = [];
    for (let m = 0; m < prevMatches.length; m += 2) {
      currentMatches.push({
        id: `r${r}-m${m / 2 + 1}`,
        p1: "未定",
        p2: "未定",
        s1: "",
        s2: "",
        winner: null,
        memo: "",
      });
    }
    rounds.push(currentMatches);
  }

  // 1回戦で BYE 勝ちが決まっている選手を2回戦へ反映
  round1.forEach((match, idx) => {
    if (match.winner && rounds[1]) {
      const nextMatch = rounds[1][Math.floor(idx / 2)];
      if (idx % 2 === 0) {
        nextMatch.p1 = match.winner;
      } else {
        nextMatch.p2 = match.winner;
      }
    }
  });

  return rounds;
}
// --- ダブルエリミネーション ---
function buildDoubleElimination(names) {
  let size = 4;
  while (size < names.length) size *= 2;

  const slots = arrangeSeededSlots(names, size, state.config.useSeedOrder !== false);

  const winners = [];
  let wrCurrent = [];
  for (let i = 0; i < slots.length; i += 2) {
    const p1 = slots[i];
    const p2 = slots[i + 1];
    let winner = null;
    let loser = null;
    if (p1 === "BYE" && p2 !== "BYE") {
      winner = p2;
      loser = "BYE";
    } else if (p2 === "BYE" && p1 !== "BYE") {
      winner = p1;
      loser = "BYE";
    }
    wrCurrent.push({ p1, p2, s1: "", s2: "", winner, loser, memo: "" });
  }
  winners.push(wrCurrent);

  while (wrCurrent.length > 1) {
    const next = [];
    for (let i = 0; i < wrCurrent.length; i += 2) {
      next.push({
        p1: wrCurrent[i].winner || "未定",
        p2: wrCurrent[i + 1].winner || "未定",
        s1: "",
        s2: "",
        winner: null,
        loser: null,
        memo: "",
      });
    }
    winners.push(next);
    wrCurrent = next;
  }

  const wRounds = winners.length;
  const lRoundsCount = Math.max(1, (wRounds - 1) * 2);
  const losers = [];

  for (let r = 0; r < lRoundsCount; r++) {
    const matchCount = Math.max(1, Math.floor(size / 4 / Math.pow(2, Math.floor(r / 2))));
    const roundMatches = [];
    for (let m = 0; m < matchCount; m++) {
      roundMatches.push({
        p1: "未定",
        p2: "未定",
        s1: "",
        s2: "",
        winner: null,
        loser: null,
        memo: "",
      });
    }
    losers.push(roundMatches);
  }

  winners[0].forEach((m, idx) => {
    if (m.loser === "BYE" && losers[0]) {
      const targetMatch = losers[0][Math.floor(idx / 2)];
      if (targetMatch) {
        if (idx % 2 === 0) targetMatch.p1 = "BYE";
        else targetMatch.p2 = "BYE";
      }
    }
  });

  const grandFinal = {
    p1: winners[wRounds - 1][0].winner || "未定",
    p2: "未定",
    s1: "",
    s2: "",
    winner: null,
    memo: "",
    resetMatch: {
      p1: "未定",
      p2: "未定",
      s1: "",
      s2: "",
      winner: null,
      memo: "",
    },
  };
  

  return { winners, losers, grandFinal };
}

function renderDoubleElimination() {
  const container = document.getElementById("doubleElimView");
  container.innerHTML = "";
  const de = state.doubleElim;
  if (!de) return;

  const wTitle = document.createElement("h3");
  wTitle.className = "de-section-title";
  wTitle.textContent = "ウィナーズブラケット（勝者側）";
  container.appendChild(wTitle);

  const wRow = document.createElement("div");
  wRow.className = "de-rounds-row";
  de.winners.forEach((matches, rIdx) => {
    wRow.appendChild(
      createDeRoundColumn(
        rIdx === de.winners.length - 1 ? "ウィナーズ決勝" : `WR${rIdx + 1}`,
        matches,
        (mIdx, sideKey) => handleDeSelect("winners", rIdx, mIdx, sideKey)
      )
    );
  });
  container.appendChild(wRow);

  const lTitle = document.createElement("h3");
  lTitle.className = "de-section-title losers";
  lTitle.textContent = "ルーザーズブラケット（敗者復活側）";
  container.appendChild(lTitle);

  const lRow = document.createElement("div");
  lRow.className = "de-rounds-row";
  de.losers.forEach((matches, rIdx) => {
    lRow.appendChild(
      createDeRoundColumn(
        rIdx === de.losers.length - 1 ? "ルーザーズ決勝" : `LR${rIdx + 1}`,
        matches,
        (mIdx, sideKey) => handleDeSelect("losers", rIdx, mIdx, sideKey)
      )
    );
  });
  container.appendChild(lRow);

  renderGrandFinalSection(container, de.grandFinal);
}

function createDeRoundColumn(titleText, matches, onSelectSide) {
  const col = document.createElement("div");
  col.className = "round-col";

  const h3 = document.createElement("h3");
  h3.textContent = titleText;
  col.appendChild(h3);

  matches.forEach((m, mIdx) => {
    const card = document.createElement("div");
    card.className = "match-card";

    const meta = document.createElement("div");
    meta.className = "match-meta";
    meta.innerHTML = `<span>#${mIdx + 1}</span><span class="de-badge">${m.winner ? "終了" : "進行中"}</span>`;
    card.appendChild(meta);

    ["p1", "p2"].forEach((key) => {
      const name = m[key];
      const row = document.createElement("div");
      row.className = "slot-row";
      if (m.winner === name && name !== "BYE" && name !== "未定") {
        row.classList.add("winner");
      }

      const label = document.createElement("span");
      label.textContent = name;
      row.appendChild(label);

      row.addEventListener("click", () => {
        if (name === "BYE" || name === "未定") return;
        onSelectSide(mIdx, key);
      });

      card.appendChild(row);
    });

    const memoInput = document.createElement("input");
    memoInput.type = "text";
    memoInput.className = "memo-input";
    memoInput.placeholder = "メモ";
    memoInput.value = m.memo || "";
    memoInput.addEventListener("change", () => {
      m.memo = memoInput.value;
      saveToStorage();
    });
    card.appendChild(memoInput);

    col.appendChild(card);
  });

  return col;
}

function handleDeSelect(bracketType, rIdx, mIdx, sideKey) {
  const de = state.doubleElim;
  const match =
    bracketType === "winners" ? de.winners[rIdx][mIdx] : de.losers[rIdx][mIdx];

  const winnerName = match[sideKey];
  const loserName = sideKey === "p1" ? match.p2 : match.p1;
  match.winner = winnerName;
  match.loser = loserName;

  if (bracketType === "winners") {
    if (rIdx + 1 < de.winners.length) {
      const nextMatch = de.winners[rIdx + 1][Math.floor(mIdx / 2)];
      if (mIdx % 2 === 0) nextMatch.p1 = winnerName;
      else nextMatch.p2 = winnerName;
      nextMatch.winner = null;
    } else {
      de.grandFinal.p1 = winnerName;
      de.grandFinal.winner = null;
    }

    if (loserName && loserName !== "BYE" && loserName !== "未定" && de.losers.length > 0) {
      const targetLRoundIdx = Math.min(de.losers.length - 1, rIdx === 0 ? 0 : rIdx * 2 - 1);
      const lMatches = de.losers[targetLRoundIdx];
      const targetMatch = lMatches[mIdx % lMatches.length];
      if (targetMatch) {
        if (targetMatch.p1 === "未定" || targetMatch.p1 === "BYE") {
          targetMatch.p1 = loserName;
        } else {
          targetMatch.p2 = loserName;
        }
        targetMatch.winner = null;
      }
    }
  } else {
    if (rIdx + 1 < de.losers.length) {
      const nextMatch = de.losers[rIdx + 1][Math.floor(mIdx / 2)];
      if (mIdx % 2 === 0) nextMatch.p1 = winnerName;
      else nextMatch.p2 = winnerName;
      nextMatch.winner = null;
    } else {
      de.grandFinal.p2 = winnerName;
      de.grandFinal.winner = null;
    }
  }

  saveToStorage();
  renderDoubleElimination();
}

// --- グランドファイナル＆リセット戦 ---
function renderGrandFinalSection(container, gf) {
  const gfTitle = document.createElement("h3");
  gfTitle.className = "de-section-title gf";
  gfTitle.textContent = "グランドファイナル（総合決勝）";
  container.appendChild(gfTitle);

  const note = document.createElement("div");
  note.className = "gf-status-note";
  const allowReset = state.config.enableBracketReset !== false;

  if (!gf.winner) {
    note.textContent = "GF1：ウィナーズ側勝利で優勝決定。ルーザーズ側勝利でリセット戦へ進みます。";
  } else if (gf.winner === gf.p1) {
    note.textContent = `優勝：${gf.winner}（ウィナーズ側がGF1で勝利）`;
  } else if (allowReset) {
    note.textContent = `GF1はルーザーズ側（${gf.winner}）が勝利！リセット戦（GF2）で最終決着をつけます。`;
  } else {
    note.textContent = `優勝：${gf.winner}（リセット戦なし設定のためGF1で決定）`;
  }
  container.appendChild(note);

  const gfRow = document.createElement("div");
  gfRow.className = "de-rounds-row";

  gfRow.appendChild(
    createDeRoundColumn("Grand Final (GF1)", [gf], (_mIdx, sideKey) =>
      handleGfSelect(sideKey)
    )
  );

  if (allowReset && gf.winner && gf.winner === gf.p2 && gf.resetMatch) {
    gfRow.appendChild(
      createDeRoundColumn("Bracket Reset (GF2)", [gf.resetMatch], (_mIdx, sideKey) =>
        handleGfResetSelect(sideKey)
      )
    );
  }

  container.appendChild(gfRow);
}

function handleGfSelect(sideKey) {
  const gf = state.doubleElim.grandFinal;
  const winnerName = gf[sideKey];
  if (!winnerName || winnerName === "未定" || winnerName === "BYE") return;

  gf.winner = winnerName;

  if (gf.resetMatch) {
    if (sideKey === "p2" && (state.config.enableBracketReset !== false)) {
      gf.resetMatch.p1 = gf.p1;
      gf.resetMatch.p2 = gf.p2;
      gf.resetMatch.winner = null;
    } else {
      gf.resetMatch.p1 = "未定";
      gf.resetMatch.p2 = "未定";
      gf.resetMatch.winner = null;
    }
  }

  saveToStorage();
  renderDoubleElimination();
}

function handleGfResetSelect(sideKey) {
  const gf = state.doubleElim.grandFinal;
  if (!gf.resetMatch) return;
  const winnerName = gf.resetMatch[sideKey];
  if (!winnerName || winnerName === "未定" || winnerName === "BYE") return;

  gf.resetMatch.winner = winnerName;
  saveToStorage();
  renderDoubleElimination();
}
// --- シード解析・初期配置 ---
// --- シード解析・同率対応・上位BYE優先配置 ---
function parseParticipantsWithSeed(text) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const parsed = lines.map((line, index) => {
    // 行頭の "1: 名前" / "1：名前" / "1. 名前" / "1 名前" を検出
    const match = line.match(/^(\d+)\s*[:：.\s]\s*(.+)$/);
    if (match) {
      return {
        name: match[2].trim(),
        explicitSeed: Number(match[1]),
        orderIndex: index,
      };
    }
    return {
      name: line,
      explicitSeed: null,
      orderIndex: index,
    };
  });

  // シード番号が小さい順（同率シードは入力順を維持）、シードなしは後ろに並べる
  parsed.sort((a, b) => {
    if (a.explicitSeed !== null && b.explicitSeed !== null) {
      if (a.explicitSeed !== b.explicitSeed) return a.explicitSeed - b.explicitSeed;
      return a.orderIndex - b.orderIndex;
    }
    if (a.explicitSeed !== null) return -1;
    if (b.explicitSeed !== null) return 1;
    return a.orderIndex - b.orderIndex;
  });

  return parsed.map((item) => item.name);
}

// トーナメント枠（size = 2^n）に対して、同率シード分散＋上位BYE優先で配置する
function arrangeSeededSlots(names, size, useSeedOrder) {
  const orderedNames = useSeedOrder
    ? parseParticipantsWithSeed(names.join("\n"))
    : [...names];

  if (!useSeedOrder) {
    const plainSlots = [];
    for (let i = 0; i < size; i++) {
      plainSlots.push(orderedNames[i] || "BYE");
    }
    return plainSlots;
  }

  // 1. ブラケット上のシード優先枠順（上下・左右に分散するインデックス順）を取得
  const seedSlotIndices = buildBracketSeedOrder(size);

  // 2. 参加者を上位から順番に分散枠へ配置
  const slots = new Array(size).fill(null);
  const placedCount = Math.min(orderedNames.length, size);

  for (let i = 0; i < placedCount; i++) {
    slots[seedSlotIndices[i]] = orderedNames[i];
  }

  // 3. 空き枠に BYE を入れる
  //    上位シード（seedSlotIndices の前半）の「対戦相手枠（ペアの相方）」から優先的に BYE にすると、
  //    上位シードが1回戦を不戦勝（BYE）で突破しやすくなる
  const byeCount = size - placedCount;
  let byesAssigned = 0;

  for (let i = 0; i < seedSlotIndices.length && byesAssigned < byeCount; i++) {
    const playerSlot = seedSlotIndices[i];
    const partnerSlot = playerSlot % 2 === 0 ? playerSlot + 1 : playerSlot - 1;
    if (slots[partnerSlot] === null) {
      slots[partnerSlot] = "BYE";
      byesAssigned++;
    }
  }

  // 残りの空き枠も BYE で埋める
  for (let idx = 0; idx < size; idx++) {
    if (slots[idx] === null) {
      slots[idx] = "BYE";
    }
  }

  return slots;
}

// 2の累乗サイズ（4, 8, 16...）に対し、上位シード同士が早期に当たらない枠順を作る
function buildBracketSeedOrder(size) {
  if (size <= 1) return [0];
  let order = [0, 1];
  let currentSize = 2;

  while (currentSize < size) {
    const nextSize = currentSize * 2;
    const nextOrder = [];
    for (let i = 0; i < order.length; i++) {
      nextOrder.push(order[i]);
      nextOrder.push(nextSize - 1 - order[i]);
    }
    order = nextOrder;
    currentSize = nextSize;
  }

  return order;
}

  

// トーナメント枠（size = 2^n）に対して、同率シード分散＋上位BYE優先で配置する
function arrangeSeededSlots(names, size, useSeedOrder) {
  const orderedNames = useSeedOrder
    ? parseParticipantsWithSeed(names.join("\n"))
    : [...names];

  if (!useSeedOrder) {
    const plainSlots = [];
    for (let i = 0; i < size; i++) {
      plainSlots.push(orderedNames[i] || "BYE");
    }
    return plainSlots;
  }

  const placedCount = Math.min(orderedNames.length, size);
  const byeCount = Math.max(0, size - placedCount);
  const seedSlotIndices = buildBracketSeedOrder(size);
  const slots = new Array(size).fill(null);

  // 1. 上位シード（seedSlotIndices の先頭から順）の「対戦相手枠」を優先的に BYE にする
  let byesAssigned = 0;
  for (let i = 0; i < seedSlotIndices.length && byesAssigned < byeCount; i++) {
    const seedSlot = seedSlotIndices[i];
    const partnerSlot = seedSlot % 2 === 0 ? seedSlot + 1 : seedSlot - 1;
    if (slots[partnerSlot] === null) {
      slots[partnerSlot] = "BYE";
      byesAssigned++;
    }
  }

  // まだ BYE が余っていれば、後ろの空き枠から BYE を入れる
  for (let idx = size - 1; idx >= 0 && byesAssigned < byeCount; idx--) {
    if (slots[idx] === null) {
      slots[idx] = "BYE";
      byesAssigned++;
    }
  }

  // 2. シード順（同率シードは入力順）で、まだ空いている枠に順番に配置する
  let nameIdx = 0;
  for (let i = 0; i < seedSlotIndices.length && nameIdx < placedCount; i++) {
    const targetSlot = seedSlotIndices[i];
    if (slots[targetSlot] === null) {
      slots[targetSlot] = orderedNames[nameIdx++];
    }
  }

  // 残りの空き枠があれば残りの参加者または BYE で埋める
  for (let idx = 0; idx < size; idx++) {
    if (slots[idx] === null) {
      slots[idx] = nameIdx < placedCount ? orderedNames[nameIdx++] : "BYE";
    }
  }

  return slots;
}

function buildBracketSeedOrder(size) {
  if (size === 1) return [0];
  let order = [0, 1];
  let currentSize = 2;
  while (currentSize < size) {
    const nextSize = currentSize * 2;
    const nextOrder = [];
    for (let i = 0; i < order.length; i++) {
      nextOrder.push(order[i]);
      nextOrder.push(nextSize - 1 - order[i]);
    }
    order = nextOrder;
    currentSize = nextSize;
  }
  return order;
}