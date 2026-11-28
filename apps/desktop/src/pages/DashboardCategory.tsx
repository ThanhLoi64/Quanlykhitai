import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Eye,
  Package,
  ShieldCheck,
  Building2,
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
} from "@mui/material";
import api from "../api/api";
import type {
  AmmunitionItem,
  ChildProduct,
  ChildSummary,
} from "./dashboard/types";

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
    const currentUnit: UnitSummary = {
      id: `current-${currentUser.tenantId ?? currentUser.id ?? "user"}`,
      name: "Tài khoản hiện tại",
      accounts: [
        currentUser.username || currentUser.fullName || "Đang đăng nhập",
      ],
      products: currentProducts,
      ammunition: currentAmmunition,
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

  const filteredProducts = ammunitionCategory
    ? []
    : (selectedUnit?.products.filter((product) =>
        matchesCategory(product, category),
      ) ?? []);

  const filteredAmmunition = ammunitionCategory
    ? (selectedUnit?.ammunition ?? [])
    : [];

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
        (sum, product) => sum + product.details.length,
        0,
      );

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
    <div className="mx-auto w-full max-w-[1600px] space-y-5 pb-6">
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
              <div className="relative overflow-hidden rounded-xl border border-blue-100 bg-blue-50 p-5">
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

                  <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white text-blue-600 shadow-sm">
                    <Boxes size={28} />
                  </div>
                </div>

                <Boxes
                  size={110}
                  className="absolute -bottom-8 -right-5 text-blue-200/40"
                />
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
                    ? `${filteredAmmunition.length} lô đạn`
                    : `${filteredProducts.length} loại khí tài`}
                </div>
              </div>

              {filteredAmmunition.length > 0 ? (
                <TableContainer component={Paper} elevation={0}>
                  <Table size="medium" aria-label="Thống kê đạn dược">
                    <TableHead>
                      <TableRow sx={{ bgcolor: "#f8fafc" }}>
                        <TableCell sx={{ fontWeight: 700, color: "#475569" }}>
                          Loại đạn
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569" }}>
                          Lô / năm sản xuất
                        </TableCell>

                        <TableCell
                          align="right"
                          sx={{ fontWeight: 700, color: "#475569" }}
                        >
                          Số lượng
                        </TableCell>
                      </TableRow>
                    </TableHead>

                    <TableBody>
                      {filteredAmmunition.map((item) => (
                        <TableRow key={item.id} hover>
                          <TableCell sx={{ fontWeight: 600, color: "#334155" }}>
                            {item.product?.name || "Loại đạn"}
                          </TableCell>

                          <TableCell sx={{ color: "#64748b" }}>
                            Lô {item.batch || "—"}
                            {item.productionYear
                              ? ` · Năm ${item.productionYear}`
                              : ""}
                          </TableCell>

                          <TableCell
                            align="right"
                            sx={{ fontWeight: 700, color: "#1e40af" }}
                          >
                            {item.quantity} {item.unit || "viên"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : filteredProducts.length > 0 ? (
                <TableContainer component={Paper} elevation={0}>
                  <Table
                    size="medium"
                    aria-label="Thống kê khí tài theo danh mục"
                  >
                    <TableHead>
                      <TableRow sx={{ bgcolor: "#f8fafc" }}>
                        <TableCell
                          sx={{ fontWeight: 700, color: "#475569", width: 70 }}
                        >
                          STT
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569" }}>
                          Loại khí tài
                        </TableCell>

                        <TableCell sx={{ fontWeight: 700, color: "#475569" }}>
                          Danh mục
                        </TableCell>

                        <TableCell
                          align="right"
                          sx={{ fontWeight: 700, color: "#475569" }}
                        >
                          Số lượng
                        </TableCell>

                        <TableCell
                          align="center"
                          sx={{ fontWeight: 700, color: "#475569", width: 160 }}
                        >
                          Thao tác
                        </TableCell>
                      </TableRow>
                    </TableHead>

                    <TableBody>
                      {paginatedProducts.map((product, index) => (
                        <TableRow key={product.id} hover>
                          <TableCell sx={{ color: "#64748b" }}>
                            {String(
                              productPage * productsPerPage + index + 1,
                            ).padStart(2, "0")}
                          </TableCell>

                          <TableCell>
                            <div className="flex min-w-0 items-center gap-3 py-1">
                              {product.image ? (
                                <img
                                  src={product.image}
                                  alt=""
                                  className="h-11 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                                />
                              ) : (
                                <span className="flex h-11 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                                  <Package size={21} />
                                </span>
                              )}

                              <span className="font-semibold text-slate-800">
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
                            {product.details.length}
                          </TableCell>

                          <TableCell align="center">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/products/${product.id}`, {
                                  state: { product },
                                })
                              }
                              className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
                            >
                              <Eye size={16} />
                              Xem chi tiết
                            </button>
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
