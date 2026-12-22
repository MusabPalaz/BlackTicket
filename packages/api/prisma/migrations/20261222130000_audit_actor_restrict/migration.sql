-- ON DELETE SET NULL would rewrite the trail, which the rule against UPDATE on
-- "audit_log" does not allow: PostgreSQL then refused to delete any account at
-- all, including ones the trail never mentions. RESTRICT says what is meant —
-- an account that appears in the trail stays, so an entry can always name who
-- did it — and lets the others go.
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_actorId_fkey";
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
