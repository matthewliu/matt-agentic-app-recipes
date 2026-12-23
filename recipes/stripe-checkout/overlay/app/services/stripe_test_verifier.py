"""Offline official SDK signature verification. This module has no Stripe API client."""


class StripeTestVerifier:
    def __init__(self, synthetic_secret: bytes):
        if len(synthetic_secret) < 32:
            raise ValueError("Synthetic signing material required")
        self.secret = synthetic_secret.decode("ascii")

    def verify(self, body: bytes, signature: str):
        from stripe import Webhook

        # The maintained SDK verifies the original bytes and delivery signature locally.
        return Webhook.construct_event(body, signature, self.secret, tolerance=300)
