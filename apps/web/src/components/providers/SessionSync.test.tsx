// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { SessionSync } from "@/components/providers/SessionSync";
import { useAuthStore } from "@/stores/authStore";
import { createReactHarness, type ReactHarness } from "@/test/react-harness";

const apiMocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getProfile: apiMocks.getProfile,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderSessionSync(harness: ReactHarness, queryClient: QueryClient, initialEntry: string) {
  return harness.render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <SessionSync />
        <LocationProbe />
        <Routes>
          <Route path="/:locale" element={<Outlet />}>
            <Route element={<ProtectedRoute />}>
              <Route path="profile" element={<div>profile-marker</div>} />
              <Route path="change-password" element={<div>change-password-marker</div>} />
            </Route>
            <Route index element={<div>home-marker</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function waitForCondition(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 50; i += 1) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
  throw new Error("Timed out waiting for condition");
}

describe("SessionSync passwordChangeRequired synchronization", () => {
  let harness: ReactHarness;
  let queryClient: QueryClient;
  let originalMatchMedia: typeof window.matchMedia;

  beforeEach(() => {
    originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
    apiMocks.getProfile.mockReset();
    harness = createReactHarness();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 0 } },
    });
  });

  afterEach(async () => {
    await harness.unmount();
    queryClient.clear();
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it("picks up an admin-forced password reset on reload even if cookie/store looked normal", async () => {
    useAuthStore.setState({
      authenticated: true,
      user: { userId: 7, username: "dave", passwordChangeRequired: false },
    });
    apiMocks.getProfile.mockResolvedValue({
      userId: 7,
      username: "dave",
      nickname: "Dave",
      avatar: "",
      passwordChangeRequired: true,
    });
    await renderSessionSync(harness, queryClient, "/en/profile");

    await waitForCondition(() => useAuthStore.getState().user?.passwordChangeRequired === true);
    await waitForCondition(
      () =>
        harness.container.querySelector('[data-testid="location"]')?.textContent ===
        "/en/change-password"
    );
    expect(harness.container.textContent).toContain("change-password-marker");
  });

  it("clears a stale restricted flag when the server reports false on profile reload", async () => {
    useAuthStore.setState({
      authenticated: true,
      user: { userId: 7, username: "dave", passwordChangeRequired: true },
    });
    apiMocks.getProfile.mockResolvedValue({
      userId: 7,
      username: "dave",
      nickname: "Dave",
      avatar: "",
      passwordChangeRequired: false,
    });
    await renderSessionSync(harness, queryClient, "/en/change-password");

    await waitForCondition(() => useAuthStore.getState().user?.passwordChangeRequired === false);
    expect(useAuthStore.getState().user?.username).toBe("dave");
  });
});
