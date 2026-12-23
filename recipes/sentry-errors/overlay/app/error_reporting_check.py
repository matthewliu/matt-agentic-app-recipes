"""Send one labelled test event to the app's Sentry project.

Run it in the deployed app's shell: python -m app.error_reporting_check
It prints the event ID, so the owner can find the event in Sentry.
"""

import sys

import sentry_sdk

from app.error_reporting import start_error_reporting, stop_error_reporting

CHECK_TAG = "sentry-errors"


def main() -> int:
    if not start_error_reporting():
        print("Error reporting is off: SENTRY_DSN is not set, or start-up failed (see warning).")
        return 1
    try:
        with sentry_sdk.new_scope() as scope:
            scope.set_tag("check", CHECK_TAG)
            event_id = sentry_sdk.capture_message("Error reporting check", level="info")
    finally:
        stop_error_reporting()
    if not event_id:
        print("The SDK dropped the test event. Nothing was sent.")
        return 1
    # The SDK sends from a background thread, so this command cannot confirm receipt.
    print(f"Queued test event {event_id}. Confirm that it is in Sentry, with this ID.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
