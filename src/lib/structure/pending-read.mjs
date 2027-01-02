// Share only identical pending database reads. Settled data is never cached.
export function createPendingRead() {
  const pending = new Map();
  return (key, read) => {
    const existing = pending.get(key);
    if (existing) return existing;
    const next = Promise.resolve().then(read);
    pending.set(key, next);
    const clear = () => { if (pending.get(key) === next) pending.delete(key); };
    void next.then(clear, clear);
    return next;
  };
}
