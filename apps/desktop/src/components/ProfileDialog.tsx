
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, UserRound, X } from "lucide-react";
import {
  Avatar,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { toast } from "sonner";
import api from "../api/api";

export type ProfileUser = {
  id: number;
  username: string;
  fullName: string;
  avatarUrl?: string | null;
  role: string;
  tenantId: number;
  mustChangePassword?: boolean;
};

type ProfileDialogProps = {
  open: boolean;
  onClose: () => void;
  onLoaded: (profile: ProfileUser) => void;
  onSaved: (profile: ProfileUser) => void;
};

export default function ProfileDialog({
  open,
  onClose,
  onLoaded,
  onSaved,
}: ProfileDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [fullName, setFullName] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (avatarPreview.startsWith("blob:")) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  useEffect(() => {
    if (!open) return;

    let active = true;
    setProfile(null);
    setLoading(true);

    api.get<ProfileUser>("/auth/profile")
      .then(({ data }) => {
        if (!active) return;
        setProfile(data);
        setFullName(data.fullName);
        setAvatarPreview(data.avatarUrl || "");
        setAvatarFile(null);
        setRemoveAvatar(false);
        onLoaded(data);
      })
      .catch((error: unknown) => {
        if (active) {
          toast.error(
            (error as { response?: { data?: { message?: string } } })
              .response?.data?.message || "Không thể tải Thông tin tài khoản",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, onLoaded]);

  function chooseAvatar(file?: File) {
    if (!file) return;

    if (
      !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)
    ) {
      toast.error("Ảnh đại diện phải là JPG, PNG, WebP hoặc AVIF");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ảnh đại diện không được lớn hơn 5 MB");
      return;
    }

    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    setRemoveAvatar(false);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = fullName.trim();

    if (!name) {
      toast.error("Vui lòng nhập tên hiển thị");
      return;
    }

    if (name.length > 150) {
      toast.error("Tên hiển thị không được vượt quá 150 ký tự");
      return;
    }

    setSaving(true);

    try {
      const formData = new FormData();
      formData.append("fullName", name);

      if (avatarFile) formData.append("avatar", avatarFile);
      if (removeAvatar) formData.append("removeAvatar", "true");

      const { data } = await api.patch<ProfileUser>(
        "/auth/profile",
        formData,
        {
          headers: { "Content-Type": "multipart/form-data" },
        },
      );

      onSaved(data);
      toast.success("Đã cập nhật Thông tin tài khoản");
      onClose();
    } catch (error: unknown) {
      toast.error(
        (error as { response?: { data?: { message?: string } } })
          .response?.data?.message || "Không thể cập nhật Thông tin tài khoản",
      );
    } finally {
      setSaving(false);
    }
  }

  function clearAvatar() {
    setAvatarFile(null);
    setAvatarPreview("");
    setRemoveAvatar(true);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="md"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            overflow: "hidden",
            maxHeight: "calc(100vh - 32px)",
          },
        },
      }}
    >
      <form onSubmit={save} className="flex min-h-0 flex-col overflow-hidden">
        {/* Header */}
        <DialogTitle className="flex items-center gap-2 border-b border-slate-100 px-6 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50">
            <UserRound size={19} className="text-blue-600" />
          </div>
          <span className="text-lg font-semibold text-slate-800">
            Thông tin tài khoản
          </span>
        </DialogTitle>

        <DialogContent
          className="!px-6 !py-5"
          sx={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto" }}
        >
          <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2">
            {/* Avatar section */}
            <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
              <Avatar
                src={avatarPreview || undefined}
                alt={fullName}
                sx={{
                  width: 100,
                  height: 100,
                  fontSize: 34,
                  bgcolor: "primary.main",
                  border: "4px solid white",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
                }}
              >
                {fullName.trim().charAt(0).toUpperCase()}
              </Avatar>

              <p className="mt-3 text-sm font-semibold text-slate-700">
                Ảnh đại diện
              </p>

              <p className="mt-1 text-xs text-slate-400">
                JPG, PNG, WebP hoặc AVIF · Tối đa 5 MB
              </p>

              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading || saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-50 disabled:opacity-50"
                >
                  <Camera size={16} />
                  Đổi ảnh đại diện
                </button>

                {avatarPreview && (
                  <button
                    type="button"
                    onClick={clearAvatar}
                    disabled={loading || saving}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    <X size={15} />
                    Xóa ảnh
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="hidden"
                onChange={(event) => {
                  chooseAvatar(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </div>

            {/* Profile fields */}
            <div className="flex flex-col gap-4">
              <div className="mb-1">
                <p className="text-sm font-semibold text-slate-800">
                  Thông tin tài khoản
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Chỉnh sửa tên hiển thị của tài khoản
                </p>
              </div>

              <TextField
                label="Tên hiển thị"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                fullWidth
                required
                disabled={loading || saving}
                slotProps={{
                  htmlInput: { maxLength: 150 },
                }}
              />

              <TextField
                label="Tên đăng nhập"
                value={profile?.username || ""}
                fullWidth
                disabled
              />

              <TextField
                label="Quyền tài khoản"
                value={profile?.role || ""}
                fullWidth
                disabled
              />

            </div>
          </div>
        </DialogContent>

        {/* Footer */}
        <DialogActions className="!px-6 !py-4 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Hủy
          </button>

          <button
            type="submit"
            disabled={loading || saving || !profile}
            className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
