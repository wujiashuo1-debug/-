export type Role = "student" | "admin";
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}
export interface AdminInvite {
  id: string;
  codeHash: string;
  status: "active" | "disabled";
  expiresAt: string | null;
  maxUses: number | null;
  usedCount: number;
  createdBy: string;
  createdAt: string;
}
