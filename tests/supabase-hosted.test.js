import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../js/config.js";

describe("hosted supabase files", () => {
  it("keeps the browser config on the publishable key only", () => {
    assert.equal(SUPABASE_URL, "https://qgxkrqnospydujayjfiu.supabase.co");
    assert.match(SUPABASE_PUBLISHABLE_KEY, /^sb_publishable_/);
    const config = readFileSync("js/config.js", "utf8");
    assert.equal(config.includes("service_role"), false);
    assert.equal(config.includes("DEALER_ADMIN_TOKEN"), false);
  });

  it("enables RLS and blocks anon order reads in the migration", () => {
    const sql = readFileSync("supabase/migrations/0001_manning_init.sql", "utf8");
    assert.match(sql, /alter table public\.dealers enable row level security/);
    assert.match(sql, /alter table public\.dealer_zones enable row level security/);
    assert.match(sql, /alter table public\.order_requests enable row level security/);
    assert.match(sql, /grant select on table public\.public_ordering_zones to anon/);
    assert.equal(/create policy .*order_requests/i.test(sql), false);
    assert.equal(sql.includes("484-256-9190"), false);
  });
});
