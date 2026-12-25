"""One module for each sign-in method: email code, Google, Apple, and SMS.

A method module has:

* `KIND`: its name in `[customer_auth].methods`.
* `router`: the routes that start and finish a sign-in with the method.
* `cleanup(db, config, account_id)`: deletes the method's own rows at permanent
  deletion. It can return an async function without arguments that tells the
  provider. That runs after every database step, because it cannot roll back.

To add a method, write its module, add it to `load()`, and add its issuer to
`METHOD_BY_ISSUER` in `app/services/customer_identity.py`.
"""


def load() -> list:
    """The method modules. Imported late: they import the account core."""
    from app.customer_methods import apple, email_code, google, sms

    return [email_code, google, sms, apple]
