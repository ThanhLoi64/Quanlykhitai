import { useEffect, useMemo, useRef, useState } from "react";
import api from "../api/api";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import {
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import qbz95 from "../assets/img-weapons-qbz95.webp";
import {
  DataGrid,
  type GridColDef,
  type GridPaginationModel,
} from "@mui/x-data-grid";
import {
  productOriginKey,
  productTypeKey,
} from "../utils/productVariantLabel";
import { downloadRegistrationTemplate } from "../utils/excelTemplates";

const accessoryOptions = [
  "Cán thông nòng",
  "Ống phụ tùng",
  "Đầu thông nòng vải",
  "Đầu thông nòng lông",
  "Vặn vít và tống chốt",
  "Doa lỗ trích khí",
  "Dụng cụ lấy vỏ đạn đứt",
  "Bạc bắn đạn hơi",
  "Hộp tiếp đạn",
  "Hộp dầu",
  "Lê súng",
  "Lựu đạn",
  "Đạn",
  "Túi lựu đạn",
];
const equipmentOptions = ["Dây súng", "Bao xe"];
const militaryEquipmentOptions = [
  "Cuốc to",
  "Xẻng to",
  "Cuốc nhỏ",
  "Xẻng nhỏ",
  "Dao tông",
  "Dao găm",
  "Kìm bấm kíp",
];

function variantOptionLabel(
  product: { id: number; classification?: string | null },
  classCounts: Map<string, number>,
) {
  const classification = product.classification?.trim() || "Chưa phân cấp";
  return (classCounts.get(product.classification?.trim() || "") || 0) > 1
    ? `${classification} (Mã ${product.id})`
    : classification;
}

function normalizeImportText(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function normalizeImportHeader(value: string) {
  return normalizeImportText(value).replace(/[^a-z0-9]/g, "");
}

function getImportErrorMessage(error: unknown) {
  const response = (
    error as {
      response?: { data?: { message?: string | string[] } };
    }
  )?.response;
  const message = response?.data?.message;
  if (Array.isArray(message)) return message.join(", ");
  if (message) return message;
  return error instanceof Error ? error.message : "Lỗi không xác định";
}

export default function Registration() {
  const [owners, setOwners] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [inventories, setInventories] = useState<any[]>([]);
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const formOptionsLoaded = useRef(false);
  const formOptionsRequest = useRef<Promise<void> | null>(null);
  const formOptionsRef = useRef<{
    owners: any[];
    products: any[];
    inventories: any[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [openImportMenu, setOpenImportMenu] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const [ownerId, setOwnerId] = useState("");
  const [productId, setProductId] = useState("");
  const [productTypeSelection, setProductTypeSelection] = useState("");
  const [productOriginSelection, setProductOriginSelection] = useState("");
  const [detailId, setDetailId] = useState("");
  const [accessory, setAccessory] = useState<string[]>([]);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [militaryEquipment, setMilitaryEquipment] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedRegistration, setSelectedRegistration] = useState<any | null>(
    null,
  );
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingRegistrationId, setEditingRegistrationId] = useState<
    number | null
  >(null);

  const productTypes = useMemo(() => {
    const types = new Map<
      string,
      { key: string; name: string; categoryName?: string }
    >();
    for (const product of products) {
      const key = productTypeKey(product);
      if (!types.has(key)) {
        types.set(key, {
          key,
          name: product.name,
          categoryName: product.category?.name,
        });
      }
    }
    return [...types.values()];
  }, [products]);

  const selectedTypeProducts = products.filter(
    (product) => productTypeKey(product) === productTypeSelection,
  );
  const productOrigins = [
    ...new Map(
      selectedTypeProducts.map((product) => [
        productOriginKey(product.origin),
        {
          key: productOriginKey(product.origin),
          origin: product.origin?.trim() || null,
        },
      ]),
    ).values(),
  ];
  const variantOptions = selectedTypeProducts.filter(
    (product) =>
      productOriginKey(product.origin) === productOriginSelection,
  );
  const variantClassCounts = new Map<string, number>();
  for (const product of variantOptions) {
    const classification = product.classification?.trim() || "";
    variantClassCounts.set(
      classification,
      (variantClassCounts.get(classification) || 0) + 1,
    );
  }

  useEffect(() => {
    if (!productId) return;
    const selectedProduct = products.find(
      (product) => String(product.id) === productId,
    );
    if (!selectedProduct) return;

    setProductTypeSelection(productTypeKey(selectedProduct));
    setProductOriginSelection(productOriginKey(selectedProduct.origin));
  }, [productId, products]);

  function loadFormOptions(): Promise<void> {
    if (formOptionsLoaded.current) return Promise.resolve();
    if (formOptionsRequest.current) return formOptionsRequest.current;

    const request = api
      .get("/registrations/options")
      .then(({ data }) => {
        formOptionsRef.current = data;
        setOwners(data.owners);
        setProducts(data.products);
        setInventories(data.inventories);
        formOptionsLoaded.current = true;
      })
      .catch(() => {
        toast.error("Không tải được dữ liệu biểu mẫu");
      });
    formOptionsRequest.current = request;
    void request.finally(() => {
      if (formOptionsRequest.current === request) {
        formOptionsRequest.current = null;
      }
    });
    return request;
  }

  async function downloadTemplate() {
    try {
      await loadFormOptions();
      if (!formOptionsRef.current) return;
      await downloadRegistrationTemplate(formOptionsRef.current);
    } catch (error) {
      toast.error(`Không thể tạo file mẫu: ${getImportErrorMessage(error)}`);
    }
  }

  async function handleImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    try {
      await loadFormOptions();
      const options = formOptionsRef.current;
      if (!options) return;

      const workbook = XLSX.read(await file.arrayBuffer());
      const firstSheetName = workbook.SheetNames[0];
      const sheet = firstSheetName ? workbook.Sheets[firstSheetName] : null;
      if (!sheet) {
        toast.error("File Excel không có trang tính dữ liệu");
        return;
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
        raw: true,
      });
      const rows = rawRows
        .filter((row) =>
          Object.values(row).some((value) => String(value).trim()),
        )
        .map((row) => {
          const valuesByHeader = new Map(
            Object.entries(row).map(([header, value]) => [
              normalizeImportHeader(header),
              value,
            ]),
          );
          const readCell = (...headers: string[]) => {
            for (const header of headers) {
              const value = valuesByHeader.get(normalizeImportHeader(header));
              if (value !== undefined && String(value).trim()) {
                return String(value).trim();
              }
            }
            return "";
          };

          return {
            ownerName: readCell("Người sử dụng", "Họ tên", "Tên quân nhân"),
            department: readCell("Đơn vị"),
            productName: readCell(
              "Loại súng / khí tài",
              "Loại khí tài",
              "Tên khí tài",
            ),
            categoryName: readCell("Danh mục"),
            origin: readCell("Xuất xứ"),
            classification: readCell("Biến thể / phân cấp", "Biến thể", "Phân cấp"),
            serialNumber: readCell("Số hiệu", "Serial", "Serial Number"),
            accessory: readCell("Phụ tùng", "Phụ kiện"),
            equipment: readCell("Trang bị", "Trang bị kèm theo"),
            militaryEquipment: readCell("Quân cụ"),
          };
        });

      if (rows.length === 0) {
        toast.error("File Excel không có dòng dữ liệu để nhập");
        return;
      }

      const usedDetailIds = new Set<number>();
      const failures: Array<{ row: number; message: string }> = [];
      let created = 0;

      for (const [index, row] of rows.entries()) {
        try {
          if (!row.ownerName) {
            throw new Error("Thiếu người sử dụng");
          }
          if (!row.serialNumber) {
            throw new Error("Thiếu số hiệu");
          }

          const matchingOwners = options.owners.filter(
            (owner) =>
              (normalizeImportText(owner.fullName) ===
                normalizeImportText(row.ownerName) ||
                String(owner.id) === row.ownerName) &&
              (!row.department ||
                normalizeImportText(owner.department) ===
                  normalizeImportText(row.department)),
          );
          if (matchingOwners.length !== 1) {
            throw new Error(
              matchingOwners.length === 0
                ? `Không tìm thấy người sử dụng "${row.ownerName}"`
                : `Người sử dụng "${row.ownerName}" bị trùng; hãy điền đúng đơn vị`,
            );
          }

          const serialMatches = options.inventories.filter(
            (inventory) =>
              normalizeImportText(inventory.serialNumber) ===
              normalizeImportText(row.serialNumber),
          );
          const matchingInventories = serialMatches.filter((inventory) => {
            const product = options.products.find(
              (item) => item.id === inventory.productId,
            );
            return (
              product &&
              (!row.productName ||
                normalizeImportText(product.name) ===
                  normalizeImportText(row.productName)) &&
              (!row.categoryName ||
                normalizeImportText(product.category?.name) ===
                  normalizeImportText(row.categoryName)) &&
              (!row.origin ||
                normalizeImportText(product.origin) ===
                  normalizeImportText(row.origin)) &&
              (!row.classification ||
                normalizeImportText(product.classification) ===
                  normalizeImportText(row.classification))
            );
          });

          if (matchingInventories.length !== 1) {
            throw new Error(
              matchingInventories.length === 0
                ? `Không tìm thấy số hiệu "${row.serialNumber}" trong kho hoặc thông tin khí tài không khớp`
                : `Số hiệu "${row.serialNumber}" bị trùng; hãy bổ sung loại khí tài và danh mục`,
            );
          }

          const detail = matchingInventories[0];
          if (usedDetailIds.has(detail.id)) {
            throw new Error(`Số hiệu "${row.serialNumber}" bị lặp trong file`);
          }

          await api.post("/registrations", {
            ownerId: matchingOwners[0].id,
            detailId: detail.id,
            accessory: row.accessory,
            equipment: row.equipment,
            militaryEquipment: row.militaryEquipment,
          });
          usedDetailIds.add(detail.id);
          created += 1;
        } catch (error) {
          failures.push({
            row: index + 2,
            message: getImportErrorMessage(error),
          });
        }
      }

      if (created > 0) {
        toast.success(`Đã nhập ${created}/${rows.length} đăng ký`);
        formOptionsLoaded.current = false;
        formOptionsRef.current = null;
        setLoading(true);
        setReloadVersion((version) => version + 1);
      }
      if (failures.length > 0) {
        const summary = failures
          .slice(0, 3)
          .map((failure) => `Dòng ${failure.row}: ${failure.message}`)
          .join("; ");
        toast.error(
          created === 0
            ? `Không nhập được dữ liệu. ${summary}`
            : `${failures.length} dòng chưa nhập được. ${summary}`,
        );
      }
    } catch (error) {
      toast.error(`Không thể đọc file Excel: ${getImportErrorMessage(error)}`);
    } finally {
      setIsImporting(false);
      event.target.value = "";
    }
  }

  const availableInventories = inventories.filter(
    (item) =>
      item.productId === Number(productId) && item.status === "IN_STOCK",
  );

  function resetForm() {
    setOwnerId("");
    setProductId("");
    setProductTypeSelection("");
    setProductOriginSelection("");
    setDetailId("");
    setAccessory([]);
    setEquipment([]);
    setMilitaryEquipment([]);
  }

  function openModal() {
    resetForm();
    setIsEditMode(false);
    setEditingRegistrationId(null);
    setOpen(true);
    void loadFormOptions();
  }

  function closeModal() {
    setOpen(false);
    setIsEditMode(false);
    setEditingRegistrationId(null);
  }

  function parseSelectedValues(value?: string | null) {
    if (!value) return [];
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function openEditModal(registration: any) {
    setIsEditMode(true);
    setEditingRegistrationId(registration.id);
    setOwnerId(String(registration.ownerId || registration.owner?.id || ""));
    setProductId(
      String(
        registration.detail?.productId ||
          registration.detail?.product?.id ||
          "",
      ),
    );
    setDetailId(String(registration.detailId || ""));
    setAccessory(
      parseSelectedValues(
        registration.detail?.accessory || registration.accessory,
      ),
    );
    setEquipment(
      parseSelectedValues(
        registration.detail?.equipment || registration.equipment,
      ),
    );
    setMilitaryEquipment(
      parseSelectedValues(
        registration.detail?.militaryEquipment ||
          registration.militaryEquipment,
      ),
    );
    setOpen(true);
    void loadFormOptions();
  }

  function openDetailModal(registration: any) {
    setSelectedRegistration(registration);
    setDetailOpen(true);
  }

  function closeDetailModal() {
    setDetailOpen(false);
    setSelectedRegistration(null);
  }
  useEffect(() => {
    let active = true;

    api
      .get("/registrations", {
        params: {
          page: paginationModel.page + 1,
          limit: paginationModel.pageSize,
        },
      })
      .then(({ data }) => {
        if (!active) return;
        setRegistrations(data.items);
        setTotalRows(data.total);
      })
      .catch(() => {
        if (active) toast.error("Không tải được dữ liệu đăng ký");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [paginationModel.page, paginationModel.pageSize, reloadVersion]);

  async function handleDelete(id: number) {
    if (!window.confirm("Bạn có chắc muốn thu hồi đăng ký này?")) return;

    try {
      await api.delete(`/registrations/${id}`);
      toast.success("thu hồi đăng ký thành công");
      formOptionsLoaded.current = false;
      formOptionsRef.current = null;
      if (registrations.length === 1 && paginationModel.page > 0) {
        setLoading(true);
        setPaginationModel((current) => ({
          ...current,
          page: current.page - 1,
        }));
      } else {
        setLoading(true);
        setReloadVersion((version) => version + 1);
      }
    } catch {
      toast.error("thu hồi đăng ký thất bại");
    }
  }

  const columns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 40 },
    { field: "fullName", headerName: "Họ tên", width: 150 },
    { field: "rank", headerName: "Cấp bậc", flex: 1 },
    { field: "position", headerName: "Chức vụ", flex: 1 },
    { field: "department", headerName: "Đơn vị", flex: 1 },
    { field: "productName", headerName: "Khí tài", flex: 1.5 },
    { field: "serialNumber", headerName: "Số hiệu", flex: 1 },
    { field: "registeredAt", headerName: "Ngày đăng ký", flex: 1 },
    {
      field: "action",
      headerName: "Thao tác",
      width: 260,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button
            size="small"
            variant="contained"
            onClick={() => openDetailModal(params.row.raw)}
          >
            Chi tiết
          </Button>
          <Button
            size="small"
            color="secondary"
            variant="outlined"
            onClick={() => openEditModal(params.row.raw)}
          >
            Sửa
          </Button>
          <Button
            size="small"
            color="error"
            variant="outlined"
            onClick={() => handleDelete(params.row.raw.id)}
          >
            Thu hồi
          </Button>
        </Box>
      ),
    },
  ];

  const rows = registrations.map((r, index) => ({
    id: r.id,
    stt: paginationModel.page * paginationModel.pageSize + index + 1,
    fullName: r.owner?.fullName || "-",
    rank: r.owner?.rank || "-",
    position: r.owner?.position || "-",
    department: r.owner?.department || "-",
    productName: r.detail?.product?.name || "-",
    serialNumber: r.detail?.serialNumber || "-",
    registeredAt: new Date(r.registeredAt).toLocaleDateString("vi-VN"),
    raw: r,
  }));

  // đăng ký

  async function submit() {
    if (!ownerId || !detailId) {
      toast.error("Vui lòng chọn đầy đủ");
      return;
    }

    try {
      const payload = {
        ownerId: Number(ownerId),
        detailId: Number(detailId),
        accessory: accessory.join(", "),
        equipment: equipment.join(", "),
        militaryEquipment: militaryEquipment.join(", "),
      };

      if (editingRegistrationId) {
        await api.patch(`/registrations/${editingRegistrationId}`, payload);
        toast.success("Cập nhật đăng ký thành công");
      } else {
        await api.post("/registrations", payload);
        toast.success("Đăng ký thành công");
      }

      closeModal();
      formOptionsLoaded.current = false;
      formOptionsRef.current = null;
      setLoading(true);
      setPaginationModel((current) => ({ ...current, page: 0 }));
      setReloadVersion((version) => version + 1);
    } catch {
      toast.error(
        editingRegistrationId
          ? "Cập nhật đăng ký thất bại"
          : "Đăng ký thất bại",
      );
    }
  }

  function getInitials(name?: string) {
    if (!name) return "?";
    return name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((word: string) => word[0])
      .join("")
      .toUpperCase();
  }

  function formatValue(value?: string | null) {
    if (!value) return "-";
    return value;
  }

  function formatStatus(status?: string | null) {
    switch (status) {
      case "REPAIR":
        return "ĐANG SỬA CHỮA";

      case "ISSUED":
        return "ĐÃ BIÊN CHẾ";

      case "IN_STOCK":
        return "TRONG KHO";

      default:
        return "-";
    }
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Đăng ký khí tài cá nhân</h1>
        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              type="button"
              disabled={isImporting}
              onClick={() => setOpenImportMenu(!openImportMenu)}
              className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-white shadow hover:bg-green-700 disabled:opacity-60"
            >
              {isImporting ? "Đang nhập Excel..." : "📥 Import Excel"}
              <span className="text-xs">▼</span>
            </button>

            {openImportMenu && (
              <div className="absolute right-0 mt-2 w-60 rounded-lg border bg-white shadow-lg z-50">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => {
                    fileInputRef.current?.click();
                    setOpenImportMenu(false);
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-gray-100 disabled:opacity-60"
                >
                  📂 Chọn file để import
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void downloadTemplate();
                    setOpenImportMenu(false);
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-gray-100 border-t"
                >
                  📄 Tải mẫu đăng ký khí tài
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={handleImport}
            />
          </div>
          <Button variant="contained" onClick={openModal}>
            Thêm đăng ký
          </Button>
        </div>
      </div>

      <Dialog open={open} onClose={closeModal} fullWidth maxWidth="md">
        <DialogTitle>
          {isEditMode ? "Cập nhật đăng ký khí tài" : "Đăng ký khí tài"}
        </DialogTitle>
        <DialogContent>
          <div className="grid grid-cols-2 gap-5 mt-3">
            <div>
              <label className="text-sm">Loại súng / khí tài</label>
              <Autocomplete
                options={productTypes}
                value={
                  productTypes.find(
                    (productType) =>
                      productType.key === productTypeSelection,
                  ) || null
                }
                onChange={(_, newValue) => {
                  setProductTypeSelection(newValue?.key || "");
                  setProductOriginSelection("");
                  setProductId("");
                  setDetailId("");
                }}
                getOptionLabel={(option) =>
                  `${option?.name || ""}${
                    option?.categoryName ? ` (${option.categoryName})` : ""
                  }`
                }
                isOptionEqualToValue={(option, value) =>
                  option.key === value.key
                }
                renderOption={(props, option) => (
                  <li {...props} key={option.key}>
                    {option.name}
                    {option.categoryName
                      ? ` (${option.categoryName})`
                      : ""}
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn loại súng / khí tài"
                    size="small"
                  />
                )}
                fullWidth
              />
            </div>

            <div>
              <label className="text-sm">Xuất xứ</label>
              <Autocomplete
                options={productOrigins}
                value={
                  productOrigins.find(
                    (origin) => origin.key === productOriginSelection,
                  ) || null
                }
                onChange={(_, newValue) => {
                  setProductOriginSelection(newValue?.key || "");
                  setProductId("");
                  setDetailId("");
                }}
                getOptionLabel={(option) =>
                  option?.origin || "Không rõ xuất xứ"
                }
                isOptionEqualToValue={(option, value) =>
                  option.key === value.key
                }
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn xuất xứ"
                    size="small"
                  />
                )}
                fullWidth
                disabled={!productTypeSelection}
              />
            </div>

            <div>
              <label className="text-sm">Biến thể / phân cấp</label>
              <Autocomplete
                options={variantOptions}
                value={
                  variantOptions.find(
                    (variant) => String(variant.id) === productId,
                  ) || null
                }
                onChange={(_, newValue) => {
                  setProductId(newValue ? String(newValue.id) : "");
                  setDetailId("");
                }}
                getOptionLabel={(option) =>
                  variantOptionLabel(option, variantClassCounts)
                }
                isOptionEqualToValue={(option, value) =>
                  option.id === value.id
                }
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn biến thể / phân cấp"
                    size="small"
                  />
                )}
                fullWidth
                disabled={!productOriginSelection}
              />
            </div>

            <div>
              <label className="text-sm">Số hiệu</label>
              <Autocomplete
                options={availableInventories}
                value={
                  availableInventories.find((i) => String(i.id) === detailId) ||
                  null
                }
                onChange={(_, newValue) =>
                  setDetailId(newValue ? String(newValue.id) : "")
                }
                onFocus={() => {
                  if (!productId) {
                    toast.warning(
                      "Vui lòng chọn loại khí tài, xuất xứ và biến thể trước",
                    );
                  }
                }}
                getOptionLabel={(option) => option?.serialNumber || ""}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                renderOption={(props, option) => (
                  <li {...props} key={option.id}>
                    {option?.serialNumber || ""}
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn số hiệu"
                    size="small"
                  />
                )}
                fullWidth
                disabled={!productId}
              />
            </div>

            <div>
              <label className="text-sm">Phụ tùng</label>
              <Autocomplete
                multiple
                options={accessoryOptions}
                value={accessory}
                onChange={(_, newValue) => setAccessory(newValue)}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn phụ tùng"
                    size="small"
                  />
                )}
                fullWidth
              />
            </div>

            <div>
              <label className="text-sm">Trang bị</label>
              <Autocomplete
                multiple
                options={equipmentOptions}
                value={equipment}
                onChange={(_, newValue) => setEquipment(newValue)}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn trang bị"
                    size="small"
                  />
                )}
                fullWidth
              />
            </div>

            <div>
              <label className="text-sm">Quân cụ</label>
              <Autocomplete
                multiple
                options={militaryEquipmentOptions}
                value={militaryEquipment}
                onChange={(_, newValue) => setMilitaryEquipment(newValue)}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn quân cụ"
                    size="small"
                  />
                )}
                fullWidth
              />
            </div>

            <div>
              <label className="text-sm">Người sử dụng</label>
              <Autocomplete
                options={owners}
                value={owners.find((o) => String(o.id) === ownerId) || null}
                onChange={(_, newValue) =>
                  setOwnerId(newValue ? String(newValue.id) : "")
                }
                getOptionLabel={(option) =>
                  option?.fullName
                    ? `${option.fullName} - ${option.position || ""}`
                    : ""
                }
                isOptionEqualToValue={(option, value) => option.id === value.id}
                renderOption={(props, option) => (
                  <li {...props} key={option.id}>
                    {option?.fullName
                      ? `${option.fullName} - ${option.position || ""}`
                      : ""}
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    placeholder="Chọn người sử dụng"
                    size="small"
                  />
                )}
                fullWidth
              />
            </div>
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeModal}>Hủy</Button>
          <Button variant="contained" onClick={submit}>
            {isEditMode ? "Cập nhật" : "Đăng ký"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={detailOpen}
        onClose={closeDetailModal}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle sx={{ pb: 0 }}>Chi tiết đăng ký</DialogTitle>
        <DialogContent>
          {selectedRegistration ? (
            <Box sx={{ display: "grid", gap: 3, py: 1 }}>
              <Box
                sx={{
                  display: "flex",
                  flexDirection: { xs: "column", md: "row" },
                  alignItems: { xs: "flex-start", md: "center" },
                  gap: 3,
                  p: 2.5,
                  borderRadius: 3,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: "background.default",
                }}
              >
                <Avatar
                  sx={{
                    width: 96,
                    height: 96,
                    bgcolor: "primary.main",
                    fontSize: 30,
                    boxShadow: 3,
                  }}
                >
                  {getInitials(selectedRegistration.owner?.fullName)}
                </Avatar>

                <Box sx={{ flex: 1 }}>
                  <Typography variant="h5" sx={{ fontWeight: 700 }}>
                    {selectedRegistration.owner?.fullName || "-"}
                  </Typography>
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ mt: 1, flexWrap: "wrap", gap: 1 }}
                  >
                    <Chip
                      label={`Cấp bậc: ${selectedRegistration.owner?.rank || "-"}`}
                      color="primary"
                      variant="outlined"
                    />
                    <Chip
                      label={`Chức vụ: ${selectedRegistration.owner?.position || "-"}`}
                      color="secondary"
                      variant="outlined"
                    />
                    <Chip
                      label={`Đơn vị: ${selectedRegistration.owner?.department || "-"}`}
                      variant="outlined"
                    />
                  </Stack>
                </Box>

              </Box>

              <Box
                sx={{
                  display: "flex",
                  flexDirection: { xs: "column", md: "row" },
                  alignItems: "stretch",
                  gap: 2,
                  p: 2,
                  borderRadius: 3,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: "background.default",
                }}
              >
                <Box
                  sx={{
                    width: { xs: "100%", md: 260 },
                    minHeight: { xs: 180, md: 220 },
                    flexShrink: 0,
                    borderRadius: 2,
                    border: 1,
                    borderColor: "divider",
                    bgcolor: "background.paper",
                    display: "grid",
                    placeItems: "center",
                    overflow: "hidden",
                  }}
                >
                  <img
                    src={
                      selectedRegistration.detail?.product?.image || qbz95
                    }
                    alt={
                      selectedRegistration.detail?.product?.name ||
                      "Ảnh loại vũ khí"
                    }
                    style={{
                      width: "92%",
                      height: "92%",
                      objectFit: "contain",
                    }}
                  />
                </Box>

                <Box
                  sx={{
                    flex: 1,
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                    gap: 2,
                  }}
                >
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: "background.paper",
                    border: 1,
                    borderColor: "divider",
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom
                  >
                    Khí tài
                  </Typography>
                  <Typography sx={{ fontWeight: 600 }}>
                    {selectedRegistration.detail?.product?.name || "-"}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: "background.paper",
                    border: 1,
                    borderColor: "divider",
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom
                  >
                    Số hiệu
                  </Typography>
                  <Typography sx={{ fontWeight: 600 }}>
                    {selectedRegistration.detail?.serialNumber || "-"}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: "background.paper",
                    border: 1,
                    borderColor: "divider",
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom
                  >
                    Ngày đăng ký
                  </Typography>
                  <Typography sx={{ fontWeight: 600 }}>
                    {new Date(
                      selectedRegistration.registeredAt,
                    ).toLocaleDateString("vi-VN")}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    bgcolor: "background.paper",
                    border: 1,
                    borderColor: "divider",
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    gutterBottom
                  >
                    Trạng thái
                  </Typography>
                  <Typography
                    sx={{
                      fontWeight: 600,
                      color:
                        selectedRegistration.detail?.status === "REPAIR"
                          ? "warning.main"
                          : selectedRegistration.detail?.status === "ISSUED"
                            ? "success.main"
                            : "text.primary",
                    }}
                  >
                    {formatStatus(selectedRegistration.detail?.status)}
                  </Typography>
                </Box>
                </Box>
              </Box>

              <Box
                sx={{
                  p: 2.5,
                  borderRadius: 3,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: "background.default",
                }}
              >
                <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                  Thông tin đi kèm
                </Typography>
                <Stack spacing={2}>
                  <Box></Box>
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
                      gap: 2,
                      mt: 2,
                    }}
                  >
                    <Box
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        bgcolor: "background.paper",
                        border: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <Typography
                        variant="subtitle2"
                        color="text.secondary"
                        sx={{ mb: 1, fontWeight: 600 }}
                      >
                        Phụ tùng
                      </Typography>

                      <Typography variant="body1" sx={{ fontWeight: 500 }}>
                        {formatValue(selectedRegistration.detail?.accessory)}
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        bgcolor: "background.paper",
                        border: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <Typography
                        variant="subtitle2"
                        color="text.secondary"
                        sx={{ mb: 1, fontWeight: 600 }}
                      >
                        Trang bị
                      </Typography>

                      <Typography variant="body1" sx={{ fontWeight: 500 }}>
                        {formatValue(selectedRegistration.detail?.equipment)}
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        bgcolor: "background.paper",
                        border: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <Typography
                        variant="subtitle2"
                        color="text.secondary"
                        sx={{ mb: 1, fontWeight: 600 }}
                      >
                        Quân cụ
                      </Typography>

                      <Typography variant="body1" sx={{ fontWeight: 500 }}>
                        {formatValue(
                          selectedRegistration.detail?.militaryEquipment,
                        )}
                      </Typography>
                    </Box>
                  </Box>
                </Stack>
              </Box>
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDetailModal}>Đóng</Button>
        </DialogActions>
      </Dialog>

      {/* TABLE */}

      <div className="mt-8 bg-white rounded-xl shadow overflow-hidden">
        <Box sx={{ height: 550, bgcolor: "background.paper", borderRadius: 2 }}>
          <DataGrid
            rows={rows}
            columns={columns}
            pageSizeOptions={[10, 20, 50]}
            paginationMode="server"
            paginationModel={paginationModel}
            onPaginationModelChange={(model) => {
              setLoading(true);
              setPaginationModel(model);
            }}
            rowCount={totalRows}
            loading={loading}
            disableRowSelectionOnClick
          />
        </Box>
      </div>
    </div>
  );
}
