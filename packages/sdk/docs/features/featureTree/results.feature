Feature: results of the feature tree

  The report starts with the tree of features, where each branch has the total results of everything below it.
  Readers follow a failure from the top down to its scenario.

Scenario: totals of a branch
    Given math.feature with 1 passed scenario, and math/round.feature with 2 passed and 1 failed
    And text.feature with 1 passed scenario
    When calling gen-report with the folder docs/features
    Then the report shows <branch> with <passed> passed and <failed> failed
Examples:
    | branch  | passed | failed |
    | "math"  | 3      | 1      |
    | "round" | 2      | 1      |
    | "text"  | 1      | 0      |

Scenario: go down to a failure
    Given a failed scenario in math/round/half.feature
    When opening the report
    Then math is marked as failed
    When opening math, then round, then half
    Then the failed scenario is shown with its error

Scenario: status of a branch
    Given a branch with <results> in its features
    When calling gen-report with the folder docs/features
    Then the branch is marked as <status>
Examples:
    | results               | status    |
    | "passed"              | "passed"  |
    | "passed and pending"  | "pending" |
    | "pending and failed"  | "failed"  |
    | "passed and no tests" | "failed"  |

Scenario: every row of the Examples counts
    Given a scenario with 3 rows of Examples, where one row fails
    When calling gen-report with the folder docs/features
    Then its branch has 2 passed and 1 failed
    And the totals of the top branches add up to the totals that gen-report prints

Scenario: summaries in the report
    Given a trunk with a summary and a folder without a trunk
    When calling gen-report with the folder docs/features
    Then the summary is shown next to the totals of its branch
    And the folder without a trunk is shown with only its name and totals

Scenario: report of a part of the tree
    Given the feature files math.feature, math/round.feature and text.feature
    When calling gen-report with the folder docs/features/math
    Then the tree in the report has only round
    When calling gen-report with the feature file math.feature
    Then the tree in the report has only math, without round

Scenario: one file to share
    Given a finished report of a feature tree
    When moving its HTML file to another folder
    Then the tree and the scenarios still work
