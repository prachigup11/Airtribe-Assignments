package com.airtribe.ridewise.service;

import com.airtribe.ridewise.exception.EntityNotFoundException;
import com.airtribe.ridewise.model.Location;
import com.airtribe.ridewise.model.Rider;
import com.airtribe.ridewise.util.IdGenerator;

import java.util.ArrayList;
import java.util.List;

public class RiderService implements RiderLookup {
    private final List<Rider> riders = new ArrayList<>();

    public Rider registerRider(String name, Location location) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Rider name cannot be empty.");
        }
        Rider rider = new Rider(IdGenerator.nextRiderId(), name.trim(), location);
        riders.add(rider);
        return rider;
    }

    @Override
    public Rider getRiderById(int id) {
        return riders.stream()
                .filter(rider -> rider.getId() == id)
                .findFirst()
                .orElseThrow(() -> new EntityNotFoundException("Rider " + id + " was not found."));
    }

    public List<Rider> listRiders() {
        return new ArrayList<>(riders);
    }
}
