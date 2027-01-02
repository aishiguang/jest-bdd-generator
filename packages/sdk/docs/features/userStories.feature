Feature: user stories on the website

  The stories show files and commands that readers copy. Each story is followed from its first to its last code
  block, in a new project, so the website never shows something that this version doesn't do. The page about the first
  test is followed in the same way.

Scenario Outline: following a story
    Given a new project, and the story <story>
    When saving its files and running its commands, in the order of the page
    Then the commands exit with <codes>
Examples:
    | story                 | codes              |
    | "oneFeatureManyTeams" | [0, 0, 0]          |
    | "existingTests"       | [0, 0, 0, 0]       |
    | "agents"              | [0, 0, 0, 1, 0, 0] |

Scenario: comments that the story about existing tests doesn't write by hand
    Given the tests of the story, with comments in the first test only
    When calling the command of the story
    Then the second test has the comment of the step that both tests share

Scenario: a wrong result in the shared table
    Given the project at the end of the story about many teams
    When the table gets a wrong result, and the tests are updated from it
    Then the report fails, and names the row that is wrong

Scenario: the table of the oracle page in the story
    Given the page of the story about many teams
    When running and copying its table
    Then the copied rows are the ones of the feature file, without the outer pipes

Scenario: following the page about the first test
    Given a new project, and the page about the first test
    When saving its files and running its commands, in the order of the page
    Then the report fails only after the new example is added, and passes at the end
