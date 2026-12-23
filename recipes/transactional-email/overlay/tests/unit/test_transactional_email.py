import json

import httpx
import pytest
from app.services.transactional_email import (
    EmailConfigurationError,
    EmailDeliveryError,
    EmailMessage,
    RecordingSender,
    ResendSender,
    send_account_notice,
)

RECIPIENT = "reader@example.test"
SENDER = "App <notices@example.test>"
API_KEY = "test-email-api-key"
DELIVERY_ID = "account-notice/event-27"


@pytest.mark.asyncio
async def test_account_notice_reaches_test_sender():
    sender = RecordingSender()

    delivery = await send_account_notice(
        sender,
        delivery_id=DELIVERY_ID,
        recipient=RECIPIENT,
        notice_text="Your account settings changed.",
    )

    assert delivery == "recorded-1"
    assert sender.sent == [
        (
            DELIVERY_ID,
            EmailMessage(
                recipient=RECIPIENT,
                subject="Account notice",
                text="Hello,\n\nYour account settings changed.\n",
            ),
        )
    ]


@pytest.mark.asyncio
async def test_send_posts_plain_text_and_preserves_delivery_id_on_retry(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", API_KEY)
    requests = []

    def send(request):
        requests.append(request)
        return httpx.Response(200, json={"id": "delivery-27"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(send)) as client:
        sender = ResendSender.from_env(client, from_address=SENDER)
        message = EmailMessage(f" {RECIPIENT} ", "Account notice", "Settings changed")
        assert await sender.send(message, delivery_id=DELIVERY_ID) == "delivery-27"
        assert await sender.send(message, delivery_id=DELIVERY_ID) == "delivery-27"

    assert len(requests) == 2
    for request in requests:
        assert request.method == "POST"
        assert str(request.url) == "https://api.resend.com/emails"
        assert request.headers["Authorization"] == f"Bearer {API_KEY}"
        assert request.headers["Idempotency-Key"] == DELIVERY_ID
        assert json.loads(request.content) == {
            "from": SENDER,
            "to": [RECIPIENT],
            "subject": "Account notice",
            "text": "Settings changed",
        }


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("api_key", "from_address", "message"),
    [
        ("", SENDER, "RESEND_API_KEY"),
        (API_KEY, " ", "sender address"),
    ],
)
async def test_missing_settings_fail_locally(monkeypatch, api_key, from_address, message):
    # The API key is a secret in the environment. The sender address is app configuration.
    monkeypatch.setenv("RESEND_API_KEY", api_key)

    async with httpx.AsyncClient(transport=httpx.MockTransport(unexpected_send)) as client:
        with pytest.raises(EmailConfigurationError, match=message):
            ResendSender.from_env(client, from_address=from_address)


def test_sender_address_is_not_read_from_the_environment(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", API_KEY)
    monkeypatch.setenv("TRANSACTIONAL_EMAIL_FROM", SENDER)
    with pytest.raises(TypeError):
        ResendSender.from_env(object())  # type: ignore[call-arg, arg-type]


@pytest.mark.asyncio
@pytest.mark.parametrize("delivery_id", ["", " trailing ", "two\nlines", "a" * 257])
async def test_invalid_delivery_id_fails_before_send(delivery_id):
    async with httpx.AsyncClient(transport=httpx.MockTransport(unexpected_send)) as client:
        sender = ResendSender(client, api_key=API_KEY, from_address=SENDER)
        with pytest.raises(ValueError, match="delivery ID"):
            await sender.send(EmailMessage(RECIPIENT, "Subject", "Text"), delivery_id=delivery_id)


def unexpected_send(_request):
    pytest.fail("An invalid configuration or delivery ID must not reach Resend")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("response", "expected"),
    [
        (httpx.Response(429, json={"error": "private-provider-message"}), "declined"),
        (httpx.Response(200, text="private-provider-message"), "invalid"),
        (httpx.Response(200, json={"id": " "}), "invalid"),
        (httpx.Response(200, json=["private-provider-message"]), "invalid"),
    ],
)
async def test_bad_provider_results_are_redacted(response, expected):
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: response)) as client:
        sender = ResendSender(client, api_key=API_KEY, from_address=SENDER)
        with pytest.raises(EmailDeliveryError, match=expected) as result:
            await sender.send(EmailMessage(RECIPIENT, "Subject", "Text"), delivery_id=DELIVERY_ID)

    assert "private-provider-message" not in str(result.value)
    assert RECIPIENT not in str(result.value)
    assert API_KEY not in str(result.value)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("failure", "expected"),
    [
        (httpx.ReadTimeout, "timed out"),
        (httpx.ConnectError, "could not be reached"),
    ],
)
async def test_transport_failures_are_redacted(failure, expected):
    def send(request):
        raise failure(f"private: {RECIPIENT} {API_KEY}", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(send)) as client:
        sender = ResendSender(client, api_key=API_KEY, from_address=SENDER)
        with pytest.raises(EmailDeliveryError, match=expected) as result:
            await sender.send(EmailMessage(RECIPIENT, "Subject", "Text"), delivery_id=DELIVERY_ID)

    assert RECIPIENT not in str(result.value)
    assert API_KEY not in str(result.value)


@pytest.mark.asyncio
async def test_send_does_not_follow_provider_redirect_even_if_client_defaults_to_following():
    urls = []

    def send(request):
        urls.append(str(request.url))
        return httpx.Response(307, headers={"Location": "https://other.example.test/email"})

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(send),
        follow_redirects=True,
    ) as client:
        sender = ResendSender(client, api_key=API_KEY, from_address=SENDER)
        with pytest.raises(EmailDeliveryError, match="declined"):
            await sender.send(EmailMessage(RECIPIENT, "Subject", "Text"), delivery_id=DELIVERY_ID)

    assert urls == ["https://api.resend.com/emails"]


@pytest.mark.asyncio
async def test_extra_headers_reach_resend_and_plain_messages_send_none():
    requests = []

    def send(request):
        requests.append(json.loads(request.content))
        return httpx.Response(200, json={"id": "delivery-28"})

    headers = (
        ("List-Unsubscribe", "<https://app.example.test/api/lifecycle/unsubscribe?t=x>"),
        ("List-Unsubscribe-Post", "List-Unsubscribe=One-Click"),
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(send)) as client:
        sender = ResendSender(client, api_key=API_KEY, from_address=SENDER)
        await sender.send(EmailMessage(RECIPIENT, "Hi", "Body", headers), delivery_id="a")
        await sender.send(EmailMessage(RECIPIENT, "Hi", "Body"), delivery_id="b")

    assert requests[0]["headers"] == dict(headers)
    assert "headers" not in requests[1]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "headers",
    [
        (("List-Unsubscribe", "<https://x>\r\nBcc: other@example.test"),),
        (("List-Unsubscribe", "<https://x>\nBcc: other@example.test"),),
        (("Bad Header", "value"),),
        (("X-One", "a"), ("x-one", "b")),
        (("X-Long", "a" * 2001),),
        (("X-Accent", "café"),),
        (("Bcc", "other@example.test"),),
        (("reply-to", "other@example.test"),),
        (("Content-Type", "text/html"),),
        (("Return-Path", "<other@example.test>"),),
        (("Resent-To", "other@example.test"),),
        (("resent-bcc", "other@example.test"),),
        (("X-Empty", ""),),
        (("X-Blank", "   "),),
    ],
)
async def test_unsafe_headers_fail_before_send(headers):
    async with httpx.AsyncClient(transport=httpx.MockTransport(unexpected_send)) as client:
        sender = ResendSender(client, api_key=API_KEY, from_address=SENDER)
        with pytest.raises(ValueError, match="header"):
            await sender.send(EmailMessage(RECIPIENT, "Hi", "Body", headers), delivery_id="a")
    with pytest.raises(ValueError, match="header"):
        await RecordingSender().send(
            EmailMessage(RECIPIENT, "Hi", "Body", headers), delivery_id="a"
        )
