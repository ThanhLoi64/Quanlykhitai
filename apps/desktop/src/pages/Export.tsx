import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef } from "@mui/x-data-grid";
import { Delete } from "@mui/icons-material";
import { toast } from "sonner";
import api from "../api/api";
import TransferReceipt from "../components/TransferReceipt";
import { useLocation } from "react-router-dom";

type Recipient = {
  userId: number;
  tenantId: number;
  username: string;
  fullName: string;
  isChildAccount: boolean;
  warehouses: { id: number; name: string }[];
};

type Approver = {
  id: number;
  username: string;
  fullName: string;
  role: string;
};

function statusLabel(status: string) {
  if (status === "PENDING") return "Chờ phê duyệt";
  if (status === "ACCEPTED") return "Đã phê duyệt";
  if (status === "REJECTED") return "Từ chối";
  if (status === "PARTIAL") return "Hoàn tất một phần";
  if (status === "IN_STOCK") return "Trong kho";
  if (status === "REPAIR") return "Sửa chữa";
  return "Đã biên chế";
}

function apiErrorMessage(error: unknown, fallback: string) {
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
  if (Array.isArray(message)) {
    return message.filter((part): part is string => typeof part === "string").join(", ") || fallback;
  }
  return typeof message === "string" ? message : fallback;
}

export default function Export() {
  const [products, setProducts] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [outgoing, setOutgoing] = useState<any[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [approvers, setApprovers] = useState<Approver[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<number | "all">("all");
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState("");
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([]);
  const [selectionMode, setSelectionMode] = useState<"equipment" | "ammunition">("equipment");
  const [ammunitionQuantities, setAmmunitionQuantities] = useState<Record<number, string>>({});
  const [recipientUserId, setRecipientUserId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [approvalUserId, setApprovalUserId] = useState("");
  const [loading, setLoading] = useState(false);
  const [receiptTransfer, setReceiptTransfer] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<"export" | "history">("export");
  const [ammunition, setAmmunition] = useState<any[]>([]);
  const exportMode = useLocation().pathname.endsWith("/ammunition") ? "ammunition" : "equipment";

  async function load() {
    try {
      const [productsRes, inventoryRes, outgoingRes, optionsRes, ammunitionRes] = await Promise.all([
        api.get("/products"),
        api.get("/inventory"),
        api.get("/inventory/transfer/outgoing"),
        api.get("/inventory/transfer/options"),
        api.get("/ammunition"),
      ]);
      setProducts(productsRes.data);
      setItems(inventoryRes.data);
      setOutgoing(outgoingRes.data);
      setRecipients(optionsRes.data.recipients);
      setApprovers(optionsRes.data.approvers);
      setAmmunition(ammunitionRes.data);
    } catch {
      toast.error("Không tải được dữ liệu xuất kho");
    }
  }

  useEffect(() => {
    load();
  }, []);

  const pendingByDetailId = useMemo(
    () => new Map(outgoing.filter((transfer) => transfer.status === "PENDING").map((transfer) => [transfer.productDetailId, transfer])),
    [outgoing],
  );
  const pendingByAmmunitionId = useMemo(
    () => new Map(outgoing.filter((transfer) => transfer.status === "PENDING" && transfer.ammunitionId).map((transfer) => [transfer.ammunitionId, transfer])),
    [outgoing],
  );
  const transferGroups = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const transfer of outgoing) {
      const key = transfer.batchId || `transfer-${transfer.id}`;
      const group = groups.get(key) || [];
      group.push(transfer);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [outgoing]);

  function openTransferReceipt(transfer: any) {
    const items = transfer.batchId
      ? outgoing.filter((item) => item.batchId === transfer.batchId)
      : transfer.items || [transfer];

    setReceiptTransfer({ ...transfer, items });
  }

  const categories = [
    ...new Map(
      products
        .filter((product) => {
          const productText = `${product.name || ""} ${product.category?.name || ""}`.toLowerCase();
          return !/đạn|dan duoc|ammunition/.test(productText);
        })
        .map((product) => [product.category?.id ?? product.categoryId, product.category]),
    ).values(),
  ].filter(Boolean);

  const equipmentItems = items.filter((item) => {
    const productText = `${item.product?.name || ""} ${item.product?.category?.name || ""}`.toLowerCase();
    const isAmmo = /đạn|dan duoc|ammunition/.test(productText);
    return !isAmmo && (item.status === "IN_STOCK" || pendingByDetailId.has(item.id));
  });

  const filteredItems = equipmentItems.filter((item) => {
    const categoryMatches = selectedCategory === "all"
      || item.product?.categoryId === Number(selectedCategory)
      || item.product?.category?.id === Number(selectedCategory);
    return categoryMatches;
  });

  const rows = filteredItems.map((item, index) => {
    const pending = pendingByDetailId.get(item.id);
    return {
      id: item.id,
      stt: index + 1,
      product: item.product?.name || "-",
      serialNumber: item.serialNumber || "-",
      importOrder: item.importOrder || "-",
      warehouse: item.warehouse?.name || "-",
      status: pending ? "PENDING" : item.status,
      transfer: pending,
      raw: item,
    };
  });

  const columns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 80 },
    { field: "product", headerName: "Loại khí tài", flex: 1 },
    { field: "serialNumber", headerName: "Số hiệu", flex: 1 },
    { field: "importOrder", headerName: "Lệnh nhập kho", flex: 1 },
    { field: "warehouse", headerName: "Đầu mối", flex: 1 },
    {
      field: "status",
      headerName: "Trạng thái",
      width: 170,
      renderCell: (params) => (
        <Chip
          size="small"
          color={params.value === "PENDING" ? "warning" : "success"}
          label={statusLabel(params.value)}
        />
      ),
    },
  ];

  const historyColumns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 80 },
    {
      field: "products",
      headerName: "Sản phẩm trong phiếu",
      flex: 1.5,
      minWidth: 250,
      sortable: false,
      renderCell: (params) => (
        <span
          className="block w-full overflow-hidden text-ellipsis whitespace-nowrap text-sm"
          title={params.row.items.map((item: any) => {
            const identifier = item.productDetail?.serialNumber
              ? ` · Số hiệu ${item.productDetail.serialNumber}`
              : item.ammunition?.batch
                ? ` · Lô ${item.ammunition.batch}`
                : "";
            const quantity = item.ammunitionId
              ? ` · ${item.quantity} ${item.ammunition?.unit || "viên"}`
              : "";
            return `${item.product?.name || "Sản phẩm"}${identifier}${quantity}`;
          }).join(", ")}
        >
          {params.row.items.map((item: any) => {
            const identifier = item.productDetail?.serialNumber
              ? ` · Số hiệu ${item.productDetail.serialNumber}`
              : item.ammunition?.batch
                ? ` · Lô ${item.ammunition.batch}`
                : "";
            const quantity = item.ammunitionId
              ? ` · ${item.quantity} ${item.ammunition?.unit || "viên"}`
              : "";
            return `${item.product?.name || "Sản phẩm"}${identifier}${quantity}`;
          }).join(", ")}
        </span>
      ),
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
          label={statusLabel(params.value)}
        />
      ),
    },
    {
      field: "createdAt",
      headerName: "Ngày lập",
      width: 160,
      valueGetter: (value) => value ? new Date(value).toLocaleDateString("vi-VN") : "-",
    },
    {
      field: "receipt",
      headerName: "Phiếu",
      width: 240,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <div className="flex items-center gap-2">
          <Button size="small" variant="outlined" onClick={() => openTransferReceipt(params.row.transfer)}>
            Xem phiếu
          </Button>
          {params.row.canDelete && (
            <Button size="small" color="error" variant="outlined" onClick={() => deleteTransfer(params.row.transfer)} startIcon={<Delete />}>
              Xóa
            </Button>
          )}
        </div>
      ),
    },
  ];

  const historyRows = transferGroups.map((items, index) => {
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

  const ammunitionColumns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 80 },
    { field: "product", headerName: "Loại đạn",flex: 1, minWidth: 150 },
    { field: "batch", headerName: "Lô", minWidth: 150 },
    { field: "unit", headerName: "Đơn vị tính", width: 100 },
    { field: "quantity", headerName: "Tồn kho", width: 100 },
    { field: "productionYear", headerName: "Năm sản xuất", width: 150 },
    { field: "warehouse", headerName: "Đầu mối", flex: 1.1, minWidth: 100 },
    {
      field: "status",
      headerName: "Trạng thái",
      width: 160,
      renderCell: (params) => params.row.pending
        ? <Chip size="small" color="warning" label="Đang chờ duyệt" />
        : <Chip size="small" color="success" label="Sẵn sàng xuất" />,
    },
  ];

  const ammunitionRows = ammunition.map((item, index) => ({
    id: item.id,
    stt: index + 1,
    product: item.product?.name || "-",
    batch: item.batch,
    unit: item.unit || "viên",
    quantity: item.quantity,
    productionYear: item.productionYear,
    warehouse: item.warehouse?.name || "-",
    pending: pendingByAmmunitionId.get(item.id),
    raw: item,
  }));

  const activeSelectionIds = selectionMode === exportMode ? selectedItemIds : [];
  const selectedExportItems = activeSelectionIds
    .map((id) =>
      exportMode === "ammunition"
        ? ammunition.find((item) => item.id === id)
        : items.find((item) => item.id === id),
    )
    .filter(Boolean);
  const selectableItems = exportMode === "ammunition"
    ? ammunition.filter((item) => !pendingByAmmunitionId.has(item.id))
    : filteredItems.filter((item) => item.status === "IN_STOCK");
  const normalizedSearchQuery = productSearchQuery.trim().toLocaleLowerCase();
  const searchedItems = selectableItems.filter((item) => {
    if (!normalizedSearchQuery) return true;
    const searchableText = [
      item.product?.name,
      item.product?.category?.name,
      item.serialNumber,
      item.importOrder,
      item.batch,
      item.unit,
      item.warehouse?.name,
      item.productionYear,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase();
    return searchableText.includes(normalizedSearchQuery);
  });

  const toggleExportItem = (id: number) => {
    setSelectedItemIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id],
    );
    if (exportMode === "ammunition") {
      setAmmunitionQuantities((current) => {
        if (selectedItemIds.includes(id)) {
          const next = { ...current };
          delete next[id];
          return next;
        }
        return { ...current, [id]: "1" };
      });
    }
  };

  const openExportDialog = () => {
    setProductSearchQuery("");
    if (selectionMode !== exportMode) {
      setSelectionMode(exportMode);
      setSelectedItemIds([]);
      setAmmunitionQuantities({});
    }
    setExportDialogOpen(true);
  };

  async function createExport() {
    if (
      !selectedExportItems.length ||
      !recipientUserId ||
      !warehouseId ||
      (approvalRequired && !approvalUserId)
    ) {
      toast.error(
        approvalRequired
          ? "Vui lòng chọn khí tài, tài khoản nhận, kho nhận và cấp phê duyệt"
          : "Vui lòng chọn khí tài, tài khoản nhận và kho nhận",
      );
      return;
    }

    if (
      exportMode === "ammunition" &&
      selectedExportItems.some((item) => {
        const quantity = Number(ammunitionQuantities[item.id]);
        return !Number.isInteger(quantity) || quantity <= 0 || quantity > item.quantity;
      })
    ) {
      toast.error("Vui lòng nhập số lượng hợp lệ cho từng loại đạn đã chọn");
      return;
    }

    setLoading(true);
    let createdCount = 0;
    let failures: Array<{ index: number; message: string }> = [];
    try {
      const response = await api.post("/inventory/transfer/batch", {
        items: selectedExportItems.map((item) =>
          exportMode === "ammunition"
            ? {
                ammunitionId: item.id,
                quantity: Number(ammunitionQuantities[item.id]),
              }
            : { productDetailId: item.id },
        ),
        toUserId: Number(recipientUserId),
        toWarehouseId: Number(warehouseId),
        ...(approvalRequired && { approvalUserId: Number(approvalUserId) }),
      });
      createdCount = response.data.created.length;
      failures = response.data.failures;
    } catch (error: unknown) {
      failures = selectedExportItems.map((_, index) => ({
        index,
        message: apiErrorMessage(error, "Không thể tạo phiếu xuất kho"),
      }));
    }

    if (createdCount > 0) {
      toast.success(
        approvalRequired
          ? `Đã tạo 1 phiếu xuất kho gồm ${createdCount} sản phẩm, chờ phê duyệt`
          : `Đã xuất ${createdCount} sản phẩm trong 1 phiếu cho tài khoản nhánh con`,
      );
      await load();
    }

    if (failures.length > 0) {
      const failedIds = failures
        .map((failure) => selectedExportItems[failure.index]?.id)
        .filter((id): id is number => typeof id === "number");
      setSelectedItemIds(failedIds);
      toast.error(
        `${failedIds.length} sản phẩm chưa xuất được: ${failures[0].message}`,
      );
    } else {
      setExportDialogOpen(false);
      setSelectedItemIds([]);
      setAmmunitionQuantities({});
      setRecipientUserId("");
      setWarehouseId("");
      setApprovalUserId("");
    }

    setLoading(false);
  }

  async function deleteTransfer(transfer: any) {
    if (transfer.status === "ACCEPTED") return;
    if (!window.confirm("Bạn có chắc muốn xóa phiếu xuất kho này không?")) return;

    try {
      await api.delete(`/inventory/transfer/${transfer.id}`);
      toast.success("Đã xóa phiếu xuất kho");
      await load();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "Không thể xóa phiếu xuất kho");
    }
  }

  const selectedRecipient = recipients.find((recipient) => recipient.userId === Number(recipientUserId));
  const approvalRequired = !selectedRecipient?.isChildAccount;

  return (
    <div className="space-y-6 p-2">
      {/* <div>
        <h1 className="text-2xl font-bold">{exportMode === "ammunition" ? "XUẤT KHO ĐẠN DƯỢC" : "XUẤT KHO VŨ KHÍ - KHÍ TÀI"}</h1>
        <p className="mt-2 text-sm text-slate-500">Theo dõi các phiếu xuất kho và trạng thái phê duyệt.</p>
      </div> */}

      <div className="flex gap-2 border-b border-slate-200">
  <button
    onClick={() => setActiveTab("export")}
    className={`border-b-2 px-5 py-3 font-semibold ${
      activeTab === "export"
        ? "border-blue-600 text-blue-600"
        : "border-transparent text-slate-500"
    }`}
  >
    Xuất kho
  </button>

  <button
    onClick={() => setActiveTab("history")}
    className={`border-b-2 px-5 py-3 font-semibold ${
      activeTab === "history"
        ? "border-blue-600 text-blue-600"
        : "border-transparent text-slate-500"
    }`}
  >
    Lịch sử xuất kho
    <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs">
      {historyRows.length}
    </span>
  </button>

  <div className="ml-auto">
    <Button
      variant="contained"
      color="warning"
      onClick={openExportDialog}
    >
      Chọn khí tài xuất kho
      {activeSelectionIds.length > 0 && ` (${activeSelectionIds.length})`}
    </Button>
  </div>
</div>

      {activeTab === "export" ? <>

      {exportMode === "equipment" ? <div className="overflow-hidden rounded-xl bg-white shadow">
        <div className="border-b px-4 pt-2">
          <div className="flex items-center gap-2 overflow-x-auto">
            {categories.map((category) => (
              <button key={category.id} onClick={() => setSelectedCategory(category.id)} className={`whitespace-nowrap border-b-2 px-5 py-3 font-semibold ${selectedCategory === category.id ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"}`}>
                {category.name}
              </button>
            ))}
          </div>
        </div>
        <Box sx={{ height: 450, bgcolor: "background.paper" }}>
          <DataGrid rows={rows} columns={columns} pageSizeOptions={[10, 20, 50]} initialState={{ pagination: { paginationModel: { pageSize: 10 } } }} disableRowSelectionOnClick />
        </Box>
      </div> : <div className="overflow-hidden rounded-xl bg-white shadow">
        <Box sx={{ height: 450, bgcolor: "background.paper" }}>
          <DataGrid rows={ammunitionRows} columns={ammunitionColumns} pageSizeOptions={[10, 20, 50]} initialState={{ pagination: { paginationModel: { pageSize: 10 } } }} disableRowSelectionOnClick />
        </Box>
      </div>}
      </> : <div className="overflow-hidden rounded-xl bg-white shadow">
        <Box sx={{ height: 450, bgcolor: "background.paper" }}>
          <DataGrid rows={historyRows} columns={historyColumns} pageSizeOptions={[10, 20, 50]} initialState={{ pagination: { paginationModel: { pageSize: 10 } } }} disableRowSelectionOnClick />
        </Box>
      </div>}

      <Dialog
        open={exportDialogOpen}
        onClose={() => !loading && setExportDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          Chọn {exportMode === "ammunition" ? "đạn dược" : "khí tài"} để xuất kho
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-5">
            {exportMode === "equipment" && (
              <div className="flex gap-2 overflow-x-auto border-b">
                {categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setSelectedCategory(category.id)}
                    className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${selectedCategory === category.id ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"}`}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            )}

            <section>
              <h3 className="mb-2 font-semibold">Danh sách có thể xuất</h3>
              <input
                type="search"
                value={productSearchQuery}
                onChange={(event) => setProductSearchQuery(event.target.value)}
                placeholder="Tìm theo tên, số hiệu, lô hoặc đầu mối..."
                aria-label="Tìm kiếm khí tài có thể xuất"
                className="mb-3 w-full rounded-lg border px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              <TableContainer className="max-h-60 rounded-lg border">
                <Table stickyHeader size="small" aria-label="Danh sách khí tài có thể xuất">
                  <TableHead>
                    <TableRow>
                      <TableCell padding="checkbox" />
                      <TableCell>khí tài</TableCell>
                      {exportMode === "ammunition" ? (
                        <>
                          <TableCell>Lô</TableCell>
                          <TableCell>Đơn vị</TableCell>
                          <TableCell align="right">Tồn kho</TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell>Số hiệu</TableCell>
                          <TableCell>Lệnh nhập kho</TableCell>
                        </>
                      )}
                      <TableCell>Đầu mối</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {searchedItems.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={exportMode === "ammunition" ? 6 : 5}
                          align="center"
                          className="text-slate-500"
                        >
                          {selectableItems.length === 0
                            ? "Không có khí tài khả dụng."
                            : "Không tìm thấy khí tài phù hợp."}
                        </TableCell>
                      </TableRow>
                    ) : searchedItems.map((item) => (
                      <TableRow
                        key={item.id}
                        hover
                        selected={activeSelectionIds.includes(item.id)}
                      >
                        <TableCell padding="checkbox">
                          <Checkbox
                            checked={activeSelectionIds.includes(item.id)}
                            disabled={loading}
                            onChange={() => toggleExportItem(item.id)}
                            slotProps={{
                              input: {
                                "aria-label": `Chọn ${item.product?.name || "khí tài"}`,
                              },
                            }}
                          />
                        </TableCell>
                        <TableCell>{item.product?.name || "khí tài"}</TableCell>
                        {exportMode === "ammunition" ? (
                          <>
                            <TableCell>{item.batch || "-"}</TableCell>
                            <TableCell>{item.unit || "viên"}</TableCell>
                            <TableCell align="right">{item.quantity}</TableCell>
                          </>
                        ) : (
                          <>
                            <TableCell>{item.serialNumber || "-"}</TableCell>
                            <TableCell>{item.importOrder || "-"}</TableCell>
                          </>
                        )}
                        <TableCell>{item.warehouse?.name || "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </section>

            <section className="border-t pt-4">
              <h3 className="mb-2 font-semibold">
                khí tài đã chọn ({selectedExportItems.length})
              </h3>
              {selectedExportItems.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa chọn khí tài nào.</p>
              ) : (
                <div className="max-h-40 space-y-2 overflow-y-auto">
                  {selectedExportItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {item.product?.name || "khí tài"}
                          {exportMode === "ammunition"
                            ? ` · Lô ${item.batch || "-"}`
                            : ` · Số hiệu ${item.serialNumber || "-"}`}
                        </p>
                        <p className="text-xs text-slate-500">
                          {item.warehouse?.name || "Chưa có kho"}
                        </p>
                      </div>
                      {exportMode === "ammunition" && (
                        <label className="text-xs text-slate-600">
                          Số lượng
                          <input
                            type="number"
                            min="1"
                            max={item.quantity}
                            value={ammunitionQuantities[item.id] || ""}
                            disabled={loading}
                            onChange={(event) =>
                              setAmmunitionQuantities((current) => ({
                                ...current,
                                [item.id]: event.target.value,
                              }))
                            }
                            className="ml-2 w-24 rounded border p-1.5 text-sm"
                          />
                        </label>
                      )}
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => toggleExportItem(item.id)}
                        className="rounded px-2 py-1 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="grid gap-4 border-t pt-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Tài khoản nhận
                <select
                  className="mt-1 w-full rounded border p-2"
                  value={recipientUserId}
                  onChange={(event) => {
                    setRecipientUserId(event.target.value);
                    setWarehouseId("");
                    setApprovalUserId("");
                  }}
                  disabled={loading}
                >
                  <option value="">Chọn tài khoản nhận</option>
                  {recipients.map((recipient) => (
                    <option key={recipient.userId} value={recipient.userId}>
                      {recipient.username} - {recipient.fullName}
                    </option>
                  ))}
                </select>
                {!approvalRequired && (
                  <span className="mt-1 block text-xs text-slate-500">
                    Tài khoản nhận thuộc nhánh con; phiếu sẽ được tự động phê duyệt.
                  </span>
                )}
              </label>
              <label className="block text-sm font-medium">
                Kho nhận
                <select
                  className="mt-1 w-full rounded border p-2"
                  value={warehouseId}
                  onChange={(event) => setWarehouseId(event.target.value)}
                  disabled={loading || !selectedRecipient}
                >
                  <option value="">Chọn kho nhận</option>
                  {selectedRecipient?.warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium sm:col-span-2">
                Cấp phê duyệt
                <select
                  className={`mt-1 w-full rounded border p-2 ${approvalRequired ? "" : "cursor-not-allowed bg-slate-100 text-slate-400"}`}
                  value={approvalUserId}
                  onChange={(event) => setApprovalUserId(event.target.value)}
                  disabled={loading || !approvalRequired}
                >
                  <option value="">
                    {approvalRequired
                      ? "Chọn tài khoản cấp trên phê duyệt"
                      : "Tài khoản trong biên chế không cần phê duyệt"}
                  </option>
                  {approvers.map((approver) => (
                    <option key={approver.id} value={approver.id}>
                      {approver.username} - {approver.fullName} ({approver.role})
                    </option>
                  ))}
                </select>
              </label>
            </section>
          </div>
        </DialogContent>
        <DialogActions className="p-4">
          <Button
            onClick={() => setExportDialogOpen(false)}
            disabled={loading}
          >
            Hủy
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={createExport}
            disabled={loading || selectedExportItems.length === 0}
          >
            {loading ? "Đang tạo phiếu..." : "Gửi phê duyệt"}
          </Button>
        </DialogActions>
      </Dialog>
      {receiptTransfer && <TransferReceipt transfer={receiptTransfer} onClose={() => setReceiptTransfer(null)} />}
    </div>
  );
}
