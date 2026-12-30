"""Exercise browser and native sessions on a TLS deployment using disposable demo wallets."""
import base64
import http.client
import json
import os
import ssl
import sys
from urllib.parse import quote

host = sys.argv[1]
context = ssl.create_default_context(cafile=sys.argv[2] if len(sys.argv) > 2 else None)


def request(method, path, headers, expected=200):
    connection = http.client.HTTPSConnection(host, timeout=20, context=context)
    body = "{}" if method == "POST" else None
    connection.request(method, path, body, headers)
    response = connection.getresponse()
    assert response.status == expected, (method, path.split("?")[0], response.status)
    data = response.read() if expected != 101 else None
    connection.close()
    return response.headers, json.loads(data) if data else None


for prefix in ("", "/mobile"):
    base = prefix + "/api/v1"
    auth = {"Content-Type": "application/json", "X-Veyra-Client": "1"}
    headers, session = request("POST", base + "/auth/demo", auth)
    if prefix:
        auth["Authorization"] = "Bearer " + session["token"]
        assert not headers.get("Set-Cookie")
    else:
        cookie = headers["Set-Cookie"]
        assert "httponly" in cookie.lower() and "secure" in cookie.lower()
        assert "token" not in session
        auth["Cookie"] = cookie.split(";", 1)[0]
    _, wallet = request("GET", base + "/wallet", auth)
    assert wallet["accounts"][0]["balance"] == "80419.50"
    _, ticket = request("POST", base + "/live-ticket", auth)
    request("GET", prefix + "/wallet-live?ticket=" + quote(ticket["ticket"]), {
        "Connection": "Upgrade", "Upgrade": "websocket", "Origin": "https://" + host,
        "Sec-WebSocket-Key": base64.b64encode(os.urandom(16)).decode(),
        "Sec-WebSocket-Version": "13",
    }, 101)
    request("POST", base + "/auth/logout", auth, 204)
    request("GET", base + "/wallet", auth, 401)
    print("Native API" if prefix else "Web", "login, balance, WebSocket and logout passed")
