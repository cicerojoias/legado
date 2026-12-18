import { Suspense } from "react";
import { Sidebar } from "@/components/navigation/sidebar";
import { BottomNav } from "@/components/navigation/bottom-nav";
import { NavigationProgress } from "@/components/navigation/navigation-progress";
import { PwaNavigationListener } from "@/components/navigation/pwa-navigation-listener";
import { WabUnreadProvider } from "@/components/navigation/wab-unread-provider";
import { PermissoesProvider } from "@/hooks/use-permissions";
import { getPermissoes } from "@/lib/permissoes";

export default async function ProtectedLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const permissoes = await getPermissoes();

    return (
        <PermissoesProvider value={permissoes}>
        <WabUnreadProvider>
        {/* Presa à tela, como a navegação: com 100dvh, o celular às vezes calculava 56 px a mais e a página inteira rolava. */}
        <div className="fixed inset-0 flex overflow-clip bg-background">
            <PwaNavigationListener />
            <Suspense fallback={null}>
                <NavigationProgress />
            </Suspense>

            {/* Desktop Sidebar (hidden on mobile) */}
            <div className="hidden md:flex">
                <Suspense fallback={null}>
                    <Sidebar />
                </Suspense>
            </div>

            {/* Main Content Area */}
            <main className="flex-1 min-w-0 overflow-y-auto pb-16 md:pb-0 has-[.inbox-shell]:overflow-clip has-[.inbox-shell]:pb-0 max-md:has-[.inbox-shell]:mb-16">
                {children}
            </main>

            {/* Mobile Bottom Navigation (hidden on desktop) */}
            <div className="md:hidden fixed bottom-0 left-0 right-0 z-50">
                <Suspense fallback={null}>
                    <BottomNav />
                </Suspense>
            </div>
        </div>
        </WabUnreadProvider>
        </PermissoesProvider>
    );
}
