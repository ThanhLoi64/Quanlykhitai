import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Eye,
  Package,
  ShieldCheck,
  Boxes,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Button,
} from "@mui/material";
import api from "../api/api";
import type {
  AmmunitionItem,
  ChildProduct,
  ChildSummary,
} from "./dashboard/types";
import { getDashboardStatImage } from "./dashboard/stat-images";

type CurrentUser = {
  id?: number;
  username?: string;
  fullName?: string;
  tenantId?: number;
};

type ProductPayload = {
  id: number;
} & ChildProduct;

type UnitSummary = {
  id: string;
  name: string;
  accounts: string[];
  products: ChildProduct[];
  ammunition: AmmunitionItem[];
};

type GroupedAmmunition = {
  id: number;
  item: AmmunitionItem;
  quantity: number;
  unit: string;
  batches: string[];
  productionYears: number[];
};

function getCurrentUser(): CurrentUser {
  try {
    return JSON.parse(localStorage.getItem("user") || "null") as CurrentUser;
  } catch {
    return {};
  }
}

function matchesCategory(product: ChildProduct, selectedCategory: string) {
  const category = product.category?.name?.trim().toLocaleLowerCase("vi") || "";
  const name = product.name.trim().toLocaleLowerCase("vi");
  const selected = selectedCategory.trim().toLocaleLowerCase("vi");

  if (selected === "tổng khí tài") return true;
  if (selected.includes("đạn")) {
    return /đạn|dan duoc|ammunition/.test(`${category} ${name}`);
  }

  return category === selected || category.includes(selected);
}

function isAmmunitionCategory(category: string) {
  return /đạn|ammunition/i.test(category);
}

function getProductQuantity(product: ChildProduct) {
  return typeof product.quantity === "number" &&
    Number.isFinite(product.quantity) &&
    product.quantity >= 0
    ? product.quantity
    : Array.isArray(product.details)
      ? product.details.length
      : 0;
}

function aggregateProductsByType(products: ChildProduct[]) {
  const productsByType = new Map<string, ChildProduct>();

  for (const product of products) {
    const categoryName = product.category?.name?.trim() || "";
    const key = JSON.stringify([
      categoryName.toLocaleLowerCase("vi"),
      product.name.trim().toLocaleLowerCase("vi"),
    ]);
    const existing = productsByType.get(key);
    const details = Array.isArray(product.details) ? product.details : [];

    if (existing) {
      existing.quantity =
        getProductQuantity(existing) + getProductQuantity(product);
      existing.details.push(...details);
      existing.image ||= product.image;
    } else {
      productsByType.set(key, {
        ...product,
        quantity: getProductQuantity(product),
        details: [...details],
      });
    }
  }

  return Array.from(productsByType.values());
}

function aggregateAmmunitionByType(items: AmmunitionItem[]) {
  const groupedItems = new Map<string, GroupedAmmunition>();

  for (const item of items) {
    const name = item.product?.name?.trim() || "";
    const category = item.product?.category?.name?.trim() || "";
    const unit = item.unit?.trim() || "viên";
    const key = name
      ? JSON.stringify([
          category.toLocaleLowerCase("vi"),
          name.toLocaleLowerCase("vi"),
          unit.toLocaleLowerCase("vi"),
        ])
      : `product-${item.productId ?? item.id}`;
    const existing = groupedItems.get(key);

    if (existing) {
      existing.quantity += Number(item.quantity) || 0;
      if (item.batch && !existing.batches.includes(item.batch)) {
        existing.batches.push(item.batch);
      }
      if (
        typeof item.productionYear === "number" &&
        !existing.productionYears.includes(item.productionYear)
      ) {
        existing.productionYears.push(item.productionYear);
      }
      continue;
    }

    groupedItems.set(key, {
      id: item.id,
      item,
      quantity: Number(item.quantity) || 0,
      unit,
      batches: item.batch ? [item.batch] : [],
      productionYears:
        typeof item.productionYear === "number" ? [item.productionYear] : [],
    });
  }

  return Array.from(groupedItems.values());
}

export default function DashboardCategory() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const category = searchParams.get("category")?.trim() || "";

  const [currentUser] = useState(getCurrentUser);
  const [children, setChildren] = useState<ChildSummary[]>([]);
  const [currentProducts, setCurrentProducts] = useState<ChildProduct[]>([]);
  const [currentAmmunition, setCurrentAmmunition] = useState<AmmunitionItem[]>(
    [],
  );
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [productPage, setProductPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      api.get<ChildSummary[]>("/auth/child-weapon-summary"),
      api.get<ProductPayload[]>("/products"),
      api.get<AmmunitionItem[]>("/ammunition"),
    ])
      .then(([childrenResponse, productsResponse, ammunitionResponse]) => {
        if (!active) return;

        setChildren(childrenResponse.data);

        setCurrentProducts(
          productsResponse.data.map((product) => ({
            ...product,
            name: product.name,
            details: Array.isArray(product.details) ? product.details : [],
            category: product.category,
            image: product.image,
          })),
        );

        setCurrentAmmunition(ammunitionResponse.data);
      })
      .catch(() => {
        if (active) {
          setLoadError(true);
          toast.error("Không thể tải dữ liệu thống kê theo đơn vị");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const units = useMemo<UnitSummary[]>(() => {
    const aggregateProducts = aggregateProductsByType(
      currentProducts.concat(
        children.flatMap((child) => child.products),
      ),
    );
    const childAmmunition = children.flatMap(
      (child) => child.ammunition || [],
    );
    const currentUnit: UnitSummary = {
      id: `current-${currentUser.tenantId ?? currentUser.id ?? "user"}`,
      name: "Tài khoản hiện tại",
      accounts: [
        currentUser.username || currentUser.fullName || "Đang đăng nhập",
      ],
      products: aggregateProducts,
      ammunition: [...currentAmmunition, ...childAmmunition],
    };

    const childUnits = children.map((child) => ({
      id: String(child.tenantId),
      name: child.tenantName || `Đơn vị ${child.tenantId}`,
      accounts: child.accounts.map((account) => account.username),
      products: child.products,
      ammunition: child.ammunition || [],
    }));

    return [currentUnit, ...childUnits];
  }, [children, currentAmmunition, currentProducts, currentUser]);

  const selectedUnit =
    units.find((unit) => unit.id === selectedUnitId) ?? units[0];

  const activeUnitId = selectedUnit?.id ?? "";
  const ammunitionCategory = isAmmunitionCategory(category);

  function openAmmunitionProduct(item: AmmunitionItem) {
    const productId = item.productId ?? item.product?.id;
    if (!productId) {
      toast.error("Không xác định được loại đạn để mở chi tiết");
      return;
    }

    const currentProduct = currentProducts.find(
      (product) => product.id === productId,
    );
    const childProduct = children
      .flatMap((child) => child.products)
      .find((product) => product.id === productId);
    const product =
      currentProduct ||
      childProduct || {
        id: productId,
        name: item.product?.name || "Loại đạn",
        category: item.product?.category,
        details: [],
      };

    navigate(`/products/${productId}`, {
      state: {
        product,
        readOnly: !currentProduct,
      },
    });
  }

  const filteredProducts = ammunitionCategory
    ? []
    : (selectedUnit?.products.filter((product) =>
        matchesCategory(product, category),
      ) ?? []);

  const filteredAmmunition = ammunitionCategory
    ? (selectedUnit?.ammunition ?? [])
    : [];
  const groupedAmmunition = aggregateAmmunitionByType(filteredAmmunition);

  const productsPerPage = 5;

  const paginatedProducts = filteredProducts.slice(
    productPage * productsPerPage,
    (productPage + 1) * productsPerPage,
  );

  const total = ammunitionCategory
    ? filteredAmmunition.reduce(
        (sum, item) => sum + (Number(item.quantity) || 0),
        0,
      )
    : filteredProducts.reduce(
        (sum, product) => sum + getProductQuantity(product),
        0,
      );
  const statImage = getDashboardStatImage(category);

  useEffect(() => {
    setProductPage(0);
  }, [activeUnitId, category]);

  if (!category) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="font-semibold text-slate-700">
          Chưa chọn danh mục thống kê.
        </p>
        <Link
          to="/dashboard"
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-blue-700"
        >
          <ArrowLeft size={16} />
          Quay lại tổng quan
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-1 pb-6">
      {/* HEADER */}
      <div className="space-y-3 mt-2">
        {/* <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
        >
          <ArrowLeft size={16} />
          Quay lại tổng quan
        </Link> */}

        <div>
          <h1 className="inline-flex mt-1 text-2xl font-bold tracking-tight text-slate-800">
            Thống kê theo danh mục: {category}
          </h1>
        </div>
      </div>

      {/* MAIN CONTENT */}
      <div className="space-y-5">
        {/* UNIT SUMMARY */}
        {!loading && !loadError && selectedUnit && (
          <>
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* CHỌN ĐƠN VỊ */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <ShieldCheck size={23} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Đơn vị quản lý
                    </label>

                    <select
                      value={activeUnitId}
                      onChange={(e) => setSelectedUnitId(e.target.value)}
                      className="w-full cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    >
                      {units.map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {unit.accounts.length > 0
                            ? unit.accounts.join(", ")
                            : unit.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* TỔNG SỐ LƯỢNG */}
              <div className="relative isolate overflow-hidden rounded-xl border border-blue-100 bg-blue-50 p-5">
                <img
                  src={statImage}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 -z-20 h-full w-full object-cover opacity-80"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 bg-gradient-to-r from-blue-50/95 via-blue-50/85 to-blue-50/60"
                />
                <div className="relative z-10 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                      Tổng số lượng
                    </p>

                    <p className="mt-2 text-3xl font-bold text-blue-800">
                      {total.toLocaleString("vi-VN")}
                    </p>

                    <p className="mt-1 text-xs text-blue-600">
                      {ammunitionCategory
                        ? "Tổng số lượng đạn dược"
                        : "Tổng số lượng"} {category} hiện có 
                    </p>
                  </div>

                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/90 text-blue-600 shadow-sm backdrop-blur-sm">
                    <Boxes size={28} />
                  </div>
                </div>
              </div>
            </section>

            {/* DATA TABLE */}
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="font-bold text-slate-800">
                    Danh sách  {category}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Chi tiết dữ liệu thuộc danh mục {category}
                  </p>
                </div>

                <div className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                  {ammunitionCategory
                    ? `${groupedAmmunition.length} loại đạn`
                    : `${filteredProducts.length} loại khí tài`}
                </div>
              </div>

              {groupedAmmunition.length > 0 ? (
                <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 0 }}>
                  <Table size="small" aria-label="Thống kê đạn dược" sx={{ tableLayout: "fixed" }}>
                    <TableHead>
                      <TableRow sx={{ bgcolor: "#f8fafc", "& th": { borderBottomColor: "#e2e8f0", py: 1.5 } }}>
                        <TableCell sx={{ fontWeight: 700, color: "#475569", width: 64 }}>
                          STT
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569", width: "32%" }}>
                          Loại đạn
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569", width: "16%" }}>
                          Lô
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569", width: "16%" }}>
                          Năm sản xuất
                        </TableCell>

                        <TableCell
                          align="right"
                          sx={{ fontWeight: 700, color: "#475569", width: "18%" }}
                        >
                          Số lượng
                        </TableCell>

                        <TableCell
                          align="center"
                          sx={{ fontWeight: 700, color: "#475569", width: "18%" }}
                        >
                          Thao tác
                        </TableCell>
                      </TableRow>
                    </TableHead>

                    <TableBody>
                      {groupedAmmunition.map((group, index) => (
                        <TableRow key={group.id} hover>
                          <TableCell sx={{ color: "#64748b" }}>
                            {index + 1}
                          </TableCell>

                          <TableCell sx={{ fontWeight: 600, color: "#334155" }}>
                            {group.item.product?.name || "Loại đạn"}
                          </TableCell>

                          <TableCell sx={{ color: "#64748b" }}>
                            {group.batches.join(", ") || "—"}
                          </TableCell>

                          <TableCell sx={{ color: "#64748b" }}>
                            {group.productionYears.join(", ") || "—"}
                          </TableCell>

                          <TableCell
                            align="right"
                            sx={{ fontWeight: 700, color: "#1e40af" }}
                          >
                            {group.quantity.toLocaleString("vi-VN")} {group.unit}
                          </TableCell>

                          <TableCell align="center">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<Eye size={15} />}
                              onClick={() => openAmmunitionProduct(group.item)}
                              sx={{
                                minWidth: 112,
                                textTransform: "none",
                                fontWeight: 700,
                              }}
                            >
                              Xem chi tiết
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : filteredProducts.length > 0 ? (
                <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 0 }}>
                  <Table
                    size="small"
                    aria-label="Thống kê khí tài theo danh mục"
                    sx={{ tableLayout: "fixed" }}
                  >
                    <TableHead>
                      <TableRow sx={{ bgcolor: "#f8fafc", "& th": { borderBottomColor: "#e2e8f0", py: 1.5 } }}>
                        <TableCell
                          sx={{ fontWeight: 700, color: "#475569", width: 64 }}
                        >
                          STT
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569", width: "38%" }}>
                          Loại khí tài
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569", width: "20%" }}>
                          Danh mục
                        </TableCell>

                        <TableCell
                          align="right"
                          sx={{ fontWeight: 700, color: "#475569", width: "12%" }}
                        >
                          Số lượng
                        </TableCell>

                        <TableCell
                          align="center"
                          sx={{ fontWeight: 700, color: "#475569", width: 130 }}
                        >
                          Thao tác
                        </TableCell>
                      </TableRow>
                    </TableHead>

                    <TableBody>
                      {paginatedProducts.map((product, index) => (
                        <TableRow key={product.id} hover sx={{ "& td": { py: 1.25 } }}>
                          <TableCell sx={{ color: "#64748b", width: 64 }}>
                            {String(
                              productPage * productsPerPage + index + 1,
                            ).padStart(2, "0")}
                          </TableCell>

                          <TableCell>
                            <div className="flex min-w-0 items-center gap-2.5 py-0.5">
                              {product.image ? (
                                <img
                                  src={product.image}
                                  alt=""
                                  className="h-9 w-10 shrink-0 rounded-md border border-slate-200 object-cover"
                                />
                              ) : (
                                <span className="flex h-9 w-10 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400">
                                  <Package size={18} />
                                </span>
                              )}

                              <span className="truncate text-sm font-semibold text-slate-800" title={product.name}>
                                {product.name}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell sx={{ color: "#64748b" }}>
                            {product.category?.name || category}
                          </TableCell>

                          <TableCell
                            align="right"
                            sx={{ fontWeight: 700, color: "#1e40af" }}
                          >
                            {getProductQuantity(product)}
                          </TableCell>

                          <TableCell align="center">
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<Eye size={15} />}
                              onClick={() =>
                                navigate(`/products/${product.id}`, {
                                  state: { product },
                                })
                              }
                              sx={{ minWidth: 112, textTransform: "none", fontWeight: 700 }}
                            >
                              Xem chi tiết
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  <TablePagination
                    component="div"
                    count={filteredProducts.length}
                    page={productPage}
                    onPageChange={(_, page) => setProductPage(page)}
                    rowsPerPage={productsPerPage}
                    rowsPerPageOptions={[productsPerPage]}
                    labelDisplayedRows={({ from, to, count }) =>
                      `${from}–${to} / ${count}`
                    }
                    sx={{
                      borderTop: "1px solid #f1f5f9",
                      ".MuiTablePagination-selectLabel, .MuiTablePagination-displayedRows":
                        {
                          fontSize: "0.8rem",
                          color: "#64748b",
                        },
                    }}
                  />
                </TableContainer>
              ) : (
                <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                    <Package size={30} />
                  </div>

                  <h3 className="mt-4 font-semibold text-slate-700">
                    Chưa có dữ liệu khí tài
                  </h3>

                  <p className="mt-1 max-w-md text-sm text-slate-500">
                    Đơn vị này chưa có khí tài thuộc danh mục {category}.
                  </p>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
