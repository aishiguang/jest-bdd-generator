Feature: check of the feature tree

  Finds the places where a reader would get lost: a branch without a trunk, or a feature without a summary.

  The function of the SDK is checkFeatures, and the command is `check` of the unified CLI.
  No other command fails because of these problems, so a project can start without any trunk.

Scenario: every branch and feature has a summary
    Given a feature tree where every branch has a trunk and every feature has a summary
    When calling check
    Then a short message says that nothing is missing
    And the command should exit without an error code

Scenario: something is missing
    Given a feature tree with only <files>
    When calling check
    Then a short message says that <problem>
    And the command should exit with an error code
Examples:
    | files                               | problem                                 |
    | "math/round.feature with a summary" | "docs/features/math.feature is missing" |
    | "math.round.feature with a summary" | "docs/features/math.feature is missing" |
    | "math.feature without a summary"    | "math.feature has no summary"           |
    | "math.feature with only a comment"  | "math.feature has no summary"           |

Scenario: all the problems at once
    Given the feature file math/round/half.feature without a summary, and no other feature
    When calling check
    Then the messages name math.feature, math/round.feature and math/round/half.feature

Scenario: check a part of the tree
    Given a problem in math/round.feature and another one in text/trim.feature
    When calling check with the folder docs/features/math
    Then only the problem in math/round.feature is reported

Scenario: feature file that is not valid
    Given a feature file with a syntax error
    When calling check
    Then a short message has the file and the position of the error
    And the command should exit with an error code

Scenario: other commands do not need a trunk
    Given the feature file math/round.feature without a summary, no math.feature, and a tests file that passes
    When calling gen-report without options
    Then the command should exit without an error code
    And there is no warning about the trunk or the summary

Scenario: problems as data
    Given a feature tree with a missing trunk and a missing summary
    When calling checkFeatures of the SDK
    Then the result has the kind and the path of each problem
    And nothing is printed
