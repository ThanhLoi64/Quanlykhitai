import { useState } from "react";
import { ExternalLink, KeyRound, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import api from "../api/api";

export default function AdminApiExplorer() {
  const [reloadKey, setReloadKey] = useState(0);
  const swaggerUrl = `${api.defaults.baseURL?.replace(/\/+$/, "")}/api`;

  async function copyAccessToken() {
    const token = localStorage.getItem("token");
    if (!token) {
      toast.error("Không tìm thấy token đăng nhập");
      return;
    }

    try {
      await navigator.clipboard.writeText(token);
      toast.success("Đã sao chép token. Dán token vào nút Authorize của Swagger.");
    } catch {
      toast.error("Không thể sao chép token vào clipboard");
    }
  }

  return (
    <div className="space-y-4 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">API Explorer</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Tìm kiếm và gọi API qua Swagger. Các thao tác ghi hoặc xóa sẽ tác động
            trực tiếp lên dữ liệu thật; hãy kiểm tra endpoint và nội dung gửi trước
            khi thực hiện.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={copyAccessToken}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <KeyRound size={16} />
            Sao chép token
          </button>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={16} />
            Tải lại
          </button>
          <a
            href={swaggerUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md bg-cyan-700 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-800"
          >
            <ExternalLink size={16} />
            Mở riêng Swagger
          </a>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <iframe
          key={reloadKey}
          title="Swagger API Explorer"
          src={swaggerUrl}
          className="h-[calc(100vh-15rem)] min-h-[600px] w-full border-0"
        />
      </div>
      <p className="text-xs text-slate-500">
        Để gọi endpoint cần đăng nhập, bấm <strong>Authorize</strong> trong Swagger,
        sau đó dán token đã sao chép (không cần thêm tiền tố “Bearer”).
      </p>
    </div>
  );
}
