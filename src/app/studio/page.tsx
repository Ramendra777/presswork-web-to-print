import { getDb, listProducts } from "@/db";
import { getSessionUserFromCookies } from "@/lib/auth";
import { PrintDesigner } from "@/components/designer/PrintDesigner";
import { DesignPayload, Orientation, ProductConfig } from "@/types";

export const dynamic = "force-dynamic";

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const products = await listProducts(undefined, false);
  const currentUser = await getSessionUserFromCookies();

  const productParam = typeof sp.product === "string" ? sp.product : undefined;
  const designId = typeof sp.designId === "string" ? sp.designId : undefined;

  let initialDesign: DesignPayload | null = null;
  let initialDesignName: string | undefined;
  let loadedConfig: ProductConfig | null = null;

  if (designId && currentUser) {
    const db = await getDb();
    const row =
      currentUser.role === "admin"
        ? await db.get<Record<string, unknown>>(
            "SELECT * FROM saved_designs WHERE id = ? LIMIT 1",
            designId
          )
        : await db.get<Record<string, unknown>>(
            "SELECT * FROM saved_designs WHERE id = ? AND user_id = ? LIMIT 1",
            designId,
            currentUser.id
          );

    if (row) {
      loadedConfig = JSON.parse(String(row.config_json));
      initialDesign = JSON.parse(String(row.design_json));
      initialDesignName = String(row.name);
    }
  }

  const wParam = typeof sp.w === "string" ? Number(sp.w) : undefined;
  const hParam = typeof sp.h === "string" ? Number(sp.h) : undefined;
  const qtyParam = typeof sp.qty === "string" ? Number(sp.qty) : undefined;
  const matParam = typeof sp.mat === "string" ? sp.mat : undefined;
  const oriParam =
    typeof sp.ori === "string" &&
    ["landscape", "portrait", "square"].includes(sp.ori)
      ? (sp.ori as Orientation)
      : undefined;

  return (
    <PrintDesigner
      products={products}
      initialProductSlug={loadedConfig?.productId ?? productParam}
      initialWidth={loadedConfig?.widthMm ?? wParam}
      initialHeight={loadedConfig?.heightMm ?? hParam}
      initialOrientation={loadedConfig?.orientation ?? oriParam}
      initialMaterialId={loadedConfig?.materialId ?? matParam}
      initialQuantity={loadedConfig?.quantity ?? qtyParam}
      initialDesign={initialDesign}
      initialDesignName={initialDesignName}
    />
  );
}
