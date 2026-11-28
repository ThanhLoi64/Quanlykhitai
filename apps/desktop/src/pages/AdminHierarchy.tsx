import { useEffect, useMemo, useState, type DragEvent } from "react";
import { Folder, FolderOpen, GripVertical, RefreshCw, Users } from "lucide-react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import api from "../api/api";

type Account = {
  id: number;
  username: string;
  fullName: string;
  role: string;
};

type Tenant = {
  id: number;
  name: string;
  parentId: number | null;
  users: Account[];
};

type TenantRow = {
  tenant: Tenant;
  depth: number;
};

function errorMessage(error: unknown, fallback: string) {
  return (
    error as { response?: { data?: { message?: string } } }
  ).response?.data?.message || fallback;
}

function flattenTenants(tenants: Tenant[]): TenantRow[] {
  const tenantIds = new Set(tenants.map((tenant) => tenant.id));
  const childrenByParent = new Map<number, Tenant[]>();
  for (const tenant of tenants) {
    if (tenant.parentId === null || !tenantIds.has(tenant.parentId)) continue;
    const children = childrenByParent.get(tenant.parentId) ?? [];
    children.push(tenant);
    childrenByParent.set(tenant.parentId, children);
  }
  for (const children of childrenByParent.values()) {
    children.sort((left, right) => left.name.localeCompare(right.name, "vi"));
  }

  const rows: TenantRow[] = [];
  const visited = new Set<number>();
  const visit = (tenant: Tenant, depth: number) => {
    if (visited.has(tenant.id)) return;
    visited.add(tenant.id);
    rows.push({ tenant, depth });
    for (const child of childrenByParent.get(tenant.id) ?? []) {
      visit(child, depth + 1);
    }
  };

  const roots = tenants
    .filter((tenant) => tenant.parentId === null || !tenantIds.has(tenant.parentId))
    .sort((left, right) => left.name.localeCompare(right.name, "vi"));
  for (const root of roots) visit(root, 0);
  for (const tenant of tenants) visit(tenant, 0);
  return rows;
}

function getDescendantIds(tenantId: number, tenants: Tenant[]) {
  const childrenByParent = new Map<number, number[]>();
  for (const tenant of tenants) {
    if (tenant.parentId === null) continue;
    const children = childrenByParent.get(tenant.parentId) ?? [];
    children.push(tenant.id);
    childrenByParent.set(tenant.parentId, children);
  }

  const descendants = new Set<number>();
  const pending = [...(childrenByParent.get(tenantId) ?? [])];
  while (pending.length > 0) {
    const childId = pending.pop()!;
    if (descendants.has(childId)) continue;
    descendants.add(childId);
    pending.push(...(childrenByParent.get(childId) ?? []));
  }
  return descendants;
}

export default function AdminHierarchy() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingTenantId, setSavingTenantId] = useState<number | null>(null);
  const [draggedTenantId, setDraggedTenantId] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<number | null>(null);
  const [rootDropActive, setRootDropActive] = useState(false);

  const currentUser = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
      return null;
    }
  }, []);

  const rows = useMemo(() => flattenTenants(tenants), [tenants]);

  const loadTenants = async () => {
    setLoading(true);
    try {
      const response = await api.get<Tenant[]>("/admin/tenants");
      setTenants(response.data);
    } catch (error) {
      toast.error(errorMessage(error, "Không thể tải cây đơn vị"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timerId = window.setTimeout(() => void loadTenants(), 0);
    return () => window.clearTimeout(timerId);
  }, []);

  const moveTenant = async (tenantId: number, parentId: number | null) => {
    const tenant = tenants.find((item) => item.id === tenantId);
    if (!tenant || tenant.parentId === parentId || savingTenantId !== null) return;
    if (parentId !== null && getDescendantIds(tenantId, tenants).has(parentId)) {
      toast.error("Không thể đặt đơn vị vào bên trong đơn vị con của nó");
      return;
    }

    setSavingTenantId(tenantId);
    try {
      const response = await api.patch<Tenant>(`/admin/tenants/${tenantId}/hierarchy`, { parentId });
      setTenants((current) => current.map((item) =>
        item.id === tenantId ? { ...item, parentId: response.data.parentId } : item,
      ));
      toast.success(parentId === null
        ? `Đã chuyển ${tenant.name} thành đơn vị gốc`
        : `Đã chuyển ${tenant.name} vào ${tenants.find((item) => item.id === parentId)?.name || "đơn vị cha"}`);
    } catch (error) {
      toast.error(errorMessage(error, "Không thể cập nhật phân cấp đơn vị"));
    } finally {
      setSavingTenantId(null);
      setDraggedTenantId(null);
      setDropTargetId(null);
      setRootDropActive(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>, parentId: number | null) => {
    event.preventDefault();
    const tenantId = Number(event.dataTransfer.getData("text/plain")) || draggedTenantId;
    setDropTargetId(null);
    setRootDropActive(false);
    if (tenantId !== null) void moveTenant(tenantId, parentId);
  };

  if (currentUser?.role !== "SYSADMIN") return <Navigate to="/dashboard" replace />;

  return (
    <div className="space-y-6 py-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">Quản trị hệ thống</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Phân cấp đơn vị</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Thay đổi quan hệ cha – con cho đơn vị. Quan hệ được dùng chung bởi tất cả tài khoản thuộc đơn vị đó;
            tài khoản và dữ liệu không bị chuyển giữa các đơn vị.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTenants()}
          disabled={loading || savingTenantId !== null}
          title="Tải lại"
          aria-label="Tải lại cây đơn vị"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
        </button>
      </header>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-start gap-3 border-b border-slate-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <Folder size={18} className="mt-0.5 shrink-0" />
          <p>Kéo một đơn vị rồi thả lên đơn vị khác để tạo quan hệ cha – con. Thả vào vùng “Đơn vị gốc” để bỏ quan hệ cha.</p>
        </div>
        {loading ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">Đang tải danh sách đơn vị...</p>
        ) : tenants.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">Chưa có đơn vị trong hệ thống.</p>
        ) : (
          <div className="space-y-4 p-4 sm:p-6">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setRootDropActive(true);
              }}
              onDragLeave={() => setRootDropActive(false)}
              onDrop={(event) => handleDrop(event, null)}
              className={`flex min-h-14 items-center gap-3 rounded-lg border-2 border-dashed px-4 py-3 text-sm font-medium transition ${
                rootDropActive
                  ? "border-blue-500 bg-blue-50 text-blue-800"
                  : "border-slate-300 bg-slate-50 text-slate-600"
              }`}
            >
              <FolderOpen size={19} />
              Thả vào đây để chuyển thành đơn vị gốc
            </div>

            <div className="space-y-2">
              {rows.map(({ tenant, depth }) => {
                const isDropTarget = dropTargetId === tenant.id;
                const isBeingDragged = draggedTenantId === tenant.id;
                const isSaving = savingTenantId === tenant.id;

                return (
                  <div
                    key={tenant.id}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (draggedTenantId !== tenant.id && !getDescendantIds(draggedTenantId ?? -1, tenants).has(tenant.id)) {
                        setDropTargetId(tenant.id);
                      }
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                        setDropTargetId(null);
                      }
                    }}
                    onDrop={(event) => handleDrop(event, tenant.id)}
                    className={`relative rounded-lg border transition ${
                      isDropTarget
                        ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    } ${isBeingDragged ? "opacity-40" : ""}`}
                    style={{ marginLeft: `${Math.min(depth, 8) * 28}px` }}
                  >
                    {depth > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -left-4 top-0 h-1/2 w-3 rounded-bl-lg border-b border-l border-slate-300"
                      />
                    )}
                    <div
                      draggable={savingTenantId === null}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", String(tenant.id));
                        event.dataTransfer.effectAllowed = "move";
                        setDraggedTenantId(tenant.id);
                      }}
                      onDragEnd={() => {
                        setDraggedTenantId(null);
                        setDropTargetId(null);
                        setRootDropActive(false);
                      }}
                      className="flex min-h-16 cursor-grab items-center gap-3 px-3 py-3 active:cursor-grabbing sm:px-4"
                    >
                      <GripVertical size={18} className="shrink-0 text-slate-400" />
                      {isDropTarget
                        ? <FolderOpen size={20} className="shrink-0 text-blue-600" />
                        : <Folder size={20} className="shrink-0 text-amber-600" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-slate-800">{tenant.name}</p>
                        <p className="mt-1 text-xs text-slate-500">Mã đơn vị: {tenant.id}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {tenant.users.map((account) => (
                            <span
                              key={account.id}
                              title={`${account.fullName} · ${account.role}`}
                              className="max-w-full truncate rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600"
                            >
                              @{account.username}
                            </span>
                          ))}
                          {tenant.users.length === 0 && (
                            <span className="text-xs text-slate-400">Chưa có tài khoản</span>
                          )}
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                        <Users size={14} />
                        {tenant.users.length}
                      </span>
                      {isSaving && <span className="text-xs font-medium text-blue-700">Đang lưu...</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
