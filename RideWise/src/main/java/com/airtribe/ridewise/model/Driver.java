package com.airtribe.ridewise.model;

public class Driver {
    private int id;
    private String name;
    private Location currentLocation;
    private boolean available;
    private VehicleType vehicleType;
    private int totalRideCount;

    public Driver() {
    }

    public Driver(int id, String name, Location currentLocation, VehicleType vehicleType) {
        this.id = id;
        this.name = name;
        this.currentLocation = currentLocation;
        this.vehicleType = vehicleType;
        this.available = true;
    }

    public int getId() {
        return id;
    }

    public void setId(int id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public Location getCurrentLocation() {
        return currentLocation;
    }

    public void setCurrentLocation(Location currentLocation) {
        this.currentLocation = currentLocation;
    }

    public boolean isAvailable() {
        return available;
    }

    public void setAvailable(boolean available) {
        this.available = available;
    }

    public VehicleType getVehicleType() {
        return vehicleType;
    }

    public void setVehicleType(VehicleType vehicleType) {
        this.vehicleType = vehicleType;
    }

    public int getTotalRideCount() {
        return totalRideCount;
    }

    public void incrementTotalRideCount() {
        totalRideCount++;
    }

    @Override
    public String toString() {
        return "Driver{id=" + id + ", name='" + name + "', location=" + currentLocation
                + ", vehicle=" + vehicleType + ", available=" + available
                + ", assignedRides=" + totalRideCount + '}';
    }
}
