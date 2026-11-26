// 계정 동기화: Firebase(이메일 로그인 + Firestore). 설정이 없으면 기기 안에서만 동작
// 구조: users/{uid}/works/{id} = 목록용 정보, users/{uid}/works/{id}/chunks/c0.. = 작업 전체(나눠 저장)
(function (root) {
  const CHUNK = 700000;

  // Firebase 연결부 (시험 때는 같은 모양의 메모리 연결부로 바꿔 끼움)
  function firebaseAdapter(cfg) {
    const fb = root.firebase;
    const app = fb.apps.length ? fb.app() : fb.initializeApp(cfg);
    const auth = fb.auth(app), db = fb.firestore(app);
    auth.setPersistence(fb.auth.Auth.Persistence.LOCAL).catch(() => {});
    return {
      onAuth: cb => auth.onAuthStateChanged(u => cb(u ? { uid: u.uid, email: u.email } : null)),
      signIn: (e, p) => auth.signInWithEmailAndPassword(e, p),
      signUp: (e, p) => auth.createUserWithEmailAndPassword(e, p),
      reset: e => auth.sendPasswordResetEmail(e),
      signOut: () => auth.signOut(),
      listen: (uid, onMeta, onErr) => db.collection(`users/${uid}/works`).onSnapshot(s => s.docChanges().forEach(c => { if (c.type !== 'removed') onMeta(c.doc.data()); }), onErr),
      fetchChunks: (uid, id, n) => Promise.all([...Array(n).keys()].map(i => db.doc(`users/${uid}/works/${id}/chunks/c${i}`).get().then(d => d.exists ? d.data() : null))),
      write: (uid, meta, chunks, oldN) => {
        const b = db.batch(), base = `users/${uid}/works/${meta.id}`;
        chunks.forEach((s, i) => b.set(db.doc(`${base}/chunks/c${i}`), { s, rev: meta.rev }));
        for (let i = chunks.length; i < oldN; i++) b.delete(db.doc(`${base}/chunks/c${i}`));
        b.set(db.doc(base), meta);
        return b.commit();
      },
      listenDoc: (path, cb) => db.doc(path).onSnapshot(d => cb(d.exists ? d.data() : null), () => {}),
      setDoc: (path, data) => db.doc(path).set(data),
    };
  }

  // 오류 문구
  const AUTH_MSG = {
    'auth/invalid-email': '이메일 형식이 올바르지 않습니다.',
    'auth/user-not-found': '가입되지 않은 이메일입니다.',
    'auth/wrong-password': '비밀번호가 맞지 않습니다.',
    'auth/invalid-credential': '이메일이나 비밀번호가 맞지 않습니다.',
    'auth/invalid-login-credentials': '이메일이나 비밀번호가 맞지 않습니다.',
    'auth/email-already-in-use': '이미 가입된 이메일입니다. 로그인해 주세요.',
    'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
    'auth/too-many-requests': '시도가 너무 많습니다. 잠시 후 다시 해 주세요.',
    'auth/network-request-failed': '인터넷에 연결되어 있지 않습니다.',
    'auth/missing-password': '비밀번호를 입력해 주세요.',
  };
  const authMsg = e => AUTH_MSG[e && e.code] || '처리하지 못했습니다. (' + ((e && (e.code || e.message)) || '알 수 없음') + ')';

  // 동기화 관리: 기기 안 저장소(store)와 원격(adapter) 사이를 맞춤
  function makeSync({ store, adapter, encode, decode, onChange, onStatus }) {
    let uid = null, unsub = null, unsubG = null, timer = 0, busy = false, again = false;
    const remoteN = new Map(); // 작업별 원격 조각 수
    const remoteAt = new Map(); // 작업별 원격 수정 시각
    const status = s => onStatus && onStatus(s);
    async function handleMeta(meta) {
      remoteN.set(meta.id, meta.deleted ? 0 : meta.n || 0); remoteAt.set(meta.id, meta.updatedAt || 0);
      const local = await store.get(meta.id);
      if (meta.deleted) {
        if (local && !(local.dirty && local.updatedAt > meta.updatedAt)) { await store.del(meta.id); await store.blobDel(meta.id); onChange && onChange(meta.id, 'deleted'); }
        return;
      }
      if (local && local.syncedRev === meta.rev) return;
      if (local && local.rev === meta.rev) { local.syncedRev = meta.rev; local.dirty = false; await store.put(local); return; }
      if (local && local.dirty && local.updatedAt > meta.updatedAt) { schedule(); return; } // 이 기기 것이 더 최신
      const parts = await adapter.fetchChunks(uid, meta.id, meta.n);
      if (parts.some(p => !p || p.rev !== meta.rev)) return; // 아직 다 안 올라온 중간 상태
      const { work, blob } = decode(parts.map(p => p.s).join(''));
      work.rev = meta.rev; work.syncedRev = meta.rev; work.dirty = false;
      await store.put(work);
      if (blob) await store.blobPut(work.id, blob); else await store.blobDel(work.id);
      onChange && onChange(work.id, local ? 'updated' : 'added', { overwroteLocal: !!(local && local.dirty) });
    }
    async function pushAll() {
      if (!uid) return;
      if (busy) { again = true; return; }
      busy = true; status('syncing');
      try {
        const works = await store.all();
        for (const w of works) {
          if (!w.dirty) continue;
          if ((remoteAt.get(w.id) || 0) > w.updatedAt) continue; // 원격이 더 최신: 내려받기로 정리됨
          const rev = w.rev;
          if (w.deleted) {
            await adapter.write(uid, { id: w.id, deleted: true, updatedAt: w.updatedAt, rev, n: 0 }, [], remoteN.get(w.id) || 0);
            remoteN.set(w.id, 0); remoteAt.set(w.id, w.updatedAt);
            await store.del(w.id); await store.blobDel(w.id);
            continue;
          }
          const blob = await store.blobGet(w.id);
          const s = await encode(w, blob);
          const chunks = []; for (let i = 0; i < s.length; i += CHUNK) chunks.push(s.slice(i, i + CHUNK));
          const meta = { id: w.id, name: w.name, kind: w.kind, cols: w.cols, rows: w.rows, updatedAt: w.updatedAt, rev, n: chunks.length, thumb: w.thumb || '', deleted: false };
          await adapter.write(uid, meta, chunks, remoteN.get(w.id) || 0);
          remoteN.set(w.id, chunks.length); remoteAt.set(w.id, w.updatedAt);
          const cur = await store.get(w.id);
          if (cur && cur.rev === rev) { cur.dirty = false; cur.syncedRev = rev; await store.put(cur); }
        }
        status('idle');
      } catch (e) {
        status(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error');
        clearTimeout(timer); timer = setTimeout(pushAll, 15000);
      } finally {
        busy = false;
        if (again) { again = false; schedule(); }
      }
    }
    function schedule(ms = 2000) { if (!uid) return; clearTimeout(timer); timer = setTimeout(pushAll, ms); }
    return {
      start(u, onGauges) {
        this.stop(); uid = u; status('syncing');
        let first = true;
        unsub = adapter.listen(uid, meta => { handleMeta(meta).catch(() => status('error')); }, () => status('error'));
        if (onGauges && adapter.listenDoc) unsubG = adapter.listenDoc(`users/${uid}/meta/gauges`, d => onGauges(d));
        // 이 기기에서 로그인 전에 만든 작업도 올림
        store.all().then(ws => Promise.all(ws.filter(w => w.syncedRev !== w.rev && !w.dirty).map(w => { w.dirty = true; return store.put(w); }))).then(() => schedule(first ? 500 : 2000));
      },
      stop() { if (unsub) unsub(); if (unsubG) unsubG(); unsub = unsubG = null; uid = null; clearTimeout(timer); status('off'); },
      schedule, pushAll,
      saveGauges: (data) => uid && adapter.setDoc ? adapter.setDoc(`users/${uid}/meta/gauges`, data).catch(() => {}) : null,
      get uid() { return uid; },
    };
  }

  root.TSync = { firebaseAdapter, makeSync, authMsg, CHUNK };
})(typeof module !== 'undefined' && module.exports ? module.exports : window);
