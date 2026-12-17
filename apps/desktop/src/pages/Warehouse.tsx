import { useEffect, useState } from "react";
import api from "../api/api";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { DataGrid, type GridColDef } from "@mui/x-data-grid";
import {
  Box,
  Button,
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
import { Delete, Edit } from "@mui/icons-material";

type InventoryDetail = {
  productId: number;
  product?: { name?: string | null } | null;
  warehouseId?: number | null;
  warehouse?: { id?: number | null } | null;
  status: string;
};

export default function Warehouse() {
  const navigate = useNavigate();
  const [warehouses, setWarehouses] = useState<any[]>([]);

  const [open, setOpen] = useState(false);
  const [detailWarehouse, setDetailWarehouse] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [inventoryByProduct, setInventoryByProduct] = useState<
    { productId: number; productName: string; quantity: number }[]
  >([]);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState(false);

  const [editId, setEditId] = useState<number | null>(null);

  const [name, setName] = useState("");

  const [description, setDescription] = useState("");
  const [tab] = useState<"list" | "tree">("list");
  const treeData = [
    {
      id: 1,
      name: "eBB2",
      children: [
        {
          id: 2,
          name: "dBB6",
          children: [
            {
              id: 3,
              name: "cBB9",
              children: [],
            },
            {
              id: 4,
              name: "cBB10",
              children: [],
            },
            {
              id: 5,
              name: "cBB11",
              children: [],
            },
            {
              id: 6,
              name: "cHL12",
              children: [],
            },
            {
              id: 7,
              name: "bTT",
              children: [],
            },
            {
              id: 8,
              name: "bSPG-9",
              children: [],
            },
            {
              id: 9,
              name: "b12,7mm",
              children: [],
            },
          ],
        },
      ],
    },
  ];

  async function load() {
    const res = await api.get("/warehouses");
    setWarehouses(res.data);
  }

  useEffect(() => {
    load();
  }, []);

  function openCreate() {
    setEditId(null);
    setName("");
    setDescription("");
    setOpen(true);
  }

  function openEdit(w: any) {
    setEditId(w.id);
    setName(w.name);
    setDescription(w.description || "");
    setOpen(true);
  }

  async function save() {
    try {
      if (editId) {
        await api.patch(`/warehouses/${editId}`, {
          name,
          description,
        });

        toast.success("Cập nhật thành công");
      } else {
        await api.post("/warehouses", {
          name,
          description,
        });

        toast.success("Thêm đầu mối thành công");
      }

      setOpen(false);
      load();
    } catch {
      toast.error("Có lỗi xảy ra");
    }
  }

  async function remove(id: number) {
    if (!confirm("Xóa đầu mối?")) return;

    await api.delete(`/warehouses/${id}`);

    toast.success("Đã xóa");

    load();
  }

  async function openDetails(warehouse: { id: number; name: string }) {
    setDetailWarehouse(warehouse);
    setInventoryByProduct([]);
    setDetailsError(false);
    setDetailsLoading(true);

    try {
      const { data } = await api.get<InventoryDetail[]>("/inventory");
      const quantities = new Map<
        number,
        { productId: number; productName: string; quantity: number }
      >();

      data.forEach((item) => {
        const itemWarehouseId = item.warehouseId ?? item.warehouse?.id;
        if (itemWarehouseId !== warehouse.id || item.status !== "IN_STOCK") {
          return;
        }

        const existing = quantities.get(item.productId);
        if (existing) {
          existing.quantity += 1;
        } else {
          quantities.set(item.productId, {
            productId: item.productId,
            productName: item.product?.name || `Khí tài #${item.productId}`,
            quantity: 1,
          });
        }
      });

      setInventoryByProduct(
        [...quantities.values()].sort((a, b) =>
          a.productName.localeCompare(b.productName, "vi"),
        ),
      );
    } catch {
      setDetailsError(true);
      toast.error("Không tải được chi tiết số lượng khí tài");
    } finally {
      setDetailsLoading(false);
    }
  }

  function TreeNode({ node }: any) {
    return (
      <div className="ml-6 mt-2">
        <div className="font-medium">📁 {node.name}</div>

        {node.children?.map((child: any) => (
          <TreeNode key={child.id} node={child} />
        ))}
      </div>
    );
  }

  const rows = warehouses.map((warehouse, index) => ({
    id: warehouse.id,
    stt: index + 1,
    name: warehouse.name,
    description: warehouse.description || "-",
    quantity: warehouse.quantity ?? 0,
    raw: warehouse,
  }));

  const columns: GridColDef[] = [
    { field: "stt", headerName: "STT", width: 80 },
    { field: "name", headerName: "Tên đầu mối", flex: 1, minWidth: 180 },
    { field: "description", headerName: "Mô tả", flex: 1, minWidth: 220 },
    {
      field: "quantity",
      headerName: "Số lượng khí tài/vũ khí hiện tại",
      width: 220,
      type: "number",
    },
    {
      field: "action",
      headerName: "Thao tác",
      width: 300,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            onClick={() => openDetails(params.row.raw)}
            size="small"
            variant="outlined"
          >
            Chi tiết
          </Button>
          <Button
            onClick={() => openEdit(params.row.raw)}
            size="small"
            variant="contained"
            startIcon={<Edit />}
          >
            Sửa
          </Button>
          <Button
            onClick={() => remove(params.row.id)}
            size="small"
            color="error"
            variant="outlined"
            startIcon={<Delete />}
          >
            Xóa
          </Button>
        </Box>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* <div className="flex border-b mb-6">
        <button
          onClick={() => setTab("list")}
          className={`px-5 py-2 ${
            tab === "list" ? "border-b-2 border-blue-600 text-blue-600" : ""
          }`}
        >
          Danh sách
        </button>

        <button
          onClick={() => setTab("tree")}
          className={`px-5 py-2 ${
            tab === "tree" ? "border-b-2 border-blue-600 text-blue-600" : ""
          }`}
        >
          Phân cấp
        </button>
      </div> */}

      <div className="flex justify-between">
        <h1 className="text-2xl font-bold">Quản lý đầu mối</h1>

        <button
          onClick={openCreate}
          className="bg-blue-600 text-white px-5 py-2 rounded-lg"
        >
          + Thêm đầu mối
        </button>
      </div>

      <div className="bg-white rounded-xl shadow overflow-hidden">
        {tab === "list" ? (
          <Box sx={{ height: 550, bgcolor: "background.paper" }}>
            <DataGrid
              rows={rows}
              columns={columns}
              pageSizeOptions={[10, 20, 50]}
              initialState={{
                pagination: { paginationModel: { pageSize: 10 } },
              }}
              disableRowSelectionOnClick
            />
          </Box>
        ) : (
          <div className="bg-white rounded-xl shadow p-6">
            {treeData.map((item) => (
              <TreeNode key={item.id} node={item} />
            ))}
          </div>
        )}
      </div>

      <Dialog
        open={detailWarehouse !== null}
        onClose={() => setDetailWarehouse(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          Số lượng khí tài/vũ khí hiện tại · {detailWarehouse?.name}
        </DialogTitle>
        <DialogContent dividers>
          {detailsLoading ? (
            <p className="py-6 text-center text-slate-500">Đang tải dữ liệu...</p>
          ) : detailsError ? (
            <p className="py-6 text-center text-rose-600">
              Không tải được chi tiết số lượng khí tài.
            </p>
          ) : inventoryByProduct.length === 0 ? (
            <p className="py-6 text-center text-slate-500">
              Đầu mối này hiện không có khí tài trong kho.
            </p>
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Số lượng khí tài theo loại">
                <TableHead>
                  <TableRow>
                    <TableCell>Loại khí tài/vũ khí</TableCell>
                    <TableCell align="right">Số lượng hiện tại</TableCell>
                    <TableCell align="right">Thao tác</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {inventoryByProduct.map((item) => (
                    <TableRow key={item.productId}>
                      <TableCell>{item.productName}</TableCell>
                      <TableCell align="right">{item.quantity}</TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => {
                            setDetailWarehouse(null);
                            navigate(`/products/${item.productId}`);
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
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailWarehouse(null)}>Đóng</Button>
        </DialogActions>
      </Dialog>

      {open && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-xl w-125 p-6">
            <h2 className="text-xl font-bold mb-5">
              {editId ? "Cập nhật đầu mối" : "Thêm đầu mối"}
            </h2>

            <div className="space-y-4">
              <div>
                <label>Tên đầu mối</label>

                <input
                  className="w-full border rounded p-2 mt-1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div>
                <label>Mô tả</label>

                <textarea
                  className="w-full border rounded p-2 mt-1"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setOpen(false)}
                className="border px-5 py-2 rounded"
              >
                Hủy
              </button>

              <button
                onClick={save}
                className="bg-blue-600 text-white px-6 py-2 rounded"
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
