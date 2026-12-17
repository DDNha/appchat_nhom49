import { useState } from "react";
import { Button } from "@heroui/react";
import { ArrowRightIcon, ShieldCheckIcon } from "lucide-react";
import toast from "react-hot-toast";
import { AppLogo } from "../AppLogo";
import { AuthCardShell } from "./AuthCardShell";
import { useAuthStore } from "../../store/useAuthStore";

const logoTileClassName = [
    "relative rounded-2xl bg-linear-to-b from-white to-[#f2f2f7] p-2",
    "shadow-lg shadow-black/8 ring-1 ring-black/8",
    "dark:from-[#2c2c2e] dark:to-[#1a1a1c] dark:shadow-black/50 dark:ring-white/12",
].join(" ");

const inputClassName = [
    "h-12 w-full rounded-2xl border border-black/10 bg-white/70 px-4 text-[15px] text-foreground",
    "placeholder:text-[#8E8E93] outline-none transition",
    "focus:border-accent focus:ring-2 focus:ring-accent/30",
    "dark:border-white/12 dark:bg-white/5 dark:placeholder:text-[#636366]",
].join(" ");

const submitButtonClassName = [
    "group relative h-13 overflow-hidden rounded-2xl text-[15px] font-semibold",
    "shadow-xl shadow-accent/45 dark:shadow-accent/35",
    "after:pointer-events-none after:absolute after:inset-0 after:rounded-2xl",
    "after:shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]",
    "dark:after:shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]",
].join(" ");

// Server chỉ cho phép chữ cái, số và dấu gạch dưới
const USERNAME_RE = /^[A-Za-z0-9_]+$/;

export function AuthActionPanel() {
    const login = useAuthStore((s) => s.login);
    const register = useAuthStore((s) => s.register);
    const isLoggingIn = useAuthStore((s) => s.isLoggingIn);
    const isSigningUp = useAuthStore((s) => s.isSigningUp);

    const [mode, setMode] = useState("login"); // "login" | "register"
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");

    const isRegister = mode === "register";
    const isBusy = isLoggingIn || isSigningUp;

    const switchMode = (next) => {
        setMode(next);
        setPassword("");
        setConfirm("");
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const user = username.trim();

        if (!user || !password) {
            toast.error("Nhập tên đăng nhập và mật khẩu");
            return;
        }
        if (!USERNAME_RE.test(user)) {
            toast.error("Tên đăng nhập chỉ gồm chữ cái, số và dấu gạch dưới");
            return;
        }

        if (isRegister) {
            if (password !== confirm) {
                toast.error("Mật khẩu nhập lại không khớp");
                return;
            }
            const ok = await register(user, password);
            if (ok) switchMode("login"); // tạo xong thì chuyển sang đăng nhập, giữ lại tên đăng nhập
            return;
        }

        // Đăng nhập thành công -> authUser được set, App tự chuyển sang trang chat
        await login(user, password);
    };

    return (
        <section className="relative flex flex-1 flex-col items-stretch justify-center overflow-hidden px-5 py-12 sm:px-10 md:px-14 md:py-10 lg:px-16">
            <AuthCardShell>
                <div className="mb-7 flex flex-col items-center text-center">
                    <div className="relative mb-5">
                        <div
                            aria-hidden
                            className="absolute -inset-3.5 rounded-[20px] bg-linear-to-br from-accent/22 via-accent/8 to-transparent opacity-90 blur-xl dark:from-accent/28 dark:via-accent/10"
                        />
                        <div className={logoTileClassName}>
                            <AppLogo size={52} className="rounded-xl" alt="" />
                        </div>
                    </div>

                    <h1 className="text-xl font-semibold">{isRegister ? "Tạo tài khoản" : "Đăng nhập"}</h1>
                    <p className="mt-1 text-sm text-[#8E8E93] dark:text-[#98989D]">
                        {isRegister ? "Chọn tên đăng nhập và mật khẩu" : "Nhập tài khoản để vào trò chuyện"}
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
                    <input
                        type="text"
                        name="username"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="Tên đăng nhập"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className={inputClassName}
                        aria-label="Tên đăng nhập"
                    />
                    <input
                        type="password"
                        name="password"
                        autoComplete={isRegister ? "new-password" : "current-password"}
                        placeholder="Mật khẩu"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={inputClassName}
                        aria-label="Mật khẩu"
                    />
                    {isRegister ? (
                        <input
                            type="password"
                            name="confirm"
                            autoComplete="new-password"
                            placeholder="Nhập lại mật khẩu"
                            value={confirm}
                            onChange={(e) => setConfirm(e.target.value)}
                            className={inputClassName}
                            aria-label="Nhập lại mật khẩu"
                        />
                    ) : null}

                    <Button
                        type="submit"
                        fullWidth
                        size="lg"
                        variant="primary"
                        isDisabled={isBusy}
                        className={`${submitButtonClassName} mt-2`}
                    >
                        <span className="relative z-1 flex items-center justify-center gap-2">
                            {isBusy ? "Đang xử lý..." : isRegister ? "Tạo tài khoản" : "Đăng nhập"}
                            {isBusy ? null : (
                                <ArrowRightIcon
                                    className="size-4 transition-transform group-hover:translate-x-0.5"
                                    aria-hidden
                                />
                            )}
                        </span>
                    </Button>
                </form>

                <p className="mt-5 text-center text-sm text-[#8E8E93] dark:text-[#98989D]">
                    {isRegister ? "Đã có tài khoản?" : "Chưa có tài khoản?"}{" "}
                    <button
                        type="button"
                        onClick={() => switchMode(isRegister ? "login" : "register")}
                        className="font-semibold text-accent hover:underline"
                    >
                        {isRegister ? "Đăng nhập" : "Tạo tài khoản"}
                    </button>
                </p>

                <div className="mt-7 flex items-center justify-center gap-2 border-t border-black/6 pt-5 text-[11px] text-[#8E8E93] dark:border-white/8 dark:text-[#636366]">
                    <ShieldCheckIcon
                        className="size-3.5 shrink-0 text-[#34C759] dark:text-[#30D158]"
                        strokeWidth={2}
                        aria-hidden
                    />
                    <span>Kết nối mã hóa TLS</span>
                </div>
            </AuthCardShell>
        </section>
    );
}