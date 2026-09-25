export type AccountAction = "create" | "link" | "linked" | "blocked";
export interface AccountRow {
  id: string;
  name: string;
  batch: string;
  email: string;
  loginEmail: string;
  accountName: string;
  action: AccountAction;
  reason: string;
  revision: number;
  version: string;
  canEditEmail: boolean;
}
export interface AccountAudit {
  rows: AccountRow[];
  counts: { create: number; link: number; linked: number; blocked: number };
}
export interface AccountProvisionResult {
  audit: AccountAudit;
  created: number;
  linked: number;
}
