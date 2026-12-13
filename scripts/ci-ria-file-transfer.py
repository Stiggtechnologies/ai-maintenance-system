"""Round-trip a synthetic CSV between two accounts on the disposable CI stack."""
import json
import os
import secrets
import subprocess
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


def signup(metadata):
    email = f"ria-{uuid4()}@example.invalid"
    result = json.loads(request("/auth/v1/signup", anon_key, payload={
        "email": email, "password": secrets.token_urlsafe(24), "data": metadata,
    }))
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
reviewer, review_token, reviewer_email = signup({})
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
content = 'work_order,asset,note\r\nWO-001,P-101,"Vibration, côté moteur"\r\n'.encode()
request("/storage/v1/object/ria-source-files/" + key, upload_token, csv=content)
request("/rest/v1/ria_data_sources", upload_token, payload={
    "organization_id": str(org), "assessment_id": str(assessment), "category": "work_orders",
    "file_name": filename, "object_path": key, "mime_type": "text/csv",
    "size_bytes": len(content), "uploaded_by": str(uploader),
})
records = json.loads(request(
    f"/rest/v1/ria_data_sources?assessment_id=eq.{assessment}&select=file_name,object_path,size_bytes",
    review_token,
))
assert records == [{"file_name": filename, "object_path": key, "size_bytes": len(content)}]
received = request("/storage/v1/object/authenticated/ria-source-files/" + records[0]["object_path"], review_token)
assert received == content, "Reviewer's downloaded bytes differ from the original CSV"
print("PASS: a second signed-in reviewer retrieved the recorded assessment CSV byte for byte.")
