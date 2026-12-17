import { WallpaperProvider } from "./context/WallpaperContext";
import { ThemeProvider } from "./context/ThemeContext";
import { Navigate, Route, Routes } from "react-router";
import ChatPage from "./pages/ChatPage";
import AuthPage from "./pages/AuthPage";
import PageLoader from "./components/PageLoader";
import { useAuthStore } from "./store/useAuthStore";
import { useEffect } from "react";

import { Toaster } from "react-hot-toast";

function App() {
    const authUser = useAuthStore((state) => state.authUser);
    const checkAuth = useAuthStore((state) => state.checkAuth);
    const isCheckingAuth = useAuthStore((state) => state.isCheckingAuth);

    // Khôi phục phiên (RE_LOGIN) một lần khi mở app
    useEffect(() => {
        checkAuth();
    }, [checkAuth]);

    if (isCheckingAuth) return <PageLoader />;

    const isSignedIn = !!authUser;

    return (
        <ThemeProvider>
            <WallpaperProvider>
                <Routes>
                    <Route path="/" element={isSignedIn ? <ChatPage /> : <Navigate to={"/auth"} replace />} />
                    <Route
                        path="/auth"
                        element={!isSignedIn ? <AuthPage /> : <Navigate to={"/"} replace />}
                    />
                </Routes>
                <Toaster />
            </WallpaperProvider>
        </ThemeProvider>
    );
}

export default App;