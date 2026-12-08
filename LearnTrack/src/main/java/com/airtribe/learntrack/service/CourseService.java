package com.airtribe.learntrack.service;

import com.airtribe.learntrack.entity.Course;
import com.airtribe.learntrack.exception.EntityNotFoundException;
import com.airtribe.learntrack.util.IdGenerator;
import com.airtribe.learntrack.util.InputValidator;

import java.util.ArrayList;
import java.util.List;

public class CourseService {
    private final List<Course> courses = new ArrayList<>();

    public Course addCourse(String courseName, String description, int durationInWeeks) {
        Course course = new Course(IdGenerator.getNextCourseId(),
                InputValidator.requireText(courseName, "Course name"),
                InputValidator.requireText(description, "Description"),
                InputValidator.requirePositive(durationInWeeks, "Duration"));
        courses.add(course);
        return course;
    }

    public Course findCourseById(int id) {
        return courses.stream()
                .filter(course -> course.getId() == id)
                .findFirst()
                .orElseThrow(() -> new EntityNotFoundException("Course " + id + " was not found."));
    }

    public List<Course> listCourses() {
        return new ArrayList<>(courses);
    }

    public void setCourseActive(int id, boolean active) {
        findCourseById(id).setActive(active);
    }
}
