export const RECORDING_DB_NAME = 'palace-english-recordings';
export const RECORDING_DB_VERSION = 1;
export const RECORDING_STORE_NAME = 'recordings';

export interface StoredRecording {
  id: string;
  unitId: string;
  itemId: string;
  createdAt: string;
  mimeType: string;
  blob: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(RECORDING_DB_NAME, RECORDING_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(RECORDING_STORE_NAME)) {
        const store = db.createObjectStore(RECORDING_STORE_NAME, { keyPath: 'id' });
        store.createIndex('by-item', 'itemId', { unique: false });
        store.createIndex('by-unit', 'unitId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地录音库。'));
  });
}

function committedResult<T>(tx: IDBTransaction, request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? new Error('本地录音操作未完成。'));
  });
}

export async function saveRecording(
  input: Omit<StoredRecording, 'id' | 'createdAt'> & { id?: string; createdAt?: string },
): Promise<StoredRecording> {
  const record: StoredRecording = {
    id: input.id ?? crypto.randomUUID(),
    unitId: input.unitId,
    itemId: input.itemId,
    createdAt: input.createdAt ?? new Date().toISOString(),
    mimeType: input.mimeType,
    blob: input.blob,
  };
  const db = await openDb();
  try {
    const tx = db.transaction(RECORDING_STORE_NAME, 'readwrite');
    await committedResult(tx, tx.objectStore(RECORDING_STORE_NAME).put(record));
    return record;
  } finally {
    db.close();
  }
}

export async function listRecordings(itemId: string, unitId?: string): Promise<StoredRecording[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(RECORDING_STORE_NAME, 'readonly');
    const index = tx.objectStore(RECORDING_STORE_NAME).index('by-item');
    const rows = await committedResult(tx, index.getAll(itemId));
    const matching = unitId === undefined ? rows : rows.filter((row) => row.unitId === unitId);
    return matching.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } finally {
    db.close();
  }
}

export async function listRecordingsByUnit(unitId: string): Promise<StoredRecording[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(RECORDING_STORE_NAME, 'readonly');
    const index = tx.objectStore(RECORDING_STORE_NAME).index('by-unit');
    const rows = await committedResult(tx, index.getAll(unitId));
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } finally {
    db.close();
  }
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(RECORDING_STORE_NAME, 'readwrite');
    await committedResult(tx, tx.objectStore(RECORDING_STORE_NAME).delete(id));
  } finally {
    db.close();
  }
}

export async function getRecording(id: string): Promise<StoredRecording | undefined> {
  const db = await openDb();
  try {
    const tx = db.transaction(RECORDING_STORE_NAME, 'readonly');
    return await committedResult(tx, tx.objectStore(RECORDING_STORE_NAME).get(id));
  } finally {
    db.close();
  }
}
