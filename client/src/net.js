import { io } from 'socket.io-client';
import { EVENTS } from '../../shared/protocol.js';

class NetClient {
  constructor() {
    this.socket = null;
    this.listeners = new Map();
  }

connect() {
    if (this.socket) return this.socket;
    this.socket = io({
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
      timeout: 20000
    });
    for (const ev of Object.values(EVENTS)) {
      this.socket.on(ev, (data) => {
        const cbs = this.listeners.get(ev);
        if (cbs) cbs.forEach((fn) => fn(data));
      });
    }
    this.socket.on('connect_error', () => {
      const cbs = this.listeners.get(EVENTS.ERROR_MSG);
      if (cbs) cbs.forEach((fn) => fn('Connessione al server in corso... attendi qualche secondo.'));
    });
    return this.socket;
  }

  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev).add(fn);
    return () => this.listeners.get(ev)?.delete(fn);
  }

  emit(ev, payload) {
    this.connect().emit(ev, payload);
  }

  get id() {
    return this.socket?.id || null;
  }
}

export const net = new NetClient();
