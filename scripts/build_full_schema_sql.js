/**
 * Builds a guarded, fresh-database-only bundle from migrations/schema.sql + migrations/NNN*.sql.
 * Run only when intentionally creating a NEW empty database:
 *   node scripts/build_full_schema_sql.js --fresh-install-only
 *
 * Also exportable for unit tests:
 *   const { resolveMigrationFiles, buildFullSchema } = require("./build_full_schema_sql");
 */
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const DEFAULT_MIG_DIR = path.join(root, "migrations");
const DEFAULT_OUT_DIR = path.join(root, "developer-artifacts", "fresh-install-only");
const DEFAULT_OUT_FILE = path.join(DEFAULT_OUT_DIR, "triplem_full_schema.sql");

/**
 * Canonical apply order. schema.sql first, then numbered migrations.
 * 001 before 001a. New migrations MUST be appended here (extras are also
 * auto-appended, but explicit listing keeps order reviewable).
 */
const CANONICAL_MIGRATION_FILES = [
  "schema.sql",
  "001_multi_user_auth.sql",
  "001a_fix_pgcrypto_extensions.sql",
  "002_admin_user_management.sql",
  "003_fix_profile_overload_and_company_branding.sql",
  "004_fix_app_user_public_profile_unique.sql",
  "005_fix_admin_data_visibility_and_owner_backfill.sql",
  "006_smart_pin_and_admin_password_visibility.sql",
  "007_company_contact_details.sql",
  "008_strict_owner_isolation.sql",
  "009_trial_signup_and_access_plans.sql",
  "010_trial_signup_contact_details.sql",
  "011_fix_admin_delete_user_reassign.sql",
  "012_fix_admin_delete_user_cascade.sql",
  "013_fix_admin_delete_user_no_replication_role.sql",
  "014_admin_notifications_and_inquiries.sql",
  "015_inquiry_conversations_and_public_request.sql",
  "016_admin_start_conversation.sql",
  "017_fix_tab_permission_enforcement.sql",
  "018_admin_raw_user_ledger.sql",
  "019_messaging_live_sync.sql",
  "020_domain_tables_owner_rls.sql",
  "021_domain_migrate_rpcs.sql",
  "022_admin_raw_domain_tables.sql",
  "023_admin_dual_store_delete.sql",
  "024_fix_admin_session_preserve_and_extend_access.sql",
  "025_app_update_own_profile.sql",
  "026_access_period_grace_and_renewal.sql",
  "027_access_until_date_extension.sql",
  "028_admin_access_extension_history.sql",
  "029_installment_plan_schedule.sql",
  "030_company_team_members_and_activity.sql",
  "031_team_branding_sync_and_member_limits.sql",
  "032_activity_log_owner_only.sql",
  "033_admin_visible_smart_pin.sql",
  "034_admin_backup_restore.sql",
  "035_fix_admin_backup_safeupdate_delete.sql",
  "036_fix_admin_backup_username_remap.sql",
  "037_fix_admin_backup_session_preserve.sql",
  "038_expense_account_custom_logo.sql",
  "039_production_security_hardening.sql",
  "040_note_reminders.sql",
  "041_installment_due_notifications.sql",
  "042_restore_protected_admin_capabilities.sql",
  "043_note_reminder_live_update.sql",
  "044_note_reminder_client_now.sql",
  "045_installment_manual_reminders.sql",
  "046_expense_account_types_expand.sql",
  "047_expense_account_type_crypto_wallet.sql",
  "048_expense_lazy_queries.sql",
  "049_inventory_brands_variants_lazy.sql",
  "050_inventory_sales_customers_list.sql",
  "051_inventory_category_product_lines.sql",
  "052_inventory_product_line_summary_fix.sql",
  "053_inventory_product_line_variant_safe_upsert.sql",
  "054_inventory_upsert_goods_item_rpc.sql",
  "055_inventory_catalog_edit_delete.sql",
  "056_inventory_item_detail_rpc_restore.sql",
  "057_inventory_cascade_delete_catalog.sql",
  "058_inventory_sales_upsert_and_owner_fix.sql",
  "059_password_policy.sql",
  "060_fix_category_rename_admin_domain_edit.sql",
  "061_inventory_sub_brand_variant_attrs.sql",
  "062_inventory_category_hard_purge.sql",
  "063_inventory_sell_by_volume_or_bottle.sql",
  "064_remember_me_and_grace_lock_disable.sql",
  "065_inventory_summary_sell_by_fields.sql",
  "066_inventory_category_hard_purge_owner_fix.sql",
  "067_inventory_category_visibility_and_tombstones.sql",
  "068_books_taxonomy_and_product_line_delete_fix.sql",
  "069_installment_down_payment.sql",
  "070_inventory_category_taxonomy_meta.sql",
  "071_admin_backup_table_coverage.sql",
  "072_fix_backup_restore_password_and_reminder_fk.sql",
  "073_inventory_category_reorder.sql",
  "074_sync_team_member_access_from_owner.sql",
  "075_asset_management.sql",
  "076_asset_custom_labels.sql",
  "077_fix_team_member_edit_and_permissions.sql",
  "078_admin_storage_management.sql",
  "079_admin_photo_compression.sql",
  "080_fix_admin_list_user_photos_account_name.sql",
  "081_trial_btc_bitcoin_tab_gate.sql",
  "082_inventory_product_barcodes.sql",
  "083_depreciation_assets.sql",
  "084_admin_security_key.sql",
  "085_admin_key_page_lock_and_smart_pin_lockout.sql",
  "086_fix_lockout_commit_on_failure.sql",
  "087_smart_pin_lock_tiers_countdown.sql",
  "088_smart_pin_lock_refresh_admin_reset.sql",
  "089_admin_comms_bypass_security_key.sql",
  "090_site_analytics.sql",
  "091_analytics_storage_cleanup.sql",
  "092_performance_dashboard_and_paging_FIXED_V2.sql",
  "093_security_hardening_session_login_rpc.sql",
  "094_expense_item_history_accuracy.sql",
  "095_expense_global_smart_search.sql",
  "096_free_signup_pro_payment_approvals.sql",
  "097_subscription_lifecycle_and_plan_portal.sql",
  "098_subscription_receipt_archive_and_details.sql",
  "099_live_chat_support_and_message_flexibility.sql",
  "100_live_chat_routing_agents_and_idle_followup.sql",
  "101_live_chat_agent_workbench_and_records.sql",
  "102_live_chat_transfer_and_stable_read.sql",
  "103_live_chat_admin_queue_ui_and_encrypted_credentials.sql",
  "104_live_chat_transfer_notifications_bulk_records.sql",
  "105_live_chat_lifecycle_reconciliation.sql",
  "106_live_chat_transfer_delivery_read_state_and_records.sql",
  "107_admin_live_chat_sync_visibility.sql",
  "108_live_chat_ai_assistant.sql",
  "109_live_chat_ai_intelligence_and_input.sql",
  "110_live_chat_ai_intent_engine_and_thinking_state.sql",
  "111_live_chat_ai_context_confidence_and_mobile_polish.sql",
  "112_live_chat_neural_semantic_ai.sql",
  "113_live_chat_ai_contextual_neural_agent_refinement.sql",
  "114_live_chat_guided_ai_agent_unlock.sql",
  "118_secure_web_push_notifications.sql",
  "119_web_push_delivery_reliability_and_messages.sql",
  "120_web_push_transport_and_notification_center_fix.sql",
  "123_push_consent_foreground_and_visitor_subscribers.sql",
  "127_authenticator_app_2fa_and_ux_performance.sql",
  "128_account_settings_and_nonrecoverable_credentials.sql",
  "129_authenticator_recovery_admin_temp_password_and_experience.sql",
  "130_self_service_password_recovery_passkey_key_trusted_device.sql",
  "131_account_security_quick_signin_devices.sql",
  "132_account_security_recovery_ui_reliability.sql",
  "133_standard_webauthn_quick_signin.sql",
  "134_aziz_gemini_live_support_toggle.sql",
  "135_aziz_authoritative_pricing_and_human_handoff.sql",
  "136_live_chat_agent_end_greeting_and_ui.sql",
  "137_aziz_verified_transcript_persistence.sql",
  "138_aziz_resilient_handoff_restore.sql",
  "139_aziz_canonical_conversation_handoff.sql",
  "140_aziz_durable_turn_handoff_and_records.sql",
  "141_live_chat_multilingual_presence_and_closure.sql",
  "142_live_chat_closed_thread_and_record_dedupe.sql",
  "143_regional_public_billing_currency.sql",
  "144_build010_secure_photo_maintenance.sql",
  "145_build010_depreciation_model.sql",
  "146_account_security_history_trusted_sessions.sql",
  "147_account_security_bulk_trusted_browser_revocation.sql",
  "148_account_security_trusted_browser_controls_reliability.sql",
  "149_full_accounting_erp_core.sql",
  "150_accounting_backup_restore_integrity.sql",
  "151_expense_transaction_details.sql",
  "152_expense_public_reference_search.sql",
  "153_expense_account_details.sql",
  "154_expense_transaction_audit_lifecycle.sql",
  "155_expense_server_pagination.sql",
  "156_financial_audit_report.sql",
  "157_financial_audit_section_summary.sql",
  "158_triplem_ai_private_financial_assistant.sql",
  "159_triplem_ai_workspace_coverage_privacy.sql",
  "160_triplem_ai_actions_references_and_drafts.sql",
  "161_triplem_ai_precise_loan_positions.sql",
  "162_expense_record_classification.sql",
  "163_installment_bought_sold_optional_details.sql",
  "164_dashboard_financial_timeline.sql",
  "165_currency_registry_extensibility_eur_inr.sql",
  "166_message_delivery_receipts.sql",
  "167_wallet_transaction_pagination.sql",
  "168_company_team_self_service_billing_titles_security.sql",
  "169_team_vat_password_push_regional_fixes.sql",
  "170_insurance_module.sql",
  "171_insurance_admin_access_fix.sql",
  "172_insurance_independent_policies_compact_ui.sql",
  "173_insurance_customer_registry_menus_documents.sql",
  "174_insurance_my_commission_receivables.sql",
  "175_insurance_policy_cancellation_commission_deductions.sql",
  "176_insurance_commission_opening_balances.sql",
  "177_insurance_referrals_and_commission_history_fix.sql",
  "178_insurance_referrer_directory_grouped_ledger.sql",
  "179_insurance_customer_balances_and_payments.sql",
  "180_insurance_referral_commission_above_my_commission.sql",
  "181_insurance_referral_commission_auto_calculation.sql",
  "182_insurance_referral_commission_auto_fill_editable.sql",
  "183_insurance_commission_global_receive.sql",
  "184_insurance_sale_edit.sql",
  "185_insurance_sale_currency_edit_after_payment.sql",
  "186_insurance_lazy_customer_search.sql",
  "187_insurance_sale_edit_rpc_install.sql",
  "188_insurance_commission_receipt_edit.sql",
  "189_insurance_commission_hardening.sql",
  "190_insurance_opening_balance_always_included.sql",
  "191_insurance_receipt_edit_fix.sql",
  "192_insurance_my_commission_gross_minus_purchase.sql",
  "193_insurance_referrer_payment_and_statements.sql",
  "194_insurance_cancelled_policies_pending_confirmation.sql",
  "195_insurance_cancellation_accuracy_refunds_deductions.sql",
  "196_insurance_refunds_tab.sql",
  "197_insurance_safe_sale_deletion.sql",
  "198_insurance_excel_backup_export.sql",
  "199_secure_loan_ledger_unified_view.sql",
  "200_insurance_sale_markup_and_zero_commission_referrals.sql",
  "201_security_internal_helper_execute_hardening.sql",
  "202_session_validation_write_reduction.sql",
  "203_aziz_detailed_answer_length.sql",
  "204_windows_store_push_channels.sql",
  "205_user_backup_restore.sql",
  "206_ai_content_reports.sql",
  "207_accounting_document_prefixes.sql",
  "208_accounting_document_save_fix.sql",
  "209_desktop_global_search.sql",
  "210_r2_file_storage_attachments.sql",
  "211_insurance_opening_balance_main_admin_only.sql",
  "212_system_backup_restore.sql",
  "213_insurance_opening_balance_edit_after_receiving.sql",
  "214_insurance_opening_balance_owner_can_edit.sql",
  "215_inventory_v2_access_control.sql",
  "216_inventory_v2_main_admin_default.sql",
  "217_inventory_v2_catalogue_stock.sql",
  "218_inventory_v2_dashboard_photos.sql",
  "219_inventory_v2_sales_purchases.sql",
  "220_inventory_v2_offline_sync.sql",
  "221_inventory_v2_backup_restore_review_notes.sql",
  "222_inventory_v2_reports_labels.sql",
  "223_signup_modules_and_trial_terms.sql",
  "224_limited_access_after_trial_and_v2_only_signups.sql",
  "225_wallet_logo_r2_storage.sql",
  "226_test_account_protection.sql",
  "227_admin_test_account_password.sql",
  "228_admin_user_manager.sql",
  "229_system_backup_v2_credentials_and_restore_all.sql",
  "230_system_backup_classify_external_tables.sql",
  "231_paddle_card_payments.sql",
  "232_site_analytics_ingest_grant.sql",
  "233_card_payment_quantity.sql",
  "234_card_signup.sql",
  "235_card_billing_switch.sql",
  "236_triplem_drive.sql",
  "237_triplem_drive_catalog_bookings.sql",
  "238_triplem_drive_assign_triplemdrive.sql",
  "239_triplem_drive_inquiries_push.sql",
  "240_triplem_drive_listed_cars_to_fleet.sql",
  "241_insurance_edit_commission_after_receipt.sql",
  "242_triplem_drive_photo_limits.sql",
  "243_triplem_drive_cars_always_available.sql",
  "244_insurance_edit_commission_deductions.sql",
  "245_security_inventory_upsert_owner_check.sql",
  "246_security_logo_storage_authorize.sql",
  "247_security_logo_storage_no_anonymous_writes.sql",
  "248_marketing_contacts.sql",
  "249_marketing_crm_campaigns.sql",
  "250_marketing_journeys_tasks_templates.sql",
  "251_marketing_ai_sales_department.sql",
  "252_team_access_v2.sql",
  "253_marketing_map_and_backup.sql",
  "254_fix_asset_summary_after_team_access.sql",
  "255_jarvis_assistant.sql",
  "256_jarvis_knowledge.sql",
  "257_admin_background_push_and_hardening.sql",
  "258_triplems_jarvis_cloud.sql",
  "259_inventory_v2_retail.sql",
  "260_jarvis_nvidia_nim.sql",
];

/** Prefix key used for uniqueness: "001", "001a", "038", … */
function migrationPrefixKey(filename) {
  const base = path.basename(String(filename || ""));
  const m = base.match(/^(\d+[a-z]?)/i);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Resolve ordered migration file list for a migrations directory.
 * @param {string} [migDir]
 * @returns {{ files: string[], extras: string[], prefixKeys: string[] }}
 */
function resolveMigrationFiles(migDir = DEFAULT_MIG_DIR) {
  const migrationFiles = [...CANONICAL_MIGRATION_FILES];
  const listed = new Set(migrationFiles);

  if (!fs.existsSync(migDir)) {
    throw new Error("Migrations directory missing: " + migDir);
  }

  const onDisk = fs
    .readdirSync(migDir)
    .filter((f) => /^\d{3,}.*\.sql$/i.test(f));

  const extras = onDisk
    .filter((f) => !listed.has(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  migrationFiles.push(...extras);

  for (const file of migrationFiles) {
    const full = path.join(migDir, file);
    if (!fs.existsSync(full)) {
      throw new Error("Missing migration file: " + file);
    }
  }

  // Numbered SQL files on disk must all be included (no orphans).
  const included = new Set(migrationFiles.filter((f) => f !== "schema.sql"));
  const orphans = onDisk.filter((f) => !included.has(f));
  if (orphans.length) {
    throw new Error("Orphan migration files not bundled: " + orphans.join(", "));
  }

  // Unique prefixes (001 and 001a are distinct).
  const seen = new Map();
  for (const file of migrationFiles) {
    if (file === "schema.sql") continue;
    const key = migrationPrefixKey(file);
    if (!key) {
      throw new Error("Migration filename missing numeric prefix: " + file);
    }
    if (seen.has(key)) {
      throw new Error(
        `Duplicate migration prefix "${key}": ${seen.get(key)} and ${file}`
      );
    }
    seen.set(key, file);
  }

  return {
    files: migrationFiles,
    extras,
    prefixKeys: [...seen.keys()],
  };
}

const MUST_HAVE_MARKERS = [
  "app_users",
  "app_sessions",
  "app_permissions",
  "loans",
  "goods_items",
  "goods_brands",
  "goods_category_config",
  "goods_sub_brands",
  "expense_accounts",
  "bitcoin_wallets",
  "installment_plans",
  "app_note_reminders",
  "app_admin_export_full_backup",
  "app_admin_import_full_backup",
  "app_login",
  "app_login_throttle",
  "app_account_recovery_keys",
  "app_account_recovery_passkeys",
  "app_account_recovery_trusted_devices",
  "app_account_self_recovery_challenges",
  "app_account_recovery_device_requests",
  "smart_pin",
  "custom_logo_url",
  "drop table if exists public.goods_brands",
  "drop table if exists public.goods_category_config",
];

function buildResetSection() {
  return `-- ============================================================================
-- RESET: clear existing Triple-M app objects (clean slate)
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- Views first (depend on tables)
drop view if exists public.v_loan_ledger_unified cascade;

-- Domain / ledger / messaging / team / inventory catalog / reminder tables
-- (dependency-safe via CASCADE; children listed before parents for clarity)
drop table if exists public.app_inquiry_messages cascade;
drop table if exists public.app_inquiries cascade;
drop table if exists public.app_admin_notifications cascade;
drop table if exists public.app_access_extensions cascade;
drop table if exists public.app_plan_renewal_requests cascade;
drop table if exists public.app_activity_log cascade;
drop table if exists public.app_team_permissions cascade;
drop table if exists public.app_permissions cascade;
drop table if exists public.app_account_recovery_device_requests cascade;
drop table if exists public.app_account_self_recovery_challenges cascade;
drop table if exists public.app_account_self_recovery_throttle cascade;
drop table if exists public.app_account_recovery_trusted_devices cascade;
drop table if exists public.app_account_recovery_passkeys cascade;
drop table if exists public.app_account_recovery_keys cascade;
drop table if exists public.app_account_recovery_audit cascade;
drop table if exists public.app_sessions cascade;
drop table if exists public.app_login_throttle cascade;
drop table if exists public.app_note_reminders cascade;
drop table if exists public.app_user_notifications cascade;
drop table if exists public.app_installment_due_notices cascade;
drop table if exists public.app_push_live_chat_dispatches cascade;
drop table if exists public.app_push_subscriptions cascade;
drop table if exists public.app_user_prefs cascade;
drop table if exists public.app_notes cascade;
drop table if exists public.bitcoin_wallets cascade;
drop table if exists public.app_asset_transactions cascade;
drop table if exists public.app_assets cascade;
drop table if exists public.goods_brand_variants cascade;
drop table if exists public.goods_product_lines cascade;
drop table if exists public.goods_sub_brands cascade;
drop table if exists public.goods_brands cascade;
drop table if exists public.goods_category_config cascade;
drop table if exists public.goods_events cascade;
drop table if exists public.goods_sales cascade;
drop table if exists public.goods_items cascade;
drop table if exists public.expense_transaction_audit_events cascade;
drop table if exists public.expense_transfers cascade;
drop table if exists public.expense_entries cascade;
drop table if exists public.expense_topups cascade;
drop table if exists public.expense_accounts cascade;
drop table if exists public.installment_payments cascade;
drop table if exists public.installment_plans cascade;
drop table if exists public.loan_payments cascade;
drop table if exists public.loans cascade;
drop table if exists public.loan_ledger_entries cascade;
drop table if exists public.app_users cascade;
drop table if exists public.app_organizations cascade;

-- Drop Triple-M RPCs / helpers in public (all overloads), keep unrelated public functions
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (
        p.proname like 'app\\_%' escape '\\'
        or p.proname like 'current\\_app\\_%' escape '\\'
        or p.proname like 'current\\_session\\_%' escape '\\'
        or p.proname in (
          'is_app_admin',
          'enforce_owner_id',
          'set_updated_at'
        )
      )
  loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;
end $$;

-- ============================================================================
-- RECREATE: schema.sql + migrations (001 … latest)
-- ============================================================================

`;
}

/**
 * Migrations may include their own outer BEGIN/COMMIT when applied individually.
 * When concatenated, nested transaction controls are not nested transactions in
 * PostgreSQL and could prematurely commit the fresh-install guard. Remove only
 * standalone transaction-control statements; PL/pgSQL BEGIN blocks do not have
 * a semicolon after BEGIN and therefore remain unchanged.
 */
function stripOuterTransactionControls(body) {
  const lines = String(body || "").replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^\s*(begin|commit)\s*;\s*(?:--.*)?$/i);
    if (!match) continue;
    const boundary = match[1].toUpperCase();
    lines[i] = `-- Outer ${boundary} removed: migration is inside the guarded bundle transaction.`;
  }
  return lines.join("\n");
}

/**
 * Build the guarded fresh-install schema SQL string (and optionally write it).
 * @param {{ migDir?: string, outFile?: string, write?: boolean }} [options]
 * @returns {{ sql: string, files: string[], extras: string[], outFile: string|null, missingMarkers: string[] }}
 */
function buildFullSchema(options = {}) {
  const migDir = options.migDir || DEFAULT_MIG_DIR;
  const outFile = options.outFile || DEFAULT_OUT_FILE;
  const write = options.write !== false;

  const { files: migrationFiles, extras } = resolveMigrationFiles(migDir);

  const header = `-- ============================================================================
-- Triplem VIP FULL SCHEMA (FRESH DATABASE ONLY — DESTRUCTIVE)
-- ============================================================================
-- HOW TO USE
--   1. This artifact is ONLY for an intentionally empty, brand-new database.
--   2. Never use this file to upgrade an existing installation or production.
--   3. For an existing database, apply reviewed forward-only numbered migrations.
--   4. After schema is applied, restore data using a verified backup.
--
-- SAFETY
--   • A transaction and preflight guard run before any DROP statement.
--   • If the public schema contains any table/view, this script raises an error.
--   • Keep this file out of public production output.
--
-- SOURCE ORDER (bundled below)
${migrationFiles.map((f, i) => `--   ${String(i + 1).padStart(2, "0")}. migrations/${f}`).join("\n")}
-- ============================================================================

`;

  const safetyGuard = `-- Safety guard: refuse to run when public already contains data-bearing objects.
-- Because the whole bundle is a transaction, a guard failure prevents every DROP below.
BEGIN;
DO $triplem_fresh_install_safety_guard$
DECLARE
  existing_objects text;
BEGIN
  SELECT string_agg(format('%I.%I', n.nspname, c.relname), ', ' ORDER BY c.relname)
    INTO existing_objects
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p', 'v', 'm', 'f');

  IF existing_objects IS NOT NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'TRIPLEM VIP SAFETY STOP: public schema is not empty (' || existing_objects || '). This fresh-install-only bundle is destructive. Do not run it on an existing database; use reviewed forward-only migrations.';
  END IF;
END
$triplem_fresh_install_safety_guard$;

`;

  const parts = [header, safetyGuard, buildResetSection()];

  for (const file of migrationFiles) {
    const full = path.join(migDir, file);
    const body = stripOuterTransactionControls(fs.readFileSync(full, "utf8"));
    parts.push(
      "\n-- ############################################################################\n" +
        "-- BEGIN migrations/" +
        file +
        "\n" +
        "-- ############################################################################\n\n"
    );
    parts.push(body.replace(/\s*$/, "\n"));
    parts.push(
      "\n-- ############################################################################\n" +
        "-- END migrations/" +
        file +
        "\n" +
        "-- ############################################################################\n"
    );
  }

  parts.push(`
-- ============================================================================
-- End of Triple-M full schema. Next: Admin → Upload Backup (JSON/CSV) for data.
-- ============================================================================
COMMIT;
`);

  const sql = parts.join("");
  const missingMarkers = MUST_HAVE_MARKERS.filter((s) => !sql.includes(s));

  if (write) {
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, sql, "utf8");
  }

  return {
    sql,
    files: migrationFiles,
    extras,
    outFile: write ? outFile : null,
    missingMarkers,
  };
}

function main() {
  if (!process.argv.slice(2).includes("--fresh-install-only")) {
    throw new Error(
      "Refusing to build a destructive full-schema bundle without explicit confirmation. " +
      "Only for a NEW EMPTY database: node scripts/build_full_schema_sql.js --fresh-install-only. " +
      "For existing databases, use reviewed forward-only migrations."
    );
  }
  const result = buildFullSchema({ write: true });
  if (result.missingMarkers.length) {
    console.error("MISSING markers:", result.missingMarkers.join(", "));
    process.exit(1);
  }
  if (result.extras.length) {
    console.warn(
      "Note: auto-appended unlisted migrations (add them to CANONICAL_MIGRATION_FILES):",
      result.extras.join(", ")
    );
  }
  console.log("Wrote", result.outFile);
  console.log("Files bundled:", result.files.length);
  console.log("Size bytes:", Buffer.byteLength(result.sql, "utf8"));
  console.log("Size KB:", Math.round(Buffer.byteLength(result.sql, "utf8") / 1024));
  console.log("Sanity OK:", MUST_HAVE_MARKERS.join(", "));
}

module.exports = {
  CANONICAL_MIGRATION_FILES,
  MUST_HAVE_MARKERS,
  migrationPrefixKey,
  resolveMigrationFiles,
  buildFullSchema,
  stripOuterTransactionControls,
  DEFAULT_MIG_DIR,
  DEFAULT_OUT_FILE,
};

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
}
