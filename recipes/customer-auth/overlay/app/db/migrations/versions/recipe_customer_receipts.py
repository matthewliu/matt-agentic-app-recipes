"""Fill the empty receipt of an account that added an email under customer-auth 0.10.

Under 0.10, a phone-only account that linked an email code, Google, or Apple kept an
empty `recipient_email`. Version 0.11 fills it at the link. This data-only revision fills
the receipts that 0.10 left empty, so the lifecycle-email feed can read them. It imports
no app code. It changes no schema, and its downgrade changes nothing.

Before you copy this file, run `alembic -c app/db/migrations/alembic.ini heads`. If the
head is a revision after `recipe_customer_v3`, set `down_revision` below to that head.
After the copy, the same command must show exactly one head.
"""

import time

from alembic import op
import sqlalchemy as sa

revision = "recipe_customer_v4"
# The app's head before the copy. The shipped file names `recipe_customer_v3`.
down_revision = "recipe_customer_v3"
branch_labels = None
depends_on = None

# The issuers whose identities carry a verified address, in the order that the recipe
# uses to pick an account's contact address: email code, then Google, then Apple.
ISSUERS = "('email-code', 'https://accounts.google.com', 'https://appleid.apple.com')"


def usable(address) -> bool:
    """Whether the lifecycle-email recipe accepts the address (its `VerifiedSignup` rules).

    A receipt that it refuses would stop every tick of its feed, so such an address stays
    out of the receipt.
    """
    return (
        isinstance(address, str)
        and 3 <= len(address) <= 320
        and address.count("@") == 1
        and not any(char.isspace() or not char.isprintable() for char in address)
    )


def fill_receipts(bind, now: int) -> int:
    """Fill each empty receipt of an active account that has a usable address.

    Return the number of receipts filled. A second run fills nothing new. On Postgres,
    each account row is locked first, as the app does (`FOR NO KEY UPDATE`), and its
    status and receipt are checked again under the lock. So a deletion request or a
    link that holds the account finishes first.
    """
    lock = " FOR NO KEY UPDATE" if bind.dialect.name == "postgresql" else ""
    candidates = bind.execute(
        sa.text(
            "SELECT r.account_id FROM recipe_customer_registrations r"
            " JOIN recipe_customer_accounts a ON a.id = r.account_id"
            " WHERE r.recipient_email = '' AND a.status = 'active'"
            " AND EXISTS (SELECT 1 FROM recipe_customer_identities i"
            " WHERE i.account_id = r.account_id AND i.contact_email IS NOT NULL"
            f" AND i.issuer IN {ISSUERS})"
            " ORDER BY r.account_id"
        )
    ).scalars().all()
    filled = 0
    for account_id in candidates:
        status = bind.execute(
            sa.text("SELECT status FROM recipe_customer_accounts WHERE id = :id" + lock),
            {"id": account_id},
        ).scalar()
        if status != "active":
            continue
        addresses = bind.execute(
            sa.text(
                "SELECT contact_email FROM recipe_customer_identities"
                " WHERE account_id = :id AND contact_email IS NOT NULL"
                f" AND issuer IN {ISSUERS} ORDER BY issuer, subject"
            ),
            {"id": account_id},
        ).scalars()
        address = next((value for value in addresses if usable(value)), None)
        if address is None:
            continue
        result = bind.execute(
            sa.text(
                "UPDATE recipe_customer_registrations"
                " SET recipient_email = :address, verified_at = :now"
                " WHERE account_id = :id AND recipient_email = ''"
            ),
            {"address": address, "now": now, "id": account_id},
        )
        filled += result.rowcount
    return filled


def upgrade():
    fill_receipts(op.get_bind(), int(time.time()))


def downgrade():
    # Version 0.10 reads a filled receipt as a normal receipt, so nothing goes back.
    pass
