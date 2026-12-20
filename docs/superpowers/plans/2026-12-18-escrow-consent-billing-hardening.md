# Escrow Consent, Billing & Chat-Link Hardening — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Direct hire hanya terjadi setelah talenta menyetujui, proyek multi-kuota menagih dana yang cukup untuk seluruh kuota, tautan chat→kontrak tidak membuka akses tanpa dasar, dan demo engine tidak lolos pada alur yang ditolak backend.

**Architecture:** Tambah dua status escrow (`awaiting_acceptance`, `cancelled`) dan pisahkan direct hire menjadi offer → accept → pay. Penagihan multi-kuota memakai satu helper domain (`total_escrow_required_minor`) di tiga titik. Gerbang kontak chat memakai daftar status aktif eksplisit, bukan `contract_id IS NOT NULL`.

**Tech Stack:** Rust + Axum + sqlx/PostgreSQL (backend), React + TypeScript + Vite (frontend).

**Spec:** `docs/superpowers/specs/2026-12-18-escrow-consent-billing-hardening.md`

## Global Constraints

- **JANGAN commit atau push.** User melarang eksplisit; setiap langkah "commit" di skill diganti menjadi "periksa diff, jangan commit".
- Semua perubahan di branch `backend`, worktree `C:\Users\user\AppData\Local\Temp\opencode\timu-backend-wt`.
- `cargo`/`rustc` **tidak tersedia** di mesin ini. Verifikasi Rust hanya review manual; `cargo test --lib` wajib dijalankan di CI/lokal.
- Migration dijalankan otomatis oleh `sqlx::migrate!("./migrations")` saat startup. **Jangan mengedit migration yang sudah ada** (checksum). Perubahan skema selalu migration baru.
- Nilai status escrow adalah string snake_case dan dipakai di DB CHECK, Rust, dan TypeScript — harus sama persis.
- Bahasa pesan error user-facing: Indonesia, mengikuti gaya yang sudah ada.
- `escrow_funded_minor` = uang yang benar-benar ditagih untuk proyek.

## Review Focus

- Offer yang sudah dibayar lalu ditolak talenta → harus mustahil; `decline` hanya dari `awaiting_acceptance`.
- Tombol "Bayar Escrow" diklik dua kali / dua tab → tidak boleh ada dua checkout hidup untuk satu kontrak.
- Offer `cancelled` menghalangi offer baru untuk talenta yang sama → unique index harus mengecualikan `cancelled`.
- Proyek `quota_total = 3`: publish menagih 3× budget dan harus mengizinkan 3 hire, bukan 1.
- Kontrak `released`/`refunded` masih membuka tukar kontak → gerbang chat harus menolak.

---

### Task 1: Domain status escrow + helper penagihan

**Files:**
- Modify: `backend/src/domain/state_machine.rs`
- Test: `backend/src/domain/state_machine.rs` (mod `tests`)

**Interfaces:**
- Produces:
  - `EscrowStatus::AwaitingAcceptance` (`"awaiting_acceptance"`), `EscrowStatus::Cancelled` (`"cancelled"`)
  - `pub fn is_active_escrow_status(status: EscrowStatus) -> bool`
  - `pub fn can_talent_respond_to_offer(status: EscrowStatus) -> bool`
  - `pub fn total_escrow_required_minor(budget_minor: i64, quota_total: i32) -> Option<i64>`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan di `mod tests`:

```rust
#[test]
fn test_new_escrow_statuses_roundtrip() {
    assert_eq!(EscrowStatus::AwaitingAcceptance.as_str(), "awaiting_acceptance");
    assert_eq!(EscrowStatus::Cancelled.as_str(), "cancelled");
    assert_eq!(
        EscrowStatus::from_str_status("awaiting_acceptance"),
        Some(EscrowStatus::AwaitingAcceptance)
    );
    assert_eq!(
        EscrowStatus::from_str_status("cancelled"),
        Some(EscrowStatus::Cancelled)
    );
}

#[test]
fn test_active_escrow_status_excludes_closed_and_pending() {
    assert!(is_active_escrow_status(EscrowStatus::Funded));
    assert!(is_active_escrow_status(EscrowStatus::DeliverableSubmitted));
    assert!(is_active_escrow_status(EscrowStatus::RevisionRequested));
    assert!(is_active_escrow_status(EscrowStatus::Disputed));
    assert!(!is_active_escrow_status(EscrowStatus::AwaitingAcceptance));
    assert!(!is_active_escrow_status(EscrowStatus::PendingFunding));
    assert!(!is_active_escrow_status(EscrowStatus::Released));
    assert!(!is_active_escrow_status(EscrowStatus::Refunded));
    assert!(!is_active_escrow_status(EscrowStatus::Cancelled));
}

#[test]
fn test_talent_only_responds_to_pending_offer() {
    assert!(can_talent_respond_to_offer(EscrowStatus::AwaitingAcceptance));
    assert!(!can_talent_respond_to_offer(EscrowStatus::PendingFunding));
    assert!(!can_talent_respond_to_offer(EscrowStatus::Funded));
    assert!(!can_talent_respond_to_offer(EscrowStatus::Cancelled));
}

#[test]
fn test_total_escrow_required_minor() {
    assert_eq!(total_escrow_required_minor(40_000, 1), Some(40_000));
    assert_eq!(total_escrow_required_minor(40_000, 3), Some(120_000));
    assert_eq!(total_escrow_required_minor(40_000, 0), Some(40_000));
    assert_eq!(
        total_escrow_required_minor(i64::MAX, 2),
        None
    );
}
```

- [ ] **Step 2: Jalankan test untuk memastikan gagal**

Run: `cd backend && cargo test --lib state_machine 2>&1 | tail -30`
Expected: gagal kompilasi (`AwaitingAcceptance` tidak ada). Jika `cargo` tidak ada, catat dan lanjut.

- [ ] **Step 3: Implementasi**

Di `enum EscrowStatus` tambahkan dua varian (setelah `Refunded`):

```rust
    AwaitingAcceptance,
    Cancelled,
```

Di `EscrowStatus::as_str` tambahkan:

```rust
            EscrowStatus::AwaitingAcceptance => "awaiting_acceptance",
            EscrowStatus::Cancelled => "cancelled",
```

Di `EscrowStatus::from_str_status` tambahkan:

```rust
            "awaiting_acceptance" => Some(Self::AwaitingAcceptance),
            "cancelled" => Some(Self::Cancelled),
```

Tambahkan helper di luar `impl`:

```rust
/// Status where the escrow actually backs an ongoing engagement. Used to decide
/// whether a conversation may grant contact exchange without a paid unlock.
pub fn is_active_escrow_status(status: EscrowStatus) -> bool {
    matches!(
        status,
        EscrowStatus::Funded
            | EscrowStatus::DeliverableSubmitted
            | EscrowStatus::RevisionRequested
            | EscrowStatus::Disputed
    )
}

/// A direct-hire offer may only be answered while it is still awaiting acceptance.
pub fn can_talent_respond_to_offer(status: EscrowStatus) -> bool {
    matches!(status, EscrowStatus::AwaitingAcceptance)
}

/// Money that must be collected up front for a project: per-talent budget times
/// the number of seats. Returns None on overflow so callers can reject the request.
pub fn total_escrow_required_minor(budget_minor: i64, quota_total: i32) -> Option<i64> {
    let seats = i64::from(quota_total.max(1));
    budget_minor.checked_mul(seats)
}
```

- [ ] **Step 4: Jalankan test**

Run: `cd backend && cargo test --lib state_machine 2>&1 | tail -20`
Expected: 4 test baru PASS (atau catat bahwa tidak bisa dijalankan).

---

### Task 2: Migration constraint + unique index

**Files:**
- Create: `backend/migrations/0012_escrow_contract_active_uniqueness.sql` (guard duplikat + unique index awal)
- Create: `backend/migrations/0013_escrow_offer_consent.sql` (CHECK 9 nilai + recreate index)

> **Penomoran:** awalnya `0010`/`0011`. Setelah `git pull origin backend`, upstream memakai `0010_auth_otp_and_persistent_ratelimit.sql` dan `0011_workspace_task_boards.sql`, jadi migration escrow digeser ke `0012`/`0013`.

**Interfaces:**
- Produces: DB mengizinkan `awaiting_acceptance` dan `cancelled`; unique index aktif mengecualikan keduanya.

- [ ] **Step 1: Tulis migration**

```sql
-- Status baru untuk alur offer direct hire.
-- Constraint asli dibuat inline tanpa nama, jadi hapus semua CHECK pada escrow_status
-- berdasarkan definisi kolom, bukan nama yang ditebak.
DO $$
DECLARE
    con RECORD;
BEGIN
    FOR con IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'escrow_contracts'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%escrow_status%'
    LOOP
        EXECUTE format('ALTER TABLE escrow_contracts DROP CONSTRAINT %I', con.conname);
    END LOOP;
END
$$;

ALTER TABLE escrow_contracts
    ADD CONSTRAINT escrow_contracts_escrow_status_check
    CHECK (escrow_status IN (
        'pending_funding','funded','deliverable_submitted','revision_requested',
        'released','disputed','refunded','awaiting_acceptance','cancelled'
    ));

-- Offer yang dibatalkan tidak boleh menghalangi offer baru untuk talenta yang sama.
DROP INDEX IF EXISTS uq_escrow_contracts_active_project_talent;

CREATE UNIQUE INDEX IF NOT EXISTS uq_escrow_contracts_active_project_talent
    ON escrow_contracts (opportunity_id, talent_id)
    WHERE opportunity_id <> 'direct_hire'
      AND escrow_status NOT IN ('refunded', 'cancelled');
```

- [ ] **Step 2: Verifikasi manual**

Baca ulang: pastikan tidak ada `ALTER` yang mengasumsikan nama constraint lama, dan predikat index konsisten dengan Task 5 (`cancelled` bukan kontrak aktif).

- [ ] **Step 3: (Opsional, jika ada DB) uji di staging**

Run: `psql "$DATABASE_URL" -f backend/migrations/0013_escrow_offer_consent.sql`
Expected: sukses; `\d escrow_contracts` menampilkan constraint baru.

---

### Task 3: Tagih budget × quota (backend)

**Files:**
- Modify: `backend/src/presentation/routes/employer.rs` (`confirm_opportunity_escrow`, sekitar baris 994-1025)
- Modify: `backend/src/infrastructure/db/repositories.rs` (cabang `escrow_opportunity`, sekitar baris 2195-2256)
- Test: `backend/src/domain/state_machine.rs` (sudah di Task 1)

**Interfaces:**
- Consumes: `total_escrow_required_minor(budget_minor, quota_total) -> Option<i64>`
- Produces: `escrow_funded_minor = budget × quota`; checkout dan `payment_intents.amount_minor` sama.

- [ ] **Step 1: Ubah `confirm_opportunity_escrow`**

Sebelum `provider.create_checkout`, hitung:

```rust
    let total_escrow_minor = total_escrow_required_minor(opp.budget_minor, opp.quota_total)
        .ok_or_else(|| AppError::unprocessable("TOTAL_ESCROW_OVERFLOW", "Nilai Escrow proyek terlalu besar."))?;
```

Ganti:

```rust
            amount_minor: opp.budget_minor,
```
menjadi
```rust
            amount_minor: total_escrow_minor,
```

Dan pada `INSERT INTO payment_intents`, ganti bind `opp.budget_minor` menjadi `total_escrow_minor`.

Tambahkan import `use crate::domain::state_machine::total_escrow_required_minor;` di bagian use yang sudah ada (gabungkan bila sudah mengimpor state_machine).

- [ ] **Step 2: Ubah settle**

Di `repositories.rs`, cabang `"escrow_opportunity"` pada `settle_payment_intent_tx`, ganti:

```rust
                .bind(opp.budget_minor)
```
pada `UPDATE opportunities ... escrow_funded_minor = $1` menjadi:

```rust
                .bind(
                    crate::domain::state_machine::total_escrow_required_minor(
                        opp.budget_minor,
                        opp.quota_total,
                    )
                    .ok_or_else(|| {
                        AppError::unprocessable(
                            "TOTAL_ESCROW_OVERFLOW",
                            "Nilai Escrow proyek terlalu besar.",
                        )
                    })?,
                )
```

- [ ] **Step 3: Kecualikan `cancelled` dari perhitungan alokasi**

Di `contracts.rs`, pada query cap alokasi, ganti:

```rust
            "SELECT COALESCE(SUM(gross_amount_minor), 0)::BIGINT FROM escrow_contracts WHERE opportunity_id = $1 AND escrow_status <> 'refunded'",
```
menjadi
```rust
            "SELECT COALESCE(SUM(gross_amount_minor), 0)::BIGINT FROM escrow_contracts WHERE opportunity_id = $1 AND escrow_status NOT IN ('refunded','cancelled')",
```

Dan pada query `has_active_contract` di guard lamaran, ganti
`AND escrow_status <> 'refunded'` menjadi
`AND escrow_status NOT IN ('refunded','cancelled')`.

- [ ] **Step 4: Verifikasi**

Run: `cd backend && cargo check 2>&1 | tail -30`
Expected: tidak ada error tipe. (Jika `cargo` tidak ada, review manual: tipe `i64`, `quota_total: i32`, `AppError::unprocessable(&str, &str)` menerima dua argumen.)

---

### Task 4: Direct hire jadi offer (fund_contract)

**Files:**
- Modify: `backend/src/presentation/routes/contracts.rs` (cabang `direct_hire`, sekitar baris 142-197; import; pesan sistem; audit; jadwal job)
- Test: manual review + unit test Task 1

**Interfaces:**
- Produces: kontrak `direct_hire` dibuat `awaiting_acceptance`, tanpa checkout.
- Consumes: `schedule_job_tx`, `cancel_pending_jobs_tx` dari `infrastructure::db`.

- [ ] **Step 1: Hentikan checkout untuk direct hire**

Ganti isi blok `if opp_id == "direct_hire" { ... } else { ... }` sehingga cabang direct hire menjadi:

```rust
    let (payment, direct_order_id, initial_escrow_status) = if opp_id == "direct_hire" {
        let has_relation: Option<String> = sqlx::query_scalar(
            r#"
            SELECT id FROM talent_unlocks WHERE employer_id = $1 AND talent_id = $2
            UNION ALL
            SELECT id FROM conversations WHERE employer_id = $1 AND talent_id = $2
            LIMIT 1
            "#,
        )
        .bind(&auth.user_id)
        .bind(talent_id)
        .fetch_optional(&state.db)
        .await?;
        if has_relation.is_none() {
            return Err(AppError::forbidden(
                "Direct hire memerlukan pembukaan profil talenta atau percakapan aktif terlebih dahulu.",
            ));
        }

        let resp = CheckoutResponse {
            provider: provider.kind().as_str().to_string(),
            provider_name: provider.provider_name().to_string(),
            is_sandbox: provider.is_sandbox(),
            provider_intent_id: String::new(),
            status: "awaiting_acceptance".to_string(),
            provider_label: provider.label(),
            timestamp: Utc::now().to_rfc3339(),
            snap_token: None,
            redirect_url: None,
            payment_type: None,
        };
        (resp, None, "awaiting_acceptance")
    } else {
        // ... cabang proyek tetap seperti sekarang ...
    };
```

`initial_escrow_status` kini `&'static str`; pastikan binding `.bind(initial_escrow_status)` tetap bekerja.

- [ ] **Step 2: Pesan sistem + audit untuk status offer**

Ganti blok `let sys_body = if initial_escrow_status == "funded" { ... } else { ... }` menjadi `match`:

```rust
    let sys_body = match initial_escrow_status {
        "funded" => format!(
            "Dana Escrow untuk \"{}\" ditahan aman via {}. Proyek kini berstatus Aktif.",
            req.title.trim(),
            payment.provider_label
        ),
        "awaiting_acceptance" => format!(
            "Menunggu persetujuan talenta sebelum dana Escrow untuk \"{}\" dikunci.",
            req.title.trim()
        ),
        _ => format!(
            "Menunggu konfirmasi pembayaran Dana Escrow untuk \"{}\" via {}.",
            req.title.trim(),
            payment.provider_label
        ),
    };
```

Ganti `action: "CONTRACT_FUNDED"` menjadi:

```rust
            action: if initial_escrow_status == "awaiting_acceptance" {
                "CONTRACT_OFFER_CREATED"
            } else {
                "CONTRACT_FUNDED"
            },
```

- [ ] **Step 3: Jadwalkan expiry**

Setelah `cancel_pending_jobs_tx(...)` di cabang proyek, dan untuk direct hire sebelum commit, tambahkan:

```rust
    if initial_escrow_status == "awaiting_acceptance" {
        schedule_job_tx(
            &mut tx,
            "expire_contract_offer",
            &contract_id,
            now + chrono::Duration::days(7),
        )
        .await?;
    }
```

Tambahkan `schedule_job_tx` ke import `crate::infrastructure::db::{...}` bila belum.

- [ ] **Step 4: Verifikasi**

Run: `cd backend && cargo check 2>&1 | tail -30`
Expected: tidak ada error; `CheckoutResponse` punya field `snap_token`, `redirect_url`, `payment_type`.

---

### Task 5: Endpoint accept / decline (talenta)

**Files:**
- Modify: `backend/src/presentation/routes/contracts.rs`
- Modify: `backend/src/presentation/routes/mod.rs` (utoipa paths + route)

**Interfaces:**
- Produces:
  - `pub async fn accept_contract(auth: AuthContext, Path(contract_id): Path<String>, State(state): State<AppState>) -> Result<Json<ContractMutationResponse>, AppError>`
  - `pub async fn decline_contract(...)` — signature sama
- Consumes: `can_talent_respond_to_offer`, `cancel_pending_jobs_tx`, `append_audit_log`, `fetch_contract_by_id`.

- [ ] **Step 1: Implementasi `accept_contract`**

Struktur (ikuti pola `file_dispute`):

```rust
pub async fn accept_contract(
    auth: AuthContext,
    Path(contract_id): Path<String>,
    State(state): State<AppState>,
) -> Result<Json<ContractMutationResponse>, AppError> {
    let mut tx = begin_financial_tx(&state.db).await?;
    #[derive(FromRow)]
    struct OfferRow {
        id: String,
        talent_id: String,
        escrow_status: String,
    }
    let row: OfferRow = sqlx::query_as(
        "SELECT id, talent_id, escrow_status FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(&contract_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Kontrak Escrow tidak ditemukan."))?;

    if row.talent_id != auth.user_id {
        return Err(AppError::forbidden("Hanya talenta penerima offer yang dapat menerima."));
    }
    let status = EscrowStatus::from_str_status(&row.escrow_status)
        .ok_or_else(|| AppError::internal("Status escrow tidak dikenal."))?;
    if !can_talent_respond_to_offer(status) {
        return Err(AppError::conflict("Offer ini sudah tidak menunggu jawaban."));
    }

    let now = Utc::now();
    sqlx::query(
        "UPDATE escrow_contracts SET escrow_status = 'pending_funding', updated_at = $1 WHERE id = $2",
    )
    .bind(now)
    .bind(&contract_id)
    .execute(&mut *tx)
    .await?;

    cancel_pending_jobs_tx(&mut tx, "expire_contract_offer", &contract_id).await?;
    schedule_job_tx(&mut tx, "expire_contract_offer", &contract_id, now + chrono::Duration::days(7)).await?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: Some(&auth.user_id),
            actor_role: Some("talent"),
            entity_type: "escrow_contract",
            entity_id: &contract_id,
            action: "OFFER_ACCEPTED",
            before_state: Some(json!({ "escrowStatus": "awaiting_acceptance" })),
            after_state: json!({ "escrowStatus": "pending_funding" }),
        },
    )
    .await?;

    tx.commit().await?;
    build_contract_mutation_response(&state, &contract_id, &auth).await
}
```

- [ ] **Step 2: Implementasi `decline_contract`**

Sama, tetapi UPDATE ke `'cancelled'`, `cancel_pending_jobs_tx` saja (tanpa schedule), audit `OFFER_DECLINED`.

- [ ] **Step 3: Helper respons**

Tambahkan di `contracts.rs` (pakai fungsi yang sudah diimpor di baris ~30):

```rust
async fn build_contract_mutation_response(
    state: &AppState,
    contract_id: &str,
    auth: &AuthContext,
) -> Result<Json<ContractMutationResponse>, AppError> {
    let contract = fetch_contract_by_id(&state.db, contract_id).await?;
    let (opportunities, (conversations, messages_by_conversation)) = tokio::try_join!(
        fetch_user_opportunities(&state.db, &auth.user_id, 50),
        fetch_user_conversations_with_messages(&state.db, &auth.user_id, 50, 30),
    )?;
    Ok(Json(ContractMutationResponse {
        contract,
        opportunities,
        conversations,
        messages_by_conversation,
    }))
}
```

- [ ] **Step 4: Daftarkan route + OpenAPI**

Di `mod.rs`, tambahkan `contracts::accept_contract, contracts::decline_contract` ke daftar `paths(...)`, dan:

```rust
        .route("/api/contracts/:id/accept", post(contracts::accept_contract))
        .route("/api/contracts/:id/decline", post(contracts::decline_contract))
```

di router tulis yang sama dengan `/api/contracts/fund`.

- [ ] **Step 5: Verifikasi**

Run: `cd backend && cargo check 2>&1 | tail -30`
Expected: tidak ada error.

---

### Task 6: Endpoint pay (employer)

**Files:**
- Modify: `backend/src/presentation/routes/contracts.rs`
- Modify: `backend/src/presentation/routes/mod.rs`

**Interfaces:**
- Produces: `pub async fn pay_contract(auth, Path(contract_id), State(state)) -> Result<Json<FundContractResponse>, AppError>`
- Consumes: `payment_intents` (purpose `escrow_contract`), `provider.create_checkout`, `settle_payment_intent_tx`.

- [ ] **Step 1: Implementasi**

Alur:
1. Lock kontrak `FOR UPDATE`; ambil `employer_id`, `escrow_status`, `gross_amount_minor`, `currency`.
2. `employer_id != auth.user_id` → 403.
3. Status harus `pending_funding` → selain itu 409.
4. Cari intent pending:
   ```sql
   SELECT id, snap_token, redirect_url, payment_type
   FROM payment_intents
   WHERE purpose = 'escrow_contract' AND reference_id = $1 AND status = 'pending'
   ORDER BY created_at DESC LIMIT 1
   ```
   Jika ada, kembalikan `CheckoutResponse` dari data itu tanpa membuat checkout baru.
5. Jika tidak ada: resolve provider, `create_checkout` dengan `amount_minor = gross_amount_minor`, `order_id = format!("TIMU-CTR-{contract_id}")`, lalu `INSERT INTO payment_intents (... 'escrow_contract', contract_id, ...)`.
6. Jika `checkout.status != "pending"`, panggil `settle_payment_intent_tx(&mut tx, &order_id, None, Some("sandbox_auto_captured"), None)`
   lalu `cancel_pending_jobs_tx(&mut tx, "expire_contract_offer", &contract_id).await?`
   (kontrak sudah `funded`, tidak perlu expiry lagi). Bila masih `pending`, biarkan job expiry berjalan.
7. Audit `CONTRACT_PAYMENT_INITIATED` (after_state: `providerIntentId`, `status`).
8. Commit; kembalikan `FundContractResponse { contract, payment }`.

`escrow_provider` kontrak sudah diisi saat offer dibuat; jangan menulis `"midtrans"`.

- [ ] **Step 2: Daftarkan route + OpenAPI**

`mod.rs`: tambahkan `contracts::pay_contract` ke `paths(...)` dan
`.route("/api/contracts/:id/pay", post(contracts::pay_contract))`.

- [ ] **Step 3: Verifikasi**

Run: `cd backend && cargo check 2>&1 | tail -30`
Expected: tidak ada error.

---

### Task 7: Worker expiry offer + pending_funding

**Files:**
- Modify: `backend/src/infrastructure/scheduler/worker.rs`

**Interfaces:**
- Produces: `handle_expire_contract_offer(pool: &PgPool, contract_id: &str) -> Result<(), String>`

- [ ] **Step 1: Tambah dispatch**

Di `match job.job_type.as_str()`:

```rust
            "expire_contract_offer" => handle_expire_contract_offer(pool, &job.target_id).await,
```

- [ ] **Step 2: Implementasi handler**

```rust
async fn handle_expire_contract_offer(pool: &PgPool, contract_id: &str) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let row: Option<(String, String)> = sqlx::query_as(
        "SELECT escrow_status, employer_id FROM escrow_contracts WHERE id = $1 FOR UPDATE",
    )
    .bind(contract_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    let Some((status, _employer_id)) = row else {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    };

    if status != "awaiting_acceptance" && status != "pending_funding" {
        tx.commit().await.map_err(|e| e.to_string())?;
        return Ok(());
    }

    sqlx::query(
        "UPDATE escrow_contracts SET escrow_status = 'cancelled', updated_at = NOW() WHERE id = $1",
    )
    .bind(contract_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;

    append_audit_log(
        &mut tx,
        AuditLogInput {
            actor_user_id: None,
            actor_role: Some("system_scheduler"),
            entity_type: "escrow_contract",
            entity_id: contract_id,
            action: "EXPIRE_CONTRACT_OFFER",
            before_state: Some(json!({ "escrowStatus": status })),
            after_state: json!({ "escrowStatus": "cancelled" }),
        },
    )
    .await
    .map_err(|e| e.to_string())?;

    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(())
}
```

- [ ] **Step 3: Verifikasi**

Run: `cd backend && cargo check 2>&1 | tail -30`
Expected: tidak ada error.

---

### Task 8: Gerbang kontak chat + jangan timpa tautan aktif

**Files:**
- Modify: `backend/src/presentation/routes/chat.rs` (sekitar baris 289-318)
- Modify: `backend/src/presentation/routes/contracts.rs` (attach percakapan, sekitar baris 452-486)

**Interfaces:**
- Consumes: `is_active_escrow_status`.

- [ ] **Step 1: Ganti gerbang kontak**

Di `chat.rs`, ganti:

```rust
    if contract_id.is_none() {
```

menjadi:

```rust
    let has_active_contract: bool = match contract_id.as_deref() {
        Some(cid) => sqlx::query_scalar(
            "SELECT EXISTS(
                SELECT 1 FROM escrow_contracts
                WHERE id = $1
                  AND escrow_status IN ('funded','deliverable_submitted','revision_requested','disputed')
            )",
        )
        .bind(cid)
        .fetch_one(&mut *tx)
        .await?,
        None => false,
    };

    if !has_active_contract {
```

Sisa blok (cek `talent_unlocks`) tetap.

- [ ] **Step 2: Jangan timpa tautan aktif**

Di `contracts.rs`, sebelum `UPDATE conversations SET contract_id`, hitung:

```rust
            let existing_status: Option<String> = sqlx::query_scalar(
                "SELECT ec.escrow_status
                 FROM conversations c
                 LEFT JOIN escrow_contracts ec ON ec.id = c.contract_id
                 WHERE c.id = $1",
            )
            .bind(&cid)
            .fetch_optional(&mut *tx)
            .await?
            .flatten();

            let may_relink = match existing_status.as_deref() {
                None => true,
                Some(s) => matches!(s, "refunded" | "cancelled" | "released"),
            };
            if may_relink {
                sqlx::query("UPDATE conversations SET contract_id = $1 WHERE id = $2")
                    .bind(&contract_id)
                    .bind(&cid)
                    .execute(&mut *tx)
                    .await?;
            }
```

- [ ] **Step 3: Verifikasi**

Run: `cd backend && cargo check 2>&1 | tail -30`
Expected: tidak ada error; `query_scalar` dengan `Option<Option<String>>` ditangani lewat `.flatten()`.

---

### Task 9: Tipe + context frontend

**Files:**
- Modify: `src/types/timu.ts:20-27`
- Modify: `src/context/WorkspaceContext.tsx` (interface sekitar 197-206; provider sekitar 1876-1955; value list sekitar 2679)

**Interfaces:**
- Produces:
  - `acceptContract(contractId: string): Promise<{ ok: boolean; error?: string }>`
  - `declineContract(contractId: string): Promise<{ ok: boolean; error?: string }>`
  - `payContract(contractId: string): Promise<{ ok: boolean; contract?: EscrowContract; error?: string }>`

- [ ] **Step 1: Perluas union status**

```ts
export type EscrowStatus =
  | 'awaiting_acceptance'
  | 'pending_funding'
  | 'funded'
  | 'deliverable_submitted'
  | 'revision_requested'
  | 'released'
  | 'disputed'
  | 'refunded'
  | 'cancelled';
```

- [ ] **Step 2: Tambah ke interface context**

```ts
  acceptContract: (contractId: string) => Promise<{ ok: boolean; error?: string }>;
  declineContract: (contractId: string) => Promise<{ ok: boolean; error?: string }>;
  payContract: (contractId: string) => Promise<{ ok: boolean; contract?: EscrowContract; error?: string }>;
```

- [ ] **Step 3: Implementasi provider**

`acceptContract`/`declineContract`: POST ke `/api/contracts/${id}/accept` / `/decline`; pada sukses, ganti kontrak di state:

```ts
        setContracts((prev) => prev.map((c) => (c.id === contractId ? data.contract : c)));
        if (data.conversations) setConversations(data.conversations);
        if (data.messagesByConversation) setMessagesByConversation(data.messagesByConversation);
```

`payContract`: POST `/api/contracts/${id}/pay`; pada sukses update kontrak dan, bila `data.payment?.status === 'pending'`, panggil `completeAsyncMidtransCheckout` seperti `fundContract`.

Semua: di mode demo lokal, kembalikan `{ ok: false, error: 'Alur offer tidak tersedia di mode demo.' }`.

- [ ] **Step 4: Daftarkan di value provider**

Tambahkan ketiganya ke objek yang di-`useMemo`/value (dekat `fundContract`, `releaseContract`).

- [ ] **Step 5: Verifikasi**

Run: `npm run lint`
Expected: exit 0.

---

### Task 10: UI offer + total pembayaran

**Files:**
- Modify: `src/components/StatusBadge.tsx` (`ESCROW_STATUS_CONFIG`)
- Modify: `src/pages/EmployerProjectsPage.tsx` (kartu kontrak ~800-940, modal pre-publish ~1040, dummy escrow amount ~250 & ~409)
- Modify: `src/pages/TalentMyProjectsPage.tsx` (kartu kontrak ~387-500, `activeContracts` ~134-148)
- Modify: `src/pages/ChatPage.tsx` (handleFundEscrow ~188-222; kartu escrow ~420-470)

**Interfaces:**
- Consumes: `acceptContract`, `declineContract`, `payContract` dari Task 9.

- [ ] **Step 1: Label badge**

Tambahkan ke `ESCROW_STATUS_CONFIG`:

```ts
  awaiting_acceptance: {
    label: 'Menunggu Persetujuan',
    easyLabel: 'Menunggu Jawaban Pekerja',
    classes: 'bg-warning-soft text-warning',
    dot: 'bg-warning',
  },
  cancelled: {
    label: 'Dibatalkan',
    easyLabel: 'Dibatalkan',
    classes: 'bg-subtle text-muted',
    dot: 'bg-caption',
  },
```

Gunakan kelas warna yang sudah ada di file (jangan mengarang token baru; jika `warning` tidak ada, pakai `info`).

- [ ] **Step 2: Employer — total pembayaran**

Di modal pre-publish (`bd = calculateEscrowBreakdown(pendingEscrowOpp.budgetMinor)`),
ganti basis menjadi total:

```ts
  const totalEscrowMinor = pendingEscrowOpp.budgetMinor * (pendingEscrowOpp.quotaTotal || 1);
  const bd = calculateEscrowBreakdown(totalEscrowMinor);
```

Lakukan hal sama pada `dummyEscrowAction` (`amountMinor`) dan pada kartu proyek yang
menampilkan `formatMoney(opp.budgetMinor, ...)` → tampilkan
`formatMoney(opp.budgetMinor, ...)` + `" / orang"` bila `quotaTotal > 1`.

- [ ] **Step 3: Employer — tombol Bayar**

Pada kartu kontrak, tambahkan:

```tsx
{ctr.escrowStatus === 'awaiting_acceptance' && (
  <p className="text-xs text-muted">Menunggu persetujuan talenta.</p>
)}
{ctr.escrowStatus === 'pending_funding' && (
  <button
    type="button"
    disabled={busy}
    onClick={async () => {
      setBusy(true);
      const res = await payContract(ctr.id);
      setBusy(false);
      setFeedback(res.ok
        ? { type: 'success', text: 'Pembayaran Escrow diproses.' }
        : { type: 'error', text: res.error || 'Gagal membayar Escrow.' });
    }}
    className="min-h-[42px] rounded-xl bg-gold px-3 text-xs font-extrabold text-gold-fg hover:bg-gold-hover"
  >
    Bayar Escrow
  </button>
)}
```

- [ ] **Step 4: Talenta — Terima/Tolak**

Di `TalentMyProjectsPage`, untuk `contract.escrowStatus === 'awaiting_acceptance'` tampilkan dua tombol yang memanggil `acceptContract`/`declineContract`, lalu set feedback. Pastikan `activeContracts` menyertakan `awaiting_acceptance` (filter sekarang hanya mengecualikan `released`/`refunded`, jadi sudah benar; tambahkan `cancelled` ke pengecualian).

- [ ] **Step 5: ChatPage — pesan & aksi**

Di `handleFundEscrow`, ganti pesan sukses menjadi:

```ts
        const msg = 'Offer terkirim. Dana baru dikunci setelah talenta menyetujui.';
```

Pada kartu escrow chat, tambahkan tombol yang sama seperti langkah 3/4 berdasarkan
`activeContract.escrowStatus` dan peran (`role === 'employer'`).

- [ ] **Step 6: Verifikasi**

Run: `npm run lint`
Expected: exit 0.

---

### Task 11: Guard demo engine

**Files:**
- Modify: `src/lib/localWorkspaceEngine.ts` (`updateApplicationStatus` ~702-726; `fundContract` ~728-790)

**Interfaces:**
- Produces: demo menolak fund tanpa lamaran `hired`, menolak kontrak ganda, dan menolak melebihi `escrowFundedMinor`.

- [ ] **Step 1: Guard `fundContract`**

Setelah `const ws = loadState(sessionKey);`:

```ts
    if (payload.opportunityId) {
      const opp = ws.opportunities.find((o) => o.id === payload.opportunityId);
      if (!opp) return { ok: false as const, error: 'Proyek tidak ditemukan.' };

      const app = ws.applications.find(
        (a) => a.opportunityId === payload.opportunityId && a.talentId === payload.talentId
      );
      if (!app || app.status !== 'hired') {
        return {
          ok: false as const,
          error: 'Lamaran talenta harus berstatus hired sebelum dana Escrow dikunci.',
        };
      }

      const hasActive = ws.contracts.some(
        (c) =>
          c.opportunityId === payload.opportunityId &&
          c.talentId === payload.talentId &&
          c.escrowStatus !== 'refunded' &&
          c.escrowStatus !== 'cancelled'
      );
      if (hasActive) {
        return { ok: false as const, error: 'Kontrak Escrow aktif untuk talenta ini sudah ada.' };
      }

      const allocated = ws.contracts
        .filter(
          (c) =>
            c.opportunityId === payload.opportunityId &&
            c.escrowStatus !== 'refunded' &&
            c.escrowStatus !== 'cancelled'
        )
        .reduce((sum, c) => sum + c.grossAmountMinor, 0);
      const prepaid = opp.escrowFundedMinor ?? opp.budgetMinor;
      if (allocated + breakdown.grossAmountMinor > prepaid) {
        return {
          ok: false as const,
          error: 'Dana Escrow proyek yang sudah dibayar tidak mencukupi untuk kontrak tambahan.',
        };
      }
    }
```

Letakkan setelah `breakdown` dihitung.

- [ ] **Step 2: Guard `updateApplicationStatus`**

Tolak `status === 'hired'` bila status saat ini bukan `applied`/`shortlisted`:

```ts
    if (status === 'hired' && !['applied', 'shortlisted'].includes(app.status)) {
      return { ok: false as const, error: 'Lamaran ini tidak dapat diubah menjadi hired.' };
    }
```

- [ ] **Step 3: Verifikasi**

Run: `npm run lint`
Expected: exit 0.

---

### Task 12: Verifikasi akhir + laporan

- [ ] **Step 1: Type check frontend**

Run: `npm run lint`
Expected: exit 0.

- [ ] **Step 2: Diff check**

Run: `git diff --check`
Expected: exit 0.

- [ ] **Step 3: Status file**

Run: `git status --short`
Expected: hanya file yang direncanakan + dua spec/plan doc.

- [ ] **Step 4: Catat yang tidak bisa dijalankan**

Tulis di laporan: `cargo check`/`cargo test --lib` belum dijalankan (tidak ada toolchain Rust), dan migration `0013` belum diuji di DB.

- [ ] **Step 5: JANGAN commit**

Tidak ada `git commit`/`git push`.