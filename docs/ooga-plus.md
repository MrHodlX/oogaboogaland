# Ooga+ membership contract

[Implementation plan, P01 and P02](https://github.com/OogaBoogaX/oogaboogaland/issues/2155).
This is the design for a self-service membership across the island, Studio and Ooga Chat.
The [offline examples](../worker/test/ooga-plus-fixture.mjs) exercise the private coverage
module. No live route uses it. Checkout, access, collections and profiles are unchanged.

## What a player can do

Membership belongs to the signed-in account's verified numeric GitHub ID. A rename keeps
it. Taking another player's old handle, signing in with a matching X name or using the
same device does not transfer it. Keep one identity, active Ooga, bedroom claim, active
interior and at most one active pet. The extra slots hold choices for that same account.

| Capability | Free after the transition | Ooga+ or eligible Team member | Where to check |
|---|---|---|---|
| `library.oogas` | 1 | 3 | Studio, body selection and repository sync |
| `library.rooms` | Home + 1 | Home + 3 | My Room, layout selection and repository sync |
| `library.pets` | 1 | 3 | Studio, pet selection and repository sync |
| `library.outfits` | 1 | 5 | Studio, wardrobe and repository sync |
| `chat.host` | Existing grants | Start Voice Only | Start a chat in either app |
| `stream.host` | Existing grants | Broadcast public gameplay | Go Live on creation or in an existing chat |
| `suite.host` | Existing grants | Open a private poker game | Suite table |
| `screen.host` | Existing study pilot | Share a screen as an eligible room owner | Room controls |

The library counts are proposed selectable custom slots. Keep ordinary editing, replacement,
export, shared equipment, built-in choices and No pet available to everyone. Use the same
geometry, content, admission and gameplay rules at every tier. Guests can still join, watch,
request the microphone, accept a co-host invitation and play under the existing rules.
No benefit requires a person to activate it for the member.

### Switches and decisions

Start with sales, each new benefit, the public date and free-limit enforcement off.
A missing or unknown plan or disabled feature leaves its current behavior in place.
Closing sales must still allow settlement of issued invoices and existing paid coverage.

1. The server authenticates the account and checks the operation's existing ownership,
   location, admission and moderation rules. A suspension or deletion cannot be overcome
   with a subscription. Reject unknown capabilities.
2. Preserve [chat decisions](ooga-chat-hosts.md#host-access) for both chat starts and Go Live.
   An explicit denial wins over paid or Team access. A chat exception grants only those
   chat rights. An unresolved denial lookup must return a retryable error.
3. For enabled benefits accept current coverage or verified Team eligibility. Preserve
   independent legacy grants, including the [study pilot](bedroom-laptop.md). The private
   chat roster currently serves chat only. Agree its broader use and privacy terms before
   relying on it for other benefits. Never add subscribers to `TEAM_IDS`, which also
   affects moderator access. Keep the source of eligibility private.
4. Check capacity and reserve usage before starting. Recheck on reconnect, transfer,
   upgrade to video, selection and publication. A co-host taking over the same chat
   cannot reset its budget or acquire the right to start another. If a required check
   is unavailable, withhold the new grant and allow retry. Preserve free paths, current
   selections and stored data. An outage cannot start a downgrade.

Count delivered voice, game video and bedroom media separately in seconds and outbound
bytes per responsible account. Reserve concurrency separately. Stop idle reservations
and release on timeout or disconnect. The trial budgets of 40, 6 and 12 host-hours per
month respectively need capacity and cost measurements before publication. Show warnings,
remaining use and reset date. Apply the same safety ceilings to Team. No overage charges.
Enforce existing limits, including one hosted chat per account, until separately reviewed.

## Plan and payment boundary

Start with $9 USD per month. The later $90 annual option saves two monthly payments.
Use immutable offer versions. Store integer USD cents and a calendar term on the order.
Each price change needs a new version. A wallet payment prepays the quoted term.

| Offer | USD cents | Term | First eligible stage |
|---|---:|---|---|
| `monthly-v1` | 900 | 1 month | P26 after launch approval |
| `annual-v1` | 9000 | 12 months | P28 after two measured billing cycles and separate approval |

Both reset allowances monthly, anchored to the start of coverage. Preserve the UTC day
and time, clamping short months to their last day and returning to the anchor when possible.
Remind the owner privately seven days and one day before expiry. Early renewal extends
the paid term. Stopping reminders or choosing not to renew leaves paid time intact.

Proposed private contract for [BananaPayServer](https://github.com/OogaBoogaX/bananapayserver/blob/rock/docs/protocol.md)
review before P19. P01 makes no calls and authorizes no billing.

| Operation | Request | Result |
|---|---|---|
| Create or resume | Opaque order ID, offer version, USD cents and network | Same invoice reference on retry, payment request, integer sat quote and expiry |
| Check | Order and invoice references | Pending, expired, verified settled or unresolved, with settlement time for a verified payment |
| Reconcile | Bounded cursor for the dedicated store and network | Recoverable page of payment decisions and next cursor |

OBL owns the account mapping. Keep invoices, credentials and storage separate from the
public donation flow. Never credit the pile or publish membership payments. Verify the
store, network, order, product, amount and genuine settlement against the provider.
Webhooks and browser returns may trigger a check. Neither grants access. Bind each
verified invoice to one credit atomically and recover missed deliveries in settlement
order. Pending, mismatched, manually marked and disputed payments cannot create coverage.
Agree late-payment, refund and retention terms before live use.

## Private coverage

The [term store](../worker/src/ooga-plus.js) uses one private row per payment or
gift redemption. Only the issuer calls `bindTerm`, before a settlement or redemption.
Use a unique opaque origin and save the returned binding with the order. A retry with
the same account, origin, source and offer returns that binding. Binding grants no time.

Deliver verified events to `recordTermEvent` with that original binding and UTC event
time in milliseconds. Never rebind on delivery or reconstruct a binding from a login.
The grant and reversal times are each set once. Either can arrive first. Identical retries
succeed, conflicting facts fail. Account deletion removes the terms, and the binding ID
is never reused. Before payments go live, separately verify and deduplicate actual invoices
and agree retention and reconciliation rules, including deletion during checkout.

`readCoverage` uses one database snapshot. It counts grants effective at the requested time
in settlement order, excluding any already reversed. A renewal at or before expiry extends
the original calendar anchor. A gap starts a new one. The end is exclusive. After expiry
only the last paid-through time remains, with no continuous start. Treat a failed lookup
or overflow of the bounded history as unavailable. Never downgrade on that result.
This answers only whether a term covers the account. Eligibility and access checks are separate.

Migration 0059 is additive. Older Workers ignore the new table. Stage the migration
before production and leave the table in place on a Worker rollback. No route needs it yet.

## What visitors see

Use the same Character Profile in OBL and Ooga Chat. Keep earned badges and their dates
public and progress private as [today](auth-and-presence.md#achievements). A subscription
cannot earn a badge. Offer a separate owner switch, off by default, with a public preview
such as **Ooga+ member since March 2027**. A public profile can be read signed out.

Compute the continuous start from verified paid or redeemed gift intervals, including
the start and excluding the end. Adjacent or overlapping intervals keep the start.
Use the actual settlement time even if a notification arrived late. A gap starts a new
period. Recompute after reversals. Only disclose `memberSince` as a UTC year and month
while covered and opted in. Omit it on expiry, opt-out, unverified state or Team access
alone. Refresh open profiles within a short bounded interval. The editor, repository and
client clock cannot supply the date.

| Data | Readers | On expiry or deletion |
|---|---|---|
| Public month | Anyone viewing the profile while enabled | Clear stale copies and omit the field |
| Full dates, order history, remaining allowances | Owner through private account controls | End coverage at expiry. Remove account links on deletion under approved retention terms |
| Grant and reversal references, counters, Team source | Authorizing services only | Expire reservations, keep only approved reconciliation records and prevent replay after deletion |
| Saved designs and preferred choices | Owner, with only the current published selections shown to visitors | Preserve export and existing ownership, remove service copies on account deletion |

Update [privacy](privacy.md) alongside the first change that handles each kind of data.
No payment identifiers, Team roster, private activity or viewer history in public replies.

## Transition and checks

Keep [Home and both room files](personal-room-format.md) and the
[existing wardrobe](character-repos.md#personal-wardrobe) working while limits are off.
Inventory in read-only mode first. Give affected owners notice, a primary choice per
category and export before enforcing any limit. Without a choice keep the current eligible
selection, then the last valid primary. Extra designs become inactive. Never edit the
owner's repository to make it fit. Preserve private originals, allow eligible restores
on renewal and require published retention terms and notice before any cloud cleanup.

The offline cases pair fixed account facts with expected future outcomes. The tests
exercise today's profile, badge and hosting boundaries with no plan enabled. The
[coverage checks](../worker/test/ooga-plus-coverage.test.mjs) use the same accounts.
P03 should reuse them for capability decisions.
Use an injected clock for exact expiry, early renewal, delayed settlement and a gap.
Later check both profile viewers, both chat entry points, Studio saves and My Room
selection with an admitted visitor. Exercise each new reader with an older peer before
enabling writes. Roll back by closing new starts and writes independently of reads and
reconciliation. P01 itself has no switches to operate.
