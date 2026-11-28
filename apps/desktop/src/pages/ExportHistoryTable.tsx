import { useState } from "react";
import { Delete } from "@mui/icons-material";
import { Box, Button, Chip } from "@mui/material";
import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef } from "@mui/x-data-grid";
import TransferReceipt from "../components/TransferReceipt";
import {
  exportStatusLabel,
  getExportHistoryRows,
  type ExportTransfer,
} from "./exportHistory";

type ExportHistoryTableProps = {
  transfers: ExportTransfer[];
  onDelete?: (transfer: ExportTransfer) => void;
};

export default function ExportHistoryTable({
  transfers,
  onDelete,
}: ExportHistoryTableProps) {
  const [receiptTransfer, setReceiptTransfer] = useState<ExportTransfer | null>(
    null,
  );
  const rows = getExportHistoryRows(transfers);

  function openTransferReceipt(transfer: ExportTransfer) {
    const items = transfer.batchId
      ? transfers.filter((item) => item.batchId === transfer.batchId)
      : transfer.items || [transfer];

    setReceiptTransfer({ ...transfer, items });
  }

  const columns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 80 },
    {
      field: "products",
      headerName: "Khí tài trong phiếu",
      flex: 1.5,
      minWidth: 250,
      sortable: false,
      renderCell: (params) => {
        const products = params.row.items
          .map((item: ExportTransfer) => {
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

        return (
          <span
            className="block w-full overflow-hidden text-ellipsis whitespace-nowrap text-sm"
            title={products}
          >
            {products}
          </span>
        );
      },
    },
    { field: "toUsername", headerName: "Tài khoản nhận", flex: 1 },
    { field: "approvalUsername", headerName: "Tài khoản phê duyệt", flex: 1 },
    {
      field: "status",
      headerName: "Trạng thái",
      width: 160,
      renderCell: (params) => (
        <Chip
          size="small"
          color={
            params.value === "ACCEPTED"
              ? "success"
              : params.value === "REJECTED"
                ? "error"
                : params.value === "PARTIAL"
                  ? "info"
                  : "warning"
          }
          label={exportStatusLabel(params.value)}
        />
      ),
    },
    {
      field: "createdAt",
      headerName: "Ngày lập",
      width: 160,
      valueGetter: (value) =>
        value ? new Date(value).toLocaleDateString("vi-VN") : "-",
    },
    {
      field: "receipt",
      headerName: "Phiếu",
      width: onDelete ? 240 : 120,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <div className="flex items-center gap-2">
          <Button
            size="small"
            variant="outlined"
            onClick={() => openTransferReceipt(params.row.transfer)}
          >
            Xem phiếu
          </Button>
          {onDelete && params.row.canDelete && (
            <Button
              size="small"
              color="error"
              variant="outlined"
              onClick={() => onDelete(params.row.transfer)}
              startIcon={<Delete />}
            >
              Xóa
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <div className="overflow-hidden rounded-xl bg-white shadow">
        <Box sx={{ height: 450, bgcolor: "background.paper" }}>
          <DataGrid
            rows={rows}
            columns={columns}
            pageSizeOptions={[10, 20, 50]}
            initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
            disableRowSelectionOnClick
          />
        </Box>
      </div>
      {receiptTransfer && (
        <TransferReceipt
          transfer={receiptTransfer}
          onClose={() => setReceiptTransfer(null)}
        />
      )}
    </>
  );
}
