chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'get_fen') {
    try {
      const fen = extractFEN(request.turn);
      sendResponse({ fen: fen });
    } catch (e) {
      sendResponse({ error: e.message });
    }
    return true;
  }

  if (request.type === 'chess_move') {
    handleChessMove(request.from, request.to, request.promo || null)
      .then(() => sendResponse({ success: true }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }
});

const PIECE_CHAR_MAP = {
  wp: 'P', wn: 'N', wb: 'B', wr: 'R', wq: 'Q', wk: 'K',
  bp: 'p', bn: 'n', bb: 'b', br: 'r', bq: 'q', bk: 'k'
};

function getMainBoard() {
  const boards = Array.from(document.querySelectorAll('chess-board, wc-chess-board, .board, #board-single'));
  if (boards.length === 0) {
    throw new Error("No chess board found. Make sure you are on chess.com and a game has started.");
  }
  return boards.reduce(
    (max, b) => (b.getBoundingClientRect().width > max.getBoundingClientRect().width ? b : max),
    boards[0]
  );
}

function getBoardColor(board) {
  return board.classList.contains('flipped') ? 'b' : 'w';
}

function extractFEN(turn) {
  const board = getMainBoard();
  const pieces = board.querySelectorAll('.piece');
  if (pieces.length === 0) throw new Error("No chess pieces found.");

  const isFlipped = board.classList.contains('flipped');
  const activeTurn = turn || getBoardColor(board);
  const boardRect = board.getBoundingClientRect();
  if (boardRect.width === 0 || boardRect.height === 0) {
    throw new Error("Chess board is not visible.");
  }
  const sqW = boardRect.width / 8;
  const sqH = boardRect.height / 8;

  const boardArr = Array(8).fill(null).map(() => Array(8).fill(null));

  pieces.forEach(p => {
    const pRect = p.getBoundingClientRect();
    if (pRect.width === 0 || pRect.height === 0) return;

    let pieceType = '';
    p.classList.forEach(c => {
      if (PIECE_CHAR_MAP[c]) pieceType = c;
    });
    if (!pieceType) return;

    const pX = pRect.left + pRect.width / 2;
    const pY = pRect.top + pRect.height / 2;

    let visualX = Math.floor((pX - boardRect.left) / sqW);
    let visualY = Math.floor((pY - boardRect.top) / sqH);

    visualX = Math.max(0, Math.min(7, visualX));
    visualY = Math.max(0, Math.min(7, visualY));

    const fenRow = isFlipped ? 7 - visualY : visualY;
    const fenCol = isFlipped ? 7 - visualX : visualX;

    boardArr[fenRow][fenCol] = PIECE_CHAR_MAP[pieceType];
  });

  let fen = '';
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      if (boardArr[r][f] === null) {
        empty++;
      } else {
        if (empty > 0) {
          fen += empty;
          empty = 0;
        }
        fen += boardArr[r][f];
      }
    }
    if (empty > 0) fen += empty;
    if (r < 7) fen += '/';
  }

  if (fen === '8/8/8/8/8/8/8/8') {
    throw new Error("Could not detect piece positions. Please ensure the board is visible on screen.");
  }

  let castling = '';
  if (boardArr[7][4] === 'K') {
    if (boardArr[7][7] === 'R') castling += 'K';
    if (boardArr[7][0] === 'R') castling += 'Q';
  }
  if (boardArr[0][4] === 'k') {
    if (boardArr[0][7] === 'r') castling += 'k';
    if (boardArr[0][0] === 'r') castling += 'q';
  }
  if (castling === '') castling = '-';

  return fen + ` ${activeTurn} ${castling} - 0 1`;
}

function simulateClick(x, y) {
  const indicator = document.createElement('div');
  indicator.style.position = 'fixed';
  indicator.style.left = `${x - 10}px`;
  indicator.style.top = `${y - 10}px`;
  indicator.style.width = '20px';
  indicator.style.height = '20px';
  indicator.style.backgroundColor = 'rgba(0, 255, 0, 0.7)';
  indicator.style.border = '2px solid black';
  indicator.style.borderRadius = '50%';
  indicator.style.zIndex = '2147483647';
  indicator.style.pointerEvents = 'none';
  document.body.appendChild(indicator);
  setTimeout(() => indicator.remove(), 1000);

  const element = document.elementFromPoint(x, y);
  if (element) {
    const eventOpts = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y };
    element.dispatchEvent(new MouseEvent('pointerdown', eventOpts));
    element.dispatchEvent(new MouseEvent('mousedown', eventOpts));
    element.dispatchEvent(new MouseEvent('pointerup', eventOpts));
    element.dispatchEvent(new MouseEvent('mouseup', eventOpts));
    element.dispatchEvent(new MouseEvent('click', eventOpts));
  }
}

async function handleChessMove(from, to, promo = null) {
  from = from.toLowerCase();
  to = to.toLowerCase();

  const board = getMainBoard();
  const isFlipped = board.classList.contains('flipped');
  const myColor = getBoardColor(board);
  const rect = board.getBoundingClientRect();
  const squareWidth = rect.width / 8;
  const squareHeight = rect.height / 8;

  function getSquareCoords(sq) {
    const file = sq.charCodeAt(0) - 97;
    const rank = parseInt(sq[1], 10) - 1;

    const xIndex = isFlipped ? 7 - file : file;
    const yIndex = isFlipped ? rank : 7 - rank;

    return {
      x: rect.left + (xIndex * squareWidth) + (squareWidth / 2),
      y: rect.top + (yIndex * squareHeight) + (squareHeight / 2)
    };
  }

  const fromCoords = getSquareCoords(from);
  const toCoords = getSquareCoords(to);

  simulateClick(fromCoords.x, fromCoords.y);

  await new Promise(resolve => {
    setTimeout(() => {
      simulateClick(toCoords.x, toCoords.y);
      resolve();
    }, 150);
  });

  if (promo) {
    await new Promise(resolve => {
      setTimeout(() => {
        const promoChar = promo.toLowerCase();
        const promoEl =
          document.querySelector(`.promotion-piece.${myColor}${promoChar}`) ||
          document.querySelector(`.promotion-window .${myColor}${promoChar}`);
        if (promoEl) {
          const pRect = promoEl.getBoundingClientRect();
          if (pRect.width > 0 && pRect.height > 0) {
            simulateClick(pRect.left + pRect.width / 2, pRect.top + pRect.height / 2);
          }
        }
        resolve();
      }, 220);
    });
  }
}

// ==== AUTO-PLAY & CLOCK SYNC LOGIC ====
let isAutoPlay = false;
let syncClock = true;
let isThinking = false;
let lastFen = '';

chrome.storage.local.get(['autoPlay', 'syncClock'], (res) => {
  if (res.autoPlay !== undefined) isAutoPlay = res.autoPlay;
  if (res.syncClock !== undefined) syncClock = res.syncClock;
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.autoPlay) isAutoPlay = changes.autoPlay.newValue;
  if (changes.syncClock) syncClock = changes.syncClock.newValue;
});

function isClockActive(clockEl) {
  if (!clockEl) return false;
  return (
    clockEl.classList.contains('clock-player-turn') ||
    clockEl.classList.contains('active') ||
    clockEl.classList.contains('clock-active')
  );
}

// Robust Clock Parser (supports mm:ss, hh:mm:ss, and ss.s)
function parseClockSeconds(clockElement) {
  if (!clockElement) return null;
  const timeEl = clockElement.querySelector('.clock-time') || clockElement;
  const text = (timeEl.innerText || timeEl.textContent || '').trim();
  const match = text.match(/(\d+):(\d+)(?::(\d+))?(?:\.(\d+))?/);
  if (!match) return null;

  if (match[3] !== undefined) {
    const h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const s = parseInt(match[3], 10);
    const ms = match[4] ? parseFloat("0." + match[4]) : 0;
    return h * 3600 + m * 60 + s + ms;
  } else {
    const m = parseInt(match[1], 10);
    const s = parseInt(match[2], 10);
    const ms = match[4] ? parseFloat("0." + match[4]) : 0;
    return m * 60 + s + ms;
  }
}

// Compute dynamic delay:
// - Never activates when we are short on time (< 45s)
// - Only activates when opponent has LESS time than us
function computeMoveDelay(myClockEl, oppClockEl) {
  const baseDelay = 800 + Math.floor(Math.random() * 700); // 0.8s - 1.5s

  if (!syncClock) return baseDelay;

  const mySec = parseClockSeconds(myClockEl);
  const oppSec = parseClockSeconds(oppClockEl);

  if (mySec === null || oppSec === null) {
    return baseDelay;
  }

  // Short on time: play rapidly and never burn clock
  if (mySec < 45) {
    return 500 + Math.floor(Math.random() * 400); // 0.5s - 0.9s
  }

  // Only match when opponent has LESS time than us
  if (oppSec >= mySec) {
    return baseDelay;
  }

  const bufferSeconds = 8.5 + (Math.random() * 1.5);
  const targetMySeconds = oppSec + bufferSeconds;

  if (mySec > targetMySeconds) {
    const maxSafeBurn = mySec - 45; // never burn into short-time territory
    const secondsToBurn = Math.min(mySec - targetMySeconds, maxSafeBurn, 25);
    if (secondsToBurn > 1) {
      return Math.max(secondsToBurn * 1000, baseDelay);
    }
  }

  return baseDelay;
}

function showSyncBadge(text, durationMs) {
  let badge = document.getElementById('debg-sync-badge');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'debg-sync-badge';
    badge.style.position = 'fixed';
    badge.style.bottom = '20px';
    badge.style.right = '20px';
    badge.style.background = 'rgba(26, 42, 108, 0.85)';
    badge.style.backdropFilter = 'blur(8px)';
    badge.style.color = '#ffffff';
    badge.style.padding = '8px 14px';
    badge.style.borderRadius = '8px';
    badge.style.border = '1px solid rgba(255, 255, 255, 0.2)';
    badge.style.fontFamily = 'sans-serif';
    badge.style.fontSize = '12px';
    badge.style.fontWeight = 'bold';
    badge.style.zIndex = '2147483647';
    badge.style.boxShadow = '0 4px 15px rgba(0,0,0,0.3)';
    badge.style.pointerEvents = 'none';
    badge.style.transition = 'opacity 0.3s ease';
    document.body.appendChild(badge);
  }
  badge.textContent = text;
  badge.style.opacity = '1';

  clearTimeout(badge.fadeTimeout);
  badge.fadeTimeout = setTimeout(() => {
    if (badge) badge.style.opacity = '0';
  }, durationMs);
}

function getClocks() {
  const bottomClock = document.querySelector('.clock-bottom, .player-bottom .clock-component');
  const topClock = document.querySelector('.clock-top, .player-top .clock-component');
  return { bottomClock, topClock };
}

// Check every 1.2 seconds if it's our turn
setInterval(() => {
  if (!isAutoPlay || isThinking) return;

  const { bottomClock, topClock } = getClocks();
  if (!bottomClock) return;

  const isMyTurn = isClockActive(bottomClock) && !isClockActive(topClock);
  if (!isMyTurn) {
    lastFen = '';
    return;
  }

  try {
    const board = getMainBoard();
    const myColor = getBoardColor(board);
    const initialFen = extractFEN(myColor);

    if (initialFen === lastFen) return;

    isThinking = true;
    const delayMs = computeMoveDelay(bottomClock, topClock);

    if (delayMs > 2500) {
      showSyncBadge(`Matching opponent clock... (${(delayMs / 1000).toFixed(0)}s)`, delayMs);
    }

    setTimeout(() => {
      if (!isAutoPlay) {
        isThinking = false;
        return;
      }

      const clocksNow = getClocks();
      if (!isClockActive(clocksNow.bottomClock) || isClockActive(clocksNow.topClock)) {
        isThinking = false;
        return;
      }

      let freshFen;
      try {
        const freshBoard = getMainBoard();
        freshFen = extractFEN(getBoardColor(freshBoard));
      } catch {
        isThinking = false;
        return;
      }

      chrome.runtime.sendMessage({ action: 'get_best_move', fen: freshFen }, (engineResponse) => {
        if (!engineResponse || !engineResponse.move) {
          isThinking = false;
          return;
        }

        // Verify board and turn didn't change while the API was responding
        const clocksAfter = getClocks();
        if (!isAutoPlay || !isClockActive(clocksAfter.bottomClock) || isClockActive(clocksAfter.topClock)) {
          isThinking = false;
          return;
        }

        try {
          const confirmBoard = getMainBoard();
          const confirmFen = extractFEN(getBoardColor(confirmBoard));
          if (confirmFen !== freshFen) {
            isThinking = false;
            return;
          }
        } catch {
          isThinking = false;
          return;
        }

        const move = engineResponse.move;
        const promo = move.length > 4 ? move[4] : null;
        handleChessMove(move.substring(0, 2), move.substring(2, 4), promo)
          .then(() => {
            lastFen = freshFen;
            setTimeout(() => { isThinking = false; }, 900);
          })
          .catch(() => {
            isThinking = false;
          });
      });
    }, delayMs);
  } catch {
    isThinking = false;
  }
}, 1200);
