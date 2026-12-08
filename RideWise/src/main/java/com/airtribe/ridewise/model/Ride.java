package com.airtribe.ridewise.model;

public class Ride {
    private int id;
    private Rider rider;
    private Driver driver;
    private double distance;
    private RideStatus status;

    public Ride() {
    }

    public Ride(int id, Rider rider, double distance) {
        this.id = id;
        this.rider = rider;
        this.distance = distance;
        this.status = RideStatus.REQUESTED;
    }

    public int getId() {
        return id;
    }

    public void setId(int id) {
        this.id = id;
    }

    public Rider getRider() {
        return rider;
    }

    public void setRider(Rider rider) {
        this.rider = rider;
    }

    public Driver getDriver() {
        return driver;
    }

    public void setDriver(Driver driver) {
        this.driver = driver;
    }

    public double getDistance() {
        return distance;
    }

    public void setDistance(double distance) {
        this.distance = distance;
    }

    public RideStatus getStatus() {
        return status;
    }

    public void setStatus(RideStatus status) {
        this.status = status;
    }

    @Override
    public String toString() {
        String driverName = driver == null ? "unassigned" : driver.getName();
        return "Ride{id=" + id + ", rider='" + rider.getName() + "', driver='"
                + driverName + "', distance=" + distance + " km, status=" + status + '}';
    }
}
