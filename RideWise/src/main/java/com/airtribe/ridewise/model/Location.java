package com.airtribe.ridewise.model;

public class Location {
    private static final double EARTH_RADIUS_KM = 6371.0;
    private double latitude;
    private double longitude;

    public Location() {
    }

    public Location(double latitude, double longitude) {
        this.latitude = latitude;
        this.longitude = longitude;
    }

    public double getLatitude() {
        return latitude;
    }

    public void setLatitude(double latitude) {
        this.latitude = latitude;
    }

    public double getLongitude() {
        return longitude;
    }

    public void setLongitude(double longitude) {
        this.longitude = longitude;
    }

    public double distanceTo(Location other) {
        double latitudeDifference = Math.toRadians(other.latitude - latitude);
        double longitudeDifference = Math.toRadians(other.longitude - longitude);
        double latitudeRadians = Math.toRadians(latitude);
        double otherLatitudeRadians = Math.toRadians(other.latitude);
        double haversine = Math.sin(latitudeDifference / 2) * Math.sin(latitudeDifference / 2)
                + Math.cos(latitudeRadians) * Math.cos(otherLatitudeRadians)
                * Math.sin(longitudeDifference / 2) * Math.sin(longitudeDifference / 2);
        return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
    }

    @Override
    public String toString() {
        return "(" + latitude + ", " + longitude + ")";
    }
}
