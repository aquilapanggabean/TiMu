#!/usr/bin/env python3
"""TiMu runtime QA for project refund/cancel and dispute mediation.

Reuses the helpers from qa_runtime.py (Api, Db, Pow, register) and runs against
the same live backend + PostgreSQL.

Coverage:
  RC  - cancel project with refund (paid + unpaid, with/without active talent)
  DS  - file dispute (happy path, unauthorized, bad state, validation)
  MD  - admin/mediator resolution (release / refund / split, plus negative cases)

Usage:
    python qa_dispute_refund.py --base-url http://127.0.0.1:8080 --jwt-secret "..." \
        --psql "wsl -d Ubuntu-24.04 bash /mnt/c/.../psql.sh"
"""

import argparse
import time
from datetime import datetime, timedelta, timezone

from qa_runtime import Api, Db, Pow, record, register, detail_of, results
import qa_runtime

PW = "QaPassw0rd!23"


def new_account(base, solver, db, tag, role):
    suffix = str(int(time.time() * 1000))[-7:]
    email = f"qa.{tag}.{suffix}@example.com"
    register(Api(base), solver, email, PW, f"QA {tag}", role, db=db)
    client = Api(base)
    uid = client.login(email, PW, db=db)["id"]
    return client, uid, email


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8080")
    ap.add_argument("--jwt-secret", required=True)
    ap.add_argument("--psql", required=True)
    args = ap.parse_args()

    base = args.base_url
    db = Db(args.psql)
    solver = Pow(args.jwt_secret)
    suffix = str(int(time.time()))[-6:]

    st, h = Api(base).call("GET", "/readyz", token="")
    record("Backend hidup (/readyz)", st == 200 and h.get("database") == "connected", f"status={st}")

    emp, emp_id, _ = new_account(base, solver, db, "rc_emp", "employer")
    tal, tal_id, _ = new_account(base, solver, db, "rc_tal", "talent")

    def create_opportunity(client, quota=1, budget=50_000):
        st, res = client.call(
            "POST",
            "/api/employer/opportunities",
            {
                "opportunityType": "escrow_gig",
                "title": f"QA Refund Dispute {suffix}",
                "description": "Proyek uji QA runtime refund/cancel dan dispute.",
                "deliverableScope": "Satu deliverable.",
                "careerField": "Desain Grafis & Feed Medsos",
                "workMode": "remote",
                "city": "Bandung",
                "timezone": "Asia/Jakarta",
                "budgetMinor": budget,
                "currency": "IDR",
                "deadline": (datetime.now(timezone.utc) + timedelta(days=14)).isoformat(),
                "quotaTotal": quota,
            },
        )
        assert st == 201, f"create opportunity failed: {st} {res}"
        return res["opportunity"]["id"]

    # ================= RC: cancel project with refund =================
    # RC-1: paid, no talent yet -> refund equals escrow funded and project closes.
    opp1 = create_opportunity(emp)
    st, _ = emp.call("POST", f"/api/employer/opportunities/{opp1}/confirm-escrow")
    funded1 = int(db.scalar(f"SELECT escrow_funded_minor FROM opportunities WHERE id='{opp1}'") or 0)
    opp_status_before = db.scalar(f"SELECT status FROM opportunities WHERE id='{opp1}'")
    st, res = emp.call("POST", f"/api/employer/opportunities/{opp1}/cancel-refund")
    refunded = int(res.get("refundedMinor") or 0) if isinstance(res, dict) else -1
    opp_status_after = db.scalar(f"SELECT status FROM opportunities WHERE id='{opp1}'")
    record(
        "RC-1 cancel proyek terbayar tanpa talenta -> refund penuh",
        st == 200 and refunded == funded1 and funded1 > 0 and opp_status_after == "closed",
        f"status={st} before={opp_status_before} refunded={refunded} funded={funded1} after={opp_status_after}",
    )
    audit = db.scalar(f"SELECT count(*) FROM audit_logs WHERE entity_id='{opp1}' AND action='CANCEL_WITH_REFUND'")
    record("RC-1 audit CANCEL_WITH_REFUND", audit != "0", f"audit={audit}")
    st, _ = emp.call("POST", f"/api/employer/opportunities/{opp1}/cancel-refund")
    record("RC-1b cancel ulang ditolak", st == 409, f"status={st}")

    # RC-2: unpaid (pending_payment) -> cancel succeeds with zero refund.
    opp2 = create_opportunity(emp)
    st2_before = db.scalar(f"SELECT status FROM opportunities WHERE id='{opp2}'")
    st, res = emp.call("POST", f"/api/employer/opportunities/{opp2}/cancel-refund")
    refunded2 = int(res.get("refundedMinor") or 0) if isinstance(res, dict) else -1
    record(
        "RC-2 cancel proyek belum dibayar -> refund 0",
        st == 200 and refunded2 == 0,
        f"status={st} opp_before={st2_before} refunded={refunded2}",
    )

    # RC-3: with an active talent (funded contract) -> cancel is refused.
    opp3 = create_opportunity(emp)
    emp.call("POST", f"/api/employer/opportunities/{opp3}/confirm-escrow")
    tal.call("POST", f"/api/opportunities/{opp3}/apply", {"pitch": "Saya siap mengerjakan.", "portfolioLink": "https://example.com/x"})
    app3 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp3}' AND talent_id='{tal_id}'")
    emp.call("POST", f"/api/applications/{app3}/open-chat")
    emp.call("PATCH", f"/api/applications/{app3}/status", {"status": "hired"})
    st, fund_res = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "opportunityId": opp3,
            "talentId": tal_id,
            "title": "QA Kontrak Dispute",
            "scopeSummary": "Lingkup kontrak untuk uji refund dan sengketa.",
            "grossAmountMinor": 50_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-rc3-{time.time_ns()}"},
    )
    ctr3 = (fund_res.get("contract") or {}).get("id") if isinstance(fund_res, dict) else None
    record("RC-3 kontrak ter-fund dibuat", st == 201 and bool(ctr3), f"status={st} ctr={ctr3}")
    st, res = emp.call("POST", f"/api/employer/opportunities/{opp3}/cancel-refund")
    record("RC-3 cancel dengan talenta aktif ditolak", st == 409, f"status={st} detail={detail_of(res)}")

    # ================= DS: file dispute =================
    def file_dispute(client, ctr, role, reason="Pekerjaan tidak sesuai", chronology="Talenta mengirim deliverable yang tidak sesuai brief.", **extra):
        body = {
            "reportedByRole": role,
            "reason": reason,
            "chronology": chronology,
            "chatTranscriptAttached": True,
            **extra,
        }
        return client.call("POST", f"/api/contracts/{ctr}/dispute", body)

    st, res = file_dispute(tal, ctr3, "talent")
    dispute_id = (res.get("dispute") or {}).get("id") if isinstance(res, dict) else None
    escrow_after = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr3}'")
    record("DS-1 talenta mengajukan sengketa", st == 201 and bool(dispute_id), f"status={st} dispute={dispute_id}")
    record("DS-1 kontrak menjadi disputed", escrow_after == "disputed", f"db={escrow_after}")
    dsp_status = db.scalar(f"SELECT status FROM dispute_reports WHERE id='{dispute_id}'") if dispute_id else None
    record("DS-1 laporan under_review", dsp_status == "under_review", f"db={dsp_status}")

    st, res = file_dispute(tal, ctr3, "talent")
    record("DS-2 sengketa ganda pada kontrak sama ditolak", st == 409, f"status={st}")

    st, res = file_dispute(emp, ctr3, "employer")
    record("DS-3 sengketa pada kontrak disputed ditolak", st == 409, f"status={st}")

    st, res = file_dispute(tal, ctr3, "talent", reason="x", chronology="pendek")
    record("DS-4 validasi kronologi terlalu pendek", st in (400, 409), f"status={st}")

    st, res = file_dispute(tal, "ctr_tidak_ada", "talent")
    record("DS-5 kontrak tidak dikenal -> 404", st == 404, f"status={st}")

    # DS-6: a different authenticated user (not a participant) is forbidden.
    outsider, outsider_id, outsider_email = new_account(base, solver, db, "rc_out", "talent")
    st, res = file_dispute(outsider, ctr3, "talent")
    record("DS-6 pengguna lain tidak boleh mengajukan sengketa", st == 403, f"status={st}")

    # ================= MD: admin/mediator resolution =================
    # Promote the outsider account to mediator via DB (platform_role column).
    db.exec(f"UPDATE users SET platform_role='mediator' WHERE id='{outsider_id}';")
    med = Api(base)
    med.login(outsider_email, PW, db=db)

    st, res = med.call("GET", "/api/admin/disputes")
    record("MD-0 mediator dapat melihat daftar sengketa", st == 200, f"status={st}")

    # resolve refund_to_employer
    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dispute_id}/resolve",
        {"outcome": "refund_to_employer", "note": "Bukti tidak mendukung klaim talenta."},
    )
    record("MD-1 resolve refund_to_employer", st == 200, f"status={st} detail={detail_of(res)}")
    escrow_final = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr3}'")
    record("MD-1 kontrak menjadi refunded", escrow_final == "refunded", f"db={escrow_final}")
    dsp_final = db.scalar(f"SELECT status FROM dispute_reports WHERE id='{dispute_id}'")
    record("MD-1 sengketa resolved", dsp_final == "resolved", f"db={dsp_final}")
    payout_rows = db.scalar(f"SELECT count(*) FROM payout_ledgers WHERE contract_id='{ctr3}'")
    record("MD-1 tidak ada payout ke talenta", payout_rows == "0", f"payout_rows={payout_rows}")

    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dispute_id}/resolve",
        {"outcome": "refund_to_employer", "note": "Coba selesaikan ulang."},
    )
    record("MD-2 resolve ulang ditolak", st == 409, f"status={st}")

    # ================= MD-3: release_to_talent =================
    opp4 = create_opportunity(emp, budget=80_000)
    emp.call("POST", f"/api/employer/opportunities/{opp4}/confirm-escrow")
    tal.call("POST", f"/api/opportunities/{opp4}/apply", {"pitch": "Saya siap mengerjakan.", "portfolioLink": "https://example.com/y"})
    app4 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp4}' AND talent_id='{tal_id}'")
    emp.call("POST", f"/api/applications/{app4}/open-chat")
    emp.call("PATCH", f"/api/applications/{app4}/status", {"status": "hired"})
    st, fund4 = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "opportunityId": opp4,
            "talentId": tal_id,
            "title": "QA Kontrak Release",
            "scopeSummary": "Lingkup kontrak untuk uji release mediasi.",
            "grossAmountMinor": 80_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-md3-{time.time_ns()}"},
    )
    ctr4 = (fund4.get("contract") or {}).get("id") if isinstance(fund4, dict) else None
    record("MD-3 kontrak ter-fund dibuat", st == 201 and bool(ctr4), f"status={st} {detail_of(fund4) if st != 201 else ''}")
    st, res = file_dispute(tal, ctr4, "talent")
    dsp4 = (res.get("dispute") or {}).get("id") if isinstance(res, dict) else None
    gross4 = int(db.scalar(f"SELECT gross_amount_minor FROM escrow_contracts WHERE id='{ctr4}'") or 0)
    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp4}/resolve",
        {"outcome": "release_to_talent", "note": "Bukti mendukung talenta."},
    )
    record("MD-3 resolve release_to_talent", st == 200, f"status={st} detail={detail_of(res)}")
    esc4 = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr4}'")
    record("MD-3 kontrak released", esc4 == "released", f"db={esc4}")
    rel = db.scalar(f"SELECT COALESCE(SUM(amount_minor),0) FROM wallet_transactions WHERE contract_id='{ctr4}' AND tx_type='escrow_release'")
    fee = db.scalar(f"SELECT COALESCE(SUM(amount_minor),0) FROM wallet_transactions WHERE contract_id='{ctr4}' AND tx_type='platform_fee'")
    record(
        "MD-3 payout talenta + fee = gross",
        int(rel or 0) + int(fee or 0) == gross4 and int(rel or 0) > 0,
        f"release={rel} fee={fee} gross={gross4}",
    )
    payout4 = db.scalar(f"SELECT status FROM payout_ledgers WHERE contract_id='{ctr4}'")
    record("MD-3 payout ledger dibuat", payout4 is not None, f"payout={payout4}")
    conv4 = db.scalar(f"SELECT id FROM conversations WHERE contract_id='{ctr4}' LIMIT 1")
    if conv4:
        sysmsg = db.scalar(f"SELECT count(*) FROM chat_messages WHERE conversation_id='{conv4}' AND sender_id='system'")
        record("MD-3 pesan sistem mediasi di chat", sysmsg != "0", f"system_messages={sysmsg}")

    # ================= MD-4: split_settlement =================
    opp5 = create_opportunity(emp, budget=100_000)
    emp.call("POST", f"/api/employer/opportunities/{opp5}/confirm-escrow")
    tal.call("POST", f"/api/opportunities/{opp5}/apply", {"pitch": "Saya siap mengerjakan.", "portfolioLink": "https://example.com/z"})
    app5 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp5}' AND talent_id='{tal_id}'")
    emp.call("POST", f"/api/applications/{app5}/open-chat")
    emp.call("PATCH", f"/api/applications/{app5}/status", {"status": "hired"})
    st, fund5 = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "opportunityId": opp5,
            "talentId": tal_id,
            "title": "QA Kontrak Split",
            "scopeSummary": "Lingkup kontrak untuk uji split settlement.",
            "grossAmountMinor": 100_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-md4-{time.time_ns()}"},
    )
    ctr5 = (fund5.get("contract") or {}).get("id") if isinstance(fund5, dict) else None
    record("MD-4 kontrak ter-fund dibuat", st == 201 and bool(ctr5), f"status={st} {detail_of(fund5) if st != 201 else ''}")
    st, res = file_dispute(tal, ctr5, "talent")
    dsp5 = (res.get("dispute") or {}).get("id") if isinstance(res, dict) else None

    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp5}/resolve",
        {"outcome": "split_settlement", "note": "Split tanpa nominal.", "talentPayoutMinor": None},
    )
    record("MD-4 split tanpa nominal ditolak", st == 400, f"status={st}")

    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp5}/resolve",
        {"outcome": "split_settlement", "note": "Nominal melebihi escrow.", "talentPayoutMinor": 100_000},
    )
    record("MD-4 split nominal >= gross ditolak", st == 400, f"status={st}")

    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp5}/resolve",
        {"outcome": "split_settlement", "note": "Split 60/40.", "talentPayoutMinor": 60_000},
    )
    record("MD-4 resolve split_settlement 60/40", st == 200, f"status={st} detail={detail_of(res)}")
    esc5 = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr5}'")
    record("MD-4 kontrak released", esc5 == "released", f"db={esc5}")
    split_row = db.scalar(
        f"SELECT talent_payout_minor || '|' || employer_refund_minor FROM dispute_reports WHERE id='{dsp5}'"
    )
    record("MD-4 nominal split tercatat 60000|40000", split_row == "60000|40000", f"row={split_row}")
    rel5 = db.scalar(f"SELECT COALESCE(SUM(amount_minor),0) FROM wallet_transactions WHERE contract_id='{ctr5}' AND tx_type='escrow_release'")
    record("MD-4 wallet release = nominal split talenta", int(rel5 or 0) == 60_000, f"release={rel5}")

    # ================= MD-5: negative admin cases =================
    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp5}/resolve",
        {"outcome": "refund_to_employer", "note": "Sudah selesai."},
    )
    record("MD-5 resolve sengketa selesai ditolak", st == 409, f"status={st}")

    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp5}/resolve",
        {"outcome": "outcome_ngawur", "note": "Outcome tidak dikenal."},
    )
    record("MD-5 outcome tidak dikenal ditolak", st in (400, 409), f"status={st}")

    st, res = med.call(
        "POST",
        f"/api/admin/disputes/{dsp5}/resolve",
        {"outcome": "release_to_talent", "note": "x"},
    )
    record("MD-5 catatan terlalu pendek ditolak", st in (400, 409), f"status={st}")

    st, res = emp.call("GET", "/api/admin/disputes")
    record("MD-5 non-admin tidak boleh akses konsol admin", st == 403, f"status={st}")

    print(f"\n==== {sum(1 for r in results if r[1] == 'PASS')} PASS / {sum(1 for r in results if r[1] == 'FAIL')} FAIL ====")
    for check, status, detail in results:
        if status == "FAIL":
            print(f"  FAIL: {check} - {detail}")
    return 1 if any(r[1] == "FAIL" for r in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
