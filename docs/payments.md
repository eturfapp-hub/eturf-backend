# Payments (decision D-22)

There is no payment gateway yet. Players pay by **bKash or Nagad** and send eTurf the **transaction ID**; an **admin checks it** against the money received, then the booking is confirmed. The route list is in [API_REFERENCE.md](./API_REFERENCE.md); this page explains the rules behind it.

## One-time setup (before anyone can book)

An admin sets where players send their money:

```
PUT /api/v1/admin/platform-config/payment-settings
{ "bkashNumber": "01712345678", "nagadNumber": "", "instructions": "Use Send Money.", "reviewHours": 24 }
```

- A method with an empty number is **not offered**. With both empty, booking is switched off (players get `409 PAYMENT_NOT_CONFIGURED`).
- `reviewHours` (1 to 168, default 24) is how long an admin has to check a submitted payment before the booking is released.

## The player flow

1. `POST /bookings` `{ slotId, paymentMethod: "bkash" | "nagad", couponCode?, usePoints? }` holds the slot for `paymentExpiryMinutes` (default 15). Cash and card are refused (`400`); cash is only for walk-ins an owner enters.
2. The booking carries `depositAmount` (send this now) and `balanceDue` (cash at the ground).
3. `GET /bookings/payment-instructions` returns the numbers to pay.
4. The player sends the money, then `POST /bookings/:id/pay` `{ "trxId": "8N7A6D5EE7" }` (6 to 20 letters and digits).
   - The booking is **not** confirmed. `paymentStatus` becomes `submitted`, and the slot is held for `reviewHours`.
   - The same ID cannot back two bookings (`409 TRX_ID_USED`). A second, different ID while one waits is `409 ALREADY_SUBMITTED`. Sending the same ID again is fine.
   - While a payment is `submitted`, the player cannot cancel (`409 PAYMENT_UNDER_REVIEW`); an admin can.

## The admin flow

- `GET /admin/payment-reviews` lists submitted payments, oldest first. `amountToVerify` is what should have arrived under that ID.
- `PUT /admin/payment-reviews/:bookingId/resolve`
  - `{ "action": "confirm" }`: the booking becomes `confirmed` and `paid`, the slot `booked`, the receipt is sent, and the owner is notified.
  - `{ "action": "reject", "note": "No payment found with that ID." }`: back to `unpaid` with the reason, the ID is freed, and the player gets `paymentExpiryMinutes` to send a correct one. The player is notified.
  - `409 NOT_SUBMITTED` when nothing is waiting on that booking.
- A submission nobody checks within `reviewHours` is released by the expiry job; the player is told to contact support with the ID. **Check the queue at least once a day.**

## Full or half payment (owner's choice)

`PUT /owner/grounds/:venueId` `{ "paymentPolicy": "full" | "half" }`. Only the owner may change it (`403 OWNER_ONLY` for staff). It is copied onto each booking when made, so changing it never affects existing bookings.

| Policy | Online now (`depositAmount`) | Cash at the ground (`balanceDue`) |
|---|---|---|
| `full` | the whole price | 0 |
| `half` | about half, rounded up | the rest |

**eTurf's commission comes first:** the online part is never less than the commission and never more than the price, so the commission is always collected by the payment itself. Example, price 1000, commission 150, `half`: deposit 500, cash 500. If the commission were 700, the deposit would be 700 and the cash 300.

## What eTurf pays the owner

```
total paid by the player = ownerPayout + platformFee           (always)
online deposit           = platformFee + (ownerPayout - balanceDue)
eTurf pays the owner     = ownerPayout - balanceDue            (the venue takes balanceDue in cash itself)
```

Payouts and the owner's balance use `ownerPayout - balanceDue`, and report `depositAmount` (the whole price for older bookings) as the amount eTurf collected, so `collected = commission + payout`. Owner reports still show `ownerPayout` as the owner's revenue, which includes the cash they collected.

## Fees, coupons and points

- Commission = `commissionRate` (default 15%) of the price after any **owner** coupon, in whole taka; the owner gets the remainder.
- A coupon **eTurf creates** (scope `global`) is paid from eTurf's commission: the owner is paid as if there were no coupon, and the discount is capped at the commission (the preview from `/bookings/validate-coupon` shows the capped amount).
- Points (when an admin turns them on) are paid from the same commission, so a coupon and points together never cost more than eTurf earns.
- Walk-in bookings an owner enters pay no commission and are not part of payouts.

## Known limits

- Nothing is verified automatically: a person checks every payment against the bKash/Nagad statement. A real gateway (callback or transaction lookup) would replace step "admin confirms" without changing the rest.
- Refunds are not implemented (decision D-05; support handles them for now). A cancelled paid booking is marked `refunded` with no money movement.
- There is no admin screen: the admin web is out of scope, so use the API (or `/docs`).
