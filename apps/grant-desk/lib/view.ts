export type ToolName = "stripe.refund" | "stripe.payout" | "customer.lookup";

export type Customer = {
  id: string;
  name: string;
  email: string;
  verified: boolean;
};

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
  limitPence: number;
  customers: Customer[];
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
  hasAmount: boolean;
  logSize: number;
  bundle: unknown;
};

export type ActInput = {
  tool: ToolName;
  customerId?: string;
  amountPence?: number;
};
