Feature: UI/testGeneration

  Developers of React components paste their .test.tsx file and a feature file into the page. The tests have JSX, and
  the examples have HTML. That the page and the commands give the same result is described in testGeneration.feature.

Scenario: the page
    Given a page without tests and without a feature file
    When it opens
    Then it has a <textarea> for the tests, one for the feature file and one for the result
    And it has two <input type="file"> and four <button>, which are all disabled

Scenario Outline: the buttons that can be used
    Given a page with <source>
    When it opens
    Then the enabled buttons are <buttons>
Examples:
    | source           | buttons                                 |
    | "only tests"     | ["steps", "comments", "feature"]        |
    | "only a feature" | ["tests"]                               |
    | "both"           | ["steps", "comments", "tests", "feature"] |

Scenario: the steps of tests with JSX
    Given the tests of a React component, with JSX
    When clicking "View DEFINED STEPS"
    Then the result has the JSX of each step
    And the page has no message

Scenario: a feature file from tests with JSX
    Given the tests of a React component, with JSX
    When clicking "Generate Gherkin from DEFINED STEPS"
    Then the result is a feature file with the steps and the HTML of the examples

Scenario: comments for tests with JSX
    Given a test with step comments, and another test with the same JSX that has none
    When clicking "Generate comments of test code from DEFINED STEPS"
    Then the other test has the same comments
    And a test with other JSX has none
    And the code is still the same

Scenario: an updated feature file with HTML in its examples
    Given the tests of a React component, and a feature file with a new example that has HTML
    When clicking "Generate test code from Gherkin Document and DEFINED STEPS"
    Then the result has the new example and the JSX of the tests
    And running the result tests the component with the new example

Scenario: a message about HTML without quotes
    Given a feature file with the cell <b>one, without quotes and without its end
    When clicking "Generate test code from Gherkin Document and DEFINED STEPS"
    Then an <li> in the element with the role "alert" names the cell
    And the page has the cell as text, and no <b>
    And the result is empty

Scenario: a React element in the examples
    Given the tests of a React component, and a feature file with the cell <b>one</b>, without quotes
    When clicking "Generate test code from Gherkin Document and DEFINED STEPS"
    Then the result has the element, and the page has no message

Scenario: opening the files
    Given an empty page
    When choosing a .test.tsx file and a .feature file
    Then the page has the content of both files
    And all the buttons can be used

Scenario: changing the result
    Given a page with a result
    When typing in the result
    Then the result has the change
    And the tests and the feature file are still the same
