import { NextRequest, NextResponse } from "next/server";
import { getDb, listDivisions, listProducts } from "@/db";

export async function GET(req: NextRequest) {
  try {
    const division = req.nextUrl.searchParams.get("division") || undefined;
    const divisions = await listDivisions(false);
    const products = await listProducts(division, false);

    const db = await getDb();
    const galleryRows = division
      ? await db.all<Record<string, unknown>>(
          "SELECT * FROM gallery_items WHERE division_slug = ? ORDER BY id ASC",
          division
        )
      : await db.all<Record<string, unknown>>(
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

    return NextResponse.json({ divisions, products, gallery });
  } catch (err) {
    console.error("[Catalogue GET]", err);
    return NextResponse.json({ error: "Failed to load catalogue." }, { status: 500 });
  }
}
