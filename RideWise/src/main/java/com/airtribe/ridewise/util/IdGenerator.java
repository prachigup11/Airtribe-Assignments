package com.airtribe.ridewise.util;

public final class IdGenerator {
    private static int riderIdCounter = 1;
    private static int driverIdCounter = 1;
    private static int rideIdCounter = 1;

    private IdGenerator() {
    }

    public static int nextRiderId() {
        return riderIdCounter++;
    }

    public static int nextDriverId() {
        return driverIdCounter++;
    }

    public static int nextRideId() {
        return rideIdCounter++;
    }
}
