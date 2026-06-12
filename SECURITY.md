# Security

Seeker is designed for one-founder manual review first. The most important security property is that the software cannot silently become a spam or astroturfing system.

## Defaults

- API routes require authentication through either a Supabase user JWT or a single-founder owner token hash.
- Platform OAuth tokens are encrypted before storage using AES-256-GCM.
- Opening replies cannot contain product mentions, links, or unsupported first-person experience claims.
- Product mentions are blocked from autonomous posting paths.
- Direct known-product recommendations require a user-solution signal, a matched catalog product, and an explicit relationship disclosure.
- Reddit posting requires explicit founder approval and rate-limit checks.
- Audit logs are written for sensitive state changes.
- Row-level security is enabled in the Supabase migration.

## Secrets

Never commit `.env`, `.env.local`, OAuth tokens, owner tokens, or service-role keys. Store only `SEEKER_OWNER_TOKEN_SHA256`, not the raw owner token.

## Reporting

Open a private security advisory or contact the maintainer before publishing an exploit. Include reproduction steps, affected routes, and whether secrets or posting authority can be compromised.
