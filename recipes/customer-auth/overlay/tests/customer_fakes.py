"""Test doubles for customer sign-in: Apple's REST API and a complete runtime."""

import json
import time
from urllib.parse import parse_qs

import httpx2
import jwt
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
)

from app.customer_methods.apple import AppleProvider
from app.customer_methods.google import GoogleExternal
from app.customer_methods.sms import FakeSmsVerifier, SmsProvider
from app.services.customer_identity import APPLE_ISSUER, CustomerRuntime, RecordingEmailSender
from tests import google_fake

SERVICES_ID = "test.example.web"
BUNDLE_ID = "test.example.app"


class AppleFake:
    """Answers the three Apple endpoints that the recipe calls, and records the calls."""

    def __init__(self):
        # Apple signs identity tokens with RSA keys, and the app signs with its EC key.
        self.signing_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.client_key = ec.generate_private_key(ec.SECP256R1())
        self.claims = {
            "sub": "apple-person",
            "email": "person@example.com",
            "email_verified": "true",
            "is_private_email": "false",
        }
        self.nonce = ""
        self.revoked: list[dict] = []
        self.revoke_status = 200
        self.exchanged: list[dict] = []
        self.gives_refresh_token = True

    def token(self, client_id: str, *, key=None, **overrides) -> str:
        now = int(time.time())
        claims = {
            "iss": APPLE_ISSUER,
            "aud": client_id,
            "iat": now,
            "exp": now + 600,
            "nonce": self.nonce,
            **self.claims,
            **overrides,
        }
        return jwt.encode(
            claims, key or self.signing_key, algorithm="RS256", headers={"kid": "apple-key"}
        )

    def handler(self, request: httpx2.Request) -> httpx2.Response:
        assert request.url.host == "appleid.apple.com"
        if request.url.path == "/auth/keys":
            key = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(self.signing_key.public_key()))
            return httpx2.Response(
                200, json={"keys": [{**key, "kid": "apple-key", "alg": "RS256", "use": "sig"}]}
            )
        form = {k: v[0] for k, v in parse_qs(request.content.decode()).items()}
        secret = jwt.decode(
            form["client_secret"], self.client_key.public_key(), algorithms=["ES256"],
            audience=APPLE_ISSUER,
        )
        assert (secret["iss"], secret["sub"]) == ("TEAM", form["client_id"])
        assert jwt.get_unverified_header(form["client_secret"])["kid"] == "KEYID"
        if request.url.path == "/auth/token":
            self.exchanged.append(form)
            if form["code"] == "spent":
                return httpx2.Response(400, json={"error": "invalid_grant"})
            return httpx2.Response(
                200,
                json={
                    **(
                        {"refresh_token": "refresh-" + form["client_id"]}
                        if self.gives_refresh_token
                        else {}
                    ),
                    "id_token": self.token(form["client_id"]),
                },
            )
        assert request.url.path == "/auth/revoke"
        if self.revoke_status == 200:
            self.revoked.append(form)
        return httpx2.Response(self.revoke_status)

    def provider(self) -> AppleProvider:
        pem = self.client_key.private_bytes(
            Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()
        ).decode()
        return AppleProvider(
            team_id="TEAM", key_id="KEYID", private_key=pem, services_id=SERVICES_ID,
            bundle_id=BUNDLE_ID, transport=httpx2.MockTransport(self.handler),
        )


def full_runtime(google_server, apple_server: AppleFake, **overrides) -> CustomerRuntime:
    """A synthetic runtime with all four methods. Nothing leaves the process."""
    return CustomerRuntime(
        **{
            "origin": google_fake.BASE_URL,
            "pepper": b"synthetic-customer-pepper-only!!!",
            "sender": RecordingEmailSender(),
            "google": GoogleExternal(
                google_fake.CLIENT_ID,
                google_fake.CLIENT_SECRET,
                httpx2.MockTransport(google_server.handler),
            ),
            "apple": apple_server.provider(),
            "sms": SmsProvider(FakeSmsVerifier(), failure_seconds=0),
            "methods": frozenset({"email", "google", "apple", "sms"}),
            **overrides,
        }
    )
