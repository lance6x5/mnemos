/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Storage in this browser's IndexedDB, on this device only. Nothing is sent
// anywhere. Clearing this site's data in the browser deletes it, which is
// why the app nudges you to download a backup now and then.

/** @typedef {import("../core/model.js").Data} Data */
/** @typedef {"decks" | "notes" | "cards" | "reviews"} StoreName */
/** @typedef {{ put?: Partial<Record<StoreName, any[]>>, del?: Partial<Record<StoreName, string[]>> }} Changes */

export const DB_NAME = "mnemos";
const DB_VERSION = 1;
/** @type {StoreName[]} */
export const STORES = ["decks", "notes", "cards", "reviews"];

/** @template T @param {IDBRequest<T>} req @returns {Promise<T>} */
function promised(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** @param {IDBTransaction} tx @returns {Promise<void>} */
function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Saving was cancelled."));
  });
}

/** @param {string} [name] */
export async function openStore(name = DB_NAME) {
  const req = indexedDB.open(name, DB_VERSION);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
    if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
  };
  const db = await promised(req);
  // Another tab with a newer version wants to upgrade: let it.
  db.onversionchange = () => db.close();

  return {
    /** @returns {Promise<Data>} */
    async loadAll() {
      const tx = db.transaction(STORES, "readonly");
      const [decks, notes, cards, reviews] = await Promise.all(STORES.map((s) => promised(tx.objectStore(s).getAll())));
      return { decks, notes, cards, reviews };
    },

    /** Write several changes in one transaction: all of them happen, or none. @param {Changes} changes */
    async apply(changes) {
      const tx = db.transaction(STORES, "readwrite");
      for (const s of STORES) {
        for (const r of changes.put?.[s] ?? []) tx.objectStore(s).put(r);
        for (const id of changes.del?.[s] ?? []) tx.objectStore(s).delete(id);
      }
      await done(tx);
    },

    /** Replace everything, as when restoring a backup. @param {Data} data */
    async replaceAll(data) {
      const tx = db.transaction(STORES, "readwrite");
      for (const s of STORES) {
        const os = tx.objectStore(s);
        os.clear();
        for (const r of data[s]) os.put(r);
      }
      await done(tx);
    },

    /** @param {string} key @returns {Promise<any>} */
    async getMeta(key) {
      return promised(db.transaction("meta", "readonly").objectStore("meta").get(key));
    },

    /** @param {string} key @param {any} value */
    async setMeta(key, value) {
      const tx = db.transaction("meta", "readwrite");
      tx.objectStore("meta").put(value, key);
      await done(tx);
    },

    close() {
      db.close();
    },
  };
}

/** @typedef {Awaited<ReturnType<typeof openStore>>} Store */

/** Delete a whole database (used by tests). @param {string} name */
export function deleteDatabase(name) {
  return promised(indexedDB.deleteDatabase(name));
}
