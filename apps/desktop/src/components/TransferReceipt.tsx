import { Printer } from "lucide-react";

type TransferReceiptProps = {
  transfer: any;
  onClose: () => void;
};

function toVietnameseNumberText(value: number): string {
  const units = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const ones = value % 10;

  const convertUnderHundred = (n: number): string => {
    if (n < 10) return units[n];
    if (n < 20) {
      const teen = ["mười", "mười một", "mười hai", "mười ba", "mười bốn", "mười lăm", "mười sáu", "mười bảy", "mười tám", "mười chín"];
      return teen[n - 10];
    }
    const tensText = ["", "mười", "hai mươi", "ba mươi", "bốn mươi", "năm mươi", "sáu mươi", "bảy mươi", "tám mươi", "chín mươi"];
    const onesText = ones === 0 ? "" : ` ${units[ones]}`;
    return `${tensText[tens]}${onesText}`.trim();
  };

  if (value === 0) return "không";

  const hundredText = hundreds > 0 ? `${units[hundreds]} trăm` : "";
  const remainder = value % 100;
  const remainderText = remainder > 0 ? ` ${convertUnderHundred(remainder)}` : "";

  return `${hundredText}${remainderText}`.trim();
}

export default function TransferReceipt({ transfer, onClose }: TransferReceiptProps) {
  const createdAt = transfer.createdAt
    ? new Date(transfer.createdAt).toLocaleString("vi-VN")
    : "-";
  const status = transfer.status === "PENDING"
    ? "CHỜ PHÊ DUYỆT"
    : transfer.status === "PARTIAL"
      ? "HOÀN TẤT MỘT PHẦN"
      : transfer.status === "REJECTED"
        ? "ĐÃ TỪ CHỐI"
      : transfer.status;
  const items = Array.isArray(transfer.items) ? transfer.items : [transfer];
  const rejectionReason = items.find(
    (item: any) => item.status === "REJECTED" && item.note?.trim(),
  )?.note?.trim();
  const receiptNumber = transfer.batchId
    ? `PX-${transfer.batchId}`
    : `PX-${transfer.id ?? "-"}`;
  const fromWarehouses = [...new Set(
    items.map((item: any) => item.fromWarehouseName).filter(Boolean),
  )];
  const fromUnit = transfer.fromUsername || transfer.fromTenantName || "-";
  const toUnit = transfer.toUsername || transfer.toTenantName || "-";

  return (
    <div
      className="transfer-receipt-overlay fixed inset-0 z-60 flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4"
      onClick={onClose}
    >
      <div
        className="transfer-receipt-content relative max-h-[88vh] w-full max-w-[180mm] overflow-y-auto rounded-lg bg-white px-5 py-5 text-slate-900 shadow-2xl print:max-h-none print:overflow-visible print:shadow-none"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="absolute right-3 top-3 flex items-center gap-1 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
            aria-label="In phiếu xuất kho"
            title="In phiếu"
          >
            <Printer size={18} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100 hover:text-red-500"
            aria-label="Đóng phiếu xuất kho"
          >
            ✕
          </button>
        </div>

        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase">Cộng hòa xã hội chủ nghĩa Việt Nam</p>
          <p className="mt-1 text-[9px]">Độc lập - Tự do - Hạnh phúc</p>
          <div className="mx-auto mt-2 h-px w-20 bg-slate-800" />
          <h1 className="mt-4 text-xl font-bold uppercase">Phiếu xuất kho</h1>
          <p className="mt-1 text-[10px]">Số phiếu: {receiptNumber}</p>
          <p className="mt-1 text-[10px]">Ngày lập: {createdAt}</p>
        </div>

        <div className="mt-4 space-y-1 text-[10px] leading-4">
          <p><strong>Trạng thái:</strong> <span className="font-bold text-amber-600">{status}</span></p>
          <p><strong>Người lập:</strong> {transfer.fromUsername || "-"}</p>
        </div>

        {rejectionReason && (
          <div className="mt-3 space-y-1 rounded border border-red-300 bg-red-50 p-2 text-[10px] text-red-900">
            <p><strong>Lý do từ chối:</strong> {rejectionReason}</p>
          </div>
        )}

        <table className="mt-4 w-full border-collapse border border-slate-800 text-[9px]">
          <thead>
            <tr>
              <th className="border border-slate-800 px-1 py-2 text-center">STT</th>
              <th className="border border-slate-800 px-1 py-2 text-left">Tên Khí tài</th>
              <th className="border border-slate-800 px-1 py-2 text-left">Số hiệu / Lô</th>
              <th className="border border-slate-800 px-1 py-2 text-left">ĐVT</th>
              <th className="border border-slate-800 px-1 py-2 text-left">Phân cấp</th>
              <th className="border border-slate-800 px-1 py-2 text-center">Số lượng</th>
              <th className="border border-slate-800 px-1 py-2 text-left">Bằng chữ</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item: any, index: number) => {
              const quantity = Number(item.quantity || 1);
              const unit = item.ammunition?.unit || item.product?.unit || "-";
              const productName = item.product?.name || "-";
              const identifier = item.productDetail?.serialNumber
                ? `Số hiệu ${item.productDetail.serialNumber}`
                : item.ammunition?.batch
                  ? `Lô ${item.ammunition.batch}`
                  : "-";
              const classification =
                item.product?.classification || item.product?.category?.name || "-";
              return (
                <tr key={item.id}>
                  <td className="border border-slate-800 px-1 py-3 text-center align-top">{index + 1}</td>
                  <td className="border border-slate-800 px-1 py-3 align-top">{productName}</td>
                  <td className="border border-slate-800 px-1 py-3 align-top">{identifier}</td>
                  <td className="border border-slate-800 px-1 py-3 align-top">{unit}</td>
                  <td className="border border-slate-800 px-1 py-3 align-top">{classification}</td>
                  <td className="border border-slate-800 px-1 py-3 text-center align-top">{quantity}</td>
                  <td className="border border-slate-800 px-1 py-3 align-top">{toVietnameseNumberText(quantity)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-4 space-y-1 text-[10px]">
          <p><strong>Từ đơn vị:</strong> {fromUnit}</p>
          <p><strong>Đến đơn vị:</strong> {toUnit}</p>
          <p><strong>Kho xuất:</strong> {fromWarehouses.join(", ") || transfer.fromWarehouseName || "-"}</p>
          <p><strong>Kho nhập:</strong> {transfer.toWarehouseName || "-"}</p>
          <p><strong>Phê duyệt:</strong> {transfer.approvalUsername || "-"}</p>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 text-center text-[10px]">
          <div>
            <p className="font-bold">Người lập</p>
            <p className="mt-7">{transfer.fromUsername || ""}</p>
          </div>
          <div>
            <p className="font-bold">Phê duyệt</p>
            <p className="mt-7">{transfer.approvalUsername || ""}</p>
          </div>
          <div>
            <p className="font-bold">Người nhận</p>
            <p className="mt-7">{transfer.toUsername || ""}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
