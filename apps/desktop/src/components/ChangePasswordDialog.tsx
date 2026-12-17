import { useEffect, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
} from "@mui/material";
import { toast } from "sonner";
import api from "../api/api";

type ChangePasswordDialogProps = {
  open: boolean;
  onClose: () => void;
  onPasswordChanged: () => void;
};

export default function ChangePasswordDialog({
  open,
  onClose,
  onPasswordChanged,
}: ChangePasswordDialogProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (newPassword.length < 8 || newPassword.length > 128) {
      toast.error("Mật khẩu mới phải có từ 8 đến 128 ký tự");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("Mật khẩu xác nhận không khớp");
      return;
    }

    setSaving(true);
    try {
      await api.post("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      toast.success("Đã đổi mật khẩu. Vui lòng đăng nhập lại.");
      onPasswordChanged();
    } catch (error: unknown) {
      toast.error(
        (error as { response?: { data?: { message?: string } } })
          .response?.data?.message || "Không thể đổi mật khẩu",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      maxWidth="sm"
      fullWidth
    >
      <form onSubmit={submit}>
        <DialogTitle className="flex items-center gap-2 border-b border-slate-100 px-6 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50">
            <KeyRound size={19} className="text-blue-600" />
          </div>
          <span className="text-lg font-semibold text-slate-800">
            Đổi mật khẩu
          </span>
        </DialogTitle>

        <DialogContent className="!px-6 !py-5">
          <p className="mb-5 text-sm text-slate-600">
            Sau khi đổi mật khẩu, bạn sẽ được đăng xuất và cần đăng nhập lại.
          </p>
          <div className="flex flex-col gap-4">
            <TextField
              label="Mật khẩu hiện tại"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              fullWidth
              required
              disabled={saving}
            />
            <TextField
              label="Mật khẩu mới"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              fullWidth
              required
              disabled={saving}
              slotProps={{ htmlInput: { minLength: 8, maxLength: 128 } }}
            />
            <TextField
              label="Nhập lại mật khẩu mới"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              fullWidth
              required
              disabled={saving}
              slotProps={{ htmlInput: { minLength: 8, maxLength: 128 } }}
            />
          </div>
        </DialogContent>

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
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            <KeyRound size={16} />
            {saving ? "Đang đổi mật khẩu..." : "Đổi mật khẩu"}
          </button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
