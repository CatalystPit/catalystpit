// One limiter per append pass, shared by the probe, normal fetches and retries.
// Pipeline network/DB latency without multiplying the licensed request-start rate.
export class AppendBudgetEnded extends Error {}

export function pacedAppendRequest(request, {
  paceMs, deadline, clock = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let nextStart = -Infinity;
  let gate = Promise.resolve();
  return async (...args) => {
    let inFlight;
    const slot = gate.then(async () => {
      // A timer can wake early; use the actual start clock, not just the requested delay.
      while (clock() < nextStart) {
        if (nextStart >= deadline) throw new AppendBudgetEnded();
        await sleep(nextStart - clock());
      }
      if (clock() >= deadline) throw new AppendBudgetEnded();
      nextStart = clock() + paceMs;
      // Start it inside the serialized section, but release the gate without waiting for I/O.
      inFlight = Promise.resolve(request(...args));
      inFlight.catch(() => {}); // handled by the caller below, including an immediately rejected promise
    });
    // Never hold the gate for the duration of the network request, and never poison it on failure.
    gate = slot.catch(() => {});
    await slot;
    return inFlight;
  };
}

// Each distinct ticker is claimed once. Await all admitted work before recording the heartbeat.
// A worker interrupted before a retry is deferred, not falsely reported as a vendor error or done.
export async function runAppendWorkers(todo, task, { deadline, clock = Date.now, workers = 3 }) {
  let next = 0;
  async function worker() {
    while (next < todo.length && clock() < deadline) {
      const ticker = todo[next++];
      try { await task(ticker); }
      catch (error) { if (error instanceof AppendBudgetEnded) return; throw error; }
    }
  }
  // allSettled also drains the other admitted workers if an unexpected exception escapes one.
  const settled = await Promise.allSettled(Array.from({ length: Math.min(workers, todo.length) }, worker));
  const rejected = settled.find((entry) => entry.status === 'rejected');
  if (rejected) throw rejected.reason;
}
