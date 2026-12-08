package com.airtribe.ridewise.service;

import com.airtribe.ridewise.exception.EntityNotFoundException;
import com.airtribe.ridewise.model.Driver;
import com.airtribe.ridewise.model.Location;
import com.airtribe.ridewise.model.VehicleType;
import com.airtribe.ridewise.util.IdGenerator;

import java.util.ArrayList;
import java.util.List;

public class DriverService implements AvailableDriverProvider {
    private final List<Driver> drivers = new ArrayList<>();

    public Driver registerDriver(String name, Location location, VehicleType vehicleType) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Driver name cannot be empty.");
        }
        Driver driver = new Driver(IdGenerator.nextDriverId(), name.trim(), location, vehicleType);
        drivers.add(driver);
        return driver;
    }

    public Driver getDriverById(int id) {
        return drivers.stream()
                .filter(driver -> driver.getId() == id)
                .findFirst()
                .orElseThrow(() -> new EntityNotFoundException("Driver " + id + " was not found."));
    }

    public void updateAvailability(int driverId, boolean available) {
        getDriverById(driverId).setAvailable(available);
    }

    @Override
    public List<Driver> listAvailableDrivers() {
        List<Driver> availableDrivers = new ArrayList<>();
        for (Driver driver : drivers) {
            if (driver.isAvailable()) {
                availableDrivers.add(driver);
            }
        }
        return availableDrivers;
    }

    public List<Driver> listDrivers() {
        return new ArrayList<>(drivers);
    }
}
