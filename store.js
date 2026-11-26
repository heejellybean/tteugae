// 기기 안 저장소 (IndexedDB): 작업, 원본 이미지, 기타 값
(function (root) {
  function makeStore(name = 'tteugae') {
    let p = null;
    const open = () => p || (p = new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('works', { keyPath: 'id' }); db.createObjectStore('blobs'); db.createObjectStore('kv'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }));
    const tx = (store, mode, fn) => open().then(db => new Promise((res, rej) => {
      const t = db.transaction(store, mode), s = t.objectStore(store), out = fn(s);
      t.oncomplete = () => res(out && 'result' in out ? out.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    }));
    return {
      all: () => tx('works', 'readonly', s => s.getAll()),
      get: id => tx('works', 'readonly', s => s.get(id)),
      put: w => tx('works', 'readwrite', s => s.put(w)),
      del: id => tx('works', 'readwrite', s => s.delete(id)),
      blobGet: id => tx('blobs', 'readonly', s => s.get(id)),
      blobPut: (id, b) => tx('blobs', 'readwrite', s => s.put(b, id)),
      blobDel: id => tx('blobs', 'readwrite', s => s.delete(id)),
      kvGet: k => tx('kv', 'readonly', s => s.get(k)),
      kvSet: (k, v) => tx('kv', 'readwrite', s => s.put(v, k)),
      persist: async () => { try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) return await navigator.storage.persist(); return true; } catch (e) { return false; } },
    };
  }
  // 바이트 ↔ base64 (동기화와 PNG 안 데이터용)
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  root.TStore = { makeStore, b64, unb64 };
})(typeof module !== 'undefined' && module.exports ? module.exports : window);
