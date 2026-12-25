#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(__dirname, "..");
const sources = [
  "Assets/style/52-workspace-section-home.css",
  "Assets/style/35-build011-refinements.css",
  "Assets/style/31-aziz-live-support.css",
  "Assets/style/32-aziz-chat-agent-polish.css",
  "Assets/style/33-live-chat-records-polish.css",
  "Assets/style/34-build010-upgrades.css",
  "Assets/style/22-landing-hero-polish.css",
  "Assets/style/36-build012-notes-redesign.css",
  "Assets/style/37-build013-filter-cleanup.css",
  "Assets/style/38-build014-inventory-overview-polish.css",
  "Assets/style/39-assets-depreciation-fixes.css",
  "Assets/style/40-account-security-session-refinement.css",
  "Assets/style/41-accounting-suite.css",
  "Assets/style/42-public-accounting-seo.css",
  "Assets/style/43-expenses-overlay-refinement.css",
  "Assets/style/44-financial-audit-report.css",
  "Assets/style/45-triplem-ai.css",
  "Assets/style/47-section-keyboard-shortcuts.css",
  "Assets/style/48-installment-bought-sold.css",
  "Assets/style/50-dashboard-financial-timeline.css",
  "Assets/style/51-messages-compose-receipts.css",
  "Assets/style/53-company-team-management.css",
  "Assets/style/54-insurance.css",
  "Assets/style/55-app-downloads.css",
  "Assets/style/56-offline-reliability.css",
  "Assets/style/57-notifications-messaging.css",
  "Assets/style/58-backup-restore.css",
  "Assets/style/59-card-order.css",
  "Assets/style/60-ai-report.css",
  "Assets/style/61-attachments.css",
  "Assets/style/62-system-backup.css",
  "Assets/style/63-motion-viewport.css",
  "Assets/style/64-inventory-v2.css",
  "Assets/style/65-signup-trial-terms.css",
  "Assets/style/66-workspace-home-v2.css",
  "Assets/style/67-expenses-v2.css",
  "Assets/style/68-sections-v2.css",
  "Assets/style/69-admin-user-manager.css",
  "Assets/style/70-ms-store.css",
  "Assets/style/71-i18n.css",
  "Assets/style/72-bitcoin-v2.css",
  "Assets/style/73-pdf-progress.css",
  "Assets/style/74-expenses-history-v3.css",
  "Assets/style/75-account-panels.css",
  "Assets/style/76-menu-system.css",
  "Assets/style/77-marketing.css",
  "Assets/style/78-admin-workspace.css",
  "Assets/style/79-team-access.css",
  "Assets/style/80-inventory-retail.css"
];

const output = path.join(root, "Assets/style/app.feature.bundle.css");
const manifestPath = path.join(root, "Assets/style/app.feature.bundle.manifest.json");

const parts = [
  "/* Triplem VIP feature CSS production bundle.\n" +
  " * Generated from the maintained source files listed in app.feature.bundle.manifest.json.\n" +
  " * Source order is identical to the former index.html stylesheet order.\n" +
  " * Run: npm run build:styles\n" +
  " */\n"
];
const manifest = { version: 1, generatedBy: "scripts/build_feature_css_bundle.js", sources: [] };

for (const relative of sources) {
  const absolute = path.join(root, relative);
  if (!fs.existsSync(absolute)) throw new Error(`Missing CSS source: ${relative}`);
  const source = fs.readFileSync(absolute, "utf8");
  const sha256 = crypto.createHash("sha256").update(source).digest("hex");
  manifest.sources.push({ path: relative, bytes: Buffer.byteLength(source), sha256 });
  parts.push(`\n/* ===== SOURCE: ${relative} ===== */\n`);
  parts.push(source.trimEnd());
  parts.push("\n");
}

const bundle = parts.join("");
fs.writeFileSync(output, bundle);
manifest.bytes = Buffer.byteLength(bundle);
manifest.sha256 = crypto.createHash("sha256").update(bundle).digest("hex");
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`Built ${path.relative(root, output)} from ${sources.length} source files (${manifest.bytes} bytes).`);
