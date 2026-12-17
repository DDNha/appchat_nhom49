// chatClient.js — WebSocket client cho chat API (wss://chat.longapp.io.vn/chat/chat)
// Chạy được trên trình duyệt và Node 22+ (dùng WebSocket có sẵn).
// Node cũ hơn: npm i ws, rồi truyền { WebSocketImpl: require('ws') } vào constructor.
// Lưu ý: việc lưu phiên (localStorage) do useAuthStore đảm nhiệm, file này chỉ giữ phiên trong bộ nhớ.

export class ChatClient {
    constructor(url = "wss://chat.longapp.io.vn/chat/chat", opts = {}) {
        this.url = url;
        this.WS = opts.WebSocketImpl || globalThis.WebSocket;
        this.timeout = opts.timeout ?? 10000;
        this.autoReconnect = opts.autoReconnect ?? true;
        this.ws = null;
        this.pending = new Map();   // event -> [{resolve, reject, timer}]  (server không có request id nên khớp theo tên event, FIFO)
        this.listeners = new Map(); // tên sự kiện client -> [fn]
        this.user = null;
        this.reloginCode = null;
        this.retry = 0;
        this.closedByUser = false;
        this._connecting = null;    // chống connect() chạy 2 lần (StrictMode, reconnect chồng nhau)
        this._reconnectTimer = null;
    }

    /* ---------- Sự kiện phía client: open, close, message, error, relogin ---------- */
    on(name, fn) {
        if (!this.listeners.has(name)) this.listeners.set(name, []);
        this.listeners.get(name).push(fn);
        return () => this.off(name, fn);
    }
    off(name, fn) {
        this.listeners.set(name, (this.listeners.get(name) || []).filter((f) => f !== fn));
    }
    _emit(name, payload) {
        (this.listeners.get(name) || []).forEach((f) => f(payload));
    }

    /* ---------- Kết nối ---------- */
    connect() {
        if (this._connecting) return this._connecting;
        if (this.ws && this.ws.readyState === 1) return Promise.resolve();

        this.closedByUser = false;
        clearTimeout(this._reconnectTimer);

        this._connecting = new Promise((resolve, reject) => {
            const ws = new this.WS(this.url);
            this.ws = ws;

            ws.onopen = async () => {
                this.retry = 0;
                this._emit("open");
                // Mất mạng rồi nối lại -> tự RE_LOGIN (chỉ khi phiên đang có trong bộ nhớ)
                if (this.user && this.reloginCode) {
                    try {
                        await this.reLogin();
                        this._emit("relogin", { user: this.user });
                    } catch (e) {
                        this.reloginCode = null; // session hết hạn (2 giờ), cần login lại
                        this._emit("error", e);
                    }
                }
                resolve();
            };
            ws.onerror = (e) => {
                this._emit("error", e);
                reject(e);
            };
            ws.onmessage = (ev) => this._handle(ev.data);
            ws.onclose = () => {
                if (this.ws !== ws) return; // socket cũ đã bị thay thế
                this._rejectAll(new Error("Connection closed"));
                this._emit("close");
                if (this.autoReconnect && !this.closedByUser) this._scheduleReconnect();
            };
        }).finally(() => {
            this._connecting = null;
        });

        return this._connecting;
    }

    disconnect() {
        this.closedByUser = true;
        clearTimeout(this._reconnectTimer);
        this.ws?.close();
    }

    _scheduleReconnect() {
        clearTimeout(this._reconnectTimer);
        const delay = Math.min(1000 * 2 ** this.retry++, 15000);
        this._reconnectTimer = setTimeout(() => this.connect().catch(() => {}), delay);
    }

    /* ---------- Gửi / nhận ---------- */
    _handle(raw) {
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }

        // Tin nhắn chat đẩy từ server (broadcast phòng / forward 1-1)
        if (msg.event === "SEND_CHAT" && msg.status === "success") {
            this._emit("message", msg.data); // {name, to, mes, type: 1=room | 0=people}
            return;
        }

        const queue = this.pending.get(msg.event);
        if (queue?.length) {
            const { resolve, reject, timer } = queue.shift();
            clearTimeout(timer);
            msg.status === "success" ? resolve(msg.data) : reject(new Error(msg.mes || "Unknown error"));
        } else if (msg.status === "error") {
            this._emit("error", new Error(`${msg.event}: ${msg.mes}`));
        }
    }

    _rejectAll(err) {
        for (const queue of this.pending.values()) queue.forEach((p) => { clearTimeout(p.timer); p.reject(err); });
        this.pending.clear();
    }

    _send(event, data, { expectReply = true } = {}) {
        if (this.ws?.readyState !== 1) return Promise.reject(new Error("WebSocket chưa kết nối"));
        const payload = { action: "onchat", data: { event, ...(data !== undefined && { data }) } };
        this.ws.send(JSON.stringify(payload));
        if (!expectReply) return Promise.resolve();

        return new Promise((resolve, reject) => {
            const entry = { resolve, reject };
            // Hết hạn thì gỡ entry khỏi hàng đợi, tránh nuốt nhầm reply muộn của request sau
            entry.timer = setTimeout(() => {
                const q = this.pending.get(event) || [];
                const i = q.indexOf(entry);
                if (i >= 0) q.splice(i, 1);
                reject(new Error(`${event} timeout`));
            }, this.timeout);
            if (!this.pending.has(event)) this.pending.set(event, []);
            this.pending.get(event).push(entry);
        });
    }

    /* ---------- Tài khoản ---------- */
    register(user, pass) { return this._send("REGISTER", { user, pass }); }

    async login(user, pass) {
        const d = await this._send("LOGIN", { user, pass });
        this.user = user;
        this.reloginCode = d.RE_LOGIN_CODE;
        return d;
    }

    async reLogin() {
        if (!this.user || !this.reloginCode) throw new Error("Không có phiên để RE_LOGIN");
        const d = await this._send("RE_LOGIN", { user: this.user, code: this.reloginCode });
        this.reloginCode = d.RE_LOGIN_CODE; // mã mới cho lần sau
        return d;
    }

    async logout() {
        try {
            return await this._send("LOGOUT");
        } finally {
            this.user = this.reloginCode = null;
        }
    }

    /* ---------- Phòng & danh sách ---------- */
    getUserList()         { return this._send("GET_USER_LIST"); }
    createRoom(name)      { return this._send("CREATE_ROOM", { name }); }
    joinRoom(name)        { return this._send("JOIN_ROOM", { name }); }
    outRoom(name)         { return this._send("OUT_ROOM", { name }); }
    getRoomMessages(name, page = 1)   { return this._send("GET_ROOM_CHAT_MES", { name, page }); }
    getPeopleMessages(name, page = 1) { return this._send("GET_PEOPLE_CHAT_MES", { name, page }); }

    /* ---------- Gửi tin ---------- */
    // Không chờ reply (reply của SEND_CHAT cũng là broadcast nên đi vào on("message")).
    sendToRoom(to, mes)   { return this._send("SEND_CHAT", { type: "room", to, mes }, { expectReply: false }); }
    sendToPerson(to, mes) { return this._send("SEND_CHAT", { type: "people", to, mes }, { expectReply: false }); }

    /* ---------- Tiện ích ---------- */
    async isOnline(user) { return (await this._send("CHECK_USER_ONLINE", { user })).status; }
    async userExists(user) { return (await this._send("CHECK_USER_EXIST", { user })).status; }
}
export const chatClient = new ChatClient();