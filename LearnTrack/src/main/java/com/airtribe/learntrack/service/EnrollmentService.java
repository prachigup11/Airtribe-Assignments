package com.airtribe.learntrack.service;

import com.airtribe.learntrack.entity.Course;
import com.airtribe.learntrack.entity.Enrollment;
import com.airtribe.learntrack.entity.Student;
import com.airtribe.learntrack.exception.EntityNotFoundException;
import com.airtribe.learntrack.exception.InvalidInputException;
import com.airtribe.learntrack.util.IdGenerator;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

public class EnrollmentService {
    private final StudentService studentService;
    private final CourseService courseService;
    private final List<Enrollment> enrollments = new ArrayList<>();

    public EnrollmentService(StudentService studentService, CourseService courseService) {
        this.studentService = studentService;
        this.courseService = courseService;
    }

    public Enrollment enrollStudent(int studentId, int courseId) {
        Student student = studentService.findStudentById(studentId);
        Course course = courseService.findCourseById(courseId);
        if (!student.isActive()) {
            throw new InvalidInputException("Inactive students cannot be enrolled.");
        }
        if (!course.isActive()) {
            throw new InvalidInputException("Inactive courses cannot accept enrollments.");
        }
        for (Enrollment enrollment : enrollments) {
            if (enrollment.getStudentId() == studentId
                    && enrollment.getCourseId() == courseId
                    && Enrollment.ACTIVE.equals(enrollment.getStatus())) {
                throw new InvalidInputException("Student already has an active enrollment in this course.");
            }
        }
        Enrollment enrollment = new Enrollment(IdGenerator.getNextEnrollmentId(),
                studentId, courseId, LocalDate.now(), Enrollment.ACTIVE);
        enrollments.add(enrollment);
        return enrollment;
    }

    public List<Enrollment> listEnrollmentsForStudent(int studentId) {
        studentService.findStudentById(studentId);
        List<Enrollment> result = new ArrayList<>();
        for (Enrollment enrollment : enrollments) {
            if (enrollment.getStudentId() == studentId) {
                result.add(enrollment);
            }
        }
        return result;
    }

    public List<Enrollment> listEnrollments() {
        return new ArrayList<>(enrollments);
    }

    public void completeEnrollment(int enrollmentId) {
        updateEnrollmentStatus(enrollmentId, Enrollment.COMPLETED);
    }

    public void cancelEnrollment(int enrollmentId) {
        updateEnrollmentStatus(enrollmentId, Enrollment.CANCELLED);
    }

    private void updateEnrollmentStatus(int enrollmentId, String status) {
        for (Enrollment enrollment : enrollments) {
            if (enrollment.getId() == enrollmentId) {
                if (!Enrollment.ACTIVE.equals(enrollment.getStatus())) {
                    throw new InvalidInputException("Only active enrollments can be updated.");
                }
                enrollment.setStatus(status);
                return;
            }
        }
        throw new EntityNotFoundException("Enrollment " + enrollmentId + " was not found.");
    }
}
