// Keeps a shared list the same on everyone's phone. The whole list is sent as one encrypted lump. If
// someone else's change got there first, theirs is fetched, this phone's unsent changes are made again on
// top (see receive() in store.js), and it's sent again. So nothing is lost, and nobody has to choose.
import { SERVICE } from './config.js';

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, which are easily misread
const CODE = /(?:[0-9A-Z]{5}-){4}[0-9A-Z]{5}/i;
const FORMAT = 2;

/** The invite code is the only key: 125 random bits, never sent to the service. */
export function newCode() {
  const random = crypto.getRandomValues(new Uint8Array(25));
  return [...random].map(n => LETTERS[n % 32]).join('').replace(/.{5}(?=.)/g, '$&-');
}

/** Finds an invite code in whatever was pasted, such as the whole message it came in. */
export function findCode(text) {
  const found = CODE.exec(text.replace(/[‐-―−]/g, '-'));
  return found && found[0].toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
}

/** Works out where the list is kept and the key to read it. Neither gives away the code, or the other. */
export async function keysFor(code) {
  const text = new TextEncoder();
  const secret = await crypto.subtle.importKey('raw', text.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const use = info => ({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('shopping-list'), info: text.encode(info) });
  const place = new Uint8Array(await crypto.subtle.deriveBits(use('place'), secret, 256));
  const key = await crypto.subtle.deriveKey(use('key'), secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { id: [...place].map(byte => byte.toString(16).padStart(2, '0')).join(''), key };
}

export async function lock(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  const lump = new Uint8Array(12 + locked.byteLength);
  lump.set(iv);
  lump.set(new Uint8Array(locked), 12);
  return lump;
}

export async function unlock(key, lump) {
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: lump.slice(0, 12) }, key, lump.slice(12));
  return JSON.parse(new TextDecoder().decode(open));
}

/** status is null when not sharing, or 'ok', 'checking', 'waiting' (no signal), 'update' (this app is too old) or 'full'. */
export function createSync(store, { onEnded, service = SERVICE } = {}) {
  let status = store.state.sync && 'checking';
  let keys;       // for the code in keysOf
  let keysOf;
  let running = null;
  let again = false;
  let socket;
  let answered = true;
  let retry;
  const listeners = new Set();
  const show = next => {
    if (status === next) return;
    status = next;
    listeners.forEach(listener => listener());
  };

  async function ask(id, method, query = '', body) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20_000);
    try {
      const reply = await fetch(`${service}/v1/lists/${id}${query}`, {
        method, body, signal: stop.signal, cache: 'no-store',
        ...(body && { headers: { 'content-type': 'application/octet-stream' } }),
      });
      const data = reply.status === 200 ? new Uint8Array(await reply.arrayBuffer()) : null;
      return { status: reply.status, version: Number(reply.headers.get('x-version')), data };
    } finally {
      clearTimeout(timer);
    }
  }
  const unexpected = reply => new Error(`The service said ${reply.status}`);

  /** Fetches anything new and sends anything unsent, until there's nothing left to do. */
  async function catchUp() {
    let missed = false;
    for (let tries = 0; tries < 20; tries++) {
      const { code, device, version } = store.state.sync ?? {};
      if (!code) return;
      if (keysOf !== code) { keys = await keysFor(code); keysOf = code; }
      // Sharing may have been stopped, or changed, while waiting for an answer.
      const stillOn = () => store.state.sync?.device === device;

      if (version > 0 || missed) {
        missed = false;
        const reply = await ask(keys.id, 'GET', `?since=${version}`);
        if (!stillOn()) return;
        if (reply.status === 410 || reply.status === 404) return ended();
        if (reply.status === 200) {
          const shared = await unlock(keys.key, reply.data);
          if (!stillOn()) return;
          if (shared.version > FORMAT) return show('update');
          store.receive(shared, reply.version);
        } else if (reply.status !== 204) throw unexpected(reply);
      }

      const { pending, seq, version: based } = store.state.sync;
      if (based > 0 && !pending.length) return show('ok');
      const lump = await lock(keys.key, store.sharedCopy());
      if (!stillOn()) return;
      if (store.state.sync.seq !== seq) continue; // changed again meanwhile
      const reply = await ask(keys.id, 'PUT', `?version=${based}`, lump);
      if (!stillOn()) return;
      if (reply.status === 204) store.sent(seq, reply.version);
      else if (reply.status === 410 || reply.status === 404) return ended();
      else if (reply.status === 413) return show('full');
      else if (reply.status === 409) missed = true; // someone got there first, or it arrived but the answer was lost
      else throw unexpected(reply);
    }
    throw new Error('Too busy');
  }

  function ended() {
    stop();
    store.stopSharing();
    onEnded?.();
  }

  /** Safe to call at any time, as often as you like. */
  function sync() {
    if (!store.state.sync) return Promise.resolve();
    if (running) { again = true; return running; }
    clearTimeout(retry);
    running = catchUp().then(() => listen(), () => {
      if (!store.state.sync) return;
      show('waiting');
      clearTimeout(retry);
      retry = setTimeout(sync, 10_000);
    }).finally(() => {
      running = null;
      if (again) { again = false; sync(); }
    });
    return running;
  }

  /** Hears straight away when someone else changes something, while the app is open. */
  function listen() {
    if (socket || !store.state.sync || document.hidden || !keys) return;
    const mine = new WebSocket(`${service.replace(/^http/, 'ws')}/v1/lists/${keys.id}/live`);
    socket = mine;
    answered = true;
    mine.onmessage = ({ data }) => {
      answered = true;
      if (data !== 'pong' && data !== String(store.state.sync?.version)) sync();
    };
    mine.onclose = () => { if (socket === mine) socket = null; };
  }
  function hangUp() {
    const old = socket;
    socket = null;
    old?.close();
  }
  function stop() {
    hangUp();
    clearTimeout(retry);
    show(null);
  }

  // Connections often die silently on phones, so check it's really there.
  const check = () => {
    if (document.hidden || !store.state.sync) return;
    if (socket?.readyState === WebSocket.OPEN) {
      if (answered) { answered = false; socket.send('ping'); return; }
      hangUp();
    }
    sync();
  };

  return {
    available: Boolean(service),
    get status() { return status; },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    sync,

    /** Starts watching. Returns a function that stops. */
    start() {
      if (!service) return () => {};
      const seen = () => { if (document.hidden) hangUp(); else sync(); };
      const unsubscribe = store.subscribe(() => { if (store.state.sync?.pending.length && !running) sync(); });
      const timer = setInterval(check, 20_000);
      document.addEventListener('visibilitychange', seen);
      addEventListener('online', sync);
      sync();
      return () => {
        unsubscribe();
        clearInterval(timer);
        document.removeEventListener('visibilitychange', seen);
        removeEventListener('online', sync);
        hangUp();
      };
    },

    async create() {
      store.startSharing(newCode());
      show('checking');
      await sync();
      if (store.state.sync?.version > 0) return;
      stop();
      store.stopSharing();
      throw new Error('No signal');
    },

    /** Returns what went wrong, if anything did: 'missing' or 'update'. No signal throws. */
    async join(code) {
      const { id, key } = await keysFor(code);
      const reply = await ask(id, 'GET');
      if (reply.status === 404 || reply.status === 410) return 'missing';
      if (reply.status !== 200) throw unexpected(reply);
      const shared = await unlock(key, reply.data);
      if (shared.version > FORMAT) return 'update';
      store.joinSharing(code, shared, reply.version);
      show('ok');
      await sync();
      return null;
    },

    /** Only this phone stops. Anything not yet sent is sent first, if there's a signal. */
    async leave() {
      await Promise.race([sync(), new Promise(done => setTimeout(done, 5000))]);
      stop();
      if (store.state.sync) store.stopSharing();
    },

    /** Everyone stops, and the shared copy is deleted. Each phone keeps its own. */
    async end() {
      const { id } = await keysFor(store.state.sync.code);
      const reply = await ask(id, 'DELETE');
      if (![204, 404, 410].includes(reply.status)) throw unexpected(reply);
      stop();
      if (store.state.sync) store.stopSharing();
    },
  };
}
