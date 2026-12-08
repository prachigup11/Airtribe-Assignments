package com.airtribe.ridewise.ui;

import com.airtribe.ridewise.exception.EntityNotFoundException;
import com.airtribe.ridewise.exception.InvalidRideOperationException;
import com.airtribe.ridewise.model.Driver;
import com.airtribe.ridewise.model.FareReceipt;
import com.airtribe.ridewise.model.Location;
import com.airtribe.ridewise.model.Ride;
import com.airtribe.ridewise.model.Rider;
import com.airtribe.ridewise.model.VehicleType;
import com.airtribe.ridewise.service.DriverService;
import com.airtribe.ridewise.service.RideService;
import com.airtribe.ridewise.service.RiderService;
import com.airtribe.ridewise.strategy.fare.DefaultFareStrategy;
import com.airtribe.ridewise.strategy.fare.FareStrategy;
import com.airtribe.ridewise.strategy.fare.PeakHourFareStrategy;
import com.airtribe.ridewise.strategy.matching.LeastActiveDriverStrategy;
import com.airtribe.ridewise.strategy.matching.NearestDriverStrategy;
import com.airtribe.ridewise.strategy.matching.RideMatchingStrategy;

import java.util.List;
import java.util.Scanner;

public class Main {
    private final Scanner scanner = new Scanner(System.in);
    private final RiderService riderService = new RiderService();
    private final DriverService driverService = new DriverService();
    private final RideService rideService;

    public Main(RideMatchingStrategy matchingStrategy, FareStrategy fareStrategy) {
        this.rideService = new RideService(riderService, driverService, matchingStrategy, fareStrategy);
    }

    public static void main(String[] args) {
        RideMatchingStrategy matchingStrategy = args.length > 0 && "least-active".equalsIgnoreCase(args[0])
                ? new LeastActiveDriverStrategy() : new NearestDriverStrategy();
        FareStrategy fareStrategy = args.length > 1 && "peak".equalsIgnoreCase(args[1])
                ? new PeakHourFareStrategy() : new DefaultFareStrategy();
        new Main(matchingStrategy, fareStrategy).run();
    }

    private void run() {
        boolean running = true;
        while (running) {
            System.out.println("\n=== RideWise ===");
            System.out.println("1. Add Rider");
            System.out.println("2. Add Driver");
            System.out.println("3. View Available Drivers");
            System.out.println("4. Request Ride");
            System.out.println("5. Complete Ride");
            System.out.println("6. View Rides");
            System.out.println("7. Assign Requested Ride");
            System.out.println("0. Exit");
            int choice = readInt("Choose an option: ");
            try {
                switch (choice) {
                    case 1 -> addRider();
                    case 2 -> addDriver();
                    case 3 -> printList(driverService.listAvailableDrivers());
                    case 4 -> requestRide();
                    case 5 -> completeRide();
                    case 6 -> printList(rideService.listRides());
                    case 7 -> assignRequestedRide();
                    case 0 -> running = false;
                    default -> System.out.println("Option not found. Choose 0-7.");
                }
            } catch (IllegalArgumentException | EntityNotFoundException
                     | InvalidRideOperationException exception) {
                System.out.println("Unable to complete operation: " + exception.getMessage());
            }
        }
        System.out.println("Goodbye!");
    }

    private void addRider() {
        String name = readText("Rider name: ");
        Location location = readLocation();
        Rider rider = riderService.registerRider(name, location);
        System.out.println("Rider registered: " + rider);
    }

    private void addDriver() {
        String name = readText("Driver name: ");
        Location location = readLocation();
        VehicleType vehicleType = readVehicleType();
        Driver driver = driverService.registerDriver(name, location, vehicleType);
        System.out.println("Driver registered: " + driver);
    }

    private void requestRide() {
        int riderId = readInt("Rider ID: ");
        double distance = readDouble("Trip distance in km: ");
        Ride ride = rideService.requestRide(riderId, distance);
        try {
            System.out.println("Ride requested: " + rideService.assignDriver(ride.getId()));
        } catch (InvalidRideOperationException exception) {
            System.out.println("Ride remains " + ride.getStatus() + ": " + exception.getMessage());
        }
    }

    private void completeRide() {
        int rideId = readInt("Ride ID: ");
        FareReceipt receipt = rideService.completeRide(rideId);
        System.out.println("Ride completed. " + receipt);
    }

    private void assignRequestedRide() {
        int rideId = readInt("Ride ID: ");
        System.out.println("Ride assigned: " + rideService.assignDriver(rideId));
    }

    private Location readLocation() {
        double latitude = readDouble("Latitude: ");
        double longitude = readDouble("Longitude: ");
        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            throw new IllegalArgumentException("Location must use latitude [-90, 90] and longitude [-180, 180].");
        }
        return new Location(latitude, longitude);
    }

    private VehicleType readVehicleType() {
        System.out.println("Vehicle type: 1. BIKE  2. AUTO  3. CAR");
        return switch (readInt("Choose vehicle type: ")) {
            case 1 -> VehicleType.BIKE;
            case 2 -> VehicleType.AUTO;
            case 3 -> VehicleType.CAR;
            default -> throw new IllegalArgumentException("Vehicle option not found.");
        };
    }

    private int readInt(String prompt) {
        while (true) {
            System.out.print(prompt);
            try {
                return Integer.parseInt(scanner.nextLine().trim());
            } catch (NumberFormatException exception) {
                System.out.println("Please enter a whole number.");
            }
        }
    }

    private double readDouble(String prompt) {
        while (true) {
            System.out.print(prompt);
            try {
                return Double.parseDouble(scanner.nextLine().trim());
            } catch (NumberFormatException exception) {
                System.out.println("Please enter a valid number.");
            }
        }
    }

    private String readText(String prompt) {
        System.out.print(prompt);
        return scanner.nextLine();
    }

    private void printList(List<?> values) {
        if (values.isEmpty()) {
            System.out.println("No records found.");
            return;
        }
        for (Object value : values) {
            System.out.println(value);
        }
    }
}
