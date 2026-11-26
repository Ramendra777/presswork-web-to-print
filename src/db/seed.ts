import { getDb } from "./index";

const db = getDb();
const counts = {
  users: (db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c,
  divisions: (db.prepare("SELECT COUNT(*) as c FROM divisions").get() as { c: number }).c,
  products: (db.prepare("SELECT COUNT(*) as c FROM products").get() as { c: number }).c,
  orders: (db.prepare("SELECT COUNT(*) as c FROM orders").get() as { c: number }).c,
  gallery: (db.prepare("SELECT COUNT(*) as c FROM gallery_items").get() as { c: number }).c,
};

console.log("[PRESSWORK Seed] Database ready:", counts);
