const boardEl = document.getElementById("board");
const moveLogEl = document.getElementById("moveLog");
const modeLabelEl = document.getElementById("modeLabel");
const turnLabelEl = document.getElementById("turnLabel");
const statusLabelEl = document.getElementById("statusLabel");
const whiteCapturedEl = document.getElementById("whiteCaptured");
const blackCapturedEl = document.getElementById("blackCaptured");
const soundToggleEl = document.getElementById("soundToggle");
const autoPlayButtonEl = document.getElementById("autoPlayButton");
const pauseButtonEl = document.getElementById("pauseButton");
const newGameButtonEl = document.getElementById("newGameButton");
const swapSideButtonEl = document.getElementById("swapSideButton");
const modeButtons = [...document.querySelectorAll(".mode-button")];
const coordsTop = document.querySelector(".coords-top");
const coordsBottom = document.querySelector(".coords-bottom");
const coordsSides = [...document.querySelectorAll(".coords-side")];

const SIZE = 8;
const FILES = "ABCDEFGH".split("");
const RANKS = "87654321".split("");

const state = {
  board: [],
  currentPlayer: "white",
  selected: null,
  legalMoves: [],
  chainFrom: null,
  lastMove: null,
  winner: null,
  moveLog: [],
  captured: { white: 0, black: 0 },
  mode: "human-ai",
  humanColor: "white",
  ai: { white: false, black: true },
  autoPlay: false,
  soundEnabled: true,
  thinking: false
};

const audio = {
  context: null
};

function createInitialBoard() {
  const board = Array.from({ length: SIZE }, (_, row) =>
    Array.from({ length: SIZE }, (_, col) => {
      if ((row + col) % 2 === 0) return null;
      if (row < 3) return { color: "black", king: false };
      if (row > 4) return { color: "white", king: false };
      return null;
    })
  );
  return board;
}

function cloneBoard(board) {
  return board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}

function setMode(mode) {
  state.mode = mode;
  if (mode === "human-human") {
    state.ai = { white: false, black: false };
    state.autoPlay = false;
  } else if (mode === "human-ai") {
    state.ai = {
      white: state.humanColor !== "white",
      black: state.humanColor !== "black"
    };
    state.autoPlay = false;
  } else {
    state.ai = { white: true, black: true };
    state.autoPlay = true;
  }
  syncModeButtons();
}

function resetGame(keepMode = true) {
  state.board = createInitialBoard();
  state.currentPlayer = "white";
  state.selected = null;
  state.chainFrom = null;
  state.lastMove = null;
  state.winner = null;
  state.moveLog = [];
  state.captured = { white: 0, black: 0 };
  state.thinking = false;
  if (!keepMode) setMode("human-ai");
  computeLegalMoves();
  render();
  queueAiTurn();
}

function computeLegalMoves() {
  const allMoves = collectLegalMoves(state.board, state.currentPlayer, state.chainFrom);
  state.legalMoves = allMoves;
  if (allMoves.length === 0) {
    state.winner = otherColor(state.currentPlayer);
    state.autoPlay = false;
    state.thinking = false;
  }
}

function collectLegalMoves(board, color, forcePiece = null) {
  const captures = [];
  const steps = [];

  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const piece = board[row][col];
      if (!piece || piece.color !== color) continue;
      if (forcePiece && (forcePiece.row !== row || forcePiece.col !== col)) continue;
      const moves = getPieceMoves(board, row, col);
      captures.push(...moves.filter((move) => move.captures.length > 0));
      steps.push(...moves.filter((move) => move.captures.length === 0));
    }
  }

  return captures.length > 0 ? captures : steps;
}

function getPieceMoves(board, row, col) {
  const piece = board[row][col];
  if (!piece) return [];

  const directions = piece.king
    ? [[1, 1], [1, -1], [-1, 1], [-1, -1]]
    : piece.color === "white"
      ? [[-1, 1], [-1, -1]]
      : [[1, 1], [1, -1]];

  const captures = [];
  const steps = [];

  for (const [dr, dc] of directions) {
    const stepRow = row + dr;
    const stepCol = col + dc;
    const jumpRow = row + dr * 2;
    const jumpCol = col + dc * 2;

    if (isInside(stepRow, stepCol) && !board[stepRow][stepCol]) {
      steps.push({
        from: { row, col },
        to: { row: stepRow, col: stepCol },
        captures: []
      });
    }

    if (
      isInside(jumpRow, jumpCol) &&
      board[stepRow]?.[stepCol] &&
      board[stepRow][stepCol].color !== piece.color &&
      !board[jumpRow][jumpCol]
    ) {
      captures.push({
        from: { row, col },
        to: { row: jumpRow, col: jumpCol },
        captures: [{ row: stepRow, col: stepCol }]
      });
    }
  }

  return [...captures, ...steps];
}

function isInside(row, col) {
  return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
}

function otherColor(color) {
  return color === "white" ? "black" : "white";
}

function getMovesForSquare(row, col) {
  return state.legalMoves.filter((move) => move.from.row === row && move.from.col === col);
}

function handleCellClick(row, col) {
  if (state.winner || state.thinking) return;
  if (state.ai[state.currentPlayer]) return;

  const piece = state.board[row][col];
  const selectedMoves = state.selected ? getMovesForSquare(state.selected.row, state.selected.col) : [];
  const chosenMove = selectedMoves.find((move) => move.to.row === row && move.to.col === col);

  if (chosenMove) {
    applyMove(chosenMove);
    return;
  }

  if (piece && piece.color === state.currentPlayer) {
    const moves = getMovesForSquare(row, col);
    if (moves.length > 0) {
      state.selected = { row, col };
      playSound("select");
      render();
    }
  }
}

function applyMove(move) {
  const piece = state.board[move.from.row][move.from.col];
  if (!piece) return;
  const promotedThisTurn = !piece.king && shouldPromote(piece.color, move.to.row);

  state.board[move.from.row][move.from.col] = null;
  state.board[move.to.row][move.to.col] = piece;
  state.lastMove = move;

  if (move.captures.length > 0) {
    for (const capture of move.captures) {
      const capturedPiece = state.board[capture.row][capture.col];
      if (capturedPiece) {
        state.captured[capturedPiece.color] += 1;
      }
      state.board[capture.row][capture.col] = null;
    }
  }

  if (promotedThisTurn) {
    piece.king = true;
    playSound("king");
  } else {
    playSound(move.captures.length > 0 ? "capture" : "move");
  }

  const continuationMoves = move.captures.length > 0 && !promotedThisTurn
    ? collectLegalMoves(state.board, piece.color, move.to).filter((candidate) => candidate.captures.length > 0)
    : [];

  appendMoveLog(move, piece.king, move.captures.length > 0);

  if (continuationMoves.length > 0) {
    state.currentPlayer = piece.color;
    state.chainFrom = { ...move.to };
    state.selected = { ...move.to };
    state.legalMoves = continuationMoves;
  } else {
    state.currentPlayer = otherColor(state.currentPlayer);
    state.chainFrom = null;
    state.selected = null;
    computeLegalMoves();
  }

  render();
  queueAiTurn();
}

function shouldPromote(color, row) {
  return (color === "white" && row === 0) || (color === "black" && row === SIZE - 1);
}

function appendMoveLog(move, isKing, wasCapture) {
  const actor = state.currentPlayer === "white" ? "White" : "Black";
  const note = `${actor}: ${toSquare(move.from)} to ${toSquare(move.to)}${wasCapture ? " x" : ""}${isKing ? " crown" : ""}`;
  state.moveLog.unshift(note);
  state.moveLog = state.moveLog.slice(0, 18);
}

function toSquare({ row, col }) {
  return `${FILES[col]}${8 - row}`;
}

function renderCoords() {
  coordsTop.innerHTML = "";
  coordsBottom.innerHTML = "";
  coordsSides.forEach((side) => { side.innerHTML = ""; });

  FILES.forEach((file) => {
    const top = document.createElement("span");
    top.textContent = file;
    coordsTop.appendChild(top);

    const bottom = document.createElement("span");
    bottom.textContent = file;
    coordsBottom.appendChild(bottom);
  });

  coordsSides.forEach((side) => {
    RANKS.forEach((rank) => {
      const item = document.createElement("span");
      item.textContent = rank;
      side.appendChild(item);
    });
  });
}

function render() {
  renderCoords();
  boardEl.innerHTML = "";
  const movableSquares = new Set(state.legalMoves.map((move) => `${move.from.row}-${move.from.col}`));
  const destinationMap = new Map(
    state.selected
      ? getMovesForSquare(state.selected.row, state.selected.col).map((move) => [`${move.to.row}-${move.to.col}`, move.captures.length > 0])
      : []
  );

  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `cell ${(row + col) % 2 === 0 ? "light" : "dark"}`;
      const piece = state.board[row][col];
      const pieceText = piece ? `${piece.color}${piece.king ? " king" : " piece"}` : "empty square";
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `Square ${toSquare({ row, col })}, ${pieceText}`);
      cell.addEventListener("click", () => handleCellClick(row, col));

      const key = `${row}-${col}`;
      if (state.selected?.row === row && state.selected?.col === col) {
        cell.classList.add("is-selected");
      }
      if (movableSquares.has(key)) {
        cell.classList.add("is-clickable");
      }
      if (destinationMap.has(key)) {
        cell.classList.add(destinationMap.get(key) ? "is-capture" : "is-move");
      }
      if (
        state.lastMove &&
        ((state.lastMove.from.row === row && state.lastMove.from.col === col) ||
          (state.lastMove.to.row === row && state.lastMove.to.col === col))
      ) {
        cell.classList.add("is-last");
      }
      if (piece) {
        const pieceEl = document.createElement("div");
        pieceEl.className = `piece ${piece.color}${piece.king ? " king" : ""}`;
        if (piece.king) {
          const crown = document.createElement("span");
          crown.className = "crown";
          crown.textContent = "♛";
          pieceEl.appendChild(crown);
        }
        cell.appendChild(pieceEl);
      }

      boardEl.appendChild(cell);
    }
  }

  modeLabelEl.textContent = modeText();
  turnLabelEl.textContent = state.currentPlayer === "white" ? "White" : "Black";
  statusLabelEl.textContent = state.winner
    ? `${capitalize(state.winner)} wins`
    : state.chainFrom
      ? `${capitalize(state.currentPlayer)} must continue capture`
      : `${capitalize(state.currentPlayer)} to move`;
  whiteCapturedEl.textContent = String(state.captured.white);
  blackCapturedEl.textContent = String(state.captured.black);
  moveLogEl.innerHTML = "";
  state.moveLog.forEach((entry) => {
    const item = document.createElement("li");
    item.textContent = entry;
    moveLogEl.appendChild(item);
  });
  autoPlayButtonEl.textContent = state.autoPlay ? "Self-Play Running" : "Start Self-Play";
  pauseButtonEl.textContent = state.autoPlay ? "Pause" : "Paused";
  soundToggleEl.textContent = state.soundEnabled ? "Sound On" : "Sound Off";
  swapSideButtonEl.textContent = state.humanColor === "white" ? "Play as Black" : "Play as White";
}

function modeText() {
  if (state.mode === "human-human") return "Human vs Human";
  if (state.mode === "ai-ai") return "AI vs AI";
  return state.humanColor === "white" ? "Human vs AI" : "AI vs Human";
}

function syncModeButtons() {
  modeButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === state.mode);
  });
}

function capitalize(value) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function queueAiTurn() {
  if (state.winner) return;
  if (!state.ai[state.currentPlayer] || !state.autoPlay && state.mode !== "human-ai") return;

  state.thinking = true;
  window.setTimeout(() => {
    const move = chooseAiMove(state.board, state.currentPlayer);
    state.thinking = false;
    if (move) applyMove(move);
  }, 280);
}

function chooseAiMove(board, color) {
  const moves = collectLegalMoves(board, color);
  if (moves.length === 0) return null;

  const scored = moves.map((move) => {
    const nextBoard = simulateMove(board, move);
    const score = minimax(nextBoard, otherColor(color), 4, -Infinity, Infinity, color);
    return { move, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const bestScore = scored[0].score;
  const candidates = scored.filter((entry) => entry.score === bestScore);
  return candidates[Math.floor(Math.random() * candidates.length)].move;
}

function simulateMove(board, move) {
  const next = cloneBoard(board);
  const piece = { ...next[move.from.row][move.from.col] };
  const promotedThisTurn = !piece.king && shouldPromote(piece.color, move.to.row);
  next[move.from.row][move.from.col] = null;
  next[move.to.row][move.to.col] = piece;
  move.captures.forEach((capture) => {
    next[capture.row][capture.col] = null;
  });
  if (promotedThisTurn) {
    piece.king = true;
  }

  let activeColor = piece.color;
  let origin = { ...move.to };
  let currentBoard = next;

  while (move.captures.length > 0 && !promotedThisTurn) {
    const followUps = collectLegalMoves(currentBoard, activeColor, origin).filter((candidate) => candidate.captures.length > 0);
    if (followUps.length === 0) break;
    const bestFollow = followUps
      .map((candidate) => ({ candidate, score: heuristicAfterCapture(currentBoard, candidate, activeColor) }))
      .sort((a, b) => b.score - a.score)[0].candidate;
    const chained = cloneBoard(currentBoard);
    const chainedPiece = { ...chained[bestFollow.from.row][bestFollow.from.col] };
    chained[bestFollow.from.row][bestFollow.from.col] = null;
    chained[bestFollow.to.row][bestFollow.to.col] = chainedPiece;
    bestFollow.captures.forEach((capture) => {
      chained[capture.row][capture.col] = null;
    });
    if (!chainedPiece.king && shouldPromote(chainedPiece.color, bestFollow.to.row)) {
      chainedPiece.king = true;
    }
    currentBoard = chained;
    origin = { ...bestFollow.to };
  }

  return currentBoard;
}

function heuristicAfterCapture(board, move, color) {
  const next = cloneBoard(board);
  const piece = { ...next[move.from.row][move.from.col] };
  next[move.from.row][move.from.col] = null;
  next[move.to.row][move.to.col] = piece;
  move.captures.forEach((capture) => {
    next[capture.row][capture.col] = null;
  });
  return evaluateBoard(next, color);
}

function minimax(board, current, depth, alpha, beta, maximizingColor) {
  const moves = collectLegalMoves(board, current);
  if (depth === 0 || moves.length === 0) {
    if (moves.length === 0) {
      return current === maximizingColor ? -999 : 999;
    }
    return evaluateBoard(board, maximizingColor);
  }

  if (current === maximizingColor) {
    let best = -Infinity;
    for (const move of moves) {
      const score = minimax(simulateMove(board, move), otherColor(current), depth - 1, alpha, beta, maximizingColor);
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    const score = minimax(simulateMove(board, move), otherColor(current), depth - 1, alpha, beta, maximizingColor);
    best = Math.min(best, score);
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

function evaluateBoard(board, color) {
  let score = 0;
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      const piece = board[row][col];
      if (!piece) continue;
      const value = piece.king ? 3.4 : 1.8;
      const advance = piece.color === "white" ? (7 - row) * 0.08 : row * 0.08;
      const center = (3.5 - Math.abs(3.5 - col)) * 0.06;
      const pieceScore = value + advance + center;
      score += piece.color === color ? pieceScore : -pieceScore;
    }
  }
  score += (collectLegalMoves(board, color).length - collectLegalMoves(board, otherColor(color)).length) * 0.12;
  return Number(score.toFixed(3));
}

function ensureAudio() {
  if (!state.soundEnabled) return null;
  if (!audio.context) {
    audio.context = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audio.context.state === "suspended") {
    audio.context.resume();
  }
  return audio.context;
}

function playSound(type) {
  const ctx = ensureAudio();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  const presets = {
    move: { start: 320, end: 220, length: 0.08, volume: 0.035, wave: "triangle" },
    capture: { start: 180, end: 96, length: 0.15, volume: 0.055, wave: "sawtooth" },
    king: { start: 420, end: 660, length: 0.22, volume: 0.045, wave: "sine" },
    select: { start: 540, end: 580, length: 0.05, volume: 0.025, wave: "triangle" }
  };
  const preset = presets[type];

  osc.type = preset.wave;
  osc.frequency.setValueAtTime(preset.start, now);
  osc.frequency.exponentialRampToValueAtTime(preset.end, now + preset.length);
  gain.gain.setValueAtTime(preset.volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + preset.length);
  osc.start(now);
  osc.stop(now + preset.length);
}

modeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setMode(button.dataset.mode);
    resetGame(true);
  });
});

swapSideButtonEl.addEventListener("click", () => {
  state.humanColor = state.humanColor === "white" ? "black" : "white";
  if (state.mode === "human-ai") {
    state.ai = {
      white: state.humanColor !== "white",
      black: state.humanColor !== "black"
    };
  }
  resetGame(true);
});

newGameButtonEl.addEventListener("click", () => {
  resetGame(true);
});

autoPlayButtonEl.addEventListener("click", () => {
  state.autoPlay = true;
  if (state.mode !== "ai-ai") {
    state.mode = "ai-ai";
    state.ai = { white: true, black: true };
    syncModeButtons();
  }
  render();
  queueAiTurn();
});

pauseButtonEl.addEventListener("click", () => {
  state.autoPlay = false;
  render();
});

soundToggleEl.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  render();
});

document.addEventListener("pointerdown", () => {
  ensureAudio();
}, { once: true });

setMode("human-ai");
resetGame(true);
