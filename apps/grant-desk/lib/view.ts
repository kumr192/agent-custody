export type ToolName = "Bash" | "Read" | "WebFetch";

export type CheckRow = {
  name: string;
  ok: boolean;
  detail?: string;
};

export type FieldRow = {
  field: string;
  provenance: string;
  value: string;
};

export type DeskInfo = {
  principal: string;
  agent: string;
  scopes: string[];
  issuedAt: string;
  expiresAt: string;
  policy: string;
  issuerKeyid: string;
  logSize: number;
  sample: true;
};

export type ReceiptView = {
  receiptId: string;
  tool: string;
  status: string;
  verified: boolean;
  headline: string;
  detail: string;
  checks: CheckRow[];
  fields: FieldRow[];
  hasCommand: boolean;
  logSize: number;
  bundle: unknown;
};

export type ActInput = {
  tool: ToolName;
  command?: string;
  path?: string;
};
