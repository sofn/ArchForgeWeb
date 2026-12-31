import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Outlet, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";

interface MockAuthState {
  authenticated: boolean;
  user: { userId: number; username: string; passwordChangeRequired?: boolean } | null;
}

const storeMock = vi.hoisted(() => ({
  state: { authenticated: false, user: null } as MockAuthState,
}));

// Zustand's useStore reads getInitialState() during SSR, so inject explicit guard state for node rendering.
vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector: (state: MockAuthState) => unknown) => selector(storeMock.state),
}));

function renderGuard(initialEntry: string): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/:locale" element={<Outlet />}>
          <Route element={<ProtectedRoute />}>
            <Route path="profile" element={<div>protected-profile-marker</div>} />
            <Route path="write" element={<div>protected-write-marker</div>} />
            <Route path="change-password" element={<div>change-password-marker</div>} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

describe("ProtectedRoute node-rendered guard", () => {
  it("does not render private content for an unauthenticated visitor", () => {
    storeMock.state = { authenticated: false, user: null };
    expect(renderGuard("/en/profile")).not.toContain("protected-profile-marker");
  });

  it("blocks restricted sessions from every protected route except change-password", () => {
    storeMock.state = {
      authenticated: true,
      user: { userId: 1, username: "restricted", passwordChangeRequired: true },
    };
    expect(renderGuard("/en/profile")).not.toContain("protected-profile-marker");
    expect(renderGuard("/en/write")).not.toContain("protected-write-marker");
    expect(renderGuard("/en/change-password")).toContain("change-password-marker");
    expect(renderGuard("/en/change-password/")).toContain("change-password-marker");
  });

  it("allows ordinary authenticated sessions to access private pages", () => {
    storeMock.state = {
      authenticated: true,
      user: { userId: 1, username: "ordinary", passwordChangeRequired: false },
    };
    expect(renderGuard("/en/profile")).toContain("protected-profile-marker");
    storeMock.state = { user: { userId: 1, username: "ordinary" }, authenticated: true };
    expect(renderGuard("/en/profile")).toContain("protected-profile-marker");
  });
});
