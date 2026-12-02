const KEY_NAME = "pixel-hearth:studio-key";

function randomKey() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The anonymous studio key that owns this browser's artworks. */
export function getStudioKey(): string {
  let key = localStorage.getItem(KEY_NAME);
  if (!key) {
    key = randomKey();
    localStorage.setItem(KEY_NAME, key);
  }
  return key;
}

export function setStudioKey(key: string) {
  localStorage.setItem(KEY_NAME, key.trim());
}

export type ArtworkSummary = {
  id: string;
  title: string;
  width: number;
  height: number;
  preset: string;
  thumbnail: string | null;
  updatedAt: string;
};

export type ArtworkData = {
  title: string;
  width: number;
  height: number;
  preset: string;
  palette: string[];
  frames: number[][];
  fps: number;
  thumbnail?: string | null;
};

export type Artwork = ArtworkData & { id: string; hasReference: boolean; updatedAt: string };

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("x-studio-key", getStudioKey());
  if (init.body && typeof init.body === "string") headers.set("content-type", "application/json");
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Request failed");
  }
  return res.json() as Promise<T>;
}

export const api = {
  list: () => request<ArtworkSummary[]>("/artworks"),
  get: (id: string) => request<Artwork>(`/artworks/${id}`),
  create: (data: ArtworkData) => request<{ id: string }>("/artworks", { method: "POST", body: JSON.stringify(data) }),
  update: (id: string, data: ArtworkData) => request<{ ok: true }>(`/artworks/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  remove: (id: string) => request<{ ok: true }>(`/artworks/${id}`, { method: "DELETE" }),
  uploadReference: (id: string, file: Blob) =>
    request<{ ok: true }>(`/artworks/${id}/reference`, { method: "PUT", body: file, headers: { "content-type": file.type } }),
  removeReference: (id: string) => request<{ ok: true }>(`/artworks/${id}/reference`, { method: "DELETE" }),
  async getReference(id: string): Promise<Blob | null> {
    const res = await fetch(`/api/artworks/${id}/reference`, { headers: { "x-studio-key": getStudioKey() } });
    return res.ok ? res.blob() : null;
  },
};
