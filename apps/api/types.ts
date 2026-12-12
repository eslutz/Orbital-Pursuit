export type {
  Replay,
  Result as Mission,
} from "../../packages/simulation/index.js";
import type { Result as Mission } from "../../packages/simulation/index.js";
export interface Run {
  id: string;
  score: number;
  bonus: number;
  results: Mission[];
  date: string;
}
export interface Ranking {
  callsign: string;
  score: number;
  rank: number;
  date: string;
  results: Mission[];
  bonus: number;
}
export interface Room {
  id: string;
  name: string;
  owner: boolean;
  code: string | null;
  members: string[];
}
export interface Profile {
  callsign: string;
  best: number;
  rank: number | null;
  rooms: Room[];
  history: Run[];
  passkeys: { id: string; date: string }[];
  preferences: Record<string, unknown>;
}
export interface AuthResult {
  profile: Profile;
  recoveryCode?: string;
}
export interface Ticket {
  id: string;
  rules: string;
  expires: string;
}
