export function createWedgeListener(onScan, options) {
  const opts = options || {};
  const timeoutMs = opts.timeoutMs || 80;
  const minLen = opts.minLen || 3;
  let buf = "";
  let last = 0;
  let timer = null;

  function reset() {
    buf = "";
    last = 0;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function flush(fromEnter) {
    const code = buf.trim();
    reset();
    if (code.length >= minLen) onScan(code, { fromEnter: !!fromEnter, source: "handheld" });
  }

  function onKey(e) {
    if (opts.enabled && !opts.enabled()) return;
    const tag = (e.target && e.target.tagName) || "";
    const typingField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable);
    if (typingField && e.target && e.target.id === "scanInput") return;
    const now = Date.now();
    if (e.key === "Enter") {
      if (buf.length >= minLen && now - last <= timeoutMs * 3) {
        e.preventDefault();
        flush(true);
      } else reset();
      return;
    }
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (now - last > timeoutMs) buf = "";
    buf += e.key;
    last = now;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!typingField && buf.length >= minLen) flush(false);
      else reset();
    }, timeoutMs + 20);
  }

  window.addEventListener("keydown", onKey, true);
  return {
    destroy() {
      window.removeEventListener("keydown", onKey, true);
      reset();
    },
  };
}

export function cameraSupported() {
  return typeof navigator !== "undefined" && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}
