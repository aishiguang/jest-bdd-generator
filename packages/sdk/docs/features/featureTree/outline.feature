Feature: outline of the feature tree

  Shows one level of the tree, with the summary and the size of each branch.
  Readers start at the top, and open only the branch that they need.

  The function of the SDK is getOutline, and the command is `outline` of the unified CLI.

Scenario: start at the top
    Given a docs/features folder with the trunks math.feature and text.feature, and features below them
    When calling outline without options
    Then only math and text are listed, each in one line
    And each line has the name, the summary, the number of branches and the number of scenarios

Scenario: open a branch
    Given the feature files <files>, where the trunk has a scenario of its own
    When calling outline with pathFeatureInput <path>
    Then the whole text of the trunk is shown
    And the titles of its own scenarios are listed
    And round and floor are listed as its branches
Examples:
    | files                                                  | path                         |
    | "math.feature, math/round.feature, math/floor.feature" | "docs/features/math.feature" |
    | "math.feature, math/round.feature, math/floor.feature" | "docs/features/math"         |
    | "math.feature, math.round.feature, math.floor.feature" | "docs/features/math.feature" |
    | "math.feature, math.round.feature, math.floor.feature" | "docs/features/math"         |

Scenario: open a feature without branches
    Given the feature file math/round.feature with 3 scenarios
    When calling outline with the feature file
    Then its whole text and the titles of the 3 scenarios are shown
    And their steps are not shown

Scenario: show more levels at once
    Given the feature files math.feature, math/round.feature and math/round/half.feature
    When calling outline with depth <depth>
    Then the listed names are <names>
Examples:
    | depth | names               |
    | 1     | "math"              |
    | 2     | "math, round"       |
    | 3     | "math, round, half" |

Scenario: numbers of a branch
    Given math.feature with 1 scenario, math/round.feature with 2 and math/round/half.feature with 3
    When calling outline without options
    Then math has 1 branch and 6 scenarios
    And a scenario with several rows of Examples counts as one

Scenario: summary of several lines
    Given a feature file with <text> below its Feature
    When calling outline without options
    Then its summary is <summary>
Examples:
    | text                             | summary              |
    | "one paragraph of two lines"     | "both lines as one"  |
    | "two paragraphs"                 | "only the first one" |
    | "a comment line and a paragraph" | "only the paragraph" |
    | "no text"                        | "marked as missing"  |

Scenario: folder without a trunk
    Given the feature file math/round.feature, and no math.feature
    When calling outline without options
    Then math is listed with its numbers
    And its summary is marked as missing

Scenario: two feature files with the same name
    Given the feature files math.round.feature and math/round.feature
    When calling outline with pathFeatureInput "docs/features/math"
    Then both files are listed with their paths

Scenario: output for AI agents
    Given a feature tree with summaries and tags
    When calling outline with format "json"
    Then the output is only valid JSON with the same content as getOutline returns
    And each branch has its name, title, summary, tags, numbers and the path to open it
    And each scenario has its title, its tags, and the file and line to read it

Scenario: feature file that is not valid
    Given a valid feature file and one with a syntax error
    When calling outline without options
    Then the valid feature is listed as usual
    And the other one is listed with the position of the syntax error instead of a summary

Scenario: path that does not exist
    Given a feature tree without the name maths
    When calling outline with pathFeatureInput "docs/features/maths"
    Then a short message names the path
    And the command should exit with an error code
