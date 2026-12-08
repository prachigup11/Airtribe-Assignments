package com.airtribe.ridewise.strategy.fare;

import com.airtribe.ridewise.model.Ride;

public class PeakHourFareStrategy implements FareStrategy {
    private static final double PEAK_MULTIPLIER = 1.5;
    private final DefaultFareStrategy defaultFareStrategy = new DefaultFareStrategy();

    @Override
    public double calculateFare(Ride ride) {
        return defaultFareStrategy.calculateFare(ride) * PEAK_MULTIPLIER;
    }
}
