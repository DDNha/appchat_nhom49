import { create } from "zustand";
import toast from "react-hot-toast";
import { chatClient } from "../lib/chatClient";

const SESSION_KEY = "chat-session"; // { user, code } — dùng cho RE_LOGIN (server giữ phiên 2 tiếng)

const loadSession = () => {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY));
    } catch {
        return null;
    }
};
const saveSession = () => {
    try {
        if (chatClient.user && chatClient.reloginCode) {
            localStorage.setItem(SESSION_KEY, JSON.stringify({ user: chatClient.user, code: chatClient.reloginCode }));
        }
    } catch {
        /* bỏ qua */
    }
};
const clearSession = () => {
    try {
        localStorage.removeItem(SESSION_KEY);
    } catch {
        /* bỏ qua */
    }
};

// API chỉ có username -> dùng username làm _id để các component cũ (so sánh _id/senderId) vẫn chạy
const toAppUser = (name) => ({ _id: name, username: name, fullName: name });

// Tránh tạo 2 kết nối khi nhiều nơi cùng gọi connect()
let connecting = null;
const withTimeout = (promise, ms = 8000) =>
    Promise.race([
        promise,
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Không kết nối được tới server")), ms),
        ),
    ]);
const rawEnsureConnected = () => {
    const state = chatClient.ws?.readyState;
    if (state === 1) return Promise.resolve();
    if (state === 0) {
        return new Promise((resolve, reject) => {
            let tries = 0;
            const t = setInterval(() => {
                if (chatClient.ws?.readyState === 1) {
                    clearInterval(t);
                    resolve();
                } else if (++tries > 100) {
                    clearInterval(t);
                    reject(new Error("Không kết nối được tới server"));
                }
            }, 100);
        });
    }
    if (!connecting) {
        connecting = chatClient.connect().finally(() => {
            connecting = null;
        });
    }
    return connecting;
};
const ensureConnected = () => withTimeout(rawEnsureConnected());

let offListeners = [];
let refreshingOnline = false;
let checkingAuth = false;

export const useAuthStore = create((set, get) => ({
    authUser: null,
    isCheckingAuth: true,
    isLoggingIn: false,
    isSigningUp: false,
    isSocketConnected: false,
    onlineUsers: [], // mảng username đang online

    // Khôi phục phiên bằng RE_LOGIN khi mở lại app / F5
    checkAuth: async () => {
        if (checkingAuth) return;
        checkingAuth = true;
        set({ isCheckingAuth: true });
        try {
            const session = loadSession();
            if (!session) {
                set({ authUser: null });
                return;
            }

            await ensureConnected();
            chatClient.user = session.user;
            chatClient.reloginCode = session.code;
            await chatClient.reLogin();
            saveSession();

            const user = toAppUser(session.user);
            set({ authUser: user });
            get().connectSocket(user);
        } catch (error) {
            console.error("Error in checkAuth:", error);
            clearSession();
            set({ authUser: null });
        } finally {
            set({ isCheckingAuth: false });
        }
    },

    login: async (user, pass) => {
        set({ isLoggingIn: true });
        try {
            await ensureConnected();
            await chatClient.login(user, pass);
            saveSession();

            const authUser = toAppUser(user);
            set({ authUser });
            get().connectSocket(authUser);
            return true;
        } catch (error) {
            toast.error(error.message || "Đăng nhập thất bại");
            return false;
        } finally {
            set({ isLoggingIn: false });
        }
    },

    register: async (user, pass) => {
        set({ isSigningUp: true });
        try {
            await ensureConnected();
            await chatClient.register(user, pass);
            toast.success("Tạo tài khoản thành công");
            return true;
        } catch (error) {
            toast.error(error.message || "Đăng ký thất bại");
            return false;
        } finally {
            set({ isSigningUp: false });
        }
    },

    logout: async () => {
        try {
            await chatClient.logout();
        } catch {
            /* mất kết nối thì vẫn cho thoát */
        }
        clearSession();
        get().clearAuth();
    },

    clearAuth: () => {
        clearSession();
        set({ authUser: null, isCheckingAuth: false, onlineUsers: [] });
        get().disconnectSocket();
    },

    // Giữ tên cũ cho tương thích: gắn listener trạng thái kết nối (kết nối đã mở ở login/checkAuth)
    connectSocket: (user) => {
        if (!user || offListeners.length) return;

        set({ isSocketConnected: chatClient.ws?.readyState === 1 });

        offListeners = [
            chatClient.on("open", () => set({ isSocketConnected: true })),
            chatClient.on("close", () => set({ isSocketConnected: false })),
            // Tự RE_LOGIN sau khi mất mạng -> server cấp code mới, lưu lại
            chatClient.on("relogin", () => saveSession()),
            chatClient.on("error", (e) => {
                // Lỗi nghiệp vụ từ server (vd "You are not in this room!"); bỏ qua Event lỗi mạng
                if (e instanceof Error) toast.error(e.message);
            }),
        ];
    },

    disconnectSocket: () => {
        offListeners.forEach((off) => off());
        offListeners = [];
        chatClient.disconnect();
        set({ isSocketConnected: false });
    },

    // API chỉ có CHECK_USER_ONLINE cho từng người -> gọi lần lượt (response không kèm tên user)
    refreshOnlineUsers: async (names = []) => {
        if (refreshingOnline || chatClient.ws?.readyState !== 1) return;
        refreshingOnline = true;
        try {
            const online = [];
            for (const name of names) {
                try {
                    if (await chatClient.isOnline(name)) online.push(name);
                } catch {
                    /* bỏ qua */
                }
            }
            set({ onlineUsers: online });
        } finally {
            refreshingOnline = false;
        }
    },
}));