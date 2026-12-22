import { Suspense } from "react";
import { Outlet } from "react-router";
import { RouteLoading } from "@/components/boundaries/RouteLoading";
import { BottomNav } from "@/components/layout/BottomNav";
import { Header } from "@/components/layout/Header";
import { SessionSync } from "@/components/providers/SessionSync";

export function AppLayout() {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <SessionSync />
      <Header />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-12 lg:px-8">
        <Suspense fallback={<RouteLoading />}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="border-border/60 text-muted-foreground hidden border-t py-6 text-center text-xs md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <span>ArchForgeWeb · Crafted with React Router, shadcn/ui &amp; TanStack</span>
          <span>Powered by ArchForge</span>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}
