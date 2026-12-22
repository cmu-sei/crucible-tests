# Caster Application Comprehensive Test Plan

## Application Overview

Caster is an infrastructure orchestration application within the Crucible cybersecurity training and simulation platform. It provides Terraform-based infrastructure-as-code capabilities, enabling users to manage infrastructure through Projects, Directories (templates), Workspaces (isolated environments), Files, Runs (plan/apply/destroy operations), Modules, VLANs, Roles, Groups, and Users. Caster integrates with other Crucible services, particularly Alloy, to dynamically provision and tear down infrastructure for training exercises.

## Theme Coverage

Every functional scenario below runs **once per theme (light and dark)**: each spec loops
over `CASTER_THEMES` from `caster/fixtures.ts`, reports under a `light theme ›` /
`dark theme ›` describe prefix, and applies the theme through the user menu's "Dark Theme"
switch (`setCasterTheme`) right after authentication. Caster persists the choice in
localStorage (`akita-project-ui`), so it survives the reloads a test performs, and every
test's fresh browser context starts light.

Exceptions, which run once:
  - 1.1 User Login Flow and 1.2 Unauthorized Access Redirect — they exercise the Keycloak
    screens before any Caster UI (and its theme switch) exists.
  - 2.4 Theme Toggle — the theme switch is its subject.
  - 17.8 Add User Modal - Light and Dark Theming — it samples both themes within one test to
    compare them.
  - 23 API Rules — they call the API directly and render nothing.

## Test Scenarios

### 1. Authentication and Authorization

**Seed:** `tests/seed.spec.ts`

#### 1.1. User Login Flow

**File:** `tests/authentication-and-authorization/user-login-flow.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310
    - expect: The application redirects to the Keycloak authentication page at https://localhost:8443/realms/crucible
  2. Enter username 'admin' in the username field
    - expect: The username field accepts input
  3. Enter password 'admin' in the password field
    - expect: The password field accepts input and masks the password
  4. Click the 'Sign In' button
    - expect: The application authenticates successfully
    - expect: The user is redirected back to http://localhost:4310
    - expect: The main application interface loads
    - expect: The topbar displays the username 'admin'

#### 1.2. Unauthorized Access Redirect

**File:** `tests/authentication-and-authorization/unauthorized-access-redirect.spec.ts`

**Steps:**
  1. Clear all browser cookies and local storage
    - expect: All authentication tokens are removed
  2. Navigate to http://localhost:4310/admin
    - expect: The application redirects to the Keycloak login page
    - expect: No application content is displayed before authentication

#### 1.3. User Logout Flow

**File:** `tests/authentication-and-authorization/user-logout-flow.spec.ts`

**Steps:**
  1. Log in as admin user
    - expect: Successfully authenticated and viewing the home page
  2. Click on the user menu in the topbar
    - expect: A dropdown menu appears with logout option
  3. Click 'Logout' option
    - expect: The user is logged out
    - expect: Authentication tokens are cleared
    - expect: The user is redirected to the Keycloak logout page or login page

#### 1.4. Permission-Based Feature Access

**File:** `tests/authentication-and-authorization/permission-based-feature-access.spec.ts`

**Steps:**
  1. Log in as a user with Content Developer role
    - expect: Successfully authenticated
  2. Navigate to the Projects section
    - expect: Projects list is visible
    - expect: User can view projects they have access to
  3. Attempt to access the Admin section
    - expect: Admin section is not accessible if user lacks System Admin permissions
    - expect: Appropriate access denied message is shown

### 2. Home Page and Navigation

**Seed:** `tests/seed.spec.ts`

#### 2.1. Home Page Initial Load

**File:** `tests/home-page-and-navigation/home-page-initial-load.spec.ts`

**Steps:**
  1. Log in as admin user and navigate to http://localhost:4310
    - expect: The home page loads successfully
    - expect: The topbar is visible with application branding
    - expect: The topbar displays 'Caster' or configured AppTopBarText
    - expect: The user's username is displayed in the topbar
    - expect: The main navigation menu is visible with sections: Projects, Directories, Modules, Pools

#### 2.2. Navigation to Admin Section

**File:** `tests/home-page-and-navigation/navigation-to-admin-section.spec.ts`

**Steps:**
  1. Log in as admin user
    - expect: Successfully authenticated on home page
  2. Navigate to http://localhost:4310/admin
    - expect: The admin interface loads
    - expect: A sidebar navigation menu is visible
    - expect: The sidebar contains sections: Users, Permissions, Host Machines, Projects, VLANs, Roles, Groups, Workspaces

#### 2.3. Sidebar Navigation Toggle

**File:** `tests/home-page-and-navigation/sidebar-navigation-toggle.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310
    - expect: Main page loads with sidebar visible
  2. Click the sidebar toggle button (if present)
    - expect: The sidebar collapses or expands
    - expect: The main content area adjusts to accommodate the sidebar state
    - expect: The toggle state persists during the session

#### 2.4. Theme Toggle (Light/Dark Mode)

**File:** `tests/home-page-and-navigation/theme-toggle-light-dark-mode.spec.ts`

**Steps:**
  1. Log in and navigate to the home page
    - expect: Application loads with default theme
  2. Locate and click the theme toggle button (typically in topbar)
    - expect: The application theme switches between light and dark mode
    - expect: All components properly render in the new theme
    - expect: Theme preference is saved (check if it persists on page reload)
    - expect: Overlay components (dialogs, dropdowns) also reflect the theme change

#### 2.5. Browser Back and Forward Navigation

**File:** `tests/home-page-and-navigation/browser-back-and-forward-navigation.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/projects
    - expect: Projects page loads
  2. Click on a specific project
    - expect: Project details page is displayed
    - expect: URL changes to include project ID
  3. Navigate to Directories section
    - expect: Directories page is displayed
    - expect: URL changes accordingly
  4. Click browser back button
    - expect: Application navigates back to project details page
  5. Click browser forward button
    - expect: Application navigates forward to Directories page

### 3. Projects Management

**Seed:** `tests/seed.spec.ts`

#### 3.1. View Projects List

**File:** `tests/projects-management/view-projects-list.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/projects
    - expect: Projects page loads successfully
    - expect: Projects list is displayed in a grid or table format
    - expect: Each project shows: name, description, creation date
    - expect: If no projects exist, an appropriate empty state is shown

#### 3.2. Create New Project

**File:** `tests/projects-management/create-new-project.spec.ts`

**Steps:**
  1. Navigate to Projects section
    - expect: Projects list is visible
  2. Click 'Create Project' or 'Add Project' button
    - expect: A project creation dialog is displayed
  3. Enter 'Test Infrastructure Project' in the Name field
    - expect: The name field accepts input
  4. Enter 'This is a test project for infrastructure deployment' in the Description field
    - expect: The description field accepts input
  5. Click 'Save' or 'Create' button
    - expect: The project is created successfully
    - expect: A success notification is displayed
    - expect: The new project appears in the projects list

#### 3.3. Edit Project

**File:** `tests/projects-management/edit-project.spec.ts`

**Steps:**
  1. Navigate to Projects section
    - expect: Projects list is visible with at least one project
  2. Click on an existing project or its edit icon
    - expect: The project edit dialog is displayed
    - expect: Form fields are populated with current values
  3. Modify the Description field to 'Updated description for testing'
    - expect: The description field accepts the new value
  4. Click 'Save' button
    - expect: The project is updated successfully
    - expect: A success notification is displayed
    - expect: The updated values are reflected in the project list

#### 3.4. Delete Project

**File:** `tests/projects-management/delete-project.spec.ts`

**Steps:**
  1. Navigate to Projects section
    - expect: Projects list is visible
  2. Click the delete icon for a specific project
    - expect: A confirmation dialog appears asking to confirm deletion
  3. Click 'Cancel' in the confirmation dialog
    - expect: The dialog closes
    - expect: The project is not deleted
  4. Click the delete icon again
    - expect: Confirmation dialog appears again
  5. Click 'Confirm' or 'Delete' button
    - expect: The project is deleted successfully
    - expect: A success notification is displayed
    - expect: The project is removed from the list
    - expect: If the project has associated workspaces, an appropriate error message is shown preventing deletion

#### 3.5. View Project Details

**File:** `tests/projects-management/view-project-details.spec.ts`

**Steps:**
  1. Navigate to Projects section
    - expect: Projects list is visible
  2. Click on a project name or view button
    - expect: The project detail view is displayed
    - expect: Project properties are shown: name, description, ID
    - expect: Tabs are available for: Workspaces, Directories, Users, Permissions
    - expect: Creation and modification timestamps are displayed

#### 3.6. Search and Filter Projects

**File:** `tests/projects-management/search-and-filter-projects.spec.ts`

**Steps:**
  1. Navigate to Projects section
    - expect: Projects list is visible with multiple projects
  2. Enter a search term in the search box
    - expect: The list filters to show only projects matching the search term
    - expect: Search works on project name and description
    - expect: Results update in real-time or after pressing enter
  3. Clear the search box
    - expect: All projects are displayed again

#### 3.7. Sort Projects

**File:** `tests/projects-management/sort-projects.spec.ts`

**Steps:**
  1. Navigate to Projects section
    - expect: Projects list is visible
  2. Click on the 'Name' column header
    - expect: Projects are sorted alphabetically by name
    - expect: A sort indicator shows the sort direction
  3. Click on the 'Name' column header again
    - expect: Projects are sorted in reverse alphabetical order
    - expect: Sort indicator shows reverse direction
  4. Click on the 'Date Created' column header
    - expect: Projects are sorted by creation date
    - expect: Newest or oldest first depending on initial sort direction

#### 3.8. Return To The Project From Manage Project

**File:** `tests/projects-management/return-to-project-from-manage-project.spec.ts`

**Steps:**
  1. Open a project, then choose Manage Project from the user menu
    - expect: The URL is `/projects/<id>/memberships`, headed with the project name
    - expect: A "Return to Project" button is shown, with a matching tooltip
  2. Click "Return to Project"
    - expect: The project itself opens (`/projects/<id>`), not the project list

#### 3.9. Open Project Memberships In Place In Administration

**File:** `tests/projects-management/return-to-project-from-manage-project.spec.ts`

**Steps:**
  1. Open Administration → Projects and search for the project
    - expect: One matching row, collapsed
  2. Click the project's row
    - expect: Its memberships open under the row, still under `/admin`
    - expect: No project title and no "Return" or "Return to Project" button, since the row already names the project
  3. Click the row again
    - expect: The memberships close and the project list is unchanged

#### 3.10. Export And Import A Project With Its Settings

**File:** `tests/projects-management/export-and-import-project.spec.ts`

**Steps:**
  1. Seed a project with a directory pinned to a non-default Terraform version and parallelism 7, a file, and a workspace pinned to that version with parallelism 3
  2. Export the project as a Zip from the sidebar's Export Project dialog
    - expect: An archive downloads
  3. Import the archive into a new, empty project from Import Project
    - expect: "Import Successful"
    - expect: The directory and its file are listed
    - expect: The directory keeps its Terraform version and parallelism
    - expect: The workspace import created keeps its own Terraform version and parallelism

#### 3.11. Import A Folder Compressed In macOS Finder

**File:** `tests/projects-management/export-and-import-project.spec.ts`

**Steps:**
  1. Import `data/finder-compressed.zip`: a folder holding main.tf, a .DS_Store and a GIF, plus Finder's `__MACOSX/` AppleDouble files, all but main.tf containing NUL bytes
    - expect: "Import Successful", not a 500 (the dialog does not yet show the result's warning about the GIF)
    - expect: The directory holds main.tf only; no `__MACOSX` directory, no `._` or .DS_Store files, and the binary GIF is dropped

#### 3.12. Round Trip Non-ASCII File Content In Each Archive Format

**File:** `tests/projects-management/export-and-import-project.spec.ts`

**Steps:**
  1. For each format in the Export dialog's Archive Type combobox (Zip, Tgz), seed a project with a directory and a .tf file whose comment and string literal hold non-ASCII text (accents, an em dash, Japanese, a combining mark, an emoji)
  2. Choose the format in the sidebar's Export Project dialog and export
    - expect: An archive downloads
  3. Import the archive into a new, empty project from Import Project
    - expect: "Import Successful"
    - expect: The directory holds the one file, and its content read through the API is byte-identical to what was written

### 4. Directories Management

**Seed:** `tests/seed.spec.ts`

#### 4.1. View Directories List

**File:** `tests/directories-management/view-directories-list.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/directories
    - expect: Directories page loads successfully
    - expect: Directories list is displayed
    - expect: Each directory shows: name, description, project name, Terraform version
    - expect: If no directories exist, an appropriate empty state is shown

#### 4.2. Create New Directory

**File:** `tests/directories-management/create-new-directory.spec.ts`

**Steps:**
  1. Navigate to Directories section
    - expect: Directories list is visible
  2. Click 'Create Directory' or 'Add Directory' button
    - expect: A directory creation dialog is displayed
  3. Enter 'Test-Infrastructure-Directory' in the Name field
    - expect: The name field accepts input
  4. Enter 'This is a test directory containing Terraform configurations' in the Description field
    - expect: The description field accepts input
  5. Select a Project from the dropdown
    - expect: The Project dropdown shows available projects
    - expect: A project can be selected
  6. Select a Terraform Version from the dropdown
    - expect: The Terraform Version dropdown shows available versions
    - expect: A version can be selected
  7. Click 'Save' or 'Create' button
    - expect: The directory is created successfully
    - expect: A success notification is displayed
    - expect: The new directory appears in the directories list

#### 4.3. Edit Directory

**File:** `tests/directories-management/edit-directory.spec.ts`

**Steps:**
  1. Navigate to Directories section
    - expect: Directories list is visible
  2. Click on an existing directory or its edit icon
    - expect: The directory edit dialog is displayed
    - expect: Form fields are populated with current values
  3. Modify the Description field
    - expect: The description field accepts the new value
  4. Change the Terraform Version
    - expect: The version dropdown allows selection of a different version
  5. Click 'Save' button
    - expect: The directory is updated successfully
    - expect: A success notification is displayed
    - expect: The updated values are reflected in the directory list

#### 4.4. Delete Directory

**File:** `tests/directories-management/delete-directory.spec.ts`

**Steps:**
  1. Navigate to Directories section
    - expect: Directories list is visible
  2. Click the delete icon for a specific directory
    - expect: A confirmation dialog appears asking to confirm deletion
  3. Click 'Cancel'
    - expect: The dialog closes
    - expect: The directory is not deleted
  4. Click the delete icon again and confirm
    - expect: The directory is deleted successfully
    - expect: A success notification is displayed
    - expect: The directory is removed from the list
    - expect: If the directory has associated workspaces, an appropriate error message is shown preventing deletion

#### 4.5. View Directory Details and Files

**File:** `tests/directories-management/view-directory-details-and-files.spec.ts`

**Steps:**
  1. Navigate to Directories section
    - expect: Directories list is visible
  2. Click on a directory name or view button
    - expect: The directory detail view is displayed
    - expect: Directory properties are shown: name, description, project, Terraform version
    - expect: A file explorer showing directory structure is visible
    - expect: Terraform files (.tf, .tfvars) are listed

#### 4.6. Upload Files to Directory

**File:** `tests/directories-management/upload-files-to-directory.spec.ts`

Caster has no single-file upload; files reach a directory by importing an archive into it.

**Steps:**
  1. Right-click the directory in the sidebar and choose Import
    - expect: The "Import Directory: <name>" dialog, with Import disabled until a file is chosen
  2. Choose `data/terraform-files.zip` (variables.tf and network.tf)
    - expect: The archive's name is shown and Import is enabled
  3. Click Import
    - expect: "Import Successful"
    - expect: Both files appear in the directory's file list
    - expect: A file's content can be viewed in the editor

#### 4.7. Create New File in Directory

**File:** `tests/directories-management/create-new-file-in-directory.spec.ts`

**Steps:**
  1. Navigate to a directory's detail view
    - expect: Directory file explorer is visible
  2. Click 'New File' or 'Create File' button
    - expect: A file creation dialog is displayed
  3. Enter 'main.tf' as the filename
    - expect: Filename field accepts input
  4. Enter Terraform code in the content editor (e.g., 'resource "null_resource" "example" {}')
    - expect: Code editor accepts Terraform syntax
    - expect: Syntax highlighting is applied
  5. Click 'Save' button
    - expect: The file is created successfully
    - expect: A success notification is displayed
    - expect: The file appears in the directory file list

#### 4.8. Edit File in Directory

**File:** `tests/directories-management/edit-file-in-directory.spec.ts`

**Steps:**
  1. Open a file from the directory's file list
    - expect: Its content is displayed in the editor, and Save Changes is disabled
  2. Click "Edit this file" and add a line
    - expect: The change is tracked; Save Changes and Discard Changes are enabled
  3. Click Save Changes
    - expect: The request carries the content and at most the name, never a directory or workspace ID
    - expect: The change is persisted, and the file is still in its directory
  4. Click Finish editing
    - expect: "Edit this file" is offered again

#### 4.9. Delete File from Directory

**File:** `tests/directories-management/delete-file-from-directory.spec.ts`

**Steps:**
  1. Navigate to a directory's detail view
    - expect: Directory file list is visible
  2. Select a file and click delete icon
    - expect: A confirmation dialog appears
  3. Click 'Confirm' or 'Delete'
    - expect: The file is deleted successfully
    - expect: A success notification is displayed
    - expect: The file is removed from the list

#### 4.10. Directory Versioning and Cloning

**File:** `tests/directories-management/directory-versioning-and-cloning.spec.ts`

**Steps:**
  1. Navigate to a directory's detail view
    - expect: Directory details are displayed
  2. Click 'Clone' or 'Duplicate' button (if available)
    - expect: A clone dialog appears
    - expect: Fields for new directory name are shown
  3. Enter a new name for the cloned directory
    - expect: Name field accepts input
  4. Click 'Clone' button
    - expect: A new directory is created as a copy
    - expect: The new directory appears in the directories list
    - expect: All files from original directory are copied

#### 4.11. Directory Names Are Limited To Archive-Safe Characters

**File:** `tests/directories-management/directory-name-validation.spec.ts`

**Steps:**
  1. Try to create directories named `has space`, `..`, `__Workspaces__` and `slash/name`
    - expect: Each shows "One or more validation errors occurred.", whose Error Details give the rule: letters, numbers, -, _ and . only, not . or .., and not `__Workspaces__` or `__Caster__`
    - expect: None of them is created
  2. Create one named `Infra_v1.2-final`
    - expect: It is created and listed

#### 4.12. Renaming A Directory Follows The Same Rule

**File:** `tests/directories-management/directory-name-validation.spec.ts`

**Steps:**
  1. Rename a directory to `Rename Me` through the API
    - expect: 400 naming the rule, and the name unchanged
  2. Rename it to `Renamed_Dir`
    - expect: It is renamed, and the sidebar shows the new name

#### 4.13. Insert A Module Into A File

**File:** `tests/directories-management/insert-module-into-file.spec.ts`

**Requires:** the test module catalog (see 9.5).

**Steps:**
  1. Open a file and its module list without editing it
    - expect: Hovering a module card explains "Edit this file to insert the module"
    - expect: The module's variables open read-only, with Insert disabled
  2. Click "Edit this file" and pick Blank Machine again
    - expect: Insert is enabled at once, without changing a field
  3. Fill `vm_name` and Insert
    - expect: A `module "Blank_Machine"` block is appended, sourced at `?ref=v1.1.0`
    - expect: `enable_backup = false` keeps Terraform's lower-case bool spelling
  4. Discard Changes, then Finish editing
    - expect: The file is back to its saved content

### 5. Workspaces Management

**Seed:** `tests/seed.spec.ts`

#### 5.1. View Workspaces List

**File:** `tests/workspaces-management/view-workspaces-list.spec.ts`

**Steps:**
  1. Navigate to a Project detail page
    - expect: Project details are displayed
  2. Click on the 'Workspaces' tab
    - expect: Workspaces list is displayed
    - expect: Each workspace shows: name, directory name, status, last run
    - expect: If no workspaces exist, an appropriate empty state is shown

#### 5.2. Create New Workspace

**File:** `tests/workspaces-management/create-new-workspace.spec.ts`

**Steps:**
  1. Navigate to a Project's Workspaces tab
    - expect: Workspaces list is visible
  2. Click 'Create Workspace' or 'Add Workspace' button
    - expect: A workspace creation dialog is displayed
  3. Enter 'Test Workspace' in the Name field
    - expect: The name field accepts input
  4. Select a Directory from the dropdown
    - expect: The Directory dropdown shows available directories for the project
    - expect: A directory can be selected
  5. Click 'Save' or 'Create' button
    - expect: The workspace is created successfully
    - expect: A success notification is displayed
    - expect: The new workspace appears in the workspaces list
    - expect: Workspace is created with 'Ready' status

#### 5.3. Edit Workspace

**File:** `tests/workspaces-management/edit-workspace.spec.ts`

**Steps:**
  1. Expand a directory's WORKSPACES section
    - expect: The workspace is listed
  2. Right-click the workspace and choose Edit
    - expect: The "Edit Workspace" dialog, holding the current name, with Save disabled
  3. Change the Name to `WS_Edited`
  4. Click Save
    - expect: The request leaves out the directory ID
    - expect: The list shows the new name, and the workspace is still in its directory

#### 5.4. Delete Workspace

**File:** `tests/workspaces-management/delete-workspace.spec.ts`

**Steps:**
  1. Navigate to a Project's Workspaces tab
    - expect: Workspaces list is visible
  2. Click the delete icon for a specific workspace
    - expect: A confirmation dialog appears
  3. Click 'Cancel'
    - expect: The dialog closes
    - expect: The workspace is not deleted
  4. Click delete icon again and confirm
    - expect: The workspace is deleted successfully
    - expect: A success notification is displayed
    - expect: The workspace is removed from the list
    - expect: If the workspace has active runs, deletion may be prevented with an error message

#### 5.5. View Workspace Details

**File:** `tests/workspaces-management/view-workspace-details.spec.ts`

**Steps:**
  1. Navigate to a Project's Workspaces tab
    - expect: Workspaces list is visible
  2. Click on a workspace name
    - expect: The workspace detail view is displayed
    - expect: Workspace properties are shown: name, directory, status, state
    - expect: Tabs are available for: Runs, Variables, Files, State
    - expect: Current Terraform state information is displayed if available

#### 5.6. View Workspace State

**File:** `tests/workspaces-management/view-workspace-state.spec.ts`

**Steps:**
  1. Navigate to a workspace detail view
    - expect: Workspace details are displayed
  2. Click on the 'State' tab
    - expect: The Terraform state is displayed
    - expect: Resources in the state are listed with their types and names
    - expect: State file details are shown (version, serial, etc.)
    - expect: If no state exists, an appropriate message is displayed

#### 5.7. Lock and Unlock Workspace

**File:** `tests/workspaces-management/lock-and-unlock-workspace.spec.ts`

Caster has no per-workspace Lock/Unlock control: the workspace view offers only the
Runs, State and Topology toggles, and the API's workspace lock is an internal mutex
held while a run executes. The only user-facing workspace switch is the global
"Disable Workspace Operations" toggle (covered by `global-workspace-settings/`). What a
user can lock and unlock inside a workspace is the edit lock on the workspace's files,
which are listed under the workspace in the project sidebar's WORKSPACES section.

**Steps:**
  1. Open a project, expand a directory, open the WORKSPACES section and expand a workspace that has a file
    - expect: The workspace's files are listed with the plain file icon
  2. Open the file and click 'Edit this file'
    - expect: The file is locked by the current user ('Finish editing' is shown)
    - expect: The file shows the file-lock icon in the sidebar
    - expect: The API reports the file's `lockedById` as set
  3. Click 'Finish editing'
    - expect: The lock is released ('Edit this file' is shown again)
    - expect: The file-lock icon is replaced by the plain file icon
    - expect: The API reports the file's `lockedById` as null

### 6. Runs Management (Plan, Apply, Destroy)

**Seed:** `tests/seed.spec.ts`

#### 6.1. View Runs List

**File:** `tests/runs-management/view-runs-list.spec.ts`

**Steps:**
  1. Navigate to a workspace detail view
    - expect: Workspace details are displayed
  2. Click on the 'Runs' tab
    - expect: Runs list is displayed
    - expect: Each run shows: ID, type (Plan/Apply/Destroy), status, creation time
    - expect: Run statuses include: Queued, Planning, Planned, Applying, Applied, Failed
    - expect: If no runs exist, an appropriate empty state is shown

#### 6.2. Create and Execute Plan Run

**File:** `tests/runs-management/create-and-execute-plan-run.spec.ts`

**Steps:**
  1. Navigate to a workspace's Runs tab
    - expect: Runs list is visible
  2. Click 'Create Run' or 'Plan' button
    - expect: A run creation dialog is displayed
    - expect: Option to select 'Plan' is available
  3. Select 'Plan' as the run type
    - expect: Plan option is selected
  4. Click 'Create' or 'Start' button
    - expect: A new run is created with status 'Queued'
    - expect: The run appears in the runs list
    - expect: Run status transitions to 'Planning'
    - expect: Terraform plan execution begins
  5. Monitor the run status
    - expect: Run status transitions to 'Planned' when complete
    - expect: Plan output is available to view
    - expect: Resources to be created/modified/destroyed are shown

#### 6.3. Create and Execute Apply Run

**File:** `tests/runs-management/create-and-execute-apply-run.spec.ts`

**Steps:**
  1. Navigate to a workspace's Runs tab with a successful Plan
    - expect: Runs list shows a completed Plan run
  2. Click 'Apply' button on the planned run or create a new Apply run
    - expect: A confirmation dialog may appear
    - expect: Apply run is created with status 'Queued'
  3. Confirm the apply operation
    - expect: Run status transitions to 'Applying'
    - expect: Terraform apply execution begins
    - expect: Progress updates are shown
  4. Monitor the run status
    - expect: Run status transitions to 'Applied' when complete
    - expect: Apply output is available to view
    - expect: Resources are created/modified in the target environment
    - expect: Workspace state is updated

#### 6.4. Create and Execute Destroy Run

**File:** `tests/runs-management/create-and-execute-destroy-run.spec.ts`

**Steps:**
  1. Navigate to a workspace's Runs tab
    - expect: Runs list is visible
  2. Click 'Destroy' button
    - expect: A destroy run creation dialog is displayed
    - expect: Warning message about resource destruction is shown
  3. Confirm the destroy operation
    - expect: A destroy run is created
    - expect: Run status is 'Queued' or 'Planning'
    - expect: Destroy plan is generated showing resources to be destroyed
  4. Confirm the destroy apply
    - expect: Run status transitions to 'Applying'
    - expect: Terraform destroy execution begins
    - expect: Resources are destroyed
  5. Monitor the run status
    - expect: Run status transitions to 'Applied' or 'Destroyed' when complete
    - expect: All resources are removed from the target environment
    - expect: Workspace state is updated to reflect empty state

#### 6.5. View Run Details and Output

**File:** `tests/runs-management/view-run-details-and-output.spec.ts`

**Steps:**
  1. Navigate to a workspace's Runs tab
    - expect: Runs list is visible
  2. Click on a run to view its details
    - expect: The run detail view is displayed
    - expect: Run properties are shown: ID, type, status, timestamps
    - expect: Terraform output logs are displayed
    - expect: Plan output shows resources to be changed (if applicable)
    - expect: Apply output shows resources that were changed (if applicable)

#### 6.6. Cancel Running Operation

**File:** `tests/runs-management/cancel-running-operation.spec.ts`

**Steps:**
  1. Create a run that will take time to execute
    - expect: Run is in 'Planning' or 'Applying' status
  2. Click 'Cancel' button on the running operation
    - expect: A confirmation dialog appears
  3. Confirm cancellation
    - expect: The run is cancelled
    - expect: Run status changes to 'Cancelled'
    - expect: Terraform execution is stopped
    - expect: A notification confirms the cancellation

#### 6.7. Run Failure Handling

**File:** `tests/runs-management/run-failure-handling.spec.ts`

**Steps:**
  1. Create a run with invalid Terraform configuration (e.g., syntax error or missing variable)
    - expect: Run is created and begins execution
  2. Monitor the run status
    - expect: Run status transitions to 'Failed'
    - expect: Error message is displayed in the run output
    - expect: Specific error details are shown (e.g., 'variable not defined', 'syntax error')
    - expect: User can view full error log
  3. Click 'Retry' button (if available)
    - expect: Option to retry or create a new run is available
    - expect: User can fix the configuration and retry

#### 6.8. View Run History and Timeline

**File:** `tests/runs-management/view-run-history-and-timeline.spec.ts`

**Steps:**
  1. Navigate to a workspace's Runs tab
    - expect: Runs list shows all historical runs
  2. View the chronological list of runs
    - expect: Runs are sorted by creation time (newest first)
    - expect: Each run shows timestamp, type, and status
    - expect: A visual timeline or history view may be available
  3. Click on an older run to view its details
    - expect: Historical run details are accessible
    - expect: Output and logs from past runs are preserved

### 7. Variables Management

**Seed:** `tests/seed.spec.ts`

#### 7.1. View Workspace Variables

**File:** `tests/variables-management/view-workspace-variables.spec.ts`

**Steps:**
  1. Navigate to a workspace detail view
    - expect: Workspace details are displayed
  2. Click on the 'Variables' tab
    - expect: Variables list is displayed
    - expect: Each variable shows: key, value (masked if sensitive), type
    - expect: Terraform variables and environment variables are shown
    - expect: If no variables exist, an appropriate empty state is shown

#### 7.2. Create New Variable

**File:** `tests/variables-management/create-new-variable.spec.ts`

**Steps:**
  1. Navigate to a workspace's Variables tab
    - expect: Variables list is visible
  2. Click 'Add Variable' or 'Create Variable' button
    - expect: A variable creation dialog is displayed
  3. Enter 'region' in the Key field
    - expect: Key field accepts input
  4. Enter 'us-east-1' in the Value field
    - expect: Value field accepts input
  5. Select 'Terraform Variable' as the type
    - expect: Type selection is available (Terraform Variable or Environment Variable)
  6. Click 'Save' or 'Create' button
    - expect: The variable is created successfully
    - expect: A success notification is displayed
    - expect: The new variable appears in the variables list

#### 7.3. Create Sensitive Variable

**File:** `tests/variables-management/create-sensitive-variable.spec.ts`

**Steps:**
  1. Navigate to a workspace's Variables tab
    - expect: Variables list is visible
  2. Click 'Add Variable' button
    - expect: Variable creation dialog is displayed
  3. Enter 'api_key' in the Key field
    - expect: Key field accepts input
  4. Enter a sensitive value in the Value field
    - expect: Value field accepts input
  5. Check the 'Sensitive' checkbox
    - expect: Sensitive checkbox is checked
    - expect: Value may be masked in the UI
  6. Click 'Save' button
    - expect: The sensitive variable is created
    - expect: Value is masked in the variables list (shown as asterisks or 'sensitive')
    - expect: Variable is marked as sensitive

#### 7.4. Edit Variable

**File:** `tests/variables-management/edit-variable.spec.ts`

**Steps:**
  1. Navigate to a workspace's Variables tab
    - expect: Variables list is visible
  2. Click on a variable or its edit icon
    - expect: Variable edit dialog is displayed
    - expect: Form fields are populated with current values
  3. Modify the Value field
    - expect: Value field accepts the new value
  4. Click 'Save' button
    - expect: The variable is updated successfully
    - expect: A success notification is displayed
    - expect: The updated value is reflected in the variables list

#### 7.5. Delete Variable

**File:** `tests/variables-management/delete-variable.spec.ts`

**Steps:**
  1. Navigate to a workspace's Variables tab
    - expect: Variables list is visible
  2. Click the delete icon for a specific variable
    - expect: A confirmation dialog appears
  3. Click 'Confirm' or 'Delete'
    - expect: The variable is deleted successfully
    - expect: A success notification is displayed
    - expect: The variable is removed from the list

#### 7.6. Variable Validation

**File:** `tests/variables-management/variable-validation.spec.ts`

**Steps:**
  1. Open the variable creation form
    - expect: Form is displayed
  2. Attempt to submit without entering a Key
    - expect: Validation error appears
    - expect: Key field is marked as required
    - expect: Form submission is prevented
  3. Enter a duplicate key that already exists
    - expect: Validation error indicates duplicate key
    - expect: Form submission is prevented
  4. Fill all required fields correctly
    - expect: Validation passes
    - expect: Form can be submitted

#### 7.7. Environment Variables vs Terraform Variables

**File:** `tests/variables-management/environment-vs-terraform-variables.spec.ts`

**Steps:**
  1. Create a Terraform variable
    - expect: Variable is created with type 'Terraform Variable'
  2. Create an Environment variable
    - expect: Variable is created with type 'Environment Variable'
  3. Execute a run
    - expect: Terraform variables are passed as -var flags
    - expect: Environment variables are set in the execution environment
    - expect: Both variable types are correctly applied during run

### 8. Modules Management

**Seed:** `tests/seed.spec.ts`

The Modules admin page lists Caster's module sources (git repositories from its settings) and the
Modules each one provides. Modules are added by changing a source's repository, not on this page.
Except for the first test, the specs mock `/api/modules` and `/api/modules/sources`, so they need no git server.

#### 8.1. View Modules List

**File:** `tests/modules-management/view-modules-list.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/admin?section=Modules
    - expect: The sources table shows Name, Status, Modules, Projects and Last Updated
    - expect: The API's own sources are listed, or 'No module sources are configured' is shown, with no error
  2. Open the page with two sources (mocked from here on)
    - expect: Each source has a row with its description and how many Modules it has
    - expect: A source's Modules are hidden until it is opened
  3. Search for a Module by name
    - expect: Its source opens and shows only the match, counted as '1 of 2'
    - expect: Sources without a match are hidden
  4. Search for something no source has
    - expect: 'No sources or Modules match "..."' is shown
  5. Click 'Clear Search'
    - expect: Every source is listed again

#### 8.2. Add a GitLab Project

**File:** `tests/modules-management/add-gitlab-project.spec.ts`

**Steps:**
  1. Click 'Add a GitLab Project' on a GitLab source
    - expect: The 'Sync a GitLab Project' dialog is displayed with 'Sync' disabled
  2. Enter text that is not a number
    - expect: 'GitLab Project ID must be a number.' is shown and 'Sync' stays disabled
  3. Enter a project's ID and click 'Sync'
    - expect: The dialog closes and the project's Module is listed under the source

#### 8.3. View Module Details and Versions

**File:** `tests/modules-management/view-module-details-and-versions.spec.ts`

**Steps:**
  1. Click 'Show details for' a source
    - expect: Each of its Modules shows its name, path, latest version and description
    - expect: A Module without a version shows 'No version'
  2. Click 'Hide details for' the source
    - expect: Its Modules are hidden

#### 8.4. Refresh a Module Source

**File:** `tests/modules-management/refresh-module-source.spec.ts`

**Steps:**
  1. Open a source whose Module the API lists at v1.0.0 (mocked)
    - expect: The Module shows v1.0.0
  2. Click 'Refresh' on the source, with the API listing v1.1.0 after the sync
    - expect: The sync request names that source, and the list is read again
    - expect: The Module shows the new latest version

#### 8.5. Delete Module

**File:** `tests/modules-management/delete-module.spec.ts`

**Steps:**
  1. Open a source
    - expect: A Module still in its source has no Delete button
  2. Open 'Not in a configured source'
    - expect: A Module no longer in its source is marked 'Not in source' and has a Delete button
  3. Click Delete, then 'No'
    - expect: The Module is kept
  4. Click Delete, then 'Delete'
    - expect: The Module is deleted and removed from the list

#### 8.6. View Module Source Sync Failures

**File:** `tests/modules-management/view-module-source-sync-failures.spec.ts`

**Steps:**
  1. Open the page when one source failed its last sync
    - expect: That source shows 'Last sync failed' and the error; the others show 'Updated'
    - expect: No snack bar or dialog is shown
    - expect: Its Modules from the last successful sync are still listed
  2. Refresh a source whose sync fails
    - expect: The API's error is shown in a snack bar
  3. Click 'Refresh All Sources' when a source that was healthy now fails
    - expect: A snack bar names only that source, and its row shows 'Last sync failed'
  4. Open the page with no module sources configured
    - expect: The page says so, and 'Refresh All Sources' is disabled

### 9. Designs Management

**Seed:** `tests/seed.spec.ts`

#### 9.1. View Designs List

**File:** `tests/designs-management/view-designs-list.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/designs (or admin section)
    - expect: Designs page loads successfully
    - expect: Designs list is displayed
    - expect: Each design shows: name, description
    - expect: If no designs exist, an appropriate empty state is shown

#### 9.2. Create New Design

**File:** `tests/designs-management/create-new-design.spec.ts`

**Steps:**
  1. Navigate to Designs section
    - expect: Designs list is visible
  2. Click 'Create Design' or 'Add Design' button
    - expect: A design creation dialog is displayed
  3. Enter 'Test Design' in the Name field
    - expect: Name field accepts input
  4. Enter design description
    - expect: Description field accepts input
  5. Click 'Save' or 'Create' button
    - expect: The design is created successfully
    - expect: A success notification is displayed
    - expect: The new design appears in the designs list

#### 9.3. Edit Design

**File:** `tests/designs-management/edit-design.spec.ts`

**Steps:**
  1. Navigate to Designs section
    - expect: Designs list is visible
  2. Click on a design or its edit icon
    - expect: Design edit dialog is displayed
    - expect: Form fields are populated with current values
  3. Modify the description
    - expect: Description field accepts new value
  4. Click 'Save' button
    - expect: The design is updated successfully
    - expect: A success notification is displayed
    - expect: Updated values are reflected in the list

#### 9.4. Delete Design

**File:** `tests/designs-management/delete-design.spec.ts`

**Steps:**
  1. Navigate to Designs section
    - expect: Designs list is visible
  2. Click delete icon for a specific design
    - expect: A confirmation dialog appears
  3. Click 'Confirm' or 'Delete'
    - expect: The design is deleted successfully
    - expect: A success notification is displayed
    - expect: The design is removed from the list

#### 9.5. Add A Module To A Design

**File:** `tests/designs-management/add-module-to-design.spec.ts`

**Requires:** the test module catalog in `caster/module-catalog/` served by Caster's module source. In the dev stack that means the AppHost running with `Launch__Gitea=true` and `caster/module-catalog/publish.sh` run once; the spec skips otherwise. Blank Machine has a required `vm_name`, a bool `enable_backup` (default false) and a number `cpus` (default 4); Router / Gateway has a required `wan_network`; both are tagged v1.0.0 and v1.1.0.

**Steps:**
  1. Open a design, click Add Module and pick Blank Machine
    - expect: Its variables open before anything is created, with v1.1.0 selected, the name `Blank_Machine`, `enable_backup` false and `cpus` 4
    - expect: Add is disabled until the required `vm_name` is filled
  2. Fill `vm_name` and click Add
    - expect: The dialog closes and a `Blank_Machine` card is shown
    - expect: It is saved with version v1.1.0 and the `vm_name` value
  3. Edit the module and clear `vm_name`
    - expect: "Required" is shown and Save is disabled

#### 9.6. Default Module Names Are Valid And Unique

**File:** `tests/designs-management/add-module-to-design.spec.ts`

**Requires:** the test module catalog (see 9.5).

**Steps:**
  1. Add Blank Machine twice
    - expect: The defaults are `Blank_Machine`, then `Blank_Machine_2`
  2. Pick Router / Gateway
    - expect: The default name is `Router_Gateway`
  3. Change its name to `2 routers`
    - expect: "Must start with a letter or _, then letters, numbers, - and _ only" at once, and Add disabled
  4. Put `Router_Gateway` back and Add
    - expect: The design holds `Blank_Machine`, `Blank_Machine_2` and `Router_Gateway`

### 10. Host Machines Management

**Seed:** `tests/seed.spec.ts`

#### 10.1. View Host Machines List

**File:** `tests/host-machines-management/view-host-machines-list.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/admin
    - expect: Admin page loads
  2. Click on 'Host Machines' in the sidebar
    - expect: Host Machines list is displayed
    - expect: Each host shows: name, address, status, max concurrent runs
    - expect: If no hosts exist, an appropriate empty state is shown

#### 10.2. Add New Host Machine

**File:** `tests/host-machines-management/add-new-host-machine.spec.ts`

**Steps:**
  1. Navigate to admin Host Machines section
    - expect: Host Machines list is visible
  2. Click 'Add Host Machine' button
    - expect: A host machine creation dialog is displayed
  3. Enter 'terraform-host-01' in the Name field
    - expect: Name field accepts input
  4. Enter host address or IP
    - expect: Address field accepts input
  5. Set max concurrent runs (e.g., '5')
    - expect: Max runs field accepts numeric input
  6. Click 'Save' or 'Add' button
    - expect: The host machine is added successfully
    - expect: A success notification is displayed
    - expect: The new host appears in the list

#### 10.3. Edit Host Machine

**File:** `tests/host-machines-management/edit-host-machine.spec.ts`

**Steps:**
  1. Navigate to admin Host Machines section
    - expect: Host Machines list is visible
  2. Click on a host machine or its edit icon
    - expect: Host machine edit dialog is displayed
    - expect: Form fields are populated with current values
  3. Modify the max concurrent runs
    - expect: Field accepts new value
  4. Click 'Save' button
    - expect: The host machine is updated successfully
    - expect: A success notification is displayed
    - expect: Updated values are reflected

#### 10.4. Delete Host Machine

**File:** `tests/host-machines-management/delete-host-machine.spec.ts`

**Steps:**
  1. Navigate to admin Host Machines section
    - expect: Host Machines list is visible
  2. Click delete icon for a specific host
    - expect: A confirmation dialog appears
  3. Click 'Confirm' or 'Delete'
    - expect: The host machine is deleted successfully
    - expect: A success notification is displayed
    - expect: The host is removed from the list

### 11. Users and Permissions Management

**Seed:** `tests/seed.spec.ts`

#### 11.1. View Users List

**File:** `tests/users-and-permissions/view-users-list.spec.ts`

**Steps:**
  1. Navigate to http://localhost:4310/admin
    - expect: Admin page loads
  2. Click on 'Users' in the sidebar
    - expect: Users list is displayed
    - expect: Each user shows: username, name, role
    - expect: Pagination controls are visible if there are many users

#### 11.2. Search Users

**File:** `tests/users-and-permissions/search-users.spec.ts`

**Steps:**
  1. Navigate to admin Users section
    - expect: Users list is visible
  2. Enter a search term in the search box
    - expect: The list filters to show only matching users
    - expect: Search works on username and name
  3. Clear the search box
    - expect: All users are displayed again

#### 11.3. View User Details

**File:** `tests/users-and-permissions/view-user-details.spec.ts`

**Steps:**
  1. Navigate to admin Users section
    - expect: Users list is visible
  2. Click on a user name
    - expect: User details page is displayed
    - expect: User information is shown: username, name, email, ID
    - expect: User's permissions and roles are listed

#### 11.4. View Permissions List

**File:** `tests/users-and-permissions/view-permissions-list.spec.ts`

**Steps:**
  1. Navigate to admin section
    - expect: Admin page loads
  2. Click on 'Permissions' in the sidebar
    - expect: Permissions management page is displayed
    - expect: List of all permissions is shown
    - expect: Each permission shows: key, description, users with that permission

#### 11.5. Assign Permission to User

**File:** `tests/users-and-permissions/assign-permission-to-user.spec.ts`

**Steps:**
  1. Navigate to a user's detail page
    - expect: User details and permissions are displayed
  2. Click 'Add Permission' button
    - expect: Permission selection dialog appears
  3. Select a permission from the dropdown
    - expect: Available permissions are listed
    - expect: A permission can be selected
  4. Click 'Add' or 'Save' button
    - expect: The permission is assigned to the user
    - expect: A success notification is displayed
    - expect: The permission appears in the user's permissions list

#### 11.6. Remove Permission from User

**File:** `tests/users-and-permissions/remove-permission-from-user.spec.ts`

**Steps:**
  1. Navigate to a user's permissions section
    - expect: User's permissions are displayed
  2. Click remove icon for a specific permission
    - expect: A confirmation dialog appears
  3. Click 'Confirm' or 'Remove'
    - expect: The permission is removed from the user
    - expect: A success notification is displayed
    - expect: The permission no longer appears in the user's list

#### 11.7. Project-Level User Permissions

**File:** `tests/users-and-permissions/project-level-user-permissions.spec.ts`

**Steps:**
  1. Navigate to a Project detail page
    - expect: Project details are displayed
  2. Click on 'Users' or 'Permissions' tab
    - expect: List of users with access to this project is displayed
    - expect: Each user shows their permissions for this project
  3. Click 'Add User' button
    - expect: User selection dialog appears
  4. Select a user and assign project permissions
    - expect: User is added to project with specified permissions
    - expect: User can now access this project based on permissions

#### 11.8. Add New User

**File:** `tests/users-and-permissions/add-new-user.spec.ts`

The Add User flow opens a modal built on the shared `crucible-dialog` component from
`@cmusei/crucible-common`, replacing an inline editable table row. Its structural and
accessibility contract is covered separately by 17.7.

**Steps:**
  1. Navigate to the admin Users section and click the Add User button in the ID column header
    - expect: The Add User modal opens with User ID, Name, and Role fields
    - expect: Create is disabled while the form is invalid or untouched
  2. Enter an ID that is not a GUID
    - expect: An error states the User ID must be a valid GUID
    - expect: Create remains disabled
  3. Enter a name shorter than 4 characters
    - expect: An error states the minimum length
    - expect: Create remains disabled
  4. Enter a valid GUID and name
    - expect: No validation errors remain and Create is enabled
  5. Select a Role
    - expect: The seeded system roles (Observer, Content Developer, Administrator) are offered alongside 'None Locally'
  6. Click Create
    - expect: The user is created with the id, name, and selected role
    - expect: The modal closes and the new user appears in the list showing that role
  7. Reopen the modal, fill it in, and click Cancel
    - expect: The modal closes, no user is created, and no POST is issued
    - expect: Reopening presents an empty form
  8. Fill in valid values and press Enter from a text field
    - expect: The form submits and the user is created
    - expect: Role defaults to 'None Locally' when the select is untouched

### 12. Pools Management

**Seed:** `tests/seed.spec.ts`

#### 12.1. View Pools List

**File:** `tests/pools-management/view-pools-list.spec.ts`

**Steps:**
  1. Seed a pool with a unique name through the API, then navigate to http://localhost:4310/admin?section=VLANs
    - expect: The Pools tab is selected
    - expect: The Pools tab has a Search box, and Add New Pool and About pools buttons in the actions column header
    - expect: The table has Pool Name, Default, Partitions and VLANs In Use columns
    - expect: The seeded pool's row has no Default mark and shows "-" for Partitions and VLANs In Use until it is opened
    - expect: The row's Delete and Rename buttons are enabled

#### 12.2. Create New Pool

**File:** `tests/pools-management/create-new-pool.spec.ts`

**Steps:**
  1. Navigate to the VLANs admin section
    - expect: The Pools table is visible
  2. Click Add New Pool
    - expect: The pool is created straight away, with no dialog (POST returns 201)
    - expect: The API names it "New Pool", and it is not the default pool
    - expect: An "Added New Pool" notification is displayed
    - expect: A "New Pool" row is listed

#### 12.3. View Pool Details

**File:** `tests/pools-management/view-pool-details.spec.ts`

**Steps:**
  1. Seed a pool through the API and navigate to the VLANs admin section
    - expect: The pool's row is closed (aria-expanded is false)
  2. Click the pool's row
    - expect: The row opens its partitions in place, under the row
    - expect: An Add New Partition button is shown
    - expect: All of the new pool's VLANs are listed as not in any partition, with a Show button
    - expect: The row now counts 0 partitions and "0 / <n>" VLANs in use
  3. Click the row again
    - expect: The partitions close

#### 12.4. Delete Pool

**File:** `tests/pools-management/delete-pool.spec.ts`

**Steps:**
  1. Seed a pool through the API and navigate to the VLANs admin section
    - expect: The pool is listed
  2. Click the row's "Delete <pool name>" button
    - expect: A Delete Pool dialog asks "Are you sure that you want to delete <pool name>?"
  3. Click Delete
    - expect: A "Deleted <pool name>" notification is displayed
    - expect: The pool is removed from the list

### 13. Search and Filtering

**Seed:** `tests/seed.spec.ts`

#### 13.1. Global Search Functionality

**File:** `tests/search-and-filtering/global-search-functionality.spec.ts`

**Steps:**
  1. Locate the global search bar in the topbar
    - expect: Search bar is visible
  2. Enter a search term (e.g., project name or directory name)
    - expect: Search suggestions appear
    - expect: Results show matching projects, directories, workspaces
  3. Select a result from the search suggestions
    - expect: User is navigated to the selected resource detail page

#### 13.2. Filter by Project

**File:** `tests/search-and-filtering/filter-by-project.spec.ts`

**Steps:**
  1. Navigate to Directories or Workspaces section
    - expect: List is displayed
  2. Locate the Project filter dropdown
    - expect: Project filter is available
  3. Select a specific project from the dropdown
    - expect: The list filters to show only items belonging to the selected project
    - expect: Other projects' items are hidden
  4. Clear the filter
    - expect: All items are displayed again

#### 13.3. Filter by Status

**File:** `tests/search-and-filtering/filter-by-status.spec.ts`

Administration → Workspaces lists active runs with their status as a plain word, and its
Search matches it. There is no separate status dropdown.

**Steps:**
  1. Navigate to Administration → Workspaces
    - expect: The active runs table has a Status column
  2. Search for 'Applied'
    - expect: An applied run is no longer active, so the table says `No active runs match "Applied"`
  3. Click Clear Search
    - expect: The search box is empty

#### 13.4. Advanced Filtering with Multiple Criteria

**File:** `tests/search-and-filtering/advanced-filtering-multiple-criteria.spec.ts`

**Steps:**
  1. Navigate to a list view (e.g., Workspaces)
    - expect: List is displayed
  2. Apply multiple filters (e.g., Project and Status)
    - expect: The list filters to show only items matching all criteria
    - expect: Results are narrowed down by each filter
  3. Clear all filters
    - expect: All items are displayed again

### 14. Real-time Updates and SignalR

**Seed:** `tests/seed.spec.ts`

#### 14.1. Real-time Run Status Updates

**File:** `tests/real-time-updates/real-time-run-status-updates.spec.ts`

**Steps:**
  1. Open two browser windows/tabs, both logged in as admin
    - expect: Both windows are authenticated
  2. In window 1, navigate to a workspace's Runs tab
    - expect: Runs list is displayed in window 1
  3. In window 2, create a new run
    - expect: Run is created in window 2
  4. Observe window 1 without refreshing
    - expect: Window 1 receives real-time update via SignalR
    - expect: Runs list in window 1 updates automatically to show the new run
    - expect: Run status updates are reflected in real-time
    - expect: No manual refresh is required

#### 14.2. Real-time Workspace Updates

**File:** `tests/real-time-updates/real-time-workspace-updates.spec.ts`

**Steps:**
  1. Open two browser windows, both logged in and viewing a project's workspaces
    - expect: Both windows show workspaces list
  2. In window 1, create or edit a workspace
    - expect: Workspace is created or updated in window 1
  3. Observe window 2 without refreshing
    - expect: Window 2 receives real-time update
    - expect: Workspaces list updates automatically in window 2

#### 14.3. SignalR Connection Establishment

**File:** `tests/real-time-updates/signalr-connection-establishment.spec.ts`

**Steps:**
  1. Open browser developer console
    - expect: Console is open
  2. Log in and navigate to main application
    - expect: Application loads
  3. Check console logs for SignalR connection messages
    - expect: Console shows SignalR connection established
    - expect: No connection errors are displayed
    - expect: Relevant hubs are joined successfully

#### 14.4. SignalR Reconnection on Network Interruption

**File:** `tests/real-time-updates/signalr-reconnection-on-network-interruption.spec.ts`

**Steps:**
  1. Log in with SignalR connected
    - expect: SignalR connection is active
  2. Simulate network disconnection (using browser dev tools)
    - expect: Network connection is lost
  3. Restore network connection
    - expect: SignalR automatically attempts to reconnect
    - expect: Console logs show reconnection attempts
    - expect: Real-time updates resume once reconnected

### 15. Error Handling and Validation

**Seed:** `tests/seed.spec.ts`

#### 15.1. API Error Display

**File:** `tests/error-handling/api-error-display.spec.ts`

**Steps:**
  1. Trigger an API error (e.g., try to create a project with invalid data)
    - expect: API returns an error response
  2. Observe the application response
    - expect: An error notification or message is displayed to the user
    - expect: The error message is clear and actionable
    - expect: Form submission is prevented
    - expect: User can correct the error and retry

#### 15.2. Network Error Handling

**File:** `tests/error-handling/network-error-handling.spec.ts`

**Steps:**
  1. Disconnect from network while on application page
    - expect: Network connection is lost
  2. Attempt to perform an action (e.g., create workspace)
    - expect: Application detects network error
    - expect: An appropriate error message is displayed (e.g., 'Network error, please check connection')
    - expect: Action fails gracefully without crashing
  3. Restore network connection
    - expect: Application resumes normal operation
    - expect: User can retry the action

#### 15.3. Required Field Validation

**File:** `tests/error-handling/required-field-validation.spec.ts`

**Steps:**
  1. Open any form with required fields (e.g., create project)
    - expect: Form is displayed
  2. Leave required fields empty and attempt to submit
    - expect: Validation errors are displayed for each required field
    - expect: Error messages clearly indicate which fields are required
    - expect: Form submission is prevented
    - expect: Required fields are visually highlighted

#### 15.4. Terraform Syntax Error Handling

**File:** `tests/error-handling/terraform-syntax-error-handling.spec.ts`

**Steps:**
  1. Create or edit a file in a directory with invalid Terraform syntax
    - expect: File is saved
  2. Create a run for the workspace using this directory
    - expect: Run is created and begins planning
  3. Monitor the run status
    - expect: Run status transitions to 'Failed'
    - expect: Terraform syntax error is displayed in the run output
    - expect: Error message indicates the specific syntax issue
    - expect: Line numbers are shown if available

#### 15.5. Unauthorized Action Handling

**File:** `tests/error-handling/unauthorized-action-handling.spec.ts`

**Steps:**
  1. Log in as a user without System Admin permissions
    - expect: User is authenticated
  2. Attempt to access /admin or perform an admin action
    - expect: Access is denied
    - expect: An appropriate error message is displayed (e.g., 'You do not have permission')
    - expect: User is redirected or action is prevented

#### 15.6. Duplicate Name Validation

**File:** `tests/error-handling/duplicate-name-validation.spec.ts`

**Steps:**
  1. Create a project with a specific name
    - expect: Project is created successfully
  2. Attempt to create another project with the same name
    - expect: Validation error is displayed indicating duplicate name
    - expect: Form submission is prevented
    - expect: User is prompted to choose a different name

#### 15.7. Workspace Lock Enforcement

**File:** `tests/error-handling/workspace-lock-enforcement.spec.ts`

Caster has no per-workspace lock a user can set (see 5.7). The workspace lock in the
API is an internal mutex held while a run executes. The user-facing way to stop
workspace operations is the global "Disable Workspace Operations" switch in the admin
Workspaces settings.

**Steps:**
  1. Navigate to Administration → Workspaces
    - expect: The 'Disable Workspace Operations' switch is shown at the end of the toolbar and is enabled for the admin

#### 15.8. File Names Cannot Leave The Working Directory

**File:** `tests/error-handling/file-name-validation.spec.ts`

**Steps:**
  1. Try to add files named `../escape.tf`, `nested/main.tf`, `..` and ` padded.tf`
    - expect: Each shows "One or more validation errors occurred.", whose Error Details give the rule: not . or .., no path separators or control characters, no leading or trailing whitespace
    - expect: None of them is created
  2. Add `my vars.auto.tfvars`
    - expect: A space inside a name stays allowed, and the file is listed

### 16. Integration with Alloy

**Seed:** `tests/seed.spec.ts`

#### 16.1. Directory Selection from Alloy

**File:** `tests/integration-alloy/directory-selection-from-alloy.spec.ts`

**Steps:**
  1. Navigate to Alloy application (http://localhost:4403)
    - expect: Alloy application loads
  2. Create or edit an Event Template
    - expect: Event Template form is displayed
  3. Check the Caster Directory dropdown
    - expect: Dropdown is populated with directories from Caster API
    - expect: Directories from all accessible projects are shown
    - expect: Directory names are displayed clearly
  4. Select a Caster Directory
    - expect: Directory is selected
    - expect: Directory ID is stored in the Event Template

#### 16.2. Workspace Creation via Alloy Event Launch

**File:** `tests/integration-alloy/workspace-creation-via-alloy-event-launch.spec.ts`

**Steps:**
  1. In Alloy, create an Event from a template with Caster Directory configured
    - expect: Event is created
  2. Monitor the event status in Alloy
    - expect: Event status changes to 'Planning'
    - expect: Alloy calls Caster API to create a workspace from the configured directory
  3. In Caster, navigate to the project's workspaces
    - expect: A new workspace is created automatically by Alloy
    - expect: Workspace name corresponds to the Alloy event
    - expect: A run is created with status 'Planning'
  4. Monitor the run status
    - expect: Run status transitions to 'Planned' then 'Applying'
    - expect: Infrastructure is provisioned
    - expect: Run status transitions to 'Applied'
    - expect: Event in Alloy transitions to 'Active'

#### 16.3. Workspace Destruction via Alloy Event End

**File:** `tests/integration-alloy/workspace-destruction-via-alloy-event-end.spec.ts`

**Steps:**
  1. In Alloy, end an active event that has a Caster workspace
    - expect: Event status changes to 'Ending'
  2. Monitor the teardown process in Alloy
    - expect: Alloy calls Caster API to destroy the workspace
  3. In Caster, navigate to the workspace's runs
    - expect: A new destroy run is created
    - expect: Destroy run status transitions to 'Planning'
    - expect: Destroy plan shows resources to be destroyed
  4. Monitor the destroy run
    - expect: Run status transitions to 'Applying'
    - expect: Infrastructure resources are destroyed
    - expect: Run status transitions to 'Applied' or 'Destroyed'
    - expect: Event in Alloy transitions to 'Ended'

### 17. Accessibility and Usability

**Seed:** `tests/seed.spec.ts`

#### 17.1. Keyboard Navigation

**File:** `tests/accessibility/keyboard-navigation.spec.ts`

**Steps:**
  1. Navigate to the home page
    - expect: Home page is loaded
  2. Use Tab key to navigate through interactive elements
    - expect: Focus moves sequentially through all interactive elements
    - expect: Focus indicator is clearly visible
    - expect: All buttons, links, and form fields are accessible via keyboard
  3. Use Shift+Tab to navigate backwards
    - expect: Focus moves backwards through interactive elements
  4. Use Enter or Space to activate buttons and links
    - expect: Buttons and links respond to keyboard activation

#### 17.2. Screen Reader Compatibility

**File:** `tests/accessibility/screen-reader-compatibility.spec.ts`

**Steps:**
  1. Enable a screen reader (e.g., NVDA, JAWS, VoiceOver)
    - expect: Screen reader is active
  2. Navigate through the application
    - expect: Screen reader announces page titles, headings, and landmarks
    - expect: Form labels are properly announced
    - expect: Button purposes are clear
    - expect: Status messages and notifications are announced

#### 17.3. Responsive Layout - Mobile View

**File:** `tests/accessibility/responsive-layout-mobile.spec.ts`

**Steps:**
  1. Resize browser to mobile viewport (e.g., 375x667)
    - expect: Page layout adapts to mobile view
  2. Navigate through the application
    - expect: All content is accessible
    - expect: Navigation menu adapts (e.g., hamburger menu)
    - expect: Forms and tables are usable on small screens
    - expect: No horizontal scrolling is required
    - expect: Touch targets are appropriately sized

#### 17.4. Responsive Layout - Desktop View

**File:** `tests/accessibility/responsive-layout-desktop.spec.ts`

**Steps:**
  1. View application in standard desktop resolution (e.g., 1920x1080)
    - expect: Page layout utilizes desktop space effectively
  2. Resize window to various widths
    - expect: Layout adapts smoothly to different window sizes
    - expect: No content is cut off or inaccessible
    - expect: Sidebar and main content adjust appropriately

#### 17.5. Focus Management in Dialogs

**File:** `tests/accessibility/focus-management-dialogs.spec.ts`

**Steps:**
  1. Open a dialog (e.g., create project)
    - expect: Dialog opens
  2. Check focus behavior
    - expect: Focus is moved to the dialog when it opens
    - expect: Focus is trapped within the dialog (Tab cycles through dialog elements only)
    - expect: Escape key closes the dialog
    - expect: When dialog closes, focus returns to the triggering element

#### 17.6. Loading States and Feedback

**File:** `tests/accessibility/loading-states-feedback.spec.ts`

**Steps:**
  1. Trigger an action that takes time (e.g., create run)
    - expect: Action is initiated
  2. Observe the UI during processing
    - expect: A loading indicator (spinner, progress bar) is displayed
    - expect: Submit button is disabled during processing
    - expect: User receives feedback that the action is in progress
    - expect: Loading state is announced to screen readers
  3. Wait for action to complete
    - expect: Loading indicator disappears
    - expect: Success or error message is displayed
    - expect: UI updates to reflect the completed action

#### 17.7. Add User Modal - Crucible Modal Spec Compliance

**File:** `tests/accessibility/add-user-dialog-modal-spec-compliance.spec.ts`

Asserts that Caster's Add User modal keeps the contract of the shared
`crucible-dialog` component and the platform modal design specification
(`design-specs/angular/modals.md` in the crucible-development repository). The
functional create/cancel behavior is covered by 11.8; this scenario covers structure,
button conventions, and accessibility so a regression names the rule it broke.

Runs **once per theme (light and dark)**. Everything below is theme-agnostic by
design, so a rule that holds in light must hold in dark too; the theme-specific
expectations are 17.8.

**Steps:**
  1. Open the Add User modal from the admin Users section
    - expect: The dialog's template root is the shared `crucible-dialog` component (§6b)
    - expect: Structure is title → content → actions, with an `<h2>` title, all fields inside the content wrapper, and actions aligned end (§2)
    - expect: A single `<form>` wraps both content and actions (§2b)
    - expect: No ad-hoc flex action rows (§8)
  2. Inspect the action buttons
    - expect: DOM order is Cancel then Create, and Create renders right-most (§3)
    - expect: Exactly one filled button and one outlined button; no elevated/raised and no `color` attribute (§3)
    - expect: Labels are Title Case verbs, not ALL-CAPS (§3)
    - expect: No positive `tabindex` anywhere in the dialog (§3, §7)
    - expect: The primary is `type="submit"` (§2b)
  3. Inspect the dialog's accessible name and roles
    - expect: `role="dialog"` with `aria-labelledby` pointing at the title element (§7)
    - expect: No hand-added `role="dialog"`/`aria-modal` inside the shared component (§7)
  4. Check initial focus
    - expect: Focus lands on the first field, never the disabled primary (§7)
  5. Tab and Shift+Tab through the dialog
    - expect: Focus follows DOM order (User ID → Name → Role → Cancel) and reverses correctly (§7)
    - expect: The focus indicator is not suppressed (§7, WCAG 2.4.7)
  6. Enter an invalid User ID and blur the field
    - expect: The `<mat-error>` is wired to the input via `aria-describedby` and `aria-invalid="true"` (§7)
    - expect: The message names the field and describes the fix (§7)
    - expect: Error color comes from the `--mat-sys-error` token, not a literal hex (§5)
  7. Inspect computed styling
    - expect: The dialog font resolves to the theme's body-font token (§4)
    - expect: Content padding is inherited from the Material wrapper and the body scrolls (§5)
    - expect: No inline `style` attributes in the dialog (§8)
    - expect: Width respects the viewport (§5)
  8. Press Escape, then click the backdrop
    - expect: The dialog stays open both times — `guardUnsavedWork` protects in-progress input, leaving Cancel as the deliberate way out (§7)
  9. Run axe against the open dialog
    - expect: No violations of dialog-name, label, button-name, ARIA-value, or ARIA-input-name rules (§7, §9)
    - expect: No `color-contrast` violations (WCAG 1.4.3) — the outlined Cancel label and focused field labels are drawn in `--mat-sys-primary`, which takes each mode's configured primary (see 17.9)
    - note: the dialog's running animations are awaited first; Material fades `mat-error` in, and axe would otherwise measure a half-faded colour
  10. Close via Cancel
    - expect: Focus returns to the Add User button that opened the dialog (§7)

#### 17.8. Add User Modal - Light and Dark Theming

**File:** `tests/accessibility/add-user-dialog-theming.spec.ts`

The modal spec requires dialogs to take their colours from M3 system tokens so both
themes are correct automatically, and to be spot-checked in light and dark (§5, §7,
§10). 17.7 runs the theme-agnostic rules in both themes; this scenario asserts what is
specific to theming. Contrast is computed directly here as well as by axe's
`color-contrast` rule in 17.7: measuring the modal's own pairs also pins that the text
tracks the theme token and that the palette inverts in the right direction.

**Steps:**
  1. Open the modal in light theme, sample its colours, then repeat in dark theme
    - expect: The CDK overlay inherits the theme in both cases (it is appended outside the app root, so a dialog could otherwise render light-on-light in a dark app)
  2. Compare the two samples
    - expect: Text colour and painted surface both differ between themes — identical samples would mean the colours are hardcoded
    - expect: The inversion runs the right way: dark text on a light surface in light theme, light text on a dark surface in dark theme
  3. Check each theme's text against its surface
    - expect: The dialog's text colour tracks `--mat-sys-on-surface` rather than being set per dialog (§5)
    - expect: Body text meets 4.5:1 and the title meets 3:1 (WCAG 1.4.3)
  4. Trigger a validation error and measure its contrast in both themes
    - expect: The error colour differs between themes (M3 ships a light/dark pair)
    - expect: The error text meets 4.5:1 in both themes
    - note: regression guard — a hardcoded `--mat-sys-error` inside `.darkMode` (overriding the generated `light-dark()` pair) measured 2.01:1 on the dark surface; the generated dark tone gives 7.66:1

#### 17.9. Theme Contrast and Color Settings Compliance

**File:** `tests/accessibility/theme-contrast-compliance.spec.ts`

Checks real WCAG contrast on the home page and the Add User dialog, and the color
settings contract from the Crucible colors design spec
(`design-specs/angular/colors.md` in the crucible-development repository). Expected
colours are read from the served `settings.json` / `settings.shared.json` /
`settings.env.json` (deep-merged in that order), not hardcoded, so an environment that
overrides them still passes as long as the app applies what it was given.

Runs **once per theme (light and dark)**. Read-only: nothing is seeded, and the Add User
dialog is dismissed via Cancel without submitting. The theme is restored to light
afterwards because it persists per user.

**Steps:**
  1. Open the home page and measure text contrast (WCAG 1.4.3)
    - expect: The "My Projects" title, a text column header, and the top bar text each meet 4.5:1 (3:1 for large text) against the surface they are painted on
    - expect: The page content inverts the right way — dark-on-light in light theme, light-on-dark in dark theme
  2. Measure the "Add New Project" icon button (WCAG 1.4.11)
    - expect: Its colour is `--mat-sys-primary`
    - expect: It meets 3:1 against its surface
  3. Compare the applied colours with the effective settings
    - expect: `AppTopBarHexColor`, `AppTopBarHexTextColor`, `AppLightModePrimaryHexColor`, and `AppLightModePrimaryHexTextColor` are defined
    - expect: `--crucible-topbar-background` / `--crucible-topbar-text` equal the top-bar settings in both themes, and the toolbar is painted with them
    - expect: `--mat-sys-primary` / `--mat-sys-on-primary` equal the active mode's settings verbatim; dark falls back to the light key when its own is absent
  4. Open the Add User dialog, fill User ID (a GUID) and Name so Create enables, and measure the buttons without submitting
    - expect: The filled Create button is painted `--mat-sys-primary` and its `on-primary` label meets 4.5:1
    - expect: The outlined Cancel label is `--mat-sys-primary` and meets 4.5:1 on the dialog surface

### 18. Performance and Optimization

**Seed:** `tests/seed.spec.ts`

#### 18.1. Initial Page Load Time

**File:** `tests/performance/initial-page-load-time.spec.ts`

**Steps:**
  1. Clear browser cache and navigate to http://localhost:4310
    - expect: Application loads from scratch
  2. Measure page load time using browser dev tools (Performance tab)
    - expect: Initial page load completes within acceptable time (e.g., < 3 seconds)
    - expect: Time to First Contentful Paint (FCP) is reasonable
    - expect: Time to Interactive (TTI) is acceptable
    - expect: No unnecessary blocking resources

#### 18.2. Large List Performance

**File:** `tests/performance/large-list-performance.spec.ts`

**Steps:**
  1. Navigate to a section with a large list (e.g., Runs or Files with 100+ items)
    - expect: List page loads
  2. Scroll through the list
    - expect: Scrolling is smooth without jank
    - expect: Virtual scrolling or pagination is used for very large lists
    - expect: Browser remains responsive
  3. Apply filters or search
    - expect: Filtering/searching is responsive
    - expect: Results update quickly
    - expect: UI does not freeze during filtering

#### 18.3. API Call Optimization

**File:** `tests/performance/api-call-optimization.spec.ts`

**Steps:**
  1. Open browser dev tools Network tab
    - expect: Network tab is active
  2. Navigate to different sections and perform actions
    - expect: Various API calls are made
  3. Analyze API calls
    - expect: No redundant API calls are made
    - expect: Data is cached appropriately
    - expect: API calls are batched when possible
    - expect: Loading states prevent duplicate requests

#### 18.4. Long Running Operation Handling

**File:** `tests/performance/long-running-operation-handling.spec.ts`

**Steps:**
  1. Create a run that takes several minutes to complete
    - expect: Run is created and begins execution
  2. Observe the UI during the long-running operation
    - expect: UI remains responsive
    - expect: Status updates are shown periodically
    - expect: User can navigate to other pages while run is in progress
    - expect: Progress indicators show the operation is ongoing
    - expect: Real-time updates continue to work

### 19. VLANs Management

**Seed:** `tests/seed.spec.ts`

#### 19.1. View VLAN Pools

**File:** `tests/vlans-management/view-vlan-pools.spec.ts`

**Steps:**
  1. Seed a pool through the API and navigate to http://localhost:4310/admin?section=VLANs
    - expect: Two tabs are visible: Pools and Projects
    - expect: Pools tab is selected by default
  2. Type the pool's name in Search
    - expect: The table narrows to the matching pool
  3. Type a name that matches no pool
    - expect: The table shows 'No data matching the filter "<text>"'
  4. Click Clear
    - expect: Search is empty and the pool is listed again

#### 19.2. Create VLAN Pool

**File:** `tests/vlans-management/create-vlan-pool.spec.ts`

**Steps:**
  1. Navigate to the VLANs admin section and click Add New Pool
    - expect: The pool is created (POST returns 201) and an "Added <name>" notification is displayed
  2. Fetch the pool from the API and reload the page
    - expect: The API returns the pool
    - expect: The pool is still listed after the reload

#### 19.3. Edit VLAN Pool

**File:** `tests/vlans-management/edit-vlan-pool.spec.ts`

**Steps:**
  1. Seed a pool through the API and navigate to the VLANs admin section
    - expect: The pool is listed
  2. Click the row's Rename button
    - expect: A "Rename <pool name>" dialog opens with Name filled in with the current name
    - expect: Save is disabled until the name changes
  3. Enter a new name and click Save
    - expect: A "Renamed <old> to <new>" notification is displayed
    - expect: The row shows the new name and the old name is gone
    - expect: Renaming does not open the pool's row

#### 19.4. Delete VLAN Pool

**File:** `tests/vlans-management/delete-vlan-pool.spec.ts`

**Steps:**
  1. Seed a pool through the API and navigate to the VLANs admin section
    - expect: The pool is listed
  2. Click the row's "Delete <pool name>" button and answer No
    - expect: Dialog closes
    - expect: Pool is not deleted, and its row stays closed
  3. Click the delete button again and click Delete
    - expect: A "Deleted <pool name>" notification is displayed
    - expect: The pool is removed from the list

#### 19.5. View Project VLAN Assignments

**File:** `tests/vlans-management/view-project-vlans.spec.ts`

**Steps:**
  1. Navigate to VLANs admin section
    - expect: VLANs page loads with Pools and Projects tabs
  2. Click on the Projects tab
    - expect: Projects tab is displayed
    - expect: List of projects with their VLAN assignments is shown
    - expect: Each project shows its assigned VLAN pool or range
    - expect: Projects without VLAN assignments are also visible

#### 19.6. Assign VLAN Pool to Project

**File:** `tests/vlans-management/assign-vlan-pool-to-project.spec.ts`

**Steps:**
  1. Navigate to VLANs admin section - Projects tab
    - expect: Projects list is visible
  2. Select a project and click assign or edit VLAN button
    - expect: VLAN assignment dialog opens with pool selection
  3. Select a VLAN pool from the dropdown
    - expect: Available VLAN pools are listed
    - expect: A pool can be selected
  4. Click Save or Assign button
    - expect: VLAN pool is assigned to the project
    - expect: Success notification is displayed
    - expect: Project shows the assigned VLAN pool in the list

#### 19.7. VLAN Permissions Enforcement

**File:** `tests/vlans-management/vlan-permissions-enforcement.spec.ts`

**Steps:**
  1. Seed a pool through the API, and remove ManageVLANs (keeping ViewVLANs) from the user's GET /api/permissions/mine response
    - expect: The real response included ManageVLANs
  2. Navigate to the VLANs admin section
    - expect: Add New Pool is disabled
    - expect: The pool's Delete and Rename buttons are disabled
  3. Click the disabled Rename button
    - expect: No dialog opens and the row stays closed
  4. Click the pool's row
    - expect: The partitions open for viewing, with Add New Partition disabled
  5. Click the Projects tab
    - expect: The Projects tab is selected

### 20. Roles and Permissions Management

**Seed:** `tests/seed.spec.ts`

#### 20.1. View System Roles and Permissions Matrix

**File:** `tests/roles-management/view-system-roles.spec.ts`

**Steps:**
  1. Navigate to Admin section and click on Roles in the sidebar
    - expect: Roles page loads at http://localhost:4310/admin?section=Roles
    - expect: Two tabs are visible: Roles and Project Roles
    - expect: Roles tab is selected by default showing system roles
    - expect: Permissions matrix displays with roles as columns: Administrator, Content Developer, Observer
    - expect: All permissions are listed as rows including: All, CreateProjects, ViewProjects, EditProjects, ManageProjects, ImportProjects, LockFiles, ImportResources, ViewUsers, ManageUsers, ViewWorkspaces, ManageWorkspaces, ViewVLANs, ManageVLANs, ViewRoles, ManageRoles, ViewGroups, ManageGroups, ViewHosts, ManageHosts, ViewModules, ManageModules

#### 20.2. Verify Default Role Permissions

**File:** `tests/roles-management/verify-default-role-permissions.spec.ts`

**Steps:**
  1. Navigate to Roles admin section - Roles tab
    - expect: Permissions matrix is fully displayed
  2. Check Administrator role permissions
    - expect: Administrator has All permission checked and disabled
    - expect: Administrator cannot be modified
  3. Check Content Developer role permissions
    - expect: Content Developer has CreateProjects permission checked
    - expect: Content Developer has appropriate create/edit permissions but not all manage permissions
  4. Check Observer role permissions
    - expect: Observer has ViewProjects, ViewUsers, ViewWorkspaces, ViewVLANs, ViewRoles, ViewGroups, ViewHosts, ViewModules permissions checked
    - expect: Observer has no Create, Edit, Manage, or Delete permissions

#### 20.3. Create New System Role

**File:** `tests/roles-management/create-new-system-role.spec.ts`

**Steps:**
  1. Navigate to Roles admin section - Roles tab
    - expect: Roles matrix is visible with create button
  2. Click Add Permission or Add Role button
    - expect: Role creation dialog or inline input is displayed
  3. Enter Test Custom Role as the role name
    - expect: Role name field accepts input
  4. Click Save or confirm to create the role
    - expect: New role is created successfully
    - expect: Success notification is displayed
    - expect: New role column appears in the permissions matrix
    - expect: New role has no permissions assigned by default (all unchecked)

#### 20.4. Assign and Revoke Permissions

**File:** `tests/roles-management/assign-revoke-permissions.spec.ts`

**Steps:**
  1. Navigate to Roles admin section with a custom role
    - expect: Permissions matrix shows the custom role
  2. Click on the ViewProjects permission checkbox for the custom role
    - expect: Checkbox changes to checked state
    - expect: ViewProjects permission is assigned to the role
    - expect: Change is persisted automatically or after clicking save
  3. Click on the ManageProjects permission checkbox for the same role
    - expect: Checkbox changes to checked state
    - expect: ManageProjects permission is assigned to the role
  4. Click on the ViewProjects checkbox again to uncheck it
    - expect: Checkbox changes to unchecked state
    - expect: ViewProjects permission is revoked from the role
    - expect: Success notification may appear

#### 20.5. Rename System Role

**File:** `tests/roles-management/rename-system-role.spec.ts`

**Steps:**
  1. Navigate to Roles admin section with a custom role (not Administrator)
    - expect: Roles matrix displays with custom role
  2. Click on the Rename Role icon (pencil icon) for the custom role
    - expect: Rename dialog or inline edit field is displayed
    - expect: Current role name is shown in the input field
  3. Enter Renamed Custom Role as the new name
    - expect: Name field accepts the new input
  4. Click Save or confirm
    - expect: Role is renamed successfully
    - expect: Success notification is displayed
    - expect: Updated role name appears in the permissions matrix column header

#### 20.6. Delete System Role

**File:** `tests/roles-management/delete-system-role.spec.ts`

**Steps:**
  1. Navigate to Roles admin section with a custom role
    - expect: Roles matrix displays with deleteable custom role
  2. Click the Delete Role icon (trash icon) for the custom role
    - expect: Confirmation dialog appears asking to confirm role deletion
  3. Click Cancel
    - expect: Dialog closes
    - expect: Role is not deleted
  4. Click delete icon again and confirm deletion
    - expect: Role is deleted successfully
    - expect: Success notification is displayed
    - expect: Role column is removed from the permissions matrix
    - expect: If users are currently assigned this role, appropriate warning or error is shown

#### 20.7. Administrator Role Protection

**File:** `tests/roles-management/administrator-role-protection.spec.ts`

**Steps:**
  1. Navigate to Roles admin section
    - expect: Roles matrix is visible
    - expect: Administrator role column is displayed
  2. Check Administrator role header for rename icon
    - expect: Rename icon is not present for Administrator role
    - expect: Administrator role name cannot be changed
  3. Check Administrator role header for delete icon
    - expect: Delete icon is not present for Administrator role
    - expect: Administrator role cannot be deleted
  4. Check Administrator All permission checkbox
    - expect: All permission is checked and disabled for Administrator
    - expect: Administrator permissions cannot be modified
    - expect: Clicking the checkbox has no effect

#### 20.8. View Project Roles Tab

**File:** `tests/roles-management/view-project-roles.spec.ts`

**Steps:**
  1. Navigate to Roles admin section
    - expect: Roles page loads with two tabs
  2. Click on the Project Roles tab
    - expect: Project Roles tab is displayed
    - expect: Project-specific roles interface is shown
    - expect: Project roles are separate from system roles
    - expect: Interface for managing project-level role assignments is visible

#### 20.9. Role Permissions Enforcement

**File:** `tests/roles-management/role-permissions-enforcement.spec.ts`

**Steps:**
  1. Log in as a user with ViewRoles but not ManageRoles permission
    - expect: User is authenticated with view-only role access
  2. Navigate to Roles admin section
    - expect: Roles page is accessible
    - expect: Permissions matrix is visible
    - expect: User can view all roles and their permissions
  3. Attempt to create a new role
    - expect: Create role button is disabled or hidden
    - expect: Attempting to create shows permission error
  4. Attempt to modify permissions or rename/delete a role
    - expect: Permission checkboxes are disabled
    - expect: Rename and delete icons are hidden or disabled
    - expect: Appropriate permission denied message is shown if attempted

### 21. Groups Management

**Seed:** `tests/seed.spec.ts`

#### 21.1. View Groups List

**File:** `tests/groups-management/view-groups-list.spec.ts`

**Steps:**
  1. Navigate to Admin section and click on Groups in the sidebar
    - expect: Groups page loads at http://localhost:4310/admin?section=Groups
    - expect: Groups table is displayed with columns: selection checkbox, Group Name
    - expect: Search Groups textbox is available at the top
    - expect: Create group button is visible
    - expect: If no groups exist, an appropriate empty state is shown

#### 21.2. Create New Group

**File:** `tests/groups-management/create-new-group.spec.ts`

**Steps:**
  1. Navigate to Groups admin section
    - expect: Groups list is visible with create button
  2. Click the Create Group or add button
    - expect: Group creation dialog is displayed with form fields
  3. Enter Test Infrastructure Group in the group name field
    - expect: Name field accepts input
  4. Fill in any additional group details if required
    - expect: Optional form fields accept input
  5. Click Save or Create button
    - expect: Group is created successfully
    - expect: Success notification is displayed
    - expect: New group appears in the groups table
    - expect: Group name is displayed correctly

#### 21.3. Search Groups

**File:** `tests/groups-management/search-groups.spec.ts`

**Steps:**
  1. Navigate to Groups admin section with multiple groups
    - expect: Groups list is visible with several groups
    - expect: Search Groups textbox is displayed
  2. Enter a search term (e.g., Infrastructure) in the Search Groups textbox
    - expect: The groups table filters to show only matching groups
    - expect: Search works on group name
    - expect: Results update in real-time as user types
  3. Clear the search box
    - expect: All groups are displayed again
    - expect: Filter is removed

#### 21.4. Sort Groups

**File:** `tests/groups-management/sort-groups.spec.ts`

**Steps:**
  1. Navigate to Groups admin section with multiple groups
    - expect: Groups table is visible
  2. Click on the Group Name column header
    - expect: Groups are sorted alphabetically by name
    - expect: Sort indicator shows the sort direction (ascending/descending)
  3. Click on the Group Name column header again
    - expect: Groups are sorted in reverse alphabetical order
    - expect: Sort indicator shows reversed direction

#### 21.5. Select Multiple Groups

**File:** `tests/groups-management/select-multiple-groups.spec.ts`

**Steps:**
  1. Navigate to Groups admin section with multiple groups
    - expect: Groups table is visible
    - expect: Each row has a selection checkbox
  2. Click the checkbox for one group
    - expect: Checkbox is checked
    - expect: Group is selected
  3. Click the checkbox for another group
    - expect: Second checkbox is checked
    - expect: Multiple groups are now selected
    - expect: Bulk action buttons may appear (if available)

#### 21.6. Edit Group

**File:** `tests/groups-management/edit-group.spec.ts`

**Steps:**
  1. Navigate to Groups admin section with existing groups
    - expect: Groups list is visible with at least one group
  2. Click on a group row or its edit icon
    - expect: Group edit dialog is displayed
    - expect: Form fields are populated with current group values
  3. Modify the group name to Updated Group Name
    - expect: Name field accepts the new value
  4. Click Save button
    - expect: Group is updated successfully
    - expect: Success notification is displayed
    - expect: Updated group name is reflected in the groups table

#### 21.7. Delete Group

**File:** `tests/groups-management/delete-group.spec.ts`

**Steps:**
  1. Navigate to Groups admin section
    - expect: Groups list is visible
  2. Click delete icon for a specific group
    - expect: Confirmation dialog appears asking to confirm group deletion
  3. Click Cancel
    - expect: Dialog closes
    - expect: Group is not deleted
  4. Click delete icon again and click Confirm or Delete
    - expect: Group is deleted successfully
    - expect: Success notification is displayed
    - expect: Group is removed from the table
    - expect: If group has members or is used in projects, appropriate warning or error message is shown

#### 21.8. Bulk Delete Groups

**File:** `tests/groups-management/bulk-delete-groups.spec.ts`

**Steps:**
  1. Navigate to Groups admin section with multiple groups
    - expect: Groups list is visible
  2. Select multiple groups using checkboxes
    - expect: Multiple groups are selected
    - expect: Bulk delete button appears or is enabled
  3. Click bulk delete button
    - expect: Confirmation dialog appears for bulk deletion
  4. Confirm bulk deletion
    - expect: Selected groups are deleted
    - expect: Success notification is displayed
    - expect: Groups are removed from the table
    - expect: If any groups cannot be deleted, appropriate error messages are shown

#### 21.9. Group Permissions Enforcement

**File:** `tests/groups-management/group-permissions-enforcement.spec.ts`

**Steps:**
  1. Log in as a user with ViewGroups but not ManageGroups permission
    - expect: User is authenticated with view-only groups access
  2. Navigate to Groups admin section
    - expect: Groups page is accessible
    - expect: Groups list is visible
    - expect: User can view groups and search
  3. Attempt to create a new group
    - expect: Create group button is disabled or hidden
    - expect: Attempting to create shows permission error
  4. Attempt to edit or delete a group
    - expect: Edit and delete icons are disabled or hidden
    - expect: Attempting actions shows appropriate permission denied message

### 22. Global Workspace Settings

**Seed:** `tests/seed.spec.ts`

#### 22.1. View Global Workspace Settings

**File:** `tests/global-workspace-settings/view-workspace-settings.spec.ts`

**Steps:**
  1. Navigate to Admin section and click on Workspaces in the sidebar
    - expect: Workspaces admin page loads at http://localhost:4310/admin?section=Workspaces
    - expect: The toolbar has Search, the paginator and, at the end, the Disable Workspace Operations switch
    - expect: The active runs table is below the toolbar

#### 22.2. Enable Disable Workspace Operations

**File:** `tests/global-workspace-settings/enable-disable-operations.spec.ts`

**Steps:**
The switch is global, so the light and dark variants run serially, and the spec always
switches operations back on, even when an assertion fails.

**Steps:**
  1. Navigate to Workspaces admin section
    - expect: Disable Workspace Operations switch is OFF (operations enabled) and no banner is shown
  2. Click the Disable Workspace Operations switch
    - expect: The switch turns ON once the API has made the change
    - expect: A banner above the table says Workspace operations are disabled and what that stops
  3. Click the switch again
    - expect: The switch turns OFF and the banner is gone

#### 22.3. View Active Runs Globally

**File:** `tests/global-workspace-settings/view-active-runs-globally.spec.ts`

**Steps:**
  1. Navigate to Workspaces admin section
    - expect: Workspaces admin page loads
    - expect: Table shows currently running or queued runs across all workspaces
    - expect: Columns are: Open action, Workspace, Project, Type, Status, Started By, Started
    - expect: Search textbox is available
    - expect: Pagination controls show items per page dropdown and navigation buttons
    - expect: If no active runs exist, appropriate message is shown

#### 22.4. Search Active Runs

**File:** `tests/global-workspace-settings/search-active-runs.spec.ts`

**Steps:**
  1. Navigate to Workspaces admin section
    - expect: Search textbox is displayed
  2. Enter a search term no run matches
    - expect: The table says `No active runs match "<term>"`
  3. Click Clear Search
    - expect: The search box is empty and the no-match message is gone

#### 22.5. Sort Active Runs

**File:** `tests/global-workspace-settings/sort-active-runs.spec.ts`

**Steps:**
  1. Navigate to Workspaces admin section
    - expect: Active runs table is visible with sortable columns
  2. Click the Started column header
    - expect: The column is sorted ascending (`aria-sort`)
  3. Click the Started column header again
    - expect: The column is sorted descending
  4. Click the Status column header
    - expect: Status is sorted ascending and Started is no longer sorted

#### 22.6. Paginate Active Runs

**File:** `tests/global-workspace-settings/paginate-active-runs.spec.ts`

**Steps:**
  1. Navigate to Workspaces admin section with many active runs
    - expect: Active Runs table shows paginated results
    - expect: Pagination controls display items per page dropdown (default 20)
    - expect: Status shows current range (e.g., 1-20 of 45)
  2. Click Items per page dropdown
    - expect: Dropdown opens showing options (e.g., 5, 10, 20, 50)
    - expect: Current selection is highlighted
  3. Select a different page size
    - expect: Table updates to show selected number of items per page
    - expect: Pagination status updates accordingly
  4. Click Next page button
    - expect: Table shows next page of runs
    - expect: Status updates to reflect new page range
  5. Click Previous page button
    - expect: Table shows previous page of runs
    - expect: Status updates accordingly

#### 22.7. Perform Actions on Active Runs

**File:** `tests/global-workspace-settings/actions-on-active-runs.spec.ts`

**Steps:**
  1. Navigate to Workspaces admin section
    - expect: Each run row starts with Open for its Workspace, or a disabled Open with the reason when the viewer can't read the Project
    - expect: With no active runs, the table says "No runs are queued, planning or applying right now"

### 23. API Rules

Rules the Caster API enforces that the UI gives no way to break: its Terraform Version
fields only offer installed versions, it has no way to move a directory, and its edit
requests no longer send ownership IDs. Each spec calls the API as the signed-in admin
through `casterApi` in `caster/fixtures.ts`, and runs once rather than per theme.

#### 23.1. Terraform Version Must Be One Caster Can Run

**File:** `tests/api-rules/directory-rules.spec.ts`

**Steps:**
  1. Create a directory pinned to `0.0.0-not-installed`
    - expect: 400 on `TerraformVersion` ("The specified version is not available…"), and no directory
  2. Create one with an installed version, then PATCH its version to `../../bin`
    - expect: 400, and the version unchanged
  3. Create a workspace pinned to `0.0.0-not-installed`
    - expect: 400 on `TerraformVersion`

#### 23.2. Directories Move Only Within Their Project And Never Under Themselves

**File:** `tests/api-rules/directory-rules.spec.ts`

**Steps:**
  1. Make a directory its own parent, then a child of its grandchild
    - expect: 409 "A Directory cannot be its own parent or a child of its descendants", tree unchanged
  2. Move a directory under one in another project
    - expect: 409 "Parent and child Directories must be in the same Project"
  3. Move a directory under another in its project
    - expect: It moves
  4. PATCH a child with `parentId: null`
    - expect: It becomes top-level, and its own child moves with it

#### 23.3. Edits Ignore Ownership IDs In The Body

**File:** `tests/api-rules/edit-ownership-rules.spec.ts`

**Steps:**
  1. PUT a file with another directory's ID in the body
    - expect: The content changes; the file stays in its directory
  2. PUT a workspace with another directory's ID in the body
    - expect: The rename applies; the workspace stays in its directory

#### 23.4. Design Module Edits Ignore The Design ID In The Body

**File:** `tests/api-rules/edit-ownership-rules.spec.ts`

**Requires:** the test module catalog (see 9.5).

**Steps:**
  1. PUT a design module with another design's ID in the body
    - expect: Name, version and values change; it stays on its design

#### 23.5. A File Belongs To Its Workspace Directory

**File:** `tests/api-rules/edit-ownership-rules.spec.ts`

**Steps:**
  1. Create a file in one directory for a workspace of another directory in the same project
    - expect: 409 "File and Workspace must be in the same Directory", even for an administrator
  2. Create one for a workspace that does not exist
    - expect: 404 "Workspace not found"
  3. Create one for the workspace in its own directory
    - expect: 201, in that workspace

#### 23.6. Tagging Versions Exactly The Requested Files

**File:** `tests/api-rules/edit-ownership-rules.spec.ts`

**Steps:**
  1. Tag with an empty, then a missing, file list
    - expect: 403, since there is no file to authorize against
  2. Tag a batch where one file does not exist
    - expect: 404, and the file that does exist gets no tagged version
  3. Tag one file, listed twice
    - expect: One tagged version, for that file only
