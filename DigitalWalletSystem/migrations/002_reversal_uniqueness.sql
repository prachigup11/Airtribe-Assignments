CREATE UNIQUE INDEX IF NOT EXISTS idx_one_reversal_per_transfer
  ON transfers(reverses_transfer_id)
  WHERE type = 'reversal';
