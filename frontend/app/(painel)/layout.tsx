import { AppSidebar } from "@/components/sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { getCurrentUser } from "@/services/auth";

export default async function PainelLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    const user = await getCurrentUser();

    return (
        <SidebarProvider>
            <AppSidebar user={user} />
            <main id="main-content" data-slot="app-content" className="app-content relative min-w-0 flex-1">
                <div data-slot="app-sidebar-toggle" className="absolute">
                    <SidebarTrigger className="size-9 border border-border text-muted-foreground" />
                </div>
                {children}
            </main>
        </SidebarProvider>
    );
}
