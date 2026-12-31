// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import ChangePasswordPage from "@/pages/ChangePasswordPage";
import LoginPage from "@/pages/LoginPage";
import { useAuthStore } from "@/stores/authStore";
import { createReactHarness, fillInput, submitForm, type ReactHarness } from "@/test/react-harness";
import RegisterPage from "./RegisterPage";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderLoginAt(harness: ReactHarness, initialEntry: string): Promise<void> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return harness.render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationProbe />
        <Routes>
          <Route path="/en/login" element={<LoginPage />} />
          <Route path="/en/register" element={<RegisterPage />} />
          <Route path="/en/change-password" element={<ChangePasswordPage />} />
          <Route path="/en/write" element={<div>write-page</div>} />
          <Route path="/en" element={<div>home-page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function stubLoginResponse(data: unknown, ok = true, status = 200): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(ok ? { code: 0, message: "ok", data } : data), {
          status,
          headers: { "Content-Type": "application/json" },
        })
    )
  );
}

describe("LoginPage and RegisterPage restricted password lifecycle", () => {
  let harness: ReactHarness;

  beforeEach(() => {
    harness = createReactHarness();
    useAuthStore.setState({ authenticated: false, user: null });
  });

  afterEach(async () => {
    await harness.unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("navigates restricted logins to change-password ignoring the from target", async () => {
    stubLoginResponse({
      userId: 3,
      username: "newbie",
      nickname: "New",
      avatar: "",
      passwordChangeRequired: true,
    });
    await renderLoginAt(harness, "/en/login?from=%2Fen%2Fwrite");

    const username = harness.container.querySelector<HTMLInputElement>("#login-username");
    const password = harness.container.querySelector<HTMLInputElement>("#login-password");
    const form = harness.container.querySelector("form");
    expect(username && password && form).toBeTruthy();
    await fillInput(username!, "newbie");
    await fillInput(password!, "OldPassw0rd");
    await submitForm(form!);
    await harness.flush();

    expect(useAuthStore.getState().authenticated).toBe(true);
    expect(useAuthStore.getState().user?.passwordChangeRequired).toBe(true);
    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/change-password"
    );
  });

  it("keeps ordinary login navigation to a safe internal target", async () => {
    stubLoginResponse({
      userId: 4,
      username: "writer",
      nickname: "W",
      avatar: "",
      passwordChangeRequired: false,
    });
    await renderLoginAt(harness, "/en/login?from=%2Fen%2Fwrite");
    await fillInput(
      harness.container.querySelector<HTMLInputElement>("#login-username")!,
      "writer"
    );
    await fillInput(
      harness.container.querySelector<HTMLInputElement>("#login-password")!,
      "Passw0rd1"
    );
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();

    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/write"
    );
    expect(useAuthStore.getState().user?.passwordChangeRequired).toBe(false);
  });

  it("redirects an already authenticated restricted visitor away from login and register", async () => {
    useAuthStore.setState({
      authenticated: true,
      user: { userId: 9, username: "locked", passwordChangeRequired: true },
    });
    await renderLoginAt(harness, "/en/login?from=/en/write");
    await harness.flush();
    expect(harness.container.textContent).toContain("Sign out");
    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/change-password"
    );

    await renderLoginAt(harness, "/en/register");
    await harness.flush();
    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/change-password"
    );
  });

  it("keeps a failed login on the login page with an error message", async () => {
    stubLoginResponse({ code: 401, message: "Bad credentials" }, false, 401);
    await renderLoginAt(harness, "/en/login");
    await fillInput(
      harness.container.querySelector<HTMLInputElement>("#login-username")!,
      "writer"
    );
    await fillInput(harness.container.querySelector<HTMLInputElement>("#login-password")!, "wrong");
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();

    expect(useAuthStore.getState().authenticated).toBe(false);
    expect(harness.container.querySelector('[role="alert"]')?.textContent).toContain(
      "Bad credentials"
    );
    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/login"
    );
  });
});
