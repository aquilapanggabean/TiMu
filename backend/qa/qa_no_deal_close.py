#!/usr/bin/env python3
"""TiMu runtime QA for closing a discussion with "Tidak Sepakat" (soft close).

Reuses the helpers from qa_runtime.py and runs against the same live backend
+ PostgreSQL (disposable DB only).

Coverage:
  ND-A - free chat opened by ACC Pelamar: close, writes blocked, history kept,
         reopened by a new accepted application
  ND-B - chat opened with a Token unlock: close + refund, writes blocked,
         reopened by a new unlock

Usage:
    python qa_no_deal_close.py --base-url http://127.0.0.1:8080 --jwt-secret "..." \
        --psql "wsl -d Ubuntu-24.04 bash /mnt/c/.../psql.sh"
"""

import argparse
import time
from datetime import datetime, timedelta, timezone

import qa_runtime
from qa_runtime import Api, Db, Pow, detail_of, record, register

PW = "QaPassw0rd!23"


def new_account(base, solver, db, tag, role):
    suffix = str(int(time.time() * 1000))[-7:]
    email = f"qa.{tag}.{suffix}@example.com"
    register(Api(base), solver, email, PW, f"QA {tag}", role, db=db)
    client = Api(base)
    uid = client.login(email, PW, db=db)["id"]
    return client, uid


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8080")
    ap.add_argument("--jwt-secret", required=True)
    ap.add_argument("--psql", required=True)
    args = ap.parse_args()

    base = args.base_url
    db = Db(args.psql)
    solver = Pow(args.jwt_secret)

    st, h = Api(base).call("GET", "/readyz", token="")
    record("Backend hidup (/readyz)", st == 200 and h.get("database") == "connected", f"status={st}")

    has_col = db.scalar(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_name='conversations' AND column_name='closed_at'"
    )
    record("ND-0 kolom conversations.closed_at ada (migration 0014)", has_col == "1", f"count={has_col}")

    emp, emp_id = new_account(base, solver, db, "nd_emp", "employer")
    tal, tal_id = new_account(base, solver, db, "nd_tal", "talent")
    tal2, tal2_id = new_account(base, solver, db, "nd_tal2", "talent")
    conv_a = f"conv_{emp_id}_{tal_id}"
    conv_b = f"conv_{emp_id}_{tal2_id}"

    def create_published_opportunity(title):
        st, res = emp.call(
            "POST",
            "/api/employer/opportunities",
            {
                "opportunityType": "escrow_gig",
                "title": title,
                "description": "Proyek uji QA runtime penutupan diskusi.",
                "deliverableScope": "Satu deliverable.",
                "careerField": "Desain Grafis & Feed Medsos",
                "workMode": "remote",
                "city": "Bandung",
                "timezone": "Asia/Jakarta",
                "budgetMinor": 50_000,
                "currency": "IDR",
                "deadline": (datetime.now(timezone.utc) + timedelta(days=14)).isoformat(),
                "quotaTotal": 1,
            },
        )
        assert st == 201, f"create opportunity failed: {st} {res}"
        opp = res["opportunity"]["id"]
        st, _ = emp.call("POST", f"/api/employer/opportunities/{opp}/confirm-escrow")
        assert st == 200, f"confirm-escrow failed: {st}"
        return opp

    def apply_and_accept(opp, talent_client, talent_id):
        st, _ = talent_client.call(
            "POST",
            f"/api/opportunities/{opp}/apply",
            {"pitch": "Saya siap mengerjakan.", "portfolioLink": "https://example.com/nd"},
        )
        assert st == 201, f"apply failed: {st}"
        app_id = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp}' AND talent_id='{talent_id}'")
        st, body = emp.call("PATCH", f"/api/applications/{app_id}/status", {"status": "shortlisted"})
        return st, app_id

    def closed_at(conv_id):
        return db.scalar(f"SELECT COALESCE(closed_at::text, 'NULL') FROM conversations WHERE id='{conv_id}'")

    def send(client, conv_id, text):
        return client.call("POST", f"/api/conversations/{conv_id}/messages", {"body": text})

    # ================= ND-A: free chat via ACC =================
    opp1 = create_published_opportunity("QA No-Deal A1")
    st, _ = apply_and_accept(opp1, tal, tal_id)
    record("ND-A1 ACC (shortlisted) membuka chat gratis", st == 200, f"status={st}")
    record("ND-A1 percakapan belum ditutup", closed_at(conv_a) == "NULL", f"closed_at={closed_at(conv_a)}")

    st, _ = send(emp, conv_a, "Halo, mari diskusi.")
    record("ND-A2 UMKM kirim pesan sebelum ditutup", st in (200, 201), f"status={st}")
    st, _ = send(tal, conv_a, "Baik, terima kasih.")
    record("ND-A2 talenta kirim pesan sebelum ditutup", st in (200, 201), f"status={st}")

    st, body = emp.call("POST", f"/api/conversations/{conv_a}/refund-unlock-no-deal")
    record("ND-A3 Tidak Sepakat berhasil", st == 200, f"status={st} {detail_of(body) if st != 200 else ''}")
    record("ND-A3 closed_at terisi di DB", closed_at(conv_a) != "NULL", f"closed_at={closed_at(conv_a)}")
    conv_dto = (body.get("conversation") or {}) if isinstance(body, dict) else {}
    record("ND-A3 respons memuat closedAt", bool(conv_dto.get("closedAt")), f"closedAt={conv_dto.get('closedAt')}")

    st, body = send(emp, conv_a, "Pesan setelah ditutup")
    record("ND-A4 UMKM kirim setelah ditutup -> 409", st == 409, f"status={st} detail={detail_of(body)}")
    st, body = send(tal, conv_a, "Balasan setelah ditutup")
    record("ND-A4 talenta kirim setelah ditutup -> 409", st == 409, f"status={st} detail={detail_of(body)}")
    n_after = db.scalar(
        f"SELECT count(*) FROM chat_messages WHERE conversation_id='{conv_a}' AND body IN ('Pesan setelah ditutup','Balasan setelah ditutup')"
    )
    record("ND-A4 pesan yang ditolak tidak tersimpan", n_after == "0", f"count={n_after}")

    st, body = emp.call("GET", f"/api/conversations/{conv_a}/messages")
    msgs = body if isinstance(body, list) else (body.get("messages") if isinstance(body, dict) else None)
    record("ND-A5 riwayat tetap terbaca (GET messages)", st == 200 and bool(msgs), f"status={st} n={len(msgs) if msgs else 0}")

    st, body = tal.call("POST", f"/api/conversations/{conv_a}/contact-consent", {"channel": "whatsapp"})
    record("ND-A6 tukar kontak di percakapan tertutup ditolak", st == 409, f"status={st} detail={detail_of(body)}")

    st, body = emp.call("POST", f"/api/conversations/{conv_a}/refund-unlock-no-deal")
    record("ND-A7 Tidak Sepakat ulang ditolak", st in (404, 409), f"status={st}")

    # Reopen: a new accepted application re-engages the same conversation.
    opp2 = create_published_opportunity("QA No-Deal A2")
    st, _ = apply_and_accept(opp2, tal, tal_id)
    record("ND-A8 ACC lamaran baru berhasil", st == 200, f"status={st}")
    record("ND-A8 percakapan terbuka lagi (closed_at NULL)", closed_at(conv_a) == "NULL", f"closed_at={closed_at(conv_a)}")
    st, _ = send(emp, conv_a, "Kita lanjut proyek baru.")
    record("ND-A8 UMKM bisa kirim setelah dibuka lagi", st in (200, 201), f"status={st}")
    st, _ = send(tal, conv_a, "Siap.")
    record("ND-A8 talenta bisa kirim setelah dibuka lagi", st in (200, 201), f"status={st}")

    # ================= ND-B: Token unlock + refund =================
    # unlock_talent only lists candidates who finished the first quest.
    db.exec(f"UPDATE talent_profiles SET first_quest_completed = TRUE WHERE user_id='{tal2_id}'")
    db.exec(f"UPDATE employer_profiles SET token_balance = 10 WHERE user_id='{emp_id}'")
    st, body = emp.call("POST", "/api/employer/unlock-talent", {"talentId": tal2_id})
    record("ND-B1 unlock talenta (Token)", st == 200, f"status={st} {detail_of(body) if st != 200 else ''}")
    if st == 200:
        st, _ = send(emp, conv_b, "Halo dari unlock.")
        record("ND-B2 kirim pesan setelah unlock", st in (200, 201), f"status={st}")

        st, body = emp.call("POST", f"/api/conversations/{conv_b}/refund-unlock-no-deal")
        record("ND-B3 Auto-Refund Token berhasil", st == 200, f"status={st} {detail_of(body) if st != 200 else ''}")
        record("ND-B3 closed_at terisi di DB", closed_at(conv_b) != "NULL", f"closed_at={closed_at(conv_b)}")

        st, body = send(emp, conv_b, "Chat gratis setelah refund")
        record("ND-B4 UMKM tidak bisa chat gratis setelah refund -> 409", st == 409, f"status={st} detail={detail_of(body)}")

        bal_before = db.scalar(f"SELECT token_balance FROM employer_profiles WHERE user_id='{emp_id}'")
        st, body = emp.call("POST", "/api/employer/unlock-talent", {"talentId": tal2_id})
        bal_after = db.scalar(f"SELECT token_balance FROM employer_profiles WHERE user_id='{emp_id}'")
        record("ND-B5 unlock ulang berhasil dan memotong Token", st == 200 and int(bal_after) == int(bal_before) - 1, f"status={st} before={bal_before} after={bal_after}")
        record("ND-B5 percakapan terbuka lagi", closed_at(conv_b) == "NULL", f"closed_at={closed_at(conv_b)}")
        st, _ = send(emp, conv_b, "Dibuka lagi setelah unlock baru.")
        record("ND-B5 UMKM bisa kirim setelah dibuka lagi", st in (200, 201), f"status={st}")

    fails = [r for r in qa_runtime.results if r[1] == qa_runtime.FAIL]
    print(f"\n==== {len(qa_runtime.results) - len(fails)} PASS / {len(fails)} FAIL ====")
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main()
