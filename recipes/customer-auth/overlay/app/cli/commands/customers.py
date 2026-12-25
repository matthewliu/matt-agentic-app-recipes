"""`customers find`, `customers show`, and `customers hold`: the operator's legal hold.

A legal hold pauses the permanent deletion of one customer account. The commands
call the app's API with an agent key. `find` and `hold` need a key with write scope.
They are never MCP tools.
"""

from __future__ import annotations

import typer
from pydantic import BaseModel, ConfigDict

from app.cli import operations
from app.cli.commands.me import JSON_OPTION, _run
from app.cli.operations import Operation

app = typer.Typer(
    name="customers",
    help="Find a customer account, and set or remove its legal hold.",
    no_args_is_help=True,
)


class CustomerAccount(BaseModel):
    account_id: str
    status: str
    legal_hold: bool
    delete_after: int | None


class CustomerAccounts(BaseModel):
    accounts: list[CustomerAccount]


class LookupInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    contact: str


class AccountInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    account_id: str


class LegalHoldInput(AccountInput):
    legal_hold: bool


# Registered here, so the host's operations file needs no edit. `agent-context`
# lists them because `app/cli/main.py` imports this module.
operations.OPERATIONS.update(
    {
        op.id: op
        for op in (
            Operation(
                id="customer_account_lookup",
                summary="Find customer accounts by email address or phone number.",
                method="POST",
                path="/api/customer-accounts/lookup",
                input_model=LookupInput,
                output_model=CustomerAccounts,
                access="write",
                mcp_tool=False,
            ),
            Operation(
                id="customer_account_get",
                summary="Show one customer account's status and legal hold.",
                method="GET",
                path="/api/customer-accounts/{account_id}",
                input_model=AccountInput,
                output_model=CustomerAccount,
                access="read",
                mcp_tool=False,
                path_params=("account_id",),
            ),
            Operation(
                id="customer_account_legal_hold",
                summary="Set or remove the legal hold of one customer account.",
                method="PUT",
                path="/api/customer-accounts/{account_id}/legal-hold",
                input_model=LegalHoldInput,
                output_model=CustomerAccount,
                access="write",
                mcp_tool=False,
                path_params=("account_id",),
            ),
        )
    }
)



@app.command("find")
def find(
    ctx: typer.Context,
    contact: str = typer.Argument(help="An email address, or a phone number such as +14155550123."),
    json_output: bool = JSON_OPTION,
) -> None:
    """Find customer accounts by email address or phone number."""
    _run(ctx, "customer_account_lookup", {"contact": contact}, json_output)


@app.command("show")
def show(
    ctx: typer.Context,
    account_id: str = typer.Argument(help="The account ID."),
    json_output: bool = JSON_OPTION,
) -> None:
    """Show one account's status, legal hold, and deletion time."""
    _run(ctx, "customer_account_get", {"account_id": account_id}, json_output)


@app.command("hold")
def hold(
    ctx: typer.Context,
    account_id: str = typer.Argument(help="The account ID."),
    remove: bool = typer.Option(False, "--remove", help="Remove the hold."),
    json_output: bool = JSON_OPTION,
) -> None:
    """Pause the permanent deletion of one account, or let it continue."""
    _run(
        ctx,
        "customer_account_legal_hold",
        {"account_id": account_id, "legal_hold": not remove},
        json_output,
    )
