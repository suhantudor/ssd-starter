@web @ui @theming @spec:<ID>
Feature: <Feature Title> theming and color-mode persistence
  As a user with light or dark mode preferences
  I want theme selection respected immediately and persisted across reloads
  So that the interface remains visually consistent without flashes of the wrong theme

  Rule: Theme preference applies before paint, persists cleanly, and validates stored values

    @happy-path
    Scenario: Light and dark mode toggle persists across page reloads
      When I navigate to "/..."
      And I switch the theme toggle to dark mode
      Then the active color tokens update to dark mode
      When I reload the page
      Then dark mode remains active without a flash of the light theme

    @happy-path
    Scenario: System prefers-color-scheme sets the default theme on first visit
      Given no explicit theme preference is stored
      When I navigate to "/..." with system color scheme set to dark
      Then the page renders immediately with dark mode tokens applied

    @validation
    Scenario: Invalid stored theme value falls back safely to the default theme
      Given local storage contains an unsupported theme value
      When I navigate to "/..."
      Then the application falls back to a valid default theme without runtime errors
