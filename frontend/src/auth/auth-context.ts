import { createContext } from "react";
import type { RegisterInput } from "../api/endpoints";
import type { SessionUser } from "../api/types";

export type SessionState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; user: SessionUser };

export interface AuthContextValue {
  session: SessionState;
  login(email: string, password: string): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
