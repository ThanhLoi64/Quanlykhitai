export type ProductDetailSearchResult = {
  id: number;
  recordType: "weapon" | "ammunition";
  product?: { name?: string | null; category?: { name?: string | null } | null } | null;
  serialNumber?: string | null;
  warehouse?: { name?: string | null } | null;
  status?: string;
  batch?: string;
  manufacturer?: string | null;
  quantity?: number;
  unit?: string;
  productionYear?: number;
  owner?: {
    fullName?: string | null;
    rank?: string | null;
    position?: string | null;
    department?: string | null;
  } | null;
  ownerName?: string | null;
  position?: string | null;
  registrations?: {
    registeredAt?: string;
    owner?: {
      fullName?: string | null;
      rank?: string | null;
      position?: string | null;
      department?: string | null;
    } | null;
  }[];
  militaryEquipment?: string | null;
  receivedDate?: string | null;
};
