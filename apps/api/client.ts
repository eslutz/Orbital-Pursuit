import {
  startRegistration,
  startAuthentication,
} from "@simplewebauthn/browser";
import type {
  PublicKeyCredentialRequestOptionsJSON,
  PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";
import type {
  Profile,
  Room,
  Ranking,
  AuthResult,
  Replay,
  Ticket,
  Run,
} from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(
    "/api" + url,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(response.status, error.message || "Service unavailable");
  }
  return response.json();
}
async function enroll(
  action: "register" | "add" | "recover",
  callsign?: string,
  code?: string,
) {
  const optionsJSON = await request<PublicKeyCredentialCreationOptionsJSON>(
    "/auth/start",
    { action, callsign, code },
  );
  const credential = await startRegistration({ optionsJSON });
  return request<AuthResult>("/auth/finish", { credential });
}
export const api = {
  me: () => request<Profile | null>("/me"),
  register: (callsign: string) => enroll("register", callsign),
  recover: (callsign: string, code: string) =>
    enroll("recover", callsign, code),
  addPasskey: () => enroll("add"),
  async login() {
    const optionsJSON = await request<PublicKeyCredentialRequestOptionsJSON>(
      "/auth/start",
      { action: "login" },
    );
    const credential = await startAuthentication({ optionsJSON });
    return request<AuthResult>("/auth/finish", { credential });
  },
  logout: () => request("/logout", {}),
  deleteAccount: () => request("/delete", {}),
  resetCode: () => request<{ recoveryCode: string }>("/reset-code", {}),
  removePasskey: (id: string) => request("/passkeys/remove", { id }),
  preferences: (preferences: Record<string, unknown>) =>
    request("/preferences", { preferences }),
  leaderboard: (room = "", limit = 10) =>
    request<Ranking[]>(
      "/leaderboard?" + new URLSearchParams({ room, limit: String(limit) }),
    ),
  createRoom: (name: string) => request<Room>("/rooms/create", { name }),
  joinRoom: (code: string) => request<Room>("/rooms/join", { code }),
  roomAction: (
    id: string,
    action: "rotate" | "revoke" | "leave" | "delete" | "remove",
    callsign?: string,
  ) => request("/rooms/manage", { id, action, callsign }),
  startRun: () => request<Ticket>("/runs/start", {}),
  submit: (id: string, events: Replay) =>
    request<Run>("/runs/submit", { id, events }),
};
