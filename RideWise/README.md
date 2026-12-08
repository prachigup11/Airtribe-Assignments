# RideWise

RideWise is a modular, in-memory ride-sharing console application written in Java 17. Riders can request trips, available drivers are selected through an interchangeable matching strategy, and completed rides produce fare receipts through an interchangeable pricing strategy.

## Features

- Register riders and drivers; view available drivers.
- Request rides, assign or reassign a driver, complete rides, and view ride status.
- Cancel requested or assigned rides through the service API.
- Select nearest-driver or least-active-driver matching. Least-active matching selects the available driver with the fewest previously assigned rides.
- Select default or peak-hour fare calculation.
- Validate console input and report missing records or invalid operations without crashing.

## Run

From the `RideWise` directory:

```bash
mvn compile
mvn exec:java
```

Default strategies are nearest driver and default fare. Strategies are injected into `RideService`; select the alternate implementations at launch:

```bash
mvn exec:java -Dexec.args="least-active peak"
```

Direct JDK compilation is also supported:

```bash
mkdir -p out
find src/main/java -name "*.java" -print0 | xargs -0 javac -d out
java -cp out com.airtribe.ridewise.ui.Main
```

Data is held in memory and resets when the process exits. Locations are latitude/longitude coordinates. Nearest-driver matching compares great-circle distance, and fare distance is entered in kilometers.

## Design and class diagram

`RideService` depends on `RideMatchingStrategy` and `FareStrategy` interfaces. `NearestDriverStrategy` and `LeastActiveDriverStrategy` are interchangeable matchers; `DefaultFareStrategy` and `PeakHourFareStrategy` are interchangeable fare implementations. Fare rates are respectively 8, 12, and 18 per km for BIKE, AUTO, and CAR, plus a base fare of 30. Peak-hour pricing multiplies the calculated fare by 1.5.

```text
Main ──► RiderService ──manages──► Rider
  │
  ├────► DriverService ─manages──► Driver ──has──► VehicleType
  │
  └────► RideService ──manages──► Ride ──has──► RideStatus
               │                    │
               │                    ├── references Rider
               │                    ├── references Driver
               │                    └── completion produces FareReceipt
               ├── uses ──► RideMatchingStrategy
               │              ├── NearestDriverStrategy
               │              └── LeastActiveDriverStrategy
               └── uses ──► FareStrategy
                              ├── DefaultFareStrategy
                              └── PeakHourFareStrategy
```

### SOLID and design principles

- **SRP:** models represent domain data; services manage rider, driver, and ride workflows; strategies handle matching and fares.
- **OCP / LSP:** new strategies can implement the small interfaces and be substituted without changing the ride lifecycle.
- **ISP / DIP:** matching, fare, rider lookup, and driver availability contracts are focused; `RideService` depends on interfaces rather than concrete collaborators.
- **DRY / KISS:** one assignment path and a small set of explicit entities keep the MVP readable.
- **Law of Demeter:** services coordinate directly with their injected collaborators; the console delegates operations to services.
- **YAGNI:** no persistence, networking, dispatch concurrency, or external dependencies are included.
