import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getProductByIdOrSlug } from "@/db";
import { calculatePricing, clampProductDimensions, resolveOrientedDimensions } from "@/lib/pricing";

const pricingSchema = z.object({
  productId: z.string().min(1),
  widthMm: z.number().positive(),
  heightMm: z.number().positive(),
  orientation: z.enum(["landscape", "portrait", "square"]),
  materialId: z.string().min(1),
  quantity: z.number().int().min(1).max(100000),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = pricingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid configuration parameters." }, { status: 400 });
    }

    const product = await getProductByIdOrSlug(parsed.data.productId);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const oriented = resolveOrientedDimensions(
      parsed.data.widthMm,
      parsed.data.heightMm,
      parsed.data.orientation
    );
    const clamped = clampProductDimensions(product, oriented.widthMm, oriented.heightMm);

    const config = {
      ...parsed.data,
      widthMm: clamped.widthMm,
      heightMm: clamped.heightMm,
    };

    const pricing = calculatePricing(product, config);
    return NextResponse.json({ config, pricing });
  } catch (err) {
    console.error("[Pricing POST]", err);
    return NextResponse.json({ error: "Failed to calculate price." }, { status: 500 });
  }
}
