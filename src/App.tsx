import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CreateRoute, GameRoute, JoinRoute } from './components/RoomRoutes';
import { LobbyScreen } from './components/lobby/LobbyScreen';
import { useAuth } from './hooks/useAuth';
import { LanguageProvider, useLanguage } from './i18n';
import { LoadingScreen } from './ui/StatusScreens';
import { SvgDefs } from './ui/Tower';

// Partida de mentira para conferir o visual; não vai para a versão publicada.
const Preview = import.meta.env.DEV ? lazy(() => import('./components/debug/Preview')) : null;

const SignedIn: React.FC<{ children: (uid: string) => React.ReactNode }> = ({ children }) => {
    const { t } = useLanguage();
    const { user, signIn, loading, error } = useAuth();

    // Entrada anônima automática
    useEffect(() => {
        if (!user && !loading && !error) signIn();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- signIn é recriada a cada desenho
    }, [user, loading, error]);

    if (user) return children(user.uid);
    return (
        <>
            <LoadingScreen />
            {error && <div className="pn aviso" role="alert" style={{ '--b': '#FF6E8E' } as React.CSSProperties}>{t.ui_unknownError}</div>}
        </>
    );
};

function App() {
    return (
        <LanguageProvider>
            <SvgDefs />
            <BrowserRouter>
                <Routes>
                    {Preview && <Route path="/previa" element={<Suspense fallback={<LoadingScreen />}><Preview /></Suspense>} />}
                    <Route path="/" element={<SignedIn>{() => <LobbyScreen />}</SignedIn>} />
                    <Route path="/criar" element={<SignedIn>{uid => <CreateRoute uid={uid} />}</SignedIn>} />
                    <Route path="/entrar/:code" element={<SignedIn>{uid => <JoinRoute uid={uid} />}</SignedIn>} />
                    <Route path="/game/:code" element={<SignedIn>{uid => <GameRoute uid={uid} />}</SignedIn>} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </BrowserRouter>
        </LanguageProvider>
    );
}

export default App;
