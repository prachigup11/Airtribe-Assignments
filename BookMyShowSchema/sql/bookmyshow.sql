CREATE DATABASE IF NOT EXISTS bookmyshow_demo
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;
USE bookmyshow_demo;

CREATE TABLE IF NOT EXISTS theatres (
    theatre_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(150) NOT NULL,
    city VARCHAR(100) NOT NULL,
    address VARCHAR(255) NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    PRIMARY KEY (theatre_id),
    UNIQUE KEY uq_theatre_name_city (name, city)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS screens (
    screen_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    theatre_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(80) NOT NULL,
    PRIMARY KEY (screen_id),
    UNIQUE KEY uq_screen_name_per_theatre (theatre_id, name),
    KEY ix_screens_theatre (theatre_id, screen_id),
    CONSTRAINT fk_screens_theatre
        FOREIGN KEY (theatre_id) REFERENCES theatres (theatre_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS seats (
    seat_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    screen_id BIGINT UNSIGNED NOT NULL,
    seat_row VARCHAR(5) NOT NULL,
    seat_number SMALLINT UNSIGNED NOT NULL,
    seat_type VARCHAR(30) NOT NULL DEFAULT 'STANDARD',
    PRIMARY KEY (seat_id),
    UNIQUE KEY uq_seat_position (screen_id, seat_row, seat_number),
    KEY ix_seats_screen (screen_id, seat_id),
    CONSTRAINT chk_seat_number_positive CHECK (seat_number > 0),
    CONSTRAINT fk_seats_screen
        FOREIGN KEY (screen_id) REFERENCES screens (screen_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS movies (
    movie_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(200) NOT NULL,
    duration_minutes SMALLINT UNSIGNED NOT NULL,
    language VARCHAR(60) NOT NULL,
    rating VARCHAR(20) NOT NULL,
    PRIMARY KEY (movie_id),
    CONSTRAINT chk_movie_duration_positive CHECK (duration_minutes > 0)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS shows (
    show_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    movie_id BIGINT UNSIGNED NOT NULL,
    screen_id BIGINT UNSIGNED NOT NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    format VARCHAR(30) NOT NULL DEFAULT '2D',
    status ENUM('SCHEDULED', 'CANCELLED', 'COMPLETED') NOT NULL DEFAULT 'SCHEDULED',
    PRIMARY KEY (show_id),
    KEY ix_shows_screen_start (screen_id, starts_at),
    KEY ix_shows_movie (movie_id),
    CONSTRAINT chk_show_time_order CHECK (ends_at > starts_at),
    CONSTRAINT fk_shows_movie
        FOREIGN KEY (movie_id) REFERENCES movies (movie_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_shows_screen
        FOREIGN KEY (screen_id) REFERENCES screens (screen_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS customers (
    customer_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(254) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (customer_id),
    UNIQUE KEY uq_customers_email (email)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS booking_holds (
    hold_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    customer_id BIGINT UNSIGNED NOT NULL,
    show_id BIGINT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    status ENUM('ACTIVE', 'EXPIRED', 'CONVERTED', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (hold_id),
    KEY ix_holds_expiry (status, expires_at),
    KEY ix_holds_customer (customer_id, created_at),
    CONSTRAINT fk_holds_customer
        FOREIGN KEY (customer_id) REFERENCES customers (customer_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_holds_show
        FOREIGN KEY (show_id) REFERENCES shows (show_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS bookings (
    booking_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    hold_id BIGINT UNSIGNED NOT NULL,
    status ENUM('PENDING', 'CONFIRMED', 'CANCELLED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    confirmed_at DATETIME NULL,
    PRIMARY KEY (booking_id),
    UNIQUE KEY uq_booking_hold (hold_id),
    CONSTRAINT fk_bookings_hold
        FOREIGN KEY (hold_id) REFERENCES booking_holds (hold_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS show_seats (
    show_seat_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    show_id BIGINT UNSIGNED NOT NULL,
    seat_id BIGINT UNSIGNED NOT NULL,
    status ENUM('AVAILABLE', 'HELD', 'BOOKED') NOT NULL DEFAULT 'AVAILABLE',
    PRIMARY KEY (show_seat_id),
    UNIQUE KEY uq_show_seat (show_id, seat_id),
    KEY ix_show_seats_show_status (show_id, status),
    KEY ix_show_seats_seat (seat_id, show_id),
    CONSTRAINT fk_show_seats_show
        FOREIGN KEY (show_id) REFERENCES shows (show_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_show_seats_seat
        FOREIGN KEY (seat_id) REFERENCES seats (seat_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_show_seat_status
        CHECK (status IN ('AVAILABLE', 'HELD', 'BOOKED'))
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS hold_seats (
    hold_id BIGINT UNSIGNED NOT NULL,
    show_seat_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (hold_id, show_seat_id),
    KEY ix_hold_seats_inventory (show_seat_id),
    CONSTRAINT fk_hold_seats_hold
        FOREIGN KEY (hold_id) REFERENCES booking_holds (hold_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_hold_seats_inventory
        FOREIGN KEY (show_seat_id) REFERENCES show_seats (show_seat_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS booking_seats (
    booking_id BIGINT UNSIGNED NOT NULL,
    show_seat_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (booking_id, show_seat_id),
    KEY ix_booking_seats_inventory (show_seat_id),
    CONSTRAINT fk_booking_seats_booking
        FOREIGN KEY (booking_id) REFERENCES bookings (booking_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_booking_seats_inventory
        FOREIGN KEY (show_seat_id) REFERENCES show_seats (show_seat_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS payments (
    payment_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    booking_id BIGINT UNSIGNED NOT NULL,
    provider VARCHAR(50) NOT NULL,
    provider_payment_id VARCHAR(150) NULL,
    amount DECIMAL(10, 2) NOT NULL,
    currency CHAR(3) NOT NULL,
    status ENUM('INITIATED', 'SUCCEEDED', 'FAILED', 'REFUNDED') NOT NULL DEFAULT 'INITIATED',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (payment_id),
    UNIQUE KEY uq_payment_provider_reference (provider, provider_payment_id),
    KEY ix_payments_booking (booking_id, status),
    CONSTRAINT chk_payment_amount_nonnegative CHECK (amount >= 0),
    CONSTRAINT fk_payments_booking
        FOREIGN KEY (booking_id) REFERENCES bookings (booking_id)
        ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS payment_webhook_events (
    webhook_event_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    provider VARCHAR(50) NOT NULL,
    provider_event_id VARCHAR(150) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    payload JSON NOT NULL,
    processing_status ENUM('RECEIVED', 'PROCESSED', 'FAILED') NOT NULL DEFAULT 'RECEIVED',
    received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at DATETIME NULL,
    PRIMARY KEY (webhook_event_id),
    UNIQUE KEY uq_webhook_idempotency (provider, provider_event_id),
    KEY ix_webhook_processing (processing_status, received_at)
) ENGINE = InnoDB;

INSERT IGNORE INTO theatres
    (theatre_id, name, city, address, timezone)
VALUES
    (1, 'Central Cinema', 'Mumbai', '12 Market Road', 'Asia/Kolkata');

INSERT IGNORE INTO screens (screen_id, theatre_id, name)
VALUES (1, 1, 'Screen 1');

INSERT IGNORE INTO seats (seat_id, screen_id, seat_row, seat_number, seat_type)
VALUES
    (1, 1, 'A', 1, 'STANDARD'),
    (2, 1, 'A', 2, 'STANDARD'),
    (3, 1, 'A', 3, 'PREMIUM'),
    (4, 1, 'A', 4, 'PREMIUM');

INSERT IGNORE INTO movies (movie_id, title, duration_minutes, language, rating)
VALUES
    (1, 'The Example Film', 130, 'English', 'UA'),
    (2, 'A Second Story', 112, 'Hindi', 'U');

INSERT IGNORE INTO shows
    (show_id, movie_id, screen_id, starts_at, ends_at, format, status)
VALUES
    (1, 1, 1, '2030-01-15 10:00:00', '2030-01-15 12:10:00', '2D', 'SCHEDULED'),
    (2, 2, 1, '2030-01-15 13:30:00', '2030-01-15 15:22:00', '2D', 'SCHEDULED'),
    (3, 1, 1, '2030-01-15 18:00:00', '2030-01-15 20:10:00', 'IMAX', 'SCHEDULED');

INSERT IGNORE INTO customers (customer_id, full_name, email, created_at)
VALUES
    (1, 'Asha Rao', 'asha@example.com', '2029-12-01 09:00:00'),
    (2, 'Ravi Shah', 'ravi@example.com', '2029-12-02 09:00:00');

INSERT IGNORE INTO booking_holds
    (hold_id, customer_id, show_id, expires_at, status, created_at)
VALUES
    (1, 1, 1, '2030-01-14 10:10:00', 'CONVERTED', '2030-01-14 10:00:00'),
    (2, 2, 1, '2030-01-14 10:20:00', 'ACTIVE', '2030-01-14 10:10:00');

INSERT IGNORE INTO bookings (booking_id, hold_id, status, created_at, confirmed_at)
VALUES (1, 1, 'CONFIRMED', '2030-01-14 10:01:00', '2030-01-14 10:02:00');

INSERT IGNORE INTO payments
    (payment_id, booking_id, provider, provider_payment_id, amount, currency, status, created_at)
VALUES
    (1, 1, 'DEMO_PAY', 'pay_demo_001', 500.00, 'INR', 'SUCCEEDED', '2030-01-14 10:01:30');

INSERT IGNORE INTO payment_webhook_events
    (webhook_event_id, provider, provider_event_id, event_type, payload,
     processing_status, received_at, processed_at)
VALUES
    (1, 'DEMO_PAY', 'evt_demo_001', 'payment.succeeded',
     JSON_OBJECT('payment_id', 'pay_demo_001', 'amount', 500.00, 'currency', 'INR'),
     'PROCESSED', '2030-01-14 10:02:00', '2030-01-14 10:02:01');

INSERT IGNORE INTO show_seats (show_id, seat_id, status)
SELECT sh.show_id, se.seat_id, 'AVAILABLE'
FROM shows AS sh
JOIN seats AS se ON se.screen_id = sh.screen_id
WHERE sh.show_id IN (1, 2, 3);

UPDATE show_seats
SET status = 'BOOKED'
WHERE show_id = 1 AND seat_id = 1;

UPDATE show_seats
SET status = 'HELD'
WHERE show_id = 1 AND seat_id = 2;

INSERT IGNORE INTO booking_seats (booking_id, show_seat_id)
SELECT 1, show_seat_id
FROM show_seats
WHERE show_id = 1 AND seat_id = 1;

INSERT IGNORE INTO hold_seats (hold_id, show_seat_id)
SELECT 2, show_seat_id
FROM show_seats
WHERE show_id = 1 AND seat_id = 2;

-- P2: scheduled shows and their timings for one theatre on one local date.
SET @theatre_id = 1;
SET @show_date = '2030-01-15';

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
WHERE th.theatre_id = @theatre_id
  AND s.starts_at >= @show_date
  AND s.starts_at < DATE_ADD(@show_date, INTERVAL 1 DAY)
  AND s.status = 'SCHEDULED'
ORDER BY s.starts_at, sc.name, m.title;
