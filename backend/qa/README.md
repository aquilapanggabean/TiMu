# Runtime QA scripts

End-to-end checks for the escrow consent, billing, refund and dispute flows.
They drive a running backend over HTTP (real registration with proof-of-work)
and inspect or adjust state directly in PostgreSQL.

| Script | Coverage |
|---|---|
| `qa_runtime.py` | F1 `hired` gate, multi-quota billing, direct-hire offer/accept/pay/decline, expiry, chat-to-contract link and contact gates (49 checks) |
| `qa_dispute_refund.py` | Cancel with refund, dispute filing, mediator resolution: refund, release, split (38 checks) |
| `qa_no_deal_close.py` | "Tidak Sepakat" soft close: sending and contact exchange blocked, history readable, reopen on new ACC or new unlock (27 checks) |

## Safety

The scripts clear `auth_rate_limits` rows and promote a QA user to `mediator`.
`Db` refuses to start unless `current_database()` ends in `_ci`, `_qa` or `_test`.
Never point them at a shared or production database.

## Requirements

- Python 3.10+, standard library only.
- A backend started with `APP_ENV=development`, `SEED_DEMO_DATA=true`,
  `SCHEDULER_INTERVAL_SECS=5` and no `MIDTRANS_SERVER_KEY`. Without a key the
  Sandbox Payment Simulator captures checkouts immediately.
- A command that runs `psql` against that database and takes the SQL as its
  last argument (`-tA -v ON_ERROR_STOP=1 -c "<sql>"`).

## Run

```bash
python qa_runtime.py \
  --base-url http://127.0.0.1:8080 \
  --jwt-secret "<same JWT_SECRET the backend uses>" \
  --psql "<command prefix that runs psql, SQL appended last>"

python qa_dispute_refund.py --base-url ... --jwt-secret ... --psql ...
```

Exit code is `0` when every check passes and `1` otherwise.
