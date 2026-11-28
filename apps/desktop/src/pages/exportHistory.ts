export type ExportTransfer = {
  id: number;
  batchId?: string | number | null;
  status: string;
  createdAt?: string | null;
  fromUsername?: string | null;
  toUsername?: string | null;
  approvalUsername?: string | null;
  fromWarehouseName?: string | null;
  toWarehouseName?: string | null;
  product?: {
    name?: string | null;
    unit?: string | null;
    classification?: string | null;
    category?: { name?: string | null } | null;
  } | null;
  productDetail?: { serialNumber?: string | null } | null;
  ammunitionId?: number | null;
  ammunition?: { batch?: string | null; unit?: string | null } | null;
  quantity?: number | null;
  items?: ExportTransfer[];
};

type ExportHistoryRow = {
  id: string | number;
  stt: number;
  items: ExportTransfer[];
  toUsername: string;
  approvalUsername: string;
  status: string;
  createdAt?: string | null;
  transfer: ExportTransfer & { items: ExportTransfer[]; status: string };
  canDelete: boolean;
};

export function getExportHistoryRows(
  transfers: ExportTransfer[],
): ExportHistoryRow[] {
  const groups = new Map<string | number, ExportTransfer[]>();
  for (const transfer of transfers) {
    const key = transfer.batchId || `transfer-${transfer.id}`;
    const group = groups.get(key) || [];
    group.push(transfer);
    groups.set(key, group);
  }

  return [...groups.values()].map((items, index) => {
    const transfer = items[0];
    const statuses = new Set(items.map((item) => item.status));
    const status = statuses.size === 1 ? transfer.status : "PARTIAL";
    return {
      id: transfer.batchId || transfer.id,
      stt: index + 1,
      items,
      toUsername: transfer.toUsername || "-",
      approvalUsername: transfer.approvalUsername || "-",
      status,
      createdAt: transfer.createdAt,
      transfer: { ...transfer, items, status },
      canDelete: items.every((item) => item.status !== "ACCEPTED"),
    };
  });
}

export function exportStatusLabel(status: string) {
  if (status === "PENDING") return "Chờ phê duyệt";
  if (status === "ACCEPTED") return "Đã phê duyệt";
  if (status === "REJECTED") return "Từ chối";
  if (status === "PARTIAL") return "Hoàn tất một phần";
  if (status === "IN_STOCK") return "Trong kho";
  if (status === "REPAIR") return "Sửa chữa";
  return "Đã biên chế";
}
