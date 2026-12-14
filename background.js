chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'get_best_move') {
    fetchBestMove(request.fen).then(sendResponse);
    return true;
  }
});

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function safeJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Unexpected response from server (${res.status})`);
  }
}

async function queryStockfishOnline(fen, depth, timeoutMs) {
  const url = `https://stockfish.online/api/s/v2.php?fen=${encodeURIComponent(fen)}&depth=${depth}`;
  const res = await fetchWithTimeout(url, {}, timeoutMs);
  if (!res.ok) throw new Error(`Stockfish HTTP ${res.status}`);

  const data = await safeJson(res);
  if (data.success && data.bestmove) {
    const parts = data.bestmove.trim().split(/\s+/);
    const move = parts[1] || parts[0];
    if (!move || move === '(none)') {
      throw new Error("No legal moves found.");
    }
    return {
      move,
      evaluation: data.evaluation !== undefined ? data.evaluation : 0,
      mate: data.mate !== undefined ? data.mate : null
    };
  }
  throw new Error(data.data || "Stockfish API failed to evaluate position.");
}

async function fetchBestMove(fen) {
  try {
    const pieceCount = (fen.split(' ')[0].match(/[a-zA-Z]/g) || []).length;

    // 1. Endgame Tablebase (<= 7 pieces) for instant mathematically optimal play
    if (pieceCount <= 7) {
      try {
        const tbRes = await fetchWithTimeout(
          `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`,
          {},
          3500
        );
        if (tbRes.ok) {
          const tbData = await safeJson(tbRes);
          if (tbData.moves && tbData.moves.length > 0) {
            return {
              move: tbData.moves[0].uci,
              mate: tbData.dtm !== undefined ? tbData.dtm : null,
              evaluation: tbData.category === "win" ? 99 : (tbData.category === "loss" ? -99 : 0)
            };
          }
        }
      } catch {
        // Fall through to cloud-eval / Stockfish
      }
    }

    // 2. Lichess Cloud Eval (instant < 500ms, depth 40-70+ for cached positions)
    try {
      const cloudRes = await fetchWithTimeout(
        `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}`,
        {},
        2000
      );
      if (cloudRes.ok) {
        const cloudData = await safeJson(cloudRes);
        if (cloudData.pvs && cloudData.pvs.length > 0 && cloudData.pvs[0].moves) {
          const bestUci = cloudData.pvs[0].moves.trim().split(/\s+/)[0];
          if (bestUci) {
            return {
              move: bestUci,
              evaluation: cloudData.pvs[0].cp !== undefined ? cloudData.pvs[0].cp / 100 : 0,
              mate: cloudData.pvs[0].mate !== undefined ? cloudData.pvs[0].mate : null
            };
          }
        }
      }
    } catch {
      // Cache miss or timeout: fall through to Stockfish
    }

    // 3. Stockfish Online Depth 15 (highest depth on free tier), with Depth 13 fallback only if it fails/times out
    try {
      return await queryStockfishOnline(fen, 15, 15000);
    } catch (primaryErr) {
      return await queryStockfishOnline(fen, 13, 8000);
    }
  } catch (e) {
    const msg = e.name === 'AbortError' ? 'Engine request timed out.' : e.message;
    return { error: msg };
  }
}
