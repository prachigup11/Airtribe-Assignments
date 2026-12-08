# Design Notes

## Why `ArrayList`?

Students, courses, and enrollments are held in `ArrayList` instances inside their services. Their sizes can change as the administrator adds records, so an `ArrayList` is more convenient than a fixed-size array. Services own these collections and return list copies to avoid callers directly changing the stored collection.

## Where are static members used?

`IdGenerator` stores static counters and exposes static methods to assign IDs. A single counter per entity type is shared by calls to that helper, so the services don't need to coordinate separate counters. The utility class cannot be instantiated.

## Where is inheritance used?

`Student` extends `Person` to reuse the common ID, name, and email fields and accessors. Its constructor calls `super`, and it overrides `getDisplayName()` to specialize the inherited behavior. This is a small example of inheritance and runtime polymorphism; the application does not add a trainer hierarchy because it is not needed for the requested workflows.

## Separation of responsibilities

- Entity classes hold data and expose encapsulated accessors.
- Service classes own in-memory collections and perform management and enrollment operations.
- `Main` displays menus, reads console input, and reports service errors.
- Utility and exception packages hold shared validation, ID generation, and user-facing error types.

All data is in memory; no database, file persistence, concurrency, streams, or external libraries are required.
