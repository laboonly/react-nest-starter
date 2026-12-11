import type { JSONContent } from '@tiptap/core';
export interface Draft {
  title: string; category: string; tags: string; evidence: string; editorContent: JSONContent;
  version: number; id?: string; updatedAt: number;
  clientRequestId?: string;
  backupKey?: string;
}
// Each tab owns its backup: saving in another tab must not delete this draft.
const ownerKey = 'knowledge-draft-owner';
const owner = (() => {
  try { const value = sessionStorage.getItem(ownerKey) || crypto.randomUUID(); sessionStorage.setItem(ownerKey, value); return value; }
  catch { return crypto.randomUUID(); }
})();
const storageKey = (key: string) => `${key}::${owner}`;
let database: Promise<IDBDatabase> | undefined;
function open() {
  return database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('knowledge-drafts', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('drafts');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { database = undefined; reject(req.error); };
  });
}
export async function readDraft(key: string): Promise<Draft | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const store = db.transaction('drafts').objectStore('drafts');
    const req = store.openCursor();
    let own: Draft | undefined, newest: Draft | undefined;
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) { resolve(own || newest); return; }
      const value = { ...cursor.value, backupKey: String(cursor.key) };
      if (cursor.key === storageKey(key)) own = value;
      if (String(cursor.key).startsWith(`${key}::`) || cursor.key === key) {
        if (!newest || value.updatedAt > newest.updatedAt) newest = value;
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}
export async function writeDraft(key: string, value?: Draft) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    if (value) tx.objectStore('drafts').put(value, storageKey(key));
    else tx.objectStore('drafts').delete(storageKey(key));
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
}

export async function removeRecoveredDraft(draft: Draft) {
  if (!draft.backupKey) return;
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite'), store = tx.objectStore('drafts');
    const req = store.get(draft.backupKey!);
    req.onsuccess = () => {
      if (req.result?.updatedAt === draft.updatedAt) store.delete(draft.backupKey!);
    };
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
  });
}
