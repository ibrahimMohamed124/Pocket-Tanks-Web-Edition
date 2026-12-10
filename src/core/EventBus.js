// ==========================================
// EVENT BUS — Pub/Sub for decoupled communication
// ==========================================

export class EventBus {
    constructor() {
        this._listeners = new Map(); // event -> Set<handler>
    }

    on(event, handler) {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, new Set());
        }
        this._listeners.get(event).add(handler);
        // Return unsubscribe function
        return () => this.off(event, handler);
    }

    off(event, handler) {
        const set = this._listeners.get(event);
        if (set) set.delete(handler);
    }

    emit(event, data) {
        const set = this._listeners.get(event);
        if (!set) return;
        for (const handler of set) {
            try {
                handler(data);
            } catch (err) {
                console.error(`EventBus error on "${event}":`, err);
            }
        }
    }

    // One-time listener
    once(event, handler) {
        const wrapper = (data) => {
            this.off(event, wrapper);
            handler(data);
        };
        this.on(event, wrapper);
    }

    clear() {
        this._listeners.clear();
    }
}
