import { ScanDocument, ScannedPage } from '../types/scanner';

const DB_NAME = 'clearscan_studio_db';
const DB_VERSION = 1;
const STORE_DOCS = 'documents';
const STORE_PAGES = 'pages';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PAGES)) {
        const pageStore = db.createObjectStore(STORE_PAGES, { keyPath: 'id' });
        pageStore.createIndex('documentId', 'documentId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllDocuments(): Promise<ScanDocument[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_DOCS, 'readonly');
    const store = tx.objectStore(STORE_DOCS);
    const req = store.getAll();
    req.onsuccess = () => {
      const docs = (req.result as ScanDocument[]).sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      resolve(docs);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveDocument(doc: ScanDocument): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_DOCS, 'readwrite');
    const store = tx.objectStore(STORE_DOCS);
    const { coverThumbnailUrl: _ignored, ...persistable } = doc;
    store.put(persistable);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteDocumentAndPages(documentId: string): Promise<void> {
  const db = await openDB();
  const pages = await getPagesForDocument(documentId);
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_DOCS, STORE_PAGES], 'readwrite');
    tx.objectStore(STORE_DOCS).delete(documentId);
    const pageStore = tx.objectStore(STORE_PAGES);
    for (const p of pages) {
      pageStore.delete(p.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPagesForDocument(documentId: string): Promise<ScannedPage[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PAGES, 'readonly');
    const store = tx.objectStore(STORE_PAGES);
    const index = store.index('documentId');
    const req = index.getAll(documentId);
    req.onsuccess = () => {
      const pages = (req.result as ScannedPage[]).sort((a, b) => a.order - b.order);
      resolve(pages);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getAllPages(): Promise<ScannedPage[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PAGES, 'readonly');
    const req = tx.objectStore(STORE_PAGES).getAll();
    req.onsuccess = () => resolve(req.result as ScannedPage[]);
    req.onerror = () => reject(req.error);
  });
}

export async function savePage(page: ScannedPage): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PAGES, 'readwrite');
    tx.objectStore(STORE_PAGES).put(page);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function savePages(pages: ScannedPage[]): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PAGES, 'readwrite');
    const store = tx.objectStore(STORE_PAGES);
    for (const p of pages) {
      store.put(p);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deletePage(pageId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PAGES, 'readwrite');
    tx.objectStore(STORE_PAGES).delete(pageId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
