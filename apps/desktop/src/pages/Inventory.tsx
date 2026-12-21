import { useEffect, useMemo, useState, useRef } from "react";
import api from "../api/api";
import { toast } from "sonner";
import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef, GridPaginationModel } from "@mui/x-data-grid";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import { Add, Delete, Edit, SwapHoriz } from "@mui/icons-material";
import * as XLSX from "xlsx";
import { useLocation, useNavigate } from "react-router-dom";
import { downloadInventoryTemplate } from "../utils/excelTemplates";
import {
  productOriginKey,
  productTypeKey,
  productVariantLabel,
} from "../utils/productVariantLabel";

const russianAlphabet = [
  "А", "Б", "В", "Г", "Д", "Е", "Ё", "Ж", "З", "И", "Й",
  "К", "Л", "М", "Н", "О", "П", "Р", "С", "Т", "У", "Ф",
  "Х", "Ц", "Ч", "Ш", "Щ", "Ъ", "Ы", "Ь", "Э", "Ю", "Я",
];

type MoveInventoryItem = {
  id: number;
  productId: number;
  status: string;
  serialNumber?: string | null;
  warehouseId?: number | null;
  product?: {
    name?: string | null;
    classification?: string | null;
    origin?: string | null;
  } | null;
  warehouse?: { id?: number | null; name?: string | null } | null;
};

function formatImportOrderSignedDate(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number") {
    const date = XLSX.SSF.parse_date_code(value);
    if (!date) return String(value);
    return `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}`;
  }
  if (typeof value === "string") {
    const text = value.trim();
    const localizedDate = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (localizedDate) {
      return `${localizedDate[3]}-${localizedDate[2].padStart(2, "0")}-${localizedDate[1].padStart(2, "0")}`;
    }
    return text;
  }
  return String(value);
}

function displayDate(value?: string | null) {
  if (!value) return "-";
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.split("-").reverse().join("/")
    : date;
}

function variantOptionLabel(
  product: { id: number; classification?: string | null },
  classCounts: Map<string, number>,
) {
  const classification = product.classification?.trim() || "Chưa phân cấp";
  return (classCounts.get(product.classification?.trim() || "") || 0) > 1
    ? `${classification} (Mã ${product.id})`
    : classification;
}

export default function Inventory() {
  const location = useLocation();
  const navigate = useNavigate();
  const prefilledImportHandled = useRef(false);
  const [products, setProducts] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [optionsVersion, setOptionsVersion] = useState(0);
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 10,
  });
  const [warehouseId, setWarehouseId] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<number | "all">(
    "all",
  );
  const [productId, setProductId] = useState("");
  const [productTypeSelection, setProductTypeSelection] = useState("");
  const [productOriginSelection, setProductOriginSelection] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [serialInput, setSerialInput] = useState("");
  const [serialNumbers, setSerialNumbers] = useState<string[]>([]);
  const [russianKeyboardOpen, setRussianKeyboardOpen] = useState(false);
  const [importOrder, setImportOrder] = useState("");
  const [importOrderSignedDate, setImportOrderSignedDate] = useState("");
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveInventoryItems, setMoveInventoryItems] = useState<MoveInventoryItem[]>([]);
  const [moveProductId, setMoveProductId] = useState("");
  const [moveProductTypeSelection, setMoveProductTypeSelection] = useState("");
  const [moveProductOriginSelection, setMoveProductOriginSelection] = useState("");
  const [targetWarehouseId, setTargetWarehouseId] = useState("");
  const [selectedMoveIds, setSelectedMoveIds] = useState<number[]>([]);
  const [moveLoading, setMoveLoading] = useState(false);
  const [moveSaving, setMoveSaving] = useState(false);
  const [moveLoadError, setMoveLoadError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const serialInputRef = useRef<HTMLInputElement>(null);
  const [openImportMenu, setOpenImportMenu] = useState(false);
  const [filters] = useState({
    productId: "",
    serialNumber: "",
    accessory: "",
    equipment: "",
    militaryEquipment: "",
    status: "",
    warehouseId: "",
  });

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

  const intakeTypeProducts = products.filter(
    (product) => productTypeKey(product) === productTypeSelection,
  );
  const intakeOrigins = [
    ...new Map(
      intakeTypeProducts.map((product) => [
        productOriginKey(product.origin),
        product.origin?.trim() || null,
      ] as const),
    ),
  ];
  const intakeVariants = intakeTypeProducts.filter(
    (product) =>
      productOriginKey(product.origin) === productOriginSelection,
  );
  const intakeVariantClassCounts = new Map<string, number>();
  for (const product of intakeVariants) {
    const classification = product.classification?.trim() || "";
    intakeVariantClassCounts.set(
      classification,
      (intakeVariantClassCounts.get(classification) || 0) + 1,
    );
  }

  const moveTypeProducts = products.filter(
    (product) => productTypeKey(product) === moveProductTypeSelection,
  );
  const moveOrigins = [
    ...new Map(
      moveTypeProducts.map((product) => [
        productOriginKey(product.origin),
        product.origin?.trim() || null,
      ] as const),
    ),
  ];
  const moveVariants = moveTypeProducts.filter(
    (product) =>
      productOriginKey(product.origin) === moveProductOriginSelection,
  );
  const moveVariantClassCounts = new Map<string, number>();
  for (const product of moveVariants) {
    const classification = product.classification?.trim() || "";
    moveVariantClassCounts.set(
      classification,
      (moveVariantClassCounts.get(classification) || 0) + 1,
    );
  }
  const columns: GridColDef[] = [
    // {
    //   field: "id",
    //   headerName: "ID",
    //   width: 90,
    // },
    {
      field: "stt",
      headerName: "STT",
      width: 80,
    },
    {
      field: "product",
      headerName: "Loại khí tài",
      minWidth: 180,
      flex: 1.4,
    },
    {
      field: "classification",
      headerName: "Phân cấp",
      minWidth: 110,
      flex: 0.7,
    },
    {
      field: "origin",
      headerName: "Xuất xứ",
      minWidth: 130,
      flex: 0.8,
    },
    {
      field: "serialNumber",
      headerName: "Số hiệu",
      flex: 1,
    },
    {
      field: "importOrder",
      headerName: "Lệnh nhập kho",
      flex: 1,
    },
    {
      field: "importOrderSignedDate",
      headerName: "Ngày ký lệnh nhập",
      width: 170,
    },
    {
      field: "warehouse",
      headerName: "Đầu mối",
      flex: 1,
    },
    {
      field: "status",
      headerName: "Trạng thái",
      width: 150,
      renderCell: (params) => (
        <Chip
          size="small"
          color={
            params.value === "IN_STOCK"
              ? "success"
              : params.value === "REPAIR"
                ? "warning"
                : "error"
          }
          label={
            params.value === "IN_STOCK"
              ? "Trong kho"
              : params.value === "REPAIR"
                ? "Sửa chữa"
                : "Đã biên chế"
          }
        />
      ),
    },
    {
      field: "action",
      headerName: "Thao tác",
      width: 220,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button
            onClick={() => openEditModal(params.row.raw)}
            size="small"
            variant="contained"
            startIcon={<Edit />}
          >
            Sửa
          </Button>
          {/* <Button 

            onClick={() => handleDelete(params.row.raw.id)}
            size="small"
            color="error"
            variant="outlined"
          >
            Xóa
          </Button> */}
        </Box>
      ),
    },
  ];

  useEffect(() => {
    api
      .get("/inventory/page-options")
      .then(({ data }) => {
        setProducts(data.products);
        setWarehouses(data.warehouses);
        setCategoryCounts(data.categoryCounts);
      })
      .catch(() => toast.error("Không tải được tùy chọn kho"));
  }, [optionsVersion]);

  useEffect(() => {
    const state = location.state as
      | { openImportForProductId?: number }
      | null;
    const targetProductId = Number(state?.openImportForProductId);
    if (
      prefilledImportHandled.current ||
      !Number.isInteger(targetProductId) ||
      targetProductId <= 0 ||
      products.length === 0
    ) {
      return;
    }

    const targetProduct = products.find(
      (item) => item.id === targetProductId,
    );
    if (!targetProduct) {
      prefilledImportHandled.current = true;
      toast.error("Không tìm thấy biến thể để nhập kho");
      navigate(location.pathname, { replace: true, state: null });
      return;
    }

    prefilledImportHandled.current = true;
    queueMicrotask(() => {
      setProductId(String(targetProduct.id));
      setProductTypeSelection(productTypeKey(targetProduct));
      setProductOriginSelection(productOriginKey(targetProduct.origin));
      setSelectedCategory(targetProduct.categoryId ?? "all");
      setWarehouseId("");
      setQuantity("1");
      setSerialInput("");
      setSerialNumbers([]);
      setImportOrder("");
      setImportOrderSignedDate("");
      setEditId(null);
      setOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    });
  }, [location.pathname, location.state, navigate, products]);

  useEffect(() => {
    let active = true;
    api
      .get("/inventory/page", {
        params: {
          page: paginationModel.page + 1,
          limit: paginationModel.pageSize,
          ...(selectedCategory === "all" ? {} : { categoryId: selectedCategory }),
        },
      })
      .then(({ data }) => {
        if (!active) return;
        setItems(data.items);
        setTotalRows(data.total);
      })
      .catch(() => {
        if (active) toast.error("Không tải được dữ liệu kho");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [paginationModel.page, paginationModel.pageSize, selectedCategory, reloadVersion]);

  function refreshItems() {
    setLoading(true);
    setReloadVersion((version) => version + 1);
    setOptionsVersion((version) => version + 1);
  }

  async function handleDelete(id: number) {
    if (!window.confirm("Bạn có chắc muốn xóa khí tài này khỏi kho?")) return;

    try {
      await api.delete(`/inventory/${id}`);
      toast.success("Xóa khí tài khỏi kho thành công");
      setOpen(false);
      setEditId(null);
      if (items.length === 1 && paginationModel.page > 0) {
        setLoading(true);
        setPaginationModel((current) => ({ ...current, page: current.page - 1 }));
        setOptionsVersion((version) => version + 1);
      } else {
        refreshItems();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Xóa khí tài thất bại");
    }
  }

  async function create() {
    const normalizedSerials = serialNumbers.map((serial) => serial.trim());
    if (!productId) {
      toast.error("Vui lòng chọn loại khí tài");
      return;
    }

    if (normalizedSerials.length < Number(quantity)) {
      toast.error(`Còn thiếu ${Number(quantity) - normalizedSerials.length} số hiệu`);
      return;
    }

    if (normalizedSerials.length > Number(quantity)) {
      toast.error(`Chỉ được thêm tối đa ${quantity} số hiệu`);
      return;
    }

    const duplicateInForm = new Set(normalizedSerials).size !== normalizedSerials.length;
    if (duplicateInForm) {
      toast.error("Số hiệu đã tồn tại vui lòng nhập lại");
      return;
    }

    try {
      await api.post("/inventory", {
        productId: Number(productId),
        warehouseId: Number(warehouseId),
        quantity: Number(quantity),
        serialNumber: normalizedSerials[0],
        serialNumbers: normalizedSerials,
        importOrder,
        importOrderSignedDate: importOrderSignedDate || null,
      });

      toast.success("Nhập kho thành công");

      setProductId("");
      setProductTypeSelection("");
      setProductOriginSelection("");
      setQuantity("1");
      setSerialInput("");
      setSerialNumbers([]);
      setRussianKeyboardOpen(false);
      setImportOrder("");
      setImportOrderSignedDate("");

      setOpen(false); // đóng modal

      refreshItems();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Không thể nhập kho");
    }
  }

  function openCreateModal() {
    setEditId(null);
    setRussianKeyboardOpen(false);
    setProductId("");
    setProductTypeSelection("");
    setProductOriginSelection("");
    setWarehouseId("");
    setQuantity("1");
    setSerialInput("");
    setSerialNumbers([]);
    setImportOrder("");
    setImportOrderSignedDate("");
    setOpen(true);
  }

  function openEditModal(item: any) {
    setEditId(item.id);
    setRussianKeyboardOpen(false);
    const currentProduct = item.product;
    setProductId(String(item.productId || currentProduct?.id || ""));
    setProductTypeSelection(
      currentProduct ? productTypeKey(currentProduct) : "",
    );
    setProductOriginSelection(
      currentProduct
        ? productOriginKey(currentProduct.origin)
        : "",
    );
    setWarehouseId(String(item.warehouseId || item.warehouse?.id || ""));
    setQuantity("1");
    setSerialInput(item.serialNumber || "");
    setSerialNumbers(item.serialNumber ? [item.serialNumber] : []);
    setImportOrder(item.importOrder || "");
    setImportOrderSignedDate(item.importOrderSignedDate?.slice(0, 10) || "");
    setOpen(true);
  }
  async function save() {
    const normalizedSerials = serialNumbers.map((serial) => serial.trim());
    if (!productId) {
      toast.error("Vui lòng chọn loại khí tài");
      return;
    }

    if (!normalizedSerials[0]) {
      toast.error("Vui lòng nhập số hiệu");
      return;
    }

    try {
      if (editId) {
        await api.patch(`/inventory/${editId}`, {
          productId: Number(productId),
          warehouseId: Number(warehouseId),
          serialNumber: normalizedSerials[0],
          importOrder,
          importOrderSignedDate: importOrderSignedDate || null,
        });
        toast.success("Cập nhật thành công");
      } else {
        await create();
        return;
      }

      setEditId(null);
      setProductId("");
      setProductTypeSelection("");
      setProductOriginSelection("");
      setWarehouseId("");
      setQuantity("1");
      setSerialInput("");
      setSerialNumbers([]);
      setImportOrder("");
      setImportOrderSignedDate("");
      setOpen(false);
      refreshItems();
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Không thể lưu thay đổi");
      return;
    }

  }

  function addSerialNumber() {
    const serial = serialInput.trim();
    if (!serial) {
      toast.error("Vui lòng nhập số hiệu trước khi thêm");
      return;
    }

    if (!editId && serialNumbers.length >= Number(quantity)) {
      toast.error(`Chỉ được thêm tối đa ${quantity} số hiệu`);
      return;
    }

    if (serialNumbers.some((item) => item.trim() === serial)) {
      toast.error("Số hiệu này đã được thêm");
      return;
    }

    setSerialNumbers((current) => [...current, serial]);
    setSerialInput("");
  }

  function insertRussianCharacter(character: string) {
    const input = serialInputRef.current;
    const start = input?.selectionStart ?? serialInput.length;
    const end = input?.selectionEnd ?? start;
    const nextValue =
      serialInput.slice(0, start) + character + serialInput.slice(end);

    setSerialInput(nextValue);
    if (editId) setSerialNumbers([nextValue]);

    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + character.length, start + character.length);
    });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];

    if (!file) return;

    try {
      const data = await file.arrayBuffer();

      const workbook = XLSX.read(data);

      const sheet = workbook.Sheets[workbook.SheetNames[0]];

      const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
        defval: "",
        raw: true,
      });
      const normalizeHeader = (header: string) =>
        header
          .trim()
          .toLocaleLowerCase("vi")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d")
          .replace(/[^a-z0-9]/g, "");
      const readCell = (row: Record<string, unknown>, ...headers: string[]) => {
        const valuesByHeader = new Map(
          Object.entries(row).map(([header, value]) => [
            normalizeHeader(header),
            value,
          ]),
        );
        for (const header of headers) {
          const value = valuesByHeader.get(normalizeHeader(header));
          if (value !== undefined && value !== null && String(value).trim()) {
            return value;
          }
        }
        return "";
      };
      const rows = rawRows
        .filter((row) => Object.values(row).some((value) => String(value).trim()))
        .map((row) => ({
          productName: String(readCell(row, "Loại khí tài", "Tên khí tài")).trim(),
          serialNumber: String(readCell(row, "Số hiệu", "Serial", "Serial Number")).trim(),
          importOrder: String(readCell(row, "Lệnh nhập kho", "Lệnh nhập")).trim(),
          importOrderSignedDate: formatImportOrderSignedDate(
            readCell(row, "Ngày ký lệnh nhập", "Ngày ký"),
          ),
          accessory: String(readCell(row, "Phụ tùng", "Phụ kiện")).trim(),
          equipment: String(readCell(row, "Trang cụ", "Trang bị kèm theo")).trim(),
          militaryEquipment: String(readCell(row, "Quân cụ", "Quân trang")).trim(),
          warehouseName: String(readCell(row, "Đầu mối", "Kho", "Tên kho")).trim(),
          status: String(readCell(row, "Trạng thái")).trim(),
        }));

      if (rows.length === 0) {
        toast.error("File Excel không có dòng dữ liệu để nhập");
        e.target.value = "";
        return;
      }

      const response = await api.post("/inventory/import", rows);
      const { created, failures } = response.data as {
        created: unknown[];
        failures: Array<{ row: number; message: string }>;
      };

      if (created.length > 0) {
        toast.success(`Đã nhập ${created.length}/${rows.length} khí tài`);
        refreshItems();
      }
      if (failures.length > 0) {
        const summary = failures
          .slice(0, 3)
          .map((failure) => `Dòng ${failure.row}: ${failure.message}`)
          .join("; ");
        toast.error(
          created.length === 0
            ? `Không nhập được dữ liệu. ${summary}`
            : `${failures.length} dòng chưa nhập được. ${summary}`,
        );
      }
    } catch (err: any) {
      console.error(err);
      toast.error(
        err.response?.data?.message || "Không thể đọc hoặc nhập file Excel",
      );
    }

    e.target.value = "";
  }
  async function downloadTemplate() {
    try {
      await downloadInventoryTemplate({
        productNames: products.map(productVariantLabel),
        warehouseNames: warehouses.map((warehouse) => warehouse.name).filter(Boolean),
      });
    } catch {
      toast.error("Không thể tạo file mẫu nhập kho");
    }
  }
  async function openMoveWarehouseModal() {
    setMoveModalOpen(true);
    setMoveLoading(true);
    setMoveLoadError(false);
    setMoveProductId("");
    setMoveProductTypeSelection("");
    setMoveProductOriginSelection("");
    setTargetWarehouseId("");
    setSelectedMoveIds([]);

    try {
      const { data } = await api.get<MoveInventoryItem[]>("/inventory");
      setMoveInventoryItems(data);
    } catch {
      setMoveLoadError(true);
      toast.error("Không tải được danh sách khí tài để chuyển đầu mối");
    } finally {
      setMoveLoading(false);
    }
  }

  const moveCandidates = moveInventoryItems.filter(
    (item) =>
      item.productId === Number(moveProductId) && item.status === "IN_STOCK",
  );
  const selectableMoveItems = moveCandidates.filter(
    (item) =>
      !targetWarehouseId ||
      (item.warehouseId ?? item.warehouse?.id) !== Number(targetWarehouseId),
  );
  const allMoveItemsSelected =
    selectableMoveItems.length > 0 &&
    selectableMoveItems.every((item) => selectedMoveIds.includes(item.id));

  function toggleAllMoveItems(checked: boolean) {
    setSelectedMoveIds((current) => {
      const candidateIds = new Set(selectableMoveItems.map((item) => item.id));
      const remainingIds = current.filter((id) => !candidateIds.has(id));
      return checked
        ? [...remainingIds, ...selectableMoveItems.map((item) => item.id)]
        : remainingIds;
    });
  }

  async function moveSelectedItems() {
    if (!moveProductId || !targetWarehouseId || selectedMoveIds.length === 0) {
      toast.error("Vui lòng chọn loại khí tài, đầu mối nhận và khí tài cần chuyển");
      return;
    }

    setMoveSaving(true);
    try {
      const { data } = await api.patch<{ movedCount: number }>(
        "/inventory/move-warehouse",
        {
          productDetailIds: selectedMoveIds,
          warehouseId: Number(targetWarehouseId),
        },
      );
      toast.success(`Đã chuyển ${data.movedCount} khí tài sang đầu mối mới`);
      setMoveModalOpen(false);
      setSelectedMoveIds([]);
      refreshItems();
    } catch (error: any) {
      toast.error(
        error.response?.data?.message || "Không thể chuyển khí tài sang đầu mối mới",
      );
    } finally {
      setMoveSaving(false);
    }
  }

  const filteredItems = items.filter((item) => {
    return (
      (!filters.productId || item.productId === Number(filters.productId)) &&
      (!filters.warehouseId ||
        item.warehouseId === Number(filters.warehouseId)) &&
      (!filters.serialNumber || item.serialNumber === filters.serialNumber) &&
      (!filters.accessory || item.accessory === filters.accessory) &&
      (!filters.equipment || item.equipment === filters.equipment) &&
      (!filters.militaryEquipment ||
        item.militaryEquipment === filters.militaryEquipment) &&
      (!filters.status || item.status === filters.status)
    );
  });
  const rows = filteredItems.map((i, index) => ({
    id: i.id,
    stt: paginationModel.page * paginationModel.pageSize + index + 1,
    product: i.product?.name || "-",
    classification: i.product?.classification || "-",
    origin: i.product?.origin || "-",
    serialNumber: i.serialNumber,
    importOrder: i.importOrder || "-",
    importOrderSignedDate: displayDate(i.importOrderSignedDate),
    accessory: i.accessory || "-",
    equipment: i.equipment || "-",
    militaryEquipment: i.militaryEquipment || "-",
    warehouse: i.warehouse?.name || "-",
    status: i.status,
    raw: i,
  }));
  return (
    <div className="p-5 space-y-6">
      <div className="flex gap-2 border-b border-slate-200">
        {/* <NavLink to="/inventory" end className={({ isActive }) => `border-b-2 px-4 py-3 font-semibold ${isActive ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"}`}>
          Khí tài, vũ khí
        </NavLink>
        <NavLink to="/inventory/ammunition" className={({ isActive }) => `border-b-2 px-4 py-3 font-semibold ${isActive ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500"}`}>
          Đạn dược
        </NavLink> */}
      </div>
      <h1 className="text-2xl font-bold">QUẢN LÝ KHO KHÍ TÀI - VŨ KHÍ</h1>

      {/* FORM */}
      <div className="flex justify-between items-center">
        <div className="mb-3 text-sm text-slate-400 uppercase">
          <span>ⓘ Theo dõi số hiệu Vũ khí, Khí tài</span>
        </div>
        <div className="flex justify-end gap-3 items-center">
          <div className="relative">
            <button
              onClick={() => setOpenImportMenu(!openImportMenu)}
              className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-white hover:bg-green-700"
            >
              📥 Import Excel
              <span className="text-xs">▼</span>
            </button>

            {openImportMenu && (
              <div className="absolute right-0 mt-2 w-56 rounded-lg border bg-white shadow-lg z-50">
                <button
                  onClick={() => {
                    fileInputRef.current?.click();
                    setOpenImportMenu(false);
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-gray-100"
                >
                  📂 Chọn file để import
                </button>

                <button
                  onClick={() => {
                    downloadTemplate();
                    setOpenImportMenu(false);
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-gray-100 border-t"
                >
                  📄 Tải file mẫu danhsachkhitai.xlsx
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

          <Button
            variant="outlined"
            startIcon={<SwapHoriz />}
            onClick={openMoveWarehouseModal}
          >
            Chuyển đầu mối
          </Button>

          <button
            onClick={openCreateModal}
            className="bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700"
          >
            + Nhập kho mới
          </button>
        </div>
      </div>

      {/* TABLE */}

      {/* CATEGORY TABS */}

      <div className="bg-white rounded-xl shadow overflow-hidden">
        <div className="border-b">
          <div className="px-4 pt-2">
            <div className="flex items-center gap-2 overflow-x-auto">
              {/* TẤT CẢ */}
              <button
                onClick={() => {
                  setLoading(true);
                  setPaginationModel((current) => ({ ...current, page: 0 }));
                  setSelectedCategory("all");
                }}
                className={`
            px-5 py-3 font-semibold whitespace-nowrap border-b-2 transition
            ${
              selectedCategory === "all"
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-blue-600"
            }
          `}
              >
                Tất cả
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs">
                  {selectedCategory === "all" ? totalRows : ""}
                </span>
              </button>

              {/* CÁC DANH MỤC */}
              {[
                ...new Map(
                  products.map((p) => [
                    p.category?.id ?? p.categoryId,
                    p.category,
                  ]),
                ).values(),
              ]
                .filter(Boolean)
                .map((category: any) => {
                  const count = categoryCounts[category.id] || 0;

                  return (
                    <button
                      key={category.id}
                      onClick={() => {
                        setLoading(true);
                        setPaginationModel((current) => ({ ...current, page: 0 }));
                        setSelectedCategory(category.id);
                      }}
                      className={`
                  px-5 py-3 font-semibold whitespace-nowrap
                  border-b-2 transition
                  ${
                    selectedCategory === category.id
                      ? "border-blue-600 text-blue-600"
                      : "border-transparent text-slate-500 hover:text-blue-600"
                  }
                `}
                    >
                      {category.name}

                      <span
                        className={`
                    ml-2 rounded-full px-2 py-1 text-xs
                    ${
                      selectedCategory === category.id
                        ? "bg-blue-100 text-blue-700"
                        : "bg-slate-100 text-slate-600"
                    }
                  `}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {/* TABLE */}

        <Box
          sx={{
            height: 500,
            bgcolor: "background.paper",
          }}
        >
          <DataGrid
            rows={rows}
            columns={columns}
            pageSizeOptions={[10, 20, 50, 100]}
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
      <Dialog
        open={moveModalOpen}
        onClose={() => !moveSaving && setMoveModalOpen(false)}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle>Chuyển đầu mối khí tài</DialogTitle>
        <DialogContent dividers>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="move-product-type">Loại súng / khí tài</label>
              <select
                id="move-product-type"
                className="mt-1 w-full rounded border p-2"
                value={moveProductTypeSelection}
                onChange={(event) => {
                  setMoveProductTypeSelection(event.target.value);
                  setMoveProductOriginSelection("");
                  setMoveProductId("");
                  setSelectedMoveIds([]);
                }}
              >
                <option value="">Chọn loại súng / khí tài</option>
                {productTypes.map((productType) => (
                  <option key={productType.key} value={productType.key}>
                    {productType.name}
                    {productType.categoryName
                      ? ` (${productType.categoryName})`
                      : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="move-product-origin">Xuất xứ</label>
              <select
                id="move-product-origin"
                className="mt-1 w-full rounded border p-2"
                value={moveProductOriginSelection}
                disabled={!moveProductTypeSelection}
                onChange={(event) => {
                  setMoveProductOriginSelection(event.target.value);
                  setMoveProductId("");
                  setSelectedMoveIds([]);
                }}
              >
                <option value="">Chọn xuất xứ</option>
                {moveOrigins.map(([originKey, origin]) => (
                  <option key={originKey} value={originKey}>
                    {origin || "Không rõ xuất xứ"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="move-product-variant">Biến thể / phân cấp</label>
              <select
                id="move-product-variant"
                className="mt-1 w-full rounded border p-2"
                value={moveProductId}
                disabled={!moveProductOriginSelection}
                onChange={(event) => {
                  setMoveProductId(event.target.value);
                  setSelectedMoveIds([]);
                }}
              >
                <option value="">Chọn biến thể</option>
                {moveVariants.map((product) => (
                  <option key={product.id} value={product.id}>
                    {variantOptionLabel(product, moveVariantClassCounts)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="move-warehouse">Đầu mối nhận</label>
              <select
                id="move-warehouse"
                className="mt-1 w-full rounded border p-2"
                value={targetWarehouseId}
                onChange={(event) => {
                  setTargetWarehouseId(event.target.value);
                  setSelectedMoveIds([]);
                }}
              >
                <option value="">Chọn đầu mối nhận</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5">
            <p className="mb-2 font-semibold">Chọn khí tài muốn chuyển</p>
            {moveLoading ? (
              <p className="py-8 text-center text-slate-500">
                Đang tải danh sách khí tài...
              </p>
            ) : moveLoadError ? (
              <p className="py-8 text-center text-rose-600">
                Không tải được danh sách khí tài.
              </p>
            ) : !moveProductId ? (
              <p className="py-8 text-center text-slate-500">
                Vui lòng chọn loại khí tài trước.
              </p>
            ) : moveCandidates.length === 0 ? (
              <p className="py-8 text-center text-slate-500">
                Loại khí tài này hiện không có trong kho.
              </p>
            ) : (
              <TableContainer className="max-h-96 rounded border">
                <Table stickyHeader size="small" aria-label="Danh sách khí tài cần chuyển">
                  <TableHead>
                    <TableRow>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={allMoveItemsSelected}
                          indeterminate={
                            selectedMoveIds.some((id) =>
                              selectableMoveItems.some((item) => item.id === id),
                            ) && !allMoveItemsSelected
                          }
                          disabled={selectableMoveItems.length === 0}
                          onChange={(event) =>
                            toggleAllMoveItems(event.target.checked)
                          }
                          aria-label="Chọn tất cả khí tài"
                        />
                      </TableCell>
                      <TableCell>Loại khí tài</TableCell>
                      <TableCell>Phân cấp</TableCell>
                      <TableCell>Xuất xứ</TableCell>
                      <TableCell>Số hiệu</TableCell>
                      <TableCell>Đầu mối hiện tại</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {moveCandidates.map((item) => {
                      const currentWarehouseId =
                        item.warehouseId ?? item.warehouse?.id;
                      const alreadyAtDestination =
                        Boolean(targetWarehouseId) &&
                        currentWarehouseId === Number(targetWarehouseId);
                      return (
                        <TableRow key={item.id} hover>
                          <TableCell padding="checkbox">
                            <Checkbox
                              checked={selectedMoveIds.includes(item.id)}
                              disabled={alreadyAtDestination}
                              onChange={(event) =>
                                setSelectedMoveIds((current) =>
                                  event.target.checked
                                    ? [...current, item.id]
                                    : current.filter((id) => id !== item.id),
                                )
                              }
                              aria-label={`Chọn khí tài ${item.serialNumber || item.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            {item.product?.name || "-"}
                          </TableCell>
                          <TableCell>{item.product?.classification || "-"}</TableCell>
                          <TableCell>{item.product?.origin || "-"}</TableCell>
                          <TableCell>{item.serialNumber || "-"}</TableCell>
                          <TableCell>{item.warehouse?.name || "Chưa phân đầu mối"}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </div>
          <p className="mt-2 text-sm text-slate-500">
            Đã chọn {selectedMoveIds.length} khí tài.
          </p>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setMoveModalOpen(false)}
            disabled={moveSaving}
          >
            Hủy
          </Button>
          <Button
            variant="contained"
            onClick={moveSelectedItems}
            disabled={
              moveSaving ||
              moveLoading ||
              !moveProductId ||
              !targetWarehouseId ||
              selectedMoveIds.length === 0
            }
          >
            {moveSaving ? "Đang chuyển..." : "Chuyển đầu mối"}
          </Button>
        </DialogActions>
      </Dialog>
      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl p-6 relative">
            <button
              onClick={() => setOpen(false)}
              className="absolute top-4 right-4 text-gray-500 hover:text-red-500 text-xl"
            >
              ✕
            </button>

            <h2 className="text-xl font-bold mb-6">
              {editId
                ? "CẬP NHẬT KHO VŨ KHÍ - KHÍ TÀI"
                : "NHẬP KHO VŨ KHÍ - KHÍ TÀI"}
            </h2>

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label>Lệnh nhập kho</label>

                <input
                  className="w-full border rounded p-2 mt-1"
                  value={importOrder}
                  onChange={(e) => setImportOrder(e.target.value)}
                />
              </div>

              <div>
                <label>Ngày ký lệnh nhập</label>
                <input
                  type="date"
                  className="mt-1 w-full rounded border p-2"
                  value={importOrderSignedDate}
                  onChange={(e) => setImportOrderSignedDate(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="intake-product-type">
                  Loại súng / khí tài
                </label>
                <select
                  id="intake-product-type"
                  className="w-full border rounded p-2 mt-1"
                  value={productTypeSelection}
                  onChange={(event) => {
                    setProductTypeSelection(event.target.value);
                    setProductOriginSelection("");
                    setProductId("");
                  }}
                >
                  <option value="">Chọn loại súng / khí tài</option>
                  {productTypes.map((productType) => (
                    <option key={productType.key} value={productType.key}>
                      {productType.name}
                      {productType.categoryName
                        ? ` (${productType.categoryName})`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="intake-product-origin">Xuất xứ</label>
                <select
                  id="intake-product-origin"
                  className="w-full border rounded p-2 mt-1"
                  value={productOriginSelection}
                  disabled={!productTypeSelection}
                  onChange={(event) => {
                    setProductOriginSelection(event.target.value);
                    setProductId("");
                  }}
                >
                  <option value="">Chọn xuất xứ</option>
                  {intakeOrigins.map(([originKey, origin]) => (
                    <option key={originKey} value={originKey}>
                      {origin || "Không rõ xuất xứ"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="intake-product-variant">
                  Phân cấp
                </label>
                <select
                  id="intake-product-variant"
                  className="w-full border rounded p-2 mt-1"
                  value={productId}
                  disabled={!productOriginSelection}
                  onChange={(event) => setProductId(event.target.value)}
                >
                  <option value="">Chọn phân cấp</option>
                  {intakeVariants.map((product) => (
                    <option key={product.id} value={product.id}>
                      {variantOptionLabel(product, intakeVariantClassCounts)}
                    </option>
                  ))}
                </select>
              </div>

              {!editId && (
                <div>
                  <label>Số lượng</label>

                  <input
                    type="number"
                    min="1"
                    className="w-full border rounded p-2 mt-1"
                    value={quantity}
                    onChange={(e) => {
                      const nextQuantity = Math.max(1, Number(e.target.value) || 1);
                      setQuantity(String(nextQuantity));
                    }}
                  />
                </div>
              )}

              <div className={!editId ? "md:col-span-2" : ""}>
                <label>Số hiệu</label>

                <div className="relative mt-1 flex gap-2">
                  <input
                    ref={serialInputRef}
                    className="min-w-0 flex-1 border rounded p-2"
                    placeholder="Nhập số hiệu"
                    value={serialInput}
                    onChange={(e) => {
                      setSerialInput(e.target.value);
                      if (editId) setSerialNumbers([e.target.value]);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !editId) {
                        e.preventDefault();
                        addSerialNumber();
                      }
                    }}
                  />
                  {!editId && (
                    <button
                      type="button"
                      onClick={addSerialNumber}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-2 font-medium text-slate-700 hover:bg-slate-200"
                    >
                      <Add fontSize="small" />
                      Thêm
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Mở bảng ký tự tiếng Nga"
                    aria-expanded={russianKeyboardOpen}
                    onClick={() =>
                      setRussianKeyboardOpen((isOpen) => !isOpen)
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    РУС
                  </button>
                  {russianKeyboardOpen && (
                    <div
                      role="dialog"
                      aria-label="Bảng ký tự tiếng Nga"
                      className="fixed right-4 top-1/2 z-[60] max-h-[calc(100vh-2rem)] w-80 max-w-[calc(100vw-2rem)] -translate-y-1/2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 shadow-xl"
                    >
                      <p className="mb-2 text-xs font-semibold text-slate-500">
                        Chữ hoa
                      </p>
                      <div className="grid grid-cols-6 gap-1">
                        {russianAlphabet.map((character) => (
                          <button
                            key={character}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => insertRussianCharacter(character)}
                            className="rounded border border-slate-200 py-1.5 font-semibold hover:bg-blue-50 hover:text-blue-700"
                          >
                            {character}
                          </button>
                        ))}
                      </div>
                      <p className="mb-2 mt-3 text-xs font-semibold text-slate-500">
                        Chữ thường
                      </p>
                      <div className="grid grid-cols-6 gap-1">
                        {russianAlphabet.map((character) => (
                          <button
                            key={character.toLowerCase()}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() =>
                              insertRussianCharacter(character.toLowerCase())
                            }
                            className="rounded border border-slate-200 py-1.5 font-semibold hover:bg-blue-50 hover:text-blue-700"
                          >
                            {character.toLowerCase()}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {!editId && serialNumbers.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {serialNumbers.map((serial) => (
                      <Chip
                        key={serial}
                        label={serial}
                        onDelete={() =>
                          setSerialNumbers((current) =>
                            current.filter((item) => item !== serial),
                          )
                        }
                        variant="outlined"
                      />
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label>Đơn vị</label>
                <select
                  className="w-full border rounded p-2 mt-1"
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                >
                  <option value="">Chọn</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              {editId && (
                <button
                  onClick={() => handleDelete(editId)}
                  className="mr-auto flex items-center gap-2 rounded-lg bg-orange-600 px-5 py-2 text-white hover:bg-red-700"
                >
                  <Delete fontSize="small" />
                  Thu hồi khỏi kho
                </button>
              )}
              <button
                onClick={() => {
                  setOpen(false);
                  setEditId(null);
                }}
                className="px-5 py-2 rounded-lg border"
              >
                Hủy
              </button>

              <button
                onClick={save}
                className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
              >
                {editId ? "Lưu thay đổi" : "Nhập kho"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
