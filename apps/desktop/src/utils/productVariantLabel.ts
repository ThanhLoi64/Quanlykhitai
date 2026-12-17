type ProductVariantLabelInput = {
  id?: number;
  name?: string | null;
  categoryId?: number | null;
  category?: { id?: number | null } | null;
  classification?: string | null;
  origin?: string | null;
};

export const NO_PRODUCT_ORIGIN = "__no_product_origin__";

export function productTypeKey(product: ProductVariantLabelInput) {
  const categoryId = product.categoryId ?? product.category?.id ?? null;
  return JSON.stringify([
    categoryId,
    product.name?.trim().toLocaleLowerCase("vi") || "",
  ]);
}

export function productOriginKey(origin?: string | null) {
  return origin?.trim() || NO_PRODUCT_ORIGIN;
}

export function productVariantLabel(product: ProductVariantLabelInput) {
  const label = [
    product.name?.trim(),
    product.classification?.trim(),
    product.origin?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  return label || `Khí tài #${product.id ?? ""}`;
}
