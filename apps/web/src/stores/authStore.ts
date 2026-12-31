import { create } from "zustand";
import { hasSessionCookie } from "@/lib/http/client";
import type { LoginUser } from "@/lib/api/auth";

export interface AuthUser {
  userId: number;
  username: string;
  nickname?: string;
  avatar?: string;
  passwordChangeRequired?: boolean;
}

interface AuthState {
  authenticated: boolean;
  user: AuthUser | null;
  setSession: (user: LoginUser) => void;
  setUser: (user: AuthUser | null) => void;
  clearSession: () => void;
  syncFromCookie: () => void;
}

/**
 * Client-side auth state store powered by Zustand.
 *
 * Credentials NEVER enter Zustand or localStorage — they stay in HttpOnly
 * cookies managed by the BFF. This store tracks only the non-sensitive
 * `hasSession` indicator and user profile snapshot.
 */
export const useAuthStore = create<AuthState>((set) => ({
  authenticated: hasSessionCookie(),
  user: null,
  setSession: (res) =>
    set({
      authenticated: true,
      user: {
        userId: res.userId,
        username: res.username,
        nickname: res.nickname,
        avatar: res.avatar,
        passwordChangeRequired: res.passwordChangeRequired === true,
      },
    }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ authenticated: false, user: null }),
  syncFromCookie: () => {
    const authenticated = hasSessionCookie();
    set(authenticated ? { authenticated } : { authenticated, user: null });
  },
}));
