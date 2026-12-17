import { useEffect, useRef, useState } from "react";
import { Check, Image as ImageIcon } from "lucide-react";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@mui/material";
import { toast } from "sonner";
import { backgroundPresets, useColorMode } from "../theme/ColorMode";

type BackgroundModalProps = {
  open: boolean;
  onClose: () => void;
};

export default function BackgroundModal({ open, onClose }: BackgroundModalProps) {
  const { backgroundId, setBackground } = useColorMode();
  const [selectedId, setSelectedId] = useState(backgroundId);
  const [selectedUrl, setSelectedUrl] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setSelectedId(backgroundId);
      setSelectedUrl(
        backgroundId === "custom"
          ? localStorage.getItem("appCustomBackgroundUrl") || ""
          : "",
      );
    }
  }, [open, backgroundId]);

  const selected = selectedId === "custom"
    ? { id: "custom", name: "Ảnh từ máy", url: selectedUrl }
    : backgroundPresets.find((preset) => preset.id === selectedId)
    || backgroundPresets[0];

  function applyBackground() {
    if (selectedId === "custom" && !selectedUrl) {
      toast.info("Vui lòng chọn ảnh từ máy");
      return;
    }
    setBackground(selected.id, selected.url);
    toast.success("Đã lưu nền ứng dụng");
    onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle className="flex items-center gap-2">
        <ImageIcon size={20} className="text-blue-600" />
        Chọn nền ứng dụng
      </DialogTitle>
      <DialogContent>
        <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="space-y-2">
            {backgroundPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedId(preset.id)}
                className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition ${
                  selectedId === preset.id
                    ? "border-blue-600 bg-blue-50 text-blue-700"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                {preset.url ? (
                  <span
                    className="h-10 w-12 shrink-0 rounded-md bg-cover bg-center"
                    style={{ backgroundImage: `url("${preset.url}")` }}
                  />
                ) : (
                  <span className="h-10 w-12 shrink-0 rounded-md border border-slate-200 bg-slate-100" />
                )}
                <span className="min-w-0 flex-1 truncate font-semibold">{preset.name}</span>
                {selectedId === preset.id && <Check size={17} />}
              </button>
            ))}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition ${
                selectedId === "custom"
                  ? "border-blue-600 bg-blue-50 text-blue-700"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <span className="h-10 w-12 shrink-0 rounded-md border border-dashed border-slate-300 bg-slate-50" />
              <span className="min-w-0 flex-1 font-semibold">Thêm ảnh từ máy</span>
              {selectedId === "custom" && <Check size={17} />}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > 2 * 1024 * 1024) {
                  toast.error("Ảnh nền phải nhỏ hơn 2 MB");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  setSelectedId("custom");
                  setSelectedUrl(String(reader.result || ""));
                };
                reader.readAsDataURL(file);
              }}
            />
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-slate-700">Xem trước</p>
            <div
              className="relative h-[280px] overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-300 bg-cover bg-right"
              style={selected.url ? { backgroundImage: `url("${selected.url}")` } : undefined}
            >
              {selected.url && (
                <div className="absolute inset-0 bg-slate-950/10" />
              )}
              <div className="absolute bottom-4 left-4 rounded-lg bg-white/90 px-4 py-3 shadow-lg">
                <p className="text-sm font-bold text-slate-900">QUẢN LÝ VKTB - KT - ĐD</p>
                <p className="mt-1 text-xs text-slate-600">Nền ứng dụng đã chọn</p>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
      <DialogActions className="px-6 pb-5">
        <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 text-sm">
          Hủy
        </button>
        <button type="button" onClick={applyBackground} className="rounded-lg bg-blue-600 px-5 py-2 text-sm text-white">
          Áp dụng
        </button>
      </DialogActions>
    </Dialog>
  );
}
