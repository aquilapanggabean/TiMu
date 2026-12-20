#!/usr/bin/env python3
"""TiMu escrow hardening runtime QA.

Runs against a live backend API + PostgreSQL. Exercises the consent/billing
flows end to end through HTTP, then inspects DB state directly for the parts
that are not observable from responses.

Usage (Windows host; DB access is delegated to WSL psql):
    python qa_runtime.py --base-url http://127.0.0.1:8080 --jwt-secret "..." \
        --psql "wsl -d Ubuntu-24.04 bash /mnt/c/.../psql.sh"
"""

import argparse
import hashlib
import json
import shlex
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

PASS = "PASS"
FAIL = "FAIL"

results = []


def record(check, ok, detail=""):
    results.append((check, PASS if ok else FAIL, detail))
    print(f"[{PASS if ok else FAIL}] {check}" + (f" - {detail}" if detail else ""), flush=True)


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.token = None

    def call(self, method, path, body=None, token=None, headers=None):
        url = self.base + path
        data = None
        hdrs = {"Accept": "application/json"}
        if body is not None:
            data = json.dumps(body).encode()
            hdrs["Content-Type"] = "application/json"
        tok = token if token is not None else self.token
        if tok:
            hdrs["Authorization"] = f"Bearer {tok}"
        if headers:
            hdrs.update(headers)
        req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                payload = r.read()
                return r.status, json.loads(payload or b"{}")
        except urllib.error.HTTPError as e:
            payload = e.read()
            try:
                parsed = json.loads(payload or b"{}")
            except Exception:
                parsed = payload.decode(errors="replace")
            return e.code, parsed

    def login(self, email, password, db=None):
        if db is not None:
            # Same disposable-DB reset as register: login is capped at 10/5min.
            db.exec("DELETE FROM auth_rate_limits WHERE bucket_key LIKE '%/api/auth/login';")
        st, body = self.call("POST", "/api/auth/login", {"email": email, "password": password}, token="")
        assert st == 200, f"login {email} failed: {st} {body}"
        self.token = body["token"]
        return body["profile"]


class Pow:
    """Mirrors HumanVerificationService: SHA256-derived HMAC signature + leading-zero PoW."""

    DIFFICULTY = 14

    def __init__(self, jwt_secret):
        self.secret = hashlib.sha256(b"timu-human-challenge-v1:" + jwt_secret.encode()).digest()

    def solve(self, challenge):
        cid = challenge["challengeId"]
        nonce = challenge["nonce"]
        issued = challenge["issuedAtMs"]
        expires = challenge["expiresAtMs"]
        difficulty = challenge["difficulty"]
        sig = challenge["signature"]
        n = 0
        while True:
            cand = str(n)
            d = hashlib.sha256(f"{cid}:{nonce}:{cand}".encode()).digest()
            if int.from_bytes(d, "big") >> (256 - difficulty) == 0:
                return {
                    "challengeId": cid,
                    "challengeNonce": nonce,
                    "challengeIssuedAtMs": issued,
                    "challengeExpiresAtMs": expires,
                    "challengeSignature": sig,
                    "powNonce": cand,
                }
            n += 1


class Db:
    """Runs SQL through a WSL psql helper. --psql is a command prefix taking SQL as last arg."""

    SAFE_DB_SUFFIXES = ("_ci", "_qa", "_test")

    def __init__(self, psql_prefix):
        self.prefix = psql_prefix
        # These scripts delete rate-limit rows and promote users to mediator, so
        # refuse to run against anything that is not an explicitly disposable DB.
        name = self.scalar("SELECT current_database();") or ""
        if not name.endswith(self.SAFE_DB_SUFFIXES):
            raise SystemExit(
                f"Refusing to run: database '{name}' is not disposable "
                f"(name must end with one of {self.SAFE_DB_SUFFIXES})."
            )

    def scalar(self, sql):
        cmd = shlex.split(self.prefix, posix=False) + [sql]
        out = subprocess.run(cmd, capture_output=True, text=True)
        if out.returncode != 0:
            raise RuntimeError(f"psql failed: {out.stderr.strip()}")
        lines = [ln for ln in out.stdout.splitlines() if ln.strip()]
        return lines[0].strip() if lines else None

    def exec(self, sql):
        self.scalar(sql)


def register(api, pow_solver, email, password, full_name, role, db=None):
    if db is not None:
        # QA runs on a disposable DB: clear the persistent auth limiter so the
        # 2-per-15-minutes registration cap does not block the test matrix.
        db.exec("DELETE FROM auth_rate_limits WHERE bucket_key LIKE '%/api/auth/register';")
    st, ch = api.call("GET", "/api/auth/challenge", token="")
    assert st == 200, f"challenge failed: {st} {ch}"
    time.sleep(1.3)  # MIN_HUMAN_SOLVE_MS
    payload = {"fullName": full_name, "email": email, "password": password, "role": role}
    payload.update(pow_solver.solve(ch))
    st, body = api.call("POST", "/api/auth/register", payload, token="")
    assert st == 201, f"register {email} failed: {st} {body}"
    return body


def detail_of(body):
    if isinstance(body, dict):
        return body.get("detail") or body.get("message") or body.get("title") or json.dumps(body)[:160]
    return str(body)[:160]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8080")
    ap.add_argument("--jwt-secret", required=True)
    ap.add_argument("--psql", required=True, help="command prefix that runs psql with SQL as last argument")
    args = ap.parse_args()

    api = Api(args.base_url)
    db = Db(args.psql)
    solver = Pow(args.jwt_secret)
    suffix = str(int(time.time()))[-6:]

    st, h = api.call("GET", "/readyz", token="")
    record("Backend hidup (/readyz)", st == 200 and h.get("database") == "connected", f"status={st} body={h}")

    # ---------- accounts ----------
    pw = "QaPassw0rd!23"
    emp_email = f"qa.emp.{suffix}@example.com"
    t1_email = f"qa.t1.{suffix}@example.com"
    t2_email = f"qa.t2.{suffix}@example.com"
    for email, name, role in [
        (emp_email, "QA Employer", "employer"),
        (t1_email, "QA Talent One", "talent"),
        (t2_email, "QA Talent Two", "talent"),
    ]:
        register(api, solver, email, pw, name, role, db=db)

    emp = Api(args.base_url)
    emp_id = emp.login(emp_email, pw, db=db)["id"]
    t1 = Api(args.base_url)
    t1_id = t1.login(t1_email, pw, db=db)["id"]
    t2 = Api(args.base_url)
    t2_id = t2.login(t2_email, pw, db=db)["id"]
    record("Akun QA terdaftar & login (PoW dipecahkan)", True, f"emp={emp_id} t1={t1_id} t2={t2_id}")

    def new_talent(tag):
        email = f"qa.{tag}.{suffix}@example.com"
        register(api, solver, email, pw, f"QA Talent {tag}", "talent", db=db)
        client = Api(args.base_url)
        return client, client.login(email, pw, db=db)["id"]

    # ---------- multi-quota opportunity ----------
    budget = 100_000
    quota = 3
    st, opp_res = emp.call(
        "POST",
        "/api/employer/opportunities",
        {
            "opportunityType": "escrow_gig",
            "title": "QA Multi Kuota",
            "description": "Proyek uji QA runtime untuk multi kuota escrow.",
            "deliverableScope": "Satu deliverable per talenta.",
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
    record("Buat opportunity quota=3", st == 201, f"status={st} {detail_of(opp_res) if st != 201 else ''}")
    opp_id = (opp_res.get("opportunity") or {}).get("id") if isinstance(opp_res, dict) else None
    if not opp_id:
        opp_id = db.scalar(f"SELECT id FROM opportunities WHERE employer_id='{emp_id}' ORDER BY created_at DESC LIMIT 1")
    record("opportunity id didapat", bool(opp_id), str(opp_id))

    # ---------- MQ-2: escrow billing = budget x quota ----------
    st, conf = emp.call("POST", f"/api/employer/opportunities/{opp_id}/confirm-escrow")
    record("MQ-2 confirm-escrow sukses", st == 200, f"status={st} {detail_of(conf) if st != 200 else ''}")
    funded = int(db.scalar(f"SELECT escrow_funded_minor FROM opportunities WHERE id='{opp_id}'") or 0)
    budget_db = int(db.scalar(f"SELECT budget_minor FROM opportunities WHERE id='{opp_id}'") or 0)
    record("MQ-2 escrow_funded_minor == budget x quota", funded == budget * quota, f"funded={funded} expected={budget * quota}")
    record("MQ-2 budget_minor tetap B", budget_db == budget, f"budget={budget_db}")

    # ---------- applicants ----------
    # All applicants must exist and apply while the opportunity is still
    # `open`: the first funded contract flips it to `active` and closes apply.
    t3, t3_id = new_talent("t3")
    t4, t4_id = new_talent("t4")
    for talent_client, label, link in [
        (t1, "T1", "p1"),
        (t2, "T2", "p2"),
        (t3, "T3", "p3"),
        (t4, "T4", "p4"),
    ]:
        st, _ = talent_client.call(
            "POST",
            f"/api/opportunities/{opp_id}/apply",
            {"pitch": f"Saya {label} siap mengerjakan.", "portfolioLink": f"https://example.com/{link}"},
        )
        record(f"{label} melamar", st == 201, f"status={st}")
    app1 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp_id}' AND talent_id='{t1_id}'")
    app2 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp_id}' AND talent_id='{t2_id}'")
    app3 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp_id}' AND talent_id='{t3_id}'")
    app4 = db.scalar(f"SELECT id FROM applications WHERE opportunity_id='{opp_id}' AND talent_id='{t4_id}'")

    def fund(talent_id, opp=opp_id, amount=budget):
        return emp.call(
            "POST",
            "/api/contracts/fund",
            {
                **({"opportunityId": opp} if opp else {}),
                "talentId": talent_id,
                "title": "QA Kontrak Escrow",
                "scopeSummary": "Ringkasan lingkup pekerjaan QA runtime.",
                "grossAmountMinor": amount,
                "currency": "IDR",
                "clickwrapAccepted": True,
            },
            headers={"Idempotency-Key": f"qa-{talent_id}-{time.time_ns()}"},
        )

    # ---------- F1-1: funding before hired is rejected ----------
    st, body = fund(t1_id)
    record("F1-1 fund saat applied ditolak 403 + pesan hired", st == 403 and "hired" in detail_of(body), f"status={st} detail={detail_of(body)}")
    n1 = db.scalar(f"SELECT count(*) FROM escrow_contracts WHERE opportunity_id='{opp_id}' AND talent_id='{t1_id}'")
    record("F1-1 tidak ada kontrak dibuat", n1 == "0", f"count={n1}")

    # ---------- F1-5: non-applicant ----------
    t5, t5_id = new_talent("t5")
    st, body = fund(t5_id)
    record("F1-5 fund non-pelamar ditolak", st in (403, 404), f"status={st}")

    # ---------- F1-2: hire then fund ----------
    st, _ = emp.call("POST", f"/api/applications/{app1}/open-chat")
    record("Open chat T1 (relasi direct hire)", st == 200, f"status={st}")
    st, _ = emp.call("PATCH", f"/api/applications/{app1}/status", {"status": "hired"})
    record("Hire T1 sukses", st == 200, f"status={st}")
    st, body = fund(t1_id)
    record("F1-2 fund setelah hired sukses", st == 201, f"status={st} {detail_of(body) if st != 201 else ''}")
    ctr1 = db.scalar(f"SELECT id FROM escrow_contracts WHERE opportunity_id='{opp_id}' AND talent_id='{t1_id}' ORDER BY created_at DESC LIMIT 1")
    ctr1_status = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr1}'")
    record("F1-2 kontrak berstatus funded", ctr1_status == "funded", f"status={ctr1_status}")
    qf = db.scalar(f"SELECT quota_filled FROM opportunities WHERE id='{opp_id}'")
    record("F1-2 quota_filled bertambah", qf == "1", f"quota_filled={qf}")

    # ---------- F1-4: second active contract for same pair ----------
    st, body = fund(t1_id)
    record("F1-4 fund kedua untuk pasangan sama ditolak", st in (409, 403), f"status={st}")
    n = db.scalar(f"SELECT count(*) FROM escrow_contracts WHERE opportunity_id='{opp_id}' AND talent_id='{t1_id}' AND escrow_status NOT IN ('refunded','cancelled')")
    record("F1-4 tetap satu kontrak aktif", n == "1", f"count={n}")

    # ---------- MQ-3/4: fill remaining quota ----------
    emp.call("POST", f"/api/applications/{app2}/open-chat")
    st, _ = emp.call("PATCH", f"/api/applications/{app2}/status", {"status": "hired"})
    st, body = fund(t2_id)
    record("MQ-3 hire talenta ke-2 lalu fund sukses", st == 201, f"status={st} {detail_of(body) if st != 201 else ''}")
    record("MQ quota_filled = 2", db.scalar(f"SELECT quota_filled FROM opportunities WHERE id='{opp_id}'") == "2", "")

    # Third hire: open-chat first so the applicant can be hired + funded.
    emp.call("POST", f"/api/applications/{app3}/open-chat")
    emp.call("PATCH", f"/api/applications/{app3}/status", {"status": "hired"})
    st, body = fund(t3_id)
    record("MQ-4 hire talenta ke-3 lalu fund sukses", st == 201, f"status={st} {detail_of(body) if st != 201 else ''}")
    record("MQ-4 quota_filled = quota_total", db.scalar(f"SELECT quota_filled FROM opportunities WHERE id='{opp_id}'") == "3", "")

    # ---------- MQ-5: quota full ----------
    # T4 already applied while the opportunity was open; hire it and prove the
    # funding cap rejects a 4th contract even though the application is hired.
    emp.call("POST", f"/api/applications/{app4}/open-chat")
    emp.call("PATCH", f"/api/applications/{app4}/status", {"status": "hired"})
    st, body = fund(t4_id)
    record("MQ-5 fund talenta ke-4 (kuota penuh) ditolak", st == 409, f"status={st} detail={detail_of(body)}")

    # ---------- direct hire: offer -> accept -> (pay) ----------
    st, offer = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "talentId": t1_id,
            "title": "QA Direct Hire",
            "scopeSummary": "Lingkup direct hire QA runtime.",
            "grossAmountMinor": 50_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-dh-{time.time_ns()}"},
    )
    offer_ctr = (offer.get("contract") or {}).get("id") if isinstance(offer, dict) else None
    record("DH-1 offer direct hire -> awaiting_acceptance", st in (200, 201) and (offer.get("contract") or {}).get("escrowStatus") == "awaiting_acceptance", f"status={st} ctr={offer_ctr}")

    if offer_ctr:
        conv = db.scalar(f"SELECT id FROM conversations WHERE contract_id='{offer_ctr}' LIMIT 1")
        st, _ = t1.call("POST", f"/api/contracts/{offer_ctr}/accept")
        acc_status = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{offer_ctr}'")
        record("DH-3 accept -> pending_funding", st == 200 and acc_status == "pending_funding", f"status={st} db={acc_status}")
        job = db.scalar(f"SELECT count(*) FROM scheduled_jobs WHERE target_id='{offer_ctr}' AND job_type='expire_contract_payment' AND status='pending'")
        record("DH-3 job expire_contract_payment dijadwalkan", job != "0", f"jobs={job}")
        job_days = db.scalar(f"SELECT EXTRACT(EPOCH FROM (run_at - NOW()))/86400 FROM scheduled_jobs WHERE target_id='{offer_ctr}' AND job_type='expire_contract_payment' AND status='pending' ORDER BY run_at DESC LIMIT 1")
        record("DH-3 deadline pembayaran ~7 hari", job_days is not None and 6.8 < float(job_days) < 7.2, f"days={job_days}")

        st, pay = emp.call("POST", f"/api/contracts/{offer_ctr}/pay")
        pay_status = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{offer_ctr}'")
        record("DH-4/5 pay sukses (sandbox auto-capture)", st == 200 and pay_status == "funded", f"status={st} db={pay_status}")
        intents = db.scalar(f"SELECT count(*) FROM payment_intents WHERE reference_id='{offer_ctr}'")
        record("DH-5 hanya satu payment intent", intents == "1", f"intents={intents}")
        st, _ = emp.call("POST", f"/api/contracts/{offer_ctr}/pay")
        record("DC-2 pay ulang setelah funded ditolak", st == 409, f"status={st}")
        st, _ = t1.call("POST", f"/api/contracts/{offer_ctr}/decline")
        record("DH-8 decline kontrak funded ditolak", st == 409, f"status={st}")
        if conv:
            st, _ = emp.call("POST", f"/api/conversations/{conv}/contact-consent", {"channel": "whatsapp"})
            record("CG-2 tukar kontak saat funded diizinkan", st == 200, f"status={st}")

    # ---------- decline path ----------
    st, offer2 = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "talentId": t2_id,
            "title": "QA Direct Hire Decline",
            "scopeSummary": "Lingkup direct hire untuk uji tolak.",
            "grossAmountMinor": 40_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-dh2-{time.time_ns()}"},
    )
    ctr2 = (offer2.get("contract") or {}).get("id") if isinstance(offer2, dict) else None
    if ctr2:
        st, _ = t2.call("POST", f"/api/contracts/{ctr2}/decline")
        dec_status = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr2}'")
        record("DH-6 decline -> cancelled", st == 200 and dec_status == "cancelled", f"status={st} db={dec_status}")
        jobs = db.scalar(f"SELECT count(*) FROM scheduled_jobs WHERE target_id='{ctr2}' AND status='pending'")
        record("DH-6 job pending dibatalkan", jobs == "0", f"pending_jobs={jobs}")
        st, _ = emp.call("POST", f"/api/contracts/{ctr2}/pay")
        record("DH-8 pay setelah cancelled ditolak", st == 409, f"status={st}")
        st, _ = emp.call(
            "POST",
            "/api/contracts/fund",
            {
                "talentId": t2_id,
                "title": "QA Direct Hire Re-offer",
                "scopeSummary": "Lingkup offer baru setelah ditolak.",
                "grossAmountMinor": 40_000,
                "currency": "IDR",
                "clickwrapAccepted": True,
            },
            headers={"Idempotency-Key": f"qa-dh3-{time.time_ns()}"},
        )
        record("DH-7 offer baru setelah cancelled diizinkan", st in (200, 201), f"status={st}")

    # ---------- EX-1: offer expiry ----------
    st, offer4 = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "talentId": t1_id,
            "title": "QA Offer Expiry",
            "scopeSummary": "Lingkup offer untuk uji expiry.",
            "grossAmountMinor": 30_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-ex-{time.time_ns()}"},
    )
    ctr4 = (offer4.get("contract") or {}).get("id") if isinstance(offer4, dict) else None
    if ctr4:
        db.exec(f"UPDATE scheduled_jobs SET run_at = NOW() - interval '1 minute' WHERE target_id='{ctr4}' AND job_type='expire_contract_offer' AND status='pending'")
        time.sleep(12)  # scheduler interval is 5s in this run
        ex_status = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr4}'")
        job_status = db.scalar(f"SELECT status FROM scheduled_jobs WHERE target_id='{ctr4}' AND job_type='expire_contract_offer' ORDER BY created_at DESC LIMIT 1")
        audit = db.scalar(f"SELECT count(*) FROM audit_logs WHERE entity_id='{ctr4}' AND action='EXPIRE_CONTRACT_OFFER'")
        record("EX-1 offer expired -> cancelled", ex_status == "cancelled", f"db={ex_status}")
        record("EX-1 job completed", job_status == "completed", f"job={job_status}")
        record("EX-1 audit EXPIRE_CONTRACT_OFFER", audit != "0", f"audit={audit}")

    # ---------- CL: chat->contract link gate ----------
    # The gate must check contract *status*, not just contract_id presence.
    # T6 has no unlock and no application, so the unlock fallback is always
    # false and only the contract status can allow consent. The conversation is
    # linked to a real contract row to isolate that branch.
    # Consent also 422s (PHONE_NOT_REGISTERED) before the gate if the caller has
    # no phone on file, so copy a seeded phone onto the QA employer first.
    phone_ct = db.scalar("SELECT phone_private_enc::text FROM user_pii_vault WHERE user_id='demo_umkm_1'")
    if phone_ct and phone_ct != "":
        db.exec(
            f"INSERT INTO user_pii_vault (user_id, phone_private_enc) VALUES ('{emp_id}', '{phone_ct}') "
            "ON CONFLICT (user_id) DO UPDATE SET phone_private_enc = EXCLUDED.phone_private_enc;"
        )
    st, offer6 = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "talentId": t1_id,
            "title": "QA Chat Link Gate",
            "scopeSummary": "Lingkup untuk uji gerbang tautan chat.",
            "grossAmountMinor": 15_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-cl-{time.time_ns()}"},
    )
    ctr6 = (offer6.get("contract") or {}).get("id") if isinstance(offer6, dict) else None
    t6, t6_id = new_talent("t6")
    if ctr6:
        conv6 = f"conv_cl_{suffix}"
        db.exec(
            f"INSERT INTO conversations (id, employer_id, talent_id, contract_id) "
            f"VALUES ('{conv6}', '{emp_id}', '{t6_id}', '{ctr6}') ON CONFLICT (id) DO UPDATE SET contract_id = EXCLUDED.contract_id;"
        )
        st = db.scalar(f"SELECT escrow_status FROM escrow_contracts WHERE id='{ctr6}'")
        record("CL-0 kontrak tertaut belum aktif", st == "awaiting_acceptance", f"db={st}")
        st, _ = emp.call("POST", f"/api/conversations/{conv6}/contact-consent", {"channel": "whatsapp"})
        record("CL-1 tautan ke kontrak awaiting_acceptance ditolak", st == 403, f"status={st}")
        db.exec(f"UPDATE escrow_contracts SET escrow_status='pending_funding' WHERE id='{ctr6}';")
        st, _ = emp.call("POST", f"/api/conversations/{conv6}/contact-consent", {"channel": "whatsapp"})
        record("CL-2 tautan ke kontrak pending_funding ditolak", st == 403, f"status={st}")
        db.exec(f"UPDATE escrow_contracts SET escrow_status='funded' WHERE id='{ctr6}';")
        st, _ = emp.call("POST", f"/api/conversations/{conv6}/contact-consent", {"channel": "whatsapp"})
        record("CL-3 tautan ke kontrak funded diizinkan", st == 200, f"status={st}")

    # ---------- CG: contact gate ----------
    # Phone for the QA employer is already set up in the CL block above.
    st, offer5 = emp.call(
        "POST",
        "/api/contracts/fund",
        {
            "talentId": t2_id,
            "title": "QA Contact Gate",
            "scopeSummary": "Lingkup untuk uji gerbang kontak.",
            "grossAmountMinor": 20_000,
            "currency": "IDR",
            "clickwrapAccepted": True,
        },
        headers={"Idempotency-Key": f"qa-cg-{time.time_ns()}"},
    )
    ctr5 = (offer5.get("contract") or {}).get("id") if isinstance(offer5, dict) else None
    if ctr5:
        conv = db.scalar(f"SELECT id FROM conversations WHERE contract_id='{ctr5}' LIMIT 1") or db.scalar(
            f"SELECT id FROM conversations WHERE employer_id='{emp_id}' AND talent_id='{t2_id}' LIMIT 1"
        )
        if conv:
            t2.call("POST", f"/api/contracts/{ctr5}/accept")
            st, _ = emp.call("POST", f"/api/conversations/{conv}/contact-consent", {"channel": "whatsapp"})
            record("CG-2 tukar kontak saat pending_funding diizinkan", st == 200, f"status={st}")
            emp.call("POST", f"/api/contracts/{ctr5}/pay")
            st, _ = emp.call("POST", f"/api/conversations/{conv}/contact-consent", {"channel": "whatsapp"})
            record("CG-2b tukar kontak saat funded diizinkan", st == 200, f"status={st}")

    # Negative gate: a conversation with no contract, no unlock and no
    # hired/shortlisted application must be rejected (T6, created above).
    conv_clean = f"conv_qa_{suffix}"
    db.exec(
        f"INSERT INTO conversations (id, employer_id, talent_id) VALUES ('{conv_clean}', '{emp_id}', '{t6_id}') "
        "ON CONFLICT (id) DO NOTHING;"
    )
    st, _ = emp.call("POST", f"/api/conversations/{conv_clean}/contact-consent", {"channel": "whatsapp"})
    record("CG-1 tukar kontak tanpa kontrak/relasi ditolak", st == 403, f"status={st}")

    # ---------- DG: direct hire relation gate ----------
    st, body = fund(t5_id, opp=None, amount=10_000)
    record("DG-1 direct hire tanpa relasi ditolak", st == 403, f"status={st} detail={detail_of(body)}")

    failed = [r for r in results if r[1] == FAIL]
    print(f"\n==== {len(results) - len(failed)} PASS / {len(failed)} FAIL ====")
    for check, status, detail in failed:
        print(f"  FAIL: {check} - {detail}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
