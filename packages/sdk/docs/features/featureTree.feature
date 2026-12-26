Feature: feature tree

  Every trunk is a summary of its branch, so that people and AI agents can read a project one step at a time.

  1. The tree is made of the names in pathRules.feature: math/round.feature and math.round.feature are both the
     branch round of math.
  2. The trunk of a branch is the feature file with its name: math.feature. It can have scenarios of its own.
  3. A summary is the first paragraph below the line of the Feature. The rest of the text is for readers who open it.
  4. Only people write summaries. Names, numbers and results always come from the files.

Scenario: a trunk with only a summary does not take the tests of its branches
    Given the feature files math/round.feature and math/floor.feature
    And one tests file tests/math.test.ts with all of their scenarios
    When adding a math.feature that has a summary and no scenarios
    And calling gen-report with the folder docs/features
    Then every scenario is still reported as passed
    And there is no warning that math.feature has no tests

Scenario: a trunk with scenarios has its own tests
    Given math.feature and math/round.feature, which have one scenario each
    And the tests files math.test.ts and math/round.test.ts
    When calling gen-report with the folder docs/features
    Then both scenarios are reported as passed

Scenario: no tests are generated for a trunk with only a summary
    Given a math.feature that has a summary and no scenarios
    When calling gen-test with the feature file
    Then no file is created
    And a short message says that the feature has no scenarios
    And the command should exit without an error code

Scenario: gen-doc keeps the summary
    Given a feature file with a summary and more text below its Feature
    When calling gen-doc with the tests file of this feature
    Then the feature file has the scenarios of the tests
    And the summary and the text below it are not changed
