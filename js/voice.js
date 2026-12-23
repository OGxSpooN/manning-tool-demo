const ONES = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

export function wordsToNumber(tokens) {
  let tot = 0;
  let cur = 0;
  let seen = false;
  let prevUnit = false;
  for (const t of tokens) {
    if (t in TENS && prevUnit && cur > 0 && cur < 10) {
      cur = cur * 100 + TENS[t];
      prevUnit = false;
      seen = true;
    } else if (t in ONES) {
      if (prevUnit && ONES[t] < 10 && cur > 0 && cur < 10) {
        cur = cur * 100 + ONES[t];
        prevUnit = false;
      } else {
        cur += ONES[t];
        prevUnit = ONES[t] > 0 && ONES[t] < 10;
      }
      seen = true;
    } else if (t in TENS) {
      cur += TENS[t];
      prevUnit = false;
      seen = true;
    } else if (t === "hundred") {
      cur = (cur || 1) * 100;
      prevUnit = false;
      seen = true;
    } else if (t === "thousand") {
      tot += (cur || 1) * 1000;
      cur = 0;
      prevUnit = false;
      seen = true;
    } else prevUnit = false;
  }
  return seen ? tot + cur : null;
}

const TRIGGER = /(sell it|sell ya|sell you|i'll sell|ill sell|i'll do|ill do|do it for|let it go|make it|for you for|give it to you|how about|take it for|i will sell)/i;

export function parsePrice(raw) {
  const t = String(raw || "").toLowerCase().replace(/,/g, "").replace(/[’]/g, "'");
  const triggered = TRIGGER.test(t);
  const m = t.match(/\$\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:dollars|bucks)|(\d+(?:\.\d{1,2})?)/);
  if (m) return { price: parseFloat(m[1] || m[2] || m[3]), triggered, transcript: raw };
  const tokens = t.replace(/-/g, " ").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((x) => x && x !== "and" && x !== "dollars" && x !== "bucks");
  const run = [];
  let started = false;
  for (const w of tokens) {
    const isN = (w in ONES) || (w in TENS) || w === "hundred" || w === "thousand";
    if (isN) {
      run.push(w);
      started = true;
    } else if (started) break;
  }
  return { price: wordsToNumber(run), triggered, transcript: raw };
}

export function speechSupported() {
  return typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}
