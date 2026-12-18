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
      transports: ['websocket', 'polling']
    });
    for (const ev of Object.values(EVENTS)) {
      this.socket.on(ev, (data) => {
        const cbs = this.listeners.get(ev);
        if (cbs) cbs.forEach((fn) => fn(data));
      });
    }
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
