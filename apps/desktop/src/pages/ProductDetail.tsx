import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import api from "../api/api";
import qbz95 from "../assets/img-weapons-qbz95.webp";
import { ScanSearch } from "lucide-react";
import { DataGrid, type GridColDef } from "@mui/x-data-grid";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import ReactCountryFlag from "react-country-flag";
import { toast } from "sonner";

type StockDetail = {
  id: number;
  level?: string | null;
  serialNumber?: string | null;
  accessory?: string | null;
  equipment?: string | null;
  militaryEquipment?: string | null;
  importOrder?: string | null;
  createdAt?: string | null;
  unitName?: string;
  accountUsername?: string;
  warehouseId?: number | null;
  warehouse?: { name?: string | null } | null;
  status?: string | null;
  owner?: {
    fullName?: string | null;
    name?: string | null;
    position?: string | null;
    department?: string | null;
  } | null;
};

type AmmunitionStock = {
  id: number;
  batch?: string | null;
  quantity: number;
  unit?: string | null;
  productionYear?: number | null;
  manufacturer?: string | null;
  product?: {
    id?: number;
    name?: string | null;
    weaponType?: string | null;
    unit?: string | null;
    classification?: string | null;
    origin?: string | null;
    note?: string | null;
    category?: { name?: string | null } | null;
  } | null;
  warehouse?: { name?: string | null } | null;
  unitName?: string;
  accountUsername?: string;
  tenantId?: number;
};

type ProductVariant = {
  id?: number;
  name?: string | null;
  isChildAccount?: boolean;
  tenantId?: number;
  tenantName?: string;
  unit?: string | null;
  category?: { name?: string | null } | null;
  image?: string | null;
  weaponType?: string | null;
  classification?: string | null;
  quantity?: number | null;
  origin?: string | null;
  note?: string | null;
  accountUsernames?: string[];
  details?: StockDetail[];
};

type ChildWeaponSummary = {
  tenantId: number;
  parentId?: number | null;
  tenantName?: string;
  accounts?: { username: string }[];
  products: ProductVariant[];
  ammunition?: AmmunitionStock[];
};

type ChildUnit = {
  tenantId: number;
  parentId: number | null;
  accounts?: { username: string }[];
};

type ProductVariantRow = {
  key: string;
  variant: ProductVariant;
  variants: ProductVariant[];
  levelCounts: number[];
  totalQuantity: number;
  accountUsernames: string[];
  accountQuantities: {
    key: string;
    accountUsernames: string[];
    accountName: string;
    quantity: number;
  }[];
};

const stockColumns: GridColDef<StockDetail>[] = [
  { field: "id", headerName: "STT", width: 80 },
  { field: "serialNumber", headerName: "Số hiệu", minWidth: 140, flex: 1 },
  { field: "unitName", headerName: "Đơn vị", minWidth: 170, flex: 1 },
  { field: "accountUsername", headerName: "Tài khoản", minWidth: 180, flex: 1 },
  {
    field: "warehouse",
    headerName: "Kho",
    minWidth: 150,
    flex: 1,
    valueGetter: (_, row) => row.warehouse?.name || row.warehouseId || "—",
  },
  { field: "importOrder", headerName: "Lệnh nhập", minWidth: 130, flex: 1 },
];

const ammunitionStockColumns: GridColDef<AmmunitionStock>[] = [
  {
    field: "productName",
    headerName: "Loại đạn",
    minWidth: 160,
    flex: 1.2,
    valueGetter: (_, row) => row.product?.name || "—",
  },
  { field: "batch", headerName: "Lô", minWidth: 120, flex: 0.8 },
  {
    field: "productionYear",
    headerName: "Năm sản xuất",
    minWidth: 130,
    valueGetter: (_, row) => row.productionYear || "—",
  },
  {
    field: "manufacturer",
    headerName: "Xưởng sản xuất",
    minWidth: 150,
    valueGetter: (_, row) => row.manufacturer || "—",
  },
  {
    field: "quantity",
    headerName: "Số lượng",
    minWidth: 130,
    valueGetter: (_, row) => `${row.quantity} ${row.unit || "viên"}`,
  },
  {
    field: "unitName",
    headerName: "Đơn vị",
    minWidth: 170,
    flex: 1,
    valueGetter: (_, row) => row.accountUsername || "—",
  },
  {
    field: "warehouse",
    headerName: "Kho",
    minWidth: 150,
    flex: 1,
    valueGetter: (_, row) => row.warehouse?.name || "—",
  },
];

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null") as {
      username?: string;
      tenantId?: number;
    } | null;
  } catch {
    return null;
  }
}

function getCurrentUsername() {
  return getCurrentUser()?.username || "—";
}

function accountNames(usernames: Array<string | null | undefined> = []) {
  return [
    ...new Set(
      usernames
        .map((username) => username?.trim() || "")
        .filter((username) => username && username !== "—"),
    ),
  ].join(", ");
}

function formatChildAccountLabel(
  account: {
    key: string;
    accountUsernames: string[];
    accountName: string;
  },
  units: ChildUnit[],
  currentUser: { username?: string; tenantId?: number } | null,
) {
  const fallback =
    accountNames(account.accountUsernames) || account.accountName || "—";
  if (!account.key.startsWith("tenant-")) return fallback;

  const tenantId = Number(account.key.slice("tenant-".length));
  const unitsById = new Map(units.map((unit) => [unit.tenantId, unit]));
  const start = unitsById.get(tenantId);
  if (!start) return fallback;

  const parts: string[] = [];
  const seen = new Set<number>();
  let current: ChildUnit | undefined = start;
  while (current && !seen.has(current.tenantId)) {
    seen.add(current.tenantId);
    const label = accountNames(
      (current.accounts || []).map((item) => item.username),
    );
    if (label) parts.push(label);

    const parentId = current.parentId;
    if (parentId == null) break;
    if (currentUser?.tenantId != null && parentId === currentUser.tenantId) {
      const parentLabel = currentUser.username?.trim();
      if (parentLabel && parentLabel !== "—") parts.push(parentLabel);
      break;
    }

    const parent = unitsById.get(parentId);
    if (!parent) break;
    current = parent;
  }

  return parts.length > 0 ? parts.join("/") : fallback;
}

function InfoBox({ label, value }: { label: string; value: any }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
      <div className="text-sm text-slate-500 mb-1">{label}</div>
      <div className="font-medium text-slate-800">{value ?? "—"}</div>
    </div>
  );
}

function countryCode(country?: string | null) {
  if (!country) return "";
  const normalized = country.trim().toLocaleLowerCase("vi");
  const countries: Record<string, string> = {
    "việt nam": "VN",
    vietnam: "VN",
    "cộng hòa nhân dân trung hoa": "CN",
    "trung quốc": "CN",
    china: "CN",
    "hoa kỳ": "US",
    mỹ: "US",
    "united states": "US",
    usa: "US",
    "liên bang nga": "RU",
    nga: "RU",
    russia: "RU",
    "cộng hòa liên bang đức": "DE",
    đức: "DE",
    germany: "DE",
    pháp: "FR",
    france: "FR",
    nhật: "JP",
    "nhật bản": "JP",
    japan: "JP",
    hàn: "KR",
    "hàn quốc": "KR",
    korea: "KR",
    "đại hàn dân quốc": "KR",
    israel: "IL",
  };

  return countries[normalized] || "";
}

function isAmmunitionProduct(product: ProductVariant) {
  const productType = product.category?.name || product.name || "";
  return /đạn|dan duoc|ammunition/i.test(productType);
}

function isSameProductType(
  candidate: {
    name?: string | null;
    category?: { name?: string | null } | null;
  },
  reference: ProductVariant,
) {
  return (
    candidate.name?.trim().toLocaleLowerCase("vi") ===
      reference.name?.trim().toLocaleLowerCase("vi") &&
    candidate.category?.name?.trim().toLocaleLowerCase("vi") ===
      reference.category?.name?.trim().toLocaleLowerCase("vi")
  );
}

function getLevelNumber(level?: string | null) {
  const match = level?.trim().match(/(?:^|[^\d])([1-5])\s*$/);
  return match ? Number(match[1]) : null;
}

function getVariantLevelSummary(variant: ProductVariant) {
  const details = Array.isArray(variant.details) ? variant.details : [];
  const levelCounts = [1, 2, 3, 4, 5].map(
    (level) =>
      details.filter((detail) => getLevelNumber(detail.level) === level).length,
  );
  const detailCount = levelCounts.reduce((total, count) => total + count, 0);
  const totalQuantity =
    variant.quantity !== null &&
    variant.quantity !== undefined &&
    Number.isFinite(Number(variant.quantity))
      ? Number(variant.quantity)
      : detailCount;
  const productLevel = getLevelNumber(variant.classification);
  if (productLevel !== null) {
    levelCounts[productLevel - 1] += Math.max(totalQuantity - detailCount, 0);
  }

  return { levelCounts, totalQuantity };
}

function getVariantRowKey(variant: ProductVariant) {
  const origin = variant.origin?.trim().toLocaleLowerCase("vi") || "";
  const note = variant.note?.trim().toLocaleLowerCase("vi") || "";
  const weaponType = variant.weaponType?.trim().toLocaleLowerCase("vi") || "";
  return JSON.stringify([origin, note, weaponType]);
}

function mergeAccountUsernames(
  row: ProductVariantRow,
  usernames: string[] = [],
) {
  row.accountUsernames = [
    ...new Set(
      [...row.accountUsernames, ...usernames]
        .map((username) => username.trim())
        .filter((username) => username && username !== "—"),
    ),
  ];
}

function addAccountQuantity(
  row: ProductVariantRow,
  key: string,
  usernames: string[],
  accountName: string,
  quantity: number,
) {
  const account = row.accountQuantities.find((item) => item.key === key);
  if (account) {
    account.quantity += quantity;
    account.accountName ||= accountName;
    account.accountUsernames = [
      ...new Set([...account.accountUsernames, ...usernames].filter(Boolean)),
    ];
    return;
  }

  row.accountQuantities.push({
    key,
    accountUsernames: [...new Set(usernames.filter(Boolean))],
    accountName,
    quantity,
  });
}

export default function ProductDetail() {
  const [activeTab, setActiveTab] = useState("Thông tin");
  const [isImageZoomed, setIsImageZoomed] = useState(false);
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [product, setProduct] = useState<any>(() => {
    const routedProduct = (
      location.state as { product?: { id?: number } } | null
    )?.product;
    return routedProduct?.id === Number(id) ? routedProduct : undefined;
  });
  const [childAccountDetails, setChildAccountDetails] = useState<StockDetail[]>(
    [],
  );
  const [childUnits, setChildUnits] = useState<ChildUnit[]>([]);
  const [childProducts, setChildProducts] = useState<ProductVariant[]>([]);
  const [childAmmunition, setChildAmmunition] = useState<AmmunitionStock[]>([]);
  const [currentAmmunition, setCurrentAmmunition] = useState<AmmunitionStock[]>(
    [],
  );
  const [accountBreakdown, setAccountBreakdown] = useState<{
    productName: string;
    origin: string;
    accounts: ProductVariantRow["accountQuantities"];
  } | null>(null);

  useEffect(() => {
    setChildAccountDetails([]);
    setChildUnits([]);
    setChildProducts([]);
    setChildAmmunition([]);
    setCurrentAmmunition([]);
    const routeState = location.state as {
      product?: ProductVariant & {
        id?: number;
        variants?: ProductVariant[];
      };
      readOnly?: boolean;
    } | null;
    if (routeState?.readOnly && routeState.product?.id === Number(id)) {
      const variants =
        Array.isArray(routeState.product.variants) &&
        routeState.product.variants.length > 0
          ? routeState.product.variants
          : [routeState.product];
      setProduct({
        ...routeState.product,
        variants,
        details: variants.flatMap((variant) => variant.details || []),
      });
      void loadChildAccountDetails(routeState.product);
      void loadCurrentAmmunition(routeState.product);
      return;
    }

    load();
  }, [id, location.state]);

  async function load() {
    try {
      const [productResponse, variantsResponse] = await Promise.all([
        api.get(`/products/${id}`),
        api.get<ProductVariant[]>(`/products/${id}/variants`),
      ]);
      const variants = variantsResponse.data.length
        ? variantsResponse.data
        : [productResponse.data];
      setProduct({
        ...productResponse.data,
        variants,
        details: variants.flatMap((variant) => variant.details || []),
      });
      await Promise.all([
        loadChildAccountDetails(productResponse.data),
        loadCurrentAmmunition(productResponse.data),
      ]);
    } catch {
      toast.error("Không thể tải chi tiết khí tài và các biến thể");
    }
  }

  async function loadCurrentAmmunition(referenceProduct: ProductVariant) {
    if (
      referenceProduct.isChildAccount === true ||
      !isAmmunitionProduct(referenceProduct)
    ) {
      setCurrentAmmunition([]);
      return;
    }

    try {
      const response = await api.get<AmmunitionStock[]>("/ammunition");
      setCurrentAmmunition(
        response.data
          .filter(
            (item) =>
              item.product && isSameProductType(item.product, referenceProduct),
          )
          .map((item) => ({
            ...item,
            unitName: "Đơn vị hiện tại",
            accountUsername: getCurrentUsername(),
          })),
      );
    } catch {
      toast.error("Không thể tải các lô đạn của đơn vị hiện tại");
    }
  }

  async function loadChildAccountDetails(referenceProduct: ProductVariant) {
    try {
      const response = await api.get<ChildWeaponSummary[]>(
        "/auth/child-weapon-summary",
      );
      const visibleChildren =
        referenceProduct.isChildAccount === true
          ? response.data.filter(
              (child) => child.tenantId === referenceProduct.tenantId,
            )
          : response.data;
      const productName = referenceProduct.name?.trim().toLocaleLowerCase("vi");
      const categoryName = referenceProduct.category?.name
        ?.trim()
        .toLocaleLowerCase("vi");
      setChildUnits(
        visibleChildren.map((child) => ({
          tenantId: child.tenantId,
          parentId: child.parentId ?? null,
          accounts: child.accounts,
        })),
      );
      if (!productName) {
        setChildAccountDetails([]);
        setChildProducts([]);
        setChildAmmunition([]);
        return;
      }

      const matchingChildProducts = visibleChildren.flatMap((child) => {
        const accountUsernames =
          child.accounts?.map((account) => account.username).filter(Boolean) ||
          [];
        return child.products
          .filter(
            (childProduct) =>
              childProduct.name?.trim().toLocaleLowerCase("vi") ===
                productName &&
              childProduct.category?.name?.trim().toLocaleLowerCase("vi") ===
                categoryName,
          )
          .map((childProduct) => ({
            ...childProduct,
            tenantId: child.tenantId,
            tenantName: child.tenantName || `Đơn vị ${child.tenantId}`,
            isChildAccount: true,
            accountUsernames,
          }));
      });
      setChildProducts(matchingChildProducts);

      const details = visibleChildren.flatMap((child) =>
        child.products
          .filter(
            (childProduct) =>
              childProduct.name?.trim().toLocaleLowerCase("vi") ===
                productName &&
              childProduct.category?.name?.trim().toLocaleLowerCase("vi") ===
                categoryName,
          )
          .flatMap((childProduct) =>
            (childProduct.details || []).map((detail) => ({
              ...detail,
              unitName: child.tenantName || `Đơn vị ${child.tenantId}`,
              accountUsername:
                child.accounts
                  ?.map((account) => account.username)
                  .filter(Boolean)
                  .join(", ") || "—",
            })),
          ),
      );
      setChildAccountDetails(details);
      setChildAmmunition(
        visibleChildren.flatMap((child) =>
          (child.ammunition || [])
            .filter(
              (item) =>
                item.product &&
                isSameProductType(item.product, referenceProduct),
            )
            .map((item) => ({
              ...item,
              tenantId: child.tenantId,
              unitName: child.tenantName || `Đơn vị ${child.tenantId}`,
              accountUsername:
                child.accounts
                  ?.map((account) => account.username)
                  .filter(Boolean)
                  .join(", ") || "—",
            })),
        ),
      );
    } catch {
      setChildUnits([]);
      setChildProducts([]);
      toast.error("Không thể tải dữ liệu của các tài khoản con");
    }
  }

  if (!product)
    return (
      <div
        className="mx-auto max-w-7xl space-y-6"
        role="status"
        aria-live="polite"
      >
        <span className="sr-only">Đang tải chi tiết khí tài...</span>
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <div className="h-10 w-28 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-7 w-56 animate-pulse rounded bg-slate-200" />
            <div className="w-30" />
          </div>
          <div className="flex flex-col items-center gap-6 rounded-xl border bg-slate-50 p-5 sm:flex-row">
            <div className="aspect-3/2 w-full max-w-75 animate-pulse rounded-xl bg-slate-200" />
            <div className="w-full space-y-3">
              <div className="h-8 w-2/3 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
            </div>
          </div>
          <div className="mt-6 h-16 animate-pulse rounded-lg bg-slate-100" />
        </div>
        <div className="flex gap-6 border-b">
          <div className="h-12 w-24 animate-pulse rounded-t bg-slate-200" />
          <div className="h-12 w-36 animate-pulse rounded-t bg-slate-100" />
          <div className="h-12 w-24 animate-pulse rounded-t bg-slate-100" />
        </div>
        <div className="rounded-xl border bg-white p-6 shadow-sm">
          <div className="mb-5 h-6 w-40 animate-pulse rounded bg-slate-200" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="h-20 animate-pulse rounded-lg border border-slate-100 bg-slate-50"
              />
            ))}
          </div>
        </div>
      </div>
    );

  const variants: ProductVariant[] =
    Array.isArray(product.variants) && product.variants.length > 0
      ? product.variants
      : [product];
  const displayImage =
    product.image || variants.find((variant) => variant.image)?.image || qbz95;
  const ammunitionStockRows = [...currentAmmunition, ...childAmmunition];
  const isAmmunition = isAmmunitionProduct(product);
  const rowsByOrigin = new Map<string, ProductVariantRow>();
  const currentUsername = getCurrentUsername();
  const ownSummaryVariants = variants.map((variant) => {
    const childVariant = childProducts.find(
      (childProduct) => childProduct.id === variant.id,
    );
    return {
      ...variant,
      tenantId: variant.tenantId ?? childVariant?.tenantId ?? product.tenantId,
      tenantName:
        variant.tenantName ?? childVariant?.tenantName ?? product.tenantName,
      isChildAccount: variant.isChildAccount ?? product.isChildAccount,
      accountUsernames:
        product.isChildAccount === true
          ? childVariant?.accountUsernames || variant.accountUsernames || []
          : [currentUsername],
    };
  });
  const summaryVariants: ProductVariant[] = isAmmunition
    ? [
        ...ownSummaryVariants,
        ...ammunitionStockRows.flatMap((item) =>
          item.product
            ? [
                {
                  ...item.product,
                  accountUsernames: item.accountUsername
                    ? [item.accountUsername]
                    : [],
                },
              ]
            : [],
        ),
      ]
    : product.isChildAccount === true
      ? ownSummaryVariants
      : [...ownSummaryVariants, ...childProducts];

  for (const variant of summaryVariants) {
    const key = getVariantRowKey(variant);
    const row = rowsByOrigin.get(key);
    if (isAmmunition) {
      if (!row) {
        rowsByOrigin.set(key, {
          key: `variant-${key}`,
          variant,
          variants: [variant],
          levelCounts: [0, 0, 0, 0, 0],
          totalQuantity: 0,
          accountUsernames: [],
          accountQuantities: [],
        });
      }
      const ammunitionRow = rowsByOrigin.get(key);
      if (ammunitionRow) {
        if (
          variant.id !== undefined &&
          !ammunitionRow.variants.some(
            (item) => item.id === variant.id,
          )
        ) {
          ammunitionRow.variants.push(variant);
        }
        mergeAccountUsernames(ammunitionRow, variant.accountUsernames);
      }
      continue;
    }

    const summary = getVariantLevelSummary(variant);
    const accountKey =
      variant.isChildAccount === true && variant.tenantId
        ? `tenant-${variant.tenantId}`
        : "current";
    const accountName =
      variant.tenantName ||
      (variant.isChildAccount ? `Đơn vị ${variant.tenantId}` : currentUsername);
    if (row) {
      summary.levelCounts.forEach((count, index) => {
        row.levelCounts[index] += count;
      });
      row.totalQuantity += summary.totalQuantity;
      if (
        variant.id !== undefined &&
        !row.variants.some((item) => item.id === variant.id)
      ) {
        row.variants.push(variant);
      }
      mergeAccountUsernames(row, variant.accountUsernames);
      addAccountQuantity(
        row,
        accountKey,
        variant.accountUsernames || [],
        accountName,
        summary.totalQuantity,
      );
    } else {
      rowsByOrigin.set(key, {
        key: `variant-${key}`,
        variant,
        variants: [variant],
        ...summary,
        accountUsernames: [],
        accountQuantities: [],
      });
      const newRow = rowsByOrigin.get(key);
      if (newRow) {
        mergeAccountUsernames(newRow, variant.accountUsernames);
        addAccountQuantity(
          newRow,
          accountKey,
          variant.accountUsernames || [],
          accountName,
          summary.totalQuantity,
        );
      }
    }
  }
  if (isAmmunition) {
    for (const item of ammunitionStockRows) {
      const variant = item.product || product;
      const key = getVariantRowKey(variant);
      let row = rowsByOrigin.get(key);
      if (!row) {
        row = {
          key: `variant-${key}`,
          variant,
          variants: [variant],
          levelCounts: [0, 0, 0, 0, 0],
          totalQuantity: 0,
          accountUsernames: [],
          accountQuantities: [],
        };
        rowsByOrigin.set(key, row);
      }

      if (
        variant.id !== undefined &&
        !row.variants.some((item) => item.id === variant.id)
      ) {
        row.variants.push(variant);
      }
      mergeAccountUsernames(
        row,
        item.accountUsername ? [item.accountUsername] : [],
      );
      const quantity = Number(item.quantity) || 0;
      addAccountQuantity(
        row,
        item.tenantId ? `tenant-${item.tenantId}` : "current",
        item.accountUsername ? [item.accountUsername] : [],
        item.unitName || item.accountUsername || currentUsername,
        quantity,
      );
      const level = getLevelNumber(variant.classification);
      if (level !== null) row.levelCounts[level - 1] += quantity;
      row.totalQuantity += quantity;
    }
  }
  const variantRows = [...rowsByOrigin.values()];
  const verticalTotals = [0, 1, 2, 3, 4].map((levelIndex) =>
    variantRows.reduce((total, row) => total + row.levelCounts[levelIndex], 0),
  );
  const overallTotal = variantRows.reduce(
    (total, row) => total + row.totalQuantity,
    0,
  );
  const currentAccountDetails: StockDetail[] =
    product.isChildAccount === true
      ? []
      : (product.details || []).map((detail: StockDetail) => ({
          ...detail,
          unitName: product.tenantName || "Đơn vị hiện tại",
          accountUsername: getCurrentUsername(),
        }));
  const inStockDetails = [
    ...currentAccountDetails.filter(
      (detail) => detail.status === "IN_STOCK" || detail.status === "AVAILABLE",
    ),
    ...childAccountDetails.filter(
      (detail) => detail.status === "IN_STOCK" || detail.status === "AVAILABLE",
    ),
  ];
  const issuedDetails = [
    ...currentAccountDetails.filter((detail) => detail.owner),
    ...childAccountDetails.filter((detail) => detail.owner),
  ];
  return (
    <div className="max-w-7xl mx-auto space-y-6 pt-5">
      {/* HEADER */}
      <div
        className="
        bg-white
        border
        rounded-xl
        shadow-sm
        p-5
      "
      >
        <div className="flex items-center justify-between mb-5">
          {/* Bên trái */}
          <button
            onClick={() => navigate(-1)}
            className="
      flex items-center
      gap-2
      px-4
      py-2
      rounded-lg
      border
      border-slate-300
      bg-white
      text-slate-700
      font-semibold
      hover:bg-blue-50
      hover:text-blue-600
      hover:border-blue-300
      transition
    "
          >
            ← Quay lại
          </button>

          {/* Tiêu đề */}
          <h1 className="flex-1 text-center text-2xl font-bold text-slate-800">
            Chi tiết khí tài trang bị
          </h1>

          {/* Placeholder để tiêu đề luôn ở giữa */}
          <div className="w-[120px]" />
        </div>
        {/* SUMMARY */}

        <div
          className="
    grid
    grid-cols-1
    md:grid-cols-3
    gap-6
    items-start
  "
        >
          {/* ẢNH + TÊN */}
          <div
            className="
      md:col-span-4
      relative
      flex
      items-center
      gap-6
      bg-slate-50
      rounded-xl
      p-5
      border
    "
          >
            <div className="relative shrink-0">
              <img
                src={displayImage}
                alt={product.name}
                className="
    w-75
    h-50
    object-cover
    rounded-xl
    border
    shadow-sm
  "
              />

              <button
                type="button"
                onClick={() => setIsImageZoomed(true)}
                className="absolute bottom-2 right-2 rounded-md bg-slate-900/80 px-2 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-900"
                aria-label="Phóng to ảnh vũ khí"
                title="Phóng to ảnh vũ khí"
              >
                <ScanSearch size={16} aria-hidden="true" />
              </button>
            </div>
            <div>
              <h2
                className="
          text-2xl
          font-bold
          text-slate-900
          mb-2
        "
              >
                {product.name}
              </h2>

              <p className="text-slate-500">
                Danh mục: {product.category?.name || "-"}
              </p>
            </div>
            {countryCode(product.origin) && (
              <div
                className="absolute right-3 top-3 border border-white/80 shadow-xl"
                title={`Xuất xứ: ${product.origin}`}
              >
                <ReactCountryFlag
                  countryCode={countryCode(product.origin)}
                  svg
                  style={{ width: "42px", height: "32px", borderRadius: "3px" }}
                  title={product.origin}
                />
              </div>
            )}
          </div>

          {/* GHI CHÚ */}
          <div
            className="
      md:col-span-4
    "
          >
            <InfoBox label="Ghi chú" value={product.note} />
          </div>
        </div>
      </div>

      {isImageZoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Ảnh vũ khí phóng to"
          onClick={() => setIsImageZoomed(false)}
        >
          <button
            type="button"
            onClick={() => setIsImageZoomed(false)}
            className="absolute right-5 top-5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow hover:bg-slate-100"
            aria-label="Đóng ảnh phóng to"
          >
            Đóng
          </button>
          <img
            src={displayImage}
            alt={product.name}
            className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}

      <Dialog
        open={accountBreakdown !== null}
        onClose={() => setAccountBreakdown(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Chi tiết số lượng theo tài khoản</DialogTitle>
        <DialogContent dividers>
          {accountBreakdown && (
            <>
              <p className="mb-1 font-semibold text-slate-800">
                {accountBreakdown.productName}
              </p>
              <p className="mb-4 text-sm text-slate-500">
                Xuất xứ: {accountBreakdown.origin}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="border border-slate-200 px-3 py-2 text-left">
                        Tài khoản
                      </th>
                      <th className="border border-slate-200 px-3 py-2 text-right">
                        Số lượng
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountBreakdown.accounts.map((account) => (
                      <tr key={account.key}>
                        <td className="border border-slate-200 px-3 py-2">
                          {formatChildAccountLabel(
                            account,
                            childUnits,
                            getCurrentUser(),
                          )}
                        </td>
                        <td className="border border-slate-200 px-3 py-2 text-right font-semibold">
                          {account.quantity.toLocaleString("vi-VN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold text-slate-800">
                    <tr>
                      <td className="border border-slate-200 px-3 py-2">
                        Tổng cộng
                      </td>
                      <td className="border border-slate-200 px-3 py-2 text-right">
                        {accountBreakdown.accounts
                          .reduce(
                            (total, account) => total + account.quantity,
                            0,
                          )
                          .toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setAccountBreakdown(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* TAB */}

      <div className="flex border-b overflow-x-auto">
        {[
          "Thông tin",
          "Danh sách Biên chế",
          "Trong kho",
          "Lịch sử",
          "Tính năng chiến kỹ thuật",
        ].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`
    px-6
    py-4
    font-medium
    border-b-2
    transition

    ${
      activeTab === tab
        ? "text-blue-600 border-blue-600"
        : "text-slate-600 border-transparent hover:text-blue-600"
    }

  `}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* CHI TIẾT */}

      {/* CONTENT TAB */}

      <div
        className="
    bg-white
    border
    rounded-xl
    shadow-sm
    p-6
  "
      >
        {/* TAB THÔNG TIN */}

        {activeTab === "Thông tin" && (
          <div>
            <h2 className="text-xl font-bold mb-5">Thông tin chung</h2>

            <div className="overflow-hidden rounded-lg border border-slate-300">
              <table className="w-full table-fixed border-collapse text-sm">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th
                      rowSpan={2}
                      className="border border-slate-300 px-2 py-2 text-left"
                      style={{ width: "20%" }}
                    >
                      Tên
                    </th>
                      <th
                      rowSpan={2}
                      className="border border-slate-300 px-2 py-2 text-center"
                      style={{ width: "10%" }}
                    >
                      Loại <br/>(mã, ký hiệu)
                    </th>
                    {/* <th
                      rowSpan={2}
                      className="border border-slate-300 px-2 py-2 text-left"
                      style={{ width: "10%" }}
                    >
                      Phụ ghi
                    </th> */}
                    <th
                      rowSpan={2}
                      className="border border-slate-300 px-2 py-2 text-left"
                      style={{ width: "10%" }}
                    >
                      Đơn vị tính
                    </th>

                    <th
                      rowSpan={2}
                      className="border border-slate-300 px-2 py-2 text-left"
                      style={{ width: "12%" }}
                    >
                      Xuất xứ
                    </th>

                    <th
                      colSpan={5}
                      className="border border-slate-300 px-1 py-2 text-center"
                      style={{ width: "25%" }}
                    >
                      Phân cấp
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-slate-300 px-2 py-2 text-right"
                      style={{ width: "11%" }}
                    >
                      Số lượng tổng
                    </th>
                    <th
                      rowSpan={2}
                      className="border border-slate-300 px-1 py-2 text-center"
                      style={{ width: "22%" }}
                    >
                      Thao tác
                    </th>
                  </tr>
                  <tr>
                    {[1, 2, 3, 4, 5].map((level) => (
                      <th
                        key={level}
                        className="border border-slate-300 px-1 py-2 text-center"
                        style={{ width: "5%" }}
                      >
                        {level}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {variantRows.map(
                    ({
                      key,
                      variant,
                      variants,
                      levelCounts,
                      totalQuantity,
                      accountQuantities,
                    }) => (
                      <tr key={key} className="text-slate-800">
                        <td className="break-words border border-slate-300 px-2 py-2 font-medium">
                          {variant.name || product.name || "—"}
                        </td>
                        <td className="break-words border border-slate-300 px-2 py-2">
                          {variant.weaponType || "—"}
                        </td>
                        {/* <td className="break-words border border-slate-300 px-2 py-2">
                          {variant.note || "—"}
                        </td> */}
                        <td className="break-words border border-slate-300 px-2 py-2">
                          {variant.unit || product.unit || "—"}
                        </td>
                        <td className="break-words border border-slate-300 px-2 py-2">
                          {variant.origin || "—"}
                        </td>

                        {levelCounts.map((count, levelIndex) => (
                          <td
                            key={levelIndex + 1}
                            className="border border-slate-300 px-1 py-2 text-right"
                          >
                            {count || "—"}
                          </td>
                        ))}
                        <td className="border border-slate-300 px-1 py-2 text-right font-semibold">
                          {totalQuantity.toLocaleString("vi-VN")}
                        </td>
                        <td className="border border-slate-300 px-1 py-2 text-center">
                          <div className="flex flex-nowrap items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setAccountBreakdown({
                                  productName:
                                    variant.name || product.name || "Khí tài",
                                  origin: variant.origin || "—",
                                  accounts: accountQuantities,
                                })
                              }
                              className="whitespace-nowrap rounded-md border border-blue-200 px-1.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                            >
                              Chi tiết
                            </button>
                            {product.isChildAccount !== true &&
                              (() => {
                                const localVariants = variants.filter(
                                  (item) => item.isChildAccount !== true,
                                );
                                const variantToAct = localVariants[0];
                                return localVariants.length > 0 ? (
                                  <div className="flex flex-nowrap items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(
                                          isAmmunition
                                            ? "/inventory/ammunition"
                                            : "/inventory",
                                          {
                                            state: {
                                              openImportForProductId:
                                                variantToAct.id,
                                            },
                                          },
                                        )
                                      }
                                      className="whitespace-nowrap rounded-md border border-emerald-200 px-1.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                                    >
                                      Nhập kho
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate(
                                          isAmmunition
                                            ? "/exports/ammunition"
                                            : "/exports",
                                          {
                                            state: {
                                              openExportForProductId:
                                                variantToAct.id,
                                            },
                                          },
                                        )
                                      }
                                      className="whitespace-nowrap rounded-md border border-amber-200 px-1.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                                    >
                                      Xuất kho
                                    </button>
                                  </div>
                                ) : null;
                              })()}
                          </div>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
                <tfoot className="bg-slate-100 font-bold text-slate-800">
                  <tr>
                    <td
                      colSpan={4}
                      className="border border-slate-300 px-2 py-2"
                    >
                      Tổng cộng
                    </td>
                    {verticalTotals.map((total, index) => (
                      <td
                        key={index + 1}
                        className="border border-slate-300 px-1 py-2 text-right"
                      >
                        {total.toLocaleString("vi-VN")}
                      </td>
                    ))}
                    <td className="border border-slate-300 px-1 py-2 text-right">
                      {overallTotal.toLocaleString("vi-VN")}
                    </td>
                    <td className="border border-slate-300 px-1 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* TAB Biên chế */}

        {activeTab === "Danh sách Biên chế" && (
          <div>
            <h2 className="text-xl font-bold mb-5">Danh sách Biên chế</h2>

            {isAmmunition ? (
              <p className="rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
                Đạn dược được quản lý theo lô và số lượng, chưa có dữ liệu biên
                chế theo cá nhân.
              </p>
            ) : (
              <div
                className="
      overflow-x-auto
      border
      rounded-xl
      "
              >
                <table
                  className="
        w-full
        text-sm
        "
                >
                  <thead
                    className="
          bg-slate-100
          "
                  >
                    <tr>
                      <th className="p-3 text-left">STT</th>

                      <th className="p-3 text-left">Số hiệu</th>

                      <th className="p-3 text-left">Biên chế</th>

                      <th className="p-3 text-left">Chức vụ</th>
                      <th className="p-3 text-left">Phòng ban</th>

                      <th className="p-3 text-left">Đơn vị</th>

                      <th className="p-3 text-left">Tài khoản</th>

                      <th className="p-3 text-left">Trạng thái</th>

                      <th className="p-3 text-left">Ngày cấp</th>
                    </tr>
                  </thead>

                  <tbody>
                    {issuedDetails.map((d: StockDetail, index: number) => (
                      <tr
                        key={d.id}
                        className="
              border-t
              hover:bg-slate-50
              "
                      >
                        <td className="p-3">{index + 1}</td>
                        <td className="p-3 font-medium">{d.serialNumber}</td>

                        <td className="p-3">
                          {d.owner?.fullName || d.owner?.name || "-"}
                        </td>
                        <td className="p-3">{d.owner?.position || "-"}</td>
                        <td className="p-3">{d.owner?.department || "-"}</td>
                        <td className="p-3">
                          {d.unitName || "Đơn vị hiện tại"}
                        </td>
                        <td className="p-3">{d.accountUsername || "—"}</td>

                        <td className="p-3">
                          <span
                            className={`
                  px-3
                  py-1
                  rounded-full
                  text-xs

                  ${
                    d.status === "ISSUED"
                      ? "bg-red-100 text-red-700"
                      : "bg-green-100 text-green-700"
                  }

                  `}
                          >
                            {d.status === "ISSUED"
                              ? "Đã biên chế"
                              : "Trong kho"}
                          </span>
                        </td>

                        <td className="p-3">
                          {d.createdAt
                            ? new Date(d.createdAt).toLocaleDateString()
                            : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        {activeTab === "Trong kho" && (
          <div>
            <h2 className="mb-5 text-xl font-bold">
              {isAmmunition
                ? "Danh sách lô đạn trong kho"
                : "Danh sách súng còn trong kho"}
            </h2>
            <div className="h-[min(65vh,600px)] min-h-80 w-full">
              {isAmmunition ? (
                <DataGrid
                  rows={ammunitionStockRows}
                  columns={ammunitionStockColumns}
                  getRowId={(row) => row.id}
                  pageSizeOptions={[5, 10, 25, 50]}
                  initialState={{
                    pagination: {
                      paginationModel: { pageSize: 10, page: 0 },
                    },
                  }}
                  disableRowSelectionOnClick
                  localeText={{
                    noRowsLabel: "Không có lô đạn trong kho",
                  }}
                />
              ) : (
                <DataGrid
                  rows={inStockDetails}
                  columns={stockColumns}
                  getRowId={(row) => row.id}
                  pageSizeOptions={[5, 10, 25, 50]}
                  initialState={{
                    pagination: {
                      paginationModel: { pageSize: 10, page: 0 },
                    },
                  }}
                  disableRowSelectionOnClick
                  localeText={{
                    noRowsLabel: "Không có súng đang ở trong kho",
                  }}
                />
              )}
            </div>
          </div>
        )}
        {/* TAB LỊCH SỬ */}

        {activeTab === "Lịch sử" && (
          <div>
            <h2 className="text-xl font-bold mb-5">Lịch sử sử dụng</h2>

            <p className="whitespace-pre-line text-slate-700">
              {product.usageHistory || "Chưa có dữ liệu lịch sử"}
            </p>
          </div>
        )}

        {/* TAB TÀI LIỆU */}

        {activeTab === "Tính năng chiến kỹ thuật" && (
          <div>
            <h2 className="text-xl font-bold mb-5">Tính năng chiến kỹ thuật</h2>

            <p className="whitespace-pre-line text-slate-700">
              {product.documents || "Chưa có tài liệu"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
