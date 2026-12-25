// Helpers that keep long work from blocking the server: turns for a loop, and a limit for async work. No imports.

/**
 * Gives an async function `turn()` for one sequential loop. Call `await turn()` before each item: it returns at once
 * while less than `ms` milliseconds passed since the slice started. After that it waits for a `setImmediate`, so
 * other requests get the event loop, and the next slice starts.
 * Use it in one loop only. Many callers at the same time (a `Promise.all`) do not work: all of them pass the check
 * before the first one does its work. `now` gives the time in milliseconds (a test gives its own clock).
 */
export function timeSlices(ms, now = () => performance.now()) {
  let start = now();
  return async () => {
    if (now() - start < ms) return;
    await new Promise((resolve) => setImmediate(resolve));
    start = now();
  };
}

/**
 * Gives a function `run(fn)` that runs at most `n` async functions at a time. The others wait and start in their
 * order. `run(fn)` gives the result or the error of `fn`; an error also frees the place. It uses no timer.
 * Do not call `run()` inside an `fn` of the same limiter and wait for it: it can wait for its own place.
 */
export function limiter(n) {
  let running = 0;
  const waiting = [];
  return async (fn) => {
    // a freed place goes directly to the first one that waits, so `running` does not change then
    if (running >= n) await new Promise((resolve) => waiting.push(resolve));
    else running++;
    try { return await fn(); } finally {
      const next = waiting.shift();
      if (next) next(); else running--;
    }
  };
}
