# BookMyShow Theatre Showtimes and Seat Inventory

This project contains an executable MySQL 8 schema and sample data for a theatre's movie schedule, seat-level inventory, timed booking holds, bookings, payments, and idempotent payment webhooks. It also includes the requested query for listing the shows and timings at a theatre on a selected date.

## Run

Use MySQL 8.0.16 or newer. From a MySQL client, execute:

```bash
mysql -u your_user -p < BookMyShowSchema/sql/bookmyshow.sql
```

The script creates and selects the `bookmyshow_demo` database, creates the tables, inserts sample rows, and runs the P2 query for theatre 1 on `2030-01-15`.

## Deliverables

- [`sql/bookmyshow.sql`](sql/bookmyshow.sql): executable DDL, sample records, and the P2 query.
- [`docs/Schema_and_Queries.md`](docs/Schema_and_Queries.md): entity/table descriptions, sample rows, normalization, locking strategy, and P2 query explanation.
- [`docs/Schema_and_Queries.pdf`](docs/Schema_and_Queries.pdf): paginated PDF version for convenient reading.

All show datetimes are stored as local theatre time (`DATETIME`); each theatre stores its IANA timezone. The application converts user-selected local dates using that timezone. Do not compare a theatre-local date against a UTC date without first converting the boundaries.
