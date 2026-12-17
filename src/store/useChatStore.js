import { create } from "zustand";
import { persist } from "zustand/middleware";

import { chatClient } from "../lib/chatClient";
import { useAuthStore } from "./useAuthStore";
import toast from "react-hot-toast";

/* ---------- Chuyển dữ liệu API -> shape mà các component cũ đang dùng ---------- */

// "2026-11-02 10:00:00" -> "2026-11-02T10:00:00"
const parseTime = (t) => (t ? String(t).replace(" ", "T") : new Date().toISOString());

const makeLocalId = () => `live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// API: { id, name, to, mes, createAt, type }  ->  { _id, senderId, receiverId, text, createdAt }
const toMessage = (m) => ({
    _id: m.id != null ? `m-${m.id}` : makeLocalId(),
    senderId: m.name,
    receiverId: m.to,
    text: m.mes,
    createdAt: parseTime(m.createAt),
    isRoom: m.type === 1,
});

// API: { name, type (1 = phòng, 0 = 1-1), actionTime } -> user/conversation
const toConversation = (c) => ({
    _id: c.name,
    username: c.name,
    fullName: c.name,
    isRoom: c.type === 1,
    type: c.type,
    updatedAt: c.actionTime ? parseTime(c.actionTime) : null,
});

const sortMessages = (list) =>
    [...list].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

const sortConversations = (list) =>
    [...list].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

const fetchConversationList = async () => sortConversations((await chatClient.getUserList()).map(toConversation));

let unsubscribeMessages = null;

export const useChatStore = create(
    persist(
        (set, get) => ({
            users: [], // các bạn chat 1-1 gần đây
            conversations: [], // cả phòng + 1-1, mới nhất trước
            messages: [],
            selectedUser: null,
            isConversationsLoading: false,
            isUsersLoading: false,
            isMessagesLoading: false,
            activeConversationId: null,
            searchQuery: "",
            sidebarTab: "chats",
            composerText: "",
            isSoundEnabled: true,
            isSendingMedia: false,

            findConversation: (id) => {
                const { conversations, users, selectedUser } = get();
                return (
                    conversations.find((c) => c._id === id) ||
                    users.find((u) => u._id === id) ||
                    (selectedUser?._id === id ? selectedUser : null)
                );
            },

            // API không có "danh sách toàn bộ user" -> chỉ có những người đã từng chat
            getUsers: async () => {
                set({ isUsersLoading: true });
                try {
                    const list = await fetchConversationList();
                    set({ users: list.filter((c) => !c.isRoom) });
                } catch (error) {
                    console.log("Error in get Users", error.message);
                } finally {
                    set({ isUsersLoading: false });
                }
            },

            getConversations: async () => {
                set({ isConversationsLoading: true });
                try {
                    const list = await fetchConversationList();
                    // giữ lại cuộc trò chuyện vừa mở mà server chưa ghi nhận (chưa gửi tin nào)
                    const selected = get().selectedUser;
                    const merged =
                        selected && !list.some((c) => c._id === selected._id) ? [selected, ...list] : list;

                    set({ conversations: merged, users: list.filter((c) => !c.isRoom) });

                    // cập nhật trạng thái online (không chặn UI)
                    useAuthStore.getState().refreshOnlineUsers(list.filter((c) => !c.isRoom).map((c) => c._id));
                } catch (error) {
                    console.log("Error in getConversations", error.message);
                } finally {
                    set({ isConversationsLoading: false });
                }
            },

            getMessages: async (userId, page = 1) => {
                if (!userId) return;
                set({ isMessagesLoading: true });
                try {
                    const conv = get().findConversation(userId);
                    let raw;

                    if (conv?.isRoom) {
                        await chatClient.joinRoom(userId).catch(() => {}); // đã là thành viên thì bỏ qua lỗi
                        const d = await chatClient.getRoomMessages(userId, page);
                        raw = d.chatMess || [];
                    } else {
                        raw = await chatClient.getPeopleMessages(userId, page);
                    }

                    // người dùng đã chuyển sang hội thoại khác trong lúc chờ -> bỏ kết quả cũ
                    const current = get().selectedUser?._id;
                    if (current && current !== userId) return;

                    set({ messages: sortMessages(raw.map(toMessage)) });
                } catch (error) {
                    toast.error(error.message || "Failed to load messages");
                } finally {
                    set({ isMessagesLoading: false });
                }
            },

            sendMessage: async (messageData) => {
                const { selectedUser } = get();
                const me = useAuthStore.getState().authUser;
                if (!selectedUser || !me) return false;

                // API hiện chỉ có tin nhắn văn bản
                const text = messageData?.text;
                if (!text) {
                    toast.error("Server chưa hỗ trợ gửi ảnh/video");
                    return false;
                }

                try {
                    if (selectedUser.isRoom) await chatClient.sendToRoom(selectedUser._id, text);
                    else await chatClient.sendToPerson(selectedUser._id, text);

                    // Thêm ngay vào khung chat (tin do chính mình gửi sẽ bị bỏ qua ở subscribeToMessages)
                    const localMessage = {
                        _id: makeLocalId(),
                        senderId: me._id,
                        receiverId: selectedUser._id,
                        text,
                        createdAt: new Date().toISOString(),
                        isRoom: !!selectedUser.isRoom,
                    };
                    set((state) => ({ messages: [...state.messages, localMessage], composerText: "" }));
                    get().getConversations();
                    return true;
                } catch (error) {
                    toast.error(error.message || "Failed to send message");
                    return false;
                }
            },

            subscribeToMessages: (userId) => {
                if (!userId) return;

                unsubscribeMessages?.();
                unsubscribeMessages = chatClient.on("message", (m) => {
                    const me = useAuthStore.getState().authUser?._id;
                    if (m.name === me) return; // tin của mình đã được thêm lúc gửi

                    // phòng: định danh theo tên phòng (m.to); 1-1: theo người gửi (m.name)
                    const conversationId = m.type === 1 ? m.to : m.name;
                    if (String(conversationId) === String(userId)) {
                        set({ messages: [...get().messages, toMessage(m)] });
                    }

                    get().getConversations();
                });
            },

            unsubscribeFromMessages: () => {
                unsubscribeMessages?.();
                unsubscribeMessages = null;
            },

            setSelectedUser: (selectedUser) => set({ selectedUser }),

            setActiveConversationId: (activeConversationId) => {
                set((state) => ({
                    activeConversationId,
                    selectedUser:
                        state.users.find((user) => user._id === activeConversationId) ||
                        state.conversations.find((user) => user._id === activeConversationId) ||
                        null,
                    messages: activeConversationId ? state.messages : [],
                }));
            },

            setSearchQuery: (searchQuery) => set({ searchQuery }),
            setSidebarTab: (sidebarTab) => set({ sidebarTab }),
            setComposerText: (composerText) => set({ composerText }),
            setSoundEnabled: (isSoundEnabled) => set({ isSoundEnabled }),

            sendTextMessage: async (conversationId) => {
                const messageText = get().composerText.trim();
                if (!conversationId || !messageText) return false;

                return get().sendMessage({ text: messageText });
            },

            // API chưa có upload ảnh/video -> giữ hàm để UI không lỗi
            sendMediaMessage: async ({ conversationId, file }) => {
                if (!conversationId || !file) return false;
                toast.error("Server chưa hỗ trợ gửi ảnh/video");
                return false;
            },

            /* ---------- Mới: bắt đầu chat với người chưa có trong danh sách / quản lý phòng ---------- */

            startChatWith: async (name) => {
                const username = String(name || "").trim();
                if (!username) return false;
                try {
                    if (!(await chatClient.userExists(username))) {
                        toast.error("Người dùng không tồn tại");
                        return false;
                    }
                    const conv = toConversation({ name: username, type: 0 });
                    set((state) => ({
                        conversations: state.conversations.some((c) => c._id === username)
                            ? state.conversations
                            : [conv, ...state.conversations],
                        selectedUser: conv,
                        activeConversationId: username,
                        messages: [],
                    }));
                    get().getMessages(username);
                    return true;
                } catch (error) {
                    toast.error(error.message);
                    return false;
                }
            },

            createRoom: async (name) => {
                try {
                    await chatClient.createRoom(name);
                    await get().getConversations();
                    return true;
                } catch (error) {
                    toast.error(error.message);
                    return false;
                }
            },

            joinRoom: async (name) => {
                try {
                    await chatClient.joinRoom(name);
                    await get().getConversations();
                    return true;
                } catch (error) {
                    toast.error(error.message);
                    return false;
                }
            },

            leaveRoom: async (name) => {
                try {
                    await chatClient.outRoom(name);
                    set((state) => ({
                        conversations: state.conversations.filter((c) => c._id !== name),
                        selectedUser: state.selectedUser?._id === name ? null : state.selectedUser,
                        activeConversationId: state.activeConversationId === name ? null : state.activeConversationId,
                    }));
                    return true;
                } catch (error) {
                    toast.error(error.message);
                    return false;
                }
            },
        }),
        {
            name: "imessage-storage",
            partialize: (state) => ({ isSoundEnabled: state.isSoundEnabled }),
        },
    ),
);