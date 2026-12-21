import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, History } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import api from "../../api/api";
import { formatLogMessage, type ActivityLog } from "../../utils/activityLog";

const importActions = new Set(["Nhập kho", "Import kho"]);

type ProductSummary = {
  id: number;
  name: string;
  details?: { id: number; serialNumber?: string | null }[];
};

type RecentImport = {
  log: ActivityLog;
  productNames: string[];
  serialNumbers: string[];
};

function getLogDetails(detail?: string | null) {
  return Object.fromEntries(
    (detail || "").split(/\s+\|\s+/).flatMap((part) => {
      const separator = part.indexOf(":");
      if (separator < 0) return [];
      return [[part.slice(0, separator).trim(), part.slice(separator + 1).trim()]];
    }),
  );
}

function parseIdList(value?: string) {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is number => Number.isInteger(id))
      : [];
  } catch {
    return [];
  }
}

function parseStringList(value?: string) {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export default function DashboardRecentImports() {
  const [logs, setLogs] = useState<RecentImport[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<ActivityLog[]>("/logs"),
      api.get<ProductSummary[]>("/products"),
    ])
      .then(([logsResponse, productsResponse]) => {
        if (!active) return;

        const productNames = new Map(
          productsResponse.data.map((product) => [product.id, product.name]),
        );
        const detailProductNames = new Map(
          productsResponse.data.flatMap((product) =>
            (product.details || []).map(
              (detail) =>
                [
                  detail.id,
                  { name: product.name, serialNumber: detail.serialNumber },
                ] as const,
            ),
          ),
        );
        const recentImports = logsResponse.data
          .filter((log) => importActions.has(log.action))
          .sort(
            (first, second) =>
              new Date(second.createdAt).getTime() -
              new Date(first.createdAt).getTime(),
          )
          .slice(0, 5)
          .map((log) => {
            const details = getLogDetails(log.detail);
            const names = new Set<string>();
            const serialNumbers = new Set<string>();
            const productId = Number(details.productId);
            if (Number.isInteger(productId)) {
              const name = productNames.get(productId);
              if (name) names.add(name);
              parseStringList(details.serialNumbers).forEach((serialNumber) =>
                serialNumbers.add(serialNumber),
              );
            }
            for (const id of parseIdList(details.createdIds)) {
              const productDetail = detailProductNames.get(id);
              if (!productDetail) continue;
              names.add(productDetail.name);
              if (productDetail.serialNumber) {
                serialNumbers.add(productDetail.serialNumber);
              }
            }
            return {
              log,
              productNames: [...names],
              serialNumbers: [...serialNumbers],
            };
          });
        setLogs(recentImports);
      })
      .catch(() => {
        if (active) toast.error("Không tải được lịch sử nhập kho");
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
          Lịch sử nhập kho gần đây
        </h2>
        <Link
          to="/logs"
          aria-label="Mở nhật ký hoạt động"
          title="Xem nhật ký hoạt động"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <ArrowUpRight size={18} />
        </Link>
      </div>

      <div className="min-h-[450px] rounded-xl border bg-white p-5 shadow-sm">
        {loading ? (
          <p className="text-sm text-slate-500">Đang tải lịch sử nhập kho...</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-slate-500">Chưa có lịch sử nhập kho.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {logs.map(({ log, productNames, serialNumbers }) => (
              <li key={log.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                  {log.action === "Import kho" ? (
                    <ArrowDownToLine size={18} />
                  ) : (
                    <History size={18} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-6 text-slate-700">
                    <strong className="font-semibold text-slate-900">
                      {log.username || log.user?.username || "Không rõ"}
                    </strong>{" "}
                    <span className="text-slate-900"> Đã {log.action} mới</span>{" "}
                    {productNames.length > 0 ? (
                      <strong className="font-semibold text-slate-900">
                        {productNames.join(", ")}
                      </strong>
                    ) : (
                      formatLogMessage(log)
                    )}
                  </p>
                  {serialNumbers.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      Số hiệu: {serialNumbers.join(", ")}
                    </p>
                  )}
                  <time
                    className="mt-1 block text-xs text-slate-500"
                    dateTime={log.createdAt}
                  >
                    {new Date(log.createdAt).toLocaleString("vi-VN")}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
