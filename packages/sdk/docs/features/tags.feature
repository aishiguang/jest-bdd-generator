Feature: tags

  The tree says where a feature lives. Tags say what it has in common with features in other places, such as
  a ticket number, @smoke or @slow.

  1. Tags are written only in the feature files, and never repeated in the tests.
  2. The syntax and the rules are the ones of Cucumber. A tag of a Feature also counts for its scenarios, but a tag of a
     trunk does not count for the other files of its branch.
  3. The report and Jest have the same scenarios.

Scenario: choose scenarios by their tags
    Given the scenario first with @smoke, second with @smoke and @slow, and third without tags
    And a tests file with all of them
    When calling gen-report with tags <tags>
    Then only <scenarios> are reported
    And only their tests run in Jest
Examples:
    | tags                    | scenarios       |
    | "@smoke"                | "first, second" |
    | "@smoke and not @slow"  | "first"         |
    | "not @smoke"            | "third"         |
    | "@slow or not @smoke"   | "second, third" |
    | "not (@smoke or @slow)" | "third"         |

Scenario: which scenarios a tag counts for
    Given the tag @smoke on <place>
    When calling gen-report with tags "@smoke"
    Then the reported scenarios are <scenarios>
Examples:
    | place                       | scenarios                    |
    | "the Feature"               | "all scenarios of this file" |
    | "a Rule"                    | "all scenarios of this Rule" |
    | "a Scenario"                | "only this scenario"         |
    | "a trunk with one scenario" | "only the one of the trunk"  |

Scenario: tags together with a folder
    Given the feature files math/round.feature and text/trim.feature, with a @smoke scenario each
    When calling gen-report with the folder docs/features/math and tags "@smoke"
    Then only the scenario of math/round.feature is reported and runs in Jest

Scenario: tests files without a chosen scenario
    Given two features with a tests file each, where only one has a @smoke scenario
    When calling gen-report with tags "@smoke"
    Then Jest does not start the tests file of the other one

Scenario: titles that contain each other
    Given the scenario "add" with @smoke, and the scenarios "add twice" and "never add" without tags
    When calling gen-report with tags "@smoke"
    Then only the test "add" runs in Jest

Scenario: titles with special characters
    Given a @smoke scenario with the title <title>
    When calling gen-report with tags "@smoke"
    Then its test runs in Jest and is reported as passed
Examples:
    | title             |
    | "a (b) [c] $5.00" |
    | "what? 1+1 * 2"   |
    | "数学"            |

Scenario: same title in two features
    Given two features with a scenario "add", where only the first one has @smoke
    And the test of the second one fails
    When calling gen-report with tags "@smoke"
    Then one scenario is reported as passed
    And the command should exit without an error code

Scenario: tags of an Examples table
    Given a scenario with two Examples tables, where only the second one has @slow
    When calling gen-report with tags "not @slow"
    Then only the rows of the first table are reported, each with its own result
    And Jest runs the rows of both tables, because they have the same title

Scenario: the scenario option also chooses the tests
    Given a tests file with the scenarios "round up", "round down" and "floor"
    When calling runTests with scenario ["round"]
    Then "round up" and "round down" are reported
    And "floor" does not run in Jest

Scenario: tags and the scenario option together
    Given the scenarios "round up" with @smoke, and "round down" and "floor" without tags
    When calling runTests with scenario ["round"] and tags "@smoke"
    Then only "round up" is reported and runs in Jest

Scenario: tags in the Cucumber config of the project
    Given a cucumber.js file with the tags "@smoke"
    When calling gen-report without tags
    Then only the @smoke scenarios are reported and run in Jest

Scenario: no scenario has the tags
    Given a feature tree without the tag @smoek
    When calling gen-report with tags "@smoek"
    Then a short message says that no scenario matches @smoek
    And Jest is not started and no report is written
    And the command should exit with an error code

Scenario: tags that are not valid
    Given a feature tree with tags
    When calling <command> with tags "@smoke and"
    Then a short message has the tags and what is wrong with them
    And the command should exit with an error code
Examples:
    | command      |
    | "gen-report" |
    | "outline"    |

Scenario: a filtered report does not replace the complete one
    Given a complete report docs/reports/tests-report.html
    When calling gen-report with tags "@smoke and not @slow"
    Then the new report is docs/reports/tests-report-smoke-and-not-slow.html
    And the complete report is not changed

Scenario: results of the tree with tags
    Given math.feature with a @smoke scenario and another one, and text.feature without tags
    When calling gen-report with tags "@smoke"
    Then math has the total of 1 scenario in the report
    And text is not in the tree of the report

Scenario: tags in the outline
    Given a feature tree where only math/round.feature has @payment
    When calling outline with tags "@payment"
    Then only math is listed, and its numbers count only the @payment scenarios
    When calling outline with tags "@payment" and the folder docs/features/math
    Then only round is listed, with its tag

Scenario: gen-doc keeps the tags
    Given a feature file with tags on the Feature and on a scenario
    When calling gen-doc with the tests file of this feature
    Then the feature file has the scenarios of the tests
    And the Feature and the scenario still have their tags

Scenario: tags that gen-doc cannot keep
    Given a feature file with a tag on <place>
    When calling gen-doc with the tests file of this feature
    Then a warning names the tag and <place>
    And the feature file is written without this tag
Examples:
    | place                                          |
    | "a scenario that the tests do not have"        |
    | "one of the Examples tables, which become one" |
