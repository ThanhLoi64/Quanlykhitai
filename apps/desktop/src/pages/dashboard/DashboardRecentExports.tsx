import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { toast } from "sonner";
import api from "../../api/api";
import ExportHistoryTable from "../ExportHistoryTable";
import type { ExportTransfer } from "../exportHistory";
import { Link } from "react-router-dom";

export default function DashboardRecentExports() {
  const [transfers, setTransfers] = useState<ExportTransfer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get<ExportTransfer[]>("/inventory/transfer/outgoing")
      .then((response) => {
        if (active) setTransfers(response.data);
      })
      .catch(() => {
        if (active) toast.error("Không tải được lịch sử xuất kho");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-800">
          Lịch sử xuất kho gần đây
        </h2>
        <Link
          to="/exports"
          aria-label="Mở trang lịch sử xuất kho"
          title="Xem tất cả hồ sơ"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <ArrowUpRight size={18} />
        </Link>
      </div>
      {loading ? (
        <div className="rounded-xl border bg-white p-6 text-sm text-slate-500 shadow-sm">
          Đang tải lịch sử xuất kho...
        </div>
      ) : (
        <ExportHistoryTable transfers={transfers} />
      )}
    </section>
  );
}
