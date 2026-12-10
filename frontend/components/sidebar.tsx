'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeftRight, Boxes, Building2, LayoutDashboard, Tags, User as UserIcon, UsersRound } from 'lucide-react';
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
    SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { Logo } from './logo';
import { ThemeToggle } from './theme-toggle';
import { LogoutForm } from './users/account-access-form';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';
import { can, catalogPath, movementsPath } from '@/lib/access';
import type { Profile } from '@/types/user';

export function AppSidebar({ user }: { user: Profile }) {
    const router = useRouter();
    const pathname = usePathname();
    const { isMobile, setOpenMobile } = useSidebar();

    useEffect(() => {
        const refresh = () => {
            if (document.visibilityState === 'visible') router.refresh();
        };
        const interval = window.setInterval(refresh, 45_000);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(interval);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [router]);

    const groups = [
        { title: 'Visão geral', entries: [
            { label: 'Dashboard', href: can(user, 'dashboard') ? '/dashboard' : null, Icon: LayoutDashboard },
        ] },
        { title: 'Controle de estoque', entries: [
            { label: 'Produtos', href: catalogPath(user, 'products'), Icon: Boxes },
            { label: 'Movimentações', href: movementsPath(user), Icon: ArrowLeftRight },
        ] },
        { title: 'Administração', entries: [
            { label: 'Categorias', href: catalogPath(user, 'categories'), Icon: Tags },
            { label: 'Usuários', href: user.role !== 'user' ? '/users' : null, Icon: UsersRound },
            { label: 'Setores', href: user.role === 'master' ? '/sectors' : null, Icon: Building2 },
        ] },
        { title: 'Preferências', entries: [
            { label: 'Minha conta', href: '/conta', Icon: UserIcon },
        ] },
    ];

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader className="mx-3 mb-2 items-start border-b border-sidebar-border px-1 py-4 group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
                <Logo subtitle />
            </SidebarHeader>
            <SidebarContent role="navigation" aria-label="Navegação principal"
                className="gap-6 overflow-x-hidden px-2.5 pb-2 group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:overflow-y-auto group-data-[collapsible=icon]:px-1">
                {groups.filter(group => group.entries.some(entry => entry.href)).map(({ title, entries }) => (
                    <SidebarGroup key={title} className="shrink-0 overflow-hidden p-0.5">
                        <SidebarGroupLabel className="sidebar-group-label text-xs font-bold tracking-[0.4px] uppercase">{title}</SidebarGroupLabel>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                {entries.map(({ label, href, Icon }) => {
                                    if (!href) return null;
                                    const isActive = pathname === href || pathname.startsWith(href + '/');
                                    return (
                                        <SidebarMenuItem key={href}>
                                            <SidebarMenuButton asChild isActive={isActive} tooltip={label}
                                                className="sidebar-nav-link h-10 gap-2.5 font-medium group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:justify-center data-[active=true]:font-semibold data-[active=true]:text-sidebar-primary">
                                                <Link href={href} prefetch={false} aria-label={label} aria-current={isActive ? (pathname === href ? 'page' : 'location') : undefined} onClick={() => {
                                                    if (isMobile) setOpenMobile(false);
                                                }}><Icon className="text-sidebar-primary" aria-hidden="true" /><span className="group-data-[collapsible=icon]:sr-only">{label}</span></Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    );
                                })}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>
                ))}
            </SidebarContent>
            <SidebarFooter className="mx-3 shrink-0 gap-2 border-t border-sidebar-border px-1 py-3 group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:px-2">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Link href="/conta" prefetch={false} aria-label={`Minha conta, ${user.name}, ${user.email}`}
                            onClick={() => { if (isMobile) setOpenMobile(false); }}
                            className="flex min-w-0 items-center gap-2.5 rounded-md p-1 hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0">
                            {user.avatar ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={user.avatar} alt="" className="size-8 shrink-0 rounded-full object-cover" />
                            ) : (
                                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
                                    <UserIcon className="size-4 text-primary" aria-hidden="true" />
                                </div>
                            )}
                            <div className="min-w-0 flex-1 group-data-[collapsible=icon]:sr-only">
                                <p className="truncate text-sm font-semibold">{user.name}</p>
                                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                            </div>
                        </Link>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-64 wrap-anywhere">
                        <p>{user.name}</p>
                        <p>{user.email}</p>
                    </TooltipContent>
                </Tooltip>
                <div className="grid grid-cols-2 gap-2 group-data-[collapsible=icon]:grid-cols-1">
                    <ThemeToggle />
                    <LogoutForm className="w-full border-sidebar-border bg-sidebar" />
                </div>
            </SidebarFooter>
        </Sidebar>
    );
}
