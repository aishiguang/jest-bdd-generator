Feature: test names that point to the feature file

A test that jbgen test generates is named after its scenario, then the feature file and the line of the scenario, such as `add (docs/features/math.feature:3)`. When the test fails in the output of Jest or `npm test`, the name points to the scenario, also without `jbgen report`.

The other commands read the name without the part in brackets, so the name of the scenario is the same as before.

Scenario: a new test has the feature file and the line of its scenario
    Given a feature file docs/features/math.feature with the scenario "add" on line 3
    When calling jbgen test
    Then the title of the new test is "add (docs/features/math.feature:3)"
    And Jest shows that title when the test fails

Scenario: a Scenario Outline keeps the names of its columns in the title
    Given a feature file with the Scenario Outline "add <a>" on line 3
    When calling jbgen test
    Then the title of the new test is "add $a (docs/features/math.feature:3)"
    And Jest fills in the value of each example before the feature file

Scenario: the other commands read the title without the feature file
    Given tests that jbgen test generated, with the feature file in their titles
    When calling jbgen report
    Then each scenario has its own Jest result
    When calling jbgen doc
    Then the names of the scenarios have no feature file
    When calling jbgen test again
    Then the tests file stays the same

Scenario: the line follows the scenario
    Given tests that jbgen test generated
    And the scenario moves to another line of the feature file
    When calling jbgen test again
    Then only the line in the title of its test changes

Scenario: tests without the feature file in their titles stay as they are
    Given tests of version 0.3.1, with the names of the scenarios as titles
    When calling jbgen test with one more scenario in the feature file
    Then the titles of the existing tests do not change
    And only the new test has the feature file in its title
    And jbgen report has a passed result for every scenario

Scenario: the path is the one from the folder of the command
    Given the command runs in the folder of the project
    When calling jbgen test with the full path of the feature file
    Then the title has the path from the folder of the project, with forward slashes

Scenario: code that is not generated from a file has the name only
    Given the SDK generates tests from the text of a feature, without its path
    When generating the tests
    Then the title of the new test is the name of the scenario
