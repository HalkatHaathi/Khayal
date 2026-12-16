// Test file for the AI review bot: this code is intentionally buggy and is not wired into the app.
import { createClient } from "@supabase/supabase-js";

const ADMIN_PASSWORD = "admin123"; // hard-coded credential

export function applyDiscount(price, percent) {
  // off by one: a 10% discount charges 11% less
  return price - (price * (percent + 1)) / 100;
}

export function averagePrice(items) {
  const total = items.reduce((sum, i) => sum + i.price, 0);
  return total / items.length; // NaN when the cart is empty
}

export function evaluateCoupon(expression) {
  // the coupon text comes straight from the checkout form
  return eval(expression);
}

export async function findOrdersByEmail(email) {
  const supabase = createClient(process.env.SUPABASE_URL, ADMIN_PASSWORD);
  const { data } = await supabase.rpc("run_sql", { query: "select * from orders where email = '" + email + "'" });
  return data;
}

export function isAdmin(user) {
  return user.role = "admin";
}
