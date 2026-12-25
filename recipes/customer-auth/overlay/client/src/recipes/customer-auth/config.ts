/**
 * The sign-in methods that the forms show, in order, and the deletion grace period.
 *
 * Copy the values from `[customer_auth]` in `config/app.toml`. A server test fails when they
 * differ. They are in the bundle so that the form needs no request before it shows.
 */

export type CustomerMethod = "email" | "google" | "apple" | "sms";

/** `methods` in `config/app.toml`. */
export const METHODS: readonly CustomerMethod[] = ["email", "google"];

/** The website's Apple button: true when `apple_services_id` in `config/app.toml` has a value. */
export const APPLE_ON_WEB = false;

/** The iOS app's Apple button: true when `apple_bundle_id` in `config/app.toml` has a value. */
export const APPLE_ON_IOS = false;

/** `deletion_grace_days` in `config/app.toml`. */
export const DELETION_GRACE_DAYS = 30;
