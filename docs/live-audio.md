# Live audio operations

## Activate a free relay

The live-call controls, server metering, and packages ship disabled until a real TURN relay is configured and tested. A Cloudflare account alone is insufficient: Realtime activation currently requires a payment method and consent to overage billing. Do not activate it for an owner who has not authorized payment.

Turnix documents a no-card FREE plan and rejects new credentials at its traffic limit. Create the account yourself at https://turnix.io/signup and choose FREE. Store its API token in Vercel as the private Production variable `TURNIX_API_TOKEN`. Never paste a token into chat or use a `NEXT_PUBLIC_` variable. Redeploy to load the token.

In Admin → Settings → Live audio network, run **Test audio relay**. It connects two relay-only WebRTC data channels and exchanges a small test signal; it uses no microphone or client balance. Then test two signed-in participants, including a separate device on mobile data, on an isolated test installation. Confirm answering, sound in both directions, mute, ending, reconnecting, and wallet deductions. Only after those checks set `LIVE_AUDIO_ENABLED=true` in Production and redeploy. If TURN is absent or the flag is false, public call purchases and the wallet submission API both stay closed.

The Turnix integration checks the account's usage before opening purchases and starting calls (at most once per minute per warm server instance). It only accepts the FREE plan with `is_overage_available=false`, and pauses new sales/calls with less than 0.25 GB remaining. The provider remains the final limit enforcer; this is not a guarantee of unlimited capacity. Do not add a paid plan or card without the owner's approval. Calls may need to wait for the allowance to reset. Monitor the provider dashboard.

Optional Cloudflare configuration uses `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_KEY_SECRET`, the TURN-specific key ID and secret, never a broad account API token. See https://developers.cloudflare.com/realtime/turn/generate-credentials/.

## Packages and settlement

* `live30`: 1,800 seconds, 900 ETB principal + 45 ETB fee = 945 ETB.
* `live60`: 3,600 seconds, 1,650 ETB principal + 82.50 ETB fee = 1,732.50 ETB.
* Existing recorded voice-note and text credits cannot be used for a live call.
* Eligible receipts grant provisional call credits immediately. Receipt delivery and admin review use the same private checkout flow as other packages. Rejection revokes unused credits, ends active calls, and adds only the value actually used to debt. Verified repayment restores access.
* Therapists earn 75% of verified connected usage. The platform earns 25%; the 5% purchase fee remains separate. Pending receipts do not produce withdrawable earnings. The existing 500 ETB cashout threshold applies.
* Unused verified call value can be refunded using its original purchase price; the service fee is retained. Active calls must end before a refund request.

## Connection and usage boundaries

One private Realtime inbox per signed-in account receives call notifications. An additional private conversation channel exists during the call for SDP and ICE, never for audio. The audio travels by encrypted WebRTC, directly or through TURN. This feature does not record calls or upload audio to Vercel/Supabase.

Both participants must report connected before metering begins. An authenticated heartbeat runs every 15 seconds only during connected calls. Server time, not a client-supplied duration, determines usage; only the interval confirmed by both peers is charged. Unconfirmed tails and reconnect gaps are discarded in the client's favor. Financial usage is aggregated into one row per call/payment, rather than adding rows every heartbeat. Calls expire when the peer lease stops refreshing. Stale records are settled and closed on the next call action, refund, or receipt rejection, without an idle polling loop or new scheduled worker.

There is one active call per client and therapist, four active calls across the installation, a 15-second retry cooldown, a 60-minute maximum per call, and a three-credential limit per participant/call. Only one browser/device can control each side of an answered call. Credentials are short lived; API tokens remain on the server. Ringing, decline, permission refusal, and a connection that never completes use no minutes.

This cannot guarantee uninterrupted mobile networks or zero hosting usage. If a connection cannot recover, the call ends and unused minutes remain. For an outage, set `LIVE_AUDIO_ENABLED=false`, redeploy, and explain the interruption before taking new call payments.

Provider references: https://turnix.io/docs/api-reference/credentials and https://turnix.io/docs/concepts/usage-limits.
