@web @ui @i18n @spec:<ID>
Feature: <Feature Title> internationalization and locale formatting
  As a user browsing in different languages or regions
  I want locale switching, document direction, and regional formatting handled consistently
  So that copy, dates, numbers, and currencies render accurately in every supported locale

  Rule: Supported locales update document attributes and formatting while unsupported values fall back safely

    @happy-path
    Scenario: Switching locale updates html lang, text direction, and localized formats
      When I navigate to "/..."
      And I switch the active locale to a supported RTL locale
      Then the document updates html lang and sets dir to "rtl"
      And dates, numbers, and currency values render using the active locale format

    @validation
    Scenario: Missing translation keys or unsupported locales fall back cleanly
      Given an unsupported locale is requested or a translation key is absent
      When I navigate to "/..."
      Then the application falls back to the default locale without blank labels or crashes
