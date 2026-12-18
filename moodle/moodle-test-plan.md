# Moodle LMS Comprehensive Test Plan

## Application Overview

The Moodle application is a Learning Management System (LMS) integration within the Crucible cybersecurity training platform. It provides course management, student enrollment, content delivery, assessment tools, and grading functionality. Running on port 8081, this Moodle instance includes custom plugins for integration with other Crucible services (Player, TopoMojo). This test plan covers authentication flows, course administration, student participation, content management, assessment and grading, user management, Crucible-specific integrations, and comprehensive error handling scenarios.

## Test Scenarios

### 1. Authentication and Authorization

**Seed:** `tests/seed.setup.ts`

#### 1.1. Successful Login with Valid Credentials

**File:** `tests/moodle/authentication/successful-login.spec.ts`

**Steps:**
  1. Navigate to Moodle at http://localhost:8081
    - expect: Moodle home page loads successfully
    - expect: Login link or login form is visible
  2. Click on 'Log in' link if present
    - expect: Login form is displayed with username and password fields
  3. Enter valid username 'admin' in the username field
    - expect: Username field accepts input
  4. Enter valid password 'admin' in the password field
    - expect: Password field accepts input and masks the password
  5. Click the 'Log in' button
    - expect: User is authenticated successfully
    - expect: Dashboard or course page is displayed
    - expect: User menu shows logged-in user name
    - expect: Logout option is available

#### 1.2. Failed Login with Invalid Credentials

**File:** `tests/moodle/authentication/failed-login-invalid-credentials.spec.ts`

**Steps:**
  1. Navigate to Moodle at http://localhost:8081
    - expect: Moodle home page loads successfully
  2. Navigate to login page
    - expect: Login form is displayed
  3. Enter invalid username 'wronguser' in the username field
    - expect: Username field accepts input
  4. Enter invalid password 'wrongpass' in the password field
    - expect: Password field accepts input
  5. Click the 'Log in' button
    - expect: Authentication fails
    - expect: Error message is displayed: 'Invalid login, please try again'
    - expect: User remains on login page

#### 1.3. Failed Login with Empty Credentials

**File:** `tests/moodle/authentication/failed-login-empty-credentials.spec.ts`

**Steps:**
  1. Navigate to Moodle login page
    - expect: Login form is displayed
  2. Leave username field empty
    - expect: Username field is empty
  3. Leave password field empty
    - expect: Password field is empty
  4. Click the 'Log in' button
    - expect: Validation error appears
    - expect: Error message indicates required fields
    - expect: User cannot proceed without credentials

#### 1.4. Session Persistence After Refresh

**File:** `tests/moodle/authentication/session-persistence.spec.ts`

**Steps:**
  1. Log in with valid credentials (admin/admin)
    - expect: User is successfully authenticated
    - expect: Dashboard is displayed
  2. Refresh the browser page
    - expect: User remains authenticated
    - expect: Dashboard loads without redirecting to login
    - expect: User session is maintained

#### 1.5. Logout Functionality

**File:** `tests/moodle/authentication/logout.spec.ts`

**Steps:**
  1. Log in with valid credentials (admin/admin)
    - expect: User is successfully authenticated
  2. Click on user menu in top right corner
    - expect: User menu dropdown opens
  3. Click 'Log out' option
    - expect: User is logged out
    - expect: User is redirected to home page or login page
    - expect: Login link is visible again
  4. Attempt to navigate to a protected route (e.g., dashboard)
    - expect: User is redirected to login page
    - expect: Protected content is not accessible

#### 1.6. Role-Based Access Control - Admin

**File:** `tests/moodle/authentication/rbac-admin.spec.ts`

**Steps:**
  1. Log in with admin credentials
    - expect: User is successfully authenticated as admin
  2. Navigate to Site administration
    - expect: Site administration menu is accessible
    - expect: Admin options are visible (Users, Courses, Plugins, etc.)
  3. Verify admin can access user management
    - expect: User management page loads successfully
    - expect: Options to add, edit, delete users are available

#### 1.7. Role-Based Access Control - Teacher

**File:** `tests/moodle/authentication/rbac-teacher.spec.ts`

**Steps:**
  1. Log in with teacher credentials
    - expect: User is successfully authenticated as teacher
  2. Navigate to assigned course
    - expect: Course page loads
    - expect: Edit mode toggle is available
  3. Turn editing on
    - expect: Edit controls appear
    - expect: Options to add activities and resources are visible
  4. Attempt to access site administration
    - expect: Site administration is not accessible
    - expect: Access denied or option not visible

#### 1.8. Role-Based Access Control - Student

**File:** `tests/moodle/authentication/rbac-student.spec.ts`

**Steps:**
  1. Log in with student credentials
    - expect: User is successfully authenticated as student
  2. Navigate to enrolled course
    - expect: Course page loads
    - expect: Course content is visible
    - expect: Edit mode toggle is NOT available
  3. Attempt to access grading area
    - expect: Grading area is not accessible
    - expect: Access denied or option not visible
  4. Verify student can view and submit activities
    - expect: Activities are viewable
    - expect: Submission forms are accessible where appropriate

### 2. Course Management

**Seed:** `tests/seed.setup.ts`

#### 2.1. Create New Course - Basic Information

**File:** `tests/moodle/courses/create-course-basic.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Courses > Add a new course
    - expect: Course creation form is displayed
  3. Enter course full name 'Cybersecurity Fundamentals 101'
    - expect: Full name field accepts input
  4. Enter course short name 'CS101'
    - expect: Short name field accepts input
  5. Select course category
    - expect: Category dropdown shows available categories
  6. Set course start date
    - expect: Date picker allows date selection
  7. Click 'Save and display' button
    - expect: Course is created successfully
    - expect: Confirmation message appears
    - expect: User is redirected to new course page
    - expect: Course name is displayed correctly

#### 2.2. Create New Course - Validation Errors

**File:** `tests/moodle/courses/create-course-validation.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to course creation form
    - expect: Course creation form is displayed
  3. Leave full name field empty
    - expect: Full name field is empty
  4. Leave short name field empty
    - expect: Short name field is empty
  5. Click 'Save and display' button
    - expect: Validation errors appear
    - expect: Error message indicates required fields
    - expect: Course is not created
    - expect: Form remains on same page with error highlights

#### 2.3. Edit Existing Course

**File:** `tests/moodle/courses/edit-course.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to an existing course
    - expect: Course page is displayed
  3. Click on course settings gear icon or 'Edit settings'
    - expect: Course settings form is displayed with current values
  4. Modify course full name to 'Cybersecurity Fundamentals 101 - Updated'
    - expect: Full name field is updated
  5. Modify course description
    - expect: Description editor accepts changes
  6. Click 'Save and display' button
    - expect: Changes are saved successfully
    - expect: Confirmation message appears
    - expect: Course page shows updated information

#### 2.4. Delete Course

**File:** `tests/moodle/courses/delete-course.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Courses > Manage courses and categories
    - expect: Course management page is displayed
  3. Find test course and click delete icon
    - expect: Confirmation dialog appears asking to confirm deletion
  4. Confirm deletion
    - expect: Course is deleted successfully
    - expect: Confirmation message appears
    - expect: Course no longer appears in course list

#### 2.5. Course Categories Management

**File:** `tests/moodle/courses/manage-categories.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Courses > Manage courses and categories
    - expect: Category management interface is displayed
  3. Click 'Create new category'
    - expect: Category creation form appears
  4. Enter category name 'Cybersecurity Training'
    - expect: Category name field accepts input
  5. Save the new category
    - expect: Category is created successfully
    - expect: New category appears in category list
  6. Move an existing course to the new category
    - expect: Course is moved successfully
    - expect: Course appears under the new category

#### 2.6. Course Visibility Settings

**File:** `tests/moodle/courses/course-visibility.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to course settings
    - expect: Course settings form is displayed
  3. Change course visibility to 'Hide'
    - expect: Visibility dropdown shows 'Hide' option
  4. Save settings
    - expect: Course is hidden successfully
    - expect: Course appears dimmed or with hidden indicator in course list
  5. Log out and log in as student
    - expect: Student cannot see the hidden course in their course list

#### 2.7. Bulk Course Operations

**File:** `tests/moodle/courses/bulk-operations.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to course management page
    - expect: Course list is displayed with checkboxes
  3. Select multiple courses using checkboxes
    - expect: Multiple courses are selected
  4. Select bulk action (e.g., Move to category, Change visibility)
    - expect: Bulk action menu appears with options
  5. Execute bulk action
    - expect: Action is applied to all selected courses
    - expect: Confirmation message appears
    - expect: Changes are reflected in course list

### 3. Student Enrollment

**Seed:** `tests/seed.setup.ts`

#### 3.1. Manual Enrollment - Add Student to Course

**File:** `tests/moodle/enrollment/manual-enroll-student.spec.ts`

**Steps:**
  1. Log in as admin or teacher
    - expect: User is successfully authenticated
  2. Navigate to course and click 'Participants'
    - expect: Participants page is displayed
  3. Click 'Enrol users' button
    - expect: Enrollment dialog appears with user search
  4. Search for user by name or email
    - expect: Search results show matching users
  5. Select user and assign 'Student' role
    - expect: User is added to enrollment list with Student role
  6. Click 'Enrol' or save button
    - expect: User is enrolled successfully
    - expect: User appears in participants list
    - expect: Confirmation message appears

#### 3.2. Manual Enrollment - Add Teacher to Course

**File:** `tests/moodle/enrollment/manual-enroll-teacher.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to course participants page
    - expect: Participants page is displayed
  3. Click 'Enrol users' button
    - expect: Enrollment dialog appears
  4. Search for user and select 'Teacher' role
    - expect: User is added with Teacher role
  5. Complete enrollment
    - expect: User is enrolled as teacher
    - expect: User appears in participants list with Teacher badge/label

#### 3.3. Self-Enrollment

**File:** `tests/moodle/enrollment/self-enrollment.spec.ts`

**Steps:**
  1. Log in as admin and enable self-enrollment for a course
    - expect: Self-enrollment plugin is enabled
    - expect: Enrollment key is set (optional)
  2. Log out and log in as student
    - expect: Student is authenticated
  3. Browse to course page
    - expect: Course page shows 'Enrol me' button
  4. Click 'Enrol me' button
    - expect: Enrollment form appears (with enrollment key field if required)
  5. Enter enrollment key if required
    - expect: Enrollment key field accepts input
  6. Submit enrollment
    - expect: Student is enrolled successfully
    - expect: Course content becomes accessible
    - expect: Confirmation message appears

#### 3.4. Unenroll Student from Course

**File:** `tests/moodle/enrollment/unenroll-student.spec.ts`

**Steps:**
  1. Log in as admin or teacher
    - expect: User is successfully authenticated
  2. Navigate to course participants page
    - expect: Participants list is displayed
  3. Find enrolled student in list
    - expect: Student appears in participants list
  4. Click unenroll icon or action for the student
    - expect: Confirmation dialog appears
  5. Confirm unenrollment
    - expect: Student is unenrolled successfully
    - expect: Student is removed from participants list
    - expect: Confirmation message appears

#### 3.5. Change Student Role in Course

**File:** `tests/moodle/enrollment/change-role.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to course participants page
    - expect: Participants list is displayed
  3. Find enrolled student and access role editing
    - expect: Role editing options are available
  4. Change role from 'Student' to 'Teacher'
    - expect: Role dropdown shows available roles
  5. Save role change
    - expect: Role is updated successfully
    - expect: User now shows Teacher role in participants list
    - expect: User gains teacher permissions

#### 3.6. Bulk Enrollment via CSV

**File:** `tests/moodle/enrollment/bulk-enroll-csv.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Users > Upload users
    - expect: Upload users page is displayed
  3. Prepare CSV file with user data (username, email, firstname, lastname, course1)
    - expect: CSV file is formatted correctly
  4. Upload CSV file
    - expect: File upload succeeds
    - expect: Preview of users to be created/enrolled is shown
  5. Confirm upload
    - expect: Users are created/updated successfully
    - expect: Users are enrolled in specified courses
    - expect: Summary report shows successful enrollments

### 4. Content Management - Activities and Resources

**Seed:** `tests/seed.setup.ts`

#### 4.1. Add Assignment Activity

**File:** `tests/moodle/content/add-assignment.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and turn editing on
    - expect: Edit mode is enabled
    - expect: Add activity buttons appear
  3. Click 'Add an activity or resource' in a section
    - expect: Activity chooser dialog appears
  4. Select 'Assignment' activity
    - expect: Assignment configuration form is displayed
  5. Enter assignment name 'Lab 1: Network Security Analysis'
    - expect: Assignment name field accepts input
  6. Enter assignment description in rich text editor
    - expect: Description editor accepts formatted text
  7. Set due date and cut-off date
    - expect: Date fields accept date selections
  8. Configure submission types (File submissions, Online text)
    - expect: Submission type options are selectable
  9. Set maximum grade
    - expect: Grade field accepts numeric input
  10. Save assignment
    - expect: Assignment is created successfully
    - expect: Assignment appears in course section
    - expect: Confirmation message appears

#### 4.2. Add Quiz Activity

**File:** `tests/moodle/content/add-quiz.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Add new Quiz activity
    - expect: Quiz configuration form is displayed
  4. Enter quiz name 'Module 1 Assessment'
    - expect: Quiz name field accepts input
  5. Configure quiz timing (open/close dates, time limit)
    - expect: Timing fields accept date and time selections
  6. Set grade and attempts allowed
    - expect: Grade and attempts fields accept input
  7. Save quiz
    - expect: Quiz is created successfully
    - expect: Quiz appears in course
  8. Click on quiz to add questions
    - expect: Quiz editing interface loads
    - expect: Add question options are available

#### 4.3. Add Forum Activity

**File:** `tests/moodle/content/add-forum.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Add new Forum activity
    - expect: Forum configuration form is displayed
  4. Enter forum name 'General Discussion'
    - expect: Forum name field accepts input
  5. Enter forum description
    - expect: Description editor accepts text
  6. Select forum type (Standard forum, Q&A forum, etc.)
    - expect: Forum type dropdown shows options
  7. Save forum
    - expect: Forum is created successfully
    - expect: Forum appears in course section

#### 4.4. Add File Resource

**File:** `tests/moodle/content/add-file-resource.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Click 'Add an activity or resource'
    - expect: Activity chooser appears
  4. Select 'File' resource
    - expect: File resource configuration form is displayed
  5. Enter file name 'Course Syllabus'
    - expect: Name field accepts input
  6. Click 'Choose a file' to upload
    - expect: File picker dialog appears
  7. Upload a PDF file
    - expect: File uploads successfully
    - expect: File name appears in form
  8. Save resource
    - expect: File resource is created successfully
    - expect: File appears as downloadable resource in course

#### 4.5. Add URL Resource

**File:** `tests/moodle/content/add-url-resource.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Add new URL resource
    - expect: URL resource configuration form is displayed
  4. Enter resource name 'NIST Cybersecurity Framework'
    - expect: Name field accepts input
  5. Enter external URL 'https://www.nist.gov/cyberframework'
    - expect: URL field accepts valid URL
  6. Select display option (Open, Embed, etc.)
    - expect: Display options are selectable
  7. Save resource
    - expect: URL resource is created successfully
    - expect: Resource link appears in course

#### 4.6. Add Page Resource

**File:** `tests/moodle/content/add-page-resource.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Add new Page resource
    - expect: Page resource configuration form is displayed
  4. Enter page name 'Week 1: Introduction'
    - expect: Name field accepts input
  5. Enter page content using rich text editor with formatting (bold, lists, images)
    - expect: Editor accepts formatted content
    - expect: Formatting toolbar works correctly
  6. Save page
    - expect: Page is created successfully
    - expect: Page appears in course with formatted content

#### 4.7. Edit Activity Settings

**File:** `tests/moodle/content/edit-activity.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course with existing activity
    - expect: Course page shows activities
  3. Enable editing mode
    - expect: Edit controls appear next to activities
  4. Click edit icon (gear) for an activity
    - expect: Activity settings form is displayed with current values
  5. Modify activity name and description
    - expect: Fields accept changes
  6. Save changes
    - expect: Changes are saved successfully
    - expect: Updated activity name appears in course
    - expect: Confirmation message appears

#### 4.8. Delete Activity

**File:** `tests/moodle/content/delete-activity.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Click delete icon for an activity
    - expect: Confirmation dialog appears
  4. Confirm deletion
    - expect: Activity is deleted successfully
    - expect: Activity is removed from course
    - expect: Confirmation message appears

#### 4.9. Duplicate Activity

**File:** `tests/moodle/content/duplicate-activity.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Click duplicate icon for an activity
    - expect: Activity is duplicated
    - expect: Copy appears below original with '(copy)' suffix
  4. Edit duplicated activity to modify settings
    - expect: Duplicate can be edited independently
    - expect: Changes don't affect original

#### 4.10. Move Activity Between Sections

**File:** `tests/moodle/content/move-activity.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Drag activity from one section to another
    - expect: Activity moves to new section
    - expect: Drag and drop works smoothly
  4. Alternatively, use move icon to relocate activity
    - expect: Move mode is activated
    - expect: Section indicators show where activity can be moved
  5. Complete move operation
    - expect: Activity appears in new location
    - expect: Course structure is updated

#### 4.11. Hide/Show Activity

**File:** `tests/moodle/content/hide-show-activity.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and enable editing
    - expect: Edit mode is enabled
  3. Click hide/eye icon for an activity
    - expect: Activity is hidden
    - expect: Activity appears dimmed or with hidden indicator
  4. Log in as student and view course
    - expect: Hidden activity is not visible to student
  5. Log back in as teacher and unhide activity
    - expect: Activity becomes visible again

### 5. Assessment and Grading

**Seed:** `tests/seed.setup.ts`

#### 5.1. Student Submits Assignment

**File:** `tests/moodle/grading/student-submit-assignment.spec.ts`

**Steps:**
  1. Log in as student enrolled in course
    - expect: Student is successfully authenticated
  2. Navigate to course and find assignment
    - expect: Assignment is visible in course
  3. Click on assignment
    - expect: Assignment details page loads
    - expect: Submission form is available
    - expect: Due date is displayed
  4. Upload a file for submission
    - expect: File upload field accepts file
    - expect: Uploaded file appears in submission area
  5. Click 'Submit assignment' button
    - expect: Confirmation dialog appears
  6. Confirm submission
    - expect: Assignment is submitted successfully
    - expect: Submission status shows 'Submitted for grading'
    - expect: Submission date/time is displayed
    - expect: Confirmation message appears

#### 5.2. Student Submits Online Text Assignment

**File:** `tests/moodle/grading/student-submit-online-text.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is successfully authenticated
  2. Navigate to assignment with online text submission
    - expect: Assignment details page loads
  3. Enter text response in online text editor
    - expect: Text editor accepts input
    - expect: Formatting tools work
  4. Submit assignment
    - expect: Text submission is saved
    - expect: Submission status updates
    - expect: Confirmation appears

#### 5.3. Teacher Grades Assignment

**File:** `tests/moodle/grading/teacher-grade-assignment.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to assignment activity
    - expect: Assignment page loads
  3. Click 'View all submissions' or grading interface
    - expect: Grading table shows all student submissions
    - expect: Submission status for each student is visible
  4. Click on a student submission to grade
    - expect: Grading panel opens
    - expect: Submitted files/text are viewable
  5. Enter grade value (e.g., 85/100)
    - expect: Grade field accepts numeric input
  6. Enter feedback comments
    - expect: Feedback editor accepts text
  7. Save grade
    - expect: Grade is saved successfully
    - expect: Student submission status updates to 'Graded'
    - expect: Confirmation message appears

#### 5.4. View Gradebook

**File:** `tests/moodle/grading/view-gradebook.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to course and click 'Grades' in navigation or settings
    - expect: Gradebook is displayed
    - expect: Table shows students in rows and grade items in columns
  3. Verify grades are displayed correctly for graded assignments
    - expect: Grades appear in appropriate cells
    - expect: Totals/averages are calculated
  4. Click on a grade cell to edit inline
    - expect: Grade editing is possible
    - expect: Changes save automatically or with save button

#### 5.5. Student Views Their Grades

**File:** `tests/moodle/grading/student-view-grades.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is successfully authenticated
  2. Navigate to course and click 'Grades'
    - expect: Student's grade view is displayed
    - expect: Only student's own grades are visible
  3. Verify graded items appear with scores
    - expect: Grades for completed assignments are shown
    - expect: Course total/percentage is calculated
  4. Click on a graded item to view feedback
    - expect: Feedback comments from teacher are visible

#### 5.6. Export Grades

**File:** `tests/moodle/grading/export-grades.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to gradebook
    - expect: Gradebook is displayed
  3. Click on 'Export' tab or export option
    - expect: Export options are displayed (Excel, CSV, etc.)
  4. Select Excel spreadsheet format
    - expect: Export configuration options appear
  5. Click 'Download' or 'Submit'
    - expect: Excel file downloads successfully
    - expect: File contains grade data with student names and scores

#### 5.7. Quiz - Student Takes Quiz

**File:** `tests/moodle/grading/student-take-quiz.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is successfully authenticated
  2. Navigate to quiz activity
    - expect: Quiz information page is displayed
    - expect: Start attempt button is available
  3. Click 'Attempt quiz now' button
    - expect: Confirmation dialog may appear
    - expect: Quiz begins with first question
  4. Answer multiple choice question
    - expect: Radio buttons or checkboxes are selectable
    - expect: Selected answer is highlighted
  5. Navigate to next question
    - expect: Next question loads
    - expect: Progress indicator updates
  6. Answer all questions and click 'Finish attempt'
    - expect: Summary page shows all answers
  7. Click 'Submit all and finish'
    - expect: Quiz is submitted
    - expect: Grade is calculated and displayed (if immediate feedback)
    - expect: Submission confirmation appears

#### 5.8. Quiz - Review Attempt

**File:** `tests/moodle/grading/quiz-review-attempt.spec.ts`

**Steps:**
  1. Student completes quiz
    - expect: Quiz submission is complete
  2. Click 'Review' or return to quiz page
    - expect: Review page shows all questions with student answers
    - expect: Correct answers are indicated (if enabled)
    - expect: Feedback for each question appears
  3. Navigate through review pages
    - expect: All questions and feedback are accessible

#### 5.9. Quiz - Manual Grading of Essay Questions

**File:** `tests/moodle/grading/quiz-manual-grade-essay.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is successfully authenticated
  2. Navigate to quiz with essay questions
    - expect: Quiz page loads
  3. Click 'Manual grading' or similar option
    - expect: List of students requiring manual grading appears
  4. Select essay question to grade
    - expect: Grading interface shows student essay responses
  5. Enter grade and feedback for each essay
    - expect: Grade and comment fields accept input
  6. Save grades
    - expect: Grades are saved
    - expect: Quiz totals are recalculated
    - expect: Students can see updated grades

### 6. User Management

**Seed:** `tests/seed.setup.ts`

#### 6.1. Create New User Account

**File:** `tests/moodle/users/create-user.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Users > Accounts > Add a new user
    - expect: User creation form is displayed
  3. Enter username 'testuser001'
    - expect: Username field accepts input
  4. Enter password and confirm password
    - expect: Password fields accept input
    - expect: Password strength indicator appears
  5. Enter first name 'Test'
    - expect: First name field accepts input
  6. Enter last name 'User'
    - expect: Last name field accepts input
  7. Enter email address 'testuser001@example.com'
    - expect: Email field accepts valid email format
  8. Click 'Create user' button
    - expect: User is created successfully
    - expect: Confirmation message appears
    - expect: User profile page is displayed

#### 6.2. Create User - Validation Errors

**File:** `tests/moodle/users/create-user-validation.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to user creation form
    - expect: User creation form is displayed
  3. Leave required fields empty (username, password, email)
    - expect: Required fields are empty
  4. Click 'Create user'
    - expect: Validation errors appear
    - expect: Error messages indicate required fields
    - expect: User is not created
  5. Enter invalid email format 'notanemail'
    - expect: Email validation error appears
  6. Enter username that already exists
    - expect: Error message indicates username is already taken

#### 6.3. Edit User Profile

**File:** `tests/moodle/users/edit-user.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Users > Accounts > Browse list of users
    - expect: User list is displayed
  3. Search for and select a user
    - expect: User profile page loads
  4. Click 'Edit profile' icon or button
    - expect: User profile editing form is displayed with current values
  5. Modify user information (email, first name, last name)
    - expect: Fields accept changes
  6. Save changes
    - expect: Changes are saved successfully
    - expect: Updated information appears in profile
    - expect: Confirmation message appears

#### 6.4. Delete User Account

**File:** `tests/moodle/users/delete-user.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to user management page
    - expect: User list is displayed
  3. Find test user and click delete icon
    - expect: Confirmation dialog appears with warning about consequences
  4. Confirm deletion
    - expect: User is deleted successfully
    - expect: User no longer appears in user list
    - expect: Confirmation message appears

#### 6.5. Assign System Role to User

**File:** `tests/moodle/users/assign-system-role.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to Site administration > Users > Permissions > Assign system roles
    - expect: System roles list is displayed
  3. Select a role (e.g., Course Creator)
    - expect: Role assignment page opens showing currently assigned users
  4. Search for and select user to assign role
    - expect: User appears in potential users list
  5. Add user to role
    - expect: User is assigned role successfully
    - expect: User appears in assigned users list
  6. Log in as that user and verify new permissions
    - expect: User can now create courses (or perform role-specific actions)

#### 6.6. Reset User Password

**File:** `tests/moodle/users/reset-password.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to user profile
    - expect: User profile is displayed
  3. Look for password reset or change password option
    - expect: Password change form appears
  4. Enter new password and confirm
    - expect: Password fields accept input
  5. Save new password
    - expect: Password is updated successfully
    - expect: Confirmation message appears
  6. Log out and log in as that user with new password
    - expect: Login succeeds with new password

#### 6.7. Suspend User Account

**File:** `tests/moodle/users/suspend-user.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is successfully authenticated
  2. Navigate to user profile
    - expect: User profile is displayed
  3. Edit user profile to suspend account
    - expect: Suspension option is available
  4. Set account status to suspended
    - expect: Account suspension is saved
  5. Attempt to log in as suspended user
    - expect: Login fails
    - expect: Error message indicates account is suspended

### 7. Crucible Integration Features

**Seed:** `tests/seed.setup.ts`

#### 7.1. Verify Keycloak SSO Integration

**File:** `tests/moodle/integration/keycloak-sso.spec.ts`

**Steps:**
  1. Clear browser cookies and storage
    - expect: Session is cleared
  2. Navigate to Moodle at http://localhost:8081
    - expect: Moodle loads
  3. Click login link if authentication is required
    - expect: User is redirected to Keycloak login at https://localhost:8443
  4. Enter Keycloak credentials
    - expect: Keycloak authentication succeeds
  5. Verify redirect back to Moodle
    - expect: User is redirected back to Moodle
    - expect: User is logged into Moodle automatically
    - expect: User profile shows Keycloak-sourced information

#### 7.2. Verify xAPI/LRS Integration

**File:** `tests/moodle/integration/xapi-lrs.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Complete a trackable activity (view content, submit assignment, complete quiz)
    - expect: Activity is completed successfully
  3. Check LRsql service at http://localhost:9274 for xAPI statements
    - expect: xAPI statements are recorded
    - expect: Statements contain correct actor, verb, and object data
    - expect: Moodle activities generate corresponding xAPI events

#### 7.3. TopoMojo Activity - Create and Configure

**File:** `tests/moodle/integration/topomojo-activity-create.spec.ts`

**Steps:**
  1. Log in as teacher in Moodle
    - expect: Teacher is authenticated
  2. Navigate to a course and turn editing on
    - expect: Add activity options appear
  3. Click Add activity and select TopoMojo
    - expect: TopoMojo activity settings form appears
  4. Configure TopoMojo activity:
    - Enter activity name
    - Select TopoMojo Workspace from dropdown
    - Select Variant mode (Random, Variant 1, Variant 2, etc.)
    - Choose Question behaviour (Interactive, Deferred feedback, etc.)
    - expect: All fields accept input
  5. Save and display
    - expect: TopoMojo activity page loads
    - expect: Activity shows Launch Lab button
    - expect: Questions are imported from TopoMojo workspace

#### 7.4. TopoMojo Activity - Student Attempt Flow

**File:** `tests/moodle/integration/topomojo-student-attempt.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Navigate to course with TopoMojo activity
    - expect: TopoMojo activity link is visible
  3. Click TopoMojo activity
    - expect: Activity intro page loads
    - expect: Launch Lab button is available
  4. Click Launch Lab
    - expect: Gamespace deployment starts
    - expect: Challenge page loads with questions
  5. Answer questions and click Check (if interactive mode)
    - expect: Immediate feedback is shown
    - expect: Penalty is applied for wrong answers
    - expect: Current Score box updates
  6. Click Submit Quiz
    - expect: Attempt is finalized
    - expect: Final grade is recorded
    - expect: Review Attempt page shows all questions and scores

#### 7.5. TopoMojo Activity - Question Import and Sync

**File:** `tests/moodle/integration/topomojo-question-sync.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is authenticated
  2. Access TopoMojo activity and click Questions tab
    - expect: Questions imported from TopoMojo workspace are listed
    - expect: Question text matches TopoMojo challenge
    - expect: Weight (defaultmark) matches TopoMojo weight field
    - expect: Penalty matches TopoMojo penalty field
  3. Make changes to questions in TopoMojo challenge editor (external)
    - expect: Changes do NOT sync to Moodle if attempts exist
    - expect: Warning banner explains question freeze
  4. Delete all attempts
    - expect: Questions can be re-imported/synced
    - expect: New attempts use updated questions

#### 7.6. TopoMojo Activity - Penalty Calculation

**File:** `tests/moodle/integration/topomojo-penalty-weight.spec.ts`

**Steps:**
  1. Create TopoMojo activity with interactive behavior
    - expect: Activity configured with question penalty (e.g., 0.1 = 10%)
  2. Start attempt as student
    - expect: Questions load with Check buttons
  3. For a 1-point question with 0.1 penalty:
    - Submit wrong answer and click Check
    - expect: Mark shows 0.00 out of 1.00
    - Submit wrong answer again and click Check
    - expect: Mark still shows 0.00 out of 1.00
    - Submit correct answer and click Check
    - expect: Mark shows 0.80 out of 1.00 (penalty applied: 1 - 0.1×2)
  4. Verify Current Score box
    - expect: Shows cumulative score with penalties applied
  5. Submit quiz and check final grade
    - expect: Final grade matches sum of penalized question scores

#### 7.7. TopoMojo Activity - Exploration Mode

**File:** `tests/moodle/integration/topomojo-exploration-mode.spec.ts`

**Steps:**
  1. Create TopoMojo activity with endlab=0 setting
    - expect: Activity configured to keep gamespace active after quiz submission
  2. Student completes attempt and submits quiz
    - expect: Attempt state changes to finished
    - expect: Gamespace remains active (isActive=true)
  3. Student returns to activity
    - expect: Questions are displayed in read-only mode
    - expect: Score box shows final grade
    - expect: End Lab button is available
  4. Click End Lab
    - expect: Gamespace is destroyed
    - expect: Activity shows Launch Lab for new attempt (if allowed)

#### 7.8. TopoMojo Activity - Multiple Variants

**File:** `tests/moodle/integration/topomojo-variants.spec.ts`

**Steps:**
  1. Create TopoMojo activity with workspace containing multiple variants
    - Set Variant mode to "Random"
    - expect: Setting saved
  2. Multiple students start attempts
    - expect: Each student gets assigned a different variant
    - expect: Questions differ based on variant
  3. Teacher views Review Activity Attempts page
    - expect: Variant column shows which variant each student received
  4. Teacher changes Variant setting to specific variant (e.g., Variant 1)
    - expect: All new attempts use only that variant

#### 7.9. TopoMojo Activity - Scheduled Deployments

**File:** `tests/moodle/integration/topomojo-scheduled-deployment.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is authenticated
  2. Create TopoMojo activity with scheduled deployment settings
    - Set "Open the lab" date/time in future
    - Set "Close the lab" date/time after open time
    - expect: Settings saved
  3. As student, access activity before open time
    - expect: Launch Lab button is disabled or message shows "Not yet available"
    - expect: Deployment does not start
  4. Advance time to open period (or wait)
    - expect: Launch Lab button becomes available
    - expect: Students can start attempts
  5. Advance time past close time
    - expect: New attempts are blocked
    - expect: Message shows "Activity closed"

#### 7.10. TopoMojo Activity - Bulk Deployment Management

**File:** `tests/moodle/integration/topomojo-bulk-deployment.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is authenticated
  2. Navigate to TopoMojo activity and click "Manage Deployments"
    - expect: Deployment management page loads
    - expect: List of active gamespaces for all students is shown
  3. Select multiple active gamespaces
    - expect: Bulk action options appear (End Selected, etc.)
  4. Click "End Selected" to destroy multiple gamespaces
    - expect: Confirmation dialog appears
    - expect: Selected gamespaces are destroyed
    - expect: Success message confirms action
  5. Verify students' attempts are updated
    - expect: Gamespaces no longer active
    - expect: Students must Launch Lab again to continue

#### 7.11. TopoMojo Activity - Adding Normal Moodle Questions

**File:** `tests/moodle/integration/topomojo-add-moodle-questions.spec.ts`

**Steps:**
  1. Log in as teacher
    - expect: Teacher is authenticated
  2. Access TopoMojo activity and click Questions tab
    - expect: Questions imported from TopoMojo workspace are listed
  3. Click "Add" and select "a new question"
    - expect: Question type chooser appears
  4. Select standard Moodle question type (e.g., Multiple Choice)
    - expect: Question editing form loads
  5. Fill out question details and save
    - expect: New Moodle question is added to activity
    - expect: Question appears in list alongside TopoMojo questions
  6. Student starts attempt
    - expect: Both TopoMojo and Moodle questions appear
    - expect: All questions are graded correctly
    - expect: Final score includes both question types

#### 7.12. TopoMojo Activity - Question Sync After Challenge Update

**File:** `tests/moodle/integration/topomojo-question-resync.spec.ts`

**Steps:**
  1. Teacher creates TopoMojo activity
    - expect: Questions imported from workspace
  2. Student makes attempt
    - expect: Attempt recorded with current questions
  3. Teacher edits TopoMojo challenge in TopoMojo UI (external)
    - Change question text, answer, or penalty
    - expect: Changes saved in TopoMojo
  4. Teacher returns to Moodle Questions tab
    - expect: Warning banner shows questions are frozen due to attempts
    - expect: Questions do NOT auto-sync
  5. Teacher deletes all attempts
    - expect: Attempts removed from Review page
  6. Teacher clicks "Re-import Questions" or saves activity settings
    - expect: Questions sync with updated TopoMojo challenge
    - expect: New attempts use updated questions

#### 7.13. Course Linking with Player Views

**File:** `tests/moodle/integration/player-course-link.spec.ts`

**Steps:**
  1. Log in as admin in Moodle
    - expect: Admin is authenticated
  2. Check if mod_crucible plugin is installed
    - expect: Crucible activity appears in activity chooser
  3. Create Crucible activity with Player View ID
    - expect: View ID field accepts input
    - expect: Link is saved
  4. As student, access linked activity
    - expect: Activity launches Player view
    - expect: Integration works correctly

#### 7.14. Custom Moodle Plugin - Verify Installation

**File:** `tests/moodle/integration/custom-plugin-verify.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is authenticated
  2. Navigate to Site administration > Plugins > Plugins overview
    - expect: Plugin list is displayed
  3. Search for Crucible-specific plugins
    - expect: Custom plugins appear in list with version and status
  4. Verify plugin settings are accessible
    - expect: Plugin configuration pages load
    - expect: Crucible service URLs are configurable

#### 7.6. Debugging and Logging

**File:** `tests/moodle/integration/debug-logging.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is authenticated
  2. Navigate to Site administration > Development > Debugging
    - expect: Debugging settings page is displayed
  3. Verify debug level is set appropriately for development environment
    - expect: Debug messages setting shows 'DEVELOPER' or similar
  4. Generate an error or warning condition
    - expect: Debug messages appear on page or in logs
  5. Check Moodle logs at Site administration > Reports > Logs
    - expect: Activity logs show recent events
    - expect: Logs can be filtered by user, course, activity

#### 7.15. Applications Block - Site Role Mappings from Keycloak Groups

**File:** `moodle/tests/plugin-block-crucible-site-roles.spec.ts`

**Steps:**
  1. Create a top-level Keycloak group and a Keycloak user in it, and map the group to `manager` in `block_crucible/siterolemap`
    - expect: Setup succeeds
  2. Log in to Moodle as the user through Keycloak
    - expect: The user holds Manager at site level, owned by block_crucible
  3. As admin, open `/blocks/crucible/manage_rolemap.php?map=site`
    - expect: The mapping shows "Granted at site level"
    - expect: "Who holds manager at site level" lists the user
  4. Open Site administration > Users > Permissions > Assign system roles > Manager
    - expect: The user's entry under Existing users is disabled
    - expect: Forcing a Remove request leaves the grant in place
  5. Remove the user from the group in Keycloak and log in again within five minutes
    - expect: The site-level Manager grant is gone

### 8. Navigation and UI

**Seed:** `tests/seed.setup.ts`

#### 8.1. Main Navigation Menu

**File:** `tests/moodle/navigation/main-menu.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Verify main navigation menu is visible
    - expect: Navigation drawer or menu shows Dashboard, Site home, My courses
  3. Click on 'Dashboard'
    - expect: Dashboard page loads showing enrolled courses and timeline
  4. Click on 'My courses'
    - expect: Course list or dropdown shows enrolled courses
  5. Click on a course from list
    - expect: Course page loads with course content

#### 8.2. Breadcrumb Navigation

**File:** `tests/moodle/navigation/breadcrumbs.spec.ts`

**Steps:**
  1. Log in and navigate to a course activity
    - expect: Activity page is displayed
  2. Verify breadcrumb trail appears at top of page
    - expect: Breadcrumbs show path: Dashboard > Course > Activity
  3. Click on course name in breadcrumb
    - expect: User is navigated back to course page
  4. Click on Dashboard in breadcrumb
    - expect: User returns to dashboard

#### 8.3. Course Navigation Block

**File:** `tests/moodle/navigation/course-navigation-block.spec.ts`

**Steps:**
  1. Log in and navigate to a course
    - expect: Course page is displayed
  2. Verify course navigation block/drawer is visible
    - expect: Navigation shows course sections and activities
  3. Click on an activity in navigation
    - expect: User is taken directly to that activity
  4. Expand/collapse sections in navigation
    - expect: Sections expand to show activities or collapse to hide them

#### 8.4. User Menu Dropdown

**File:** `tests/moodle/navigation/user-menu.spec.ts`

**Steps:**
  1. Log in as any user
    - expect: User is authenticated
  2. Click on user avatar/name in top right corner
    - expect: User menu dropdown appears
  3. Verify menu options include Profile, Grades, Messages, Preferences, Log out
    - expect: All expected menu items are present
  4. Click on 'Profile'
    - expect: User profile page loads

#### 8.5. Search Functionality

**File:** `tests/moodle/navigation/search.spec.ts`

**Steps:**
  1. Log in as user
    - expect: User is authenticated
  2. Locate search box (typically in navigation or header)
    - expect: Search input field is visible
  3. Enter search term (e.g., course name or activity name)
    - expect: Search field accepts input
  4. Submit search
    - expect: Search results page loads
    - expect: Matching courses, activities, or content are displayed
  5. Click on a search result
    - expect: User is navigated to the selected item

#### 8.6. Mobile Responsive Layout

**File:** `tests/moodle/navigation/mobile-responsive.spec.ts`

**Steps:**
  1. Set browser viewport to mobile size (e.g., 375x667)
    - expect: Viewport is resized
  2. Navigate to Moodle home page
    - expect: Page layout adapts to mobile view
    - expect: Navigation menu becomes hamburger icon
  3. Click hamburger menu
    - expect: Navigation drawer slides in
  4. Navigate to a course
    - expect: Course content is readable and accessible on mobile
    - expect: No horizontal scrolling required

#### 8.7. Notifications Center

**File:** `tests/moodle/navigation/notifications.spec.ts`

**Steps:**
  1. Log in as user
    - expect: User is authenticated
  2. Click on notification bell icon (if present)
    - expect: Notifications popup or page appears
  3. Verify recent notifications are displayed
    - expect: List of notifications shows recent events (graded assignments, forum posts, etc.)
  4. Click on a notification
    - expect: User is navigated to related content
    - expect: Notification is marked as read

### 9. Error Handling and Edge Cases

**Seed:** `tests/seed.setup.ts`

#### 9.1. 404 Error - Invalid Course URL

**File:** `tests/moodle/errors/404-invalid-course.spec.ts`

**Steps:**
  1. Log in as user
    - expect: User is authenticated
  2. Navigate to invalid course URL (e.g., http://localhost:8081/course/view.php?id=99999)
    - expect: 404 error page is displayed
    - expect: Error message indicates course not found
    - expect: Navigation options to return to dashboard or home are available

#### 9.2. 403 Error - Unauthorized Access to Course

**File:** `tests/moodle/errors/403-unauthorized-course.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Attempt to access a course student is not enrolled in
    - expect: Access denied page is displayed
    - expect: Error message indicates enrollment is required
    - expect: Self-enrollment option appears if available

#### 9.3. File Upload - Size Limit Exceeded

**File:** `tests/moodle/errors/file-size-limit.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Navigate to assignment with file upload
    - expect: Assignment submission form is displayed
  3. Attempt to upload file larger than size limit
    - expect: Upload fails
    - expect: Error message indicates file is too large and shows size limit
    - expect: File is not uploaded

#### 9.4. File Upload - Invalid File Type

**File:** `tests/moodle/errors/file-type-invalid.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Navigate to assignment with restricted file types
    - expect: Assignment form specifies allowed file types
  3. Attempt to upload disallowed file type (e.g., .exe when only .pdf allowed)
    - expect: Upload fails or is rejected
    - expect: Error message indicates invalid file type

#### 9.5. Quiz - Time Limit Expiration

**File:** `tests/moodle/errors/quiz-time-limit-expired.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Start quiz with time limit
    - expect: Quiz begins
    - expect: Timer is visible showing remaining time
  3. Wait for time limit to expire (or simulate time passing)
    - expect: Quiz is auto-submitted when time expires
    - expect: Warning message appears before expiration
    - expect: Answers entered before expiration are saved

#### 9.6. Assignment - Submit After Due Date

**File:** `tests/moodle/errors/assignment-late-submission.spec.ts`

**Steps:**
  1. Log in as student
    - expect: Student is authenticated
  2. Navigate to assignment with past due date
    - expect: Assignment shows as overdue
    - expect: Due date is highlighted or marked
  3. Attempt to submit assignment
    - expect: Submission may be blocked OR allowed with late penalty indication
    - expect: Warning message about late submission appears

#### 9.7. Database Connection Error Handling

**File:** `tests/moodle/errors/database-error.spec.ts`

**Steps:**
  1. Simulate database connection issue (requires test environment control)
    - expect: Error page is displayed with user-friendly message
    - expect: Technical details are hidden from non-admin users
    - expect: Admin sees detailed error information

#### 9.8. Session Timeout

**File:** `tests/moodle/errors/session-timeout.spec.ts`

**Steps:**
  1. Log in as user
    - expect: User is authenticated
  2. Wait for session timeout period (or simulate timeout)
    - expect: Session expires
  3. Attempt to perform an action (e.g., submit form)
    - expect: User is redirected to login page
    - expect: Warning message about session expiration appears
    - expect: After re-login, user data is preserved if possible

#### 9.9. Form Validation - Special Characters

**File:** `tests/moodle/errors/form-validation-special-chars.spec.ts`

**Steps:**
  1. Log in as admin
    - expect: Admin is authenticated
  2. Navigate to user creation form
    - expect: Form is displayed
  3. Enter special characters in username field (e.g., <script>alert('xss')</script>)
    - expect: Validation rejects invalid characters OR special characters are properly escaped
    - expect: No script execution occurs
  4. Attempt to create user
    - expect: Security measures prevent XSS or injection
    - expect: Error message appears if invalid characters used

#### 9.10. Concurrent Editing - Course Content

**File:** `tests/moodle/errors/concurrent-editing.spec.ts`

**Steps:**
  1. Open same course in two browser sessions as teacher
    - expect: Both sessions show course editing interface
  2. In session 1, edit an activity and save
    - expect: Changes are saved
  3. In session 2, edit the same activity without refreshing
    - expect: Potential conflict warning appears OR last save wins
    - expect: Data integrity is maintained

### 10. Group Quiz Activity (mod_groupquiz)

`mod_groupquiz` is a collaborative quiz activity: an attempt belongs to a group, every
member sees the group's saved responses, and any member may submit on the group's behalf.
The activity requires a grouping, so every scenario below seeds a course, a group, a
grouping containing that group, and the activity itself, then deletes the course (which
removes its groups, groupings, activity, questions and attempts) and any seeded user.

#### 10.1. Admin Settings - Question Types and User Picture

**File:** `moodle/tests/plugin-groupquiz-settings.spec.ts`

**Steps:**
  1. Log in as admin and open Site administration > Plugins > Activity modules > Group Quiz
    - expect: Page body id is `page-admin-setting-modsettinggroupquiz`
    - expect: "Group Quiz" heading is shown
  2. Inspect the "Enable question types" setting
    - expect: Description explains the types enabled for group quiz instances
    - expect: True/False is enabled by default
  3. Inspect the "Show the user's picture" setting
    - expect: Options are "No image" and "Small image", defaulting to "Small image"

#### 10.2. Admin Settings - Review Options

**File:** `moodle/tests/plugin-groupquiz-settings.spec.ts`

**Steps:**
  1. Open the Group Quiz settings page
    - expect: "Review options" heading is shown
  2. Inspect each review row (attempt, correctness, marks, specific feedback, general
     feedback, right answer, overall feedback, manual comment)
    - expect: Every row renders with default "Everything on"
    - expect: Rows offer the four review windows (during the attempt, immediately after
      the attempt, while the quiz is open, after the quiz is closed)

#### 10.3. Admin Settings - Time Limit and Shuffle Defaults Are Unreachable

**File:** `moodle/tests/plugin-groupquiz-settings.spec.ts`

**Steps:**
  1. Open the Group Quiz settings page
    - expect: No "Time limit" setting row is present
    - expect: No "Shuffle within questions" setting row is present
    - Pending upstream: the plugin builds these settings on a second settings page that
      is never registered with the admin tree, so they cannot be reached from Site
      administration. The activity form still exposes both per instance.

#### 10.4. Add Activity Form Defaults

**File:** `moodle/tests/plugin-groupquiz-instructor.spec.ts`

**Steps:**
  1. Log in as admin, seed a course with a group and a grouping
    - expect: Course, group and grouping are created
  2. Open the add-activity form for Group Quiz in that course
    - expect: Form sections include General, Timing, Grade, Group submission settings,
      Question behaviour and Review options
    - expect: Time limit is enabled and defaults to 1 x 3600 seconds
    - expect: Grade method offers first attempt, last completed attempt, average of all
      attempts and highest attempt, defaulting to the first attempt
    - expect: Maximum grade is fixed at 100 and is not editable
    - expect: The grouping list offers the course's groupings with no blank entry
    - expect: Shuffle within questions defaults to No
    - expect: Review windows are limited to "While the quiz is open" and "After the quiz
      is closed", both fully enabled; during-attempt and immediately-after windows are
      not offered

#### 10.5. Grouping Is Required

**File:** `moodle/tests/plugin-groupquiz-instructor.spec.ts`

**Steps:**
  1. Seed a course that has no groupings
    - expect: Course is created
  2. Open the add-activity form for Group Quiz and submit with only a name
    - expect: Grouping list is empty
    - expect: Grouping field reports "- You must supply a value here."
    - expect: The form does not save

#### 10.6. New Activity Has No Questions

**File:** `moodle/tests/plugin-groupquiz-instructor.spec.ts`

**Steps:**
  1. Seed a course with a grouping and add a Group Quiz
    - expect: Saving lands on the activity view page
    - expect: View reports "There are no questions added to this quiz." with an "Edit
      quiz" button
    - expect: Instructor tabs are View quiz, Edit quiz and View responses
  2. Open the Edit quiz tab
    - expect: "Question List" panel reports "No questions have been added yet"
    - expect: The embedded question bank offers "Create a new question"
  3. Open the View responses tab
    - expect: Report chooser offers Overview Report, Open Attempts and Closed Attempts
    - expect: Report area reports "Nothing to display"

#### 10.7. Add a Question and Preview the Attempt

**File:** `moodle/tests/plugin-groupquiz-instructor.spec.ts`

**Steps:**
  1. Seed a course with a grouping, add a Group Quiz, and create a True/False question in
     the activity's question bank
    - expect: Question appears in the bank but not in the quiz
  2. Select the question and add it to the quiz with 1.00 points
    - expect: Points form asks for the question's point value
    - expect: Question List shows the question with "Question Points: 1.0000000" and edit,
      delete and preview controls
  3. Return to the activity view and start a preview
    - expect: Attempt view warns that each question must be saved before submitting
    - expect: Instructions explain the collaborative save/submit flow
    - expect: Countdown ("Time Left:") is running
    - expect: The question renders with True and False options, a "Save question" control
      and a "Submit Quiz" control
  4. Leave the preview and return to the activity view
    - expect: The activity offers "Continue last preview"

#### 10.8. Remove a Question from the Quiz

**File:** `moodle/tests/plugin-groupquiz-instructor.spec.ts`

**Steps:**
  1. Seed a course with a grouping, add a Group Quiz with one True/False question
    - expect: Question List shows the question
  2. Use the question's delete control
    - expect: "Successfully deleted question" is reported
    - expect: Question List reports "No questions have been added yet"
    - expect: The question remains in the course question bank
  3. Open the activity view
    - expect: View reports "There are no questions added to this quiz."

#### 10.9. Student Outside the Grouping Cannot Attempt

**File:** `moodle/tests/plugin-groupquiz-attempt.spec.ts`

**Steps:**
  1. Seed a course with a group and grouping, a Group Quiz with one question, and a
     student enrolled in the course but not added to the group
    - expect: Seeding succeeds
  2. Log in as the student and open the activity
    - expect: "You must be assigned to a group to access this quiz." is shown
    - expect: No Start control is offered

#### 10.10. Group Attempt - Start, Save, Resume and Submit

**File:** `moodle/tests/plugin-groupquiz-attempt.spec.ts`

**Steps:**
  1. Seed a course with a group and grouping, a Group Quiz with one True/False question,
     and a student enrolled in the course and added to the group
    - expect: Seeding succeeds
  2. Log in as the student and open the activity
    - expect: "Press Start to begin your group's quiz attempt." is shown
    - expect: No activity tabs are rendered for a student
  3. Start the attempt, answer the question and save it
    - expect: Attempt view renders the question
    - expect: The saved response is attributed to the student under "Last Response:"
  4. Leave the attempt and reopen the activity
    - expect: "Press Continue to join your group's active quiz attempt." is shown
  5. Continue the attempt
    - expect: The group's saved response is still shown
  6. Submit the quiz
    - expect: Review page shows "Overall Grade: 100.00"
    - expect: The question is marked Correct with "Mark 1.00 out of 1.00" and the True
      answer feedback
  7. As admin, open the activity's Overview Report
    - expect: The group's attempt is listed

### 11. TopoMojo Activity (mod_topomojo)

`mod_topomojo` deploys a TopoMojo lab per student. An instructor can deploy to many
students at once from the activity's Manage Deployments page, which queues a job and an
adhoc task; the task registers a gamespace per user through TopoMojo's API and writes an
attempt for each. The plugin's own PHPUnit suite drives that path through a fake HTTP
client returning canned JSON, so the scenarios below run against a live TopoMojo instead:
each one registers real gamespaces holding real VMs, and every gamespace is released in
teardown even when the assertions fail. Seeded participants, their enrolments, attempts,
question usages and job rows are removed with them.

The scenarios reuse an existing TopoMojo activity's course and workspace rather than
hardcoding either, so they follow whatever the environment is pointed at. The activity is
the one mod_topomojo activity in the demo course (`MOODLE_DEMO_COURSE`, default
`Test Course`), looked up at run time by `resolveMoodleLabActivityCmid()` — the
course-module id is not stable enough to hardcode, since it differs between the Moodle
5.0 and 5.2 containers and changes whenever the course is reseeded. Set
`MOODLE_TOPOMOJO_ACTIVITY_ID` to point a run at some other activity, or
`MOODLE_TOPOMOJO_ACTIVITY_NAME` to disambiguate a course holding several.

#### 11.1. Gamespace API Contract

**File:** `moodle/tests/plugin-topomojo-gamespace-contract.spec.ts`

**Steps:**
  1. Register a gamespace directly through TopoMojo's API
    - expect: Response carries a 32-character id. Only the length is checked: the id is all
      hex unless TopoMojo has a tenant set, which replaces its leading characters with a
      tenant of any length and characters
    - expect: Response carries `expirationTime`, which `strtotime()`-equivalent parsing
      accepts and which lands within a minute of the workspace's duration from now —
      this is the field `launcher::resolve_endtime()` prefers over `time() + duration`
    - expect: Response carries a numeric, 0-based `variant`; the plugin stores
      `variant + 1`, so a wrong value would grade the attempt against another variant
    - expect: Response carries a launchpoint URL with a one-time ticket (`?t=`)
  2. Poll the same gamespace
    - expect: `expirationTime` and `variant` are unchanged
    - expect: No launchpoint URL is reported, which is why the launcher keeps the one the
      register POST returned

#### 11.2. Bulk Deploy to Several Users

**File:** `moodle/tests/plugin-topomojo-bulk-deploy.spec.ts`

**Steps:**
  1. Seed two participants enrolled in the activity's course, log in as admin and open the
     activity's Manage Deployments page
    - expect: Both users are listed with status "none"
  2. Select both users
    - expect: The deploy control reports "Deploy Selected (2)" and is enabled
  3. Confirm the deploy dialog
    - expect: Both rows move to status "pending"
  4. Run the queued `\mod_topomojo\task\bulkdeploy_run` task and reload the page
    - expect: One attempt exists per user
    - expect: Both rows report "In Progress" and show the participant's name
    - expect: Each row's gamespace cell shows the 32-character gamespace id the launcher
      recorded, not a placeholder
    - expect: Each attempt's end time is in the future, so the `close_attempts` task will
      not immediately reap it, and the row's end time cell is populated
    - expect: Each attempt's stored variant is 1 or greater

#### 11.3. A Bulk-Deployed Attempt Has Its Questions

**File:** `moodle/tests/plugin-topomojo-bulk-deploy.spec.ts`

**Steps:**
  1. Inspect the attempts the deploy created for an activity that has imported challenge
     questions
    - expect: Both attempts are in progress
    - expect: Each attempt has a question usage, and no two users share one
    - expect: Each usage belongs to `mod_topomojo` and asks for the behaviour the activity
      is set to
    - expect: Each usage holds `mojomatch` slots worth more than zero marks, graded by
      `qbehaviour_mojomatch` rather than the usage's preferred behaviour, and the attempt's
      layout names those slots
    - expect: Each attempt stores the launchpoint URL its registration returned, for its own
      gamespace (per 11.1, the poll never carries one)
  2. Open the Manage Deployments page
    - expect: Every row offers a View Attempt link pointing at that user's own attempt,
      rather than the "─" an attempt without a question usage renders

#### 11.4. Bulk-Deployed Attempt as the Student

**File:** `moodle/tests/plugin-topomojo-bulk-deploy-student.spec.ts`

A pre-existing Keycloak account is borrowed rather than seeded, because the login goes
through the identity provider and a database-seeded Moodle user has no credentials there.
Everything the deploy leaves on that account is removed in teardown; the account and its
enrolment are left as they were.

**Steps:**
  1. Deploy the lab to the demo user and log in as them
    - expect: The activity page renders without a Moodle error
    - expect: The activity heading and the challenge link are shown
  2. Open the challenge page
    - expect: The page renders without a Moodle error — it reaches for the attempt's
      question usage, which used to be null here and made it fail outright
    - expect: The response form is rendered with one question per slot in the usage, the
      first of them answerable, and no "There are no challenge questions to review." notice
    - expect: The form submits the slots the attempt's layout names
  3. Return to the activity and use End Lab, confirming the dialog
    - expect: The attempt is closed without a Moodle error — both closing and grading reach
      for the question usage
    - expect: The attempt scores 0 and the gradebook records 0 out of the activity's
      maximum, because the questions were left blank rather than absent — the usage the
      grade was computed over still holds them
  4. Overwrite the stored answer of the attempt's first question with a value TopoMojo has
     never held, purge caches, and open the instructor review of the closed attempt
    - expect: The imported answer matched TopoMojo's before it was overwritten, so the
      workspace challenge spec is what the question bank mirrors
    - expect: The review reports "The correct answer is:" with the answer the gamespace
      holds, which `qtype_mojomatch` can only have got by asking TopoMojo through the
      client `setup()` builds
    - expect: The overwritten value appears nowhere on the page, so the renderer did not
      fall back to the question bank
  5. As an instructor, override the mark on the first slot of the student's closed attempt
    - expect: The attempt's grade rises to the overridden mark and the gradebook follows
    - expect: No grade row appears for any user who has no attempt

#### 11.5. Subject ID Length Limit

**File:** `moodle/tests/plugin-topomojo-bulk-deploy-subject-id.spec.ts`

`payload_builder::build()` sends the part of a user's email address before the `@` as the
gamespace player's subject id, and TopoMojo stores that in a 36-character column.

**Steps:**
  1. Seed a participant whose email local part is exactly 36 characters and deploy to them
    - expect: The deployment row records no error and a 32-character gamespace id
    - expect: An attempt is created
  2. Seed a participant whose email local part is 37 characters and deploy to them
    - expect: The deployment row is "failed" with an "HTTP 500" error and no gamespace, so
      no VM is held
    - expect: No attempt is created
    - Pending upstream: nothing checks the length before the request, so TopoMojo rejects
      it in its database layer and answers 500 with a body naming neither the field nor the
      limit
  3. Open the Manage Deployments page
    - expect: The failed user's row reports status "failed" with "Failed" in its status cell
      and "─" for its gamespace
    - expect: The status cell offers a popover carrying the error
    - Pending upstream: that error is TopoMojo's generic message, so the instructor is told
      the deploy failed with a 500 and nothing about the address that caused it

#### 11.6. Gradebook Item

**File:** `moodle/tests/plugin-topomojo-gradebook-item.spec.ts`

`topomojo_grade_item_update()` builds its `grade_update()` call from whatever record it is
handed. A record assembled from partial form data can omit the course id, which makes
`grade_update()` bail out silently so the activity never appears in the gradebook, or the
grade, which downgrades the item to "None" and strips grading from the activity. Both are
recovered from the stored record; these scenarios drive the real forms to prove it.

**Steps:**
  1. Add a TopoMojo activity through the activity form, choosing a workspace and entering a
     maximum of 80
    - expect: The activity is created with no validation errors
    - expect: The activity stores 80 — `topomojo_add_instance()` used to assign 100
      unconditionally, which discarded the maximum entered on the add form
    - expect: A gradebook item exists for it, named after the activity, of type Value with
      a minimum of 0 and a maximum matching what was stored
  2. Open the course's Gradebook setup
    - expect: The activity is listed as a column showing its stored maximum
  3. Edit the activity and set its maximum to 80
    - expect: The activity stores 80 — the edit path does honour the form value
    - expect: The gradebook item survives the update, stays of type Value, and follows the
      new maximum

#### 11.7. Manage Deployments Table Paging

**File:** `moodle/tests/plugin-topomojo-manage-table.spec.ts`

The users table is a Moodle flexible_table, so it pages, sorts and filters by initials like
the course participants page. Nothing is deployed: two seeded participants are enough.
The bulk-deploy specs seed participants into the same course and can run at the same time,
so these two are renamed "Qtable Zpage<n>", initials nothing else in the suite uses. A
parallel run of this spec seeds its own pair under the same names, so the steps below
hold for however many such users the filter finds.

**Steps:**
  1. As admin, open Manage Deployments and choose Q in the First name bar, then Z in the
     Last name bar
    - expect: Each chosen initial is shown as active
    - expect: Both seeded participants are listed, and every listed user's stored first and
      last names start with the chosen initials
  2. Open it filtered to Q and Z with 1 user per page, sorted by last name
    - expect: One user row and a paging bar
    - expect: Page 2 of the paging bar shows another user, with both initials still active
      and only a Q/Z user listed
  3. Open it filtered to Q and Z with 1 user per page and follow "Show all <n>"
    - expect: Both participants are listed, and only Q/Z users
    - expect: No hidden padding rows: flexible_table pads a page with empty rows up to the
      page size, so the plugin pages by no more than the user count
  4. Open it filtered to Q and Z with a page size of 100000000
    - expect: Both participants are listed and no padding rows are rendered

### 12. Crucible Activity (mod_crucible)

`mod_crucible` deploys an Alloy event per student from an event template. Launching is the
only flow that makes the plugin *write* to Alloy — "Launch Lab" POSTs
`/eventtemplates/{id}/events` and "End Lab" DELETEs `/events/{id}/end` — and both go
through the OAuth client `crucible_configure_api_client()` hands back, which is where
certificate verification and the request timeouts are set. The plugin's own PHPUnit suite
covers that configuration against a `\curl` instance, so the scenario below runs against a
live Alloy instead: it deploys a real event and ends it in teardown even when the
assertions fail, falling back to the Alloy API when the End Lab button was never reached.

Loading the activity page is not a substitute. "Scheduled Duration" is a static label and
`view.php` reads `durationHours` off the event template unconditionally, so the Lab Details
section renders — and its assertions pass — even when the Alloy read failed and left the
template `false`. Proving a call happened needs the event cross-checked against Alloy under
a token the plugin did not mint.

The activity is the one mod_crucible activity in the demo course (`MOODLE_DEMO_COURSE`,
default `Test Course`), looked up at run time by `resolveMoodleLabActivityCmid()`.

That activity, its event template and the admin account are shared singletons, so the
scenario runs on one browser project and starts by ending any event the account still has
deployed for the template — a run killed mid-deploy would otherwise leave every later run
opening the activity already launched, since `get_active_events()` counts an `Ending` event
among the active ones.

#### 12.1. Launch and End a Lab

**File:** `moodle/tests/plugin-crucible-launch-lab.spec.ts`

**Steps:**
  1. Open the Crucible activity as an administrator
    - expect: The activity opens with no event running, offering Launch Lab
  2. Click Launch Lab and confirm "Are you sure you want to launch the lab?"
    - expect: `view.php` publishes the new event id, so the POST to Alloy was accepted
    - expect: Alloy knows the event, and its event template matches the activity's
    - Note: the confirmation is bound by an AMD module, so a click landing before it
      submits the form without `start_confirmed` and the request is silently ignored
  3. Wait out the deployment
    - expect: A Lab Workspace section renders, holding the embedded frame or Player link
      built from the view id Alloy returned
    - expect: Alloy reports the event Active with a Player view assigned
    - expect: No "Debug info:" warning is left on the page — a failed Alloy call does not
      stop the page, it annotates it
  4. Click End Lab and confirm "Are you sure you want to end the lab?"
    - expect: The attempt is closed and the page redirects to the review page
    - expect: Alloy reports the event Ending, Ended or Expired
    - expect: Reopening the activity offers Launch Lab again

### 13. Tag Manager (local_tagmanager)

`local_tagmanager` adds bulk import and export to Moodle's own tag administration. It has
no pages of its own beyond `import.php` and `export.php`: everything else is injected into
core's tag pages by an AMD module, so the scenarios below are all browser-level — there is
no server-side entry point to drive them through instead. Each scenario works inside a
collection seeded for the run and deleted with its tags in teardown, so nothing touches the
standard collection.

#### 13.1. Import and Export Actions on the Manage Tags Page

**File:** `moodle/tests/plugin-tagmanager.spec.ts`

**Steps:**
  1. Seed a tag collection holding two tags with descriptions, then open Manage tags as
     admin
    - expect: The collection is listed
    - expect: Its row offers an Import tags link pointing at `import.php` for that
      collection — the link is added by the AMD module, so this is also the assertion that
      the module loaded and its hook fired
    - expect: Its row offers an Export link pointing at `export.php` for that collection
      and carrying a session key, without which `require_sesskey()` would refuse every
      export

#### 13.2. Exporting a Collection

**File:** `moodle/tests/plugin-tagmanager.spec.ts`

**Steps:**
  1. Follow the collection's Export link
    - expect: A CSV downloads headed `tagname,description`
    - expect: Every seeded tag is present with its description
    - expect: Nothing outside the collection is included
  2. Request `export.php` for the collection with no `sesskey` parameter
    - expect: The request is refused rather than streaming the collection — either the
      missing-parameter error or "Invalid session key", since the parameter is required
      before it can be compared

#### 13.3. Importing a CSV

**File:** `moodle/tests/plugin-tagmanager.spec.ts`

**Steps:**
  1. Open the collection's Import tags page and upload a CSV naming one new tag and one
     tag that already exists, then submit
    - expect: The import redirects back to the collection reporting "Created tag:" for the
      new one as a success and "Tag already exists:" for the other as a warning
    - expect: The new tag exists in the collection with the description the CSV gave it
    - expect: The existing tag keeps its original description — the row naming it does not
      overwrite it
    - Pending upstream: `import.php` builds those two notifications from hardcoded English
      literals instead of its own `notif_created`/`notif_exists` language strings, so
      neither can be translated

#### 13.4. Exporting a Selection

**File:** `moodle/tests/plugin-tagmanager.spec.ts`

**Steps:**
  1. Open the collection's own tag page
    - expect: The module's Export selected and Import standard tags controls are rendered
  2. Use Export selected with nothing ticked
    - expect: A notification asks for a tag to be selected, rather than exporting the whole
      collection
  3. Tick one tag and use Export selected
    - expect: A CSV downloads headed `tagname,description`
    - expect: It carries the ticked tag and its description
    - expect: It does not carry the tag that was left unticked — Moodle 5.2 renamed the
      value of `data-toggle` on report-builder row checkboxes from `slave` to `target`,
      which made the plugin read an empty selection and refuse every export on 5.2 until
      its selector was matched on the checkbox name instead

### 14. TopoMojo Question Type (qtype_mojomatch, qbehaviour_mojomatch)

`qtype_mojomatch` grades a short typed answer against model answers using one of four
matching modes, and forces its own `qbehaviour_mojomatch` regardless of what the question
usage asks for. The plugin's PHPUnit suite already covers the matching itself and an
attempt walkthrough, so these scenarios cover only what a unit test cannot reach: that the
question chooser offers the type, that the extra options reach the database through the
real edit form, and that a response is graded through the forced behaviour. Nothing here
needs TopoMojo — the type is usable on its own.

Questions are created in the demo course's question bank (`MOODLE_DEMO_COURSE`, default
`Test Course`), whose course-module id is looked up at run time rather than hardcoded, and
every question created is deleted in teardown.

#### 14.1. The Chooser and the Edit Form

**File:** `moodle/tests/plugin-mojomatch-question.spec.ts`

**Steps:**
  1. Open the question bank's Create a new question chooser as admin
    - expect: The type is offered as "TopoMojo", with the summary describing a response of
      one or a few words graded against model answers
  2. Choose it and inspect the form
    - expect: Case sensitivity defaults to "No, case is unimportant" and offers the
      case-must-match alternative
    - expect: The matching mode offers four options, defaulting to MatchAlpha, which is
      described as stripping all characters other than alphabetic ones
    - expect: Variant defaults to 1, transforms to enabled, and the workspace id is empty
    - expect: `qorder` has no form element — it records a question's position inside an
      imported TopoMojo challenge and is never typed by an author

#### 14.2. A Question With No Full-Marks Answer

**File:** `moodle/tests/plugin-mojomatch-question.spec.ts`

**Steps:**
  1. Fill the form with an answer graded "None" and save
    - expect: The form comes back saying one of the answers should have a score of 100%
    - expect: No question is stored

#### 14.3. Saving a Question

**File:** `moodle/tests/plugin-mojomatch-question.spec.ts`

**Steps:**
  1. Fill the form with an answer worth 100%, variant 2, a workspace id, transforms off and
     MatchAlpha, then save
    - expect: The question is stored, with each of those options recorded against it
    - expect: Its single answer is the text entered, at fraction 1
    - expect: The save completes — `save_defaults_for_new_questions()` used to hand every
      field in `extra_question_fields()` to the typed `set_default_value()`, including the
      `qorder` the form never sends, so the null threw after the question had been written
      and rolled the whole save back, leaving the author on an exception page with nothing
      created

#### 14.4. Grading Through the Forced Behaviour

**File:** `moodle/tests/plugin-mojomatch-question.spec.ts`

**Steps:**
  1. Preview a MatchAlpha question with immediate feedback and answer it wrongly, then
     Check
    - expect: The question is marked Incorrect, 0.00 out of 1.00
  2. Start again and answer with the right answer in the wrong case and punctuation
    - expect: The question is marked Correct, 1.00 out of 1.00 — MatchAlpha strips
      everything but letters before comparing
    - expect: The attempt's stored behaviour is `mojomatch`, not the preview's
      `immediatefeedback` — `qbehaviour_mojomatch_type::is_archetypal()` is false, so the
      behaviour is never offered in "How questions behave" and the stored value is the only
      evidence the type forced it
  3. Preview a question saved with transforms enabled and answer with a sentence containing
     the answer
    - expect: The question is marked Correct, 1.00 out of 1.00

#### 14.5. A Question With More Than One Answer

**File:** `moodle/tests/plugin-mojomatch-question.spec.ts`

The edit form offers more answer rows, so a question with two of them is ordinary authoring.
Both `grade_response_qa()` and the renderer used to take the single answer out of
`get_answers()` without checking there was one; with any other number `$rightanswer` was
never assigned and `grade_attempt()`'s typed parameter threw a TypeError, so the response
could not be submitted and the question could not be rendered.

**Steps:**
  1. Save a Match question with a full-marks answer and a second answer worth 50%
    - expect: Both answers are stored, at fractions 1 and 0.5
  2. Preview it with immediate feedback and answer with the full-marks answer, then Check
    - expect: The question is marked Correct, 1.00 out of 1.00 — and the page renders at
      all, rather than replacing the attempt with an exception
  3. Start again and answer with the second answer exactly
    - expect: The question is marked Partially correct, 0.50 out of 1.00 — with no single
      answer to substitute a live TopoMojo answer into, the response is graded against every
      stored answer in turn
  4. Start again and answer with something matching neither
    - expect: The question is marked Incorrect, 0.00 out of 1.00
