// Run inside the temporary browser profile via Runtime.evaluate. The PCM samples are all zero.
export async function seedSilentRecordings(rows) {
  const samples = 3200;
  const sampleRate = 8000;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const header = new DataView(buffer);
  function marker(offset, value) {
    for (let i = 0; i < value.length; i++) header.setUint8(offset + i, value.charCodeAt(i));
  }
  marker(0, 'RIFF');
  header.setUint32(4, 36 + samples * 2, true);
  marker(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  marker(36, 'data');
  header.setUint32(40, samples * 2, true);
  const blob = new Blob([buffer], { type: 'audio/wav' });
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('palace-english-recordings', 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('recordings', { keyPath: 'id' });
      store.createIndex('by-item', 'itemId');
      store.createIndex('by-unit', 'unitId');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('recordings', 'readwrite');
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      for (const row of rows) tx.objectStore('recordings').add({ ...row, mimeType: blob.type, blob });
    });
  } finally { db.close(); }
}
