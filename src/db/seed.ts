import { getDb } from "./index";

async function main() {
  const db = await getDb();
  const users = await db.get<{ c: number | string }>("SELECT COUNT(*) as c FROM users");
  const divisions = await db.get<{ c: number | string }>("SELECT COUNT(*) as c FROM divisions");
  const products = await db.get<{ c: number | string }>("SELECT COUNT(*) as c FROM products");
  const orders = await db.get<{ c: number | string }>("SELECT COUNT(*) as c FROM orders");
  const gallery = await db.get<{ c: number | string }>("SELECT COUNT(*) as c FROM gallery_items");

  console.log("[PRESSWORK Seed] Database ready:", {
    dialect: db.dialect,
    users: Number(users?.c ?? 0),
    divisions: Number(divisions?.c ?? 0),
    products: Number(products?.c ?? 0),
    orders: Number(orders?.c ?? 0),
    gallery: Number(gallery?.c ?? 0),
  });
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
