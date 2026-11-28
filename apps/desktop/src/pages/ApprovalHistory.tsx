import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef } from "@mui/x-data-grid";
import { toast } from "sonner";
import api from "../api/api";
import TransferReceipt from "../components/TransferReceipt";
import {
  exportStatusLabel,
  getExportHistoryRows,
  type ExportTransfer,
} from "./exportHistory";

type ApprovalTransfer = ExportTransfer & {
  fromUsername?: string | null;
};

function errorMessage(error: unknown, fallback: string) {
  if (
    typeof error !== "object" ||
    error === null ||
    !("response" in error) ||
    typeof error.response !== "object" ||
    error.response === null ||
    !("data" in error.response) ||
    typeof error.response.data !== "object" ||
    error.response.data === null ||
    !("message" in error.response.data)
  ) {
    return fallback;
  }

  const message = error.response.data.message;
  return typeof message === "string" ? message : fallback;
}

function transferItemsLabel(items: ApprovalTransfer[]) {
  return items
    .map((item) => {
      const identifier = item.productDetail?.serialNumber
        ? ` · Số hiệu ${item.productDetail.serialNumber}`
        : item.ammunition?.batch
          ? ` · Lô ${item.ammunition.batch}`
          : "";
      const quantity = item.ammunitionId
        ? ` · ${item.quantity} ${item.ammunition?.unit || "viên"}`
        : "";
      return `${item.product?.name || "Khí tài"}${identifier}${quantity}`;
    })
    .join(", ");
}

function summarizeItemValues(
  items: ApprovalTransfer[],
  getValue: (item: ApprovalTransfer) => string | null | undefined,
) {
  const values = new Set(
    items.map(getValue).filter((value): value is string => Boolean(value)),
  );
  return [...values].join(", ") || "-";
}

export default function ApprovalHistory() {
  const [pendingTransfers, setPendingTransfers] = useState<ApprovalTransfer[]>(
    [],
  );
  const [historyTransfers, setHistoryTransfers] = useState<ApprovalTransfer[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [rejectingTransfer, setRejectingTransfer] =
    useState<ApprovalTransfer | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [receiptTransfer, setReceiptTransfer] =
    useState<ApprovalTransfer | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<ApprovalTransfer[]>("/inventory/transfer/incoming"),
      api.get<ApprovalTransfer[]>("/inventory/transfer/approval-history"),
    ])
      .then(([pendingResponse, historyResponse]) => {
        if (!active) return;
        setPendingTransfers(pendingResponse.data);
        setHistoryTransfers(historyResponse.data);
      })
      .catch((error: unknown) => {
        if (active) {
          toast.error(errorMessage(error, "Không thể tải lịch sử phê duyệt"));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshVersion]);

  const respondToTransfer = async (
    transfer: ApprovalTransfer,
    accepted: boolean,
    reason?: string,
  ) => {
    setProcessingId(transfer.id);
    try {
      const endpoint = transfer.batchId
        ? `/inventory/transfer/batch/${encodeURIComponent(transfer.batchId)}/respond`
        : `/inventory/transfer/${transfer.id}/respond`;
      await api.patch(endpoint, {
        accepted,
        ...(reason ? { reason } : {}),
      });
      toast.success(
        accepted ? "Đã phê duyệt phiếu xuất kho" : "Đã từ chối phiếu xuất kho",
      );
      setRefreshVersion((version) => version + 1);
      return true;
    } catch (error) {
      toast.error(errorMessage(error, "Không thể xử lý phiếu xuất kho"));
      setRefreshVersion((version) => version + 1);
      return false;
    } finally {
      setProcessingId(null);
    }
  };

  const submitRejection = async () => {
    const reason = rejectionReason.trim();
    if (!rejectingTransfer || !reason) return;

    const succeeded = await respondToTransfer(
      rejectingTransfer,
      false,
      reason,
    );
    if (succeeded) {
      setRejectingTransfer(null);
      setRejectionReason("");
    }
  };

  const pendingRows = useMemo(
    () =>
      getExportHistoryRows(pendingTransfers).map((row) => ({
        ...row,
        requester: row.transfer.fromUsername || "-",
        productSummary: transferItemsLabel(row.items),
        unitSummary: summarizeItemValues(
          row.items,
          (item) => item.ammunition?.unit || item.product?.unit,
        ),
        classificationSummary: summarizeItemValues(
          row.items,
          (item) => item.product?.classification || item.product?.category?.name,
        ),
      })),
    [pendingTransfers],
  );
  const historyRows = useMemo(
    () =>
      getExportHistoryRows(historyTransfers).map((row) => ({
        ...row,
        requester: row.transfer.fromUsername || "-",
        productSummary: transferItemsLabel(row.items),
        unitSummary: summarizeItemValues(
          row.items,
          (item) => item.ammunition?.unit || item.product?.unit,
        ),
        classificationSummary: summarizeItemValues(
          row.items,
          (item) => item.product?.classification || item.product?.category?.name,
        ),
      })),
    [historyTransfers],
  );

  const pendingColumns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 70 },
    {
      field: "productSummary",
      headerName: "Khí tài trong phiếu",
      flex: 1.5,
      minWidth: 200,
    },
    { field: "unitSummary", headerName: "ĐVT", width: 90 },
    {
      field: "classificationSummary",
      headerName: "Phân cấp",
      minWidth: 120,
      flex: 0.7,
    },
    { field: "requester", headerName: "Đơn vị gửi", flex: 0.8 },
    { field: "toUsername", headerName: "Đơn vị nhận", flex: 0.8 },
    {
      field: "createdAt",
      headerName: "Ngày gửi",
      width: 130,
      valueGetter: (value) =>
        value ? new Date(value).toLocaleDateString("vi-VN") : "-",
    },
    {
      field: "actions",
      headerName: "Thao tác",
      width: 320,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <div className="flex items-center gap-2">
          <Button
            size="small"
            variant="outlined"
            onClick={() => setReceiptTransfer(params.row.transfer)}
          >
            Xem phiếu
          </Button>
          <Button
            size="small"
            color="success"
            variant="contained"
            disabled={processingId !== null}
            onClick={() => void respondToTransfer(params.row.transfer, true)}
          >
            Duyệt
          </Button>
          <Button
            size="small"
            color="error"
            variant="outlined"
            disabled={processingId !== null}
            onClick={() => {
              setRejectingTransfer(params.row.transfer);
              setRejectionReason("");
            }}
          >
            Từ chối
          </Button>
        </div>
      ),
    },
  ];

  const historyColumns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 70 },
    {
      field: "productSummary",
      headerName: "Khí tài trong phiếu",
      flex: 1.5,
      minWidth: 200,
    },
    { field: "unitSummary", headerName: "ĐVT", width: 90 },
    {
      field: "classificationSummary",
      headerName: "Phân cấp",
      minWidth: 120,
      flex: 0.7,
    },
    { field: "requester", headerName: "Tài khoản gửi", flex: 0.8 },
    { field: "toUsername", headerName: "Tài khoản nhận", flex: 0.8 },
    {
      field: "status",
      headerName: "Kết quả",
      width: 170,
      renderCell: (params) => (
        <Chip
          size="small"
          color={
            params.value === "ACCEPTED"
              ? "success"
              : params.value === "REJECTED"
                ? "error"
                : "info"
          }
          label={exportStatusLabel(params.value)}
        />
      ),
    },
    {
      field: "createdAt",
      headerName: "Ngày gửi",
      width: 100,
      valueGetter: (value) =>
        value ? new Date(value).toLocaleDateString("vi-VN") : "-",
    },
    {
      field: "details",
      headerName: "Phiếu",
      width: 130,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <Button
          size="small"
          variant="outlined"
          onClick={() => setReceiptTransfer(params.row.transfer)}
        >
          Xem phiếu
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-8 p-2">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-slate-800">
            Yêu cầu cần phê duyệt
          </h1>
        </div>
        <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div style={{ height: 450 }}>
            <DataGrid
              rows={pendingRows}
              columns={pendingColumns}
              loading={loading}
              pageSizeOptions={[10, 20, 50]}
              initialState={{
                pagination: { paginationModel: { pageSize: 10 } },
              }}
              localeText={{ noRowsLabel: "Không có yêu cầu cần phê duyệt" }}
              disableRowSelectionOnClick
            />
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h1 className="text-xl font-semibold text-slate-800">
          Lịch sử đã xử lý
        </h1>
        <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div style={{ height: 450 }}>
            <DataGrid
              rows={historyRows}
              columns={historyColumns}
              loading={loading}
              pageSizeOptions={[10, 20, 50]}
              initialState={{
                pagination: { paginationModel: { pageSize: 10 } },
              }}
              localeText={{ noRowsLabel: "Chưa có phiếu đã phê duyệt hoặc từ chối" }}
              disableRowSelectionOnClick
            />
          </div>
        </div>
      </section>

      <Dialog
        open={Boolean(rejectingTransfer)}
        onClose={() => {
          if (processingId === null) {
            setRejectingTransfer(null);
            setRejectionReason("");
          }
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Từ chối phiếu xuất kho</DialogTitle>
        <DialogContent>
          <p className="mb-3 text-sm text-slate-600">
            Nhập lý do từ chối
          </p>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            maxRows={8}
            required
            label="Lý do từ chối"
            value={rejectionReason}
            onChange={(event) => setRejectionReason(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 1000 } }}
            disabled={processingId !== null}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setRejectingTransfer(null);
              setRejectionReason("");
            }}
            disabled={processingId !== null}
          >
            Hủy
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => void submitRejection()}
            disabled={!rejectionReason.trim() || processingId !== null}
          >
            {processingId !== null ? "Đang xử lý..." : "Xác nhận từ chối"}
          </Button>
        </DialogActions>
      </Dialog>

      {receiptTransfer && (
        <TransferReceipt
          transfer={receiptTransfer}
          onClose={() => setReceiptTransfer(null)}
        />
      )}
    </div>
  );
}
