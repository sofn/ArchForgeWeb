// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import ChangePasswordPage from "@/pages/ChangePasswordPage";
import { ApiError } from "@/lib/http/errors";
import { useAuthStore } from "@/stores/authStore";
import {
  clickElement,
  createReactHarness,
  fillInput,
  submitForm,
  type ReactHarness,
} from "@/test/react-harness";

const apiMocks = vi.hoisted(() => ({
  changePassword: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  changePassword: apiMocks.changePassword,
  logout: apiMocks.logout,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderPage(harness: ReactHarness, queryClient: QueryClient): Promise<void> {
  return harness.render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/en/change-password"]}>
        <LocationProbe />
        <Routes>
          <Route path="/en/change-password" element={<ChangePasswordPage />} />
          <Route path="/en/login" element={<div>login-page-marker</div>} />
          <Route path="/en/profile" element={<div>profile-page-marker</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

async function fillPasswordForm(
  harness: ReactHarness,
  oldPassword: string,
  newPassword: string,
  confirmPassword = newPassword
): Promise<void> {
  await fillInput(harness.container.querySelector<HTMLInputElement>("#old-password")!, oldPassword);
  await fillInput(harness.container.querySelector<HTMLInputElement>("#new-password")!, newPassword);
  await fillInput(
    harness.container.querySelector<HTMLInputElement>("#confirm-password")!,
    confirmPassword
  );
}

describe("ChangePasswordPage", () => {
  let harness: ReactHarness;
  let queryClient: QueryClient;

  beforeEach(() => {
    harness = createReactHarness();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    apiMocks.changePassword.mockReset();
    apiMocks.logout.mockReset();
    useAuthStore.setState({
      authenticated: true,
      user: { userId: 5, username: "carol", passwordChangeRequired: true },
    });
  });

  afterEach(async () => {
    await harness.unmount();
    queryClient.clear();
  });

  it("shows the restricted context banner and keeps the session on a failed change", async () => {
    apiMocks.changePassword.mockRejectedValue(new ApiError("Old password is incorrect", 400));
    await renderPage(harness, queryClient);

    expect(harness.container.textContent).toContain("Change your password before continuing");
    await fillPasswordForm(harness, "WrongOld1", "NewPassw0rd");
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();

    const alerts = Array.from(harness.container.querySelectorAll('[role="alert"]')).map(
      (el) => el.textContent
    );
    expect(alerts.some((text) => text?.includes("Old password is incorrect"))).toBe(true);
    expect(apiMocks.changePassword).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().authenticated).toBe(true);
    expect(useAuthStore.getState().user?.username).toBe("carol");
    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/change-password"
    );
  });

  it("treats a non-true business payload as a failure without signing out", async () => {
    apiMocks.changePassword.mockResolvedValue(false);
    await renderPage(harness, queryClient);
    await fillPasswordForm(harness, "OldPassw0rd", "NewPassw0rd");
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();

    expect(useAuthStore.getState().authenticated).toBe(true);
    expect(harness.container.querySelector('[data-testid="location"]')?.textContent).toBe(
      "/en/change-password"
    );
  });

  it("clears auth state and navigates to login after a confirmed password change", async () => {
    apiMocks.changePassword.mockResolvedValue(true);
    await renderPage(harness, queryClient);
    await fillPasswordForm(harness, "OldPassw0rd", "NewPassw0rd");
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();

    expect(apiMocks.changePassword).toHaveBeenCalledTimes(1);
    expect(apiMocks.changePassword.mock.calls[0]?.[0]).toEqual({
      oldPassword: "OldPassw0rd",
      newPassword: "NewPassw0rd",
      confirmPassword: "NewPassw0rd",
    });
    expect(useAuthStore.getState().authenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(harness.container.textContent).toContain("login-page-marker");
  });

  it("rejects a mismatched or over-72-byte password before calling the server", async () => {
    await renderPage(harness, queryClient);

    await fillPasswordForm(harness, "OldPassw0rd", "NewPassw0rd", "Different1");
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();
    expect(harness.container.textContent).toContain("New passwords do not match");
    expect(apiMocks.changePassword).not.toHaveBeenCalled();

    const longPassword = `Aa1${"x".repeat(70)}`;
    await fillPasswordForm(harness, "OldPassw0rd", longPassword);
    await submitForm(harness.container.querySelector("form")!);
    await harness.flush();
    expect(harness.container.textContent).toContain("at most 72 bytes");
    expect(apiMocks.changePassword).not.toHaveBeenCalled();
    expect(useAuthStore.getState().authenticated).toBe(true);
  });

  it("lets a restricted user sign out and clears the store even if logout fails", async () => {
    apiMocks.logout.mockRejectedValue(new ApiError("Network error", 0));
    await renderPage(harness, queryClient);
    const signOutButton = Array.from(
      harness.container.querySelectorAll<HTMLButtonElement>('button[type="button"]')
    ).find((button) => button.textContent === "Sign out");
    expect(signOutButton).toBeTruthy();
    await clickElement(signOutButton!);
    await harness.flush();

    expect(apiMocks.logout).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().authenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(harness.container.textContent).toContain("login-page-marker");
  });

  it("offers voluntary change with cancel back to profile when not restricted", async () => {
    useAuthStore.setState({
      user: { userId: 5, username: "carol", passwordChangeRequired: false },
    });
    await renderPage(harness, queryClient);
    expect(harness.container.textContent).not.toContain("Change your password before continuing");
    const cancelButton = Array.from(
      harness.container.querySelectorAll<HTMLButtonElement>('button[type="button"]')
    ).find((button) => button.textContent === "Cancel");
    expect(cancelButton).toBeTruthy();
    await clickElement(cancelButton!);
    expect(harness.container.textContent).toContain("profile-page-marker");
  });
});
