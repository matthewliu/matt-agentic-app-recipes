"""Bounded, stateless text generation. No database, tools, or request logging."""

import asyncio
import json
import time
from collections.abc import AsyncIterator
from contextlib import aclosing
from dataclasses import dataclass
from decimal import Decimal
from typing import ClassVar, Literal, Protocol

import httpx
from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator
from pydantic_settings import SettingsConfigDict

from app.config import FileConfigSettings


class Message(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    messages: list[Message] = Field(min_length=1, max_length=24)

    @model_validator(mode="after")
    def valid_conversation(self):
        if sum(len(m.content) for m in self.messages) > 16000:
            raise ValueError("conversation too long")
        for i, message in enumerate(self.messages):
            if message.role != ("user" if i % 2 == 0 else "assistant"):
                raise ValueError("messages must alternate, starting with user")
        if self.messages[-1].role != "user":
            raise ValueError("last message must be user")
        return self


class AISettings(FileConfigSettings):
    config_section: ClassVar[str] = "ai"
    env_fields: ClassVar[frozenset[str]] = frozenset({"api_key"})
    model_config = SettingsConfigDict(env_prefix="AI_", frozen=True)
    provider: Literal["fake", "openrouter", "lithosai"] = "fake"
    live_enabled: bool = False
    retention_policy_approved: bool = False
    model: str = Field(default="", max_length=200)
    api_key: SecretStr = SecretStr("")
    max_output_tokens: int = Field(default=512, ge=1, le=4096)
    max_output_chars: int = Field(default=8000, ge=1, le=8000)
    timeout_seconds: float = Field(default=45, ge=1, le=120)
    requests_per_window: int = Field(default=10, ge=1, le=1000)
    output_tokens_per_window: int = Field(default=5120, ge=1, le=1000000)
    window_seconds: int = Field(default=3600, ge=60, le=86400)
    max_users: int = Field(default=1000, ge=1, le=10000)
    max_concurrent: int = Field(default=8, ge=1, le=32)
    # Full reservations remain charged for cancelled and failed attempts.
    app_budget_usd: Decimal = Field(default=Decimal("0"), ge=0, allow_inf_nan=False)
    user_budget_usd: Decimal = Field(default=Decimal("0"), ge=0, allow_inf_nan=False)
    request_reservation_usd: Decimal = Field(default=Decimal("0"), ge=0, allow_inf_nan=False)

    @model_validator(mode="after")
    def live_configuration(self):
        if self.provider != "fake":
            if not (self.live_enabled and self.model.strip() and self.api_key.get_secret_value()):
                raise ValueError("live provider requires explicit enablement, model and key")
            if not self.retention_policy_approved:
                raise ValueError("live provider requires approved retention policy")
            if not (0 < self.request_reservation_usd <= self.app_budget_usd):
                raise ValueError("live provider requires an app dollar budget")
            if not (0 < self.request_reservation_usd <= self.user_budget_usd):
                raise ValueError(
                    "live provider requires a per-request dollar reservation and budget"
                )
        return self


class ProviderError(Exception):
    """A fixed error code; never includes provider response bodies."""


class Provider(Protocol):
    def stream(self, messages: list[Message]) -> AsyncIterator[str]: ...


class FakeProvider:
    async def stream(self, messages: list[Message]) -> AsyncIterator[str]:
        for part in ("Local fake reply. ", "No provider request was made."):
            await asyncio.sleep(0)
            yield part


ENDPOINTS = {
    "openrouter": "https://openrouter.ai/api/v1/chat/completions",
    "lithosai": "https://api.lithosai.cloud/v1/chat/completions",
}


class OpenRouterProvider:
    """Chat Completions subset shared by the documented LithosAI API."""

    def __init__(self, settings: AISettings, transport=None):
        self.settings = settings
        self.transport = transport

    async def stream(self, messages: list[Message]) -> AsyncIterator[str]:
        settings = self.settings
        payload = {
            "model": settings.model,
            "messages": [m.model_dump() for m in messages],
            "stream": True,
            "max_tokens": settings.max_output_tokens,
        }
        try:
            async with httpx.AsyncClient(
                timeout=settings.timeout_seconds,
                transport=self.transport,
                follow_redirects=False,
                trust_env=False,
            ) as client:
                async with client.stream(
                    "POST",
                    ENDPOINTS[settings.provider],
                    json=payload,
                    headers={"Authorization": f"Bearer {settings.api_key.get_secret_value()}"},
                ) as response:
                    if response.status_code != 200:
                        raise ProviderError("provider_unavailable")
                    if "text/event-stream" not in response.headers.get("content-type", ""):
                        raise ProviderError("invalid_provider_stream")
                    buffer = b""
                    total = 0
                    finished = False
                    async for chunk in response.aiter_bytes():
                        total += len(chunk)
                        if total > 262144:
                            raise ProviderError("provider_stream_limit")
                        buffer += chunk
                        while b"\n" in buffer:
                            line, buffer = buffer.split(b"\n", 1)
                            if len(line) > 65536:
                                raise ProviderError("provider_stream_limit")
                            line = line.strip()
                            if not line.startswith(b"data:"):
                                continue
                            data = line[5:].strip()
                            if data == b"[DONE]":
                                if not finished:
                                    raise ProviderError("incomplete_provider_stream")
                                return
                            event = json.loads(data)
                            if "error" in event:
                                raise ProviderError("provider_unavailable")
                            for choice in event["choices"]:
                                delta = choice.get("delta") or {}
                                if delta.get("tool_calls") or delta.get("function_call"):
                                    raise ProviderError("unsupported_provider_output")
                                reason = choice.get("finish_reason")
                                if reason is not None:
                                    if reason not in ("stop", "length"):
                                        raise ProviderError("provider_stopped")
                                    finished = True
                                content = delta.get("content")
                                if content is not None:
                                    if not isinstance(content, str):
                                        raise ProviderError("invalid_provider_stream")
                                    yield content
                        if len(buffer) > 65536:
                            raise ProviderError("provider_stream_limit")
                    raise ProviderError("incomplete_provider_stream")
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            raise ProviderError("provider_unavailable") from None


@dataclass
class Usage:
    start: float
    requests: int = 0
    tokens: int = 0
    dollars: Decimal = Decimal("0")
    active: bool = False


class LimitError(Exception):
    pass


class UsageLimiter:
    """One process, one event loop. Counters only; no message content."""

    def __init__(self, settings: AISettings):
        self.settings = settings
        self.users: dict[str, Usage] = {}
        self.app_usage = Usage(start=time.monotonic())

    def acquire(self, user: str) -> None:
        now = time.monotonic()
        s = self.settings
        self.users = {
            key: value
            for key, value in self.users.items()
            if value.active or now - value.start < s.window_seconds
        }
        usage = self.users.get(user)
        if usage is None:
            if len(self.users) >= s.max_users:
                raise LimitError("capacity_reached")
            usage = Usage(start=now)
            self.users[user] = usage
        if usage.active or sum(u.active for u in self.users.values()) >= s.max_concurrent:
            raise LimitError("request_in_progress")
        if usage.requests >= s.requests_per_window:
            raise LimitError("request_budget_reached")
        if usage.tokens + s.max_output_tokens > s.output_tokens_per_window:
            raise LimitError("token_budget_reached")
        if s.provider != "fake" and usage.dollars + s.request_reservation_usd > s.user_budget_usd:
            raise LimitError("dollar_reservation_budget_reached")
        if now - self.app_usage.start >= s.window_seconds:
            self.app_usage = Usage(start=now)
        if s.provider != "fake" and (
            self.app_usage.dollars + s.request_reservation_usd > s.app_budget_usd
        ):
            raise LimitError("app_dollar_reservation_budget_reached")
        self.app_usage.dollars += s.request_reservation_usd
        usage.requests += 1
        usage.tokens += s.max_output_tokens
        usage.dollars += s.request_reservation_usd
        usage.active = True

    def release(self, user: str) -> None:
        self.users[user].active = False


class AIRuntime:
    def __init__(self, settings: AISettings, provider: Provider | None = None):
        self.settings = settings
        self.provider = provider or (
            FakeProvider() if settings.provider == "fake" else OpenRouterProvider(settings)
        )
        self.limiter = UsageLimiter(settings)

    async def events(self, messages: list[Message]) -> AsyncIterator[bytes]:
        emitted = 0
        try:
            async with asyncio.timeout(self.settings.timeout_seconds):
                async with aclosing(self.provider.stream(messages)) as stream:
                    async for text in stream:
                        emitted += len(text)
                        if emitted > self.settings.max_output_chars:
                            raise ProviderError("output_limit")
                        yield encode_event("delta", text=text)
            if not emitted:
                raise ProviderError("empty_provider_reply")
            yield encode_event("done")
        except TimeoutError:
            yield encode_event("error", code="generation_timeout")
        except ProviderError as exc:
            yield encode_event("error", code=str(exc))
        except Exception:
            yield encode_event("error", code="generation_failed")


def encode_event(kind: str, **fields) -> bytes:
    return (json.dumps({"type": kind, **fields}) + "\n").encode()
