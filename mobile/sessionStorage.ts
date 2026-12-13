// SecureStore can reject large values on iOS. Commit the pointer last so a
// process exit during token rotation cannot pair old and new session pieces.
type Vault = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

export function sessionStorage(vault: Vault) {
  const slots = ['a', 'b'];
  async function clear(key: string, slot: string) {
    const prefix = key + '.' + slot;
    const count = Number(await vault.getItemAsync(prefix));
    if (Number.isInteger(count) && count > 0 && count <= 128) {
      for (let i = 0; i < count; i++) await vault.deleteItemAsync(prefix + '.' + i);
    }
    await vault.deleteItemAsync(prefix);
  }
  async function removeItem(key: string) {
    await vault.deleteItemAsync(key);
    for (const slot of slots) await clear(key, slot);
  }
  const adapter = {
    async getItem(key: string) {
      const slot = await vault.getItemAsync(key);
      if (slot === null) return null;
      const prefix = key + '.' + slot;
      const count = slots.includes(slot) ? Number(await vault.getItemAsync(prefix)) : 0;
      if (Number.isInteger(count) && count > 0 && count <= 128) {
        const chunks = await Promise.all(Array.from({length: count}, (_, i) => vault.getItemAsync(prefix + '.' + i)));
        if (chunks.every(chunk => chunk !== null)) return chunks.join('');
      }
      await removeItem(key);
      return null;
    },
    async setItem(key: string, value: string) {
      const current = await vault.getItemAsync(key);
      const next = current === 'a' ? 'b' : 'a';
      const prefix = key + '.' + next;
      const chunks = value.match(/[\s\S]{1,480}/gu) ?? [''];
      if (chunks.length > 128) throw Error('Session too large');
      await clear(key, next);
      await vault.setItemAsync(prefix, String(chunks.length));
      for (const [i, chunk] of chunks.entries()) await vault.setItemAsync(prefix + '.' + i, chunk);
      await vault.setItemAsync(key, next);
      if (current && slots.includes(current)) await clear(key, current);
    },
    removeItem,
  };
  // Serialize reads, refresh writes and deletes so no reader observes a
  // generation that was just pruned by another operation.
  let queue = Promise.resolve();
  function run<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }
  return {
    getItem: (key: string) => run(() => adapter.getItem(key)),
    setItem: (key: string, value: string) => run(() => adapter.setItem(key, value)),
    removeItem: (key: string) => run(() => adapter.removeItem(key)),
  };
}
