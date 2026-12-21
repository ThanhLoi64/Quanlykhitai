import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Home,
  Shield,
  Warehouse,
  Send,
  Tags,
  ClipboardList,
  Users,
  Menu,
  ChevronDown,
  ChevronLeft,
  ClockAlert,
  ListCheck,
  UserPlus,
  Search,
  ShieldCheck,
  Bell,
  LogOut,
  Image,
  UserRound,
  KeyRound,
} from "lucide-react";
import {
  Badge,
  IconButton,
  Menu as MuiMenu,
  MenuItem,
} from "@mui/material";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import api from "../api/api";
import ThemeToggle from "./ThemeToggle";
import BackgroundModal from "./BackgroundModal";
import nationalFlagBg from "../assets/BG/background-co-to-quoc-04-1.jpg";
import ProfileDialog, { type ProfileUser } from "./ProfileDialog";
import ChangePasswordDialog from "./ChangePasswordDialog";

type SessionUser = {
  id?: number;
  username?: string;
  fullName?: string;
  avatarUrl?: string | null;
  role?: string;
  tenantId?: number;
};

function getStoredUser(): SessionUser | null {
  try {
    return JSON.parse(localStorage.getItem("user") || "null") as SessionUser | null;
  } catch {
    return null;
  }
}

type ConnectionState =
  | "checking"
  | "online"
  | "slow"
  | "offline"
  | "server-unreachable";

function groupIncomingTransfers(transfers: any[]) {
  const groups = new Map<string, any[]>();
  for (const transfer of transfers) {
    const key = String(transfer.batchId || `transfer-${transfer.id}`);
    const items = groups.get(key) || [];
    items.push(transfer);
    groups.set(key, items);
  }

  return [...groups.values()].map((items) => ({
    ...items[0],
    items,
  }));
}

function transferNotificationId(transfer: any) {
  return `transfer-${transfer.batchId || transfer.id}`;
}

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const [weaponMenuOpen, setWeaponMenuOpen] = useState(false);
  const [inventoryMenuOpen, setInventoryMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchField, setSearchField] = useState("product");
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("checking");
  const [notifications, setNotifications] = useState<any[]>([]);
  const [incomingTransfers, setIncomingTransfers] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationAnchor, setNotificationAnchor] =
    useState<null | HTMLElement>(null);
  const [userAnchor, setUserAnchor] = useState<null | HTMLElement>(null);
  const [backgroundModalOpen, setBackgroundModalOpen] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [changePasswordDialogOpen, setChangePasswordDialogOpen] = useState(false);
  const viewedNotificationIds = useRef(new Set<string>());
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<SessionUser | null>(getStoredUser);
  const canManageChildren = user?.role === "SYSADMIN";
  const incomingRequests = groupIncomingTransfers(incomingTransfers);
  const updateSessionUser = useCallback((profile: ProfileUser) => {
    const updatedUser = { ...getStoredUser(), ...profile };
    setUser(updatedUser);
    localStorage.setItem("user", JSON.stringify(updatedUser));
  }, []);

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    navigate(
      `/weapon-search?field=${encodeURIComponent(searchField)}&q=${encodeURIComponent(query)}`,
    );
  };

  const handleLogout = () => {
    localStorage.removeItem("user");
    localStorage.removeItem("token");
    localStorage.removeItem("accessToken");
    setUser(null);
    setProfileDialogOpen(false);
    setChangePasswordDialogOpen(false);
    navigate("/");
  };

  async function loadNotifications() {
    try {
      const [logsRes, transfersRes] = await Promise.all([
        api.get("/logs"),
        api.get("/inventory/transfer/incoming"),
      ]);
      const latest = logsRes.data
        .sort(
          (a: any, b: any) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
        .slice(0, 5);
      const transfers = transfersRes.data;
      const requests = groupIncomingTransfers(transfers);

      setNotifications(latest);
      setIncomingTransfers(transfers);
      const notificationIds = [
        ...latest.map((log: any) => `log-${log.id}`),
        ...requests.map(transferNotificationId),
      ];
      setUnreadCount(
        notificationIds.filter((id) => !viewedNotificationIds.current.has(id))
          .length,
      );
      return { latest, transfers: requests };
    } catch {
      return null;
    }
  }

  const handleNotificationOpen = async (
    event: React.MouseEvent<HTMLElement>,
  ) => {
    setNotificationAnchor(event.currentTarget);
    const loaded = await loadNotifications();
    loaded?.latest.forEach((log: any) =>
      viewedNotificationIds.current.add(`log-${log.id}`),
    );
    loaded?.transfers.forEach((transfer: any) =>
      viewedNotificationIds.current.add(transferNotificationId(transfer)),
    );
    setUnreadCount(0);
  };

  useEffect(() => {
    let active = true;
    let checking = false;

    const checkConnection = async () => {
      if (!navigator.onLine) {
        setConnectionState("offline");
        return;
      }
      if (checking) return;

      checking = true;
      const startedAt = performance.now();
      try {
        await api.get("/health", { timeout: 8000 });
        if (active) {
          setConnectionState(
            performance.now() - startedAt > 2500 ? "slow" : "online",
          );
        }
      } catch {
        if (active) {
          setConnectionState(
            navigator.onLine ? "server-unreachable" : "offline",
          );
        }
      } finally {
        checking = false;
      }
    };

    const handleOffline = () => setConnectionState("offline");
    const handleOnline = () => {
      setConnectionState("checking");
      void checkConnection();
    };

    void checkConnection();
    const intervalId = window.setInterval(checkConnection, 15000);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  useEffect(() => {
    void loadNotifications();
    const intervalId = window.setInterval(
      () => void loadNotifications(),
      10000,
    );
    return () => window.clearInterval(intervalId);
  }, []);

  const connectionStatus = {
    checking: {
      label: "Đang kiểm tra kết nối",
      color: "text-amber-300",
      dot: "bg-amber-300 animate-pulse",
      background: "bg-amber-400/[0.08]",
    },
    online: {
      label: "Hệ thống đang hoạt động",
      color: "text-emerald-300",
      dot: "bg-emerald-300 shadow-[0_0_8px_rgba(110,231,183,0.9)]",
      background: "bg-emerald-400/[0.08]",
    },
    slow: {
      label: "Mạng yếu, phản hồi chậm",
      color: "text-amber-300",
      dot: "bg-amber-300",
      background: "bg-amber-400/[0.08]",
    },
    offline: {
      label: "Mất kết nối mạng",
      color: "text-rose-300",
      dot: "bg-rose-400",
      background: "bg-rose-400/[0.08]",
    },
    "server-unreachable": {
      label: "Không kết nối được máy chủ",
      color: "text-rose-300",
      dot: "bg-rose-400",
      background: "bg-rose-400/[0.08]",
    },
  }[connectionState];

  const menuClass = ({ isActive }: { isActive: boolean }) => `
  group relative flex items-center ${collapsed ? "justify-center" : "gap-3"}
  rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-all duration-200
  ${isActive ? "theme-nav-active" : "theme-nav-item"}
`;

  const navIconSize = collapsed ? 24 : 20;
  const displayName = user?.fullName || user?.username || "Người dùng";
  const initials = displayName.charAt(0).toUpperCase();
  const weaponSectionPaths = [
    "/products",
    "/inventory",
    "/exports",
    "/warehouses",
    "/broken-watching",
    "/owners",
    "/categories",
    "/registrations",
    "/collective-registrations",
    "/child-accounts",
  ];
  const weaponSectionActive = weaponSectionPaths.some(
    (path) =>
      location.pathname === path || location.pathname.startsWith(`${path}/`),
  );

  useEffect(() => {
    if (weaponSectionActive) setWeaponMenuOpen(true);
    if (location.pathname.startsWith("/inventory")) {
      setInventoryMenuOpen(true);
    }
    if (location.pathname.startsWith("/exports")) {
      setExportMenuOpen(true);
    }
  }, [location.pathname, weaponSectionActive]);

  const toggleWeaponMenu = () => {
    if (collapsed) {
      setCollapsed(false);
      setWeaponMenuOpen(true);
      return;
    }
    setWeaponMenuOpen((open) => !open);
  };

  return (
    <div className="flex h-screen">
      {/* SIDEBAR */}

      <aside
        className={`
    ${collapsed ? "w-[76px]" : "w-[276px]"}
    theme-chrome relative flex flex-col overflow-hidden border-r theme-chrome-divider
    px-3 shadow-2xl shadow-slate-950/20 transition-all duration-300
  `}
      >
        <div
          className={`theme-chrome-divider flex items-center ${collapsed ? "justify-center" : "justify-between"} border-b px-2 py-5`}
        >
          <div
            className={`flex items-center ${collapsed ? "justify-center" : "gap-3"}`}
          >
            <img
              src="/2.jpg"
              alt=""
              className="h-15 w-15 shrink-0 rounded-xl object-cover shadow-lg"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="theme-chrome-accent mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em]">
                  Hệ thống quản lý
                </p>
                <h2 className="theme-chrome-text truncate text-[14px] font-extrabold tracking-[0.12em]">
                  KHÍ TÀI - TRANG BỊ
                </h2>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              onClick={() => setCollapsed(!collapsed)}
              aria-label="Thu gọn thanh điều hướng"
              className="theme-chrome-control rounded-lg p-2 transition hover:text-current"
            >
              <ChevronLeft size={18} />
            </button>
          )}
        </div>
        {collapsed && (
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Mở rộng thanh điều hướng"
            className="theme-chrome-control mx-auto mt-4 rounded-lg p-2 transition hover:text-current"
          >
            <Menu size={19} />
          </button>
        )}

        {!collapsed && (
          <div className="mx-2 mt-5">
            <div
              role="status"
              aria-live="polite"
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] font-semibold ${connectionStatus.background} ${connectionStatus.color}`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${connectionStatus.dot}`}
              />
              {connectionStatus.label}
            </div>
          </div>
        )}
        <nav
          className="
          min-h-0
          flex-1
          flex
          flex-col
          gap-1.5
          overflow-y-auto
          px-1
          pb-4
          pt-5
          sidebar-scrollbar
          "
        >
          {!collapsed && (
            <p className="theme-chrome-muted px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em]">
              Điều hành
            </p>
          )}
          <NavLink to="/dashboard" className={menuClass}>
            <Home size={navIconSize} />
            {!collapsed && <span>Trang chủ</span>}
          </NavLink>
          <NavLink to="/weapon-search" className={menuClass}>
            <Search size={navIconSize} />
            {!collapsed && <span>Tìm kiếm khí tài</span>}
          </NavLink>
          {user?.role && ["SYSADMIN", "ADMIN", "STAFF"].includes(user.role) && (
            <NavLink to="/approval-history" className={menuClass}>
              <ShieldCheck size={navIconSize} />
              {!collapsed && <span> Phê Duyệt</span>}
              {incomingRequests.length > 0 && (
                <span
                  aria-label={`${incomingRequests.length} yêu cầu đang chờ phê duyệt`}
                  title={
                    collapsed
                      ? `${incomingRequests.length} yêu cầu đang chờ phê duyệt`
                      : undefined
                  }
                  className={`inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white shadow-sm animate-approval-badge-shake ${
                    collapsed ? "absolute right-1 top-1" : "ml-auto"
                  }`}
                >
                  {incomingRequests.length > 99
                    ? "99+"
                    : incomingRequests.length}
                </span>
              )}
            </NavLink>
          )}

          <button
            type="button"
            onClick={toggleWeaponMenu}
            aria-expanded={!collapsed && weaponMenuOpen}
            aria-controls={!collapsed ? "weapon-navigation" : undefined}
            aria-label="Thống kê vũ khí"
            title={collapsed ? "Thống kê vũ khí" : undefined}
            className={`${menuClass({ isActive: false })} w-full cursor-pointer border-0 bg-transparent text-left`}
          >
            <Shield size={navIconSize} />
            {!collapsed && (
              <>
                <span>Thống kê</span>
                <ChevronDown
                  size={16}
                  className={`ml-auto transition-transform ${weaponMenuOpen ? "rotate-180" : ""}`}
                />
              </>
            )}
          </button>

          {!collapsed && weaponMenuOpen && (
            <div
              id="weapon-navigation"
              className="theme-chrome-divider ml-2 space-y-1 border-l pl-1"
            >
              <NavLink to="/products" className={menuClass}>
                <ListCheck size={navIconSize} />
                <span>Danh mục vũ khí</span>
              </NavLink>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setInventoryMenuOpen((open) => !open)}
                  aria-expanded={inventoryMenuOpen}
                  aria-controls={
                    inventoryMenuOpen ? "inventory-navigation" : undefined
                  }
                  className={`${menuClass({ isActive: false })} w-full cursor-pointer border-0 bg-transparent text-left`}
                >
                  <Warehouse size={navIconSize} />
                  <span>Nhập kho</span>
                  <ChevronDown
                    size={16}
                    className={`ml-auto transition-transform ${inventoryMenuOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {inventoryMenuOpen && (
                  <div
                    id="inventory-navigation"
                    className="theme-chrome-divider ml-8 space-y-1 border-l pl-2"
                  >
                    <NavLink to="/inventory" end className={menuClass}>
                      <span>Khí tài, vũ khí</span>
                    </NavLink>
                    <NavLink to="/inventory/ammunition" className={menuClass}>
                      <span>Đạn dược</span>
                    </NavLink>
                  </div>
                )}
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((open) => !open)}
                  aria-expanded={exportMenuOpen}
                  aria-controls={
                    exportMenuOpen ? "exports-navigation" : undefined
                  }
                  className={`${menuClass({ isActive: false })} w-full cursor-pointer border-0 bg-transparent text-left`}
                >
                  <Send size={navIconSize} />
                  <span>Xuất kho</span>
                  <ChevronDown
                    size={16}
                    className={`ml-auto transition-transform ${exportMenuOpen ? "rotate-180" : ""}`}
                  />
                </button>
                {exportMenuOpen && (
                  <div
                    id="exports-navigation"
                    className="theme-chrome-divider ml-8 space-y-1 border-l pl-2"
                  >
                    <NavLink to="/exports" end className={menuClass}>
                      <span>Khí tài, vũ khí</span>
                    </NavLink>
                    <NavLink to="/exports/ammunition" className={menuClass}>
                      <span>Đạn dược</span>
                    </NavLink>
                  </div>
                )}
              </div>
              <NavLink to="/registrations" className={menuClass}>
                <ClipboardList size={navIconSize} />
                <span>Biên chế cá nhân</span>
              </NavLink>
              <NavLink to="/collective-registrations" className={menuClass}>
                <Users size={navIconSize} />
                <span>Biên chế Khí tài tập thể</span>
              </NavLink>
               <NavLink to="/broken-watching" className={menuClass}>
                <ClockAlert size={navIconSize} />
                <span>Theo dõi hư hỏng - sửa chữa</span>
              </NavLink>
              <NavLink to="/warehouses" className={menuClass}>
                <ListCheck size={navIconSize} />
                <span>Danh sách kho</span>
              </NavLink>
    
              <NavLink to="/owners" className={menuClass}>
                <Users size={navIconSize} />
                <span>Danh sách Quân nhân</span>
              </NavLink>
              <NavLink to="/categories" className={menuClass}>
                <Tags size={navIconSize} />
                <span>Thêm Danh mục</span>
              </NavLink>

              {canManageChildren && (
                <NavLink to="/child-accounts" className={menuClass}>
                  <UserPlus size={navIconSize} />
                  <span>Tài khoản cấp dưới</span>
                </NavLink>
              )}
            </div>
          )}
          {/* <NavLink to="/about" className={menuClass}>
            <Info size={20} />
            {!collapsed && <span>Thông tin hệ thống</span>}
          </NavLink> */}
          {/* <div className=" text-center text-[0.7rem] text-slate-500 ">
            <span>
              {!collapsed && (
                <span> @ 2026 Quan Ly Khi Tai. All rights reserved.</span>
              )}
            </span>
          </div> */}
        </nav>
        <div
          className={`theme-chrome-divider mt-auto border-t py-4 ${collapsed ? "px-1" : "px-2"}`}
        >
          <div
            className={`theme-chrome-profile flex items-center ${collapsed ? "justify-center" : "gap-3"} rounded-xl p-2.5`}
            style={{
              backgroundImage: `linear-gradient(rgba(184, 185, 169, 0.38), rgba(15, 23, 42, 0.38)), url("${nationalFlagBg}")`,
              backgroundSize: "cover",
              backgroundPosition: "right center",
            }}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-blue-600 text-sm font-bold text-white">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : initials}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white drop-shadow">
                  {displayName}
                </p>
                <p className="mt-0.5 truncate text-[10px] uppercase tracking-wider text-white/90 drop-shadow">
                  {user?.username || "Tài khoản"}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* CONTENT */}

      <main
        className="
        flex-1
        min-w-0
        bg-slate-100
        overflow-auto
        "
      >
        <header className="theme-chrome theme-chrome-divider sticky top-0 z-40 flex min-h-16 items-center gap-4 border-b px-5 py-3 shadow-sm sm:px-8">
          <form
            onSubmit={handleSearch}
            className="flex w-56 shrink-0 gap-1.5 sm:w-80 lg:w-96"
          >
            <select
              value={searchField}
              onChange={(event) => setSearchField(event.target.value)}
              aria-label="Điều kiện tìm kiếm"
              className="theme-chrome-field theme-chrome-text max-w-28 rounded-lg border px-2 text-xs outline-none focus:border-cyan-400 sm:text-sm"
            >
              <option value="product">Tên khí tài</option>
              <option value="serial">Số hiệu</option>
              <option value="owner">Quân nhân</option>
              <option value="manufacturer">Xưởng đạn</option>
            </select>
            <label className="theme-chrome-field flex min-w-0 flex-1 items-center rounded-lg border px-2.5 transition-colors focus-within:border-cyan-400">
              <Search size={16} className="theme-chrome-muted shrink-0" />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={
                  searchField === "serial"
                    ? "Tìm số hiệu..."
                    : searchField === "owner"
                      ? "Tìm quân nhân..."
                      : searchField === "manufacturer"
                        ? "Tìm xưởng đạn..."
                      : "Tìm khí tài..."
                }
                aria-label="Từ khóa tìm kiếm"
                className="theme-chrome-text min-w-0 flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-slate-400"
              />
            </label>
            <button
              type="submit"
              title="Tìm kiếm"
              aria-label="Tìm kiếm"
              disabled={!searchQuery.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-80"
            >
              <Search size={17} />
            </button>
          </form>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Badge badgeContent={unreadCount} color="error" overlap="circular">
              <IconButton
                onClick={handleNotificationOpen}
                aria-label="Thông báo"
                className="theme-chrome-control border shadow-sm"
                sx={{ width: 42, height: 42 }}
              >
                <Bell size={21} />
              </IconButton>
            </Badge>
            <MuiMenu
              anchorEl={notificationAnchor}
              open={Boolean(notificationAnchor)}
              onClose={() => setNotificationAnchor(null)}
              slotProps={{
                paper: {
                  sx: {
                    width: 400,
                    maxHeight: 450,
                    mt: 1.5,
                    borderRadius: 2,
                    boxShadow: "0 10px 30px var(--color-shadow)",
                  },
                },
              }}
            >
              {notifications.length === 0 && incomingTransfers.length === 0 ? (
                <MenuItem className="text-slate-500">
                  Không có thông báo
                </MenuItem>
              ) : (
                <>
                  {incomingRequests.map((transfer) => (
                    <MenuItem
                      key={transferNotificationId(transfer)}
                      sx={{
                        whiteSpace: "normal",
                        alignItems: "flex-start",
                        py: 1.5,
                        borderBottom: 1,
                        borderColor: "divider",
                      }}
                    >
                      <div className="w-full">
                        <div className="font-semibold text-slate-800">
                          Yêu cầu xuất kho
                          {transfer.items.length > 1 &&
                            ` (${transfer.items.length} vũ khí - khí tài)`}
                        </div>
                        <div className="mt-1 text-sm text-slate-600">
                          {transfer.fromUsername || "Tài khoản khác"} muốn xuất{" "}
                          {transfer.items
                            .map((item: any) => {
                              const name = item.product?.name || "Khí tài";
                              const identifier = item.productDetail?.serialNumber
                                ? ` (${item.productDetail.serialNumber})`
                                : item.ammunition?.batch
                                  ? ` (lô ${item.ammunition.batch})`
                                  : "";
                              return `${name}${identifier}`;
                            })
                            .join(", ")}{" "}
                          đến tài khoản{" "}
                          {transfer.toUsername || "-"}
                        </div>
                        <div className="mt-3 flex gap-2">
                          <button
                            className="rounded border border-blue-600 px-3 py-1 text-xs text-blue-600 hover:bg-blue-50"
                            onClick={() => {
                              setNotificationAnchor(null);
                              navigate("/approval-history");
                            }}
                          >
                            Xem chi tiết
                          </button>
                        </div>
                      </div>
                    </MenuItem>
                  ))}
                  {notifications.map((log) => (
                    <MenuItem
                      key={`log-${log.id}`}
                      sx={{
                        whiteSpace: "normal",
                        alignItems: "flex-start",
                        py: 1.5,
                        borderBottom: 1,
                        borderColor: "divider",
                      }}
                    >
                      <div className="flex gap-3">
                        <div className="mt-1 h-2 w-2 rounded-full bg-blue-600" />
                        <div>
                          <div className="font-semibold text-slate-800">
                            {log.action}
                          </div>
                          <div className="mt-1 text-sm text-slate-600">
                            {log.detail}
                          </div>
                          <div className="mt-2 text-xs text-slate-400">
                            {new Date(log.createdAt).toLocaleString("vi-VN")}
                          </div>
                        </div>
                      </div>
                    </MenuItem>
                  ))}
                </>
              )}
              <MenuItem
                onClick={() => {
                  navigate("/logs");
                  setNotificationAnchor(null);
                }}
                sx={{
                  justifyContent: "center",
                  fontWeight: 600,
                  color: "primary.main",
                  py: 1.5,
                }}
              >
                Xem tất cả hoạt động
              </MenuItem>
            </MuiMenu>
            <button
              onClick={(event) => setUserAnchor(event.currentTarget)}
              aria-label="Mở menu tài khoản"
              className="theme-chrome-profile flex h-10 items-center gap-2 rounded-lg px-2.5 text-left shadow-sm transition sm:gap-3 sm:px-3"
              style={{
                backgroundImage: `linear-gradient(rgba(196, 159, 159, 0.38), rgba(121, 112, 112, 0.38)), url("${nationalFlagBg}")`,
                backgroundSize: "cover",
                backgroundPosition: "right center",
              }}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-blue-600 text-sm font-bold text-white">
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : initials}
              </span>
              <span className="hidden min-w-0 sm:block">
                <span className="block max-w-32 truncate text-xs font-semibold text-white drop-shadow">
                  {displayName}
                </span>
                <span className="block max-w-32 truncate text-[10px] text-white/90 drop-shadow">
                  {user?.username || "Tài khoản"}
                </span>
              </span>
            </button>
            <MuiMenu
              anchorEl={userAnchor}
              open={Boolean(userAnchor)}
              onClose={() => setUserAnchor(null)}
              slotProps={{
                paper: {
                  sx: {
                    mt: 1,
                    width: 220,
                    borderRadius: 2,
                    boxShadow: "0 10px 30px var(--color-shadow)",
                  },
                },
              }}
            >
              <MenuItem sx={{ gap: 2, py: 1.5 }}>
                <Shield size={20} className="text-blue-600" />
                <div>
                  <p className="text-sm font-semibold">Quyền truy cập</p>
                  <p className="text-xs text-slate-500">
                    {user?.role || "USER"}
                  </p>
                </div>
              </MenuItem>
              {user?.role === "SYSADMIN" && (
                <MenuItem
                  onClick={() => {
                    navigate("/admin");
                    setUserAnchor(null);
                  }}
                  sx={{ gap: 2, py: 1.5 }}
                >
                  <ShieldCheck size={20} />
                  <span className="font-semibold">Trang Quản trị</span>
                </MenuItem>
              )}

              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  setProfileDialogOpen(true);
                }}
                sx={{ gap: 2, py: 1.5 }}
              >
                <UserRound size={20} />
                <span className="font-semibold">Thông tin tài khoản</span>
              </MenuItem>

              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  setChangePasswordDialogOpen(true);
                }}
                sx={{ gap: 2, py: 1.5 }}
              >
                <KeyRound size={20} />
                <span className="font-semibold">Đổi mật khẩu</span>
              </MenuItem>

              <MenuItem
                onClick={() => {
                  setUserAnchor(null);
                  setBackgroundModalOpen(true);
                }}
                sx={{ gap: 2, py: 1.5 }}
              >
                <Image size={20} />
                <span className="font-semibold">Nền ứng dụng</span>
              </MenuItem>

              <MenuItem
                onClick={handleLogout}
                sx={{ gap: 2, py: 1.5, color: "error.main" }}
              >
                <LogOut size={20} />
                <span className="font-semibold">Đăng xuất</span>
              </MenuItem>
            </MuiMenu>
          </div>
        </header>
        <div className="px-5 pb-8 sm:px-8">
          <Outlet />
        </div>
      </main>
      <BackgroundModal
        open={backgroundModalOpen}
        onClose={() => setBackgroundModalOpen(false)}
      />
      <ProfileDialog
        open={profileDialogOpen}
        onClose={() => setProfileDialogOpen(false)}
        onLoaded={updateSessionUser}
        onSaved={updateSessionUser}
      />
      <ChangePasswordDialog
        open={changePasswordDialogOpen}
        onClose={() => setChangePasswordDialogOpen(false)}
        onPasswordChanged={handleLogout}
      />
    </div>
  );
}
