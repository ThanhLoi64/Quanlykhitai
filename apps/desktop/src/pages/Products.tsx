import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import api from "../api/api";
import qbz95 from "../assets/img-weapons-qbz95.webp";

import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tabs,
  Tab,
} from "@mui/material";

import { Add, Edit, Delete, SwapHoriz } from "@mui/icons-material";

import { DataGrid } from "@mui/x-data-grid";
import type { GridColDef, GridRowSelectionModel } from "@mui/x-data-grid";

import { useLocation, useNavigate } from "react-router-dom";

function isAmmunition(product: any) {
  const text =
    `${product.name || ""} ${product.category?.name || ""}`.toLowerCase();
  return /đạn|dan duoc|ammunition/.test(text);
}

const categoryOrder = ["vũ khí", "trang bị", "khí tài", "đạn dược", "quân cụ"];
const CURRENT_ACCOUNT_VALUE = "current";
const productOrigins = ["Việt Nam", "Liên Xô", "Nga", "Trung Quốc", "VNSC"];
const CUSTOM_ORIGIN = "__custom_origin__";

function isKnownOrigin(origin: string) {
  const normalizedOrigin = origin.trim().toLocaleLowerCase("vi");
  return productOrigins.some(
    (option) => option.toLocaleLowerCase("vi") === normalizedOrigin,
  );
}

function categoryKey(name?: string | null) {
  return name?.trim().toLocaleLowerCase("vi") || "";
}

function productTotalKey(product: ProductRecord) {
  return JSON.stringify([
    categoryKey(product.category?.name),
    product.name.trim().toLocaleLowerCase("vi"),
  ]);
}

function getCurrentUsername() {
  try {
    const user = JSON.parse(localStorage.getItem("user") || "null") as {
      username?: string;
    } | null;
    return user?.username || "Tài khoản hiện tại";
  } catch {
    return "Tài khoản hiện tại";
  }
}

function sortCategories(items: any[]) {
  return [...items].sort((left, right) => {
    const leftIndex = categoryOrder.indexOf(
      left.name.trim().toLocaleLowerCase("vi"),
    );
    const rightIndex = categoryOrder.indexOf(
      right.name.trim().toLocaleLowerCase("vi"),
    );
    return (
      (leftIndex < 0 ? categoryOrder.length : leftIndex) -
      (rightIndex < 0 ? categoryOrder.length : rightIndex)
    );
  });
}

type ProductVariantForm = {
  id?: number;
  weaponType: string;
  classification: string;
  origin: string;
  originMode: "preset" | "custom";
  note: string;
};

type ProductRecord = {
  id: number;
  name: string;
  unit: string;
  weaponType?: string | null;
  categoryId: number;
  tenantId?: number;
  category?: { id?: number; name?: string | null } | null;
  tenantName?: string;
  isChildAccount?: boolean;
  classification?: string | null;
  quantity?: number;
  storageLocation?: string | null;
  note?: string | null;
  origin?: string | null;
  usageHistory?: string | null;
  documents?: string | null;
  image?: string | null;
  imageFileId?: string | null;
  details?: { id: number }[];
};

type ProductGroup = ProductRecord & {
  variants: ProductRecord[];
  totalQuantity: number;
};

function createEmptyVariant(): ProductVariantForm {
  return {
    weaponType: "",
    classification: "",
    origin: "",
    originMode: "preset",
    note: "",
  };
}

export default function Products() {
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [childAccounts, setChildAccounts] = useState<
    { tenantId: number; tenantName?: string; usernames: string[] }[]
  >([]);
  const [selectedAccount, setSelectedAccount] = useState(CURRENT_ACCOUNT_VALUE);

  const [deleteIds, setDeleteIds] = useState<number[]>([]);
  const [deletedVariantIds, setDeletedVariantIds] = useState<number[]>([]);
  const [variantToRemoveIndex, setVariantToRemoveIndex] = useState<
    number | null
  >(null);
  const [editId, setEditId] = useState<number | null>(null);

  const [openModal, setOpenModal] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState("Thông tin chung");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferRecipients, setTransferRecipients] = useState<any[]>([]);
  const [transferRecipientId, setTransferRecipientId] = useState("");
  const [isLoadingRecipients, setIsLoadingRecipients] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);

  // Tab đang được chọn
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedProducts, setSelectedProducts] =
    useState<GridRowSelectionModel>({
      type: "include",
      ids: new Set(),
    });

  const navigate = useNavigate();
  const location = useLocation();
  const requestedCategory = categoryKey(
    (location.state as { category?: string } | null)?.category,
  );

  const [form, setForm] = useState({
    name: "",
    unit: "",
    storageLocation: "",
    usageHistory: "",
    documents: "",
    categoryId: 0,
    variants: [createEmptyVariant()],
  });

  // =========================
  // LOAD DATA
  // =========================

  async function load() {
    try {
      const [productRes, categoryRes, ammunitionRes, childSummaryRes] =
        await Promise.all([
          api.get<ProductRecord[]>("/products"),
          api.get("/categories"),
          api.get("/ammunition"),
          api.get<
            Array<{
              tenantId: number;
              tenantName?: string;
              accounts?: { username: string }[];
              products: ProductRecord[];
              ammunition?: Array<{ productId: number; quantity: number }>;
            }>
          >("/auth/child-weapon-summary"),
        ]);

      const ammunitionTotals = ammunitionRes.data.reduce(
        (totals: Record<number, number>, item: any) => {
          totals[item.productId] =
            (totals[item.productId] || 0) + Number(item.quantity || 0);
          return totals;
        },
        {},
      );

      const currentProducts = productRes.data.map((product) => ({
        ...product,
        tenantName: "Đơn vị hiện tại",
        isChildAccount: false,
        quantity: isAmmunition(product)
          ? ammunitionTotals[product.id] || 0
          : product.details?.length || 0,
      }));
      const childProducts = childSummaryRes.data.flatMap((child) => {
        const childAmmunitionTotals = (child.ammunition || []).reduce(
          (totals: Record<number, number>, item) => {
            totals[item.productId] =
              (totals[item.productId] || 0) + Number(item.quantity || 0);
            return totals;
          },
          {},
        );
        return child.products.map((product) => ({
          ...product,
          tenantId: child.tenantId,
          tenantName: child.tenantName || `Đơn vị ${child.tenantId}`,
          isChildAccount: true,
          quantity: isAmmunition(product)
            ? childAmmunitionTotals[product.id] || 0
            : product.details?.length || 0,
        }));
      });

      setProducts([...currentProducts, ...childProducts]);
      setChildAccounts(
        childSummaryRes.data.map(({ tenantId, tenantName, accounts }) => ({
          tenantId,
          tenantName,
          usernames: (accounts || [])
            .map((account) => account.username)
            .filter(Boolean),
        })),
      );
      const orderedCategories = sortCategories(categoryRes.data);
      setCategories(orderedCategories);
    } catch (error) {
      toast.error("Không thể tải dữ liệu");
    }
  }

  useEffect(() => {
    load();
  }, []);

  const accountProducts = useMemo(
    () =>
      products.filter((product) =>
        selectedAccount === CURRENT_ACCOUNT_VALUE
          ? !product.isChildAccount
          : product.isChildAccount &&
            String(product.tenantId) === selectedAccount,
      ),
    [products, selectedAccount],
  );

  const displayCategories = useMemo(() => {
    const categoryNames = new Map<string, { name: string }>();
    for (const category of [
      ...(selectedAccount === CURRENT_ACCOUNT_VALUE ? categories : []),
      ...accountProducts.map((product) => product.category).filter(Boolean),
    ]) {
      const key = categoryKey(category.name);
      if (key && !categoryNames.has(key)) {
        categoryNames.set(key, { name: category.name });
      }
    }

    return sortCategories(
      [...categoryNames.entries()].map(([key, category]) => ({
        ...category,
        key,
      })),
    );
  }, [accountProducts, categories, selectedAccount]);

  const totalQuantityByProduct = useMemo(() => {
    const totals = new Map<string, number>();
    for (const product of products) {
      const key = productTotalKey(product);
      totals.set(key, (totals.get(key) || 0) + (Number(product.quantity) || 0));
    }
    return totals;
  }, [products]);

  useEffect(() => {
    setSelectedCategory((current) => {
      if (displayCategories.some((category: any) => category.key === current)) {
        return current;
      }
      if (
        requestedCategory &&
        displayCategories.some(
          (category: any) => category.key === requestedCategory,
        )
      ) {
        return requestedCategory;
      }
      return displayCategories[0]?.key ?? null;
    });
  }, [displayCategories, requestedCategory]);

  // =========================
  // FILTER PRODUCTS
  // =========================

  const groupedProducts = useMemo<ProductGroup[]>(() => {
    const groups = new Map<string, ProductGroup>();

    for (const product of accountProducts) {
      const key = JSON.stringify([
        product.tenantId,
        product.categoryId,
        product.name.trim().toLocaleLowerCase("vi"),
      ]);
      const group = groups.get(key);

      if (group) {
        group.variants.push(product);
        group.quantity =
          (Number(group.quantity) || 0) + (Number(product.quantity) || 0);
        if (!group.image && product.image) {
          group.image = product.image;
          group.imageFileId = product.imageFileId;
        }
      } else {
        groups.set(key, {
          ...product,
          quantity: Number(product.quantity) || 0,
          variants: [product],
          totalQuantity: 0,
        });
      }
    }

    return Array.from(groups.values()).map((group) => ({
      ...group,
      quantity:
        selectedAccount === CURRENT_ACCOUNT_VALUE
          ? totalQuantityByProduct.get(productTotalKey(group)) || 0
          : Number(group.quantity) || 0,
      classification:
        group.variants.length > 1
          ? `${group.variants.length} biến thể`
          : group.variants[0]?.classification,
    }));
  }, [accountProducts, selectedAccount, totalQuantityByProduct]);
  const filteredProducts = groupedProducts.filter(
    (product) => categoryKey(product.category?.name) === selectedCategory,
  );
  const selectedGroupIds = new Set([...selectedProducts.ids].map(Number));
  const selectedProductIds = groupedProducts
    .filter((group) => !group.isChildAccount && selectedGroupIds.has(group.id))
    .flatMap((group) => group.variants.map((variant) => variant.id));

  async function openProductTransferDialog() {
    if (selectedProductIds.length === 0 || isLoadingRecipients) return;
    setIsLoadingRecipients(true);
    try {
      const response = await api.get("/products/transfer/options");
      setTransferRecipients(response.data.recipients);
      setTransferRecipientId("");
      setTransferDialogOpen(true);
    } catch (error: any) {
      const message = error.response?.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join("; ")
          : message || "Không thể tải danh sách tài khoản nhận",
      );
    } finally {
      setIsLoadingRecipients(false);
    }
  }

  async function transferSelectedProducts() {
    if (
      selectedProductIds.length === 0 ||
      !transferRecipientId ||
      isTransferring
    ) {
      toast.error("Vui lòng chọn tài khoản nhận");
      return;
    }

    setIsTransferring(true);
    try {
      const response = await api.post("/products/transfer", {
        productIds: selectedProductIds,
        toUserId:
          transferRecipientId === "all"
            ? undefined
            : Number(transferRecipientId),
        transferToAll: transferRecipientId === "all",
      });
      toast.success(`Đã chuyển ${response.data.created.length} Khí tài`);
      setTransferDialogOpen(false);
      setSelectedProducts({ type: "include", ids: new Set() });
    } catch (error: any) {
      const message = error.response?.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join("; ")
          : message || "Không thể chuyển Khí tài",
      );
    } finally {
      setIsTransferring(false);
    }
  }

  // =========================
  // CREATE
  // =========================

  function openCreate() {
    setEditId(null);
    setDeletedVariantIds([]);
    setVariantToRemoveIndex(null);
    setImageFile(null);
    setImagePreview(null);
    setModalTab("Thông tin chung");

    setForm({
      name: "",
      unit: "",
      storageLocation: "",
      usageHistory: "",
      documents: "",
      categoryId:
        categories.find(
          (category) => categoryKey(category.name) === selectedCategory,
        )?.id ?? 0,
      variants: [createEmptyVariant()],
    });

    setOpenModal(true);
  }

  // =========================
  // EDIT
  // =========================

  function openEdit(row: any) {
    setEditId(row.id);
    setDeletedVariantIds([]);
    setVariantToRemoveIndex(null);
    setImageFile(null);
    setImagePreview(row.image || null);
    setModalTab("Thông tin chung");

    setForm({
      name: row.name,
      unit: row.unit,
      storageLocation: row.storageLocation || "",
      usageHistory: row.usageHistory || "",
      documents: row.documents || "",
      categoryId: row.categoryId,
      variants: row.variants.map((variant: ProductRecord) => ({
        id: variant.id,
        weaponType: variant.weaponType || "",
        classification: variant.classification || "",
        origin: variant.origin || "",
        originMode:
          variant.origin && !isKnownOrigin(variant.origin)
            ? "custom"
            : "preset",
        note: variant.note || "",
      })),
    });

    setOpenModal(true);
  }

  function addVariant() {
    setForm((current) => ({
      ...current,
      variants: [...current.variants, createEmptyVariant()],
    }));
  }

  function requestRemoveVariant(index: number) {
    if (form.variants[index]?.id) {
      setVariantToRemoveIndex(index);
      return;
    }

    setForm((current) => ({
      ...current,
      variants: current.variants.filter(
        (_, variantIndex) => variantIndex !== index,
      ),
    }));
  }

  function confirmRemoveVariant() {
    if (variantToRemoveIndex === null) return;

    const variant = form.variants[variantToRemoveIndex];
    const variantId = variant?.id;
    if (typeof variantId === "number") {
      setDeletedVariantIds((current) => [...current, variantId]);
    }
    setForm((current) => ({
      ...current,
      variants: current.variants.filter(
        (_, index) => index !== variantToRemoveIndex,
      ),
    }));
    setVariantToRemoveIndex(null);
  }

  // =========================
  // DELETE
  // =========================

  async function remove() {
    if (deleteIds.length === 0 || isDeleting) return;

    setIsDeleting(true);
    const loadingToast = toast.loading("Đang xóa khí tài...");
    try {
      await api.delete("/products/variants", { data: { ids: deleteIds } });

      toast.dismiss(loadingToast);
      toast.success("Xóa thành công");

      setDeleteIds([]);

      load();
    } catch (error: any) {
      toast.dismiss(loadingToast);
      const message = error.response?.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join("; ")
          : message || "Không thể xóa khí tài",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  // =========================
  // SAVE
  // =========================

  async function saveProduct() {
    if (isSaving) return;
    if (form.variants.length === 0) {
      toast.error("Cần giữ lại ít nhất một biến thể");
      return;
    }

    let loadingToast: string | number | undefined;

    try {
      if (!form.categoryId) {
        toast.error("Vui lòng chọn danh mục");
        return;
      }

      const data = new FormData();
      data.append("name", form.name);
      data.append("unit", form.unit);
      data.append("storageLocation", form.storageLocation);
      data.append("usageHistory", form.usageHistory);
      data.append("documents", form.documents);
      data.append("categoryId", String(form.categoryId));
      data.append(
        "variants",
        JSON.stringify(
          form.variants.map(({ originMode, ...variant }) => variant),
        ),
      );
      data.append("deletedVariantIds", JSON.stringify(deletedVariantIds));
      if (imageFile) data.append("image", imageFile);

      setIsSaving(true);
      loadingToast = toast.loading(
        editId ? "Đang cập nhật khí tài..." : "Đang thêm khí tài...",
      );

      if (editId) {
        await api.patch(`/products/${editId}/variants`, data, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        toast.dismiss(loadingToast);
        toast.success("Cập nhật thành công");
      } else {
        await api.post("/products/variants", data, {
          headers: { "Content-Type": "multipart/form-data" },
        });

        toast.dismiss(loadingToast);
        toast.success("Thêm thành công");
      }

      setOpenModal(false);

      load();
    } catch (error: any) {
      if (loadingToast) toast.dismiss(loadingToast);
      const message = error.response?.data?.message;
      toast.error(
        Array.isArray(message)
          ? message.join("; ")
          : message || "Có lỗi xảy ra",
      );
    } finally {
      setIsSaving(false);
    }
  }

  // =========================
  // TABLE COLUMNS
  // =========================

  const columns: GridColDef[] = [
    {
      field: "thumbnail",
      headerName: "Ảnh",
      width: 112,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <img
          src={params.row.image || qbz95}
          alt={params.row.name || "Ảnh vũ khí"}
          style={{
            width: 72,
            height: 48,
            objectFit: "cover",
            borderRadius: 8,
            border: "1px solid",
            borderColor: "var(--color-border)",
          }}
        />
      ),
    },

    {
      field: "name",
      headerName: "Tên vũ khí - khí tài",
      flex: 1,
      minWidth: 300,
    },

    {
      field: "quantity",
      headerName: "Số lượng",
      type: "number",
      flex: 1,
      width: 200,
      valueFormatter: (value) => Number(value || 0).toLocaleString("vi-VN"),
    },

    // {
    //   field: "classification",
    //   headerName: "Phân cấp",
    //   flex: 1,
    // },

    {
      field: "action",
      headerName: "Thao tác",
      flex: 1.5,
      minWidth: 460,
      sortable: false,

      renderCell: (params) => (
        <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap" }}>
          <Button
            size="small"
            variant="contained"
            color="info"
            onClick={() =>
              navigate(`/products/${params.row.id}`, {
                state: {
                  product: params.row,
                  readOnly: params.row.isChildAccount === true,
                },
              })
            }
          >
            Chi tiết
          </Button>

          {!params.row.isChildAccount && (
            <>
              <Button
                size="small"
                variant="contained"
                startIcon={<Edit />}
                onClick={() => openEdit(params.row)}
              >
                Sửa
              </Button>

              <Button
                size="small"
                color="error"
                variant="contained"
                startIcon={<Delete />}
                onClick={() =>
                  setDeleteIds(
                    params.row.variants.map(
                      (variant: ProductRecord) => variant.id,
                    ),
                  )
                }
              >
                Xóa
              </Button>
            </>
          )}
        </Stack>
      ),
    },
  ];

  // =========================
  // RENDER
  // =========================

  return (
    <Box>
      {/* HEADER */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          my: 3,
        }}
      >
        <Box>
          <Typography
            variant="h4"
            component="h1"
            sx={{
              fontWeight: "bold",
            }}
          >
            THỐNG KÊ VŨ KHÍ - KHÍ TÀI
          </Typography>

          <Typography
            sx={{
              mt: 1,
              fontSize: 14,
              color: "text.secondary",
            }}
          >
            ⓘ Thống kê VK, KT, ĐD theo biên chế 1875
          </Typography>
        </Box>

        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            color="warning"
            startIcon={<SwapHoriz />}
            onClick={openProductTransferDialog}
            disabled={selectedProductIds.length === 0 || isLoadingRecipients}
          >
            {isLoadingRecipients ? "Đang tải..." : "Chuyển danh mục"}
            {selectedProductIds.length > 0 && ` (${selectedProductIds.length})`}
          </Button>
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={openCreate}
            disabled={selectedAccount !== CURRENT_ACCOUNT_VALUE}
          >
            Thêm vũ khí - khí tài
          </Button>
        </Stack>
      </Box>

      {/* CATEGORY TABS */}
      <Card sx={{ mb: 2 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Tabs
            value={selectedCategory}
            onChange={(_, newValue) => {
              setSelectedCategory(newValue);
            }}
            variant="scrollable"
            scrollButtons="auto"
            sx={{ flex: 1, minWidth: 0 }}
          >
            {/* CÁC DANH MỤC */}
            {displayCategories.map((category: any) => {
              const count = groupedProducts.filter(
                (product) =>
                  categoryKey(product.category?.name) === category.key,
              ).length;

              return (
                <Tab
                  key={category.key}
                  value={category.key}
                  label={`${category.name} (${count})`}
                />
              );
            })}
          </Tabs>
          {childAccounts.length > 0 && (
            <select
              aria-label="Chọn tài khoản hiển thị"
              className="mr-3 shrink-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={selectedAccount}
              onChange={(event) => {
                setSelectedAccount(event.target.value);
                setSelectedProducts({
                  type: "include",  
                  ids: new Set(),
                });
              }}
            >
              <option value={CURRENT_ACCOUNT_VALUE}>
                {getCurrentUsername()}
              </option>

              {childAccounts.map((account) => (
                <option key={account.tenantId} value={String(account.tenantId)}>
                  {account.usernames.join(", ") ||
                    account.tenantName ||
                    `Đơn vị ${account.tenantId}`}
                </option>
              ))}
            </select>
          )}
        </Box>
      </Card>

      {/* TABLE */}
      <Card>
        <CardContent>
          <Box
            sx={{
              height: 500,
              width: "100%",
            }}
          >
            <DataGrid
              rows={filteredProducts}
              columns={columns}
              checkboxSelection
              disableRowSelectionExcludeModel
              keepNonExistentRowsSelected
              rowSelectionModel={selectedProducts}
              onRowSelectionModelChange={setSelectedProducts}
              isRowSelectable={(params) => !params.row.isChildAccount}
              pageSizeOptions={[5, 10, 20, 50]}
              initialState={{
                pagination: {
                  paginationModel: {
                    pageSize: 10,
                    page: 0,
                  },
                },
              }}
              disableRowSelectionOnClick
            />
          </Box>
        </CardContent>
      </Card>

      <Dialog
        open={transferDialogOpen}
        onClose={() => !isTransferring && setTransferDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Chuyển Danh mục sang đơn vị khác</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            Đã chọn {selectedProductIds.length} Danh mục để chuyển. Vui lòng
            chọn tài khoản nhận.
          </Typography>
          <select
            className="w-full rounded border p-2"
            value={transferRecipientId}
            onChange={(event) => setTransferRecipientId(event.target.value)}
            disabled={isTransferring}
          >
            <option value="">Chọn tài khoản nhận</option>
            <option value="all">Tất cả tài khoản</option>
            {transferRecipients.map((recipient) => (
              <option key={recipient.userId} value={recipient.userId}>
                {recipient.username} ({recipient.fullName})
              </option>
            ))}
          </select>
          {transferRecipients.length === 0 && (
            <Typography sx={{ mt: 1 }} color="text.secondary" variant="body2">
              Không có tài khoản đơn vị khác để nhận Khí tài.
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setTransferDialogOpen(false)}
            disabled={isTransferring}
          >
            Hủy
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={transferSelectedProducts}
            disabled={isTransferring || !transferRecipientId}
          >
            {isTransferring ? "Đang chuyển..." : "Chuyển Khí tài"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* =========================
          CREATE / EDIT MODAL
      ========================= */}

      <Dialog
        open={openModal}
        onClose={() => setOpenModal(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{editId ? "Cập nhật vũ khí" : "Thêm vũ khí"}</DialogTitle>

        <DialogContent>
          <Tabs
            value={modalTab}
            onChange={(_, value) => setModalTab(value)}
            variant="scrollable"
            scrollButtons="auto"
            sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}
          >
            <Tab label="Thông tin chung" value="Thông tin chung" />
            <Tab label="Lịch sử sử dụng" value="Lịch sử sử dụng" />
            <Tab label="Tài liệu" value="Tài liệu" />
          </Tabs>

          <Box
            sx={{
              mt: 2,
              display: "grid",
              gap: 2,
            }}
          >
            {modalTab === "Thông tin chung" && (
              <>
                <input
                  className="border p-2 rounded"
                  placeholder="Tên vũ khí - khí tài - đạn dược"
                  value={form.name}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      name: e.target.value,
                    })
                  }
                />

                <input
                  className="border p-2 rounded"
                  placeholder="Đơn vị tính"
                  value={form.unit}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      unit: e.target.value,
                    })
                  }
                />

                <select
                  className="border p-2 rounded"
                  value={form.categoryId}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      categoryId: Number(e.target.value),
                    })
                  }
                >
                  <option value={0}>Chọn danh mục</option>

                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <Box sx={{ display: "grid", gap: 1.5 }}>
                  <Stack
                    direction="row"
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Typography sx={{ fontWeight: 700 }}>
                      Các biến thể
                    </Typography>
                    <Button
                      size="small"
                      startIcon={<Add />}
                      onClick={addVariant}
                    >
                      Thêm biến thể
                    </Button>
                  </Stack>
                  {form.variants.map((variant, index) => (
                    <Box
                      key={variant.id ?? `new-${index}`}
                      sx={{
                        display: "grid",
                        gap: 1,
                        border: "1px solid",
                        borderColor: "divider",
                        borderRadius: 1,
                        p: 1.5,
                      }}
                    >
                      <Stack
                        direction="row"
                        sx={{
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          Biến thể {index + 1}
                        </Typography>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<Delete />}
                          onClick={() => requestRemoveVariant(index)}
                          disabled={form.variants.length === 1}
                        >
                          Xóa
                        </Button>
                      </Stack>
                      <input
                        className="border p-2 rounded"
                        placeholder="Loại (mã, ký hiệu)"
                        value={variant.weaponType}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            variants: form.variants.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, weaponType: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />

                      <select
                        className="border p-2 rounded"
                        aria-label={`Xuất xứ biến thể ${index + 1}`}
                        value={
                          variant.originMode === "custom"
                            ? CUSTOM_ORIGIN
                            : variant.origin
                        }
                        onChange={(event) =>
                          setForm({
                            ...form,
                            variants: form.variants.map((item, itemIndex) =>
                              itemIndex === index
                                ? event.target.value === CUSTOM_ORIGIN
                                  ? {
                                      ...item,
                                      origin:
                                        item.originMode === "custom"
                                          ? item.origin
                                          : "",
                                      originMode: "custom",
                                    }
                                  : {
                                      ...item,
                                      origin: event.target.value,
                                      originMode: "preset",
                                    }
                                : item,
                            ),
                          })
                        }
                      >
                        <option value="">Chọn xuất xứ</option>
                        {productOrigins.map((origin) => (
                          <option key={origin} value={origin}>
                            {origin}
                          </option>
                        ))}
                        <option value={CUSTOM_ORIGIN}>Tự nhập xuất xứ</option>
                      </select>
                      <input
                        className="border p-2 rounded"
                        placeholder="Phân cấp"
                        value={variant.classification}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            variants: form.variants.map((item, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...item,
                                    classification: event.target.value,
                                  }
                                : item,
                            ),
                          })
                        }
                      />

                      {variant.originMode === "custom" && (
                        <input
                          className="border p-2 rounded"
                          aria-label={`Nhập xuất xứ biến thể ${index + 1}`}
                          placeholder="Nhập xuất xứ mới"
                          value={variant.origin}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              variants: form.variants.map((item, itemIndex) =>
                                itemIndex === index
                                  ? { ...item, origin: event.target.value }
                                  : item,
                              ),
                            })
                          }
                        />
                      )}
                      <textarea
                        className="border p-2 rounded"
                        placeholder="Phụ ghi"
                        value={variant.note}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            variants: form.variants.map((item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, note: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                    </Box>
                  ))}
                </Box>

                {imagePreview && (
                  <img
                    src={imagePreview}
                    alt="Ảnh vũ khí hiện tại"
                    style={{
                      width: 160,
                      height: 160,
                      objectFit: "cover",
                      borderRadius: 8,
                    }}
                  />
                )}

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setImageFile(file);
                    setImagePreview(
                      file ? URL.createObjectURL(file) : imagePreview,
                    );
                  }}
                />
              </>
            )}

            {modalTab === "Lịch sử sử dụng" && (
              <textarea
                className="border p-2 rounded min-h-40"
                placeholder="Nhập lịch sử sử dụng, bảo quản, sửa chữa..."
                value={form.usageHistory}
                onChange={(e) =>
                  setForm({ ...form, usageHistory: e.target.value })
                }
              />
            )}

            {modalTab === "Tài liệu" && (
              <textarea
                className="border p-2 rounded min-h-40"
                placeholder="Nhập tên tài liệu hoặc đường dẫn tài liệu, mỗi dòng một mục..."
                value={form.documents}
                onChange={(e) =>
                  setForm({ ...form, documents: e.target.value })
                }
              />
            )}
          </Box>
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setOpenModal(false)}>Hủy</Button>

          <Button variant="contained" onClick={saveProduct} disabled={isSaving}>
            {isSaving ? "Đang lưu..." : "Lưu"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={variantToRemoveIndex !== null}
        onClose={() => setVariantToRemoveIndex(null)}
      >
        <DialogTitle>Xóa biến thể</DialogTitle>
        <DialogContent>
          Biến thể sẽ bị xóa khỏi hệ thống khi bạn lưu thay đổi. Bạn có chắc
          muốn tiếp tục?
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setVariantToRemoveIndex(null)}>Hủy</Button>
          <Button
            color="error"
            variant="contained"
            onClick={confirmRemoveVariant}
          >
            Xác nhận xóa
          </Button>
        </DialogActions>
      </Dialog>

      {/* =========================
          DELETE MODAL
      ========================= */}

      <Dialog open={deleteIds.length > 0} onClose={() => setDeleteIds([])}>
        <DialogTitle>Xóa loại vũ khí</DialogTitle>

        <DialogContent>
          Bạn có chắc muốn xóa toàn bộ {deleteIds.length} biến thể của loại vũ
          khí này?
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setDeleteIds([])}>Hủy</Button>

          <Button
            color="error"
            variant="contained"
            onClick={remove}
            disabled={isDeleting}
          >
            {isDeleting ? "Đang xóa..." : "Xóa"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
