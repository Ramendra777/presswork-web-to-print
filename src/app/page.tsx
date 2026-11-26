import { getDb, listDivisions, listProducts } from "@/db";
import { StorefrontClient } from "@/components/storefront/StorefrontClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const divisions = await listDivisions(false);
  const products = await listProducts(undefined, false);
  const db = await getDb();
  const galleryRows = await db.all<Record<string, unknown>>(
    "SELECT * FROM gallery_items ORDER BY id ASC"
  );

  const gallery = galleryRows.map((g) => ({
    id: String(g.id),
    divisionSlug: String(g.division_slug),
    title: String(g.title),
    clientLabel: String(g.client_label),
    dimensionsLabel: String(g.dimensions_label),
    materialLabel: String(g.material_label),
    finishLabel: String(g.finish_label),
    dpiBleedLabel: String(g.dpi_bleed_label),
    svgArtwork: String(g.svg_artwork),
  }));

  return (
    <StorefrontClient divisions={divisions} products={products} gallery={gallery} />
  );
}
