# Graph Report - TiMu  (2026-12-16)

## Corpus Check
- 136 files · ~154,354 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 3, .example 2, .lock 1)

## Summary
- 1457 nodes · 3714 edges · 106 communities (62 shown, 44 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 224 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- React Frontend Shell & Pages
- Legacy Express Prototype Server
- First Quest & Tier Domain
- Workspace Context & Role Switcher
- Rust Backend Runtime Config
- Seed Data & UI Components
- Payment Provider & Midtrans Adapter
- Employer Opportunities & Token Cost
- RFC 9457 Unified Error Handling
- PostgreSQL Joined Row Models
- ISO 4217 Money & Escrow Split
- Escrow Contract Routes & DTOs
- PWA Workbox Cache Engine
- Vercel Serverless API Adapter
- Frontend Dev Dependencies
- Docker Compose Local Stack
- Escrow & Opportunity State Machine
- PWA Precache Strategy
- AppConfig & Service Registry
- Modern Backend Architecture Checklist
- AES-256-GCM PII Vault Cipher
- CamelCase API DTO Contracts
- Legacy TS Payment Provider
- Argon2id & JWT Authentication
- WebSocket Hub & Heartbeat
- Per-IP Rate Limit Middleware
- Frontend Runtime Dependencies
- Agent Operating & Design Rules
- TypeScript Compiler Config
- Billing & Subscription Routes
- Idempotency-Key Guard Middleware
- Blind Discovery & Role UI Mockups
- Neon Pooler & S3 Storage Adapter
- Workspace Preferences & Role Routes
- Chat & Public Certificate Routes
- Workbox Expiration Manager
- Workbox Precache Controller
- Talent Home & Wallet Mockups
- Server Bootstrap & Graceful Shutdown
- Axum Router, CORS & OpenAPI
- Append-Only WIB Audit Hash-Chain
- Workbox Navigation Router
- Release 1.0 Security & Escrow Spec
- Dual-Role Login UI Screens
- Vite & Tailwind Build Pipeline
- Weighted Ranking & Rookie Rotation
- Tokio Background Job Scheduler
- S3 Presigned URL & BOLA Guard
- Workbox Fetch Listener
- Opportunity Status Enum
- Kubernetes Livez & Readyz Probes
- Workbox Expiration Plugin
- Firebase Client Auth Config
- Blind Card PII Stripper
- Atomic Token & Escrow Transactions
- Request ID & Traceparent Correlation
- Workbox Install & Activate
- Workspace Snapshot Assembly
- URL & Certificate Code Validators
- WebSocket Room State Hub
- NPM Package Scripts
- TiMu SVG Vector Brand Emblem
- Firestore Operation Types
- Workbox Cacheable Response
- PWA App & Maskable Icons
- Vercel Deployment Config
- DB Migrations & SRE Observability
- Workbox Deferred Promise
- Design Tokens & Easy Mode
- REST API & Certificate Verification
- Local Workspace Storage Engine
- Vite SPA Entry & Local Setup
- Login Gateway & Brand System
- Dual-Mode Switcher Accessibility
- EN/ID Copywriting & Minor Currency
- Mandatory UI States & Focus CSS
- Employer Workspace & Proximity Match
- OWASP LLM Top 10:2026,
- Backend Checklist dan Panduan
- Frontend HTML Entry Point
- timu-backend
- ISO 4217 Minor Units
- Real-Time WebSocket Engine /ws
- Four TIMU Revenue Streams
- 5-Phase Sequential Development Protocol
- Recommended Fullstack Architecture Next.js/React,
- Public Gateway & Auth
- Chat Locked State &
- Employer My Projects Dashed
- Talent Home Curved Olive
- Bricolage Grotesque & Plus
- Four-Tier Button Hierarchy
- TIMU Firestore Security Specification

## God Nodes (most connected - your core abstractions)
1. `AppError` - 111 edges
2. `AppState` - 67 edges
3. `useWorkspace()` - 40 edges
4. `AuthContext` - 38 edges
5. `handleVercelApi()` - 35 edges
6. `react` - 33 edges
7. `startServer()` - 30 edges
8. `append_audit_log()` - 29 edges
9. `lucide-react` - 28 edges
10. `WorkspaceContextValue` - 27 edges

## Surprising Connections (you probably didn't know these)
- `handler()` --calls--> `handleVercelApi()`  [EXTRACTED]
  api/index.ts → server/vercelApiRouter.ts
- `startServer()` --indirect_call--> `isSafeExternalUrl()`  [INFERRED]
  server.ts → src/lib/domain.ts
- `startServer()` --calls--> `getPaymentProviderSummary()`  [EXTRACTED]
  server.ts → server/paymentProvider.ts
- `startServer()` --calls--> `resolvePaymentProvider()`  [EXTRACTED]
  server.ts → server/paymentProvider.ts
- `startServer()` --calls--> `canFileDispute()`  [EXTRACTED]
  server.ts → src/lib/domain.ts

## Import Cycles
- 2-file cycle: `backend/src/infrastructure/ws/hub.rs -> backend/src/presentation/state.rs -> backend/src/infrastructure/ws/hub.rs`
- 2-file cycle: `backend/src/infrastructure/payment/midtrans.rs -> backend/src/infrastructure/payment/mod.rs -> backend/src/infrastructure/payment/midtrans.rs`
- 2-file cycle: `backend/src/infrastructure/payment/mod.rs -> backend/src/infrastructure/payment/sandbox.rs -> backend/src/infrastructure/payment/mod.rs`

## Hyperedges (group relationships)
- **TiMu Pre-Funded Escrow & Financial Integrity Pipeline** — prd_backend_rust_cloud_midtrans_escrow_state_machine, prd_backend_rust_cloud_midtrans_money_minor_units, prd_backend_rust_cloud_midtrans_midtrans_payment_gateway, prd_backend_rust_cloud_midtrans_background_scheduler, prd_backend_rust_cloud_midtrans_append_only_audit_log [EXTRACTED 1.00]
- **Blind Discovery, Token Unlock & Rookie Cold-Start Loop** — prd_timu_v2_first_quest_gamification, prd_timu_v2_rookie_rotation, prd_timu_v2_umkm_token_economy, prd_backend_rust_cloud_midtrans_blind_discovery_ranking [EXTRACTED 1.00]
- **Cross-Stack Security, PII Isolation & Adversarial Verification** — prd_backend_rust_cloud_midtrans_pii_aes256_gcm, prd_backend_rust_cloud_midtrans_aws_cloud_topology, security_spec_data_invariants, security_spec_dirty_dozen_adversarial, checklist_security_owasp_oauth21 [INFERRED 0.85]
- **TIMU Server-Enforced Blind Talent Discovery & Token Unlock Flow** — public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_blind_talent_discovery_invariant, public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_get_blind_talents_rpc, public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_unlock_talent_with_token_rpc, public_assets_aistudio_timu_design_system_bf4551ca_blind_talent_card_component [INFERRED 0.95]
- **TIMU Third-Party Escrow Release, 10% Admin Fee & Certificate Minting Pipeline** — public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_payment_provider_interface, public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_escrow_fee_math, public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_release_escrow_contract_rpc, public_assets_aistudio_timu_design_system_bf4551ca_escrow_contract_bar_component, public_assets_aistudio_master_build_prompt_for_ai_app_builder_83443937_verifiable_certificates [INFERRED 0.95]
- **TIMU Authoritative Specification & Design System Document Triad** — public_assets_aistudio_ai_coding_agent_instructions_timu__1__92d2797f_agent_md, public_assets_aistudio_master_build_prompt_for_ai_app_builder_83443937_prompt_ai_builder_prd, public_assets_aistudio_timu_design_system__1__44a27fc6_design_blueprint_v1, public_assets_aistudio_timu_design_system_bf4551ca_design_spec_v2 [INFERRED 0.95]
- **Interlocking Rings and Center Dot Mark** — public_icon_ivory_left_ring, public_icon_amber_right_ring, public_icon_center_intersection_dot [EXTRACTED 1.00]
- **TiMu PWA and Touch Icon Suite** — public_apple_touch_icon_app_icon, public_pwa_192x192_app_icon, public_pwa_512x512_app_icon, public_pwa_maskable_512x512_app_icon [INFERRED 0.95]
- **TIMU Dual-Role Onboarding and Authentication Flow (Talenta & UMKM)** — public_assets_aistudio_image_0f793dca_role_selection_cards, public_assets_aistudio_image_0f793dca_talenta_entry_card, public_assets_aistudio_image_0f793dca_umkm_entry_card, public_assets_aistudio_image_345c80f1_workspace_switcher, public_assets_aistudio_image_345c80f1_login_screen [INFERRED 0.85]
- **TIMU Titik Temu Visual Brand Identity and Palette** — public_assets_aistudio_img_1153_0507ea40_logo_light, public_assets_aistudio_img_1154_3aaa0c6d_logo_dark, public_assets_aistudio_img_1153_0507ea40_wordmark_design, public_assets_aistudio_image_345c80f1_light_olive_amber_design_system [INFERRED 0.95]
- **UMKM 4-Tab App Navigation Flow (Beranda, Proyek Saya, Chat, Profil)** — public_assets_aistudio_screenshot_2026_11_24_095954_a30d07b6_umkm_beranda_screen, public_assets_aistudio_screenshot_2026_11_24_100001_65046e51_proyek_saya_screen, public_assets_aistudio_screenshot_2026_11_24_100009_bc08d355_chat_locked_screen, public_assets_aistudio_screenshot_2026_11_24_100015_2a2d3c46_umkm_profil_screen [EXTRACTED 1.00]
- **Token Economy Loop (Top-up -> Balance Pill -> Unlock Chat & Hire -> Unlocked Chat)** — public_assets_aistudio_screenshot_2026_11_24_100015_2a2d3c46_token_wallet_topup_card, public_assets_aistudio_screenshot_2026_11_24_095954_a30d07b6_token_unlock_action_bar, public_assets_aistudio_screenshot_2026_11_24_100009_bc08d355_chat_locked_screen, public_assets_aistudio_screenshot_2026_11_24_100009_bc08d355_token_gated_chat_model [EXTRACTED 1.00]
- **Talenta 4-Tab Mobile Application Flow** — public_assets_aistudio_screenshot_2026_11_24_100022_6452e29c_talenta_home_screen, public_assets_aistudio_screenshot_2026_11_24_100030_ea4c39fb_talenta_home_scrolled_screen, public_assets_aistudio_screenshot_2026_11_24_100038_12b6f9e2_cari_proyek_screen, public_assets_aistudio_screenshot_2026_11_24_100044_9540ecc2_riwayat_chat_screen, public_assets_aistudio_screenshot_2026_11_24_100051_3fd6cb3a_profil_screen, public_assets_aistudio_screenshot_2026_11_24_100051_3fd6cb3a_bottom_navigation_bar [EXTRACTED 1.00]
- **Shared UMKM Project Discovery and Filtering Pattern** — public_assets_aistudio_screenshot_2026_11_24_100030_ea4c39fb_jelajahi_proyek_feed, public_assets_aistudio_screenshot_2026_11_24_100038_12b6f9e2_search_and_filter_controls, public_assets_aistudio_screenshot_2026_11_24_100038_12b6f9e2_umkm_project_card_pattern [EXTRACTED 1.00]

## Communities (106 total, 44 thin omitted)

### Community 0 - "React Frontend Shell & Pages"
Cohesion: 0.07
Nodes (82): lucide-react, react, react-router-dom, App(), AppShell(), AppShellProps, BlindTalentCard(), CareerFieldCombobox() (+74 more)

### Community 1 - "Legacy Express Prototype Server"
Cohesion: 0.10
Nodes (43): applySchema, createOpportunitySchema, disputeSchema, firstQuestSchema, fundContractSchema, messageSchema, publicCertificatesIndex, revisionSchema (+35 more)

### Community 2 - "First Quest & Tier Domain"
Cohesion: 0.09
Nodes (34): calculate_first_quest_exp(), can_apply_to_budget_for_tier(), compute_profile_completeness(), evaluate_first_quest_steps(), FIRST_QUEST_STEP_EXP, FirstQuestInput, get_tier_from_exp(), max_active_applications_for_tier() (+26 more)

### Community 3 - "Workspace Context & Role Switcher"
Cohesion: 0.06
Nodes (42): DualModeSwitcherProps, RoleActivationModalProps, fetchJsonSafe(), getOrCreateSessionId(), WorkspaceProvider(), calculateTalentWeightedScore(), canAccessWorkspaceMode(), CareerFieldGroup (+34 more)

### Community 4 - "Rust Backend Runtime Config"
Cohesion: 0.07
Nodes (14): MidtransFlowMode, AsyncSnap, SyncCompatibleSandbox, non_empty_env(), parse_bool_env(), MidtransAdapter, MidtransCustomerDetails, MidtransExpiry (+6 more)

### Community 5 - "Seed Data & UI Components"
Cohesion: 0.15
Nodes (37): SeedCandidateRecord, WorkspaceState, BlindTalentCardProps, CertificateCardProps, DisputeReportModalProps, WorkTypeBadgeProps, PaymentProvidersSummary, WorkspaceContext (+29 more)

### Community 6 - "Payment Provider & Midtrans Adapter"
Cohesion: 0.08
Nodes (10): CheckoutRequest, EscrowProviderKind, RegionalPsp, SandboxSimulator, StripeConnectExpress, PaymentProvider, ProviderTxStatus, RefundResult (+2 more)

### Community 7 - "Employer Opportunities & Token Cost"
Cohesion: 0.14
Nodes (24): get_opportunity_post_tier_label(), get_opportunity_post_token_cost(), employer_row_to_dto(), fetch_opportunity_by_id(), CreateOpportunityRequest, UnlockTalentRequest, UpdateApplicationStatusRequest, UpdateEmployerProfileRequest (+16 more)

### Community 8 - "RFC 9457 Unified Error Handling"
Cohesion: 0.08
Nodes (16): AppError, BadRequest, Conflict, Forbidden, Internal, NotFound, PaymentRequired, ServiceUnavailable (+8 more)

### Community 9 - "PostgreSQL Joined Row Models"
Cohesion: 0.12
Nodes (19): ApplicationJoinedRow, CandidateJoinedRow, CertificateJoinedRow, ChatMessageRow, ContractJoinedRow, ConversationJoinedRow, DisputeRow, EmployerProfileRow (+11 more)

### Community 10 - "ISO 4217 Money & Escrow Split"
Cohesion: 0.09
Nodes (26): calculate_escrow_breakdown(), CurrencyCode, EUR, GBP, IDR, SGD, USD, EscrowBreakdown (+18 more)

### Community 11 - "Escrow Contract Routes & DTOs"
Cohesion: 0.17
Nodes (19): cancel_pending_jobs_tx(), fetch_contract_by_id(), CreateReviewRequest, FileDisputeRequest, FundContractRequest, RequestRevisionRequest, ReviewRecord, SubmitDeliverableRequest (+11 more)

### Community 12 - "PWA Workbox Cache Engine"
Cohesion: 0.09
Nodes (20): cacheDonePromiseForTransaction(), cacheMatchIgnoreParams(), cacheWillUpdate(), canConstructResponseFromBodyStream(), copyResponse(), deleteDB(), executeQuotaErrorCallbacks(), get() (+12 more)

### Community 13 - "Vercel Serverless API Adapter"
Cohesion: 0.08
Nodes (28): handler(), @vercel/node, zod, getWorkspace(), createInitialSeedWorkspace(), activateRoleSchema, applySchema, createOpportunitySchema (+20 more)

### Community 14 - "Frontend Dev Dependencies"
Cohesion: 0.09
Nodes (28): devDependencies, autoprefixer@^10.4.21, esbuild@^0.27.0, eslint@^10.15.0, @firebase/eslint-plugin-security-rules@^0.0.2, tailwindcss@^4.3.3, tsx@^4.21.0, @types/express@^4.17.21 (+20 more)

### Community 15 - "Docker Compose Local Stack"
Cohesion: 0.07
Nodes (28): build, container_name, depends_on, env_file, ports, restart, context, dockerfile (+20 more)

### Community 16 - "Escrow & Opportunity State Machine"
Cohesion: 0.11
Nodes (25): ApplicationStatus, Applied, Closed, Hired, Shortlisted, can_cancel_opportunity_with_refund(), can_cancel_shortlist(), can_employer_approve_release() (+17 more)

### Community 17 - "PWA Precache Strategy"
Cohesion: 0.17
Nodes (5): CacheFirst, PrecacheStrategy, Strategy, StrategyHandler, toRequest()

### Community 18 - "AppConfig & Service Registry"
Cohesion: 0.10
Nodes (5): AppConfig, PaymentRegistry, S3Storage, AppState, JwtClaims

### Community 19 - "Modern Backend Architecture Checklist"
Cohesion: 0.09
Nodes (20): Spec-First API Contracts (OpenAPI 3.2.1, RFC 9457, Idempotency-Key), Cloud FinOps (FOCUS 1.2) & AI Cost Governance, Immutable WORM Audit Trails & PII Log Scrubbing, OWASP ASVS 5.0.0, API Top 10, OAuth 2.1, Passkeys, & ReBAC, PWA Meta Tags & Google Fonts (Bricolage Grotesque, Plus Jakarta Sans), AWS Lean Production Cloud Topology (EC2, RDS/Aurora DSQL, S3, SSM, Budgets), Blind Discovery PII Stripper & Fair Rookie Rotation, PRD Backend Rust, Cloud AWS, & Payment Gateway Midtrans (TiMu Release 1.0) (+12 more)

### Community 20 - "AES-256-GCM PII Vault Cipher"
Cohesion: 0.15
Nodes (9): hash_email(), NONCE_LEN, PiiCipher, test_email_hash_is_deterministic_case_insensitive(), test_pii_cipher_roundtrip_and_aad_mismatch(), ensure_demo_workspace(), hash_password(), seed_static_entities() (+1 more)

### Community 21 - "CamelCase API DTO Contracts"
Cohesion: 0.18
Nodes (20): Application, BlindTalentCardData, ChatMessage, Conversation, DisputeReport, EmployerProfile, EscrowContract, Opportunity (+12 more)

### Community 22 - "Legacy TS Payment Provider"
Cohesion: 0.15
Nodes (11): EscrowProviderKind, getPaymentProviderSummary(), PaymentIntentResult, PaymentProvider, RegionalPspAdapter, resolvePaymentProvider(), SandboxPaymentSimulator, StripeConnectExpressAdapter (+3 more)

### Community 23 - "Argon2id & JWT Authentication"
Cohesion: 0.19
Nodes (9): fetch_user_profile(), user_row_to_dto(), AuthResponse, GoogleAuthRequest, LoginRequest, RegisterRequest, google_auth(), login() (+1 more)

### Community 24 - "WebSocket Hub & Heartbeat"
Cohesion: 0.18
Nodes (5): ClientWsFrame, handle_socket(), RoomBroadcastPayload, ws_handler(), WsConnectQuery

### Community 25 - "Per-IP Rate Limit Middleware"
Cohesion: 0.16
Nodes (4): extract_client_ip(), IpRateLimiter, rate_limit_middleware(), test_rate_limiter_enforces_limit()

### Community 26 - "Frontend Runtime Dependencies"
Cohesion: 0.11
Nodes (19): dependencies, dotenv@^17.2.3, express@^4.21.2, @google/genai@^2.4.0, lucide-react@^0.546.0, motion@^12.23.24, react@^19.0.1, react-dom@^19.0.1 (+11 more)

### Community 27 - "Agent Operating & Design Rules"
Cohesion: 0.13
Nodes (17): Agent.md Operating Rules, Dual Opportunity Engine (Escrow Gigs & Jobs), First Quest Onboarding (0 to Rookie Level 1), TIMU Fullstack Build Prompt & PRD, Talent Workspace (/talent/*), TIMU (Titik Temu) Marketplace, Verifiable Completion Certificates (/verify/[code]), DESIGN.md Visual & UI Blueprint (+9 more)

### Community 28 - "TypeScript Compiler Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+10 more)

### Community 29 - "Billing & Subscription Routes"
Cohesion: 0.25
Nodes (9): CheckoutResponse, ActivateSubscriptionRequest, BuyTokensRequest, activate_subscription(), ActivateSubscriptionResponse, buy_tokens(), BuyTokensResponse, get_payment_status() (+1 more)

### Community 30 - "Idempotency-Key Guard Middleware"
Cohesion: 0.20
Nodes (7): compute_request_hash(), idempotency_middleware(), IdempotencyRow, is_valid_idempotency_key(), MAX_IDEMPOTENCY_BODY, resolve_actor_id(), test_idempotency_key_and_hash_validation()

### Community 31 - "Blind Discovery & Role UI Mockups"
Cohesion: 0.14
Nodes (17): TIMU Role Selection & Auto-Registration Screen, Masuk sebagai Pencari Kerja (Talenta) Button, TIMU Cream-Olive-Amber Mobile Design System, Masuk sebagai Pemberi Kerja (UMKM) Button, Segmented Location Proximity Filter Toggle, Privacy-Gated Talent Swipe Card (Blurred Photo & Locked Name), Dismiss (X) & Buka Chat & Hire (Bayar 1 Token) Action Bar, UMKM App Shell (Header with Token Pill & 4-Tab Bottom Nav) (+9 more)

### Community 32 - "Neon Pooler & S3 Storage Adapter"
Cohesion: 0.13
Nodes (5): create_pool(), run_migrations(), ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, main()

### Community 33 - "Workspace Preferences & Role Routes"
Cohesion: 0.26
Nodes (9): ActivateRoleRequest, UpdatePreferencesRequest, activate_role(), ActivateRoleResponse, BlindTalentsResponse, get_blind_talents(), get_workspace(), PreferencesResponse (+1 more)

### Community 34 - "Chat & Public Certificate Routes"
Cohesion: 0.21
Nodes (5): SendMessageRequest, verify_certificate(), VerifyCertificateResponse, send_message(), SendMessageResponse

### Community 35 - "Workbox Expiration Manager"
Cohesion: 0.19
Nodes (4): CacheExpiration, CacheTimestampsModel, dontWaitFor(), openDB()

### Community 36 - "Workbox Precache Controller"
Cohesion: 0.15
Nodes (4): createCacheKey(), PrecacheCacheKeyPlugin, PrecacheController, WorkboxError

### Community 37 - "Talent Home & Wallet Mockups"
Cohesion: 0.15
Nodes (16): Active Project Status Card (Status Saat Ini), Dompet Dana Wallet Card, First Quest Onboarding Checklist, Gamification Level and EXP Header, Talenta Home Dashboard (Beranda Top), Jelajahi Proyek Nearby UMKM Feed, Pending First Quest Profile Tasks, Talenta Home Dashboard (Beranda Scrolled) (+8 more)

### Community 39 - "Axum Router, CORS & OpenAPI"
Cohesion: 0.16
Nodes (3): ApiDoc, build_router(), openapi_json()

### Community 40 - "Append-Only WIB Audit Hash-Chain"
Cohesion: 0.30
Nodes (6): append_audit_log(), AuditLogInput, AuditLogReceipt, compute_audit_entry_hash(), format_wib_timestamp(), test_audit_hash_chain_and_wib_format()

### Community 41 - "Workbox Navigation Router"
Cohesion: 0.18
Nodes (8): addRoute(), generateURLVariations(), NavigationRoute, PrecacheRoute, RegExpRoute, registerRoute(), removeIgnoredSearchParams(), Route

### Community 42 - "Release 1.0 Security & Escrow Spec"
Cohesion: 0.15
Nodes (14): Atomic Token Accounting, Server-Enforced Blind Talent Discovery, 10% Escrow Admin Fee Math, get_blind_talents RPC, PaymentProvider Third-Party Escrow Interface, Pre-Completion Verification Gate, publish_opportunity_with_token RPC, release_escrow_contract RPC (+6 more)

### Community 43 - "Dual-Role Login UI Screens"
Cohesion: 0.21
Nodes (13): Dual-Role Onboarding Entry Card Stack, Talenta Job Seeker Entry Card (First Quest and Escrow), UMKM Employer Entry Card (Unbiased Hiring and 3 Starter Tokens), Email Password Login Form and Instant Demo Login CTA, TIMU Light Theme Design System (Warm Cream, Olive Green, Amber), TIMU Unified Login Screen (Masuk ke TIMU), Auth Header Bar with Back Navigation, ID Locale Toggle, and Dark Mode Switch, Initial Workspace Selector Toggle (Talenta vs UMKM) (+5 more)

### Community 44 - "Vite & Tailwind Build Pipeline"
Cohesion: 0.17
Nodes (8): @tailwindcss/vite@^4.3.3, vite@^8.3.0, vite-plugin-pwa@^2.0.0, @vitejs/plugin-react@^6.1.1, @tailwindcss/vite, vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 45 - "Weighted Ranking & Rookie Rotation"
Cohesion: 0.35
Nodes (8): calculate_talent_weighted_score(), calculate_timezone_overlap_hours(), get_career_group_for_field(), make_card(), parse_utc_offset_hours(), rank_talents_with_rookie_rotation(), test_distance_and_timezone_overlap(), test_rookie_rotation_slot_2_and_every_4th()

### Community 46 - "Tokio Background Job Scheduler"
Cohesion: 0.42
Nodes (7): ClaimedJob, handle_auto_refund_project(), handle_auto_refund_unlock(), handle_auto_release(), handle_dispute_sla(), process_due_jobs(), spawn_scheduler()

### Community 47 - "S3 Presigned URL & BOLA Guard"
Cohesion: 0.36
Nodes (7): PresignGetQuery, PresignGetResponse, PresignPutRequest, PresignPutResponse, presign_download(), presign_upload(), sanitize_filename()

### Community 49 - "Opportunity Status Enum"
Cohesion: 0.20
Nodes (8): OpportunityStatus, Active, AwaitingApproval, Closed, Completed, Disputed, Open, PendingPayment

### Community 50 - "Kubernetes Livez & Readyz Probes"
Cohesion: 0.40
Nodes (5): health_check(), HealthResponse, livez(), ProbeResponse, readyz()

### Community 52 - "Firebase Client Auth Config"
Cohesion: 0.22
Nodes (6): firebase@^13.4.0, firebase, auth, db, FirestoreErrorInfo, googleAuthProvider

### Community 53 - "Blind Card PII Stripper"
Cohesion: 0.39
Nodes (3): build_blind_talent_card(), CandidateRecord, test_locked_card_strips_identity()

### Community 54 - "Atomic Token & Escrow Transactions"
Cohesion: 0.32
Nodes (3): deduct_tokens_tx(), execute_escrow_release_tx(), schedule_job_tx()

### Community 56 - "Workbox Install & Activate"
Cohesion: 0.25
Nodes (3): PrecacheInstallReportPlugin, printCleanupDetails(), waitUntil()

### Community 57 - "Workspace Snapshot Assembly"
Cohesion: 0.38
Nodes (4): calculate_distance_km(), fetch_blind_talents_for_employer(), fetch_workspace_snapshot(), json_to_vec_string()

### Community 58 - "URL & Certificate Code Validators"
Cohesion: 0.43
Nodes (5): generate_verification_code(), is_valid_verification_code(), sanitize_session_key(), test_session_sanitization_and_certificate_code(), test_url_safety()

### Community 60 - "NPM Package Scripts"
Cohesion: 0.29
Nodes (7): scripts, build, clean, dev, lint, preview, start

### Community 61 - "TiMu SVG Vector Brand Emblem"
Cohesion: 0.33
Nodes (7): Right Amber Stroked Ring (cx=316, cy=256, r=92, #FEA405), TiMu Vector App Icon (512x512 SVG), Olive (#4F6110), Ivory (#FFFFF0), and Amber (#FEA405) Brand Palette, Center Intersection Focal Dot (cx=256, cy=256, r=24, #FFFFF0), Left Ivory Stroked Ring (cx=196, cy=256, r=92, #FFFFF0), Venn-Style Overlapping Rings Connection Motif, Olive Green Rounded-Square Backdrop (#4F6110, rx=112)

### Community 62 - "Firestore Operation Types"
Cohesion: 0.29
Nodes (7): OperationType, CREATE, DELETE, GET, LIST, UPDATE, WRITE

### Community 64 - "PWA App & Maskable Icons"
Cohesion: 0.53
Nodes (5): TiMu Apple Touch Icon, Interlocking White and Amber Rings Emblem, TiMu PWA 192x192 Icon, TiMu PWA 512x512 Icon, TiMu PWA 512x512 Maskable Icon

### Community 65 - "Vercel Deployment Config"
Cohesion: 0.40
Nodes (4): buildCommand, installCommand, outputDirectory, rewrites

### Community 69 - "REST API & Certificate Verification"
Cohesion: 0.67
Nodes (3): TiMu REST API Catalog (24 Existing + 7 Release 1.0 Endpoints), Workspace Chat, Double Confirmation Release, & Two-Way Dispute, Public Verifiable Work Certificate (TIMU-YYYY-XXXXXX)

### Community 70 - "Local Workspace Storage Engine"
Cohesion: 1.00
Nodes (3): getStorageKey(), loadState(), saveState()

## Knowledge Gaps
- **109 isolated node(s):** `timu-backend`, `SyncCompatibleSandbox`, `AsyncSnap`, `USD`, `IDR` (+104 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 410 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **44 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AppError` connect `RFC 9457 Unified Error Handling` to `First Quest & Tier Domain`, `Rust Backend Runtime Config`, `Payment Provider & Midtrans Adapter`, `Employer Opportunities & Token Cost`, `PostgreSQL Joined Row Models`, `Escrow Contract Routes & DTOs`, `AppConfig & Service Registry`, `AES-256-GCM PII Vault Cipher`, `Argon2id & JWT Authentication`, `Per-IP Rate Limit Middleware`, `Billing & Subscription Routes`, `Idempotency-Key Guard Middleware`, `Neon Pooler & S3 Storage Adapter`, `Workspace Preferences & Role Routes`, `Chat & Public Certificate Routes`, `Append-Only WIB Audit Hash-Chain`, `S3 Presigned URL & BOLA Guard`, `Atomic Token & Escrow Transactions`, `Workspace Snapshot Assembly`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **What connects `timu-backend`, `SyncCompatibleSandbox`, `AsyncSnap` to the rest of the system?**
  _109 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `React Frontend Shell & Pages` be split into smaller, more focused modules?**
  _Cohesion score 0.07309165929855585 - nodes in this community are weakly interconnected._
- **Why does `AppState` connect `AppConfig & Service Registry` to `Workspace Preferences & Role Routes`, `Chat & Public Certificate Routes`, `First Quest & Tier Domain`, `Employer Opportunities & Token Cost`, `Axum Router, CORS & OpenAPI`, `RFC 9457 Unified Error Handling`, `Escrow Contract Routes & DTOs`, `S3 Presigned URL & BOLA Guard`, `Kubernetes Livez & Readyz Probes`, `AES-256-GCM PII Vault Cipher`, `Argon2id & JWT Authentication`, `WebSocket Hub & Heartbeat`, `WebSocket Room State Hub`, `Billing & Subscription Routes`, `Idempotency-Key Guard Middleware`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Should `Legacy Express Prototype Server` be split into smaller, more focused modules?**
  _Cohesion score 0.10459183673469388 - nodes in this community are weakly interconnected._
- **Why does `append_audit_log()` connect `Append-Only WIB Audit Hash-Chain` to `First Quest & Tier Domain`, `Employer Opportunities & Token Cost`, `RFC 9457 Unified Error Handling`, `PostgreSQL Joined Row Models`, `Escrow Contract Routes & DTOs`, `Tokio Background Job Scheduler`, `Atomic Token & Escrow Transactions`, `Argon2id & JWT Authentication`?**
  _High betweenness centrality (0.012) - this node is a cross-community bridge._
- **Should `First Quest & Tier Domain` be split into smaller, more focused modules?**
  _Cohesion score 0.09468599033816426 - nodes in this community are weakly interconnected._