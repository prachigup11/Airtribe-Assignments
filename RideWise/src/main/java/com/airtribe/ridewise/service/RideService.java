package com.airtribe.ridewise.service;

import com.airtribe.ridewise.exception.EntityNotFoundException;
import com.airtribe.ridewise.exception.InvalidRideOperationException;
import com.airtribe.ridewise.model.Driver;
import com.airtribe.ridewise.model.FareReceipt;
import com.airtribe.ridewise.model.Ride;
import com.airtribe.ridewise.model.RideStatus;
import com.airtribe.ridewise.model.Rider;
import com.airtribe.ridewise.strategy.fare.FareStrategy;
import com.airtribe.ridewise.strategy.matching.RideMatchingStrategy;
import com.airtribe.ridewise.util.IdGenerator;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

public class RideService {
    private final RiderLookup riderLookup;
    private final AvailableDriverProvider driverProvider;
    private final RideMatchingStrategy matchingStrategy;
    private final FareStrategy fareStrategy;
    private final List<Ride> rides = new ArrayList<>();
    private final List<FareReceipt> receipts = new ArrayList<>();

    public RideService(RiderLookup riderLookup, AvailableDriverProvider driverProvider,
                       RideMatchingStrategy matchingStrategy, FareStrategy fareStrategy) {
        this.riderLookup = riderLookup;
        this.driverProvider = driverProvider;
        this.matchingStrategy = matchingStrategy;
        this.fareStrategy = fareStrategy;
    }

    public Ride requestRide(int riderId, double distance) {
        if (!Double.isFinite(distance) || distance <= 0) {
            throw new IllegalArgumentException("Ride distance must be a positive number.");
        }
        Rider rider = riderLookup.getRiderById(riderId);
        Ride ride = new Ride(IdGenerator.nextRideId(), rider, distance);
        rides.add(ride);
        return ride;
    }

    public Ride assignDriver(int rideId) {
        Ride ride = getRideById(rideId);
        if (ride.getStatus() != RideStatus.REQUESTED) {
            throw new InvalidRideOperationException("Only requested rides can be assigned.");
        }
        Driver driver = matchingStrategy.findDriver(ride.getRider(), driverProvider.listAvailableDrivers())
                .orElseThrow(() -> new InvalidRideOperationException("No available drivers were found."));
        ride.setDriver(driver);
        ride.setStatus(RideStatus.ASSIGNED);
        driver.setAvailable(false);
        driver.incrementTotalRideCount();
        return ride;
    }

    public FareReceipt completeRide(int rideId) {
        Ride ride = getRideById(rideId);
        if (ride.getStatus() != RideStatus.ASSIGNED) {
            throw new InvalidRideOperationException("Only assigned rides can be completed.");
        }
        double amount = fareStrategy.calculateFare(ride);
        FareReceipt receipt = new FareReceipt(ride.getId(), amount, LocalDateTime.now());
        ride.setStatus(RideStatus.COMPLETED);
        releaseDriver(ride.getDriver());
        receipts.add(receipt);
        return receipt;
    }

    public void cancelRide(int rideId) {
        Ride ride = getRideById(rideId);
        if (ride.getStatus() != RideStatus.REQUESTED && ride.getStatus() != RideStatus.ASSIGNED) {
            throw new InvalidRideOperationException("Only requested or assigned rides can be cancelled.");
        }
        if (ride.getStatus() == RideStatus.ASSIGNED) {
            releaseDriver(ride.getDriver());
        }
        ride.setStatus(RideStatus.CANCELLED);
    }

    public Ride getRideById(int rideId) {
        return rides.stream()
                .filter(ride -> ride.getId() == rideId)
                .findFirst()
                .orElseThrow(() -> new EntityNotFoundException("Ride " + rideId + " was not found."));
    }

    public List<Ride> listRides() {
        return new ArrayList<>(rides);
    }

    public List<FareReceipt> listReceipts() {
        return new ArrayList<>(receipts);
    }

    private void releaseDriver(Driver driver) {
        driver.setAvailable(true);
    }
}
