// Deterministic Validator for Clock Parsing, Delay Rules & Syntax
const fs = require('fs');
const assert = require('assert');

// 1. Verify JS file syntax
try {
  new Function(fs.readFileSync('c:/Users/USER/Documents/antigravity/qwen-web-agent/content.js', 'utf8'));
  new Function(fs.readFileSync('c:/Users/USER/Documents/antigravity/qwen-web-agent/popup.js', 'utf8'));
  new Function(fs.readFileSync('c:/Users/USER/Documents/antigravity/qwen-web-agent/background.js', 'utf8'));
  console.log('✓ Syntax Check Passed for all files.');
} catch (e) {
  console.error('✗ Syntax Check Failed:', e);
  process.exit(1);
}

// 2. Extracted pure logic for unit testing
function parseClockSecondsFromText(text) {
  const match = text.trim().match(/(\d+):(\d+)(?::(\d+))?(?:\.(\d+))?/);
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

function testComputeMoveDelay(mySec, oppSec, syncClock) {
  const baseDelay = 1000;
  if (!syncClock) return baseDelay;
  if (mySec === null || oppSec === null) return baseDelay;

  // Short on time: play rapidly and never burn clock
  if (mySec < 45) {
    return 700;
  }

  // Only match when opponent has LESS time than us
  if (oppSec >= mySec) {
    return baseDelay;
  }

  const bufferSeconds = 10;
  const targetMySeconds = oppSec + bufferSeconds;

  if (mySec > targetMySeconds) {
    const maxSafeBurn = mySec - 45;
    const secondsToBurn = Math.min(mySec - targetMySeconds, maxSafeBurn, 25);
    if (secondsToBurn > 1) {
      return Math.max(secondsToBurn * 1000, baseDelay);
    }
  }

  return baseDelay;
}

// Clock parsing tests
assert.strictEqual(parseClockSecondsFromText('8:30'), 510);
assert.strictEqual(parseClockSecondsFromText('08:30'), 510);
assert.strictEqual(parseClockSecondsFromText('10:00'), 600);
assert.strictEqual(parseClockSecondsFromText('1:02:15'), 3735);
assert.strictEqual(parseClockSecondsFromText('0:15.5'), 15.5);
assert.strictEqual(parseClockSecondsFromText('invalid'), null);
console.log('✓ Clock Parsing Unit Tests Passed.');

// Delay rules tests
// Case A: Opponent has less time (510s vs 555s), not short in time -> burns capped at 25s (25000ms)
assert.strictEqual(testComputeMoveDelay(555, 510, true), 25000);

// Case B: Opponent has less time (510s vs 525s), target 520s -> burns 5s (5000ms)
assert.strictEqual(testComputeMoveDelay(525, 510, true), 5000);

// Case C: Opponent has MORE time than us (600s vs 500s) -> does NOT match, returns baseDelay
assert.strictEqual(testComputeMoveDelay(500, 600, true), 1000);

// Case D: We are short on time (35s), even though opponent has less (10s) -> fast 700ms, NO delay!
assert.strictEqual(testComputeMoveDelay(35, 10, true), 700);

// Case E: We have 50s, opponent has 20s -> maxSafeBurn is 50 - 45 = 5s (never drops us below 45s)
assert.strictEqual(testComputeMoveDelay(50, 20, true), 5000);

// Case F: Sync disabled -> baseDelay
assert.strictEqual(testComputeMoveDelay(555, 510, false), 1000);

console.log('✓ Updated Clock Matching Unit Tests Passed.');
console.log('VERDICT: PASS');
