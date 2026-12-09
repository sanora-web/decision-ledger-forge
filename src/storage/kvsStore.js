// Adapter from the ledger's tiny store interface to Forge KVS (@forge/kvs).
import { kvs, WhereConditions } from '@forge/kvs';

export const kvsStore = {
  get: (key) => kvs.get(key),
  set: (key, value) => kvs.set(key, value),
  delete: (key) => kvs.delete(key),
  async list(prefix) {
    const out = [];
    let cursor;
    // Pages of 100; the cap keeps one function call well inside Forge time limits.
    for (let page = 0; page < 20; page++) {
      let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
      if (cursor) q = q.cursor(cursor);
      const { results, nextCursor } = await q.getMany();
      out.push(...results);
      if (!nextCursor) break;
      cursor = nextCursor;
    }
    return out;
  }
};
