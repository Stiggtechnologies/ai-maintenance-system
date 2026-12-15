"""Round-trip a synthetic CSV between two accounts on the disposable CI stack."""
import hashlib
import html
from http.client import HTTPConnection
import json
import os
import re
import secrets
import time
import subprocess
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen
from uuid import UUID, uuid4


API = "http://127.0.0.1:54321"
status = json.loads(subprocess.check_output(["supabase", "status", "-o", "json"]))
anon_key = status["ANON_KEY"]


def request(path, token, *, payload=None, csv=None):
    headers = {"apikey": anon_key, "Authorization": f"Bearer {token}"}
    body = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(payload).encode()
    if csv is not None:
        headers["Content-Type"] = "text/csv"
        body = csv
    with urlopen(Request(API + path, data=body, headers=headers), timeout=20) as response:
        return response.read()


def confirm_in_local_mailbox(email, destination):
    mailbox = "http://127.0.0.1:54324/api/v1"
    for _ in range(30):
        with urlopen(mailbox + "/messages", timeout=5) as response:
            messages = json.load(response)["messages"]
        match = next((m for m in messages if any(to["Address"] == email for to in m["To"])), None)
        if match:
            break
        time.sleep(1)
    else:
        raise RuntimeError("Disposable inbox did not receive the confirmation email")
    with urlopen(mailbox + "/message/" + match["ID"], timeout=5) as response:
        body = json.load(response)["HTML"]
    for href in re.findall(r'href="([^"]+)"', body, re.I):
        link = urlsplit(html.unescape(href))
        if link.path == "/auth/v1/verify":
            break
    else:
        raise RuntimeError("Missing email verification link")
    assert link.scheme == "http" and link.hostname in {"127.0.0.1", "localhost"} and link.port == 54321
    # Inspect the redirect without sending the fragment or credentials anywhere.
    conn = HTTPConnection("127.0.0.1", 54321, timeout=10)
    try:
        conn.request("GET", link.path + "?" + link.query)
        verification = conn.getresponse()
        assert verification.status in (302, 303)
        landing = urlsplit(verification.getheader("Location", ""))
        assert landing._replace(fragment="").geturl() == destination
        assert parse_qs(landing.fragment).get("access_token")
    finally:
        conn.close()


def signup(metadata, reviewer_id=None):
    email = f"ria-{reviewer_id or uuid4()}@example.invalid"
    password = os.environ["RIA_TEST_PASSWORD"] if reviewer_id else secrets.token_urlsafe(24)
    credentials = {"email": email, "password": password}
    destination = "http://localhost:5173/signin"
    response = json.loads(request("/auth/v1/signup?" + urlencode({"redirect_to": destination}), anon_key,
                                  payload={**credentials, "data": metadata}))
    assert "access_token" not in response, "Disposable signup issued a session before email confirmation"
    confirm_in_local_mailbox(email, destination)
    result = json.loads(request("/auth/v1/token?grant_type=password", anon_key, payload=credentials))
    assert result["user"]["email"] == email and result["user"]["email_confirmed_at"]
    return UUID(result["user"]["id"]), result["access_token"], email


def fixture_sql(statement):
    return subprocess.check_output(
        ["psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
         "-p", "54322", "-U", "postgres", "-d", "postgres"],
        input=statement, text=True, env={**os.environ, "PGPASSWORD": "postgres"},
    ).strip()


uploader, upload_token, _ = signup({
    "self_signup": "true", "requested_role": "reliability", "company": "Synthetic file review",
})
reviewer_id = UUID(os.environ["RIA_TEST_REVIEWER"]) if "RIA_TEST_REVIEWER" in os.environ else None
reviewer, review_token, reviewer_email = signup({}, reviewer_id)
org = UUID(fixture_sql(f"select organization_id from public.user_profiles where id = '{uploader}'"))
assessment = uuid4()
# Only membership and assessment are fixtures. Both file operations and the
# evidence record use the authenticated customer APIs.
fixture_sql(f"""
insert into public.user_profiles (id, organization_id, email, full_name, role)
values ('{reviewer}', '{org}', '{reviewer_email}', 'Synthetic reviewer', 'reliability_engineer');
insert into public.ria_assessments (id, organization_id, scope_label)
values ('{assessment}', '{org}', 'Synthetic export review');
""")
filename = "inspection.csv"
key = f"{org}/{assessment}/{uuid4()}-{filename}"
content = 'work_order_id,asset_id,short_text\r\nWO-001,P-101,"Vibration, côté moteur"\r\nWO-0010,P-102,Other pump\r\n'.encode()
request("/storage/v1/object/ria-source-files/" + key, upload_token, csv=content)
request("/rest/v1/ria_data_sources", upload_token, payload={
    "organization_id": str(org), "assessment_id": str(assessment), "category": "work_orders",
    "file_name": filename, "object_path": key, "mime_type": "text/csv",
    "size_bytes": len(content), "uploaded_by": str(uploader),
    "content_sha256": hashlib.sha256(content).hexdigest(),
})
records = json.loads(request(
    f"/rest/v1/ria_data_sources?assessment_id=eq.{assessment}&select=id,file_name,object_path,size_bytes",
    review_token,
))
assert len(records) == 1
source_id = UUID(records[0].pop("id"))
assert records == [{"file_name": filename, "object_path": key, "size_bytes": len(content)}]
received = request("/storage/v1/object/authenticated/ria-source-files/" + records[0]["object_path"], review_token)
assert received == content, "Reviewer's downloaded bytes differ from the original CSV"
print("PASS: a second signed-in reviewer retrieved the recorded assessment CSV byte for byte.")

finding = request("/rest/v1/rpc/create_ria_finding_draft", upload_token, payload={
    "p_assessment_id": str(assessment),
    "p_title": "Review the pump vibration report",
    "p_statement": "A vibration observation was recorded for P-101.",
    "p_severity": "moderate", "p_confidence": "medium", "p_evidence_grade": "partially_supported",
    "p_decision_boundary": "Confirm the observation before changing the maintenance plan.",
    "p_evidence": [{"data_source_id": str(source_id), "record_reference": "WO-001",
                    "note": "Review the original observation.", "confidence": "medium",
                    "provenance": "Synthetic inspection export"}],
})
UUID(json.loads(finding))
