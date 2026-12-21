import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Search, SlidersHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Box, Chip } from "@mui/material";
import { DataGrid, type GridColDef } from "@mui/x-data-grid";
import api from "../api/api";
import type { ProductDetailSearchResult } from "../types/ProductDetailSearchResult";

type SearchFilters = {
  type: string;
  categoryId: string;
  product: string;
  serialNumber: string;
  batch: string;
  productionYear: string;
  manufacturer: string;
  warehouseId: string;
  status: string;
  owner: string;
  rank: string;
  position: string;
  department: string;
  militaryEquipment: string;
  level: string;
  importOrder: string;
  receivedDateFrom: string;
  receivedDateTo: string;
};

const initialFilters: SearchFilters = {
  type: "all",
  categoryId: "",
  product: "",
  serialNumber: "",
  batch: "",
  productionYear: "",
  manufacturer: "",
  warehouseId: "",
  status: "",
  owner: "",
  rank: "",
  position: "",
  department: "",
  militaryEquipment: "",
  level: "",
  importOrder: "",
  receivedDateFrom: "",
  receivedDateTo: "",
};

function statusLabel(status?: string) {
  if (status === "IN_STOCK") return "Trong kho";
  if (status === "ISSUED") return "Đã biên chế";
  if (status === "REPAIR") return "Đang sửa chữa";
  if (status === "AVAILABLE") return "Chưa nhập kho";
  return status || "Chưa xác định";
}

export default function AdvancedWeaponSearch() {
  const [filters, setFilters] = useState(initialFilters);
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>([]);
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);
  const [results, setResults] = useState<ProductDetailSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    Promise.all([api.get("/warehouses"), api.get("/categories")])
      .then(([warehouseResponse, categoryResponse]) => {
        setWarehouses(warehouseResponse.data);
        setCategories(categoryResponse.data);
      })
      .catch(() => toast.error("Không thể tải danh sách Tìm kiếm"));
  }, []);

  function updateFilter(field: keyof SearchFilters, value: string) {
    setFilters((current) => ({ ...current, [field]: value }));
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = Object.fromEntries(
      Object.entries(filters).filter(([key, value]) => value.trim() && !(key === "type" && value === "all")),
    );
    if (Object.keys(params).length === 0) {
      toast.info("Vui lòng nhập hoặc chọn ít nhất một tiêu chí Tìm kiếm");
      return;
    }

    setLoading(true);
    setHasSearched(true);
    try {
      const response = await api.get("/product-details/search", { params });
      setResults(response.data);
    } catch {
      toast.error("Không thể Tìm kiếm dữ liệu khí tài");
    } finally {
      setLoading(false);
    }
  }

  function clearFilters() {
    setFilters(initialFilters);
    setResults([]);
    setHasSearched(false);
  }

  const rows = results.map((item) => ({
    id: `${item.recordType}-${item.id}`,
    recordType: item.recordType === "ammunition" ? "Đạn dược" : "Vũ khí - khí tài",
    productName: item.product?.name || "-",
    manufacturer:
      item.recordType === "ammunition" ? item.manufacturer || "-" : "-",
    serialNumber: item.serialNumber || item.batch || "-",
    warehouseName: item.warehouse?.name || "-",
    quantity: item.quantity === undefined ? "-" : `${item.quantity} ${item.unit || ""}`.trim(),
    productionYear: item.productionYear || "-",
    status: item.recordType === "ammunition" ? `Năm ${item.productionYear}` : item.status,
    ownerName: item.recordType === "ammunition"
      ? "-"
      : item.owner?.fullName || item.ownerName || item.registrations?.[0]?.owner?.fullName || "Chưa biên chế",
    rank: item.owner?.rank || item.registrations?.[0]?.owner?.rank || "-",
    position: item.owner?.position || item.position || item.registrations?.[0]?.owner?.position || "-",
    department: item.owner?.department || item.registrations?.[0]?.owner?.department || "-",
    militaryEquipment: item.militaryEquipment || "-",
    receivedDate: item.receivedDate
      ? new Date(item.receivedDate).toLocaleDateString("vi-VN")
      : "-",
  }));

  const columns: GridColDef[] = [
    { field: "recordType", headerName: "Loại", width: 150 },
    { field: "productName", headerName: "Tên vũ khí / đạn", flex: 1.2, minWidth: 180 },
    { field: "manufacturer", headerName: "Xưởng sản xuất", flex: 1, minWidth: 150 },
    { field: "serialNumber", headerName: "Số hiệu / lô", flex: 1, minWidth: 130 },
    { field: "warehouseName", headerName: "Đầu mối", flex: 1, minWidth: 130 },
    { field: "quantity", headerName: "Số lượng", width: 120 },
    { field: "productionYear", headerName: "Năm sản xuất", width: 130 },
    {
      field: "status",
      headerName: "Trạng thái",
      width: 145,
      renderCell: (params) => (
        <Chip
          size="small"
          color={params.value === "IN_STOCK" ? "success" : params.value === "REPAIR" ? "warning" : "info"}
          label={statusLabel(params.value)}
        />
      ),
    },
    { field: "ownerName", headerName: "Quân nhân", flex: 1.2, minWidth: 170 },
    { field: "rank", headerName: "Cấp bậc", minWidth: 110 },
    { field: "position", headerName: "Chức vụ", minWidth: 130 },
    { field: "department", headerName: "Đơn vị", flex: 1, minWidth: 130 },
    { field: "militaryEquipment", headerName: "Trang bị", flex: 1, minWidth: 140 },
    { field: "receivedDate", headerName: "Ngày tiếp nhận", width: 140 },
  ];

  const inputClassName = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500";
  const labelClassName = "mb-1.5 block text-sm font-medium text-slate-700";

  return (
    <div className="space-y-6 p-6">
      <header>
        <Link
          to="/weapon-search"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-700 hover:text-blue-900"
        >
          <ArrowLeft size={16} />
          Quay lại Tìm kiếm nhanh
        </Link>
        <h1 className="mt-4 text-3xl font-bold text-slate-800">Tìm kiếm vũ khí - khí tài nâng cao</h1>
        <p className="mt-2 text-slate-500">
          Kết hợp nhiều tiêu chí để thu hẹp kết quả Tìm kiếm.
        </p>
      </header>

      <form onSubmit={search} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-5 flex items-center gap-2">
          <SlidersHorizontal className="text-blue-700" size={20} />
          <h2 className="font-bold text-slate-800">Thông tin Tìm kiếm</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label>
            <span className={labelClassName}>Loại cần Tìm kiếm</span>
            <select className={inputClassName} value={filters.categoryId} onChange={(event) => updateFilter("categoryId", event.target.value)}>
              <option value="">Tất cả danh mục</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelClassName}>Tên vũ khí / loại đạn</span>
            <input className={inputClassName} value={filters.product} onChange={(event) => updateFilter("product", event.target.value)} placeholder="Nhập tên vũ khí hoặc loại đạn" />
          </label>
          <label>
            <span className={labelClassName}>Số hiệu</span>
            <input className={inputClassName} value={filters.serialNumber} onChange={(event) => updateFilter("serialNumber", event.target.value)} placeholder="Nhập số hiệu" />
          </label>
          <label>
            <span className={labelClassName}>Lô đạn</span>
            <input className={inputClassName} value={filters.batch} onChange={(event) => updateFilter("batch", event.target.value)} placeholder="Nhập mã lô đạn" />
          </label>
          <label>
            <span className={labelClassName}>Năm sản xuất đạn</span>
            <input type="number" min="1900" className={inputClassName} value={filters.productionYear} onChange={(event) => updateFilter("productionYear", event.target.value)} placeholder="Nhập năm sản xuất" />
          </label>
          <label>
            <span className={labelClassName}>Xưởng sản xuất đạn</span>
            <input className={inputClassName} value={filters.manufacturer} onChange={(event) => updateFilter("manufacturer", event.target.value)} placeholder="Nhập tên xưởng sản xuất" />
          </label>
          <label>
            <span className={labelClassName}>Đầu mối</span>
            <select className={inputClassName} value={filters.warehouseId} onChange={(event) => updateFilter("warehouseId", event.target.value)}>
              <option value="">Tất cả đầu mối</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelClassName}>Trạng thái</span>
            <select className={inputClassName} value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
              <option value="">Tất cả trạng thái</option>
              <option value="IN_STOCK">Trong kho</option>
              <option value="ISSUED">Đã biên chế</option>
              <option value="REPAIR">Đang sửa chữa</option>
              <option value="AVAILABLE">Chưa nhập kho</option>
            </select>
          </label>
          <label>
            <span className={labelClassName}>Quân nhân</span>
            <input className={inputClassName} value={filters.owner} onChange={(event) => updateFilter("owner", event.target.value)} placeholder="Nhập họ tên quân nhân" />
          </label>
          <label>
            <span className={labelClassName}>Cấp bậc</span>
            <input className={inputClassName} value={filters.rank} onChange={(event) => updateFilter("rank", event.target.value)} placeholder="Nhập cấp bậc" />
          </label>
          <label>
            <span className={labelClassName}>Chức vụ</span>
            <input className={inputClassName} value={filters.position} onChange={(event) => updateFilter("position", event.target.value)} placeholder="Nhập chức vụ" />
          </label>
          <label>
            <span className={labelClassName}>Đơn vị</span>
            <input className={inputClassName} value={filters.department} onChange={(event) => updateFilter("department", event.target.value)} placeholder="Nhập đơn vị" />
          </label>
          <label>
            <span className={labelClassName}>Trang bị quân sự</span>
            <input className={inputClassName} value={filters.militaryEquipment} onChange={(event) => updateFilter("militaryEquipment", event.target.value)} placeholder="Nhập thông tin trang bị" />
          </label>
          <label>
            <span className={labelClassName}>Cấp quản lý</span>
            <input className={inputClassName} value={filters.level} onChange={(event) => updateFilter("level", event.target.value)} placeholder="Nhập cấp quản lý" />
          </label>
          <label>
            <span className={labelClassName}>Số lệnh nhập</span>
            <input className={inputClassName} value={filters.importOrder} onChange={(event) => updateFilter("importOrder", event.target.value)} placeholder="Nhập số lệnh nhập" />
          </label>
          <label>
            <span className={labelClassName}>Tiếp nhận từ ngày</span>
            <input type="date" className={inputClassName} value={filters.receivedDateFrom} onChange={(event) => updateFilter("receivedDateFrom", event.target.value)} />
          </label>
          <label>
            <span className={labelClassName}>Tiếp nhận đến ngày</span>
            <input type="date" className={inputClassName} value={filters.receivedDateTo} onChange={(event) => updateFilter("receivedDateTo", event.target.value)} />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={clearFilters} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Xóa điều kiện
          </button>
          <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">
            <Search size={17} />
            {loading ? "Đang Tìm kiếm..." : "Tìm kiếm"}
          </button>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-bold text-slate-800">Kết quả Tìm kiếm</h2>
          <span className="text-sm text-slate-500">{loading ? "Đang tìm..." : `${results.length} kết quả`}</span>
        </div>
        <Box sx={{ height: 480, width: "100%" }}>
          <DataGrid
            rows={rows}
            columns={columns}
            loading={loading}
            pageSizeOptions={[10, 20, 50]}
            initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
            localeText={{ noRowsLabel: hasSearched ? "Không tìm thấy vũ khí hoặc đạn dược phù hợp." : "Chọn ít nhất một tiêu chí để bắt đầu Tìm kiếm." }}
            disableRowSelectionOnClick
          />
        </Box>
      </div>
    </div>
  );
}
