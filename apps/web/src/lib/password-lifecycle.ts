import { createElement, type ReactElement } from "react";
import { Navigate } from "react-router";

/** Post-login/register landing path: restricted sessions always go to change-password first. */
export function authLandingPath(
  passwordChangeRequired: boolean | undefined,
  fallback: string,
  localePath: (path: string) => string
): string {
  return passwordChangeRequired ? localePath("/change-password") : fallback;
}

/** Guard element for auth pages when the current session already requires a password change. */
export function restrictedLandingGuard(
  authenticated: boolean,
  passwordChangeRequired: boolean,
  localePath: (path: string) => string
): ReactElement | null {
  if (authenticated && passwordChangeRequired) {
    return createElement(Navigate, { to: localePath("/change-password"), replace: true });
  }
  return null;
}
