import { getUser, type User } from "@netlify/identity";
import type { LogoSettings } from "./logo";

export function isAdmin(user: User | null | undefined) {
  if (!user) return false;
  const appRoles = (user.appMetadata?.roles as string[] | undefined) ?? [];
  return [...(user.roles ?? []), ...appRoles].includes("admin");
}

/** The current user if they're a logged-in admin, otherwise null. Never throws. */
export async function getAdmin(): Promise<User | null> {
  try {
    const user = await getUser();
    return isAdmin(user) ? user : null;
  } catch {
    return null;
  }
}

export type SavedLogo = {
  id: string;
  name: string;
  settings: LogoSettings;
  thumbnail: string | null;
  createdByEmail: string | null;
  createdAt: string;
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Make sure the session (and the nf_jwt cookie the server reads) is fresh.
  await getUser();
  const headers = new Headers(init.headers);
  if (init.body) headers.set("content-type", "application/json");
  const res = await fetch(`/api/admin${path}`, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Request failed");
  }
  return res.json() as Promise<T>;
}

export const adminApi = {
  me: () => request<{ id: string; email: string | null }>("/me"),
  listLogos: () => request<SavedLogo[]>("/logos"),
  saveLogo: (data: { name: string; settings: LogoSettings; thumbnail: string }) =>
    request<{ id: string }>("/logos", { method: "POST", body: JSON.stringify(data) }),
  deleteLogo: (id: string) => request<{ ok: true }>(`/logos/${id}`, { method: "DELETE" }),
};
