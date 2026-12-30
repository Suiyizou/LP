export type BookingStatusTone = "neutral" | "success" | "warning" | "danger";

export interface BookingAuditEntry {
  taskId: number;
  runId: number;
  customerId?: string;
  customerDisplayName?: string;
  customerUsername?: string;
  status: string;
  recordedAt: string;
}

export interface BookingList<Row> {
  items: Row[];
  nextBeforeId: number | null;
}
