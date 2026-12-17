import { useEffect, useMemo, useRef, useState } from "react";
import api from "../api/api";
import { toast } from "sonner";
import {
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Chip,
  TablePagination,
  Typography,
  Stack,
  TextField,
  Avatar,
} from "@mui/material";
import type { GridPaginationModel } from "@mui/x-data-grid";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import qbz95 from "../assets/img-weapons-qbz95.webp";

type Owner = {
  id: number;
  fullName: string;
  rank?: string | null;
  position?: string | null;
  department?: string | null;
};

type CollectiveRegistrationRecord = {
  id: number;
  department: string;
  assignedSection: string;
  registeredAt: string;
  detailId: number;
  owner: Owner | null;
  detail: {
    id: number;
    productId: number;
    serialNumber?: string | null;
    status: string;
    accessory?: string | null;
    equipment?: string | null;
    militaryEquipment?: string | null;
    product: { name: string; image?: string | null };
  };
};

type ChildAccount = {
  id: number;
  username: string;
  fullName: string;
  tenantId: number;
  tenantName?: string;
};

type AccountOption = {
  tenantId: number;
  label: string;
};

type ProductOption = {
  id: number;
  name: string;
  image?: string | null;
};

type InventoryOption = {
  id: number;
  productId: number;
  serialNumber?: string | null;
  status: string;
};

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

function MemberNode({
  registration,
  arrow,
  onEdit,
  onDelete,
  onDetail,
  showActions,
}: {
  registration: CollectiveRegistrationRecord;
  arrow: "left" | "right";
  onEdit: () => void;
  onDelete: () => void;
  onDetail: () => void;
  showActions: boolean;
}) {
  const owner = registration.owner;

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        flexDirection: arrow === "left" ? "row-reverse" : "row",
      }}
    >
      {arrow === "left" ? (
        <ArrowLeft size={28} style={{ flexShrink: 0, color: "#1976d2" }} />
      ) : (
        <ArrowRight size={28} style={{ flexShrink: 0, color: "#1976d2" }} />
      )}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "grey.50",
          px: 1.5,
          py: 1.25,
          boxShadow: "0 2px 8px rgba(15, 23, 42, 0.06)",
        }}
      >
        <Typography sx={{ fontWeight: 800 }} noWrap>
          {owner?.fullName || "-"}
        </Typography>
        <Typography variant="body2" color="text.secondary" noWrap>
          {[owner?.rank, owner?.position].filter(Boolean).join(" - ") || "Quân nhân"}
        </Typography>
        <Typography variant="body2" sx={{ color: "primary.main", mt: 0.25, fontWeight: 600 }} noWrap>
          Bộ phận: {registration.assignedSection}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {new Date(registration.registeredAt).toLocaleDateString("vi-VN")}
        </Typography>
        <Stack direction="row" spacing={0.5} sx={{ mt: 0.75 }}>
          <Button size="small" variant="contained" onClick={onDetail}>
            Chi tiết
          </Button>
          {showActions && (
            <>
              <Button size="small" color="secondary" variant="outlined" onClick={onEdit}>
                Sửa
              </Button>
              <Button size="small" color="error" variant="outlined" onClick={onDelete}>
                Thu hồi
              </Button>
            </>
          )}
        </Stack>
      </Box>
    </Box>
  );
}

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "null") as {
      id?: number;
      username?: string;
      fullName?: string;
      tenantId?: number;
    } | null;
  } catch {
    return null;
  }
}

export default function CollectiveRegistration() {
  const [currentUser] = useState(getCurrentUser);
  const [childAccounts, setChildAccounts] = useState<ChildAccount[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState(
    () => String(currentUser?.tenantId || ""),
  );
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [inventories, setInventories] = useState<InventoryOption[]>([]);
  const [registrations, setRegistrations] = useState<
    CollectiveRegistrationRecord[]
  >([]);
  const [totalRows, setTotalRows] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [paginationModel, setPaginationModel] = useState<GridPaginationModel>({
    page: 0,
    pageSize: 1,
  });
  const formOptionsLoaded = useRef(false);
  const formOptionsRequest = useRef<Promise<void> | null>(null);

  const [department, setDepartment] = useState("");
  const [selectedOwners, setSelectedOwners] = useState<Owner[]>([]);
  const [assignedSections, setAssignedSections] = useState<
    Record<number, string>
  >({});
  const [productId, setProductId] = useState("");
  const [detailId, setDetailId] = useState("");
  const [accessory, setAccessory] = useState<string[]>([]);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [militaryEquipment, setMilitaryEquipment] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isAddMembersMode, setIsAddMembersMode] = useState(false);
  const [existingMemberIds, setExistingMemberIds] = useState<number[]>([]);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedRegistration, setSelectedRegistration] =
    useState<CollectiveRegistrationRecord | null>(null);
  const [imageZoomOpen, setImageZoomOpen] = useState(false);
  const [zoomImage, setZoomImage] = useState("");
  const [zoomTitle, setZoomTitle] = useState("");
  const [editingRegistration, setEditingRegistration] =
    useState<CollectiveRegistrationRecord | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get<ChildAccount[]>("/auth/child-accounts")
      .then(({ data }) => {
        if (active) setChildAccounts(data);
      })
      .catch(() => {
        if (active) toast.error("Không tải được danh sách tài khoản trong nhánh");
      })
      .finally(() => {
        if (active) setAccountsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const accountOptions = useMemo<AccountOption[]>(() => {
    const options: AccountOption[] = currentUser?.tenantId
      ? [
          {
            tenantId: currentUser.tenantId,
            label: `Tài khoản hiện tại · ${currentUser.username || currentUser.fullName || currentUser.tenantId}`,
          },
        ]
      : [];
    const accountsByTenant = new Map<number, ChildAccount[]>();

    for (const account of childAccounts) {
      const accounts = accountsByTenant.get(account.tenantId) || [];
      accounts.push(account);
      accountsByTenant.set(account.tenantId, accounts);
    }

    for (const [tenantId, accounts] of accountsByTenant) {
      options.push({
        tenantId,
        label:
          accounts.map((account) => account.username).join(", ") ||
          accounts[0]?.tenantName ||
          `Đơn vị ${tenantId}`,
      });
    }
    return options;
  }, [childAccounts, currentUser]);

  const canManageSelectedTenant =
    !selectedTenantId ||
    Number(selectedTenantId) === currentUser?.tenantId;

  function loadFormOptions(): Promise<void> {
    if (formOptionsLoaded.current) return Promise.resolve();
    if (formOptionsRequest.current) return formOptionsRequest.current;

    const request = api
      .get("/collective-registrations/options")
      .then(({ data }) => {
        setOwners(data.owners);
        setDepartments(data.departments);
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

  const unitOwners = owners.filter(
    (owner) =>
      owner.department === department &&
      (!isAddMembersMode || !existingMemberIds.includes(owner.id)),
  );
  const currentDetail = editingRegistration?.detail;
  const availableInventories = [
    ...inventories.filter(
      (item) =>
        item.productId === Number(productId) &&
        (item.status === "IN_STOCK" ||
          item.status === "ISSUED" ||
          item.id === Number(detailId)),
    ),
    ...(currentDetail &&
    currentDetail.productId === Number(productId) &&
    !inventories.some((item) => item.id === currentDetail.id)
      ? [currentDetail]
      : []),
  ];

  function resetForm() {
    setDepartment("");
    setSelectedOwners([]);
    setAssignedSections({});
    setProductId("");
    setDetailId("");
    setAccessory([]);
    setEquipment([]);
    setMilitaryEquipment([]);
    setExistingMemberIds([]);
    setIsAddMembersMode(false);
    setEditingRegistration(null);
  }

  function openModal() {
    resetForm();
    setIsEditMode(false);
    setIsAddMembersMode(false);
    setOpen(true);
    void loadFormOptions();
  }

  function closeModal() {
    setOpen(false);
    setIsEditMode(false);
    setIsAddMembersMode(false);
    setExistingMemberIds([]);
    setEditingRegistration(null);
  }

  function openAddMembersModal(members: CollectiveRegistrationRecord[]) {
    const first = members[0];
    if (!first.owner) {
      toast.error("Không thể xác định thông tin biên chế");
      return;
    }

    setIsEditMode(false);
    setIsAddMembersMode(true);
    setEditingRegistration(null);
    setExistingMemberIds(
      members.map((member) => member.owner?.id).filter((id): id is number => !!id),
    );
    setDepartment(first.department);
    setSelectedOwners([]);
    setAssignedSections({});
    setProductId(String(first.detail.productId));
    setDetailId(String(first.detailId));
    setAccessory(
      (first.detail?.accessory || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    setEquipment(
      (first.detail?.equipment || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    setMilitaryEquipment(
      (first.detail?.militaryEquipment || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    setOpen(true);
    void loadFormOptions();
  }

  function openDetailModal(registration: CollectiveRegistrationRecord) {
    setSelectedRegistration(registration);
    setDetailOpen(true);
  }

  function openImageZoom(image: string, title: string) {
    setZoomImage(image);
    setZoomTitle(title);
    setImageZoomOpen(true);
  }

  function openEditModal(registration: CollectiveRegistrationRecord) {
    if (!registration.owner) {
      toast.error("Đăng ký cũ chưa gắn quân nhân; vui lòng tạo đăng ký mới");
      return;
    }

    setIsEditMode(true);
    setEditingRegistration(registration);
    setDepartment(registration.department);
    setSelectedOwners([registration.owner]);
    setAssignedSections({
      [registration.owner.id]: registration.assignedSection,
    });
    setProductId(String(registration.detail.productId));
    setDetailId(String(registration.detailId));
    setAccessory(
      (registration.detail?.accessory || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    setEquipment(
      (registration.detail?.equipment || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    setMilitaryEquipment(
      (registration.detail?.militaryEquipment || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
    );
    setOpen(true);
    void loadFormOptions();
  }

  useEffect(() => {
    let active = true;

    api
      .get("/collective-registrations", {
        params: {
          page: paginationModel.page + 1,
          limit: paginationModel.pageSize,
          ...(selectedTenantId
            ? { tenantId: Number(selectedTenantId) }
            : {}),
        },
      })
      .then(({ data }) => {
        if (!active) return;
        setRegistrations(data.items);
        setTotalRows(data.total);
      })
      .catch(() => {
        if (active) {
          setRegistrations([]);
          setTotalRows(0);
          toast.error("Không tải được dữ liệu biên chế tập thể");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    paginationModel.page,
    paginationModel.pageSize,
    reloadVersion,
    selectedTenantId,
  ]);

  async function handleDelete(id: number) {
    if (!window.confirm("Bạn có chắc muốn thu hồi biên chế của quân nhân này?"))
      return;

    try {
      await api.delete(`/collective-registrations/${id}`);
      toast.success("Thu hồi đăng ký thành công");
      formOptionsLoaded.current = false;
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
      toast.error("Thu hồi đăng ký thất bại");
    }
  }

  async function submit() {
    const members = selectedOwners.map((owner) => ({
      ownerId: owner.id,
      assignedSection: assignedSections[owner.id]?.trim() || "",
    }));
    if (
      !department ||
      members.length === 0 ||
      members.some((member) => !member.assignedSection) ||
      !detailId
    ) {
      toast.error(
        "Vui lòng chọn đơn vị, quân nhân, nhập bộ phận cho từng người và chọn số hiệu",
      );
      return;
    }

    const payload = {
      department,
      members,
      detailId: Number(detailId),
      accessory: accessory.join(", "),
      equipment: equipment.join(", "),
      militaryEquipment: militaryEquipment.join(", "),
    };

    try {
      if (isEditMode && editingRegistration) {
        await api.patch(
          `/collective-registrations/${editingRegistration.id}`,
          payload,
        );
        toast.success("Cập nhật đăng ký thành công");
      } else {
        await api.post("/collective-registrations", payload);
        toast.success("Đăng ký thành công");
      }

      closeModal();
      formOptionsLoaded.current = false;
      setLoading(true);
      setPaginationModel((current) => ({ ...current, page: 0 }));
      setReloadVersion((version) => version + 1);
    } catch {
      toast.error(
        isEditMode
          ? "Cập nhật đăng ký thất bại"
          : "Đăng ký thất bại",
      );
    }
  }

  const groupedRegistrations = Array.from(
    registrations.reduce((groups, registration) => {
      const key = String(registration.detailId);
      const current = groups.get(key) || [];
      current.push(registration);
      groups.set(key, current);
      return groups;
    }, new Map<string, CollectiveRegistrationRecord[]>()).values(),
  );

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Biên chế Khí tài tập thể</h1>
        {canManageSelectedTenant && (
          <Button variant="contained" onClick={openModal}>
            Thêm đăng ký
          </Button>
        )}
      </div>

      <Dialog open={open} onClose={closeModal} fullWidth maxWidth="md">
        <DialogTitle>
          {isAddMembersMode
            ? "Thêm người biên chế cho số hiệu này"
            : isEditMode
              ? "Cập nhật biên chế khí tài tập thể"
              : "Đăng ký biên chế khí tài tập thể"}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 2 }}>
            <Autocomplete
              options={departments}
              value={department || null}
              onChange={(_, value) => {
                setDepartment(value || "");
                setSelectedOwners([]);
                setAssignedSections({});
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Đơn vị"
                  placeholder="Chọn đơn vị"
                  size="small"
                />
              )}
              disabled={isAddMembersMode}
              fullWidth
            />

            {department && (
              <>
                <Autocomplete
                  multiple
                  options={unitOwners}
                  value={selectedOwners}
                  onChange={(_, newOwners) => {
                    setSelectedOwners(newOwners);
                    setAssignedSections((current) =>
                      Object.fromEntries(
                        newOwners.map((owner) => [
                          owner.id,
                          current[owner.id] || "",
                        ]),
                      ),
                    );
                  }}
                  getOptionLabel={(owner) =>
                    `${owner.fullName}${owner.position ? ` - ${owner.position}` : ""}`
                  }
                  isOptionEqualToValue={(option, value) =>
                    option.id === value.id
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={`Quân nhân thuộc ${department}`}
                      placeholder="Chọn một hoặc nhiều quân nhân"
                      size="small"
                    />
                  )}
                  fullWidth
                />

                {selectedOwners.map((owner) => (
                  <TextField
                    key={owner.id}
                    label={`Bộ phận được biên chế - ${owner.fullName}`}
                    placeholder="Nhập bộ phận được biên chế"
                    value={assignedSections[owner.id] || ""}
                    onChange={(event) =>
                      setAssignedSections((current) => ({
                        ...current,
                        [owner.id]: event.target.value,
                      }))
                    }
                    size="small"
                    fullWidth
                  />
                ))}
              </>
            )}

            <Autocomplete
              options={products}
              value={
                products.find((item) => String(item.id) === productId) || null
              }
              onChange={(_, newValue) => {
                setProductId(newValue ? String(newValue.id) : "");
                setDetailId("");
              }}
              getOptionLabel={(option) => option?.name || ""}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Loại vũ khí"
                  placeholder="Chọn loại vũ khí"
                  size="small"
                />
              )}
              disabled={isAddMembersMode}
              fullWidth
            />

            <Autocomplete
              options={availableInventories}
              value={
                availableInventories.find(
                  (item) => String(item.id) === detailId,
                ) || null
              }
              onChange={(_, newValue) =>
                setDetailId(newValue ? String(newValue.id) : "")
              }
              getOptionLabel={(option) => option?.serialNumber || ""}
              isOptionEqualToValue={(option, value) => option.id === value.id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Số hiệu"
                  placeholder="Chọn số hiệu"
                  size="small"
                />
              )}
              fullWidth
              disabled={isAddMembersMode || !productId}
            />

            <Autocomplete
              multiple
              options={accessoryOptions}
              value={accessory}
              onChange={(_, newValue) => setAccessory(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Phụ tùng"
                  placeholder="Chọn phụ tùng"
                  size="small"
                />
              )}
              fullWidth
            />

            <Autocomplete
              multiple
              options={equipmentOptions}
              value={equipment}
              onChange={(_, newValue) => setEquipment(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Trang bị"
                  placeholder="Chọn trang bị"
                  size="small"
                />
              )}
              fullWidth
            />

            <Autocomplete
              multiple
              options={militaryEquipmentOptions}
              value={militaryEquipment}
              onChange={(_, newValue) => setMilitaryEquipment(newValue)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Quân cụ"
                  placeholder="Chọn quân cụ"
                  size="small"
                />
              )}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeModal}>Hủy</Button>
          <Button variant="contained" onClick={submit}>
            {isEditMode ? "Cập nhật" : "Đăng ký"}
          </Button>
        </DialogActions>
      </Dialog>

      <Box
        sx={{
          mt: 3,
          p: { xs: 2, md: 3 },
          borderRadius: 3,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Box sx={{ mb: 3, maxWidth: 520 }}>
          <select
            id="collective-registration-account"
            value={selectedTenantId}
            disabled={accountsLoading || accountOptions.length === 0}
            onChange={(event) => {
              setLoading(true);
              setRegistrations([]);
              setTotalRows(0);
              setSelectedTenantId(event.target.value);
              setPaginationModel((current) => ({ ...current, page: 0 }));
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {accountOptions.map((option) => (
              <option key={option.tenantId} value={option.tenantId}>
                {option.label}
              </option>
            ))}
          </select>
        </Box>

        {loading ? (
        <Box
          sx={{
            minHeight: 300,
            display: "grid",
            placeItems: "center",
            color: "text.secondary",
          }}
        >
          Đang tải dữ liệu...
        </Box>
      ) : groupedRegistrations.length === 0 ? (
        <Box
          sx={{
            minHeight: 260,
            display: "grid",
            placeItems: "center",
            borderRadius: 3,
            bgcolor: "background.paper",
            color: "text.secondary",
          }}
        >
          Chưa có đăng ký biên chế tập thể
        </Box>
      ) : (
        <Box sx={{ display: "grid", gap: 3 }}>
          {groupedRegistrations.map((members) => {
            const registration = members[0];
            const product = registration.detail?.product;
            const midpoint = Math.ceil(members.length / 2);

            return (
              <Box
                key={registration.detailId}
                sx={{
                  position: "relative",
                  minHeight: 420,
                  overflow: "hidden",
                  borderRadius: 4,
                  border: "1px solid",
                  borderColor: "divider",
                  bgcolor: "background.paper",
                  p: { xs: 2, md: 3 },
                }}
              >
                {canManageSelectedTenant && (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => openAddMembersModal(members)}
                    sx={{ position: "absolute", bottom: 12, right: 20, zIndex: 2 }}
                  >
                    Thêm chiến sĩ
                  </Button>
                )}
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: {
                      xs: "1fr",
                        md: "minmax(180px, 1fr) 380px minmax(180px, 1fr)",
                    },
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  <Box sx={{ display: "grid", gap: 1.5 }}>
                    {members.slice(0, midpoint).map((item) => (
                      <MemberNode
                        key={item.id}
                        registration={item}
                        arrow="left"
                        onEdit={() => openEditModal(item)}
                        onDelete={() => void handleDelete(item.id)}
                        onDetail={() => openDetailModal(item)}
                        showActions={canManageSelectedTenant}
                      />
                    ))}
                  </Box>

                  <Box sx={{ textAlign: "center" }}>
                    <Box
                      sx={{
                        width: { xs: 260, md: 340 },
                        height: { xs: 260, md: 340 },
                        mx: "auto",
                        position: "relative",
                        borderRadius: "50%",
                        border: "5px solid",
                        borderColor: "primary.light",
                        bgcolor: "grey.50",
                        display: "grid",
                        placeItems: "center",
                        boxShadow: 3,
                        overflow: "hidden",
                        cursor: "zoom-in",
                      }}
                      onClick={() =>
                        openImageZoom(
                          product?.image || qbz95,
                          product?.name || "Ảnh vũ khí",
                        )
                      }
                    >
                      <img
                        src={product?.image || qbz95}
                        alt={product?.name || "Ảnh vũ khí"}
                        style={{
                          width: "96%",
                          height: "96%",
                          objectFit: "contain",
                        }}
                      />
                    </Box>
                    <Typography sx={{ mt: 2, fontWeight: 800, fontSize: 18 }}>
                      {product?.name || "Loại vũ khí"}
                    </Typography>
                    <Chip
                      size="small"
                      label={`Số hiệu: ${registration.detail?.serialNumber || "-"}`}
                      sx={{ mt: 1 }}
                    />
                  </Box>

                  <Box sx={{ display: "grid", gap: 1.5 }}>
                    {members.slice(midpoint).map((item) => (
                      <MemberNode
                        key={item.id}
                        registration={item}
                        arrow="right"
                        onEdit={() => openEditModal(item)}
                        onDelete={() => void handleDelete(item.id)}
                        onDetail={() => openDetailModal(item)}
                        showActions={canManageSelectedTenant}
                      />
                    ))}
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      )}
      </Box>

      <Dialog
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle sx={{ pb: 0 }}>Chi tiết đăng ký biên chế tập thể</DialogTitle>
        <DialogContent>
          {selectedRegistration ? (
            <Box sx={{ display: "grid", gap: 2.5, py: 2 }}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  p: 2,
                  borderRadius: 3,
                  border: "1px solid",
                  borderColor: "divider",
                }}
              >
                <Avatar sx={{ width: 72, height: 72, bgcolor: "primary.main" }}>
                  {selectedRegistration.owner?.fullName?.[0] || "?"}
                </Avatar>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 800 }}>
                    {selectedRegistration.owner?.fullName || "-"}
                  </Typography>
                  <Typography color="text.secondary">
                    {[selectedRegistration.owner?.rank, selectedRegistration.owner?.position]
                      .filter(Boolean)
                      .join(" - ") || "-"}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
                {[
                  ["Đơn vị", selectedRegistration.department],
                  ["Bộ phận được biên chế", selectedRegistration.assignedSection],
                  ["Loại vũ khí", selectedRegistration.detail?.product?.name || "-"],
                  ["Số hiệu", selectedRegistration.detail?.serialNumber || "-"],
                  ["Ngày đăng ký", new Date(selectedRegistration.registeredAt).toLocaleDateString("vi-VN")],
                  ["Trạng thái", selectedRegistration.detail?.status === "ISSUED" ? "ĐÃ BIÊN CHẾ" : selectedRegistration.detail?.status === "IN_STOCK" ? "TRONG KHO" : selectedRegistration.detail?.status || "-"],
                ].map(([label, value]) => (
                  <Box key={label} sx={{ p: 2, borderRadius: 2, border: "1px solid", borderColor: "divider" }}>
                    <Typography variant="caption" color="text.secondary">{label}</Typography>
                    <Typography sx={{ mt: 0.5, fontWeight: 700 }}>{value}</Typography>
                  </Box>
                ))}
              </Box>

              <Box sx={{ p: 2, borderRadius: 2, border: "1px solid", borderColor: "divider" }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 800 }}>Thông tin đi kèm</Typography>
                <Typography><b>Phụ tùng:</b> {selectedRegistration.detail?.accessory || "-"}</Typography>
                <Typography sx={{ mt: 0.5 }}><b>Trang bị:</b> {selectedRegistration.detail?.equipment || "-"}</Typography>
                <Typography sx={{ mt: 0.5 }}><b>Quân cụ:</b> {selectedRegistration.detail?.militaryEquipment || "-"}</Typography>
              </Box>
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          {selectedRegistration && (
            <Button
              color="error"
              variant="outlined"
              onClick={() => {
                setDetailOpen(false);
                void handleDelete(selectedRegistration.id);
              }}
            >
              Thu hồi
            </Button>
          )}
          <Button onClick={() => setDetailOpen(false)}>Đóng</Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={imageZoomOpen}
        onClose={() => setImageZoomOpen(false)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {zoomTitle}
          <Button
            onClick={() => setImageZoomOpen(false)}
            sx={{ minWidth: 40, width: 40, height: 40, borderRadius: "50%" }}
            aria-label="Đóng"
          >
            <X size={20} />
          </Button>
        </DialogTitle>
        <DialogContent sx={{ display: "grid", placeItems: "center", minHeight: 500, bgcolor: "grey.50" }}>
          <img
            src={zoomImage}
            alt={zoomTitle}
            style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }}
          />
        </DialogContent>
      </Dialog>

      <TablePagination
        component="div"
        count={totalRows}
        page={paginationModel.page}
        onPageChange={(_, page) => {
          setLoading(true);
          setPaginationModel((current) => ({ ...current, page }));
        }}
        rowsPerPage={paginationModel.pageSize}
        onRowsPerPageChange={() => undefined}
        rowsPerPageOptions={[1]}
        labelRowsPerPage="Số mục mỗi trang:"
        labelDisplayedRows={({ from, to, count }) =>
          `${from}-${to} trên ${count !== -1 ? count : `hơn ${to}`}`
        }
      />
    </div>
  );
}
