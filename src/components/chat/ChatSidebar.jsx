import { useState } from "react";
import { Button, SearchField, Tabs } from "@heroui/react";
import { LogOutIcon, MessageSquareIcon, UsersIcon } from "lucide-react";
import toast from "react-hot-toast";

import { getInitials, useSelectedConversation } from "../../hooks/useSelectedConversation";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { APP_NAME, AppLogo } from "../AppLogo";
import { ConversationRow } from "./ConversationRow";

function mapUserForList(user, onlineUsers) {
    const name = user.fullName || user.username || String(user._id);
    const isOnline = onlineUsers.includes(user._id);

    return {
        conversationId: user._id,
        id: user._id,
        name,
        avatarUrl: user.profilePic,
        initials: getInitials(name),
        isOnline,
        peer: {
            name,
            avatarUrl: user.profilePic,
            initials: getInitials(name),
            isOnline,
        },
    };
}

function ChatSidebar() {
    const conversations = useChatStore((state) => state.conversations);
    const users = useChatStore((state) => state.users);

    const searchQuery = useChatStore((state) => state.searchQuery);
    const setSearchQuery = useChatStore((state) => state.setSearchQuery);

    const sidebarTab = useChatStore((state) => state.sidebarTab);
    const setSidebarTab = useChatStore((state) => state.setSidebarTab);

    const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
    const startChatWith = useChatStore((state) => state.startChatWith);
    const createRoom = useChatStore((state) => state.createRoom);
    const joinRoom = useChatStore((state) => state.joinRoom);

    const onlineUsers = useAuthStore((state) => state.onlineUsers);
    const authUser = useAuthStore((state) => state.authUser);
    const logout = useAuthStore((state) => state.logout);

    const { activeConversationId, isLargeScreen } = useSelectedConversation();

    const [target, setTarget] = useState("");
    const [isBusy, setIsBusy] = useState(false);

    // Chạy một hành động (chat mới / tạo phòng / vào phòng) theo tên đã nhập
    const runWithTarget = async (action) => {
        const name = target.trim();
        if (!name) {
            toast.error("Nhập tên người dùng hoặc tên phòng");
            return;
        }
        setIsBusy(true);
        try {
            const ok = await action(name);
            if (ok) setTarget("");
        } finally {
            setIsBusy(false);
        }
    };

    const normalizedSearchQuery = searchQuery.trim().toLowerCase();

    const conversationUsers = conversations.map((user) => mapUserForList(user, onlineUsers));
    const allUsers = users.map((user) => mapUserForList(user, onlineUsers));

    const filteredConversations = normalizedSearchQuery
        ? conversationUsers.filter((conversation) =>
            conversation.peer.name.toLowerCase().includes(normalizedSearchQuery),
        )
        : conversationUsers;

    const filteredUsers = normalizedSearchQuery
        ? allUsers.filter((user) => user.name.toLowerCase().includes(normalizedSearchQuery))
        : allUsers;

    return (
        <aside
            className={`w-full shrink-0 flex-col overflow-hidden border-r border-border lg:w-72 ${
                !isLargeScreen && activeConversationId ? "hidden lg:flex" : "flex"
            }`}
        >
            <div className="shrink-0 border-b border-border px-2 pb-2 pt-2.5 sm:px-3 sm:pt-3">
                <div className="flex items-center gap-2 px-0.5 sm:gap-2.5 sm:px-1">
                    <AppLogo size={32} className="size-8 shrink-0 rounded-[9px] sm:size-8.5" alt="" />
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-lg font-bold leading-tight tracking-tight sm:text-[22px]">
                            {APP_NAME}
                        </p>
                        {authUser ? (
                            <p className="truncate text-xs text-muted">{authUser.username}</p>
                        ) : null}
                    </div>
                    <Button
                        variant="ghost"
                        size="sm"
                        isIconOnly
                        className="shrink-0"
                        aria-label="Đăng xuất"
                        onPress={logout}
                    >
                        <LogOutIcon className="size-5" strokeWidth={2} aria-hidden />
                    </Button>
                </div>

                {/* Bắt đầu chat 1-1 hoặc quản lý phòng */}
                <div className="mt-2.5 flex flex-col gap-1.5 px-0.5 sm:px-1">
                    <input
                        type="text"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") runWithTarget(startChatWith);
                        }}
                        placeholder="Tên người dùng hoặc tên phòng"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-label="Tên người dùng hoặc tên phòng"
                        className="h-9 w-full rounded-xl border border-border bg-transparent px-3 text-sm outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30"
                    />
                    <div className="flex gap-1.5">
                        <Button
                            size="sm"
                            variant="primary"
                            className="flex-1"
                            isDisabled={isBusy}
                            onPress={() => runWithTarget(startChatWith)}
                        >
                            Chat
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            isDisabled={isBusy}
                            onPress={() => runWithTarget(createRoom)}
                        >
                            Tạo phòng
                        </Button>
                        <Button
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            isDisabled={isBusy}
                            onPress={() => runWithTarget(joinRoom)}
                        >
                            Vào phòng
                        </Button>
                    </div>
                </div>
            </div>

            <Tabs
                selectedKey={sidebarTab}
                onSelectionChange={(key) => setSidebarTab(String(key))}
                variant="secondary"
                className="flex flex-1 flex-col overflow-y-auto"
            >
                <div className="shrink-0 border-b border-border px-3 pb-2 pt-2">
                    <SearchField
                        fullWidth
                        variant="secondary"
                        className="w-full"
                        value={searchQuery}
                        onChange={setSearchQuery}
                    >
                        <SearchField.Group className="rounded-xl">
                            <SearchField.SearchIcon />
                            <SearchField.Input placeholder="Search" />
                            {searchQuery ? <SearchField.ClearButton /> : null}
                        </SearchField.Group>
                    </SearchField>
                </div>

                <Tabs.ListContainer className="shrink-0 border-b border-border px-2 pb-2 pt-1">
                    <Tabs.List className="w-full gap-0.5">
                        <Tabs.Tab id="chats" className="flex-1 justify-center gap-1.5">
                            <MessageSquareIcon className="size-3.5 opacity-80" aria-hidden />
                            Chats
                        </Tabs.Tab>
                        <Tabs.Tab id="users" className="flex-1 justify-center gap-1.5">
                            <UsersIcon className="size-3.5 opacity-80" aria-hidden />
                            Users
                        </Tabs.Tab>
                    </Tabs.List>
                </Tabs.ListContainer>

                <Tabs.Panel id="chats" className="flex-1 overflow-x-hidden overflow-y-auto outline-none">
                    {filteredConversations.length === 0 ? (
                        <p className="px-4 py-6 text-center text-sm text-muted">
                            {normalizedSearchQuery
                                ? "No conversations match your search."
                                : "Chưa có cuộc trò chuyện. Nhập tên ở trên để bắt đầu."}
                        </p>
                    ) : (
                        filteredConversations.map((conversation) => (
                            <ConversationRow
                                key={conversation.id}
                                user={conversation}
                                selected={conversation.id === activeConversationId}
                                onSelect={() => setActiveConversationId(conversation.id)}
                            />
                        ))
                    )}
                </Tabs.Panel>

                <Tabs.Panel id="users" className="flex-1 overflow-x-hidden overflow-y-auto outline-none">
                    {filteredUsers.length === 0 ? (
                        <p className="px-4 py-6 text-center text-sm text-muted">No people match your search.</p>
                    ) : (
                        filteredUsers.map((user) => (
                            <ConversationRow
                                key={user.conversationId}
                                user={user}
                                selected={user.conversationId === activeConversationId}
                                onSelect={() => setActiveConversationId(user.conversationId)}
                            />
                        ))
                    )}
                </Tabs.Panel>
            </Tabs>
        </aside>
    );
}
export default ChatSidebar;