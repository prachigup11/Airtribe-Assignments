# BookMyShow Schema and Queries

## Scope and assumptions

Each screen belongs to one theatre. A movie show is scheduled in one screen and has a start and end time. The system creates one `show_seats` inventory row for every seat in that screen for that show. A seat can be available, held, or booked for a particular show. Show times are `DATETIME` in the theatre's local timezone; `theatres.timezone` identifies that timezone for application-side date handling.

## Entities and tables

| Table | Attributes and purpose |
|---|---|
| `theatres` | `theatre_id` (PK), `name`, `city`, `address`, `timezone`. The `(name, city)` pair is unique. |
| `screens` | `screen_id` (PK), `theatre_id` (FK), `name`. `(theatre_id, name)` is unique. |
| `seats` | `seat_id` (PK), `screen_id` (FK), `seat_row`, `seat_number`, `seat_type`. `(screen_id, seat_row, seat_number)` is unique. |
| `movies` | `movie_id` (PK), `title`, `duration_minutes`, `language`, `rating`. |
| `shows` | `show_id` (PK), `movie_id` (FK), `screen_id` (FK), `starts_at`, `ends_at`, `format`, `status`. Indexed by `(screen_id, starts_at)`. |
| `customers` | `customer_id` (PK), `full_name`, `email`, `created_at`. `email` is unique. |
| `booking_holds` | `hold_id` (PK), `customer_id` (FK), `show_id` (FK), `expires_at`, `status`, `created_at`. |
| `bookings` | `booking_id` (PK), `hold_id` (unique FK), `status`, `created_at`, `confirmed_at`. One hold can produce at most one booking. |
| `show_seats` | `show_seat_id` (PK), `show_id` (FK), `seat_id` (FK), `status`. `(show_id, seat_id)` is unique and this row is the authoritative, lockable seat inventory. |
| `hold_seats` | `hold_id` (FK), `show_seat_id` (FK); composite primary key `(hold_id, show_seat_id)`. |
| `booking_seats` | `booking_id` (FK), `show_seat_id` (FK); composite primary key `(booking_id, show_seat_id)`. The inventory row's locked status prevents simultaneous active bookings, while this table can retain history if a booking is cancelled. |
| `payments` | `payment_id` (PK), `booking_id` (FK), `provider`, `provider_payment_id`, `amount`, `currency`, `status`, `created_at`, `updated_at`. `(provider, provider_payment_id)` is unique. |
| `payment_webhook_events` | `webhook_event_id` (PK), `provider`, `provider_event_id`, `event_type`, `payload`, `processing_status`, `received_at`, `processed_at`. `(provider, provider_event_id)` is unique and is the webhook idempotency key. |

### Example rows

The SQL script inserts data into every table. Representative records:

| Table | Example |
|---|---|
| `theatres` | `(1, 'Central Cinema', 'Mumbai', '12 Market Road', 'Asia/Kolkata')` |
| `screens` | `(1, 1, 'Screen 1')` |
| `seats` | `(1, 1, 'A', 1, 'STANDARD')` |
| `movies` | `(1, 'The Example Film', 130, 'English', 'UA')` |
| `shows` | `(1, 1, 1, '2030-01-15 10:00:00', '2030-01-15 12:10:00', '2D', 'SCHEDULED')` |
| `customers` | `(1, 'Asha Rao', 'asha@example.com', '2029-12-01 09:00:00')` |
| `booking_holds` | `(1, 1, 1, '2030-01-14 10:10:00', 'CONVERTED', '2030-01-14 10:00:00')` |
| `bookings` | `(1, 1, 'CONFIRMED', '2030-01-14 10:01:00', '2030-01-14 10:02:00')` |
| `show_seats` | `(1, 1, 'BOOKED')` (`show_seat_id=1`, `show_id=1`, `seat_id=1`) |
| `hold_seats` | `(2, 2)` |
| `booking_seats` | `(1, 1)` |
| `payments` | `(1, 1, 'DEMO_PAY', 'pay_demo_001', 500.00, 'INR', 'SUCCEEDED', ...)` |
| `payment_webhook_events` | `(1, 'DEMO_PAY', 'evt_demo_001', 'payment.succeeded', ..., 'PROCESSED', ...)` |

## Normalization

- **1NF:** Every column stores one scalar value; seats, shows, and webhook events are individual rows rather than lists embedded in a column.
- **2NF:** The composite-key link tables (`hold_seats` and `booking_seats`) contain only their key columns, so there are no non-key attributes with partial dependencies. In `show_seats`, `status` depends on the full inventory identity; both `show_seat_id` and the constrained unique `(show_id, seat_id)` identify a row.
- **3NF:** Movie, theatre, screen, customer, hold, booking, and payment facts live in their own tables. For example, a show stores `movie_id` and `screen_id`, not movie title, theatre name, or screen name.
- **BCNF:** Each non-trivial determinant in these relations is a candidate key. The unique business keys (screen name within theatre, seat coordinate within screen, one booking per hold, provider payment ID, and provider webhook event ID) are constrained as unique keys. The `hold_seats` and `booking_seats` relations contain only their composite identifiers, rather than copying hold/booking attributes into every seat row. `show_seats` does not duplicate `screen_id`; seat-to-show screen compatibility is checked when inventory rows are generated.

## Concurrency and idempotency

`show_seats` is the authoritative inventory; Redis is an expiry accelerator, not the source of truth. To create a hold, start a MySQL transaction, select the requested `(show_id, seat_id)` rows in ascending `seat_id` order with `FOR UPDATE`, verify all requested rows are `AVAILABLE`, insert one `booking_holds` row and its `hold_seats` links, update all requested inventory rows to `HELD`, then commit. Roll back if any row is missing or unavailable. The unique `(show_id, seat_id)` key prevents duplicate inventory rows for a show/seat.

Keep the seat-row locks until the complete transition commits. This pessimistic locking serializes contenders for overlapping seats and prevents double-booking and lost updates. Lock rows in a consistent order to reduce deadlocks; retry a transaction aborted by MySQL deadlock detection. Payment confirmation must lock the inventory rows identified by `hold_seats` and transition only rows still held by the expected active hold before creating `booking_seats` links and confirming the booking.

Set `booking_holds.expires_at` when a hold is created. Redis TTL notifications may wake a release worker quickly, but a periodic database worker must also find expired `ACTIVE` holds and transactionally change their still-held inventory rows back to `AVAILABLE` before marking the holds `EXPIRED`. Conditional updates ensure a delayed expiry event cannot release seats already converted to a booking or a newer hold. All transitions use the same seat-first lock order.

Process each payment webhook in one transaction: insert `(provider, provider_event_id)` into `payment_webhook_events`, transition the payment/booking/inventory, and mark the event processed. A duplicate-key conflict means that event was already received; return success without applying the transition again. If processing fails, roll back so a retry can safely process the event. The unique idempotency key prevents duplicate webhook delivery from confirming or charging the booking twice.

The critical lock step for a request of two seats can be performed with bound parameters:

```sql
START TRANSACTION;

SELECT show_seat_id, seat_id, status
FROM show_seats
WHERE show_id = ?
  AND seat_id IN (?, ?)
ORDER BY seat_id
FOR UPDATE;
```

The application verifies that exactly two rows were returned and both are `AVAILABLE`; otherwise it rolls back. While retaining those locks, it inserts the hold, inserts the corresponding `hold_seats` rows, updates those inventory rows to `HELD`, and commits. The update must be constrained to the selected `show_seat_id` values and `status = 'AVAILABLE'`; check that the affected row count matches the requested seat count before commit. This is the contested resource lock: application-level or Redis-only locks are not used to guarantee exclusivity.

## P2: list shows for one theatre and date

The executable SQL file runs this query using `@theatre_id` and `@show_date`:

```sql
SELECT
    th.theatre_id,
    th.name AS theatre_name,
    sc.screen_id,
    sc.name AS screen_name,
    m.movie_id,
    m.title AS movie_title,
    s.show_id,
    s.starts_at,
    s.ends_at,
    DATE_FORMAT(s.starts_at, '%H:%i') AS show_time
FROM theatres AS th
JOIN screens AS sc ON sc.theatre_id = th.theatre_id
JOIN shows AS s ON s.screen_id = sc.screen_id
JOIN movies AS m ON m.movie_id = s.movie_id
WHERE th.theatre_id = ?
  AND s.starts_at >= ?
  AND s.starts_at < DATE_ADD(?, INTERVAL 1 DAY)
  AND s.status = 'SCHEDULED'
ORDER BY s.starts_at, sc.name, m.title;
```

Bind the theatre ID and the selected local date twice for the two date placeholders. Using a half-open date interval keeps the query compatible with the `(screen_id, starts_at)` index and includes every show on the selected date, regardless of time.
